import { Student } from '../types';

export type TransferMode = 'questions_only' | 'grade_only' | 'both';
export type ZeroScoreBehavior = 'write_zero' | 'skip_empty' | 'write_g';
export type AdvanceKeyType = 'TAB' | 'ENTER' | 'DOWN';

export interface KeyboardTransferOptions {
  mode: TransferMode;
  zeroBehavior: ZeroScoreBehavior;
  cellAdvanceKey: AdvanceKeyType;
  rowEndAdvanceKey: AdvanceKeyType;
  extraRowEndTabs: number;
  delayMs: number;
}

export interface StudentTransferRow {
  studentNo: string;
  fullName: string;
  values: (string | null)[];
}

/**
 * Öğrencileri okul numarasına göre sayısal olarak sıralar (e-Okul sırasıyla birebir uyum).
 */
export function sortStudentsByNumber(students: Student[]): Student[] {
  return [...students].sort((a, b) => {
    const na = parseInt(String(a.student_number || '').replace(/\D/g, ''), 10);
    const nb = parseInt(String(b.student_number || '').replace(/\D/g, ''), 10);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
    return String(a.student_number || '').localeCompare(String(b.student_number || ''), 'tr');
  });
}

/**
 * Seçilen aktarım moduna göre her öğrenci için sırayla girilecek değerleri üretir.
 * null = kutuyu boş bırak ve sadece geçiş tuşuna bas.
 */
export function buildTransferRows(
  students: Student[],
  studentScores: Record<number, Record<number, number>>,
  questionCount: number,
  getStudentTotal: (studentId: number) => number,
  options: KeyboardTransferOptions,
  absentStudentIds?: Record<number, boolean>
): StudentTransferRow[] {
  const sorted = sortStudentsByNumber(students);

  return sorted.map((st) => {
    const isMarkedAbsent = !!absentStudentIds?.[st.id];
    const rowScores = studentScores[st.id] || {};
    const total = Math.round(getStudentTotal(st.id));
    const hasAnyScore = Array.from({ length: questionCount }).some((_, q) => (rowScores[q] || 0) > 0);
    const values: (string | null)[] = [];

    const formatVal = (num: number, isAllZeroStudent: boolean): string | null => {
      // Öğrenci "Girmedi" olarak işaretlenmişse kesinlikle hiçbir not veya 0 girilmez, kutu boş geçilir
      if (isMarkedAbsent) return null;
      if (num > 0) return String(Math.round(num));
      if (isAllZeroStudent) {
        if (options.zeroBehavior === 'write_g') return 'G';
        if (options.zeroBehavior === 'skip_empty') return null;
        return '0';
      }
      if (options.zeroBehavior === 'skip_empty') return null;
      return '0';
    };

    if (options.mode === 'questions_only' || options.mode === 'both') {
      for (let q = 0; q < questionCount; q++) {
        values.push(formatVal(rowScores[q] || 0, !hasAnyScore));
      }
    }

    if (options.mode === 'grade_only' || options.mode === 'both') {
      values.push(formatVal(total, !hasAnyScore));
    }

    return {
      studentNo: st.student_number || '—',
      fullName: `${st.first_name} ${st.last_name}`.trim(),
      values,
    };
  });
}

function toSendKeysToken(key: AdvanceKeyType): string {
  if (key === 'ENTER') return '{ENTER}';
  if (key === 'DOWN') return '{DOWN}';
  return '{TAB}';
}

/**
 * Kurulum gerektirmeyen, Windows'ta çift tıklanıp Ctrl+F8 ile başlatılan .bat + PowerShell klavye robotu üretir.
 * ESC tuşuna basıldığında anında durur.
 */
export function generateWindowsKeyboardRobotBat(
  examLabel: string,
  rows: StudentTransferRow[],
  options: KeyboardTransferOptions
): string {
  const cellKey = toSendKeysToken(options.cellAdvanceKey);
  const rowEndKey = toSendKeysToken(options.rowEndAdvanceKey);
  const delay = Math.max(40, Math.min(5000, Number(options.delayMs) || 120));
  const extraTabs = Math.max(0, Math.min(15, Number(options.extraRowEndTabs) || 0));

  // Adım listesi: her eleman "VAL:deger" veya "KEY:{TAB}" şeklinde
  const steps: string[] = [];
  rows.forEach((row, rIdx) => {
    const isLastRow = rIdx === rows.length - 1;
    row.values.forEach((val, vIdx) => {
      const isLastColInRow = vIdx === row.values.length - 1;
      if (val !== null && val !== '') {
        steps.push(`VAL:${val}`);
      }
      if (!isLastColInRow) {
        steps.push(`KEY:${cellKey}`);
      } else if (!isLastRow) {
        steps.push(`KEY:${rowEndKey}`);
        for (let t = 0; t < extraTabs; t++) {
          steps.push('KEY:{TAB}');
        }
      }
    });
  });

  const payloadBase64 =
    typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(JSON.stringify({ examLabel, delay, steps }))))
      : '';

  const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KeyCheck {
    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);
}
"@

$jsonText = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String("${payloadBase64}"))
$data = $jsonText | ConvertFrom-Json

Clear-Host
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  OGRETMEN AJANDA - E-OKUL / DIS SISTEM KLAVYE ROBOTU" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Sinav      : $($data.examLabel)" -ForegroundColor Yellow
Write-Host "Ogrenci    : ${rows.length} ogrenci" -ForegroundColor Yellow
Write-Host "Hiz        : $($data.delay) ms bekleme" -ForegroundColor Yellow
Write-Host ""
Write-Host "NASIL BASLATILIR?" -ForegroundColor Green
Write-Host "1. e-Okul (veya hedef program) penceresine gecin."
Write-Host "2. 1. ogrencinin ILK not/puan kutucuguna fareyle tiklayin."
Write-Host "3. Hazir olunca klavyeden [ Ctrl + F8 ] tuslarina basin."
Write-Host ""
Write-Host "   [ Ctrl + F8 ] = Aktarimi Baslat" -ForegroundColor Cyan
Write-Host "   [ ESC ]       = Acil Durdur / Iptal" -ForegroundColor Red
Write-Host ""
Write-Host "Ctrl + F8 tuslarina basilmasi bekleniyor..." -ForegroundColor Magenta

while ($true) {
    if (([KeyCheck]::GetAsyncKeyState(0x1B) -band 0x8000) -ne 0) {
        Write-Host ""
        Write-Host "Iptal edildi (ESC)." -ForegroundColor Red
        exit
    }
    $ctrlDown = (([KeyCheck]::GetAsyncKeyState(0x11) -band 0x8000) -ne 0)
    $f8Down = (([KeyCheck]::GetAsyncKeyState(0x77) -band 0x8000) -ne 0)
    if ($ctrlDown -and $f8Down) {
        while (([KeyCheck]::GetAsyncKeyState(0x11) -band 0x8000) -ne 0 -or ([KeyCheck]::GetAsyncKeyState(0x77) -band 0x8000) -ne 0) {
            Start-Sleep -Milliseconds 30
        }
        break
    }
    Start-Sleep -Milliseconds 50
}

Write-Host ""
Write-Host "Aktarim basliyor (0.5 sn)..." -ForegroundColor Green
Start-Sleep -Milliseconds 500

foreach ($step in $data.steps) {
    if (([KeyCheck]::GetAsyncKeyState(0x1B) -band 0x8000) -ne 0) {
        Write-Host ""
        Write-Host "Acil durdurma (ESC) algilandi! Durduruldu." -ForegroundColor Red
        break
    }
    if ($step.StartsWith("VAL:")) {
        $txt = $step.Substring(4)
        [System.Windows.Forms.SendKeys]::SendWait("^a")
        Start-Sleep -Milliseconds 20
        [System.Windows.Forms.SendKeys]::SendWait($txt)
    } elseif ($step.StartsWith("KEY:")) {
        $k = $step.Substring(4)
        [System.Windows.Forms.SendKeys]::SendWait($k)
    }
    Start-Sleep -Milliseconds $data.delay
}

Write-Host ""
Write-Host "Islem tamamlandi! Pencereyi kapatabilirsiniz." -ForegroundColor Green
pause
`.trim();

  const encodedPs =
    typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(psScript)))
      : '';

  // UTF-8 BOM'suz temiz .bat dosyası: PowerShell'i UTF8 bellekten çalıştırır, Türkçe karakter sorunu olmaz.
  return `@echo off
chcp 65001 >nul
title Ogretmen Ajanda - Klavye Robotu
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${encodedPs}')); Invoke-Expression $s"
`;
}

/**
 * Tarayıcı yer imi (Bookmarklet) veya Geliştirici Konsolu üzerinden
 * o an aktif olan input kutusundan itibaren tüm değerleri sırayla DOM'a yazar.
 */
export function generateEOkulBookmarkletCode(rows: StudentTransferRow[]): string {
  const flatValues: (string | null)[] = [];
  rows.forEach((r) => {
    r.values.forEach((v) => flatValues.push(v));
  });
  const jsonPayload = JSON.stringify(flatValues);
  const code = `(function(){var vals=${jsonPayload};var el=document.activeElement;if(!el||el.tagName!=='INPUT'){alert('Lutfen once e-Okulda ilk ogrencinin ilk not kutucuguna tiklayin!');return;}var all=Array.from(document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=image]):not([disabled]):not([readonly])')).filter(function(x){return x.offsetParent!==null;});var idx=all.indexOf(el);if(idx<0){alert('Aktif kutucuk bulunamadi.');return;}var n=0;for(var i=0;i<vals.length&&(idx+i)<all.length;i++){var inp=all[idx+i];if(vals[i]!==null){inp.focus();inp.value=vals[i];inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}));inp.dispatchEvent(new Event('blur',{bubbles:true}));n++;}}alert(n+' kutucuk basariyla dolduruldu!');})();`;
  return `javascript:${code}`;
}

/**
 * Web tarayıcısında dosya indirme tetikler.
 */
export function downloadTextFileOnWeb(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
