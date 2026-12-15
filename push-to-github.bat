@echo off
title Push French for Littles to GitHub
cd /d "%~dp0"
echo.
echo ===== French for Littles - push to GitHub =====
echo Folder: %CD%
echo.
where git >nul 2>nul || (echo Git is not installed. Download: https://git-scm.com/download/win & pause & exit /b)
if not exist server.js (echo ERROR: server.js not found. Put this file inside the ffl-app folder. & pause & exit /b)

rem --- make this folder its own git repo (ignores any parent repo like C:\Users\Gaurav) ---
if not exist ".git" git init
git checkout -B main >nul 2>nul

rem --- remote ---
git remote remove origin >nul 2>nul
git remote add origin https://github.com/gauravchdgl-hub/frenchforlittles.git

rem --- name/email if missing ---
git config user.name >nul 2>nul || git config user.name "Gaurav Chadgal"
git config user.email >nul 2>nul || git config user.email "gauravchdgl@users.noreply.github.com"

rem --- safety: never upload secrets or node_modules ---
if not exist ".gitignore" (echo node_modules> .gitignore & echo .env>> .gitignore & echo data>> .gitignore & echo *.log>> .gitignore)
git rm -r --cached node_modules .env data >nul 2>nul

echo.
echo Version in package.json:
findstr /C:"\"version\"" package.json
echo.
git add -A
git commit -m "French for Littles v1.4 - %date% %time%"
echo.
echo Pushing to GitHub (a login window may open)...
git push -u origin main --force
if errorlevel 1 (echo. & echo PUSH FAILED - copy the red text above and send it. & pause & exit /b)
echo.
echo ===== DONE =====
echo Check: https://github.com/gauravchdgl-hub/frenchforlittles/blob/main/package.json
echo It must show "version": "1.4.0"
start "" https://github.com/gauravchdgl-hub/frenchforlittles/blob/main/package.json
pause
