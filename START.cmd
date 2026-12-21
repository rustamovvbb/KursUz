@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS from https://nodejs.org/ then reopen this file.
  pause
  exit /b 1
)
if not exist node_modules\.bin\vite.cmd (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run dev
if errorlevel 1 goto failed
exit /b
:failed
echo Startup failed. See the message above.
pause
exit /b 1
