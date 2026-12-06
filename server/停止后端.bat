@echo off
setlocal
cd /d "%~dp0"
echo Stopping Game UI Forge services on ports 8083 / 8084 ...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports = 8083,8084; foreach ($p in $ports) { $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; foreach ($c in $conn) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host ('  stopped PID ' + $c.OwningProcess + ' on port ' + $p) } }"
echo Done.
pause
