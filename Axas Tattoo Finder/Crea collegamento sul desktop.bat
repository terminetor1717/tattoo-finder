@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Axas Tattoo Finder.lnk')); $s.TargetPath=(Join-Path (Get-Location) 'Avvia Tattoo Finder.bat'); $s.WorkingDirectory=(Get-Location).Path; $s.IconLocation='%SystemRoot%\System32\shell32.dll,22'; $s.Save(); Write-Host 'Collegamento creato sul desktop.'"
pause
