using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using mgtest.Data;
using mgtest.Models;

namespace mgtest.Controllers
{
    [ApiController]
    [Route("api/mgtest/curriculum")]
    public class ApiCurriculumController : ControllerBase
    {
        private readonly ServerDbContext _db;

        public ApiCurriculumController(ServerDbContext db)
        {
            _db = db;
        }

        public record DersCreateRequest(int KullaniciId, string DersAdi);
        public record DersUpdateRequest(int KullaniciId, string DersAdi);
        public record KonuCreateRequest(int KullaniciId, int DersId, string KonuAdi);
        public record KonuUpdateRequest(int KullaniciId, string KonuAdi);
        public record KazanimCreateRequest(int KullaniciId, int DersId, int KonuId, string KazanimAdi);
        public record KazanimUpdateRequest(int KullaniciId, string KazanimAdi);

        [HttpGet("{kullaniciId:int}")]
        public async Task<IActionResult> GetUserCurriculum(int kullaniciId)
        {
            if (kullaniciId <= 0)
                return BadRequest(new { message = "Geçersiz kullanıcı." });

            var dersler = await _db.UserDersleri
                .Where(d => d.KullaniciId == kullaniciId)
                .OrderBy(d => d.Ders)
                .Select(d => new { id = d.Id, dersAdi = d.Ders })
                .ToListAsync();

            var konular = await _db.UserKonulari
                .Where(k => k.KullaniciId == kullaniciId)
                .OrderBy(k => k.Konu)
                .Select(k => new { id = k.Id, dersId = k.DersId, konuAdi = k.Konu })
                .ToListAsync();

            var kazanimlar = await _db.UserKazanimlari
                .Where(kz => kz.KullaniciId == kullaniciId)
                .OrderBy(kz => kz.Kazanim)
                .Select(kz => new { id = kz.Id, dersId = kz.DersId, konuId = kz.KonuId, kazanimAdi = kz.Kazanim })
                .ToListAsync();

            return Ok(new { dersler, konular, kazanimlar });
        }

        [HttpPost("ders")]
        public async Task<IActionResult> AddDers([FromBody] DersCreateRequest req)
        {
            if (req.KullaniciId <= 0 || string.IsNullOrWhiteSpace(req.DersAdi))
                return BadRequest(new { message = "Kullanıcı ve ders adı zorunludur." });

            var ders = new UserDers
            {
                KullaniciId = req.KullaniciId,
                Ders = req.DersAdi.Trim(),
                EklemeTarihi = DateTime.Now
            };
            _db.UserDersleri.Add(ders);
            await _db.SaveChangesAsync();

            return Ok(new { id = ders.Id, dersAdi = ders.Ders });
        }

        [HttpPut("ders/{id:int}")]
        public async Task<IActionResult> UpdateDers(int id, [FromBody] DersUpdateRequest req)
        {
            if (req.KullaniciId <= 0 || string.IsNullOrWhiteSpace(req.DersAdi))
                return BadRequest(new { message = "Geçersiz veri." });

            var ders = await _db.UserDersleri.FirstOrDefaultAsync(d => d.Id == id && d.KullaniciId == req.KullaniciId);
            if (ders == null)
                return NotFound(new { message = "Ders bulunamadı." });

            ders.Ders = req.DersAdi.Trim();
            await _db.SaveChangesAsync();
            return Ok(new { id = ders.Id, dersAdi = ders.Ders });
        }

        [HttpDelete("ders/{id:int}")]
        public async Task<IActionResult> DeleteDers(int id, [FromQuery] int kullaniciId)
        {
            var ders = await _db.UserDersleri.FirstOrDefaultAsync(d => d.Id == id && d.KullaniciId == kullaniciId);
            if (ders == null)
                return NotFound(new { message = "Ders bulunamadı." });

            var konular = await _db.UserKonulari.Where(k => k.DersId == id && k.KullaniciId == kullaniciId).ToListAsync();
            var konuIds = konular.Select(k => k.Id).ToList();
            var kazanimlar = await _db.UserKazanimlari
                .Where(kz => kz.KullaniciId == kullaniciId && (kz.DersId == id || konuIds.Contains(kz.KonuId)))
                .ToListAsync();

            _db.UserKazanimlari.RemoveRange(kazanimlar);
            _db.UserKonulari.RemoveRange(konular);
            _db.UserDersleri.Remove(ders);
            await _db.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        [HttpPost("konu")]
        public async Task<IActionResult> AddKonu([FromBody] KonuCreateRequest req)
        {
            if (req.KullaniciId <= 0 || req.DersId <= 0 || string.IsNullOrWhiteSpace(req.KonuAdi))
                return BadRequest(new { message = "Ders ve konu adı zorunludur." });

            var ders = await _db.UserDersleri.FirstOrDefaultAsync(d => d.Id == req.DersId && d.KullaniciId == req.KullaniciId);
            if (ders == null)
                return NotFound(new { message = "Ders bulunamadı." });

            var konu = new UserKonu
            {
                KullaniciId = req.KullaniciId,
                DersId = req.DersId,
                Konu = req.KonuAdi.Trim(),
                EklemeTarihi = DateTime.Now
            };
            _db.UserKonulari.Add(konu);
            await _db.SaveChangesAsync();

            return Ok(new { id = konu.Id, dersId = konu.DersId, konuAdi = konu.Konu });
        }

        [HttpPut("konu/{id:int}")]
        public async Task<IActionResult> UpdateKonu(int id, [FromBody] KonuUpdateRequest req)
        {
            if (req.KullaniciId <= 0 || string.IsNullOrWhiteSpace(req.KonuAdi))
                return BadRequest(new { message = "Geçersiz veri." });

            var konu = await _db.UserKonulari.FirstOrDefaultAsync(k => k.Id == id && k.KullaniciId == req.KullaniciId);
            if (konu == null)
                return NotFound(new { message = "Konu bulunamadı." });

            konu.Konu = req.KonuAdi.Trim();
            await _db.SaveChangesAsync();
            return Ok(new { id = konu.Id, dersId = konu.DersId, konuAdi = konu.Konu });
        }

        [HttpDelete("konu/{id:int}")]
        public async Task<IActionResult> DeleteKonu(int id, [FromQuery] int kullaniciId)
        {
            var konu = await _db.UserKonulari.FirstOrDefaultAsync(k => k.Id == id && k.KullaniciId == kullaniciId);
            if (konu == null)
                return NotFound(new { message = "Konu bulunamadı." });

            var kazanimlar = await _db.UserKazanimlari
                .Where(kz => kz.KonuId == id && kz.KullaniciId == kullaniciId)
                .ToListAsync();

            _db.UserKazanimlari.RemoveRange(kazanimlar);
            _db.UserKonulari.Remove(konu);
            await _db.SaveChangesAsync();
            return Ok(new { ok = true });
        }

        [HttpPost("kazanim")]
        public async Task<IActionResult> AddKazanim([FromBody] KazanimCreateRequest req)
        {
            if (req.KullaniciId <= 0 || req.KonuId <= 0 || string.IsNullOrWhiteSpace(req.KazanimAdi))
                return BadRequest(new { message = "Konu ve kazanım adı zorunludur." });

            var konu = await _db.UserKonulari.FirstOrDefaultAsync(k => k.Id == req.KonuId && k.KullaniciId == req.KullaniciId);
            if (konu == null)
                return NotFound(new { message = "Konu bulunamadı." });

            var kazanim = new UserKazanim
            {
                KullaniciId = req.KullaniciId,
                DersId = req.DersId > 0 ? req.DersId : konu.DersId,
                KonuId = req.KonuId,
                Kazanim = req.KazanimAdi.Trim(),
                EklemeTarihi = DateTime.Now
            };
            _db.UserKazanimlari.Add(kazanim);
            await _db.SaveChangesAsync();

            return Ok(new { id = kazanim.Id, dersId = kazanim.DersId, konuId = kazanim.KonuId, kazanimAdi = kazanim.Kazanim });
        }

        [HttpPut("kazanim/{id:int}")]
        public async Task<IActionResult> UpdateKazanim(int id, [FromBody] KazanimUpdateRequest req)
        {
            if (req.KullaniciId <= 0 || string.IsNullOrWhiteSpace(req.KazanimAdi))
                return BadRequest(new { message = "Geçersiz veri." });

            var kazanim = await _db.UserKazanimlari.FirstOrDefaultAsync(kz => kz.Id == id && kz.KullaniciId == req.KullaniciId);
            if (kazanim == null)
                return NotFound(new { message = "Kazanım bulunamadı." });

            kazanim.Kazanim = req.KazanimAdi.Trim();
            await _db.SaveChangesAsync();
            return Ok(new { id = kazanim.Id, dersId = kazanim.DersId, konuId = kazanim.KonuId, kazanimAdi = kazanim.Kazanim });
        }

        [HttpDelete("kazanim/{id:int}")]
        public async Task<IActionResult> DeleteKazanim(int id, [FromQuery] int kullaniciId)
        {
            var kazanim = await _db.UserKazanimlari.FirstOrDefaultAsync(kz => kz.Id == id && kz.KullaniciId == kullaniciId);
            if (kazanim == null)
                return NotFound(new { message = "Kazanım bulunamadı." });

            _db.UserKazanimlari.Remove(kazanim);
            await _db.SaveChangesAsync();
            return Ok(new { ok = true });
        }
    }
}

