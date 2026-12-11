$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir
$host.UI.RawUI.WindowTitle = "Ogretmen Ajandasi Gelistirici Ortami"

$localIp = "127.0.0.1"
try {
    $foundIp = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias Wi-Fi*,Ethernet* -ErrorAction SilentlyContinue | Select-Object -ExpandProperty IPAddress -First 1)
    if ($foundIp) { $localIp = $foundIp }
} catch {}

Clear-Host
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   OGRETMEN AJANDASI GELİSTİRİCİ ORTAMI" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "   Web Arayuzu / API:     http://localhost:5079"
Write-Host "   BlueStacks / Expo Go:  exp://$($localIp):8081"
Write-Host "   Yerel Mobil API:       http://$($localIp):5079/api"
Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "[1/3] Acik kalan eski surecler (Port 5079 ve 8081) kontrol ediliyor..." -ForegroundColor Yellow
$ports = @(5079, 8081)
foreach ($p in $ports) {
    $conns = Get-NetTCPConnection -LocalPort $p -ErrorAction SilentlyContinue
    if ($conns) {
        $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($id in $pids) {
            if ($id -gt 4) {
                Write-Host "  -> Port $p uzerindeki surec (PID: $id) kapatiliyor..."
                Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
            }
        }
    }
}
Stop-Process -Name "OgretmenAjanda.Api" -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "[2/3] Web arayuzu kontrol ediliyor..." -ForegroundColor Yellow
$idx = "server\OgretmenAjanda.Api\wwwroot\index.html"
$needBuild = $false
if (-not (Test-Path $idx)) {
    $needBuild = $true
} else {
    $idxTime = (Get-Item $idx).LastWriteTime
    $newer = Get-ChildItem -Path "src","App.tsx" -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $idxTime } | Select-Object -First 1
    if ($newer) { $needBuild = $true }
}

if ($needBuild) {
    Write-Host "  -> Kaynak kodda degisiklik tespit edildi, web arayuzu derleniyor..." -ForegroundColor Cyan
    cmd /c "npx expo export --platform web"
    if (Test-Path "dist\index.html") {
        Remove-Item "server\OgretmenAjanda.Api\wwwroot\_expo" -Recurse -Force -ErrorAction SilentlyContinue
        Copy-Item "dist\*" "server\OgretmenAjanda.Api\wwwroot\" -Recurse -Force
        Remove-Item "dist" -Recurse -Force
        Write-Host "  -> Web arayuzu (wwwroot) basariyla guncellendi." -ForegroundColor Green
    }
} else {
    Write-Host "  -> Web arayuzu zaten guncel." -ForegroundColor Green
}

Write-Host ""
Write-Host "[3/3] Servisler (API ve Expo) baslatiliyor..." -ForegroundColor Yellow
Write-Host ""
cmd /c "npm run dev"

