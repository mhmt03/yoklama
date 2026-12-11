using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace mgtest.Models
{
    public class OptikSablon
    {
        [Key]
        public int Id { get; set; }

        public int? KullaniciId { get; set; }

        [Required]
        [MaxLength(64)]
        public string SablonKodu { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string Ad { get; set; } = string.Empty;

        [MaxLength(32)]
        public string Preset { get; set; } = "custom";

        [Required]
        public string SablonJson { get; set; } = "{}";

        public DateTime OlusturmaTarihi { get; set; } = DateTime.Now;
        public DateTime GuncellemeTarihi { get; set; } = DateTime.Now;
    }

    public class OptikAlanDto
    {
        public string Key { get; set; } = string.Empty; // ad, soyad, numara, sinif, kitapcik
        public string Label { get; set; } = string.Empty;
        public bool Enabled { get; set; } = true;
        public int Uzunluk { get; set; } = 10;
        public string Tur { get; set; } = "harf"; // harf | rakam | kitapcik
    }

    public class OptikBolumDto
    {
        public string Ad { get; set; } = "Genel";
        public int SoruSayisi { get; set; } = 20;
    }

    public class OptikBlokDto
    {
        public string Id { get; set; } = string.Empty;
        public string Tip { get; set; } = "soru"; // alan | soru | metin | ogrenci | qr
        public float X { get; set; } = 0.04f; // 0..1 normalize sol
        public float Y { get; set; } = 0.08f; // 0..1 normalize üst
        public float W { get; set; } = 0.22f; // 0..1 normalize genişlik
        public float H { get; set; } = 0.40f; // 0..1 normalize yükseklik
        public string Label { get; set; } = string.Empty;
        public string? FieldKey { get; set; } // ad | soyad | numara | sinif | kitapcik | tc
        public string? Tur { get; set; } // harf | rakam | kitapcik
        public int Uzunluk { get; set; } = 6;
        public int SoruSayisi { get; set; } = 20;
        public int BaslangicNo { get; set; } = 1;
        public int SecenekSayisi { get; set; } = 5;
        public string? Metin { get; set; }
    }

    public class OptikSablonDto
    {
        public int? Id { get; set; }
        public string SablonKodu { get; set; } = string.Empty;
        public string Ad { get; set; } = "Yeni Optik Form";
        public string Preset { get; set; } = "quiz"; // quiz | tyt | ayt | custom
        public string KagitBoyutu { get; set; } = "A4"; // A4 | A5 | A4_YARIM
        public string SayfaYonu { get; set; } = "dikey"; // dikey | yatay
        public int SecenekSayisi { get; set; } = 5; // 4 veya 5
        public string BaloncukBoyutu { get; set; } = "orta"; // kucuk | orta | buyuk
        public float BalonCapMm { get; set; } = 3.8f;
        public float YatayBoslukMm { get; set; } = 1.0f;
        public float DuseyBoslukMm { get; set; } = 0.8f;
        public string? OkulAdi { get; set; }
        public string? BilgilendirmeNotu { get; set; }
        public bool KisiyeOzelMi { get; set; } = false;
        public List<OptikAlanDto> Alanlar { get; set; } = new();
        public List<OptikBolumDto> Bolumler { get; set; } = new();
        public List<OptikBlokDto>? Bloklar { get; set; }
    }

    public class OptikBubblePoint
    {
        public float Nx { get; set; }
        public float Ny { get; set; }
        public float Nr { get; set; }
        public string Value { get; set; } = string.Empty;
    }

    public class OptikAlanColumnLayout
    {
        public string FieldKey { get; set; } = string.Empty;
        public int ColIndex { get; set; }
        public List<OptikBubblePoint> Bubbles { get; set; } = new();
    }

    public class OptikSoruRowLayout
    {
        public int BolumIndex { get; set; }
        public string BolumAdi { get; set; } = string.Empty;
        public int SoruNo { get; set; }
        public List<OptikBubblePoint> Bubbles { get; set; } = new();
    }

    public class OptikComputedLayout
    {
        public List<OptikAlanColumnLayout> AlanColumns { get; set; } = new();
        public List<OptikSoruRowLayout> SoruRows { get; set; } = new();
    }

    public class OptikBolumCevapDto
    {
        public string BolumAdi { get; set; } = string.Empty;
        public string Cevaplar { get; set; } = string.Empty;
        public int DoluSayisi { get; set; }
        public int BosSayisi { get; set; }
        public int CiftIsaretSayisi { get; set; }
    }

    public class OptikScanResultDto
    {
        public string DosyaAdi { get; set; } = string.Empty;
        public bool Basarili { get; set; }
        public string? Hata { get; set; }
        public string Ad { get; set; } = string.Empty;
        public string Soyad { get; set; } = string.Empty;
        public string Numara { get; set; } = string.Empty;
        public string Sinif { get; set; } = string.Empty;
        public string Kitapcik { get; set; } = string.Empty;
        public List<OptikBolumCevapDto> Bolumler { get; set; } = new();
        public string TumCevaplar { get; set; } = string.Empty;
        public double TahminiEgimDerece { get; set; }
        public bool TersCevrildi { get; set; }
        public List<string> Uyarilar { get; set; } = new();
        public string? OnizlemeDataUrl { get; set; }
    }
}
