@echo off
REM ---------------------------------------------------------------------------
REM OpenTerminal launcher - Windows
REM   Double-click this file, or: run_terminal.bat [port]
REM Needs only Python 3. No npm install, no build.
REM Works both inside the full repository and in the standalone zip.
REM ---------------------------------------------------------------------------
setlocal enabledelayedexpansion
cd /d "%~dp0"

set PORT=%1
if "%PORT%"=="" set PORT=8099

REM Works whether index.html sits next to this file or in frontend\public\terminal
set DIR=
if exist "index.html" if exist "js\" set DIR=%CD%
if "%DIR%"=="" if exist "frontend\public\terminal\index.html" set DIR=%CD%\frontend\public\terminal
if "%DIR%"=="" (
  echo [X] Could not find index.html.
  echo     Extract the whole zip, then run this file from inside that folder.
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
echo   serving  %DIR%
echo   open     http://127.0.0.1:%PORT%/
echo   stop     Ctrl+C
echo.

start "" "http://127.0.0.1:%PORT%/"
%PY% -m http.server %PORT% --directory "%DIR%"

echo.
echo Server stopped.
pause
