$ErrorActionPreference = "Continue"

$WorkspaceDir = "F:\mehmetg_gmail\developing\react"
$GorevFile    = Join-Path $WorkspaceDir "görev.md"
$LogFile      = Join-Path $WorkspaceDir "scripts\gorev_run.log"
$DoneFlag     = Join-Path $WorkspaceDir "scripts\gorev_done.flag"
$AgyExe       = Join-Path $env:LOCALAPPDATA "agy\bin\agy.exe"

function Write-Log([string]$msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

if (Test-Path $DoneFlag) {
    Write-Log "Görev daha önce tamamlandığı için tekrar çalıştırılmadı ($DoneFlag mevcut)."
    exit 0
}

if (-not (Test-Path $AgyExe)) {
    Write-Log "HATA: agy.exe bulunamadı: $AgyExe"
    exit 1
}

if (-not (Test-Path $GorevFile)) {
    Write-Log "HATA: görev.md bulunamadı: $GorevFile"
    exit 1
}

Set-Location $WorkspaceDir
Write-Log "Görev başlatılıyor: $GorevFile"

$prompt = "F:\mehmetg_gmail\developing\react\görev.md dosyasını oku ve içinde yazan tüm adımları eksiksiz uygula. Bitirdiğinde yapılanları ve doğrulama sonuçlarını özetle."

& $AgyExe -p $prompt --mode auto --dangerously-skip-permissions --print-timeout 0 *>> $LogFile
$exitCode = $LASTEXITCODE

Write-Log "agy.exe çıkış kodu: $exitCode"
if ($exitCode -eq 0) {
    "Tamamlandı: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Set-Content -Path $DoneFlag -Encoding UTF8
}
exit $exitCode

