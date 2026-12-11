param(
    [string]$FtpHost = "site99031.siteasp.net",
    [string]$FtpUser = "site99031",
    [string]$FtpPass = "Gundoner.1",
    [switch]$UploadDatabase = $false,
    [string]$WebSource = "",
    [switch]$SkipVersionBump = $false
)

function Bump-AppVersion {
    try {
        $appUpdateFile = Join-Path $PSScriptRoot "src\services\appUpdateService.ts"
        $pkgFile = Join-Path $PSScriptRoot "package.json"
        $appJsonFile = Join-Path $PSScriptRoot "app.json"
        if (-not (Test-Path $appUpdateFile)) { return }

        $content = Get-Content $appUpdateFile -Raw -Encoding UTF8
        $verMatch = [regex]::Match($content, "CURRENT_APP_VERSION\s*=\s*'(\d+)\.(\d+)\.(\d+)'")
        $codeMatch = [regex]::Match($content, "CURRENT_VERSION_CODE\s*=\s*(\d+)")
        if ($verMatch.Success -and $codeMatch.Success) {
            $major = [int]$verMatch.Groups[1].Value
            $minor = [int]$verMatch.Groups[2].Value
            $patch = [int]$verMatch.Groups[3].Value + 1
            $newVer = "$major.$minor.$patch"
            $newCode = [int]$codeMatch.Groups[1].Value + 1

            $content = [regex]::Replace($content, "CURRENT_APP_VERSION\s*=\s*'\d+\.\d+\.\d+'", "CURRENT_APP_VERSION = '$newVer'")
            $content = [regex]::Replace($content, "CURRENT_VERSION_CODE\s*=\s*\d+", "CURRENT_VERSION_CODE = $newCode")
            Set-Content -Path $appUpdateFile -Value $content -Encoding UTF8 -NoNewline

            if (Test-Path $pkgFile) {
                $pkg = Get-Content $pkgFile -Raw -Encoding UTF8
                $pkg = [regex]::Replace($pkg, '"version"\s*:\s*"\d+\.\d+\.\d+"', "`"version`": `"$newVer`"")
                Set-Content -Path $pkgFile -Value $pkg -Encoding UTF8 -NoNewline
            }
            if (Test-Path $appJsonFile) {
                $aj = Get-Content $appJsonFile -Raw -Encoding UTF8
                $aj = [regex]::Replace($aj, '"version"\s*:\s*"\d+\.\d+\.\d+"', "`"version`": `"$newVer`"")
                $aj = [regex]::Replace($aj, '"buildNumber"\s*:\s*"\d+"', "`"buildNumber`": `"$newCode`"")
                $aj = [regex]::Replace($aj, '"versionCode"\s*:\s*\d+', "`"versionCode`": $newCode")
                Set-Content -Path $appJsonFile -Value $aj -Encoding UTF8 -NoNewline
            }
            Write-Host "0. Versiyon otomatik guncellendi: v$newVer (Kod: $newCode)" -ForegroundColor Cyan
        }
    } catch {
        Write-Host "Versiyon guncelleme uyarisi: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

if (-not $SkipVersionBump) {
    Bump-AppVersion
}

function Upload-File([string]$localPath, [string]$remotePath) {
    $uri = "ftp://$FtpHost$remotePath"
    $req = [System.Net.FtpWebRequest]::Create($uri)
    $req.Credentials = New-Object System.Net.NetworkCredential($FtpUser, $FtpPass)
    $req.Method = [System.Net.WebRequestMethods+Ftp]::UploadFile
    $req.UseBinary = $true
    $req.UsePassive = $true
    $req.Timeout = 300000
    $req.ReadWriteTimeout = 300000
    $bytes = [System.IO.File]::ReadAllBytes($localPath)
    $req.ContentLength = $bytes.Length
    $st = $req.GetRequestStream()
    $st.Write($bytes, 0, $bytes.Length)
    $st.Close()
    $resp = $req.GetResponse()
    $resp.Close()
    Write-Host "Yuklendi: $remotePath ($([math]::Round($bytes.Length/1KB, 1)) KB)" -ForegroundColor Green
}

function Upload-File-With-Retry([string]$localPath, [string]$remotePath, [int]$maxRetries = 6) {
    for ($i = 1; $i -le $maxRetries; $i++) {
        try {
            Upload-File -localPath $localPath -remotePath $remotePath
            return
        } catch {
            Write-Host "[$i/$maxRetries] $remotePath dosya kilidi bekleniyor, 3 sn sonra tekrar deneniyor..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
        }
    }
    Write-Host "UYARI: $remotePath yuklenemedi: $($_.Exception.Message)" -ForegroundColor Red
}

function Make-Dir([string]$remotePath) {
    $uri = "ftp://$FtpHost$remotePath"
    try {
        $req = [System.Net.FtpWebRequest]::Create($uri)
        $req.Credentials = New-Object System.Net.NetworkCredential($FtpUser, $FtpPass)
        $req.Method = [System.Net.WebRequestMethods+Ftp]::MakeDirectory
        $req.UsePassive = $true
        $resp = $req.GetResponse()
        $resp.Close()
    } catch {}
}

function Delete-File([string]$remotePath) {
    $uri = "ftp://$FtpHost$remotePath"
    try {
        $req = [System.Net.FtpWebRequest]::Create($uri)
        $req.Credentials = New-Object System.Net.NetworkCredential($FtpUser, $FtpPass)
        $req.Method = [System.Net.WebRequestMethods+Ftp]::DeleteFile
        $req.UsePassive = $true
        $resp = $req.GetResponse()
        $resp.Close()
        Write-Host "Silindi: $remotePath" -ForegroundColor Yellow
    } catch {}
}

Write-Host "1. Kilit Acma: app_offline.htm yukleniyor..." -ForegroundColor Yellow
$offlineTemp = Join-Path $env:TEMP "app_offline.htm"
"<!DOCTYPE html><html><head><meta charset='utf-8'><title>Guncelleniyor</title></head><body style='font-family:sans-serif;text-align:center;padding:50px;'><h2>Sistem Guncelleniyor... Lutfen bekleyiniz.</h2></body></html>" | Out-File -FilePath $offlineTemp -Encoding utf8
try { Upload-File -localPath $offlineTemp -remotePath "/wwwroot/app_offline.htm" } catch {}
try { Upload-File -localPath $offlineTemp -remotePath "/wwwroot/wwwroot/app_offline.htm" } catch {}
Write-Host "IIS processinin kapanmasi bekleniyor (7 sn)..." -ForegroundColor Yellow
Start-Sleep -Seconds 7

if ($UploadDatabase) {
    Write-Host "2. Veritabani (ogretmenajanda.db) yukleniyor..." -ForegroundColor Cyan
    $dbLocal = "f:\mehmetg_gmail\developing\react\ogretmenAjanda\scratch\live_ogretmenajanda.db"
    if (Test-Path $dbLocal) {
        Upload-File-With-Retry -localPath $dbLocal -remotePath "/wwwroot/ogretmenajanda.db"
        Write-Host "Veritabani basariyla guncellendi!" -ForegroundColor Green
    }
} else {
    Write-Host "2. Veritabani yuklemesi ATLANDI (yalnizca kod dagitimi)." -ForegroundColor Gray
}

Write-Host "3. API DLL ve PDB yukleniyor..." -ForegroundColor Cyan
$publishDir = "f:\mehmetg_gmail\developing\react\ogretmenAjanda\server\OgretmenAjanda.Api\publish"
$dll = Join-Path $publishDir "OgretmenAjanda.Api.dll"
$pdb = Join-Path $publishDir "OgretmenAjanda.Api.pdb"
if (Test-Path $dll) { Upload-File-With-Retry -localPath $dll -remotePath "/wwwroot/OgretmenAjanda.Api.dll" }
if (Test-Path $pdb) { Upload-File-With-Retry -localPath $pdb -remotePath "/wwwroot/OgretmenAjanda.Api.pdb" }

Write-Host "4. Dizinler kontrol ediliyor..." -ForegroundColor Cyan
Make-Dir "/wwwroot/wwwroot"
# Web dosyalari parametreden, dist_web, dist veya server/OgretmenAjanda.Api/wwwroot altindan alinabilir (uploads klasoru haric)
$webSource = if ($WebSource -and (Test-Path $WebSource)) { $WebSource } elseif (Test-Path "dist_web") { "dist_web" } elseif (Test-Path "dist") { "dist" } else { "server\OgretmenAjanda.Api\wwwroot" }
$distDir = (Get-Item $webSource).FullName
$subDirs = Get-ChildItem -Path $webSource -Recurse -Directory | Where-Object { $_.FullName -notmatch '\\uploads' } | Sort-Object { $_.FullName.Length }
foreach ($d in $subDirs) {
    $relDir = $d.FullName.Substring($distDir.Length).Replace("\", "/")
    Make-Dir "/wwwroot$relDir"
    Make-Dir "/wwwroot/wwwroot$relDir"
}

Write-Host "4. Guncel Web JS ve HTML dosyalari yukleniyor..." -ForegroundColor Cyan
$distFiles = Get-ChildItem -Path $webSource -Recurse -File | Where-Object { $_.FullName -notmatch '\\uploads' }
foreach ($f in $distFiles) {
    $rel = $f.FullName.Substring($distDir.Length).Replace("\", "/")
    # Hem kok /wwwroot hem de /wwwroot/wwwroot altina yukle
    try { Upload-File -localPath $f.FullName -remotePath "/wwwroot$rel" } catch { Write-Host "Hata: /wwwroot$rel : $($_.Exception.Message)" -ForegroundColor Red }
    try { Upload-File -localPath $f.FullName -remotePath "/wwwroot/wwwroot$rel" } catch { Write-Host "Hata: /wwwroot/wwwroot$rel : $($_.Exception.Message)" -ForegroundColor Red }
}

Write-Host "5. app_offline.htm silinerek canli site aciliyor..." -ForegroundColor Cyan
Delete-File "/wwwroot/app_offline.htm"
Delete-File "/wwwroot/wwwroot/app_offline.htm"

Start-Sleep -Seconds 3

Write-Host "6. Canli Sunucu Saglik Testi..." -ForegroundColor Cyan
try {
    $res = Invoke-RestMethod -Uri "http://ogretmenajanda.runasp.net/health" -Method Get -TimeoutSec 15
    Write-Host "CANLI SUNUCU BASARIYLA ACILDI: $($res | ConvertTo-Json -Compress)" -ForegroundColor Green
} catch {
    Write-Host "Uyari: $($_.Exception.Message)" -ForegroundColor Yellow
}
