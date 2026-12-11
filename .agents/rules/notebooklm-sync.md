# NotebookLM Proje Dokümantasyonu Senkronizasyon Kuralı

Bu çalışma alanındaki (`f:\mehmetg_gmail\developing\react`) üç ana proje için NotebookLM not defterleri tutulmaktadır:
1. **ozdeta6** (`ozdeta6/ozdeta`)
   - Notebook ID: `9711f623-5fb5-45c8-870f-765d40cb3259`
   - Mevcut Ana Yapı Source ID: `108d5fb9-2337-4c79-80e2-64c280c4729c`
2. **ozdetaweb** (`ozdetaWeb`)
   - Notebook ID: `aa365501-0cda-4771-b0a1-5d0e3ec229f1`
   - Mevcut Ana Yapı Source ID: `6101ced8-c6e2-4cc3-879c-1cf3b7a829fd`
3. **ogretmenajanda** (`ogretmenAjanda`)
   - Notebook ID: `554d2c47-3da9-4526-bee7-c3f7b58933d0`
   - Mevcut Ana Yapı Source ID: `6b2599ba-2217-4000-ba0d-0dec0b9c78f8`
4. **muhasebe** (`muhasebe` / MGFinance)
   - Notebook ID: `6842432a-3ce6-47f5-aa9b-4a3b81255432`
   - Mevcut Ana Yapı Source ID: `233f8fc3-5a69-4611-b667-01b739a0443c`

## Zorunlu Güncelleme Kuralı
`ozdeta6`, `ozdetaWeb`, `ogretmenAjanda` veya `muhasebe` projelerinden herhangi birinde:
- Yeni ekran, bileşen, servis, veritabanı tablosu/kolonu veya API endpoint'i eklendiğinde,
- Mevcut mimari, dosya yapısı, build/deploy akışı (APK, Web, FTP) veya önemli iş mantığı değiştirildiğinde,

ilgili projenin NotebookLM not defterindeki yapı kaynağı güncellenmelidir:
1. `notebooklm-mcp` -> `source_add` (`source_type: "text"`, `wait: true`) ile güncel yapı metnini ekle.
2. Eski yapı kaynağını `source_delete` (`confirm: true`) ile kaldır ve bu dosyadaki `Source ID` bilgisini güncelle.
