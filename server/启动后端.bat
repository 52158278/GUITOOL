@echo off
rem Game UI Forge - start backend + CORS proxy (English only, avoid cmd encoding issues)
cd /d "%~dp0"
if not exist gemini-web2api-go.exe (
  echo [ERROR] gemini-web2api-go.exe not found in this folder
  pause
  exit /b 1
)
start "gemini-backend" gemini-web2api-go.exe --port 8083 --admin-token guf-admin --db "%~dp0data\gemini.db"
start "cors-proxy" node cors-proxy.js
timeout /t 3 >nul
start "" http://localhost:8083/admin
echo.
echo Backend:   http://localhost:8083  (admin panel, token: guf-admin)
echo CORS proxy: http://localhost:8084  (use THIS in the Figma plugin settings)
echo.
echo Both are running in SEPARATE windows titled gemini-backend and cors-proxy.
echo Do NOT close those two windows while using the plugin.
pause
