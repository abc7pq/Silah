@echo off
rem Restart the Silah dev server: stop whatever listens on port 3000, refresh the database client, start "npm run dev".
rem Double-click this file. Leave the window open: it IS the running server (closing it stops the app).
title Silah dev server (port 3000)
cd /d "%~dp0app"
echo.
echo [1/3] Stopping the old server on port 3000...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3000 " ^| findstr LISTENING') do taskkill /PID %%p /T /F >nul 2>&1
timeout /t 2 /nobreak >nul
echo [2/3] Refreshing the database client...
call npx prisma generate
echo [3/3] Starting the server (scheduler included). Leave this window open.
echo.
call npm run dev
