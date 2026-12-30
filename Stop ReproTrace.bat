@echo off
setlocal
title ReproTrace - Stop ngrok and end FYP demo
cd /d "%~dp0" || goto :failed
echo.
echo   ReproTrace - Stop the demo webhook and local services
echo   Keep this window open until shutdown completes.
echo.
set "NODE=node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
set "MODE="
if /i "%~1"=="--check" set "MODE=--check"
"%NODE%" "server\scripts\stop-demo.cjs" %MODE%
if errorlevel 1 goto :failed
echo.
echo   Done.
timeout /t 3 /nobreak >nul 2>nul
exit /b 0

:failed
echo.
echo   Shutdown could not finish. See the message above.
pause
exit /b 1
