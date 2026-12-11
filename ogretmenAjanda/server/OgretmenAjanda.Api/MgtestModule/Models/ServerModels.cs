using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace mgtest.Models
{
    // Kullan�c� t�r� enum
    public enum KullaniciTuru
    {
        user,
        admin,
        kisitliUser
    }

    // Kullan�c� bilgileri - Server DB'de
    public class Kullanici
    {
        [Key]
        public int Id { get; set; }

        [Required(ErrorMessage = "Kullan�c� ad� zorunludur")]
        [StringLength(50)]
        public string KullaniciAdi { get; set; } = string.Empty;

        [Required(ErrorMessage = "�ifre zorunludur")]
        [StringLength(255)]
        public string Sifre { get; set; } = string.Empty; // Hash'lenmi�

        [Required]
        [StringLength(100)]
        public string Ad { get; set; } = string.Empty;

        [Required]
        [StringLength(100)]
        public string Soyad { get; set; } = string.Empty;

        [Required]
        [EmailAddress]
        [StringLength(255)]
        public string Email { get; set; } = string.Empty;

        public DateTime KayitTarihi { get; set; } = DateTime.Now;

        public DateTime SonKullanmaTarihi { get; set; } = DateTime.Now.AddMonths(1);

        public bool AktifMi { get; set; } = true;

        [Required]
        [StringLength(100)]
        public string VeriTabanSifresi { get; set; } = string.Empty; // KullaniciAdi + rastgele sayi

        [Required]
        public KullaniciTuru KullaniciTuru { get; set; } = KullaniciTuru.kisitliUser;

        public bool SoruBankasiYetkisi { get; set; } = true;
        public bool OptikTasarimYetkisi { get; set; } = true;
        public bool OptikOkumaYetkisi { get; set; } = true;

        // Kullan�c�n�n olu�turdu�u soru bankalar�
        public virtual ICollection<KullaniciBankasi> SoruBankalari { get; set; } = new List<KullaniciBankasi>();

        // Kullan�c�n�n ders �al��malar�
        public virtual ICollection<UserDers> UserDersleri { get; set; } = new List<UserDers>();

        // Kullan�c�n�n konu �al��malar�
        public virtual ICollection<UserKonu> UserKonulari { get; set; } = new List<UserKonu>();

        // Kullan�c�n�n kazan�m �al��malar�
        public virtual ICollection<UserKazanim> UserKazanimlari { get; set; } = new List<UserKazanim>();

        // �retilen dosyalar
        public virtual ICollection<UserUretim> UserUretimleri { get; set; } = new List<UserUretim>();
    }

    // Kullan�c� - Ders ili�kisi
    public class UserDers
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int KullaniciId { get; set; }

        [ForeignKey("KullaniciId")]
        public virtual Kullanici Kullanici { get; set; } = null!;

        [Required]
        [StringLength(255)]
        public string Ders { get; set; } = string.Empty;

        public DateTime? EklemeTarihi { get; set; } = DateTime.Now;
    }

    // Kullan�c� - Konu ili�kisi
    public class UserKonu
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int KullaniciId { get; set; }

        [ForeignKey("KullaniciId")]
        public virtual Kullanici Kullanici { get; set; } = null!;

        [Required]
        public int DersId { get; set; }

        [Required]
        [StringLength(255)]
        public string Konu { get; set; } = string.Empty;

        public DateTime EklemeTarihi { get; set; } = DateTime.Now;
    }

    // Kullan�c� - Kazan�m ili�kisi
    public class UserKazanim
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int KullaniciId { get; set; }

        [ForeignKey("KullaniciId")]
        public virtual Kullanici Kullanici { get; set; } = null!;

        [Required]
        public int DersId { get; set; }

        [Required]
        public int KonuId { get; set; }

        [Required]
        [StringLength(255)]
        public string Kazanim { get; set; } = string.Empty;

        public DateTime EklemeTarihi { get; set; } = DateTime.Now;
    }

    // �retilen dosyalar (Word, PDF, vb.)
    public class UserUretim
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int KullaniciId { get; set; }

        [ForeignKey("KullaniciId")]
        public virtual Kullanici Kullanici { get; set; } = null!;

        [Required]
        [StringLength(100)]
        public string UretilenDosyaTuru { get; set; } = string.Empty; // Word, PDF, vb.

        public DateTime UretimTarihi { get; set; } = DateTime.Now;

        [Required]
        [StringLength(500)]
        public string Anahtar { get; set; } = string.Empty; // Soru se�imi anahtar
    }

    // Kullan�c�n�n soru bankas� kay�tlar� - Server DB'de
    public class KullaniciBankasi
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int KullaniciId { get; set; }

        [ForeignKey("KullaniciId")]
        public virtual Kullanici Kullanici { get; set; } = null!;

        [Required]
        [StringLength(255)]
        public string BankaAdi { get; set; } = string.Empty;

        // Dosya benzersiz tan�mlay�c� (GUID)
        [Required]
        [StringLength(100)]
        public string DosyaId { get; set; } = Guid.NewGuid().ToString();

        public DateTime OlusturmaTarihi { get; set; } = DateTime.Now;

        public DateTime? SonDuzenleme { get; set; }

        // Dosya �zet bilgileri
        public int ToplamSoruSayisi { get; set; } = 0;

        [StringLength(500)]
        public string? Aciklama { get; set; }
    }

    public class KayitliTest
    {
        [Key]
        public int Id { get; set; }

        public int KullaniciId { get; set; }

        [Required]
        [StringLength(200)]
        public string TestAdi { get; set; } = string.Empty;

        [StringLength(120)]
        public string? DersAdi { get; set; }

        public int SoruSayisi { get; set; } = 20;
        public int GrupSayisi { get; set; } = 1;

        [Required]
        [StringLength(500)]
        public string CevapAnahtariA { get; set; } = string.Empty;

        [StringLength(500)]
        public string? CevapAnahtariB { get; set; }

        [StringLength(500)]
        public string? CevapAnahtariC { get; set; }

        [StringLength(500)]
        public string? CevapAnahtariD { get; set; }

        public DateTime OlusturmaTarihi { get; set; } = DateTime.Now;
        public DateTime GuncellemeTarihi { get; set; } = DateTime.Now;
    }
}