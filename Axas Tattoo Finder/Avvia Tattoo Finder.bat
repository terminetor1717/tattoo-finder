@echo off
chcp 65001 >nul
title Axas Tattoo Finder
cd /d "%~dp0"

set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY ( python --version >nul 2>nul && set "PY=python" )

if not defined PY (
  echo Python non e' installato. Lo installo adesso con winget...
  winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
  echo.
  echo Installazione terminata. Chiudi questa finestra e fai di nuovo doppio clic su "Avvia Tattoo Finder".
  pause
  exit /b
)

rem Di norma parte il programma con l'icona vicino all'orologio; la finestra nera resta solo se l'exe manca.
if not exist "Tattoo Finder.exe" copy "app\programma\Tattoo Finder.exe" "Tattoo Finder.exe" >nul 2>nul
if exist "Tattoo Finder.exe" ( start "" "%~dp0Tattoo Finder.exe" & exit /b )

echo Avvio di Axas Tattoo Finder... si aprira' il browser.
echo Lascia aperta questa finestra mentre usi l'app. Per chiudere l'app chiudi questa finestra.
rem Tutto su una riga: un aggiornamento puo' sostituire questo file mentre e' in uso.
( %PY% avvio.py || pause ) & exit /b
