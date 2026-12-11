using System.Data;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;

namespace mgtest.Services
{
    public class BankaDonusturucuService : IBankaDonusturucuService
    {
        private readonly ServerDbContext _serverDbContext;
        private readonly IEncryptionService _encryptionService;
        private readonly IFileLogService _fileLogService;
        private readonly IConfiguration _configuration;
        private readonly string _tempFolder;

        private static readonly Regex ImgSrcRegex = new Regex(@"<img[^>]+src=[""']([^""']+)[""']", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex HtmlTagRegex = new Regex(@"<[^>]+>", RegexOptions.Compiled);

        public BankaDonusturucuService(
            ServerDbContext serverDbContext,
            IEncryptionService encryptionService,
            IFileLogService fileLogService,
            IConfiguration configuration)
        {
            _serverDbContext = serverDbContext;
            _encryptionService = encryptionService;
            _fileLogService = fileLogService;
            _configuration = configuration;
            
            _tempFolder = configuration["AppSettings:TempFileFolder"] ?? "TempFiles";
            if (!Directory.Exists(_tempFolder))
            {
                Directory.CreateDirectory(_tempFolder);
            }
        }

        public async Task<DosyaSemaSonuc> SemaAnalizEtAsync(Stream fileStream)
        {
            var tempForeignFile = Path.Combine(_tempFolder, $"inspect_{Guid.NewGuid()}.db");
            try
            {
                using (var fs = new FileStream(tempForeignFile, FileMode.Create, FileAccess.Write))
                {
                    await fileStream.CopyToAsync(fs);
                }

                var connectionString = $"Data Source={tempForeignFile};Mode=ReadOnly;";
                using var connection = new SqliteConnection(connectionString);
                await connection.OpenAsync();

                var tablolar = new List<TabloSemaBilgisi>();

                // Tabloları listele
                using (var cmd = connection.CreateCommand())
                {
                    cmd.CommandText = "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;";
                    using var reader = await cmd.ExecuteReaderAsync();
                    while (await reader.ReadAsync())
                    {
                        var tableName = reader.GetString(0);
                        tablolar.Add(new TabloSemaBilgisi { TabloAdi = tableName });
                    }
                }

                // Her tablonun kolonlarını ve satır sayısını al
                foreach (var tbl in tablolar)
                {
                    // Kolonlar
                    using (var cmdCols = connection.CreateCommand())
                    {
                        cmdCols.CommandText = $"PRAGMA table_info(\"{tbl.TabloAdi.Replace("\"", "\"\"")}\");";
                        using var readerCols = await cmdCols.ExecuteReaderAsync();
                        while (await readerCols.ReadAsync())
                        {
                            var colName = readerCols["name"]?.ToString() ?? "";
                            tbl.Kolonlar.Add(colName);
                        }
                    }

                    // Satır sayısı
                    try
                    {
                        using var cmdCount = connection.CreateCommand();
                        cmdCount.CommandText = $"SELECT COUNT(*) FROM \"{tbl.TabloAdi.Replace("\"", "\"\"")}\";";
                        var countObj = await cmdCount.ExecuteScalarAsync();
                        tbl.SatirSayisi = Convert.ToInt32(countObj);
                    }
                    catch
                    {
                        tbl.SatirSayisi = 0;
                    }

                    // İlk satırdan örnek değerler (başlık eşleştirmesini kolaylaştırmak için)
                    try
                    {
                        using var cmdSample = connection.CreateCommand();
                        cmdSample.CommandText = $"SELECT * FROM \"{tbl.TabloAdi.Replace("\"", "\"\"")}\" LIMIT 1;";
                        using var rdrSample = await cmdSample.ExecuteReaderAsync();
                        if (await rdrSample.ReadAsync())
                        {
                            for (int i = 0; i < rdrSample.FieldCount; i++)
                            {
                                var cName = rdrSample.GetName(i);
                                var rawVal = rdrSample.IsDBNull(i) ? "" : (rdrSample.GetValue(i)?.ToString() ?? "");
                                string preview;
                                if (rawVal.Contains("data:image", StringComparison.OrdinalIgnoreCase) || rawVal.Contains("<img", StringComparison.OrdinalIgnoreCase))
                                    preview = "[Görsel / HTML]";
                                else
                                    preview = HtmlTagRegex.Replace(rawVal, " ").Trim();
                                if (preview.Length > 60) preview = preview.Substring(0, 60) + "...";
                                tbl.OrnekDegerler[cName] = preview;
                            }
                        }
                    }
                    catch { }
                }

                return new DosyaSemaSonuc
                {
                    Basarili = true,
                    Tablolar = tablolar
                };
            }
            catch (Exception ex)
            {
                return new DosyaSemaSonuc
                {
                    Basarili = false,
                    Mesaj = "Veritabanı analiz edilirken hata oluştu: " + ex.Message
                };
            }
            finally
            {
                try
                {
                    if (File.Exists(tempForeignFile)) File.Delete(tempForeignFile);
                }
                catch { }
            }
        }

        public async Task<BankaDonusturSonuc> DonusturAsync(int adminKullaniciId, Stream fileStream, BankaDonusturmeAyarlari ayarlar)
        {
            var sonuc = new BankaDonusturSonuc();
            var tempForeignFile = Path.Combine(_tempFolder, $"convert_src_{Guid.NewGuid()}.db");
            var tempMgDbPath = Path.Combine(_tempFolder, $"convert_dest_{Guid.NewGuid()}.mg");
            var dosyaId = Guid.NewGuid().ToString();

            try
            {
                // 1. Admin kullanıcısını doğrula
                var admin = await _serverDbContext.Kullanicilar.FindAsync(adminKullaniciId);
                if (admin == null || string.IsNullOrEmpty(admin.VeriTabanSifresi))
                {
                    sonuc.Basarili = false;
                    sonuc.Mesaj = "Admin kullanıcısı veya veritabanı şifresi bulunamadı.";
                    return sonuc;
                }

                // 2. Yüklenen yabancı dosyayı diske kaydet
                using (var fs = new FileStream(tempForeignFile, FileMode.Create, FileAccess.Write))
                {
                    await fileStream.CopyToAsync(fs);
                }

                // 3. Yabancı dosyayı SQLite olarak aç
                var foreignConnStr = $"Data Source={tempForeignFile};Mode=ReadOnly;";
                using (var foreignConn = new SqliteConnection(foreignConnStr))
                {
                    await foreignConn.OpenAsync();

                    // Tablo var mı kontrol et
                    var tableExists = false;
                    using (var cmdCheck = foreignConn.CreateCommand())
                    {
                        cmdCheck.CommandText = "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND LOWER(name) = LOWER(@tableName);";
                        cmdCheck.Parameters.AddWithValue("@tableName", ayarlar.SoruTabloAdi.Trim());
                        tableExists = Convert.ToInt32(await cmdCheck.ExecuteScalarAsync()) > 0;
                    }

                    if (!tableExists)
                    {
                        sonuc.Basarili = false;
                        sonuc.Mesaj = $"Yüklediğiniz (kaynak) veritabanı dosyasında '{ayarlar.SoruTabloAdi}' isimli tablo bulunamadı!";
                        return sonuc;
                    }

                    // Kolonları çek ve doğrula
                    var mevcutKolonlar = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    using (var cmdCols = foreignConn.CreateCommand())
                    {
                        cmdCols.CommandText = $"PRAGMA table_info(\"{ayarlar.SoruTabloAdi.Replace("\"", "\"\"")}\");";
                        using var rdrCols = await cmdCols.ExecuteReaderAsync();
                        while (await rdrCols.ReadAsync())
                        {
                            mevcutKolonlar.Add(rdrCols["name"]?.ToString() ?? "");
                        }
                    }

                    // Zorunlu Soru Metni veya Resmi Kolonunu doğrula
                    var hasMetinCol = !string.IsNullOrWhiteSpace(ayarlar.SoruMetniVeyaResmiKolon) && mevcutKolonlar.Contains(ayarlar.SoruMetniVeyaResmiKolon.Trim());
                    var hasResimCol = !string.IsNullOrWhiteSpace(ayarlar.SoruResmiKolon) && mevcutKolonlar.Contains(ayarlar.SoruResmiKolon.Trim());
                    if (!hasMetinCol && !hasResimCol)
                    {
                        sonuc.Basarili = false;
                        sonuc.Mesaj = $"'{ayarlar.SoruTabloAdi}' tablosunda geçerli bir Soru Metni veya Soru Resmi kolonu bulunamadı!";
                        return sonuc;
                    }

                    // Konu tablosu varsa konuları haritala
                    var konuMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                    if (!string.IsNullOrWhiteSpace(ayarlar.KonuTabloAdi) &&
                        !string.IsNullOrWhiteSpace(ayarlar.KonuTabloIdKolon) &&
                        !string.IsNullOrWhiteSpace(ayarlar.KonuTabloAdiKolon))
                    {
                        try
                        {
                            using var cmdKonular = foreignConn.CreateCommand();
                            cmdKonular.CommandText = $"SELECT \"{ayarlar.KonuTabloIdKolon.Replace("\"", "\"\"")}\", \"{ayarlar.KonuTabloAdiKolon.Replace("\"", "\"\"")}\" FROM \"{ayarlar.KonuTabloAdi.Replace("\"", "\"\"")}\";";
                            using var rdrKonular = await cmdKonular.ExecuteReaderAsync();
                            while (await rdrKonular.ReadAsync())
                            {
                                var kId = rdrKonular[0]?.ToString()?.Trim() ?? "";
                                var kAd = rdrKonular[1]?.ToString()?.Trim() ?? "";
                                if (!string.IsNullOrEmpty(kId) && !konuMap.ContainsKey(kId))
                                {
                                    konuMap[kId] = kAd;
                                }
                            }
                        }
                        catch (Exception ex)
                        {
                            sonuc.UyariListesi.Add($"Konu tablosu '{ayarlar.KonuTabloAdi}' okunamadı: {ex.Message}");
                        }
                    }

                    // Soruları oku
                    var okunacakSorular = new List<Soru>();
                    var uniqueKonular = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
                    var konuSayac = 1;

                    using (var cmdSorular = foreignConn.CreateCommand())
                    {
                        cmdSorular.CommandText = $"SELECT * FROM \"{ayarlar.SoruTabloAdi.Replace("\"", "\"\"")}\";";
                        using var rdr = await cmdSorular.ExecuteReaderAsync();
                        var sira = 1;

                        while (await rdr.ReadAsync())
                        {
                            sonuc.ToplamSoruSayisi++;

                            // Soru metni / resmi ayıkla
                            var soruRaw = hasMetinCol
                                ? (rdr[ayarlar.SoruMetniVeyaResmiKolon!.Trim()]?.ToString() ?? "")
                                : "";
                            var (soruMetni, soruResmi, soruMetniAyriMi) = AyiklaMetinVeResim(soruRaw);

                            if (hasResimCol)
                            {
                                var resimRawObj = rdr[ayarlar.SoruResmiKolon!.Trim()];
                                if (resimRawObj is byte[] imgBytes && imgBytes.Length > 0)
                                {
                                    soruResmi = "data:image/png;base64," + Convert.ToBase64String(imgBytes);
                                }
                                else if (resimRawObj != null && resimRawObj != DBNull.Value)
                                {
                                    var resimStr = resimRawObj.ToString()?.Trim() ?? "";
                                    if (!string.IsNullOrEmpty(resimStr))
                                    {
                                        var imgMatch = ImgSrcRegex.Match(resimStr);
                                        if (imgMatch.Success)
                                            soruResmi = imgMatch.Groups[1].Value;
                                        else if (resimStr.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) || resimStr.StartsWith("http", StringComparison.OrdinalIgnoreCase))
                                            soruResmi = resimStr;
                                        else
                                            soruResmi = "data:image/png;base64," + resimStr;
                                    }
                                }
                                soruMetniAyriMi = !string.IsNullOrWhiteSpace(soruMetni) && !string.IsNullOrWhiteSpace(soruResmi);
                            }

                            if (ayarlar.VarsayilanSoruMetniAyriMi.HasValue)
                            {
                                soruMetniAyriMi = ayarlar.VarsayilanSoruMetniAyriMi.Value;
                            }

                            // Şıklar (Varsa)
                            var sikA = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.SikAKolon);
                            var sikB = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.SikBKolon);
                            var sikC = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.SikCKolon);
                            var sikD = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.SikDKolon);
                            var sikE = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.SikEKolon);

                            var ayriSikVarMi = ayarlar.VarsayilanSiklarAyriMi
                                ?? (!string.IsNullOrWhiteSpace(sikA) || !string.IsNullOrWhiteSpace(sikB));

                            // Doğru Cevap
                            var dogruCevap = !string.IsNullOrWhiteSpace(ayarlar.VarsayilanDogruCevap)
                                ? NormalizeDogruCevap(ayarlar.VarsayilanDogruCevap)
                                : "A";
                            if (!string.IsNullOrWhiteSpace(ayarlar.DogruCevapKolon) && mevcutKolonlar.Contains(ayarlar.DogruCevapKolon))
                            {
                                var dcRaw = rdr[ayarlar.DogruCevapKolon];
                                dogruCevap = NormalizeDogruCevap(dcRaw);
                            }

                            // Zorluk Derecesi
                            var zorluk = !string.IsNullOrWhiteSpace(ayarlar.VarsayilanZorluk)
                                ? NormalizeZorluk(ayarlar.VarsayilanZorluk)
                                : ZorlukSeviye.orta;
                            if (!string.IsNullOrWhiteSpace(ayarlar.ZorlukKolon) && mevcutKolonlar.Contains(ayarlar.ZorlukKolon))
                            {
                                var zorlukRaw = rdr[ayarlar.ZorlukKolon];
                                zorluk = NormalizeZorluk(zorlukRaw);
                            }

                            // Konu tespiti
                            var konuAdi = "Genel Konu";
                            if (!string.IsNullOrWhiteSpace(ayarlar.SoruKonuKolon) && mevcutKolonlar.Contains(ayarlar.SoruKonuKolon))
                            {
                                var rawKonuDeger = rdr[ayarlar.SoruKonuKolon]?.ToString()?.Trim(',', ' ') ?? "";
                                if (!string.IsNullOrEmpty(rawKonuDeger))
                                {
                                    if (konuMap.TryGetValue(rawKonuDeger, out var haritalanmisKonu))
                                    {
                                        konuAdi = haritalanmisKonu;
                                    }
                                    else
                                    {
                                        konuAdi = rawKonuDeger;
                                    }
                                }
                            }

                            if (!uniqueKonular.TryGetValue(konuAdi, out var konuId))
                            {
                                konuId = konuSayac++;
                                uniqueKonular[konuAdi] = konuId;
                            }

                            var kaynakDeger = OkuKolonMetni(rdr, mevcutKolonlar, ayarlar.KaynakKolon);
                            if (string.IsNullOrWhiteSpace(kaynakDeger))
                            {
                                kaynakDeger = !string.IsNullOrWhiteSpace(ayarlar.SabitKaynak)
                                    ? ayarlar.SabitKaynak.Trim()
                                    : (!string.IsNullOrWhiteSpace(ayarlar.BankaAdi) ? ayarlar.BankaAdi : "Yabancı Banka");
                            }

                            var yeniSoru = new Soru
                            {
                                DersId = 1,
                                KonuId = konuId,
                                KazanimId = 1,
                                SoruMetni = soruMetni,
                                SoruResmi = soruResmi,
                                SoruMetniAyriMi = soruMetniAyriMi,
                                SikkarAyriMi = ayriSikVarMi,
                                ASikkiMetni = ayriSikVarMi ? sikA : null,
                                BSikkiMetni = ayriSikVarMi ? sikB : null,
                                CSikkiMetni = ayriSikVarMi ? sikC : null,
                                DSikkiMetni = ayriSikVarMi ? sikD : null,
                                ESikkiMetni = ayriSikVarMi ? sikE : null,
                                DogruCevapSikki = dogruCevap,
                                ZorlukSeviye = zorluk,
                                Sira = sira++,
                                YuklenmeTarihi = DateTime.Now,
                                TarihOlusturma = DateTime.Now,
                                Aciklama = "Yabancı bankadan dönüştürüldü",
                                Kaynak = kaynakDeger,
                                Etiket = "içe-aktarılan"
                            };

                            okunacakSorular.Add(yeniSoru);
                        }
                    }

                    if (okunacakSorular.Count == 0)
                    {
                        sonuc.Basarili = false;
                        sonuc.Mesaj = "Tabloda dönüştürülecek herhangi bir soru kaydı bulunamadı.";
                        return sonuc;
                    }

                    // 4. Hedef .mg SQLite Veritabanını Oluştur
                    var destConnStr = $"Data Source={tempMgDbPath}";
                    var escapedPassword = admin.VeriTabanSifresi.Replace("'", "''");

                    using (var destConn = new SqliteConnection(destConnStr))
                    {
                        await destConn.OpenAsync();

                        // Şifreleme kaldırıldı, sql.js ile uyumluluk için düz SQLite olarak oluşturuyoruz


                        var optionsBuilder = new DbContextOptionsBuilder<mgtestDbContext>();
                        optionsBuilder.UseSqlite(destConn);

                        using (var destContext = new mgtestDbContext(optionsBuilder.Options))
                        {
                            await destContext.Database.EnsureCreatedAsync();

                            // Metadata ekle
                            destContext.DosyaMetadata.Add(new DosyaMetadata
                            {
                                SifreliKullaniciId = adminKullaniciId.ToString(),
                                DosyaId = dosyaId,
                                BankaAdi = ayarlar.BankaAdi,
                                OlusturmaTarihi = DateTime.Now,
                                SonDuzenleme = DateTime.Now,
                                DosyaHash = ""
                            });

                            // Ayarlar ekle
                            destContext.BankaAyarlari.Add(new BankaAyarlari
                            {
                                BankaAdi = ayarlar.BankaAdi,
                                Aciklama = $"Dönüştürüldü ({DateTime.Now:dd.MM.yyyy HH:mm})",
                                OlusturmaTarihi = DateTime.Now,
                                SonDuzenleme = DateTime.Now,
                                VarsayilanSutunSayisi = 2,
                                VarsayilanAnahtarEkle = true
                            });

                            // Ders ekle
                            var dersAdi = string.IsNullOrWhiteSpace(ayarlar.VarsayilanDersAdi) ? "Genel" : ayarlar.VarsayilanDersAdi.Trim();
                            destContext.Dersler.Add(new Ders
                            {
                                Id = 1,
                                DersAdi = dersAdi,
                                EklemeTarihi = DateTime.Now
                            });

                            // Konuları ekle
                            foreach (var item in uniqueKonular)
                            {
                                destContext.Konular.Add(new Konu
                                {
                                    Id = item.Value,
                                    DersId = 1,
                                    KonuAdi = item.Key,
                                    EklemeTarihi = DateTime.Now
                                });
                            }

                            // Varsayılan Kazanım ekle
                            destContext.Kazanimlar.Add(new Kazanim
                            {
                                Id = 1,
                                DersId = 1,
                                KonuId = uniqueKonular.Values.FirstOrDefault(1),
                                KazanimAdi = "Genel Kazanım",
                                EklemeTarihi = DateTime.Now
                            });

                            // Soruları toplu ekle
                            destContext.Sorular.AddRange(okunacakSorular);

                            await destContext.SaveChangesAsync();
                        }

                        await destConn.CloseAsync();
                        SqliteConnection.ClearPool(destConn);
                    }

                    SqliteConnection.ClearAllPools();

                    // 5. Dosyayı doğrudan nihai .mg formatına taşıyoruz (Şifreleme iptal edildi)
                    var finalMgPath = Path.Combine(_tempFolder, $"{dosyaId}.mg");
                    File.Move(tempMgDbPath, finalMgPath, true);

                    // 6. Kullanıcı Bankalarına Kaydet
                    var kullaniciBankasi = new KullaniciBankasi
                    {
                        KullaniciId = adminKullaniciId,
                        BankaAdi = ayarlar.BankaAdi,
                        DosyaId = dosyaId,
                        OlusturmaTarihi = DateTime.Now
                    };
                    _serverDbContext.KullaniciBankalari.Add(kullaniciBankasi);
                    await _serverDbContext.SaveChangesAsync();

                    await _fileLogService.LogFileCreated(adminKullaniciId, dosyaId, ayarlar.BankaAdi, admin.VeriTabanSifresi, finalMgPath);

                    sonuc.Basarili = true;
                    sonuc.Mesaj = $"{okunacakSorular.Count} adet soru başarıyla .mg biçimine dönüştürüldü.";
                    sonuc.DosyaAdi = $"{ayarlar.BankaAdi}.mg";
                    sonuc.DosyaId = dosyaId;
                    sonuc.DonusturulenSoruSayisi = okunacakSorular.Count;
                    sonuc.DownloadUrl = $"/Admin/DownloadConvertedBank?dosyaId={dosyaId}";

                    return sonuc;
                }
            }
            catch (Exception ex)
            {
                sonuc.Basarili = false;
                sonuc.Mesaj = "Dönüştürme sırasında beklenmeyen bir hata oluştu: " + ex.Message;
                return sonuc;
            }
            finally
            {
                SqliteConnection.ClearAllPools();
                // Geçici dosyaları temizle
                try
                {
                    if (File.Exists(tempForeignFile)) File.Delete(tempForeignFile);
                    if (File.Exists(tempMgDbPath)) File.Delete(tempMgDbPath);
                }
                catch { }
            }
        }

        private static (string metin, string resim, bool metinAyriMi) AyiklaMetinVeResim(string rawContent)
        {
            if (string.IsNullOrWhiteSpace(rawContent))
                return ("", "", false);

            var imgMatch = ImgSrcRegex.Match(rawContent);
            if (imgMatch.Success)
            {
                var src = imgMatch.Groups[1].Value.Trim();
                
                // HTML etiketlerini ve <img> etiketini tamamen kaldırarak salt metni bul
                var htmlWithoutImg = Regex.Replace(rawContent, @"<img[^>]*>", "", RegexOptions.IgnoreCase);
                var plainText = HtmlTagRegex.Replace(htmlWithoutImg, " ")
                    .Replace("&nbsp;", " ")
                    .Replace("\r\n", " ")
                    .Replace("\n", " ")
                    .Trim();

                return (plainText, src, !string.IsNullOrWhiteSpace(plainText));
            }

            // Eğer HTML tag yoksa ve düz metinse
            var stripped = HtmlTagRegex.Replace(rawContent, " ").Replace("&nbsp;", " ").Trim();
            
            // Eğer doğrudan base64 resim stringi girilmişse
            if (rawContent.StartsWith("data:image/") || rawContent.StartsWith("iVBORw0KGgo") || rawContent.StartsWith("/9j/"))
            {
                return ("", rawContent, false);
            }

            return (stripped, "", true);
        }

        private static string? OkuKolonMetni(SqliteDataReader rdr, HashSet<string> mevcutKolonlar, string? kolonAdi)
        {
            if (string.IsNullOrWhiteSpace(kolonAdi) || !mevcutKolonlar.Contains(kolonAdi.Trim()))
                return null;

            var val = rdr[kolonAdi.Trim()]?.ToString()?.Trim();
            if (string.IsNullOrWhiteSpace(val)) return null;

            return HtmlTagRegex.Replace(val, " ").Replace("&nbsp;", " ").Trim();
        }

        private static string NormalizeDogruCevap(object? rawVal)
        {
            if (rawVal == null || rawVal == DBNull.Value) return "A";

            var str = rawVal.ToString()?.Trim().ToUpperInvariant() ?? "";
            if (string.IsNullOrEmpty(str)) return "A";

            // "1.0" gibi ondalıklı sayı veya "01", "1)", "A)" gibi ekleri temizle
            if (double.TryParse(str, System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out var num))
            {
                var intVal = (int)Math.Round(num);
                return intVal switch
                {
                    1 => "A",
                    2 => "B",
                    3 => "C",
                    4 => "D",
                    5 => "E",
                    6 => "F",
                    _ => "A"
                };
            }

            var cleaned = str.TrimEnd('.', ')', ':', ' ').Trim();
            if (cleaned.Length > 1)
            {
                var m = Regex.Match(cleaned, @"\b([A-F]|[1-6])\b");
                if (m.Success) cleaned = m.Groups[1].Value;
            }

            return cleaned switch
            {
                "1" or "01" or "A" => "A",
                "2" or "02" or "B" => "B",
                "3" or "03" or "C" => "C",
                "4" or "04" or "D" => "D",
                "5" or "05" or "E" => "E",
                "6" or "06" or "F" => "F",
                _ => "A"
            };
        }

        private static ZorlukSeviye NormalizeZorluk(object? rawVal)
        {
            if (rawVal == null || rawVal == DBNull.Value) return ZorlukSeviye.orta;

            var str = rawVal.ToString()?.Trim().ToLowerInvariant() ?? "";
            return str switch
            {
                "1" or "cokkolay" or "çok kolay" => ZorlukSeviye.cokKolay,
                "2" or "kolay" => ZorlukSeviye.kolay,
                "3" or "orta" => ZorlukSeviye.orta,
                "4" or "zor" => ZorlukSeviye.zor,
                "5" or "cokzor" or "çok zor" => ZorlukSeviye.cokZor,
                _ => ZorlukSeviye.orta
            };
        }
    }
}
