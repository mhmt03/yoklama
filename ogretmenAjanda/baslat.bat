@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0baslat.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Bir hata olustu.
    pause
)
