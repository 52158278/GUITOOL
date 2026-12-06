@echo off
rem Game UI Forge - one-click launcher (portable, no admin required)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\start-guf.ps1"
if errorlevel 1 pause
