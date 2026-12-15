@echo off
title French for Littles v1
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Download it from https://nodejs.org & pause & exit /b)
if not exist node_modules call npm install
if not exist data\ffl.sqlite call node setup.js
start "" http://localhost:3000
call npm start
pause
