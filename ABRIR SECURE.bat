@echo off
setlocal
cd /d "%~dp0"
title SECURE - Grupo 7
node -e "require('node:sqlite')" >nul 2>&1
if errorlevel 1 (
  echo Instale o Node.js 22.13 ou superior: https://nodejs.org/
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)
if not exist node_modules\express\package.json (
  call npm ci
  if errorlevel 1 (pause & exit /b 1)
)
set PORT=3000
set HOST=127.0.0.1
set NODE_ENV=production
set TEMPO_ESPERA_MS=10000
powershell -NoProfile -Command "try { $r=Invoke-RestMethod 'http://127.0.0.1:3000/api/status' -TimeoutSec 2; if($r.tecnologia -eq 'SQLite'){exit 0} } catch {}; exit 1"
if not errorlevel 1 (
  start "" "http://127.0.0.1:3000/"
  echo Um servidor SQLite ja esta ativo na porta 3000. Se for uma versao antiga, feche-o e tente novamente.
  pause
  exit /b 0
)
start "SECURE - Servidor (mantenha aberto)" node server.js
powershell -NoProfile -Command "for($i=0;$i -lt 20;$i++){try{$r=Invoke-RestMethod 'http://127.0.0.1:3000/api/status' -TimeoutSec 2;if($r.tecnologia -eq 'SQLite'){Start-Process 'http://127.0.0.1:3000/';exit 0}}catch{};Start-Sleep -Seconds 1};Write-Host 'Servidor nao respondeu. Verifique a janela SECURE - Servidor.';exit 1"
if errorlevel 1 pause
