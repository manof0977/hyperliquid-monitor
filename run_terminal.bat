@echo off
REM ---------------------------------------------------------------------------
REM OpenTerminal launcher - Windows
REM   Double-click this file, or: run_terminal.bat [port]
REM Needs only Python 3. No npm install, no build.
REM ---------------------------------------------------------------------------
setlocal enabledelayedexpansion
cd /d "%~dp0"

set PORT=%1
if "%PORT%"=="" set PORT=8099

if not exist "frontend\public\terminal\index.html" (
  echo [X] frontend\public\terminal\index.html not found.
  echo     Run this from the repository root.
  pause
  exit /b 1
)

set PY=
where python >nul 2>&1 && set PY=python
if "%PY%"=="" ( where py >nul 2>&1 && set PY=py )
if "%PY%"=="" (
  echo [X] Python 3 not found. Install it from https://python.org
  echo     During install, tick "Add python.exe to PATH".
  pause
  exit /b 1
)

echo.
echo   OpenTerminal
echo   --------------------------------------------
echo   serving  frontend\public\terminal
echo   open     http://127.0.0.1:%PORT%/
echo   stop     Ctrl+C
echo.

start "" "http://127.0.0.1:%PORT%/"
%PY% -m http.server %PORT% --directory "frontend\public\terminal"

echo.
echo Server stopped.
pause
