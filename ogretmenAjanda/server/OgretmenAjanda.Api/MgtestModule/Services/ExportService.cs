using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using SixLabors.ImageSharp;
using mgtest.Data;
using mgtest.Models;

using A = DocumentFormat.OpenXml.Drawing;
using DW = DocumentFormat.OpenXml.Drawing.Wordprocessing;
using PIC = DocumentFormat.OpenXml.Drawing.Pictures;

using WordParagraph = DocumentFormat.OpenXml.Wordprocessing.Paragraph;
using WordDocument = DocumentFormat.OpenXml.Wordprocessing.Document;
using WordBody = DocumentFormat.OpenXml.Wordprocessing.Body;
using WordRun = DocumentFormat.OpenXml.Wordprocessing.Run;
using WordText = DocumentFormat.OpenXml.Wordprocessing.Text;
using WordParagraphProperties = DocumentFormat.OpenXml.Wordprocessing.ParagraphProperties;
using WordRunProperties = DocumentFormat.OpenXml.Wordprocessing.RunProperties;
using WordJustification = DocumentFormat.OpenXml.Wordprocessing.Justification;
using WordJustificationValues = DocumentFormat.OpenXml.Wordprocessing.JustificationValues;
using WordFontSize = DocumentFormat.OpenXml.Wordprocessing.FontSize;
using WordBold = DocumentFormat.OpenXml.Wordprocessing.Bold;
using WordBreak = DocumentFormat.OpenXml.Wordprocessing.Break;
using WordBreakValues = DocumentFormat.OpenXml.Wordprocessing.BreakValues;

namespace mgtest.Services
{
    public interface IExportService
    {
        Task<byte[]> ExportToDocx(List<Soru> sorular, ExportOptions options);
    }

    public class ExportOptions
    {
        public string? SablonDosyaYolu { get; set; }
        public string? HeaderMetni { get; set; }
        public string? FooterMetni { get; set; }
        public int SutunSayisi { get; set; } = 2;
        public bool AnahtarEkle { get; set; } = true;
        public bool DetayliCevapAnahtari { get; set; } = false;
        public bool GosterOgrenciBilgi { get; set; } = true;
        public bool GosterSayfaNo { get; set; } = true;
        public bool GosterUstAltBilgi { get; set; } = true;
        public string Hizalama { get; set; } = "left";
        public string ResimBoyutu { get; set; } = "optimize";
        public bool OptimizasyonOlsunMu { get; set; } = false;
        public int SoruBoslukSatir { get; set; } = 0;
        public string AnahtarKonum { get; set; } = "yeniSayfa";
        public string? LogoBase64 { get; set; }
    }

    public class ExportService : IExportService
    {
        private readonly IWebHostEnvironment _env;

        public ExportService(IWebHostEnvironment env)
        {
            _env = env;
        }

        public async Task<byte[]> ExportToDocx(List<Soru> sorular, ExportOptions options)
        {
            int sutunSayisi = options.SutunSayisi >= 1 && options.SutunSayisi <= 3 ? options.SutunSayisi : 2;

            // 1. Şablonu taze oku
            byte[] sablon = await SablonOkuAsync(options.SablonDosyaYolu, sutunSayisi);

            using var ms = new MemoryStream();
            ms.Write(sablon, 0, sablon.Length);
            ms.Position = 0;

            using var doc = WordprocessingDocument.Open(ms, isEditable: true);
            var mainPart = doc.MainDocumentPart!;
            var body = mainPart.Document.Body!;

            // 2. Şablondaki ilk tabloyu bul (yoksa geçici bir çapa tablo oluştur)
            var soruTablosu = body.Elements<Table>().FirstOrDefault();
            if (soruTablosu == null)
            {
                soruTablosu = new Table();
                var sectPr = body.Elements<SectionProperties>().LastOrDefault();
                if (sectPr != null)
                {
                    sectPr.InsertBeforeSelf(soruTablosu);
                }
                else
                {
                    body.AppendChild(soruTablosu);
                }
            }

            // Şablonda {sorular} yer tutucusu varsa temizle
            foreach (var text in body.Descendants<WordText>()
                .Where(t => t.Text.IndexOf("{sorular}", StringComparison.OrdinalIgnoreCase) >= 0)
                .ToList())
            {
                text.Ancestors<WordParagraph>().FirstOrDefault()?.Remove();
            }

            // 3. Şablondaki tablodan önce gelen artık/boş paragrafları (örn. 2.docx içindeki 'Mg mg_' ve boş satırları) temizle
            // Bu sayede 1. sütunun tepesinde oluşan büyük boşluk tamamen kalkar
            var oncekiElemanlar = soruTablosu.ElementsBefore().ToList();
            foreach (var el in oncekiElemanlar)
            {
                if (el.InnerText.IndexOf("{baslik}", StringComparison.OrdinalIgnoreCase) == -1)
                {
                    el.Remove();
                }
            }

            // 4. Sayfa ve sütun ölçülerini hesapla
            var anaSectPr = body.Elements<SectionProperties>().LastOrDefault();
            int sayfaGenislikDXA = 11906; // A4 (210mm)
            int solMarjDXA = 425;
            int sagMarjDXA = 425;
            int sutunBoslukDXA = sutunSayisi == 3 ? 200 : 260;

            if (anaSectPr != null)
            {
                var pgSz = anaSectPr.GetFirstChild<PageSize>();
                if (pgSz?.Width != null) sayfaGenislikDXA = (int)pgSz.Width.Value;

                var pgMar = anaSectPr.GetFirstChild<PageMargin>();
                if (pgMar != null)
                {
                    if (pgMar.Top == null) pgMar.Top = 425;
                    if (pgMar.Bottom == null) pgMar.Bottom = 425;
                    if (pgMar.Left != null) solMarjDXA = (int)pgMar.Left.Value;
                    if (pgMar.Right != null) sagMarjDXA = (int)pgMar.Right.Value;
                }

                var cols = anaSectPr.GetFirstChild<Columns>();
                if (cols?.Space != null && int.TryParse(cols.Space.Value, out int parsedSpace) && parsedSpace > 0)
                {
                    sutunBoslukDXA = parsedSpace;
                }
            }

            int kullanilabilirSayfaGenisligiDXA = sayfaGenislikDXA - solMarjDXA - sagMarjDXA;
            int tekSutunGenislikDXA = (kullanilabilirSayfaGenisligiDXA - (sutunSayisi - 1) * sutunBoslukDXA) / sutunSayisi;
            int noHucreDXA = 340;
            int soruHucreDXA = Math.Max(2200, tekSutunGenislikDXA - noHucreDXA);

            // 5. Boyut Optimizasyonu istenmişse soruları tahmini yüksekliklerine göre sütunlara dengeli diz
            List<Soru> islenecekSorular = options.OptimizasyonOlsunMu
                ? OptimizeSoruSirasi(sorular, soruHucreDXA, options.ResimBoyutu)
                : sorular.ToList();

            // 6. 1. Sayfa Üst Başlığı ve Öğrenci Bilgi Kutusu (Tam genişlikli 1 sütunlu üst bölüm)
            if (options.GosterUstAltBilgi || options.GosterOgrenciBilgi)
            {
                OlusturTamGenislikUstBolum(
                    body,
                    soruTablosu,
                    options,
                    kullanilabilirSayfaGenisligiDXA,
                    sayfaGenislikDXA,
                    solMarjDXA,
                    sagMarjDXA,
                    sutunSayisi);
            }

            // 7. Her soru için bağımsız, bölünmez (CantSplit) tablo oluştur
            int soruNo = 1;
            OpenXmlElement sonEklenenEleman = soruTablosu;

            foreach (var soru in islenecekSorular)
            {
                var yeniTablo = OlusturSoruTablosu(mainPart, soru, soruNo, noHucreDXA, soruHucreDXA, options);

                sonEklenenEleman.InsertAfterSelf(yeniTablo);
                sonEklenenEleman = yeniTablo;

                // Word'ün ardışık tabloları tek tabloda birleştirmesini önleyen ince ayırıcı paragraf
                var ayiriciPara = new WordParagraph(
                    new WordParagraphProperties(
                        new SpacingBetweenLines { Before = "0", After = "80", Line = "40", LineRule = LineSpacingRuleValues.Exact }
                    )
                );
                sonEklenenEleman.InsertAfterSelf(ayiriciPara);
                sonEklenenEleman = ayiriciPara;

                // Sayısal dersler için sorular arası ek satır boşluğu
                if (options.SoruBoslukSatir > 0 && soruNo < islenecekSorular.Count)
                {
                    for (int b = 0; b < options.SoruBoslukSatir; b++)
                    {
                        var bosSatirPara = new WordParagraph(
                            new WordParagraphProperties(
                                new SpacingBetweenLines { Before = "0", After = "0", Line = "260", LineRule = LineSpacingRuleValues.Exact }
                            ),
                            new WordRun(new WordText(""))
                        );
                        sonEklenenEleman.InsertAfterSelf(bosSatirPara);
                        sonEklenenEleman = bosSatirPara;
                    }
                }

                soruNo++;
            }

            // Orijinal şablon tablosunu kaldır
            soruTablosu.Remove();

            // Şablonda kalan {baslik} etiketleri varsa değiştir
            foreach (var text in body.Descendants<WordText>().ToList())
            {
                if (text.Text.IndexOf("{baslik}", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    text.Text = System.Text.RegularExpressions.Regex.Replace(
                        text.Text,
                        "{baslik}",
                        options.HeaderMetni ?? "",
                        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                }
            }

            // Şablonda {anahtar} etiketi varsa temizle (aşağıda bağımsız 1 sütunlu sayfa olarak ekleyeceğiz)
            foreach (var text in body.Descendants<WordText>()
                .Where(t => t.Text.IndexOf("{anahtar}", StringComparison.OrdinalIgnoreCase) >= 0)
                .ToList())
            {
                text.Ancestors<WordParagraph>().FirstOrDefault()?.Remove();
            }

            // 8. Ana sorular bölümünün sütun ayarlarını kesinleştir
            if (anaSectPr == null)
            {
                anaSectPr = new SectionProperties(
                    new PageSize { Width = (UInt32Value)(uint)sayfaGenislikDXA, Height = 16838U },
                    new PageMargin { Top = 425, Right = (UInt32Value)(uint)sagMarjDXA, Bottom = 425, Left = (UInt32Value)(uint)solMarjDXA, Header = 400U, Footer = 400U, Gutter = 0U }
                );
                body.Append(anaSectPr);
            }

            anaSectPr.RemoveAllChildren<Columns>();
            anaSectPr.AppendChild(new Columns
            {
                ColumnCount = (Int16Value)(short)sutunSayisi,
                Separator = sutunSayisi > 1,
                Space = sutunBoslukDXA.ToString()
            });

            if (sutunSayisi > 1 && (options.GosterUstAltBilgi || options.GosterOgrenciBilgi))
            {
                anaSectPr.RemoveAllChildren<SectionType>();
                anaSectPr.PrependChild(new SectionType { Val = SectionMarkValues.Continuous });
            }

            // 9. Cevap Anahtarı (Ayrı sayfada veya son sayfanın altında)
            if (options.AnahtarEkle && islenecekSorular.Any())
            {
                AnahtarBolumuEkle(
                    body,
                    anaSectPr,
                    islenecekSorular,
                    options,
                    kullanilabilirSayfaGenisligiDXA,
                    sayfaGenislikDXA,
                    solMarjDXA,
                    sagMarjDXA);
            }

            // 10. Alt Bilgiye Logo Ekleme (Varsa)
            if (!string.IsNullOrWhiteSpace(options.LogoBase64))
            {
                EkleAltBilgiLogo(mainPart, anaSectPr, options.LogoBase64!, options.FooterMetni);
            }

            mainPart.Document.Save();
            doc.Dispose();
            return ms.ToArray();
        }

        private void EkleAltBilgiLogo(MainDocumentPart mainPart, SectionProperties sectPr, string logoBase64, string? footerMetni)
        {
            try
            {
                string b64 = logoBase64.Contains(",") ? logoBase64.Split(',')[1] : logoBase64;
                byte[] imgBytes = Convert.FromBase64String(b64);

                var footerPart = mainPart.AddNewPart<FooterPart>();
                string relId = mainPart.GetIdOfPart(footerPart);

                var imagePart = footerPart.AddImagePart(ImagePartType.Png);
                using (var ms = new MemoryStream(imgBytes))
                {
                    imagePart.FeedData(ms);
                }
                string imgRelId = footerPart.GetIdOfPart(imagePart);

                long cx = 900000L; // ~2.5 cm
                long cy = 450000L; // ~1.25 cm
                try
                {
                    using var img = SixLabors.ImageSharp.Image.Load(imgBytes);
                    double ratio = (double)img.Width / Math.Max(1, img.Height);
                    cy = 420000L;
                    cx = (long)(cy * ratio);
                }
                catch { }

                var drawing = new Drawing(
                    new DW.Inline(
                        new DW.Extent { Cx = cx, Cy = cy },
                        new DW.EffectExtent { LeftEdge = 0L, TopEdge = 0L, RightEdge = 0L, BottomEdge = 0L },
                        new DW.DocProperties { Id = 999U, Name = "FooterLogo" },
                        new DW.NonVisualGraphicFrameDrawingProperties(new A.GraphicFrameLocks { NoChangeAspect = true }),
                        new A.Graphic(
                            new A.GraphicData(
                                new PIC.Picture(
                                    new PIC.NonVisualPictureProperties(
                                        new PIC.NonVisualDrawingProperties { Id = 999U, Name = "Logo.png" },
                                        new PIC.NonVisualPictureDrawingProperties()
                                    ),
                                    new PIC.BlipFill(
                                        new A.Blip { Embed = imgRelId },
                                        new A.Stretch(new A.FillRectangle())
                                    ),
                                    new PIC.ShapeProperties(
                                        new A.Transform2D(new A.Offset { X = 0L, Y = 0L }, new A.Extents { Cx = cx, Cy = cy }),
                                        new A.PresetGeometry(new A.AdjustValueList()) { Preset = A.ShapeTypeValues.Rectangle }
                                    )
                                )
                            ) { Uri = "http://schemas.openxmlformats.org/drawingml/2006/picture" }
                        )
                    ) { DistanceFromTop = 0U, DistanceFromBottom = 0U, DistanceFromLeft = 0U, DistanceFromRight = 0U }
                );

                var footerPara = new WordParagraph(
                    new WordParagraphProperties(new Justification { Val = JustificationValues.Center }),
                    new WordRun(drawing)
                );
                if (!string.IsNullOrWhiteSpace(footerMetni))
                {
                    footerPara.Append(new WordRun(RunOzellikleri(8, false, "555555"), new WordText($"   {footerMetni}") { Space = SpaceProcessingModeValues.Preserve }));
                }

                footerPart.Footer = new Footer(footerPara);
                sectPr.RemoveAllChildren<FooterReference>();
                sectPr.PrependChild(new FooterReference { Type = HeaderFooterValues.Default, Id = relId });
            }
            catch { }
        }

        private void OlusturTamGenislikUstBolum(
            Body body,
            OpenXmlElement referansEleman,
            ExportOptions options,
            int tamGenislikDXA,
            int sayfaGenislikDXA,
            int solMarjDXA,
            int sagMarjDXA,
            int sutunSayisi)
        {
            OpenXmlElement? sonUstEleman = null;

            void EkleUstEleman(OpenXmlElement yeni)
            {
                if (sonUstEleman == null)
                    referansEleman.InsertBeforeSelf(yeni);
                else
                    sonUstEleman.InsertAfterSelf(yeni);
                sonUstEleman = yeni;
            }

            if (options.GosterUstAltBilgi && !string.IsNullOrWhiteSpace(options.HeaderMetni))
            {
                var baslikPara = new WordParagraph(
                    new WordParagraphProperties(
                        new Justification { Val = JustificationValues.Center },
                        new SpacingBetweenLines { Before = "0", After = string.IsNullOrWhiteSpace(options.FooterMetni) ? "80" : "20" },
                        new ParagraphBorders(
                            new BottomBorder
                            {
                                Val = string.IsNullOrWhiteSpace(options.FooterMetni) ? BorderValues.Double : BorderValues.None,
                                Size = 6,
                                Space = 2,
                                Color = "222222"
                            }
                        )
                    ),
                    new WordRun(
                        RunOzellikleri(13, bold: true),
                        new WordText(options.HeaderMetni.ToUpperInvariant()) { Space = SpaceProcessingModeValues.Preserve }
                    )
                );
                EkleUstEleman(baslikPara);

                if (!string.IsNullOrWhiteSpace(options.FooterMetni))
                {
                    var altBaslikPara = new WordParagraph(
                        new WordParagraphProperties(
                            new Justification { Val = JustificationValues.Center },
                            new SpacingBetweenLines { Before = "0", After = "80" },
                            new ParagraphBorders(
                                new BottomBorder { Val = BorderValues.Double, Size = 6, Space = 3, Color = "222222" }
                            )
                        ),
                        new WordRun(
                            RunOzellikleri(9, bold: false, renk: "555555"),
                            new WordText(options.FooterMetni) { Space = SpaceProcessingModeValues.Preserve }
                        )
                    );
                    EkleUstEleman(altBaslikPara);
                }
            }

            if (options.GosterOgrenciBilgi)
            {
                int c1 = (int)(tamGenislikDXA * 0.46);
                int c2 = (int)(tamGenislikDXA * 0.30);
                int c3 = tamGenislikDXA - c1 - c2;

                var ogrTablo = new Table(
                    new TableProperties(
                        new TableWidth { Width = tamGenislikDXA.ToString(), Type = TableWidthUnitValues.Dxa },
                        new TableLayout { Type = TableLayoutValues.Fixed },
                        new TableBorders(
                            new TopBorder { Val = BorderValues.Single, Size = 4, Color = "333333" },
                            new BottomBorder { Val = BorderValues.Single, Size = 4, Color = "333333" },
                            new LeftBorder { Val = BorderValues.Single, Size = 4, Color = "333333" },
                            new RightBorder { Val = BorderValues.Single, Size = 4, Color = "333333" },
                            new InsideHorizontalBorder { Val = BorderValues.None },
                            new InsideVerticalBorder { Val = BorderValues.Single, Size = 4, Color = "CCCCCC" }
                        ),
                        new TableCellMarginDefault(
                            new TopMargin { Width = "40", Type = TableWidthUnitValues.Dxa },
                            new BottomMargin { Width = "40", Type = TableWidthUnitValues.Dxa },
                            new StartMargin { Width = "100", Type = TableWidthUnitValues.Dxa },
                            new EndMargin { Width = "100", Type = TableWidthUnitValues.Dxa }
                        )
                    ),
                    new TableGrid(
                        new GridColumn { Width = c1.ToString() },
                        new GridColumn { Width = c2.ToString() },
                        new GridColumn { Width = c3.ToString() }
                    ),
                    new TableRow(
                        OlusturBilgiHucresi(c1, "Adı Soyadı: ", "______________________"),
                        OlusturBilgiHucresi(c2, "Sınıf / Şube: ", "____________"),
                        OlusturBilgiHucresi(c3, "Numara: ", "__________")
                    )
                );
                EkleUstEleman(ogrTablo);
            }

            // Çok sütunlu düzende başlığın tam genişlikte kalması için 1 sütunlu Bölüm Sonu (Section Break) ekle
            if (sutunSayisi > 1 && sonUstEleman != null)
            {
                var bolumSonuPara = new WordParagraph(
                    new WordParagraphProperties(
                        new SpacingBetweenLines { Before = "0", After = "80", Line = "40", LineRule = LineSpacingRuleValues.Exact },
                        new SectionProperties(
                            new PageSize { Width = (UInt32Value)(uint)sayfaGenislikDXA, Height = 16838U },
                            new PageMargin { Top = 425, Right = (UInt32Value)(uint)sagMarjDXA, Bottom = 425, Left = (UInt32Value)(uint)solMarjDXA, Header = 400U, Footer = 400U, Gutter = 0U },
                            new Columns { ColumnCount = 1, Space = "0" }
                        )
                    )
                );
                EkleUstEleman(bolumSonuPara);
            }
            else if (sonUstEleman != null)
            {
                var boslukPara = new WordParagraph(
                    new WordParagraphProperties(
                        new SpacingBetweenLines { Before = "0", After = "100", Line = "60", LineRule = LineSpacingRuleValues.Exact }
                    )
                );
                EkleUstEleman(boslukPara);
            }
        }

        private TableCell OlusturBilgiHucresi(int genislikDXA, string etiket, string cizgi)
        {
            return new TableCell(
                new TableCellProperties(new TableCellWidth { Width = genislikDXA.ToString(), Type = TableWidthUnitValues.Dxa }),
                new WordParagraph(
                    new WordParagraphProperties(new SpacingBetweenLines { Before = "20", After = "20" }),
                    new WordRun(RunOzellikleri(8, bold: true), new WordText(etiket) { Space = SpaceProcessingModeValues.Preserve }),
                    new WordRun(RunOzellikleri(8, bold: false, renk: "666666"), new WordText(cizgi) { Space = SpaceProcessingModeValues.Preserve })
                )
            );
        }

        private Table OlusturSoruTablosu(
            MainDocumentPart mainPart,
            Soru soru,
            int soruNo,
            int noHucreDXA,
            int soruHucreDXA,
            ExportOptions options)
        {
            int toplamDXA = noHucreDXA + soruHucreDXA;

            var tablo = new Table(
                new TableProperties(
                    new TableWidth { Width = toplamDXA.ToString(), Type = TableWidthUnitValues.Dxa },
                    new TableLayout { Type = TableLayoutValues.Fixed },
                    new TableBorders(
                        new TopBorder { Val = BorderValues.None },
                        new LeftBorder { Val = BorderValues.None },
                        new BottomBorder { Val = BorderValues.Dotted, Size = 4, Color = "E0E0E0" },
                        new RightBorder { Val = BorderValues.None },
                        new InsideHorizontalBorder { Val = BorderValues.None },
                        new InsideVerticalBorder { Val = BorderValues.None }
                    ),
                    new TableCellMarginDefault(
                        new TopMargin { Width = "20", Type = TableWidthUnitValues.Dxa },
                        new BottomMargin { Width = "60", Type = TableWidthUnitValues.Dxa },
                        new StartMargin { Width = "20", Type = TableWidthUnitValues.Dxa },
                        new EndMargin { Width = "20", Type = TableWidthUnitValues.Dxa }
                    )
                ),
                new TableGrid(
                    new GridColumn { Width = noHucreDXA.ToString() },
                    new GridColumn { Width = soruHucreDXA.ToString() }
                )
            );

            // CantSplit: Sorunun sütun veya sayfa ortasından ikiye bölünmesini engeller
            var satir = new TableRow(
                new TableRowProperties(new CantSplit())
            );

            var noHucre = new TableCell(
                new TableCellProperties(new TableCellWidth { Width = noHucreDXA.ToString(), Type = TableWidthUnitValues.Dxa }),
                new WordParagraph(
                    new WordParagraphProperties(new SpacingBetweenLines { Before = "0", After = "40" }),
                    new WordRun(
                        RunOzellikleri(10, bold: true),
                        new WordText($"{soruNo}.") { Space = SpaceProcessingModeValues.Preserve }
                    )
                )
            );

            var icerikHucre = new TableCell(
                new TableCellProperties(new TableCellWidth { Width = soruHucreDXA.ToString(), Type = TableWidthUnitValues.Dxa })
            );

            var hiza = options.Hizalama == "center"
                ? JustificationValues.Center
                : (options.Hizalama == "justify" ? JustificationValues.Both : JustificationValues.Left);

            // 1. Soru Metni (Üstte veya resmin yanında okunaklı biçimde)
            if (soru.SoruMetniAyriMi && !string.IsNullOrWhiteSpace(soru.SoruMetni))
            {
                var metinPara = new WordParagraph(
                    new WordParagraphProperties(
                        new Justification { Val = hiza },
                        new SpacingBetweenLines { Before = "0", After = "60" },
                        new KeepNext()
                    ),
                    new WordRun(
                        RunOzellikleri(10, bold: false),
                        new WordText(soru.SoruMetni) { Space = SpaceProcessingModeValues.Preserve }
                    )
                );
                icerikHucre.Append(metinPara);
            }

            // 2. Soru Resmi
            if (!string.IsNullOrEmpty(soru.SoruResmi))
            {
                var resimPara = ResimParagrafiOlustur(
                    mainPart,
                    soru.SoruResmi,
                    soruNo,
                    soruHucreDXA,
                    options.ResimBoyutu,
                    options.Hizalama == "center");
                if (resimPara != null)
                {
                    icerikHucre.Append(resimPara);
                }
            }

            // 3. Şıklar
            if (soru.SikkarAyriMi)
            {
                string[] harfler = { "A", "B", "C", "D", "E" };
                string?[] resimler = { soru.ASikkiResmi, soru.BSikkiResmi, soru.CSikkiResmi, soru.DSikkiResmi, soru.ESikkiResmi };
                string?[] metinler = { soru.ASikkiMetni, soru.BSikkiMetni, soru.CSikkiMetni, soru.DSikkiMetni, soru.ESikkiMetni };

                for (int i = 0; i < harfler.Length; i++)
                {
                    if (string.IsNullOrWhiteSpace(resimler[i]) && string.IsNullOrWhiteSpace(metinler[i]))
                        continue;

                    var sikPara = new WordParagraph(
                        new WordParagraphProperties(
                            new SpacingBetweenLines { Before = "15", After = "25" }
                        )
                    );

                    var sikRun = new WordRun(
                        RunOzellikleri(9, bold: true),
                        new WordText($"{harfler[i]}) ") { Space = SpaceProcessingModeValues.Preserve }
                    );
                    sikPara.Append(sikRun);

                    if (!string.IsNullOrEmpty(resimler[i]))
                    {
                        var sikResimPara = ResimParagrafiOlustur(mainPart, resimler[i]!, soruNo * 100 + i, soruHucreDXA, "optimize", false);
                        if (sikResimPara != null)
                        {
                            icerikHucre.Append(sikPara);
                            icerikHucre.Append(sikResimPara);
                            continue;
                        }
                    }

                    if (!string.IsNullOrEmpty(metinler[i]))
                    {
                        var secenekRun = new WordRun(
                            RunOzellikleri(9, bold: false),
                            new WordText(metinler[i]!) { Space = SpaceProcessingModeValues.Preserve }
                        );
                        sikPara.Append(secenekRun);
                    }

                    icerikHucre.Append(sikPara);
                }
            }

            if (!icerikHucre.Elements<WordParagraph>().Any())
            {
                icerikHucre.Append(new WordParagraph(new WordRun(new WordText(""))));
            }

            satir.Append(noHucre, icerikHucre);
            tablo.Append(satir);
            return tablo;
        }

        private List<Soru> OptimizeSoruSirasi(List<Soru> sorular, int soruHucreDXA, string resimBoyutu)
        {
            if (sorular.Count <= 2) return sorular.ToList();

            // Her sorunun tahmini sütun yüksekliğini (EMU cinsinden) hesapla ve Best-Fit ile sütunlara paketle
            const long colLimitEMU = 8600000L; // ~23.8cm sütun içi kullanılabilir yükseklik
            const long gapEMU = 180000L;

            var havuz = sorular.Select((s, idx) => new
            {
                Soru = s,
                Index = idx,
                Height = TahminiSoruYuksekligiEMU(s, soruHucreDXA, resimBoyutu)
            }).ToList();

            var sonuc = new List<Soru>(sorular.Count);
            long kullanilan = 0;

            while (havuz.Count > 0)
            {
                long kalan = colLimitEMU - kullanilan;
                int secilenIdx = -1;

                if (kullanilan == 0)
                {
                    secilenIdx = 0;
                }
                else
                {
                    long enIyiFark = long.MaxValue;
                    for (int i = 0; i < havuz.Count; i++)
                    {
                        long h = havuz[i].Height;
                        if (h <= kalan)
                        {
                            long fark = kalan - h;
                            if (fark < enIyiFark)
                            {
                                enIyiFark = fark;
                                secilenIdx = i;
                            }
                        }
                    }
                }

                if (secilenIdx != -1)
                {
                    var secilen = havuz[secilenIdx];
                    sonuc.Add(secilen.Soru);
                    kullanilan += secilen.Height + gapEMU;
                    havuz.RemoveAt(secilenIdx);
                }
                else
                {
                    kullanilan = 0;
                }
            }

            return sonuc;
        }

        private long TahminiSoruYuksekligiEMU(Soru soru, int hucreDXA, string resimBoyutu)
        {
            long toplam = 180000L; // alt/üst boşluk
            if (!string.IsNullOrEmpty(soru.SoruResmi))
            {
                try
                {
                    string b64 = soru.SoruResmi.Contains(",")
                        ? soru.SoruResmi.Substring(soru.SoruResmi.IndexOf(",") + 1)
                        : soru.SoruResmi;
                    var bytes = Convert.FromBase64String(b64);
                    var (_, cy) = ResimEMUHesapla(bytes, hucreDXA, resimBoyutu);
                    toplam += cy + 80000L;
                }
                catch
                {
                    toplam += 1800000L;
                }
            }
            if (soru.SoruMetniAyriMi && !string.IsNullOrWhiteSpace(soru.SoruMetni))
            {
                int satirSayisi = Math.Max(1, soru.SoruMetni.Length / 45 + 1);
                toplam += satirSayisi * 160000L;
            }
            if (soru.SikkarAyriMi)
            {
                int doluSik = new[] { soru.ASikkiMetni, soru.BSikkiMetni, soru.CSikkiMetni, soru.DSikkiMetni, soru.ESikkiMetni }
                    .Count(m => !string.IsNullOrWhiteSpace(m));
                toplam += doluSik * 140000L;
            }
            return toplam;
        }

        private WordParagraph? ResimParagrafiOlustur(
            MainDocumentPart mainPart,
            string base64,
            int soruNo,
            int hucreDXA,
            string resimBoyutu,
            bool ortala)
        {
            try
            {
                if (base64.Contains(","))
                {
                    base64 = base64.Substring(base64.IndexOf(",") + 1);
                }
                var imgBytes = Convert.FromBase64String(base64);
                var (cx, cy) = ResimEMUHesapla(imgBytes, hucreDXA, resimBoyutu);

                var imgPart = mainPart.AddImagePart(ResimContentType(imgBytes));
                using (var imgStream = new MemoryStream(imgBytes))
                    imgPart.FeedData(imgStream);

                string rId = mainPart.GetIdOfPart(imgPart);
                uint imgId = (uint)mainPart.ImageParts.Count();
                string ad = $"SoruResim_{soruNo}";

                var pProps = new WordParagraphProperties(
                    new SpacingBetweenLines { Before = "30", After = "40" }
                );
                if (ortala)
                {
                    pProps.Append(new Justification { Val = JustificationValues.Center });
                }

                var para = new WordParagraph(pProps);
                var run = new WordRun();

                var graphicData = new A.GraphicData(
                    new PIC.Picture(
                        new PIC.NonVisualPictureProperties(
                            new PIC.NonVisualDrawingProperties { Id = 0, Name = ad },
                            new PIC.NonVisualPictureDrawingProperties(
                                new A.PictureLocks { NoChangeAspect = true, NoChangeArrowheads = true })),
                        new PIC.BlipFill(
                            new A.Blip { Embed = rId },
                            new A.SourceRectangle(),
                            new A.Stretch(new A.FillRectangle())),
                        new PIC.ShapeProperties(
                            new A.Transform2D(
                                new A.Offset { X = 0, Y = 0 },
                                new A.Extents { Cx = cx, Cy = cy }),
                            new A.PresetGeometry(new A.AdjustValueList()) { Preset = A.ShapeTypeValues.Rectangle },
                            new A.NoFill(),
                            new A.Outline(new A.NoFill()))));
                graphicData.Uri = "http://schemas.openxmlformats.org/drawingml/2006/picture";

                var inline = new DW.Inline(
                    new DW.Extent { Cx = cx, Cy = cy },
                    new DW.EffectExtent { LeftEdge = 0, TopEdge = 0, RightEdge = 0, BottomEdge = 0 },
                    new DW.DocProperties { Id = imgId, Name = ad },
                    new DW.NonVisualGraphicFrameDrawingProperties(
                        new A.GraphicFrameLocks { NoChangeAspect = true }),
                    new A.Graphic(graphicData))
                {
                    DistanceFromTop = 0,
                    DistanceFromBottom = 0,
                    DistanceFromLeft = 0,
                    DistanceFromRight = 0
                };

                run.Append(new Drawing(inline));
                para.Append(run);
                return para;
            }
            catch
            {
                return null;
            }
        }

        private (long cx, long cy) ResimEMUHesapla(byte[] imgBytes, int hucreDXA, string resimBoyutu)
        {
            const int paddingDXA = 120;
            long maxCx = Math.Max(1200000L, (long)(hucreDXA - paddingDXA) * 635L);
            // Optimize modunda aşırı uzun görsellerin tek başına yarım sütunu kaplamasını önle (~7.2cm = 2,600,000 EMU)
            long maxCy = resimBoyutu == "optimize" ? 2600000L : 7800000L;

            try
            {
                using var img = SixLabors.ImageSharp.Image.Load(imgBytes);
                double dpiX = img.Metadata.HorizontalResolution > 10 ? img.Metadata.HorizontalResolution : 96;
                double dpiY = img.Metadata.VerticalResolution > 10 ? img.Metadata.VerticalResolution : 96;

                long oCx = (long)(img.Width / dpiX * 914400.0);
                long oCy = (long)(img.Height / dpiY * 914400.0);

                double scale = 1.0;

                if (resimBoyutu == "fit")
                {
                    scale = (double)maxCx / oCx;
                }
                else if (oCx > maxCx)
                {
                    scale = (double)maxCx / oCx;
                }

                long finalCx = (long)(oCx * scale);
                long finalCy = (long)(oCy * scale);

                if (finalCy > maxCy && finalCy > 0)
                {
                    double hRatio = (double)maxCy / finalCy;
                    finalCy = maxCy;
                    finalCx = (long)(finalCx * hRatio);
                }

                return (Math.Max(360000L, finalCx), Math.Max(240000L, finalCy));
            }
            catch
            {
                return (maxCx, (long)(maxCx * 0.72));
            }
        }

        private string ResimContentType(byte[] b) =>
            b.Length >= 2 && b[0] == 0xFF && b[1] == 0xD8 ? "image/jpeg" :
            b.Length >= 4 && b[0] == 0x89 && b[1] == 0x50 ? "image/png" :
            b.Length >= 4 && b[0] == 0x47 && b[1] == 0x49 ? "image/gif" :
            "image/png";

        private void AnahtarBolumuEkle(
            Body body,
            SectionProperties sorularSectPr,
            List<Soru> sorular,
            ExportOptions options,
            int tamGenislikDXA,
            int sayfaGenislikDXA,
            int solMarjDXA,
            int sagMarjDXA)
        {
            // Soruların çok sütunlu bölümünü sonlandıracak SectionProperties paragrafı ekle
            var sorularBolumSonuProps = (SectionProperties)sorularSectPr.CloneNode(true);
            var bolumAyiriciPara = new WordParagraph(
                new WordParagraphProperties(sorularBolumSonuProps)
            );
            sorularSectPr.InsertBeforeSelf(bolumAyiriciPara);

            // Son (belge sonu) SectionProperties'i 1 sütunlu yeni sayfa (NextPage) yap
            sorularSectPr.RemoveAllChildren<Columns>();
            sorularSectPr.AppendChild(new Columns { ColumnCount = 1, Space = "0" });
            sorularSectPr.RemoveAllChildren<SectionType>();
            sorularSectPr.PrependChild(new SectionType
            {
                Val = options.AnahtarKonum == "sonSayfaAlti" ? SectionMarkValues.Continuous : SectionMarkValues.NextPage
            });

            // Cevap Anahtarı Başlığı
            var baslikPara = new WordParagraph(
                new WordParagraphProperties(
                    new Justification { Val = JustificationValues.Center },
                    new SpacingBetweenLines { Before = "80", After = "160" }
                ),
                new WordRun(
                    RunOzellikleri(14, bold: true),
                    new WordText($"{(string.IsNullOrWhiteSpace(options.HeaderMetni) ? "SINAV" : options.HeaderMetni.ToUpperInvariant())} - CEVAP ANAHTARI")
                )
            );
            sorularSectPr.InsertBeforeSelf(baslikPara);

            if (options.DetayliCevapAnahtari)
            {
                for (int i = 0; i < sorular.Count; i++)
                {
                    var s = sorular[i];
                    string info = $"{i + 1}. {s.DogruCevapSikki}";
                    if (s.Ders != null && !string.IsNullOrEmpty(s.Ders.DersAdi)) info += $"  |  Ders: {s.Ders.DersAdi}";
                    if (s.Konu != null && !string.IsNullOrEmpty(s.Konu.KonuAdi)) info += $"  |  Konu: {s.Konu.KonuAdi}";
                    if (s.Kazanim != null && !string.IsNullOrEmpty(s.Kazanim.KazanimAdi)) info += $"  |  Kazanım: {s.Kazanim.KazanimAdi}";

                    var p = new WordParagraph(
                        new WordParagraphProperties(
                            new SpacingBetweenLines { Before = "30", After = "40" },
                            new ParagraphBorders(new BottomBorder { Val = BorderValues.Dotted, Size = 4, Color = "DDDDDD" })
                        ),
                        new WordRun(RunOzellikleri(10, bold: false), new WordText(info) { Space = SpaceProcessingModeValues.Preserve })
                    );
                    sorularSectPr.InsertBeforeSelf(p);
                }
            }
            else
            {
                // 10 sütunlu şık Cevap Anahtarı Tablosu
                const int sutunAdet = 10;
                int hucreGenislik = tamGenislikDXA / sutunAdet;

                var tablo = new Table(
                    new TableProperties(
                        new TableWidth { Width = (hucreGenislik * sutunAdet).ToString(), Type = TableWidthUnitValues.Dxa },
                        new TableJustification { Val = TableRowAlignmentValues.Center },
                        new TableBorders(
                            new TopBorder { Val = BorderValues.Single, Size = 4, Color = "BBBBBB" },
                            new BottomBorder { Val = BorderValues.Single, Size = 4, Color = "BBBBBB" },
                            new LeftBorder { Val = BorderValues.Single, Size = 4, Color = "BBBBBB" },
                            new RightBorder { Val = BorderValues.Single, Size = 4, Color = "BBBBBB" },
                            new InsideHorizontalBorder { Val = BorderValues.Single, Size = 4, Color = "DDDDDD" },
                            new InsideVerticalBorder { Val = BorderValues.Single, Size = 4, Color = "DDDDDD" }
                        )
                    )
                );

                var grid = new TableGrid();
                for (int c = 0; c < sutunAdet; c++)
                {
                    grid.Append(new GridColumn { Width = hucreGenislik.ToString() });
                }
                tablo.Append(grid);

                for (int i = 0; i < sorular.Count; i += sutunAdet)
                {
                    var tr = new TableRow();
                    for (int c = 0; c < sutunAdet; c++)
                    {
                        int idx = i + c;
                        var tc = new TableCell(
                            new TableCellProperties(
                                new TableCellWidth { Width = hucreGenislik.ToString(), Type = TableWidthUnitValues.Dxa },
                                new Shading { Val = ShadingPatternValues.Clear, Color = "auto", Fill = idx < sorular.Count ? "F8FAFC" : "FFFFFF" }
                            )
                        );

                        if (idx < sorular.Count)
                        {
                            tc.Append(
                                new WordParagraph(
                                    new WordParagraphProperties(
                                        new Justification { Val = JustificationValues.Center },
                                        new SpacingBetweenLines { Before = "20", After = "0" }
                                    ),
                                    new WordRun(RunOzellikleri(8, bold: false, renk: "64748B"), new WordText($"{idx + 1}"))
                                ),
                                new WordParagraph(
                                    new WordParagraphProperties(
                                        new Justification { Val = JustificationValues.Center },
                                        new SpacingBetweenLines { Before = "0", After = "30" }
                                    ),
                                    new WordRun(RunOzellikleri(11, bold: true, renk: "0F172A"), new WordText(sorular[idx].DogruCevapSikki ?? "A"))
                                )
                            );
                        }
                        else
                        {
                            tc.Append(new WordParagraph(new WordRun(new WordText(""))));
                        }

                        tr.Append(tc);
                    }
                    tablo.Append(tr);
                }

                sorularSectPr.InsertBeforeSelf(tablo);
            }
        }

        private async Task<byte[]> SablonOkuAsync(string? gorecliYol, int sutunSayisi)
        {
            if (!string.IsNullOrWhiteSpace(gorecliYol))
            {
                var tamYol = Path.Combine(_env.WebRootPath, gorecliYol);
                if (File.Exists(tamYol))
                {
                    return await File.ReadAllBytesAsync(tamYol);
                }
            }
            return VarsayilanSablonOlustur(sutunSayisi);
        }

        private RunProperties RunOzellikleri(int punto, bool bold, string? renk = null)
        {
            var rp = new RunProperties();
            rp.Append(new RunFonts { Ascii = "Arial", HighAnsi = "Arial", ComplexScript = "Arial" });
            rp.Append(new FontSize { Val = (punto * 2).ToString() });
            rp.Append(new FontSizeComplexScript { Val = (punto * 2).ToString() });
            if (bold) rp.Append(new WordBold());
            if (renk != null) rp.Append(new DocumentFormat.OpenXml.Wordprocessing.Color { Val = renk });
            return rp;
        }

        private byte[] VarsayilanSablonOlustur(int sutunSayisi)
        {
            using var ms = new MemoryStream();
            using var doc = WordprocessingDocument.Create(ms, WordprocessingDocumentType.Document);
            var mainPart = doc.AddMainDocumentPart();
            mainPart.Document = new Document();
            var body = mainPart.Document.AppendChild(new Body());

            var tablo = new Table(
                new TableProperties(
                    new TableWidth { Width = "5500", Type = TableWidthUnitValues.Dxa },
                    new TableLayout { Type = TableLayoutValues.Fixed }
                ),
                new TableGrid(new GridColumn { Width = "340" }, new GridColumn { Width = "5160" }),
                new TableRow(
                    new TableCell(new WordParagraph(new WordRun(new WordText("{no}")))),
                    new TableCell(new WordParagraph(new WordRun(new WordText("{sorular}"))))
                )
            );
            body.Append(tablo);

            body.Append(new SectionProperties(
                new PageSize { Width = 11906U, Height = 16838U },
                new PageMargin { Top = 425, Right = 340U, Bottom = 425, Left = 284U, Header = 400U, Footer = 400U, Gutter = 0U },
                new Columns { ColumnCount = (Int16Value)(short)sutunSayisi, Separator = sutunSayisi > 1, Space = "260" }
            ));

            mainPart.Document.Save();
            doc.Dispose();
            return ms.ToArray();
        }
    }
}
