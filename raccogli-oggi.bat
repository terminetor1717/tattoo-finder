@echo off
REM Raccoglie i link Google Maps fino al limite giornaliero (290 ricerche), a blocchi da 30.
REM Avvio: doppio clic su questo file. Per fermarlo: chiudi la finestra o premi Ctrl+C.
chcp 65001 >nul
cd /d "%~dp0"

REM Usa i modelli Claude del tuo abbonamento (ignora le impostazioni Qwen/OpenChat solo qui)
set ANTHROPIC_DEFAULT_HAIKU_MODEL=
set ANTHROPIC_DEFAULT_OPUS_MODEL=
set ANTHROPIC_DEFAULT_SONNET_MODEL=
set ANTHROPIC_MODEL=
set ANTHROPIC_BASE_URL=
set ANTHROPIC_AUTH_TOKEN=
set ANTHROPIC_API_KEY=

if "%GOOGLE_MAPS_API_KEY%"=="" (
  echo Manca la chiave GOOGLE_MAPS_API_KEY. Esegui setx e riapri.
  goto fine
)

set BLOCCO=0
:loop
for /f "tokens=1,2" %%a in ('python scripts\links.py left') do (
  set RIM=%%a
  set PRIMA=%%b
)
if "%RIM%"=="0" (
  echo.
  echo Limite di oggi raggiunto oppure piano completato.
  goto fine
)
set /a BLOCCO+=1
echo.
echo === Blocco %BLOCCO% - ricerche rimaste oggi: %RIM% - %TIME% ===
call claude -p "/raccogli-italia 30" --allowedTools "mcp__google-maps" "Bash(python scripts/links.py:*)" "Bash(python scripts\links.py:*)"
if errorlevel 1 (
  echo Claude Code ha restituito un errore: mi fermo.
  goto fine
)
for /f "tokens=1,2" %%a in ('python scripts\links.py left') do set DOPO=%%b
if "%DOPO%"=="%PRIMA%" (
  echo Nessuna nuova ricerca registrata in questo blocco: mi fermo per sicurezza.
  goto fine
)
goto loop

:fine
echo.
python scripts\links.py status
echo.
pause
