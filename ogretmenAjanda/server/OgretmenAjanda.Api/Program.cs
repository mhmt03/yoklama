using System;
using System.IO;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// 1. Veritabanı Yapılandırması (SQLite veya MSSQL - monsterasp esnekliği)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection") 
    ?? "Data Source=ogretmenajanda.db";

builder.Services.AddDbContext<AppDbContext>(options =>
{
    // Varsayılan hafif SQLite, connection string içinde 'Server=' varsa SqlServer
    if (connectionString.Contains("Server=", StringComparison.OrdinalIgnoreCase))
    {
        options.UseSqlServer(connectionString);
    }
    else
    {
        options.UseSqlite(connectionString);
    }
});

// 2. Bağımlılıklar (Services)
builder.Services.AddMemoryCache();
builder.Services.AddScoped<ITokenService, TokenService>();
builder.Services.AddSingleton<IAuditLogService, AuditLogService>();
builder.Services.AddScoped<ISchoolPurgeService, SchoolPurgeService>();
builder.Services.AddSingleton<IBackupService, BackupService>();
builder.Services.AddHostedService<BackupSchedulerService>();

// mgtest Modülü (Ayrı Veritabanı: mgtest.db)
var mgtestDbPath = Path.Combine(AppContext.BaseDirectory, "db");
if (!Directory.Exists(mgtestDbPath)) Directory.CreateDirectory(mgtestDbPath);
var mgtestConn = builder.Configuration.GetConnectionString("MgtestConnection")
    ?? $"Data Source={Path.Combine(mgtestDbPath, "mgtest.db")}";
builder.Services.AddDbContext<mgtest.Data.ServerDbContext>(options => options.UseSqlite(mgtestConn));
builder.Services.AddScoped<mgtest.Services.IEncryptionService, mgtest.Services.EncryptionService>();
builder.Services.AddScoped<mgtest.Services.ISqliteFileService, mgtest.Services.SqliteFileService>();
builder.Services.AddScoped<mgtest.Services.IExportService, mgtest.Services.ExportService>();
builder.Services.AddScoped<mgtest.Services.IFileLogService, mgtest.Services.FileLogService>();
builder.Services.AddScoped<mgtest.Services.IBankaDonusturucuService, mgtest.Services.BankaDonusturucuService>();
builder.Services.AddScoped<mgtest.Services.IOptikOmrService, mgtest.Services.OptikOmrService>();
builder.Services.AddScoped<IMgtestSyncService, MgtestSyncService>();

// 3. JWT Kimlik Doğrulama
var jwtKey = builder.Configuration["Jwt:Key"] ?? "OgretmenAjandaUltraSecureJWTSecretKey2026!MehmetG!XYZ987";
var key = Encoding.UTF8.GetBytes(jwtKey);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = false;
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ValidateIssuer = false,
        ValidateAudience = false,
        ClockSkew = TimeSpan.FromMinutes(5)
    };
});

// 4. CORS (Mobil Expo ve Web erişimi için)
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader();
    });
});

builder.Services.AddHttpClient();
builder.Services.AddHttpContextAccessor();
builder.Services.AddControllers(options =>
{
    options.Filters.Add<OgretmenAjanda.Api.Filters.AuditActionFilter>();
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// 5. Veritabanını İlklendir & Süper Admin'i Oluştur
using (var scope = app.Services.CreateScope())
{
    var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var backupService = scope.ServiceProvider.GetRequiredService<IBackupService>();
    try
    {
        var dbFile = Path.Combine(Directory.GetCurrentDirectory(), "ogretmenajanda.db");
        if (File.Exists(dbFile))
        {
            var todayPrefix = $"full_ogretmenajanda_{DateTime.UtcNow.AddHours(3):yyyyMMdd}";
            var existingToday = Directory.GetFiles(backupService.BackupsDirectory, $"{todayPrefix}*_safety.zip");
            if (existingToday.Length == 0)
            {
                await backupService.CreateFullBackupAsync(context, "safety", "Uygulama başlangıcı / şema güncellemesi öncesi otomatik güvenlik yedeği");
            }
        }
    }
    catch (Exception ex)
    {
        Console.WriteLine($"[Startup Safety Backup] Uyarı: {ex.Message}");
    }

    foreach (var colSql in new[]
    {
        "ALTER TABLE OptikSinavlar ADD COLUMN MgtestSablonKodu TEXT NULL;",
        "ALTER TABLE OptikSinavlar ADD COLUMN MgtestSablonJson TEXT NULL;",
        "ALTER TABLE Schools ADD COLUMN CanUseMgtest INTEGER NOT NULL DEFAULT 1;"
    })
    {
        try { await context.Database.ExecuteSqlRawAsync(colSql); } catch { }
    }

    await DbInitializer.InitializeAsync(context);

    // mgtest.db ilklendirme
    try
    {
        var mgDb = scope.ServiceProvider.GetRequiredService<mgtest.Data.ServerDbContext>();
        await mgDb.Database.EnsureCreatedAsync();
        await mgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS OptikSablonlar (
                Id INTEGER PRIMARY KEY AUTOINCREMENT,
                KullaniciId INTEGER NULL,
                SablonKodu TEXT NOT NULL,
                Ad TEXT NOT NULL,
                Preset TEXT NOT NULL DEFAULT 'custom',
                SablonJson TEXT NOT NULL,
                OlusturmaTarihi TEXT NOT NULL,
                GuncellemeTarihi TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS KayitliTestler (
                Id INTEGER PRIMARY KEY AUTOINCREMENT,
                KullaniciId INTEGER NOT NULL DEFAULT 0,
                TestAdi TEXT NOT NULL,
                DersAdi TEXT NULL,
                SoruSayisi INTEGER NOT NULL DEFAULT 20,
                GrupSayisi INTEGER NOT NULL DEFAULT 1,
                CevapAnahtariA TEXT NOT NULL,
                CevapAnahtariB TEXT NULL,
                CevapAnahtariC TEXT NULL,
                CevapAnahtariD TEXT NULL,
                OlusturmaTarihi TEXT NOT NULL,
                GuncellemeTarihi TEXT NOT NULL
            );
        ");
        foreach (var colSql in new[]
        {
            "ALTER TABLE Kullanicilar ADD COLUMN SoruBankasiYetkisi INTEGER NOT NULL DEFAULT 1;",
            "ALTER TABLE Kullanicilar ADD COLUMN OptikTasarimYetkisi INTEGER NOT NULL DEFAULT 1;",
            "ALTER TABLE Kullanicilar ADD COLUMN OptikOkumaYetkisi INTEGER NOT NULL DEFAULT 1;"
        })
        {
            try { await mgDb.Database.ExecuteSqlRawAsync(colSql); } catch { }
        }
        if (!await mgDb.Kullanicilar.AnyAsync(k => k.KullaniciAdi == "mg"))
        {
            var now = DateTime.Now;
            mgDb.Kullanicilar.Add(new mgtest.Models.Kullanici
            {
                KullaniciAdi = "mg",
                Ad = "Mehmet",
                Soyad = "Gültekin",
                Email = "mg@example.com",
                Sifre = "123456",
                KayitTarihi = now,
                SonKullanmaTarihi = now.AddYears(10),
                AktifMi = true,
                KullaniciTuru = mgtest.Models.KullaniciTuru.admin,
                VeriTabanSifresi = $"mg_{now:yyyy_MM_dd_HH_mm_ss}"
            });
            await mgDb.SaveChangesAsync();
        }
    }
    catch (Exception mgEx)
    {
        Console.WriteLine($"[mgtest.db Init] Uyarı: {mgEx.Message}");
    }
}

// 6. Statik Dosyalar (Fotoğrafların wwwroot/uploads üzerinden sunulması)
var uploadsDir = Path.Combine(app.Environment.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"), "uploads");
if (!Directory.Exists(uploadsDir))
{
    Directory.CreateDirectory(uploadsDir);
}

// Statik dosya MIME tipleri (.apk ve .wasm desteği)
var contentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".apk"] = "application/vnd.android.package-archive";
contentTypeProvider.Mappings[".wasm"] = "application/wasm";

var webRootDir = app.Environment.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
if (!Directory.Exists(webRootDir)) Directory.CreateDirectory(webRootDir);

app.UseDefaultFiles(new DefaultFilesOptions
{
    FileProvider = new PhysicalFileProvider(webRootDir)
});
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(webRootDir),
    ContentTypeProvider = contentTypeProvider
});

// Swagger geliştirme ve testte açık
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Öğretmen Ajandası API v1");
    c.RoutePrefix = "swagger";
});

app.UseCors("AllowAll");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Canlılık / Health Check Ucu
app.MapGet("/health", () => Results.Ok(new
{
    status = "OK",
    service = "Öğretmen Ajandası Hibrit REST API",
    version = "1.0.0",
    docs = "/swagger"
}));

// SPA Yönlendirmesi: /mgtest alt yolu ve ana uygulama
app.MapFallbackToFile("/mgtest/{*path:nonfile}", "mgtest/index.html");
app.MapFallbackToFile("index.html");

app.Run();
