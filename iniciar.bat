@echo off
rem Antara - arranca el servidor y el tunel gratuito de Cloudflare en Windows.
rem Doble clic para jugar. Para apagar todo, cierra esta ventana y la de "Antara servidor".
chcp 65001 >nul
cd /d "%~dp0"
if "%PORT%"=="" set PORT=3000
title Antara - Sistema del Nexo

where node >nul 2>nul || (echo Falta Node.js. Instalalo con:  winget install OpenJS.NodeJS.LTS & pause & exit /b 1)
if not exist node_modules\ws call npm install

rem El servidor corre en una ventana aparte (minimizada) y se vuelve a levantar solo si se cae.
rem Su registro queda en servidor.log
start "Antara servidor" /min cmd /v:on /c "for /l %%i in (0,0,1) do (node server.js >> servidor.log 2>&1 & echo [!date! !time!] El servidor se detuvo; se reinicia en 3 segundos. >> servidor.log & timeout /t 3 /nobreak >nul)"

rem Mantiene la computadora despierta mientras el juego este abierto (no cambia tu configuracion de energia).
start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0despierto.ps1"
timeout /t 2 /nobreak >nul

where cloudflared >nul 2>nul || (echo cloudflared no esta instalado: solo se juega en tu wifi, en http://localhost:%PORT% . Instalalo con:  winget install Cloudflare.cloudflared & pause & exit /b 0)

echo.
echo  Abriendo el tunel de Cloudflare...
echo  Comparte con tus jugadores el enlace https://....trycloudflare.com que aparece abajo.
echo  El enlace cambia cada vez que el tunel se abre. Deja esta ventana abierta mientras juegan.
echo.
:tunel
if exist tunel.log del tunel.log
cloudflared tunnel --url http://127.0.0.1:%PORT% --logfile tunel.log
rem Si Cloudflare responde "429" (demasiados intentos) o el tunel se corta, se vuelve a abrir solo.
echo.
echo  El tunel se cerro. Se vuelve a abrir en 30 segundos (con un enlace NUEVO). Cierra la ventana para salir.
timeout /t 30 /nobreak >nul
goto tunel
