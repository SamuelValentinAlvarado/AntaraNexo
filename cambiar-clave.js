// Antara - cambiar la contraseña de una cuenta (por ejemplo, si el DM la olvidó).
// Uso, en la carpeta de la app:   node cambiar-clave.js NombreDeUsuario
// Pide la contraseña nueva sin mostrarla. Si el servidor está corriendo, lo reinicia para que la lea.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ARCH = path.join(__dirname, 'database', 'cuentas.json');
const usuario = (process.argv[2] || '').trim();
if (!usuario) { console.log('Uso: node cambiar-clave.js NombreDeUsuario'); process.exit(1); }
const cuentas = JSON.parse(fs.readFileSync(ARCH, 'utf8'));
const c = cuentas.find(x => x.usuario.toLowerCase() === usuario.toLowerCase());
if (!c) { console.log('No existe esa cuenta. Cuentas: ' + cuentas.map(x => x.usuario + ' (' + x.rol + ')').join(', ')); process.exit(1); }

function pedir(texto) {
  return new Promise(res => {
    process.stdout.write(texto);
    const entrada = process.stdin; let s = '';
    entrada.setRawMode && entrada.setRawMode(true); entrada.resume(); entrada.setEncoding('utf8');
    const al = ch => {
      for (const k of ch) {
        if (k === '\r' || k === '\n') { entrada.removeListener('data', al); entrada.setRawMode && entrada.setRawMode(false); entrada.pause(); process.stdout.write('\n'); return res(s); }
        if (k === '\u0003') process.exit(1);
        if (k === '\b' || k === '\u007f') { if (s) { s = s.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        s += k; process.stdout.write('*');
      }
    };
    entrada.on('data', al);
  });
}

(async () => {
  console.log('Cuenta: ' + c.usuario + ' (' + c.rol + ')');
  const a = await pedir('Contraseña nueva: ');
  if (a.length < 4) { console.log('Debe tener al menos 4 caracteres.'); process.exit(1); }
  const b = await pedir('Repítela: ');
  if (a !== b) { console.log('No coinciden. No se cambió nada.'); process.exit(1); }

  // si el servidor está corriendo, se detiene primero para que no sobrescriba el archivo (iniciar.bat lo vuelve a levantar solo)
  if (!process.env.SIN_REINICIAR) {
    const ps = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'server\\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }";
    try { execSync('powershell -NoProfile -EncodedCommand ' + Buffer.from(ps, 'utf16le').toString('base64'), { stdio: 'ignore' }); } catch (e) { }
  }
  c.sal = crypto.randomBytes(16).toString('hex');
  c.hash = crypto.scryptSync(a, c.sal, 32).toString('hex');
  const tmp = ARCH + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(cuentas, null, 1)); fs.renameSync(tmp, ARCH);
  console.log('Listo. La contraseña de ' + c.usuario + ' cambió. Si usas iniciar.bat, el servidor se reinicia solo en unos segundos; recarga la página y entra.');
  process.exit(0);
})();
