@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "try { $reply=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4178/' -TimeoutSec 2; if ($reply.Content -like '*id=*stage*data-seat=*') { exit 0 } } catch {} ; exit 1"
if not errorlevel 1 goto open
if not exist "node_modules\vite\bin\vite.js" call npm ci
if not exist "node_modules\vite\bin\vite.js" exit /b 1
start "Interlude" /min node "node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 4178 --strictPort --open
exit /b
:open
start "" "http://127.0.0.1:4178/"

