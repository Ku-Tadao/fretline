@echo off
rem Downloads Fretline's private Python, models, stem separation and ASIO support into this folder.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1" -Stems -Asio
if errorlevel 1 (echo. & echo Setup failed. See the message above. & pause & exit /b 1)
echo.
echo Setup finished. Start fretline.exe.
pause
