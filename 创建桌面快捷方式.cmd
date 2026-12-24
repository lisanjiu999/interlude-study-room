@echo off
chcp 65001 >nul
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $sc = $ws.CreateShortcut((Join-Path $desk '雨后书房.lnk')); $sc.TargetPath = 'wscript.exe'; $sc.Arguments = '\"' + $env:ROOT + '\雨后书房.vbs\"'; $sc.WorkingDirectory = $env:ROOT; $sc.Description = '间奏 · 雨后书房（桌面伴读）'; $sc.Save(); Write-Host '已在桌面创建快捷方式：雨后书房.lnk'"
pause
