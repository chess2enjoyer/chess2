@echo off
cd /d "%~dp0"
echo Starting Chess2 server...
start "" http://localhost:3000
node server.js
pause
