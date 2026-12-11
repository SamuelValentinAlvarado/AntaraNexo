#!/usr/bin/env bash
# Arranca el servidor de Antara y, si está instalado, el túnel gratuito de Cloudflare.
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
[ -d node_modules/ws ] || npm install
PORT="$PORT" node server.js &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
if command -v cloudflared >/dev/null 2>&1; then
  echo "Abriendo el túnel de Cloudflare. Comparte con tus jugadores el enlace https://...trycloudflare.com que aparece abajo."
  cloudflared tunnel --url "http://localhost:$PORT"
else
  echo "cloudflared no está instalado: solo se puede jugar en tu red local. Mira el README para instalarlo."
  wait $SRV
fi
