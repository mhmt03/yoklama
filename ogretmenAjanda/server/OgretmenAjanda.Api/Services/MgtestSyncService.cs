using System;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;
using OgretmenAjanda.Api.Data;
using OgretmenAjanda.Api.Models;

namespace OgretmenAjanda.Api.Services
{
    public interface IMgtestSyncService
    {
        bool HasMgtestPermission(User user);
        Task<bool> IsSchoolAllowedMgtestAsync(User user);
        Task<Kullanici?> EnsureMgtestUserAsync(User user, string? plainPassword = null);
        Task SyncUsersExpiryAsync(IEnumerable<string> usernames, DateTime newExpiry);
    }

    public class MgtestSyncService : IMgtestSyncService
    {
        private readonly ServerDbContext _mgDb;
        private readonly AppDbContext _appDb;

        public MgtestSyncService(ServerDbContext mgDb, AppDbContext appDb)
        {
            _mgDb = mgDb;
            _appDb = appDb;
        }

        public async Task<bool> IsSchoolAllowedMgtestAsync(User user)
        {
            var role = (user.Role ?? string.Empty).ToUpperInvariant();
            if (role == UserRoles.SuperAdmin) return true;
            if (!user.SchoolId.HasValue || user.SchoolId.Value == Guid.Empty) return true;
            var school = await _appDb.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == user.SchoolId.Value);
            return school == null || school.CanUseMgtest;
        }

        public bool HasMgtestPermission(User user)
        {
            var role = (user.Role ?? string.Empty).ToUpperInvariant();
            if (role == UserRoles.SuperAdmin ||
                role == UserRoles.InstitutionAdmin ||
                role == UserRoles.SchoolAdmin ||
                role == UserRoles.Staff)
            {
                return true;
            }

            if (role == UserRoles.Teacher && !string.IsNullOrWhiteSpace(user.PermissionsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(user.PermissionsJson);
                    if (doc.RootElement.TryGetProperty("optik.mgtest", out var prop) &&
                        prop.ValueKind == JsonValueKind.True)
                    {
                        return true;
                    }
                }
                catch { }
            }

            return false;
        }

        public async Task<Kullanici?> EnsureMgtestUserAsync(User user, string? plainPassword = null)
        {
            if (user == null || string.IsNullOrWhiteSpace(user.Username)) return null;

            bool schoolAllowed = await IsSchoolAllowedMgtestAsync(user);
            bool hasPerm = schoolAllowed && HasMgtestPermission(user);
            var cleanUsername = user.Username.Trim();
            var lowerUsername = cleanUsername.ToLowerInvariant();

            var existing = await _mgDb.Kullanicilar
                .FirstOrDefaultAsync(k => k.KullaniciAdi.ToLower() == lowerUsername);

            if (existing == null && !hasPerm)
            {
                return null;
            }

            var parts = (user.FullName ?? cleanUsername).Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            string ad = parts.Length > 1 ? string.Join(" ", parts.Take(parts.Length - 1)) : (parts.FirstOrDefault() ?? cleanUsername);
            string soyad = parts.Length > 1 ? parts.Last() : "-";

            DateTime? schoolExpiry = null;
            if (user.SchoolId.HasValue && user.SchoolId.Value != Guid.Empty)
            {
                var sc = await _appDb.Schools.AsNoTracking().FirstOrDefaultAsync(s => s.Id == user.SchoolId.Value);
                schoolExpiry = sc?.LicenseExpiresAt;
            }
            DateTime targetExpiry = schoolExpiry ?? user.LicenseExpiresAt ?? DateTime.Now.AddYears(1);

            if (existing == null)
            {
                existing = new Kullanici
                {
                    KullaniciAdi = cleanUsername,
                    Sifre = !string.IsNullOrEmpty(plainPassword) ? plainPassword : "1234",
                    Ad = ad.Length > 100 ? ad.Substring(0, 100) : ad,
                    Soyad = soyad.Length > 100 ? soyad.Substring(0, 100) : soyad,
                    Email = !string.IsNullOrWhiteSpace(user.Email) ? user.Email.Trim() : $"{cleanUsername}@ogretmenajanda.local",
                    KayitTarihi = DateTime.Now,
                    SonKullanmaTarihi = targetExpiry,
                    AktifMi = user.IsActive,
                    KullaniciTuru = KullaniciTuru.user,
                    SoruBankasiYetkisi = true,
                    OptikTasarimYetkisi = true,
                    OptikOkumaYetkisi = true,
                    VeriTabanSifresi = $"{cleanUsername}_{Random.Shared.Next(10000, 99999)}"
                };
                _mgDb.Kullanicilar.Add(existing);
            }
            else
            {
                existing.Ad = ad.Length > 100 ? ad.Substring(0, 100) : ad;
                existing.Soyad = soyad.Length > 100 ? soyad.Substring(0, 100) : soyad;
                if (!string.IsNullOrWhiteSpace(user.Email)) existing.Email = user.Email.Trim();
                if (!string.IsNullOrEmpty(plainPassword)) existing.Sifre = plainPassword;
                existing.AktifMi = user.IsActive && hasPerm;
                if (!existing.KullaniciAdi.Equals("admin", StringComparison.OrdinalIgnoreCase) &&
                    !existing.KullaniciAdi.Equals("mg", StringComparison.OrdinalIgnoreCase))
                {
                    existing.KullaniciTuru = KullaniciTuru.user;
                    existing.SonKullanmaTarihi = targetExpiry;
                }
                if (hasPerm)
                {
                    existing.SoruBankasiYetkisi = true;
                    existing.OptikTasarimYetkisi = true;
                    existing.OptikOkumaYetkisi = true;
                }
            }

            await _mgDb.SaveChangesAsync();
            return existing;
        }

        public async Task SyncUsersExpiryAsync(IEnumerable<string> usernames, DateTime newExpiry)
        {
            var lowerSet = usernames
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Select(u => u.Trim().ToLowerInvariant())
                .Where(u => u != "admin" && u != "mg")
                .ToHashSet();

            if (lowerSet.Count == 0) return;

            var mgUsers = await _mgDb.Kullanicilar
                .Where(k => lowerSet.Contains(k.KullaniciAdi.ToLower()))
                .ToListAsync();

            if (mgUsers.Count == 0) return;

            foreach (var k in mgUsers)
            {
                k.SonKullanmaTarihi = newExpiry;
            }
            await _mgDb.SaveChangesAsync();
        }
    }
}
