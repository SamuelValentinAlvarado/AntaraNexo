// Antara · Sistema del Nexo — servidor de la partida
// Uso: npm install && npm start  →  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { WebSocketServer } = require('ws');

const R = require('./Nexo/reglas');
const D = require('./Nexo/dados');
const OBJ = require('./Nexo/objetos');
const crearMotor = require('./Nexo/partida');

const PORT = +process.env.PORT || 3000;
const RAIZ = __dirname;
const DB = path.join(RAIZ, 'database');
const DIR_PJ = path.join(DB, 'personajes');
fs.mkdirSync(DIR_PJ, { recursive: true });

// ---------- base de datos en archivos JSON ----------
function leer(archivo, porDefecto) {
  try { return JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { return porDefecto; }
}
function escribir(archivo, datos) {
  const tmp = archivo + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(datos, null, 1));
  fs.renameSync(tmp, archivo);
}
const cuentas = leer(path.join(DB, 'cuentas.json'), []);
const sesiones = leer(path.join(DB, 'sesiones.json'), {});
const estado = leer(path.join(DB, 'partida.json'), {});
const epopeyas = leer(path.join(DB, 'epopeyas.json'), []);
const meta = leer(path.join(DB, 'mapas/livan/mapa.json'), null);
const entornos = leer(path.join(DB, 'mapas/livan/entornos.json'), {});
if (!meta) { console.error('Falta database/mapas/livan/mapa.json'); process.exit(1); }
const pjs = new Map();
for (const f of fs.readdirSync(DIR_PJ)) if (f.endsWith('.json')) { const p = leer(path.join(DIR_PJ, f), null); if (p && p.id) pjs.set(p.id, p); }

const motor = crearMotor({ estado, pjs, epopeyas, meta, entornos, OBJ, R, D });

let guardarTimer = null;
const borrados = new Set();
function guardar() {
  clearTimeout(guardarTimer);
  guardarTimer = setTimeout(() => {
    try {
      escribir(path.join(DB, 'cuentas.json'), cuentas);
      escribir(path.join(DB, 'sesiones.json'), sesiones);
      escribir(path.join(DB, 'partida.json'), estado);
      for (const p of pjs.values()) escribir(path.join(DIR_PJ, p.id + '.json'), p);
      for (const idb of borrados) { try { fs.unlinkSync(path.join(DIR_PJ, idb + '.json')); } catch (e) { } }
      borrados.clear();
    } catch (e) { console.error('No se pudo guardar:', e.message); }
  }, 250);
}

// ---------- cuentas ----------
const hash = (clave, sal) => crypto.scryptSync(String(clave), sal, 32).toString('hex');
const USUARIO_OK = /^[\p{L}\p{N}_.-]{3,24}$/u;
function registrar(usuario, clave) {
  usuario = String(usuario || '').trim();
  if (!USUARIO_OK.test(usuario)) return { error: 'El usuario debe tener de 3 a 24 letras o números (sin espacios).' };
  if (String(clave || '').length < 4) return { error: 'La contraseña debe tener al menos 4 caracteres.' };
  if (cuentas.some(c => c.usuario.toLowerCase() === usuario.toLowerCase())) return { error: 'Ese usuario ya existe.' };
  const sal = crypto.randomBytes(16).toString('hex');
  const c = { id: 'cu_' + crypto.randomBytes(6).toString('hex'), usuario, sal, hash: hash(clave, sal), rol: cuentas.length === 0 ? 'dm' : 'jugador', creado: Date.now() };
  cuentas.push(c); guardar();
  return { cuenta: c };
}
function entrar(usuario, clave) {
  const c = cuentas.find(c => c.usuario.toLowerCase() === String(usuario || '').trim().toLowerCase());
  if (!c) return { error: 'Usuario o contraseña incorrectos.' };
  const h = hash(clave, c.sal);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(c.hash, 'hex'))) return { error: 'Usuario o contraseña incorrectos.' };
  return { cuenta: c };
}
function nuevaSesion(c) { const t = crypto.randomBytes(24).toString('hex'); sesiones[t] = c.id; guardar(); return t; }

// ---------- archivos estáticos ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const RUTAS = [['/Nexo/', path.join(RAIZ, 'Nexo')], ['/mapas/', path.join(DB, 'mapas')], ['/', path.join(RAIZ, 'public')]];
function servir(req, res) {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/') url = '/index.html';
  for (const [pref, dir] of RUTAS) {
    if (!url.startsWith(pref)) continue;
    const archivo = path.normalize(path.join(dir, url.slice(pref.length)));
    if (!archivo.startsWith(dir)) break;
    fs.stat(archivo, (e, st) => {
      if (e || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); return; }
      const ext = path.extname(archivo).toLowerCase();
      res.writeHead(200, { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Cache-Control': pref === '/mapas/' ? 'public, max-age=3600' : 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(archivo).pipe(res);
    });
    return;
  }
  res.writeHead(404); res.end();
}
const server = http.createServer(servir);

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });
const clientes = new Map();          // ws -> { cuenta }
const online = () => new Set([...clientes.values()].filter(c => c.cuenta).map(c => c.cuenta.id));

function enviar(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function difundir() {
  const on = online();
  for (const [ws, c] of clientes) {
    if (!c.cuenta) continue;
    try {
      const v = motor.vista(c.cuenta, on);
      if (c.cuenta.rol === 'dm') v.cuentas = cuentas.map(x => ({ id: x.id, usuario: x.usuario, rol: x.rol, online: on.has(x.id) }));
      enviar(ws, { t: 'estado', v });
    } catch (e) { console.error('No se pudo enviar el estado a ' + c.cuenta.usuario + ':', e); }
  }
}
const pjDe = cuenta => [...pjs.values()].find(p => p.cuenta === cuenta.id);

function manejar(ws, c, m) {
  const t = m.t;
  // --- sin sesión ---
  if (t === 'registro' || t === 'entrar' || t === 'reanudar') {
    let r;
    if (t === 'reanudar') { const idc = sesiones[m.token]; const cu = idc && cuentas.find(x => x.id === idc); r = cu ? { cuenta: cu, token: m.token } : { error: 'La sesión expiró. Vuelve a entrar.' }; }
    else r = t === 'registro' ? registrar(m.usuario, m.clave) : entrar(m.usuario, m.clave);
    if (r.error) return { ok: false, error: r.error };
    c.cuenta = r.cuenta;
    const token = r.token || nuevaSesion(r.cuenta);
    return { ok: true, token, cuenta: { id: r.cuenta.id, usuario: r.cuenta.usuario, rol: r.cuenta.rol } };
  }
  if (!c.cuenta) return { ok: false, error: 'Primero entra a tu cuenta.' };
  const cu = c.cuenta, dm = cu.rol === 'dm', pj = dm ? null : pjDe(cu);
  if (t === 'salir') { for (const [k, v] of Object.entries(sesiones)) if (v === cu.id && k === m.token) delete sesiones[k]; c.cuenta = null; guardar(); return { ok: true }; }
  if (t === 'chat') return motor.chat(dm ? 'DM' : (pj ? pj.nombre : cu.usuario), m.txt || '');

  // --- solo el DM ---
  const soloDM = { resolver: 1, decidir: 1, objeto: 1, moverPJ: 1, ajustarPJ: 1, pedirPrueba: 1, narrar: 1, rol: 1, borrarPJ: 1 };
  if (soloDM[t] && !dm) return { ok: false, error: 'Solo el DM puede hacer eso.' };
  switch (t) {
    case 'resolver': return motor.resolver();
    case 'decidir': return motor.decidir(m.sol, !!m.si, m.nota);
    case 'objeto': return motor.objetoDM(m.datos || {});
    case 'moverPJ': return motor.moverPJ(m.pj, m.pos);
    case 'ajustarPJ': return motor.ajustarPJ(m.pj, m.datos || {});
    case 'pedirPrueba': return motor.pedirPrueba(m.pj, m.atr, m.dif, m.motivo);
    case 'narrar': return motor.narrar(m.txt || '');
    case 'rol': { const x = cuentas.find(q => q.id === m.cuenta); if (!x || x.id === cu.id) return { ok: false, error: 'No puedes cambiar tu propio rol.' }; x.rol = m.rol === 'dm' ? 'dm' : 'jugador'; for (const cl of clientes.values()) if (cl.cuenta && cl.cuenta.id === x.id) cl.cuenta = x; return { ok: true }; }
    case 'borrarPJ': { if (!pjs.has(m.pj)) return { ok: false, error: 'No existe.' }; pjs.delete(m.pj); borrados.add(m.pj); return { ok: true }; }
  }
  // --- combate (jugador con su personaje o DM con los enemigos) ---
  if (t === 'combate') {
    if (m.op === 'iniciar') return dm ? motor.iniciarCombate(m) : { ok: false, error: 'Solo el DM inicia combates.' };
    if (m.op === 'terminar') return dm ? motor.terminarCombate() : { ok: false, error: 'Solo el DM termina el combate.' };
    const actor = dm ? m.actor : (pj && pj.id);
    if (!actor) return { ok: false, error: 'No tienes personaje.' };
    if (!dm && m.actor && m.actor !== pj.id) return { ok: false, error: 'Solo controlas a tu personaje.' };
    switch (m.op) {
      case 'mover': return motor.moverEnCombate(actor, m.x, m.y, m.costo);
      case 'correr': return motor.correr(actor);
      case 'atacar': return motor.atacar(actor, m.objetivo, m.poder);
      case 'escena': return motor.poderEscena(actor, m.poder);
      case 'menor': return motor.accionMenor(actor, m.uid);
      case 'fin': return motor.terminarTurno(actor, dm);
    }
    return { ok: false, error: 'Acción de combate desconocida.' };
  }
  if (t === 'epopeya') {
    if (m.op === 'abrir') return dm ? motor.abrirEpopeya(m.sol, m.modo, m.jugadores) : { ok: false, error: 'Solo el DM abre portales.' };
    if (m.op === 'cerrar') return dm ? motor.cerrarEpopeya(m.datos || {}) : { ok: false, error: 'Solo el DM cierra el portal.' };
    if (m.op === 'tablero') return motor.tablero(m.datos || {}, dm, pj && pj.id);
    if (!pj) return { ok: false, error: 'No tienes personaje.' };
    if (m.op === 'pedir') return motor.pedirEpopeya(pj.id, m.epId, m.desde);
    if (m.op === 'avatar') return motor.crearAvatar(pj.id, m.datos || {});
    return { ok: false, error: 'Acción desconocida.' };
  }
  if (t === 'contrato') {
    if (m.op === 'aceptar') return pj ? motor.aceptarContrato(pj.id, m.id) : { ok: false, error: 'Solo los jugadores.' };
    return dm ? motor.contrato(m) : { ok: false, error: 'Solo el DM.' };
  }
  if (t === 'tirada' && dm) { const r = D.tirar(m.expr || 'd20'); motor.log('DM tira ' + (m.expr || 'd20') + (m.motivo ? ' (' + String(m.motivo).slice(0, 60) + ')' : '') + ': ' + r.detalle + ' = ' + r.total, 'tirada', m.secreta ? 'dm' : null); return { ok: true }; }

  if (t === 'tienda') {
    const l = dm ? meta.lugares.find(q => q.nombre === m.lugar) : (pj && pj.pos.nivel === 'local' ? meta.lugares.find(q => q.x === pj.pos.cx && q.y === pj.pos.cy) : null);
    if (!l || !m.edificio) return { ok: false, error: 'Entra al pueblo para ver sus tiendas.' };
    return { ok: true, silencio: true, tienda: OBJ.tienda({ tipo: String(m.edificio.tipo), nombre: String(m.edificio.nombre || '') }, l, entornos, meta.lugares) };
  }
  // --- jugador ---
  if (t === 'crearPersonaje') { if (dm) return { ok: false, error: 'El DM no tiene personaje.' }; if (pj) return { ok: false, error: 'Ya tienes un viajero.' }; return motor.crearPersonaje(cu.id, m.datos || {}); }
  if (!pj) return { ok: false, error: dm ? 'Eso es para los jugadores.' : 'Primero crea tu viajero.' };
  switch (t) {
    case 'accion': return motor.ponerAccion(pj.id, m.accion || {}, online());
    case 'cancelarAccion': return motor.cancelarAccion(pj.id);
    case 'grupo': return motor.grupo(pj.id, m.op);
    case 'equipar': return motor.equipar(pj.id, m.uid);
    case 'usar': return motor.usar(pj.id, m.uid);
    case 'soltar': return motor.soltar(pj.id, m.uid);
    case 'engarzar': return motor.engarzar(pj.id, m.runa, m.destino);
    case 'recoger': return motor.recoger(pj.id, m.obj);
    case 'comprar': return motor.comprar(pj.id, m.edificio, m.idx, m.cant);
    case 'vender': return motor.vender(pj.id, m.edificio, m.uid);
    case 'servicio': return motor.servicio(pj.id, m.edificio, m.idx);
    case 'mejorar': return motor.mejorar(pj.id, m);
    case 'tirada': return motor.tirada(pj.id, m);
    case 'sepuede': return motor.sePuede(pj.id, m.texto);
  }
  return { ok: false, error: 'Mensaje desconocido: ' + t };
}

wss.on('connection', (ws) => {
  const c = { cuenta: null, n: 0, t0: Date.now() };
  clientes.set(ws, c);
  ws.on('message', (raw) => {
    const ahora = Date.now();
    if (ahora - c.t0 > 1000) { c.t0 = ahora; c.n = 0; }
    if (++c.n > 40) return;                                // demasiados mensajes por segundo
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    let r;
    try { r = manejar(ws, c, m) || { ok: true }; } catch (e) { console.error(e); r = { ok: false, error: 'Error del servidor: ' + e.message }; }
    if (m.rid) enviar(ws, Object.assign({ t: 'res', rid: m.rid }, r, { pj: undefined, objeto: undefined }));
    if (r.ok && !r.silencio) { guardar(); difundir(); }
  });
  ws.on('close', () => {
    clientes.delete(ws);
    // si el que faltaba se fue, se resuelve el turno con los que quedan
    const on = online(), act = motor.activos(on);
    if (act.length && act.every(p => estado.acciones[p.id])) { motor.resolver(); guardar(); }
    difundir();
  });
});

// un error inesperado se anota en el registro, se guarda la partida y el servidor sigue en pie
process.on('uncaughtException', (e) => { console.error(new Date().toISOString() + ' Error inesperado:', e); try { guardar(); } catch (x) { } });
process.on('unhandledRejection', (e) => { console.error(new Date().toISOString() + ' Promesa rechazada:', e); });

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  Antara · Sistema del Nexo');
  console.log('  En esta computadora:  http://localhost:' + PORT);
  ips.forEach(ip => console.log('  En tu red (wifi):     http://' + ip + ':' + PORT));
  console.log('  Para jugar por internet: cloudflared tunnel --url http://localhost:' + PORT);
  console.log(cuentas.length ? '  Cuentas: ' + cuentas.length + ' · Viajeros: ' + pjs.size : '  Aún no hay cuentas: la primera que se cree será la del DM.');
  console.log('');
});
process.on('SIGINT', () => { clearTimeout(guardarTimer); try { escribir(path.join(DB, 'partida.json'), estado); for (const p of pjs.values()) escribir(path.join(DIR_PJ, p.id + '.json'), p); escribir(path.join(DB, 'cuentas.json'), cuentas); escribir(path.join(DB, 'sesiones.json'), sesiones); } catch (e) { } process.exit(0); });
