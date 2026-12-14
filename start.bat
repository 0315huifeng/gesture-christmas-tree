@echo off
cd /d "%~dp0"
curl -s -o nul http://localhost:5183/
if not errorlevel 1 (
  start "" http://localhost:5183/
  exit /b
)
echo Keep this window open while using the page. Close it to stop.
call npm run dev -- --port 5183 --strictPort --open
pause
