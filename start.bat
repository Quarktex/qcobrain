@echo off
rem Double-click to start qcobrain (Windows).
cd /d "%~dp0"
where node >nul 2>nul || (echo qcobrain needs Node.js 20.10 or newer: https://nodejs.org & pause & exit /b 1)
if not exist node_modules\@anthropic-ai\sdk call npm install --no-audit --no-fund
rem A downloaded copy keeps your brain in its own folder, so replacing this folder never touches your notes.
if not exist .git if not defined QCOBRAIN_BRAIN set "QCOBRAIN_BRAIN=%USERPROFILE%\qcobrain"
node bin\qcobrain.js start
pause
