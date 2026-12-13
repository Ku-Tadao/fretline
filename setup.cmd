@echo off
rem Downloads Fretline's private Python, models, stem separation and ASIO support into this folder.
if not exist "%~dp0scripts\setup.ps1" (echo Fretline's scripts folder is missing next to setup.cmd. & echo Extract the whole zip to a folder first, then run setup.cmd from there. & pause & exit /b 1)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1" -Stems -Asio
if %errorlevel% neq 0 (echo. & echo Setup failed. See the message above. & pause & exit /b 1)
echo.
echo Setup finished. Start fretline.exe.
pause
