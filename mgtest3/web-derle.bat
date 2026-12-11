@echo off
cd /d "%~dp0frontend"
echo Web paketi derleniyor...
set OUT_DIR=dist_web_%RANDOM%
call npx expo export --platform web --output-dir %OUT_DIR%
if errorlevel 1 (
  echo Derleme basarisiz!
  pause
  exit /b 1
)
echo wwwroot guncelleniyor...
powershell -NoProfile -Command "Remove-Item '..\backend\wwwroot\_expo' -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item '..\backend\wwwroot\assets' -Recurse -Force -ErrorAction SilentlyContinue; Copy-Item '%OUT_DIR%\*' '..\backend\wwwroot\' -Recurse -Force; Remove-Item '%OUT_DIR%' -Recurse -Force -ErrorAction SilentlyContinue"
echo Tamamlandi!
pause
