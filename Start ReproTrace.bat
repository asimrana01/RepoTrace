@echo off
setlocal
title ReproTrace - FYP Demo and ngrok
cd /d "%~dp0" || goto :failed
echo.
echo   ReproTrace  -  FYP Demo with fixed ngrok webhook
echo   Please keep this window open while the services start.
echo.
set "NODE=node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
"%NODE%" "server\scripts\start-demo.cjs"
if errorlevel 1 goto :failed
echo.
echo   Demo ready. Opening http://localhost:5174/
start "" "http://localhost:5174/"
if errorlevel 1 goto :failed
exit /b 0

:failed
echo.
echo   ReproTrace could not finish starting. See the message above.
echo   Logs: %LOCALAPPDATA%\ReproTrace\Desktop
echo.
pause
exit /b 1
