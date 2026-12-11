/**
 * Nöbetçi Öğretmen Ders Telafi & Görevlendirme Çizelgesi Yazdırma Servisi
 * Resmî MEB formatında, A4 boyutunda baskı ve PDF kaydetme çıktısı üretir.
 * Tekil ders saatinde görevlendirme yapıldığında o ders saatine giren tüm öğretmen ve şubeleri de gösterir.
 */

export interface DutyPrintSlot {
  lessonHour: number;
  className: string;
  lessonName: string;
  absentTeacherName: string;
  absenceReason?: string; // Gelmeme nedeni (isteğe bağlı)
  assignedTeachers: {
    teacherName: string;
    dutyPlace: string;
  }[];
  // O ders saatindeki diğer normal ders ve öğretmenler
  otherClassesInHour?: {
    className: string;
    lessonName: string;
    teacherName: string;
  }[];
}

export interface DutyPrintOptions {
  schoolName: string;
  dayName: string;
  dateStr?: string;
  slots: DutyPrintSlot[];
  directorName?: string;
  showAllClassesInHour?: boolean;
  teacherColTitle?: string; // Örn: 'Öğretmen' veya 'Gelmeyen / İzinli Öğretmen'
}

export function generateDutyAssignmentHtml(options: DutyPrintOptions): string {
  const escapeHtml = (s?: string) =>
    String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const { schoolName, dayName, slots, dateStr, directorName, showAllClassesInHour, teacherColTitle } = options;
  const colTeacherHeader = teacherColTitle || 'Gelmeyen / İzinli Öğretmen';
  const todayStr = dateStr || new Date().toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const rowsHtml = slots.length === 0
    ? `<tr><td colspan="7" style="text-align: center; padding: 24px; color: #64748B;">Seçilen günde görevlendirme yapılacak ders bulunmamaktadır.</td></tr>`
    : slots.map((slot) => {
        const isAssigned = slot.assignedTeachers.length > 0;
        const assignedNames = isAssigned
          ? slot.assignedTeachers.map(t => `<span class="assigned-tag">🛡️ ${escapeHtml(t.teacherName)}</span>`).join(' ')
          : '<span style="color:#64748B; font-style:italic;">—</span>';

        const dutyPlaces = isAssigned
          ? slot.assignedTeachers.map(t => t.dutyPlace).filter(Boolean).join(', ')
          : '—';

        // O ders saatinde o saatte derste olan diğer tüm şube ve öğretmenler
        let otherClassesHtml = '';
        if (showAllClassesInHour && slot.otherClassesInHour && slot.otherClassesInHour.length > 0) {
          otherClassesHtml = `
            <div class="other-classes-box">
              <div class="other-classes-title">📌 ${slot.lessonHour}. Ders Saatinde Derse Giren Diğer Şubeler ve Öğretmenler (${slot.otherClassesInHour.length} Sınıf):</div>
              <div class="other-classes-grid">
                ${slot.otherClassesInHour.map(c => `
                  <div class="other-class-item">
                    <span class="c-badge">${escapeHtml(c.className)}</span>
                    <span class="c-teacher">${escapeHtml(c.teacherName)}</span>
                    <span class="c-lesson">(${escapeHtml(c.lessonName)})</span>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }

        return `
          <tr class="${isAssigned ? 'assigned-row' : ''}">
            <td style="text-align: center; font-weight: 800; width: 65px; font-size: 12px; background: #F8FAFC;">
              ${slot.lessonHour}. Ders
            </td>
            <td style="text-align: center; font-weight: 800; width: 90px; color: #1E293B; font-size: 13px;">
              ${escapeHtml(slot.className || '—')}
            </td>
            <td style="text-align: left; font-weight: 600; color: #334155;">
              ${escapeHtml(slot.lessonName || '—')}
            </td>
            <td style="text-align: left; color: ${isAssigned ? '#991B1B' : '#0F172A'}; font-weight: 700;">
              <span class="${isAssigned ? 'absent-badge' : 'normal-teacher-badge'}">
                ${isAssigned ? '❌ ' : ''}${escapeHtml(slot.absentTeacherName)}
              </span>
              ${slot.absenceReason ? `<div style="font-size: 10.5px; font-weight: 600; color: #64748B; font-style: italic; margin-top: 3px;">Mazeret: ${escapeHtml(slot.absenceReason)}</div>` : ''}
            </td>
            <td style="text-align: left; font-weight: 800; background: #F0FDF4;">
              ${assignedNames}
            </td>
            <td style="text-align: center; font-size: 11px; font-weight: 600; color: #15803D;">
              ${escapeHtml(dutyPlaces)}
            </td>
            <td style="text-align: center; width: 85px;"></td>
          </tr>
          ${otherClassesHtml ? `
            <tr>
              <td colspan="7" style="padding: 0; border-top: none; background: #FAFAFA;">
                ${otherClassesHtml}
              </td>
            </tr>
          ` : ''}
        `;
      }).join('');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nöbetçi Öğretmen Görevlendirme Çizelgesi - ${todayStr}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0;
      padding: 16px;
      color: #0F172A;
      background: #FFFFFF;
      font-size: 11.5px;
      line-height: 1.35;
    }
    .print-actions {
      margin-bottom: 16px;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
    .btn {
      padding: 8px 18px;
      font-size: 13px;
      font-weight: 700;
      border-radius: 6px;
      cursor: pointer;
      border: 1px solid #CBD5E1;
      background: #4F46E5;
      color: #FFFFFF;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn:hover {
      background: #4338CA;
    }
    .btn-secondary {
      background: #F1F5F9;
      color: #334155;
    }

    @media print {
      .print-actions {
        display: none !important;
      }
      body {
        padding: 0;
      }
    }

    .header-box {
      text-align: center;
      border-bottom: 2px solid #0F172A;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .header-box .tc {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1px;
    }
    .header-box .school {
      font-size: 15px;
      font-weight: 800;
      text-transform: uppercase;
      margin-top: 2px;
      letter-spacing: 0.5px;
    }
    .header-box .title {
      font-size: 13.5px;
      font-weight: 800;
      margin-top: 4px;
      color: #1E1B4B;
      text-transform: uppercase;
    }

    .meta-bar {
      display: flex;
      justify-content: space-between;
      margin-bottom: 10px;
      font-size: 11.5px;
      padding: 6px 10px;
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
    }
    .meta-item {
      font-weight: 600;
    }
    .meta-val {
      font-weight: 800;
      color: #1E293B;
    }

    table.schedule-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    table.schedule-table th,
    table.schedule-table td {
      border: 1px solid #475569;
      padding: 6px 7px;
      font-size: 11px;
    }
    table.schedule-table th {
      background-color: #EDE9FE;
      color: #312E81;
      font-weight: 800;
      text-align: center;
      text-transform: uppercase;
      font-size: 10.5px;
    }

    .assigned-row {
      background-color: #FFFFFF;
    }
    .assigned-tag {
      display: inline-block;
      background: #15803D;
      color: #FFFFFF;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 800;
      box-shadow: 0 1px 2px rgba(0,0,0,0.1);
    }
    .absent-badge {
      display: inline-block;
      color: #991B1B;
      font-size: 11.5px;
      font-weight: 700;
    }
    .normal-teacher-badge {
      display: inline-block;
      color: #1E293B;
      font-size: 11.5px;
      font-weight: 700;
    }

    /* O saatte derse giren diğer öğretmen ve şubeler */
    .other-classes-box {
      padding: 6px 10px 8px 10px;
      background: #F8FAFC;
      border-left: 4px solid #6366F1;
      border-bottom: 1px solid #E2E8F0;
    }
    .other-classes-title {
      font-size: 10px;
      font-weight: 800;
      color: #4338CA;
      text-transform: uppercase;
      margin-bottom: 5px;
      letter-spacing: 0.3px;
    }
    .other-classes-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 5px 12px;
    }
    .other-class-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      padding: 2px 6px;
      border-radius: 4px;
    }
    .other-class-item .c-badge {
      font-weight: 800;
      color: #1E293B;
      background: #E2E8F0;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .other-class-item .c-teacher {
      font-weight: 700;
      color: #0F172A;
    }
    .other-class-item .c-lesson {
      color: #64748B;
    }

    .footer-note {
      font-size: 10.5px;
      color: #475569;
      font-style: italic;
      margin-top: 6px;
      line-height: 1.4;
    }

    .sign-section {
      margin-top: 28px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      page-break-inside: avoid;
    }
    .sign-box {
      text-align: center;
      width: 200px;
    }
    .sign-title {
      font-weight: 800;
      font-size: 11.5px;
      color: #0F172A;
    }
    .sign-name {
      margin-top: 4px;
      font-weight: 600;
      font-size: 11px;
    }
    .sign-line {
      margin-top: 36px;
      border-top: 1px dashed #64748B;
      font-size: 10px;
      color: #64748B;
      padding-top: 4px;
    }
  </style>
</head>
<body>
  <div class="print-actions">
    <button class="btn btn-secondary" onclick="window.close()">✕ Kapat</button>
    <button class="btn" onclick="window.print()">🖨️ Yazdır / PDF Olarak Kaydet</button>
  </div>

  <div class="header-box">
    <div class="tc">T.C.</div>
    <div class="school">${schoolName || 'MİLLÎ EĞİTİM BAKANLIĞI'}</div>
    <div class="title">GÜNLÜK NÖBETÇİ ÖĞRETMEN DERS TELAFİ VE GÖREVLENDİRME ÇİZELGESİ</div>
  </div>

  <div class="meta-bar">
    <div class="meta-item">Tarih: <span class="meta-val">${todayStr}</span></div>
    <div class="meta-item">Gün: <span class="meta-val">${dayName}</span></div>
    <div class="meta-item">Toplam Görevlendirilen Ders: <span class="meta-val">${slots.length} Saat</span></div>
  </div>

  <table class="schedule-table">
    <thead>
      <tr>
        <th>Saat</th>
        <th>Şube</th>
        <th>Ders Adı</th>
        <th>${escapeHtml(colTeacherHeader)}</th>
        <th>Görevlendirilen Nöbetçi Öğretmen</th>
        <th>Nöbet Yeri</th>
        <th>İmza</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="footer-note">
    * Görevlendirilen nöbetçi öğretmenler belirgin olarak yeşil arka plan ve simgeyle gösterilmiştir. İlgili ders saatinde görevli nöbetçi öğretmenler sınıflarda dersin düzenini ve telafisini sağlamak üzere görevlendirilmiştir.
  </div>

  <div class="sign-section">
    <div class="sign-box">
      <div class="sign-title">Nöbetçi Müdür Yardımcısı</div>
      <div class="sign-name">İmza</div>
      <div class="sign-line">... / ... / 2026</div>
    </div>

    <div class="sign-box">
      <div class="sign-title">UYGUNDUR</div>
      <div class="sign-name">${directorName || 'Okul Müdürü'}</div>
      <div class="sign-line">Mühür / İmza</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Web ve genel ortamda yazdırma tetikleyicisi
 */
export function printDutyAssignments(options: DutyPrintOptions): boolean {
  try {
    const html = generateDutyAssignmentHtml(options);

    if (typeof window !== 'undefined' && window.open) {
      const printWin = window.open('', '_blank', 'width=960,height=800,menubar=no,toolbar=no,location=no,status=no');
      if (printWin) {
        printWin.document.open();
        printWin.document.write(html);
        printWin.document.close();
        printWin.focus();
        setTimeout(() => {
          try {
            printWin.print();
          } catch (e) {
            // popup/print engellenirse
          }
        }, 500);
        return true;
      }
    }

    // Fallback: If window.open is blocked or not available, use hidden iframe
    if (typeof document !== 'undefined') {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow?.focus();
        setTimeout(() => {
          iframe.contentWindow?.print();
          setTimeout(() => {
            document.body.removeChild(iframe);
          }, 2000);
        }, 500);
        return true;
      }
    }

    return false;
  } catch (error) {
    console.error('Yazdırma işlemi başlatılırken hata oluştu:', error);
    return false;
  }
}
