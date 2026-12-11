# Görev: `mgtest2` (Expo / React Native) Uygulamasının Oluşturulması

## Zamanlama
- **Hedef Tarih / Saat:** 21 Kasım 2026 Cumartesi, 16:00 (PC o saatte kapalıysa açıldığı ilk anda çalıştırılacak)
- **Not:** Cuma gününe kadar `F:\mehmetg_gmail\developing\react\soruB\mgtest` üzerinde yapılacak son güncellemeler esas alınacaktır.

## Hedef ve Konum
- **Hedef Proje Klasörü:** `F:\mehmetg_gmail\developing\react\mgtest2`
- **Uygulama / Yayın Adı:** `mgtest` (`web.config` ve IIS uyumluluğu için uygulama adı `mgtest` olarak ayarlanacak)
- **Referans Alınacak Kaynak Uygulama:** `F:\mehmetg_gmail\developing\react\soruB\mgtest`

## Teknoloji ve Mimari Kararlar
1. **Çatı (Framework):** **Expo (React Native)** — Tek kod tabanı ile Android, iOS ve Web uyumlu olacak şekilde geliştirilecek.
2. **Veri Mimarisi (Hibrit Yapı):**
   - **Uzak DB / Sunucu API:** Kullanıcı girişi, kullanıcı adları, kullanıcı ayarları ve merkezi veriler için mevcut uzak sunucu/API yapısı kullanılacak.
   - **Yerel DB (`.mg` Dosyaları):** Oluşturulan soru bankalarını kaydetmek, açmak ve düzenlemek için yerel veritabanı / `.mg` dosya formatı kullanılacak (mevcut `mgtest` yapısıyla uyumlu).
3. **Mobil Öncelikli Arayüz:**
   - Mevcut `mgtest` uygulamasındaki tüm temel işlevler mobil ekranda verimli çalışacak şekilde yeniden tasarlanacak:
     - Giriş / Kullanıcı Ayarları
     - Soru Bankası Oluşturma, Açma ve Yönetme (`.mg` dosyaları)
     - Ders / Konu / Kazanım Yönetimi
     - Soru Ekleme (Metin, Resim, Kamera/Galeri, PDF'ten kırparak ekleme, Zorluk `1–5`, Doğru cevap `A–E`, Kaynak)
     - Soru Listesi, Filtreleme (Metin, Zorluk, Kaynak), Önizleme ve Toplu İşlemler
     - Sepet ve Test Oluşturma (PDF / Word dışa aktarma, sütun sayısı, sorular arası satır boşluğu, cevap anahtarı)

## Beklenen Çıktı ve Doğrulama
- `F:\mehmetg_gmail\developing\react\mgtest2` altında çalışır durumda, uygulama adı `mgtest` olan Expo (TypeScript) projesi oluşturulması.
- TypeScript / lint kontrollerinin ve Expo web/native build doğrulamalarının hatasız tamamlanması.

## Sunucu Temizliği ve Yayınlama (Deploy)
- Tüm geliştirme ve doğrulama adımları tamamlandıktan sonra, `F:\mehmetg_gmail\developing\react\soruB\mgtest\deploy-ftp.ps1` içindeki FTP erişim bilgileri (`site83332.siteasp.net`, `http://mehmetg.tryasp.net`) kullanılarak sunucudaki (`/wwwroot`) eski uygulama dosyaları temizlenecek (canlı veritabanı `mgtest.db` varsa yedeklenip/korunarak).
- Yeni uygulamanın yayın dosyaları (Expo Web çıktısı, uzak DB/API sunucu katmanı ve `mgtest` adına uyumlu `web.config`) sunucuya yüklenecek.
- Yükleme sonrasında `http://mehmetg.tryasp.net` adresinin `HTTP 200` döndürdüğü ve sorunsuz açıldığı doğrulanacak.

