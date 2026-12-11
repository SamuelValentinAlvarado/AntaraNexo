// Antara · Sistema del Nexo — cliente (celular y computadora)
(() => {
  const M = NexoMundo, Rn = NexoRender, R = NexoReglas, OBJ = NexoObjetos;
  const BASE = 'mapas/livan/';
  const $ = id => document.getElementById(id);
  const S = { ws: null, token: localStorage.getItem('antara_token'), V: null, rid: 0, pend: new Map(), cuenta: null, juegoListo: false, panel: null };
  let meta, region, valdren, regionImg;
  let vista = null, modo = 'zona', zona = { zx: 10, zy: 8 }, loc = { cx: 1098, cy: 878, sx: 1, sy: 1 }, mapaAct = null, viewKey = '', sel = null;
  let alc = null, modoViaje = 'hora', dmModo = null, rutaObs = null, ultimoLog = 0;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const TIPO = { castle: 'Capital', town: 'Pueblo', port: 'Puerto', village: 'Aldea', fort: 'Fuerte', ruin: 'Ruina', mine: 'Mina', cave: 'Cueva', portal: 'Portal', stones: 'Círculo de piedras', temple: 'Templo', tower: 'Atalaya', light: 'Faro', grieta: 'Entrada de epopeya' };
  const TIPO_EDIF = { castillo: 'Castillo', capilla: 'Capilla', cuartel: 'Cuartel', posada: 'Posada', taberna: 'Taberna', gremio: 'Gremio de aventureros', cambio: 'Casa de cambio', cartografo: 'Cartógrafo', alquimista: 'Alquimista', sastre: 'Sastrería', herreria: 'Herrería', armeria: 'Armería', templo: 'Templo', biblioteca: 'Biblioteca', observatorio: 'Observatorio de portales', establo: 'Establos', capitania: 'Capitanía del puerto', mercado: 'Mercado', puesto: 'Puesto del mercado', almacen: 'Almacén', casa: 'Casa', granja: 'Granja', molino: 'Molino', torre: 'Torre', astillero: 'Astillero' };
  const SIN_TIENDA = ['casa', 'granja', 'molino', 'torre'];
  const OBJ_COL = { enemigo: '#9A2A1A', cofre: '#8A5A2E', pnj: '#4E7A4A', trampa: '#5A4A40', nota: '#5B3A86', objeto: '#8A7458' };
  const OBJ_LETRA = { enemigo: '!', cofre: '▣', pnj: '☺', trampa: '✕', nota: '✎', objeto: '•' };

  // ---------- utilidades ----------
  function h(tag, props, ...kids) {
    const [t, ...cls] = tag.split('.');
    const e = document.createElement(t || 'div');
    if (cls.length) e.className = cls.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
    return e;
  }
  const btn = (txt, fn, cls, extra) => h('button.btn' + (cls ? '.' + cls : ''), Object.assign({ type: 'button', onclick: fn }, extra || {}), txt);
  let toastT = null;
  function toast(txt, mal) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const t = h('div.toast' + (mal ? '.mal' : ''), { role: 'status' }, txt); document.body.append(t);
    clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3500);
  }
  const hora = (d, hh) => 'Día ' + d + ' · ' + String(hh).padStart(2, '0') + ':00';
  const esDM = () => S.cuenta && S.cuenta.rol === 'dm';
  const yo = () => S.V && S.V.pj;
  const nomZona = (zx, zy) => String.fromCharCode(65 + zx) + (zy + 1);
  const tiene = id => !!(yo() && yo().inventario.some(i => i.id === id));
  const enCombateYo = () => !!(S.V && S.V.combate && yo() && S.V.combate.orden.some(o => o.id === yo().id));
  const miTurno = () => enCombateYo() && S.V.combate.actual === yo().id;
  const enEpopeyaYo = () => !!(S.V && S.V.epopeya && yo() && S.V.epopeya.jugadores.includes(yo().id));

  // ---------- conexión ----------
  function conectar() {
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    S.ws = ws;
    ws.onopen = async () => {
      if (S.token) {
        const r = await send('reanudar', { token: S.token });
        if (r.ok) return entrado(r);
        localStorage.removeItem('antara_token'); S.token = null;
      }
      mostrar('login');
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'res') { const f = S.pend.get(m.rid); if (f) { S.pend.delete(m.rid); f(m); } }
      else if (m.t === 'estado') { S.V = m.v; alEstado(); }
    };
    ws.onclose = () => { if (S.cuenta) toast('Se perdió la conexión. Reconectando…', true); setTimeout(conectar, 2000); };
  }
  function send(t, d) {
    return new Promise(res => {
      if (!S.ws || S.ws.readyState !== 1) return res({ ok: false, error: 'Sin conexión con el servidor.' });
      const rid = ++S.rid; S.pend.set(rid, res);
      S.ws.send(JSON.stringify(Object.assign({ t, rid }, d || {})));
      setTimeout(() => { if (S.pend.has(rid)) { S.pend.delete(rid); res({ ok: false, error: 'El servidor no respondió.' }); } }, 10000);
    });
  }
  async function act(t, d, okTxt) {
    const r = await send(t, d);
    if (!r.ok) toast(r.error || 'No se pudo.', true);
    else if (r.aviso) toast(r.aviso); else if (okTxt) toast(okTxt);
    return r;
  }

  // ---------- pantallas ----------
  function mostrar(p) {
    $('carga').hidden = true;
    $('pLogin').hidden = p !== 'login'; $('pCrear').hidden = p !== 'crear'; $('pJuego').hidden = p !== 'juego';
    if (p !== 'juego') cerrarHoja();
  }
  function entrado(r) {
    S.token = r.token; localStorage.setItem('antara_token', r.token); S.cuenta = r.cuenta;
  }
  let registro = false;
  $('tEntrar').onclick = () => { registro = false; $('tEntrar').setAttribute('aria-pressed', 'true'); $('tCrear').setAttribute('aria-pressed', 'false'); $('lBoton').textContent = 'Entrar'; $('lClave').autocomplete = 'current-password'; };
  $('tCrear').onclick = () => { registro = true; $('tCrear').setAttribute('aria-pressed', 'true'); $('tEntrar').setAttribute('aria-pressed', 'false'); $('lBoton').textContent = 'Crear cuenta'; $('lClave').autocomplete = 'new-password'; };
  $('fLogin').onsubmit = async e => {
    e.preventDefault(); $('lError').textContent = '';
    const r = await send(registro ? 'registro' : 'entrar', { usuario: $('lUsuario').value, clave: $('lClave').value });
    if (!r.ok) { $('lError').textContent = r.error; return; }
    entrado(r);
    if (registro) toast(r.cuenta.rol === 'dm' ? 'Cuenta creada. Eres el DM de este servidor.' : 'Cuenta creada. ¡Bienvenido a Antara!');
  };
  async function salirCuenta() { await send('salir', { token: S.token }); localStorage.removeItem('antara_token'); S.token = null; S.cuenta = null; S.V = null; location.reload(); }
  $('cSalir').onclick = salirCuenta;

  // ---------- crear viajero ----------
  const crear = { atr: { fuerza: 3, agilidad: 2, mente: 1, espiritu: 0 }, tal: {} };
  function pintarCrear() {
    const ca = $('cAtrs'); ca.innerHTML = '';
    R.ATRIBUTOS.forEach(a => {
      const s = h('select', { 'aria-label': R.NOMBRE_ATR[a], onchange: e => { crear.atr[a] = +e.target.value; } }, R.REPARTO.map(v => h('option', { value: v, selected: crear.atr[a] === v }, (v ? '+' : '') + v)));
      ca.append(h('div.atr', {}, h('b', {}, R.NOMBRE_ATR[a]), h('small', {}, R.USO_ATR[a]), s));
    });
    const ct = $('cTals'); ct.innerHTML = '';
    const usados = Object.values(crear.tal).reduce((a, b) => a + b, 0);
    $('cPuntos').textContent = 'Te quedan ' + (3 - usados) + ' de 3 puntos.';
    R.TALENTOS.forEach(t => {
      const r = crear.tal[t.id] || 0;
      const fila = h('div.r', {}, [0, 1, 2].map(n => h('button', { type: 'button', 'aria-pressed': String(r === n), onclick: () => { const otros = usados - r; if (otros + n > 3) { toast('Solo tienes 3 puntos.', true); return; } if (n) crear.tal[t.id] = n; else delete crear.tal[t.id]; pintarCrear(); } }, n ? 'Rango ' + R.ROMANO(n) : 'No')));
      ct.append(h('div.tal', {}, h('b', {}, t.nombre), h('div.f', {}, t.fuente + ' · ' + t.tipo), h('div', {}, 'I: ' + t.r[0]), r >= 1 ? h('div.f', {}, 'II: ' + t.r[1]) : null, fila));
    });
    const so = $('cTalOrigen');
    if (!so.options.length) R.TALENTOS.forEach(t => so.append(h('option', { value: t.id }, t.nombre)));
  }
  $('fCrear').onsubmit = async e => {
    e.preventDefault(); $('cError').textContent = '';
    const r = await send('crearPersonaje', { datos: { nombre: $('cNombre').value, oficio: $('cOficio').value, origen: $('cOrigen').value, talentoOrigen: $('cTalOrigen').value, atributos: crear.atr, talentos: crear.tal } });
    if (!r.ok) $('cError').textContent = r.error; else toast('¡Tu viajero llega a Valdren!');
  };

  // ---------- carga de mapas ----------
  async function img(url) { const b = await (await fetch(url)).blob(); return createImageBitmap(b); }
  async function cargarMapas() {
    meta = await (await fetch(BASE + 'mapa.json')).json();
    const bmp = await img(BASE + meta.mundo);
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    region = new M.Region(meta, g.getImageData(0, 0, bmp.width, bmp.height).data);
    valdren = await (await fetch(BASE + 'valdren.json')).json();
    const vb = await img(BASE + valdren.codigos);
    const c2 = document.createElement('canvas'); c2.width = vb.width; c2.height = vb.height;
    const g2 = c2.getContext('2d', { willReadFrequently: true }); g2.drawImage(vb, 0, 0);
    const d2 = g2.getImageData(0, 0, vb.width, vb.height).data;
    valdren.codigos = new Uint8Array(vb.width * vb.height);
    for (let i = 0; i < valdren.codigos.length; i++) valdren.codigos[i] = d2[i * 4];
    valdren.cx = 1098; valdren.cy = 878; valdren.ox = 1098 * 300; valdren.oy = 878 * 300;
    regionImg = await img(BASE + meta.imagen);
  }
  function mapaLocal(cx, cy, sx, sy) {
    const l = region.lugar(cx, cy);
    if (l && l.nombre === 'Valdren') return M.recortar(valdren, sx, sy);
    return M.generarLocal(region, cx, cy, sx, sy);
  }

  // ---------- estado recibido ----------
  function alEstado() {
    if (!S.cuenta || !S.V) return;
    if (!esDM() && !S.V.pj) { mostrar('crear'); pintarCrear(); return; }
    mostrar('juego');
    if (!S.juegoListo) iniciarJuego();
    $('reloj').textContent = hora(S.V.dia, S.V.hora) + (esDM() ? ' · DM' : ' · ' + yo().nombre);
    if (!esDM()) seguirPJ(false); else if (vista) vista.pedir();
    calcularAlcance();
    pintarEstado(); pintarBarra(); pintarDock();
    if (vista) vista.pedir();
    const n = S.V.log.length ? S.V.log[S.V.log.length - 1].ts : 0;
    if (n > ultimoLog && ultimoLog) { const l = S.V.log[S.V.log.length - 1]; if (l.tipo === 'dm' || l.tipo === 'combate' || l.txt.startsWith('Turno resuelto')) toast(l.txt.slice(0, 140)); }
    ultimoLog = n;
    if (enEpopeyaYo() && S.epVista !== S.V.epopeya.inicio) { S.epVista = S.V.epopeya.inicio; abrirEpopeya(); }
    if (S.panel && S.panel.vivo && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) S.panel.refrescar();
  }
  function iniciarJuego() {
    S.juegoListo = true;
    document.body.classList.toggle('con-dock', true);
    $('tabs').hidden = !esDM();
    document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { if (b.dataset.v === 'region') irRegion(); else if (b.dataset.v === 'zona') irZona(loc.cx, loc.cy); else irLocal(); });
    $('zin').onclick = () => vista && vista.zoom(1.3, vista.W / 2, vista.H / 2);
    $('zout').onclick = () => vista && vista.zoom(1 / 1.3, vista.W / 2, vista.H / 2);
    $('zyo').onclick = () => { if (esDM() || !vista) return; const p = yo().pos; if (p.nivel === 'zona') vista.centrar(p.cx - zona.zx * 100 + .5, p.cy - zona.zy * 100 + .5); else vista.centrar(p.x + .5, p.y + .5); };
    $('cardx').onclick = ocultarCard;
    $('bMenu').onclick = abrirMenu;
    if (esDM()) { irZona(1098, 878); } else seguirPJ(true);
  }
  function seguirPJ(forzar) {
    const p = yo().pos;
    const key = p.nivel === 'zona' ? 'z' + Math.floor(p.cx / 100) + ',' + Math.floor(p.cy / 100) : 'l' + [p.cx, p.cy, p.sx, p.sy].join(',');
    if (key !== viewKey || forzar) {
      if (p.nivel === 'zona') irZona(p.cx, p.cy, true); else irLocal(p.cx, p.cy, p.sx, p.sy, true);
    }
  }

  // ---------- caminos (Dijkstra con montículo) ----------
  function dijkstra(w, hh, costo, sx, sy) {
    const N = w * hh, dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [];
    const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const out = { dist, prev, w, h: hh };
    if (sx < 0 || sy < 0 || sx >= w || sy >= hh) return out;
    dist[sy * w + sx] = 0; push(0, sy * w + sx);
    while (heap.length) {
      const [d, i] = pop(); if (d > dist[i]) continue;
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= hh) continue;
        const c = costo(nx, ny); if (!(c < Infinity)) continue;
        const j = ny * w + nx, nd = d + c; if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
      }
    }
    return out;
  }
  function rutaA(a, x, y) { let i = y * a.w + x; if (!(a.dist[i] < Infinity)) return null; const out = []; while (i >= 0) { out.push([i % a.w, (i / a.w) | 0]); i = a.prev[i]; } return out.reverse(); }
  const factorMontura = () => tiene('caballo') ? 1.5 : tiene('poni') ? 1.25 : 1;
  function calcularAlcance() {
    alc = null;
    if (esDM() || !yo() || !vista) return;
    const p = yo().pos, dv = yo().derivados;
    if (enEpopeyaYo()) return;
    if (p.nivel === 'zona' && modo === 'zona') {
      if (enCombateYo()) return;
      const OX = zona.zx * 100, OY = zona.zy * 100, barca = tiene('barca');
      const pres = (modoViaje === 'dia' ? 80 : 10) * factorMontura() / (dv.sobrecarga ? 2 : 1);
      alc = dijkstra(100, 100, (x, y) => { const gx = OX + x, gy = OY + y, t = region.t(gx, gy); if (barca && M.Z_AGUA[t] && t !== M.Z.MAR_P) return 1; return region.costo(gx, gy); }, p.cx - OX, p.cy - OY);
      Object.assign(alc, { ox: OX, oy: OY, pres, nivel: 'zona' });
    } else if (p.nivel === 'local' && modo === 'local' && mapaAct) {
      let pres = 20 / (dv.sobrecarga ? 2 : 1);
      const ocup = new Set();
      if (enCombateYo()) {
        const u = S.V.combate.usados || {};
        pres = miTurno() ? (u.corre ? 12 : 6) / (dv.sobrecarga ? 2 : 1) - (u.mov || 0) : 0;
        (S.V.objetos || []).forEach(o => { if (o.tipo === 'enemigo' && o.enemigo && o.enemigo.vida > 0) ocup.add(o.x + ',' + o.y); });
      }
      (S.V.otros || []).forEach(o => { if (o.pos.nivel === 'local') ocup.add(o.pos.x + ',' + o.pos.y); });
      alc = dijkstra(100, 100, (x, y) => ocup.has(x + ',' + y) ? Infinity : M.L_COSTO[mapaAct.codigos[y * 100 + x]], p.x, p.y);
      Object.assign(alc, { ox: 0, oy: 0, pres, nivel: 'local' });
    }
  }
  // destino: si no alcanza, llega hasta donde le dé el movimiento
  function destino(x, y) {
    if (!alc) return null;
    const r = rutaA(alc, x, y); if (!r) return null;
    let k = r.length - 1;
    while (k > 0 && alc.dist[r[k][1] * alc.w + r[k][0]] > alc.pres + 1e-6) k--;
    if (k === 0) return null;
    return { x: r[k][0], y: r[k][1], costo: Math.round(alc.dist[r[k][1] * alc.w + r[k][0]] * 10) / 10, ruta: r.slice(0, k + 1), completo: k === r.length - 1 };
  }

  // ---------- vistas del mapa ----------
  function setTab(v) { document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v))); }
  function nuevaVista(opts) { const c = $('mapa'); const f = c.cloneNode(false); c.replaceWith(f); vista = new Rn.Vista(f, opts); return vista; }
  function flechas(defs) {
    ['N', 'S', 'O', 'E'].forEach(k => {
      const el = $('f' + k), d = defs && defs[k];
      el.hidden = !defs; if (!defs) return;
      el.disabled = !d; el.querySelector('span').textContent = d ? d.txt : ''; el.onclick = d ? d.fn : null;
    });
  }
  function ficha(ctx, x, y, s, col, letra, anillo) {
    const r = Math.max(9, s * .42);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, r, 0, 7); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = anillo || '#F3E9D2'; ctx.lineWidth = anillo ? 3.5 : 2.5; ctx.stroke();
    ctx.fillStyle = '#F3E9D2'; ctx.font = '700 ' + Math.round(r) + 'px Cinzel'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letra, x, y + 1);
  }
  function barraVida(ctx, x, y, s, v, max) {
    const w = Math.max(18, s * .9); ctx.fillStyle = '#1E1A16'; ctx.fillRect(x - w / 2, y, w, 4);
    ctx.fillStyle = v / max > .5 ? '#5FA05A' : v / max > .25 ? '#D9A23A' : '#C0503A'; ctx.fillRect(x - w / 2, y, w * Math.max(0, v / max), 4);
  }

  // región (solo el DM: los jugadores la ven con un mapa comprado)
  function irRegion() {
    modo = 'region'; setTab('region'); ocultarCard(); flechas(null); viewKey = 'region';
    const W = meta.w, H = meta.h;
    nuevaVista({
      w: W, h: H, chunk: 400, s: 0.5, minS: 0.2, maxS: 3, fondo: '#93B4BC', maxChunks: 30,
      drawCells: (g, x0, y0, x1, y1, s) => g.drawImage(regionImg, 0, 0, W * s, H * s),
      overlay: (ctx, v) => {
        const s = v.cam.s; ctx.strokeStyle = 'rgba(43,29,18,.5)'; ctx.lineWidth = 1;
        for (let k = 0; k <= 24; k++) { const x = (k * 100 - v.cam.x) * s; ctx.beginPath(); ctx.moveTo(x, -v.cam.y * s); ctx.lineTo(x, (H - v.cam.y) * s); ctx.stroke(); }
        for (let k = 0; k <= 16; k++) { const y = (k * 100 - v.cam.y) * s; ctx.beginPath(); ctx.moveTo(-v.cam.x * s, y); ctx.lineTo((W - v.cam.x) * s, y); ctx.stroke(); }
        (S.V.pjs || []).forEach(p => ficha(ctx, (p.pos.cx + .5 - v.cam.x) * s, (p.pos.cy + .5 - v.cam.y) * s, 14, p.online ? '#3E6A8A' : '#6B5640', p.nombre[0]));
      },
      onTap: (x, y) => { const zx = Math.floor(x / 100), zy = Math.floor(y / 100); if (zx >= 0 && zy >= 0 && zx < 24 && zy < 16) card('Zona ' + nomZona(zx, zy), '100 × 100 casillas · 10 × 10 leguas', '', [['Abrir zona', () => irZona(zx * 100 + 50, zy * 100 + 50)]]); }
    });
    const fit = Math.min(vista.W / W, (vista.H - 140) / H);
    vista.cam.s = fit; vista.cam.x = -(vista.W / fit - W) / 2; vista.cam.y = -(vista.H / fit - H) / 2;
    $('where').innerHTML = '<b>Reino de Livan</b>'; $('sub').textContent = 'Región mortal · 24 × 16 zonas';
    vista.pedir();
  }

  // zona: 100 x 100 casillas de 450 m
  function irZona(ax, ay, auto) {
    modo = 'zona'; setTab('zona'); if (!auto) ocultarCard();
    zona = { zx: Math.max(0, Math.min(23, Math.floor(ax / 100))), zy: Math.max(0, Math.min(15, Math.floor(ay / 100))) };
    viewKey = 'z' + zona.zx + ',' + zona.zy;
    const OX = zona.zx * 100, OY = zona.zy * 100;
    const extras = (g, x0, y0, x1, y1, s) => meta.lugares.forEach(l => { if (l.x >= x0 - 2 && l.x <= x1 + 2 && l.y >= y0 - 2 && l.y <= y1 + 2) Rn.iconoLugar(g, l.tipo, (l.x + .5) * s, (l.y + .6) * s, s * (l.tipo === 'castle' ? 1.7 : 1.25)); });
    nuevaVista({
      w: 100, h: 100, chunk: 25, s: 14, minS: 3, maxS: 48, fondo: '#2B2620', maxChunks: 20,
      drawCells: Rn.dibujarZona(region, extras, OX, OY, 100),
      overlay: (ctx, v) => overlayZona(ctx, v, OX, OY),
      onTap: (rx, ry) => { if (rx >= 0 && ry >= 0 && rx < 100 && ry < 100) tapZona(rx + OX, ry + OY); }
    });
    vista.cam.s = Math.min(vista.W - 24, vista.H - 200) / 100;
    if (!esDM() && yo().pos.nivel === 'zona') { vista.cam.s = Math.max(vista.cam.s, 18); vista.centrar(yo().pos.cx - OX + .5, yo().pos.cy - OY + .5); }
    else vista.centrar(50, 52);
    if (esDM()) {
      const ir = (dx, dy) => { const nx = zona.zx + dx, ny = zona.zy + dy; if (nx < 0 || ny < 0 || nx > 23 || ny > 15) return null; return { txt: nomZona(nx, ny), fn: () => irZona(nx * 100 + 50, ny * 100 + 50) }; };
      flechas({ N: ir(0, -1), S: ir(0, 1), O: ir(-1, 0), E: ir(1, 0) });
    } else flechas(null);
    $('where').innerHTML = '<b>Zona ' + nomZona(zona.zx, zona.zy) + '</b> · Reino de Livan';
    $('sub').textContent = '100 × 100 casillas de 450 m' + (esDM() ? '' : ' · ves 1 legua a tu alrededor');
    calcularAlcance();
  }
  let bitsCache = { src: null, b: null };
  function explorado() {
    const src = yo().explorado || '';
    if (bitsCache.src !== src) { bitsCache = { src, b: src ? Uint8Array.from(atob(src), c => c.charCodeAt(0)) : new Uint8Array(0) }; }
    return bitsCache.b;
  }
  function overlayZona(ctx, v, OX, OY) {
    const s = v.cam.s, X = x => (x - OX - v.cam.x) * s, Y = y => (y - OY - v.cam.y) * s;
    if (s >= 12) { ctx.strokeStyle = 'rgba(43,29,18,.12)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k <= 100; k++) { ctx.moveTo(X(OX + k), Y(OY)); ctx.lineTo(X(OX + k), Y(OY + 100)); ctx.moveTo(X(OX), Y(OY + k)); ctx.lineTo(X(OX + 100), Y(OY + k)); } ctx.stroke(); }
    ctx.strokeStyle = '#9A2A1A'; ctx.lineWidth = 2.5; ctx.strokeRect(X(OX), Y(OY), 100 * s, 100 * s);
    // alcance del jugador
    if (alc && alc.nivel === 'zona') {
      ctx.fillStyle = modoViaje === 'dia' ? 'rgba(242,193,78,.13)' : 'rgba(242,193,78,.22)';
      for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) { const d = alc.dist[y * 100 + x]; if (d > 0 && d <= alc.pres) ctx.fillRect(X(OX + x), Y(OY + y), s + .5, s + .5); }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    meta.lugares.forEach(l => {
      if (l.x < OX || l.x >= OX + 100 || l.y < OY || l.y >= OY + 100) return;
      ctx.font = '700 ' + (l.tipo === 'castle' ? 17 : 14) + 'px Cinzel'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(243,233,210,.9)';
      ctx.strokeText(l.nombre, X(l.x + .5), Y(l.y + 1.3)); ctx.fillStyle = '#2B1D12'; ctx.fillText(l.nombre, X(l.x + .5), Y(l.y + 1.3));
    });
    // niebla: lo no explorado se ve negro; lo explorado sin vista, en penumbra
    if (!esDM()) {
      const b = explorado(), p = yo().pos, BW = Math.ceil(meta.w / 5);
      for (let by = 0; by < 20; by++) for (let bx = 0; bx < 20; bx++) {
        const gx = OX + bx * 5, gy = OY + by * 5, k = Math.floor(gy / 5) * BW + Math.floor(gx / 5);
        const exp = b.length && (b[k >> 3] >> (k & 7)) & 1;
        const cerca = p.nivel === 'zona' || true;
        const dentro = cerca && gx + 5 > p.cx - 5 && gx <= p.cx + 5 && gy + 5 > p.cy - 5 && gy <= p.cy + 5;
        if (!exp) { ctx.fillStyle = 'rgba(16,13,10,.94)'; ctx.fillRect(X(gx), Y(gy), 5 * s + .5, 5 * s + .5); }
        else if (!dentro) { ctx.fillStyle = 'rgba(16,13,10,.42)'; ctx.fillRect(X(gx), Y(gy), 5 * s + .5, 5 * s + .5); }
      }
      ctx.strokeStyle = 'rgba(243,233,210,.7)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]); ctx.strokeRect(X(p.cx - 5), Y(p.cy - 5), 11 * s, 11 * s); ctx.setLineDash([]);
    }
    // ruta elegida
    const a = !esDM() && yo().accion;
    if (a && a.ruta && a.pos && a.pos.nivel === 'zona') dibujarRuta(ctx, a.ruta.map(([x, y]) => [X(x + .5), Y(y + .5)]), s);
    // objetos y fichas
    (S.V.objetos || []).forEach(o => { if (o.nivel !== 'zona' || o.cx < OX || o.cx >= OX + 100 || o.cy < OY || o.cy >= OY + 100) return; ficha(ctx, X(o.cx + .5), Y(o.cy + .5), s * .8, OBJ_COL[o.tipo] || '#555', OBJ_LETRA[o.tipo] || '?', o.oculto ? '#C9A24A' : null); });
    fichasPJ(ctx, s, p => p.pos.cx >= OX && p.pos.cx < OX + 100 && p.pos.cy >= OY && p.pos.cy < OY + 100, p => [X(p.pos.cx + .5), Y(p.pos.cy + .5)]);
    if (sel && !sel.local) { ctx.strokeStyle = '#F2C14E'; ctx.lineWidth = 2.5; ctx.strokeRect(X(sel.x), Y(sel.y), s, s); }
  }
  function dibujarRuta(ctx, pts, s) {
    if (pts.length < 2) return;
    ctx.strokeStyle = '#F2C14E'; ctx.lineWidth = Math.max(2, s * .18); ctx.setLineDash([s * .4, s * .3]); ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]);
    const [ex, ey] = pts[pts.length - 1]; ctx.strokeStyle = '#F2C14E'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ex, ey, Math.max(6, s * .35), 0, 7); ctx.stroke();
  }
  function fichasPJ(ctx, s, filtro, xy) {
    const lista = esDM() ? (S.V.pjs || []) : [yo()].concat(S.V.otros || []);
    lista.forEach(p => {
      if (!filtro(p)) return;
      const [x, y] = xy(p);
      const yoMismo = !esDM() && p.id === yo().id;
      const turno = S.V.combate && S.V.combate.actual === p.id;
      ficha(ctx, x, y, s, p.muerto ? '#555' : p.inconsciente ? '#7A6A5A' : yoMismo ? '#B8862E' : '#3E6A8A', p.nombre[0].toUpperCase(), turno ? '#F2C14E' : null);
      if (s >= 10) { ctx.font = '600 12px "EB Garamond"'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,20,10,.85)'; ctx.strokeText(p.nombre, x, y + Math.max(9, s * .42) + 3); ctx.fillStyle = '#F3E9D2'; ctx.fillText(p.nombre, x, y + Math.max(9, s * .42) + 3); }
      if (p.vidaMax) barraVida(ctx, x, y - Math.max(9, s * .42) - 7, s, p.vida, p.vidaMax);
    });
  }

  // local: 100 x 100 casillas de 1.5 m
  function irLocal(cx, cy, sx, sy, auto) {
    modo = 'local'; setTab('local'); if (!auto) ocultarCard();
    if (cx === undefined) ({ cx, cy, sx, sy } = loc);
    loc = { cx, cy, sx, sy }; viewKey = 'l' + [cx, cy, sx, sy].join(',');
    const mapa = mapaLocal(cx, cy, sx, sy); mapaAct = mapa;
    nuevaVista({ w: 100, h: 100, chunk: 25, s: 14, minS: 3, maxS: 48, fondo: '#2B2620', maxChunks: 20, drawCells: Rn.dibujarLocal(mapa), overlay: (ctx, v) => overlayLocal(ctx, v, mapa), onTap: (x, y) => tapLocal(x, y, mapa) });
    const fit = Math.min(vista.W - 24, vista.H - 200) / 100;
    vista.cam.s = Math.max(fit, Math.min(14, fit * 2));
    if (!esDM() && yo().pos.nivel === 'local') vista.centrar(yo().pos.x + .5, yo().pos.y + .5); else vista.centrar(50, 50);
    if (esDM()) {
      const paso = (dx, dy) => {
        let nsx = sx + dx, nsy = sy + dy, ncx = cx, ncy = cy;
        if (nsx < 0) { nsx = 2; ncx--; } if (nsx > 2) { nsx = 0; ncx++; } if (nsy < 0) { nsy = 2; ncy--; } if (nsy > 2) { nsy = 0; ncy++; }
        if (ncx < 0 || ncy < 0 || ncx >= region.w || ncy >= region.h) return null;
        return { txt: ncx === cx && ncy === cy ? 'Mapa ' + (nsy * 3 + nsx + 1) : 'Casilla ' + ncx + ',' + ncy, fn: () => irLocal(ncx, ncy, nsx, nsy) };
      };
      flechas({ N: paso(0, -1), S: paso(0, 1), O: paso(-1, 0), E: paso(1, 0) });
    } else flechas(null);
    let mini = '<span class="minimapa" aria-hidden="true">'; for (let k = 0; k < 9; k++) mini += '<i' + (k === sy * 3 + sx ? ' class="on"' : '') + '></i>';
    $('where').innerHTML = '<b>' + (mapa.nombre || M.Z_NOMBRE[region.t(cx, cy)]) + '</b> · mapa ' + (sy * 3 + sx + 1) + ' de 9' + mini + '</span>';
    $('sub').textContent = 'Casilla ' + cx + ', ' + cy + ' de ' + region.zonaDe(cx, cy) + ' · casillas de 1.5 m';
    calcularAlcance();
  }
  const enEsteLocal = p => p && p.nivel === 'local' && p.cx === loc.cx && p.cy === loc.cy && p.sx === loc.sx && p.sy === loc.sy;
  function overlayLocal(ctx, v, mapa) {
    const s = v.cam.s, X = x => (x - v.cam.x) * s, Y = y => (y - v.cam.y) * s;
    if (s >= 10) { ctx.strokeStyle = 'rgba(30,20,10,.13)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k <= 100; k++) { ctx.moveTo(X(k), Y(0)); ctx.lineTo(X(k), Y(100)); ctx.moveTo(X(0), Y(k)); ctx.lineTo(X(100), Y(k)); } ctx.stroke(); }
    ctx.strokeStyle = '#9A2A1A'; ctx.lineWidth = 2.5; ctx.strokeRect(X(0), Y(0), 100 * s, 100 * s);
    if (alc && alc.nivel === 'local' && alc.pres > 0) {
      ctx.fillStyle = enCombateYo() ? 'rgba(90,160,220,.25)' : 'rgba(242,193,78,.18)';
      for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) { const d = alc.dist[y * 100 + x]; if (d > 0 && d <= alc.pres) ctx.fillRect(X(x), Y(y), s + .5, s + .5); }
    }
    if (s >= 4) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      (mapa.edificios || []).forEach(b => {
        if (b.tipo === 'casa' || b.tipo === 'puesto') return;
        const cxb = b.x + b.w / 2; if (cxb < 0 || cxb > 100 || b.y + b.h / 2 < 0 || b.y + b.h / 2 > 100) return;
        ctx.font = '700 ' + Math.max(11, Math.min(16, s * 1.1)) + 'px Cinzel'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(243,233,210,.92)';
        ctx.strokeText(b.nombre, X(cxb), Y(b.y) - 10); ctx.fillStyle = '#2B1D12'; ctx.fillText(b.nombre, X(cxb), Y(b.y) - 10);
      });
    }
    const a = !esDM() && yo().accion;
    if (a && a.ruta && enEsteLocal(a.pos)) dibujarRuta(ctx, a.ruta.map(([x, y]) => [X(x + .5), Y(y + .5)]), s);
    (S.V.objetos || []).forEach(o => {
      if (!enEsteLocal(o)) return;
      const turno = S.V.combate && S.V.combate.actual === o.id;
      ficha(ctx, X(o.x + .5), Y(o.y + .5), s, OBJ_COL[o.tipo] || '#555', o.tipo === 'enemigo' ? o.nombre[0].toUpperCase() : (OBJ_LETRA[o.tipo] || '?'), turno ? '#F2C14E' : o.oculto ? '#C9A24A' : null);
      if (o.enemigo) barraVida(ctx, X(o.x + .5), Y(o.y + .5) - Math.max(9, s * .42) - 7, s, o.enemigo.vida, o.enemigo.vidaMax || (o.enemigo.calc && o.enemigo.calc.vidaMax) || 1);
      if (s >= 10 && o.tipo !== 'objeto') { ctx.font = '600 12px "EB Garamond"'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,20,10,.85)'; ctx.strokeText(o.nombre, X(o.x + .5), Y(o.y + .5) + s * .5 + 2); ctx.fillStyle = '#F3E9D2'; ctx.fillText(o.nombre, X(o.x + .5), Y(o.y + .5) + s * .5 + 2); }
    });
    fichasPJ(ctx, s, p => enEsteLocal(p.pos), p => [X(p.pos.x + .5), Y(p.pos.y + .5)]);
    if (sel && sel.local) { ctx.strokeStyle = '#F2C14E'; ctx.lineWidth = 2.5; ctx.strokeRect(X(sel.x), Y(sel.y), s, s); }
  }

  // ---------- tarjeta inferior ----------
  function ocultarCard() { $('card').classList.remove('show'); sel = null; if (vista) vista.pedir(); }
  function card(t, m, d, botones) {
    $('ct').textContent = t; $('cm').textContent = m || '';
    const cd = $('cd'); cd.innerHTML = ''; if (d) cd.append(typeof d === 'string' ? h('p', {}, d) : d);
    const cb = $('cb'); cb.innerHTML = '';
    (botones || []).forEach(([txt, fn, sec]) => cb.append(btn(txt, fn, sec ? 'sec' : '')));
    $('card').classList.add('show');
  }

  // ---------- tocar el mapa ----------
  function objetosEn(nivel, x, y) {
    return (S.V.objetos || []).filter(o => nivel === 'zona' ? (o.nivel === 'zona' && o.cx === x && o.cy === y) : (enEsteLocal(o) && Math.abs(o.x - x) <= 0 && Math.abs(o.y - y) <= 0));
  }
  function pjsEn(filtro) { return (esDM() ? (S.V.pjs || []) : [yo()].concat(S.V.otros || [])).filter(filtro); }
  function tapZona(gx, gy) {
    sel = { x: gx, y: gy }; vista.pedir();
    const t = region.t(gx, gy), l = region.lugar(gx, gy), costo = region.costo(gx, gy);
    const capas = { 1: ' · río', 2: ' · camino', 3: ' · puente', 5: ' · sendero' };
    let desc = (l ? (TIPO[l.tipo] || 'Lugar') + '. ' : '') + (M.Z_AGUA[t] ? 'Hay que nadar o ir en barca. ' : '') + 'Costo de movimiento: ' + costo + '.';
    const bot = [];
    if (esDM()) {
      dmTap(bot, { nivel: 'zona', cx: gx, cy: gy });
      bot.push(['Abrir mapa local', () => { const p = l && l.nombre !== 'Valdren' ? M.parteDelLugar(region, gx, gy) : { sx: 1, sy: 1 }; irLocal(gx, gy, p.sx, p.sy); }, true]);
    } else if (yo().pos.nivel === 'zona') {
      const p = yo().pos;
      if (gx === p.cx && gy === p.cy) bot.push(['Detenerme y abrir esta casilla', () => accionEntrar()]);
      else {
        const dd = destino(gx - zona.zx * 100, gy - zona.zy * 100);
        if (dd) bot.push([dd.completo ? 'Moverme aquí (' + (modoViaje === 'dia' ? 'un día' : '1 hora') + ')' : 'Ir hacia allí (llego hasta donde alcance)', () => accionMover({ nivel: 'zona', cx: dd.x + zona.zx * 100, cy: dd.y + zona.zy * 100 }, dd.ruta.map(([x, y]) => [x + zona.zx * 100, y + zona.zy * 100]))]);
        else desc += ' No puedes llegar desde aquí.';
      }
    }
    objetosEn('zona', gx, gy).forEach(o => bot.push(['Ver: ' + o.nombre, () => verObjeto(o)]));
    card(l ? l.nombre : M.Z_NOMBRE[t], 'Casilla ' + gx + ', ' + gy + (capas[region.g(gx, gy)] || ''), desc, bot);
  }
  function tapLocal(x, y, mapa) {
    if (x < 0 || y < 0 || x >= 100 || y >= 100) return;
    sel = { x, y, local: true }; vista.pedir();
    const bot = [];
    const obs = objetosEn('local', x, y), pjsAqui = pjsEn(p => enEsteLocal(p.pos) && p.pos.x === x && p.pos.y === y);
    // combate
    if (S.V.combate && (enCombateYo() || esDM())) {
      const c = S.V.combate;
      if (esDM() && c.actual && !c.orden.find(o => o.id === c.actual).pj) {
        const actor = (S.V.objetos || []).find(o => o.id === c.actual);
        if (actor && pjsAqui.length) pjsAqui.forEach(p => bot.push(['Atacar a ' + p.nombre + ' con ' + actor.nombre, () => act('combate', { op: 'atacar', actor: actor.id, objetivo: p.id }).then(ocultarCard)]));
        else if (actor && M.L_COSTO[mapa.codigos[y * 100 + x]] < Infinity) bot.push(['Mover a ' + actor.nombre + ' aquí', () => act('combate', { op: 'mover', actor: actor.id, x, y, costo: Math.max(Math.abs(actor.x - x), Math.abs(actor.y - y)) }).then(ocultarCard)]);
      }
      if (miTurno()) {
        obs.filter(o => o.tipo === 'enemigo' && o.enemigo.vida > 0).forEach(o => {
          const dv = yo().derivados;
          bot.push(['Atacar a ' + o.nombre + ' (' + (dv.arma ? dv.arma.nombre : 'Puños') + ')', () => act('combate', { op: 'atacar', objetivo: o.id }).then(ocultarCard)]);
          if (yo().talentos.proyectil) bot.push(['Proyectil arcano (1 Energía)', () => act('combate', { op: 'atacar', objetivo: o.id, poder: 'proyectil' }).then(ocultarCard)]);
        });
        pjsAqui.filter(p => p.id !== yo().id || true).forEach(p => {
          if (yo().talentos.sanacion) bot.push(['Sanar a ' + (p.id === yo().id ? 'mí' : p.nombre), () => act('combate', { op: 'atacar', objetivo: p.id, poder: 'sanacion' }).then(ocultarCard)]);
          if (yo().talentos.escudo_runico && (p.id === yo().id || yo().talentos.escudo_runico >= 2)) bot.push(['Escudo rúnico sobre ' + (p.id === yo().id ? 'mí' : p.nombre), () => act('combate', { op: 'atacar', objetivo: p.id, poder: 'escudo_runico' }).then(ocultarCard)]);
        });
        const dd = alc && alc.dist[y * 100 + x] <= alc.pres && alc.dist[y * 100 + x] > 0;
        if (dd) bot.push(['Moverme aquí (' + alc.dist[y * 100 + x] + ' casillas)', () => act('combate', { op: 'mover', x, y, costo: Math.ceil(alc.dist[y * 100 + x]) }).then(ocultarCard)]);
      }
    } else if (esDM()) dmTap(bot, { nivel: 'local', cx: loc.cx, cy: loc.cy, sx: loc.sx, sy: loc.sy, x, y });
    else if (enEsteLocal(yo().pos) && !enEpopeyaYo()) {
      const dd = destino(x, y);
      if (dd && !(x === yo().pos.x && y === yo().pos.y)) bot.push([dd.completo ? 'Moverme aquí' : 'Ir hacia allí', () => accionMover({ nivel: 'local', cx: loc.cx, cy: loc.cy, sx: loc.sx, sy: loc.sy, x: dd.x, y: dd.y }, dd.ruta)]);
    }
    obs.forEach(o => bot.push(['Ver: ' + o.nombre, () => verObjeto(o), true]));
    pjsAqui.forEach(p => { if (esDM()) bot.push(['Ficha de ' + p.nombre, () => dmFicha(p.id), true]); });
    // edificios y lugares
    const pr = (mapa.props || []).find(p => p.nombre && Math.hypot(p.x - x, p.y - y) < 6 && (p.t === 'epopeya' || p.t === 'losa'));
    if (pr && pr.t === 'epopeya') {
      const ep = S.V.epopeyas.find(e => e.lugar === mapa.nombre);
      if (!esDM() && ep) bot.unshift(['Entrar a la epopeya', () => act('epopeya', { op: 'pedir', epId: ep.id, desde: 'portal' }, 'Le pediste al DM abrir el portal.')]);
      card(pr.nombre, 'Entrada de epopeya · el DM elige tablero digital o físico', ep ? ep.desc : '', bot); return;
    }
    const b = (mapa.edificios || []).find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    if (b) {
      if (!SIN_TIENDA.includes(b.tipo) || b.nombre === 'Casa del alcalde') {
        const cerca = esDM() || (enEsteLocal(yo().pos) && distRect(yo().pos, b) <= 12);
        bot.unshift([cerca ? 'Entrar' : 'Entrar (acércate primero)', () => cerca ? abrirTienda(b) : toast('Acércate al edificio (a 12 casillas o menos).', true)]);
      }
      card(b.nombre, TIPO_EDIF[b.tipo] || b.tipo, 'Ocupa ' + b.w + ' × ' + b.h + ' casillas.', bot); return;
    }
    const v = mapa.codigos[y * 100 + x];
    const pas = M.L_COSTO[v] === Infinity ? 'No se puede pasar.' : M.L_AGUA.has(v) ? 'A nado: cuesta ' + M.L_COSTO[v] + ' por casilla.' : M.L_COSTO[v] > 1 ? 'Terreno difícil.' : 'Se puede caminar.';
    card(M.L_NOMBRE[v], 'Casilla ' + x + ', ' + y, pas, bot);
  }
  const distRect = (p, b) => Math.max(Math.max(b.x - p.x, 0, p.x - (b.x + b.w - 1)), Math.max(b.y - p.y, 0, p.y - (b.y + b.h - 1)));
  function verObjeto(o) {
    const d = h('div', {});
    if (o.texto) d.append(h('p', {}, o.texto));
    if (o.enemigo) {
      const e = o.enemigo, c = e.calc;
      d.append(h('p', {}, 'Vida ' + e.vida + ' / ' + (e.vidaMax || (c && c.vidaMax)) + (e.rasgo ? ' · ' + e.rasgo : '')));
      if (c) d.append(h('p.meta', {}, 'Nivel ' + e.nivel + ' (' + e.categoria + ') · Defensa ' + c.defensa + ' · Ataque +' + c.ataque + ' · Daño ' + c.dano + ' · ' + c.px + ' PX'));
    }
    if (esDM() && o.contenido && o.contenido.length) d.append(h('p.meta', {}, 'Contiene: ' + o.contenido.map(i => (i.cant > 1 ? i.cant + '× ' : '') + OBJ.nombreDe(i)).join(', ') + (o.esquirlas ? ' y ' + o.esquirlas + ' esquirlas' : '')));
    const bot = [];
    if (!esDM() && ['cofre', 'objeto'].includes(o.tipo)) bot.push(['Recoger', () => act('recoger', { obj: o.id }).then(r => r.ok && ocultarCard())]);
    if (esDM()) { bot.push(['Editar', () => dmObjeto(o)]); bot.push([o.oculto ? 'Mostrar a los jugadores' : 'Ocultar', () => act('objeto', { datos: { id: o.id, oculto: !o.oculto } }).then(ocultarCard), true]); bot.push(['Borrar', () => act('objeto', { datos: { id: o.id, borrar: true } }).then(ocultarCard), true]); }
    card(o.nombre, ({ enemigo: 'Enemigo', cofre: 'Cofre', pnj: 'Personaje', trampa: 'Trampa', nota: 'Nota del DM', objeto: 'Objeto' })[o.tipo] + (o.oculto ? ' · oculto' : ''), d, bot);
  }

  // ---------- acciones del jugador ----------
  async function accionMover(pos, ruta) {
    const r = await act('accion', { accion: { tipo: 'mover', pos, modo: pos.nivel === 'zona' ? modoViaje : 'local', ruta: ruta && ruta.length > 300 ? ruta.filter((_, i) => i % 2 === 0) : ruta } });
    if (r.ok) { ocultarCard(); toast(r.resuelto ? 'Turno resuelto.' : 'Acción lista. Se aplica cuando todos elijan.'); }
  }
  function puntoLibre(mapa, x0, y0) {
    for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x > 99 || y > 99) continue;
      const v = mapa.codigos[y * 100 + x]; if (M.L_COSTO[v] < 3 && !M.L_AGUA.has(v)) return [x, y];
    }
    return [x0, y0];
  }
  async function accionEntrar() {
    const p = yo().pos; const l = region.lugar(p.cx, p.cy);
    const parte = l && l.nombre !== 'Valdren' ? M.parteDelLugar(region, p.cx, p.cy) : { sx: 1, sy: 1 };
    const mapa = mapaLocal(p.cx, p.cy, parte.sx, parte.sy);
    const [x, y] = l && l.nombre === 'Valdren' ? [76, 62] : puntoLibre(mapa, 50, 50);
    const r = await act('accion', { accion: { tipo: 'entrar', pos: { nivel: 'local', cx: p.cx, cy: p.cy, sx: parte.sx, sy: parte.sy, x, y } } });
    if (r.ok) { ocultarCard(); cerrarHoja(); toast(r.resuelto ? 'Turno resuelto.' : 'Acción lista: te detienes en esta casilla.'); }
  }
  async function accionSimple(tipo, extra, txt) {
    const r = await act('accion', { accion: Object.assign({ tipo }, extra || {}) });
    if (r.ok) { cerrarHoja(); toast(r.resuelto ? 'Turno resuelto.' : (txt || 'Acción lista.')); }
  }
  function cruces() {
    const p = yo().pos, out = [];
    if (p.nivel === 'local') {
      const opc = [['norte', 0, -1, p.y === 0], ['sur', 0, 1, p.y === 99], ['oeste', -1, 0, p.x === 0], ['este', 1, 0, p.x === 99]];
      for (const [n, dx, dy, en] of opc) {
        if (!en) continue;
        let { cx, cy, sx, sy, x, y } = p; sx += dx; sy += dy;
        if (sx < 0) { sx = 2; cx--; } if (sx > 2) { sx = 0; cx++; } if (sy < 0) { sy = 2; cy--; } if (sy > 2) { sy = 0; cy++; }
        if (dx) x = dx > 0 ? 0 : 99; if (dy) y = dy > 0 ? 0 : 99;
        out.push(['Cruzar al ' + n, { nivel: 'local', cx, cy, sx, sy, x, y }]);
      }
    } else {
      const lx = p.cx % 100, ly = p.cy % 100;
      const opc = [['norte', 0, -1, ly === 0], ['sur', 0, 1, ly === 99], ['oeste', -1, 0, lx === 0], ['este', 1, 0, lx === 99]];
      for (const [n, dx, dy, en] of opc) if (en && region.costo(p.cx + dx, p.cy + dy) < Infinity) out.push(['Cruzar a la zona del ' + n, { nivel: 'zona', cx: p.cx + dx, cy: p.cy + dy }]);
    }
    return out;
  }

  // ---------- barra inferior y estado ----------
  const ICON = {
    hoja: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
    bolsa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8h12l-1 13H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    accion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
    mapa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    reg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    dm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3 6 6 1-4.5 4 1 6.5L12 16l-5.5 3.5 1-6.5L3 9l6-1z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>'
  };
  function pintarBarra() {
    const b = $('barra'); b.innerHTML = '';
    const boton = (icono, txt, fn, extra) => { const e = h('button', { type: 'button', onclick: fn, 'aria-label': txt }); e.innerHTML = ICON[icono] + '<span>' + txt + '</span>' + (extra ? '<i class="pto">' + extra + '</i>' : ''); b.append(e); };
    if (esDM()) {
      const sol = (S.V.solicitudes || []).length;
      boton('dm', 'DM', () => abrirDM('jugadores'), sol || null);
      boton('pin', 'Poner', () => { dmModo = { tipo: 'poner' }; toast('Toca el mapa donde quieras poner un objeto o enemigo.'); });
      boton('accion', 'Combate', () => abrirDM('combate'));
      boton('reg', 'Registro', abrirRegistro);
    } else {
      const pj = yo();
      boton('hoja', 'Hoja', abrirHojaPJ, (pj.puntosTalento || 0) + (pj.mejorasAtributo || 0) || null);
      boton('bolsa', 'Inventario', abrirInventario);
      boton('accion', 'Acción', abrirAcciones);
      boton('mapa', 'Mapa', abrirMapaItem);
      boton('reg', 'Registro', abrirRegistro);
    }
  }
  function pintarEstado() {
    const e = $('estado'); e.innerHTML = '';
    const V = S.V;
    if (V.combate && (esDM() || enCombateYo())) {
      const c = V.combate, act0 = c.orden.find(o => o.id === c.actual);
      e.append(h('span', { html: 'Combate · ronda ' + c.ronda + ' · turno de <b>' + (act0 ? act0.nombre : '—') + '</b>' }));
      if (miTurno()) {
        const u = c.usados || {}, dv = yo().derivados;
        e.append(h('span', {}, '· te quedan ' + Math.max(0, (u.corre ? 12 : 6) / (dv.sobrecarga ? 2 : 1) - (u.mov || 0)) + ' casillas' + (u.acc ? '' : ', tu acción') + (u.menor ? '' : ' y tu acción menor')));
        if (!u.acc) e.append(btn('Correr', () => act('combate', { op: 'correr' })));
        e.append(btn('Terminar turno', () => act('combate', { op: 'fin' })));
      } else if (esDM() && act0 && !act0.pj) e.append(h('span', {}, '· toca el mapa para moverlo o toca a un viajero para atacar'), btn('Terminar su turno', () => act('combate', { op: 'fin', actor: c.actual })));
      else if (esDM()) e.append(btn('Saltar turno', () => act('combate', { op: 'fin', actor: c.actual })));
      return;
    }
    (V.pruebas || []).forEach(p => { if (!esDM()) e.append(h('span', { html: 'El DM te pide una prueba de <b>' + R.NOMBRE_ATR[p.atr] + '</b> contra ' + p.dif }), btn('Tirar', () => act('tirada', { atr: p.atr, dif: p.dif, prueba: p.id, motivo: p.motivo }))); });
    if (esDM()) {
      e.append(h('span', { html: hora(V.dia, V.hora) + (V.esperando.length ? ' · esperando a <b>' + V.esperando.join(', ') + '</b>' : '') + (V.listos.length ? ' · listos: ' + V.listos.join(', ') : '') }));
      if (V.listos.length) e.append(btn('Resolver turno', () => act('resolver', {}, 'Turno resuelto.')));
      if ((V.solicitudes || []).length) e.append(btn('Solicitudes (' + V.solicitudes.length + ')', () => abrirDM('solicitudes')));
      if (V.epopeya) e.append(btn('Epopeya en curso', () => abrirDM('epopeya')));
      return;
    }
    if (enEpopeyaYo()) { e.append(h('span', { html: 'Estás en la epopeya <b>' + V.epopeya.nombre + '</b>' }), btn('Abrir', abrirEpopeya)); return; }
    const a = yo().accion;
    if (a) {
      e.append(h('span', { html: 'Acción lista: <b>' + describirAccion(a) + '</b>' + (V.esperando.length ? ' · esperando a ' + V.esperando.join(', ') : '') }));
      e.append(btn('Cambiar', () => act('cancelarAccion', {})));
    } else if (V.grupo.miembros.includes(yo().id) && V.grupo.lider !== yo().id) e.append(h('span', { html: 'Viajas en grupo: <b>' + (pjNombre(V.grupo.lider)) + '</b> decide a dónde van.' }));
    else e.append(h('span', { html: '<b>Tu turno:</b> toca el mapa para moverte o abre Acción.' + (V.listos.length ? ' Listos: ' + V.listos.join(', ') : '') }));
  }
  const pjNombre = id => { if (!S.V) return ''; if (yo() && yo().id === id) return yo().nombre; const o = (S.V.otros || []).concat(S.V.pjs || []).find(p => p.id === id); return o ? o.nombre : 'el líder'; };
  function describirAccion(a) {
    return ({ mover: a.pos && a.pos.nivel === 'zona' ? (a.modo === 'dia' ? 'viajar todo el día' : 'caminar 1 hora') : 'moverte', entrar: 'detenerte y abrir la casilla', salir: 'salir a la zona', cruzar: 'cruzar al mapa de al lado', descansar: a.clase === 'largo' ? 'descanso largo' : 'descanso corto', buscar: 'buscar', esperar: 'esperar' })[a.tipo] || a.tipo;
  }

  // ---------- panel derecho (mapa comprado y registro) ----------
  function areasMapa() {
    if (!yo()) return [];
    if (tiene('mapa_livan')) return [[0, 0, meta.w, meta.h]];
    return yo().inventario.filter(i => i.id === 'mapa_alrededores' && i.area).map(i => i.area);
  }
  function dibujarMapaItem(cv, areas, opts) {
    opts = opts || {};
    const g = cv.getContext('2d');
    let [x0, y0, x1, y1] = areas.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [1e9, 1e9, -1e9, -1e9]);
    const W = x1 - x0, H = y1 - y0;
    cv.height = Math.round(cv.width * H / W);
    const k = cv.width / W;
    g.drawImage(regionImg, x0 * regionImg.width / meta.w, y0 * regionImg.height / meta.h, W * regionImg.width / meta.w, H * regionImg.height / meta.h, 0, 0, cv.width, cv.height);
    if (areas.length > 1 || (areas[0] && (areas[0][2] - areas[0][0] < W || areas[0][3] - areas[0][1] < H))) {
      g.save(); g.fillStyle = 'rgba(20,16,12,.8)'; g.beginPath(); g.rect(0, 0, cv.width, cv.height);
      areas.forEach(a => g.rect((a[0] - x0) * k + (a[2] - a[0]) * k, (a[1] - y0) * k, -(a[2] - a[0]) * k, (a[3] - a[1]) * k)); g.fill('evenodd'); g.restore();
    }
    g.strokeStyle = 'rgba(43,29,18,.45)'; g.lineWidth = 1;
    for (let x = Math.ceil(x0 / 100) * 100; x <= x1; x += 100) { g.beginPath(); g.moveTo((x - x0) * k, 0); g.lineTo((x - x0) * k, cv.height); g.stroke(); }
    for (let y = Math.ceil(y0 / 100) * 100; y <= y1; y += 100) { g.beginPath(); g.moveTo(0, (y - y0) * k); g.lineTo(cv.width, (y - y0) * k); g.stroke(); }
    if (opts.ruta) {
      g.strokeStyle = '#9A2A1A'; g.lineWidth = Math.max(2.5, cv.width / 220); g.setLineDash([8, 5]); g.beginPath();
      opts.ruta.forEach(([x, y], i) => i ? g.lineTo((x - x0) * k, (y - y0) * k) : g.moveTo((x - x0) * k, (y - y0) * k)); g.stroke(); g.setLineDash([]);
    }
    (opts.marcas || []).forEach(m => { g.fillStyle = m.col || '#5B3A86'; g.strokeStyle = '#F3E9D2'; g.lineWidth = 2; g.beginPath(); g.arc((m.x + .5 - x0) * k, (m.y + .5 - y0) * k, m.r || 7, 0, 7); g.fill(); g.stroke(); if (m.txt) { g.font = '700 ' + Math.max(12, cv.width / 50) + 'px Cinzel'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(243,233,210,.95)'; g.strokeText(m.txt, (m.x - x0) * k, (m.y - y0) * k - 12); g.fillStyle = '#2B1D12'; g.fillText(m.txt, (m.x - x0) * k, (m.y - y0) * k - 12); } });
    const p = yo() && yo().pos;
    if (p && opts.yo !== false && p.cx >= x0 && p.cx < x1 && p.cy >= y0 && p.cy < y1) {
      const zx = Math.floor(p.cx / 100) * 100, zy = Math.floor(p.cy / 100) * 100;
      g.strokeStyle = '#9A2A1A'; g.lineWidth = 2.5; g.strokeRect((zx - x0) * k, (zy - y0) * k, 100 * k, 100 * k);
      g.fillStyle = '#B8862E'; g.strokeStyle = '#F3E9D2'; g.beginPath(); g.arc((p.cx + .5 - x0) * k, (p.cy + .5 - y0) * k, 6, 0, 7); g.fill(); g.stroke();
    }
  }
  function pintarDock() {
    const areas = areasMapa();
    $('dockMapa').hidden = !areas.length;
    if (areas.length) { dibujarMapaItem($('dockCanvas'), areas); const p = yo().pos; $('dockMapa').querySelector('h3').textContent = 'TU MAPA · ESTÁS EN ' + nomZona(Math.floor(p.cx / 100), Math.floor(p.cy / 100)) + ', CASILLA ' + p.cx + ', ' + p.cy; }
    const r = $('dockReg'); r.innerHTML = ''; r.append(h('h3', {}, 'REGISTRO'));
    S.V.log.slice(-40).forEach(l => r.append(h('p.' + l.tipo, {}, l.txt)));
    r.scrollTop = r.scrollHeight;
  }

  // ---------- hojas (paneles) ----------
  function abrirHoja(titulo, sub, construir, opts) {
    cerrarHoja();
    const cuerpo = h('div.cuerpo', {});
    const cab = h('header', {}, h('h2', { id: 'hojaT' }, titulo), sub ? h('p', {}, sub) : null);
    const hj = h('section.hoja', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'hojaT' }, btn('×', cerrarHoja, 'x', { 'aria-label': 'Cerrar' }), cab, cuerpo);
    hj.querySelector('.x').className = 'x';
    const velo = h('div.velo', { onclick: e => { if (e.target === velo) cerrarHoja(); } }, hj);
    $('capa').append(velo);
    S.panel = Object.assign({ cuerpo, cab, refrescar: () => { const st = cuerpo.scrollTop; cuerpo.innerHTML = ''; construir(cuerpo); cuerpo.scrollTop = st; } }, opts || {});
    construir(cuerpo);
    return cuerpo;
  }
  function cerrarHoja() { $('capa').innerHTML = ''; S.panel = null; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (S.panel) cerrarHoja(); else ocultarCard(); } });

  // hoja de personaje
  function abrirHojaPJ() { abrirHoja(yo().nombre, null, c => hojaPJ(c, yo(), true), { vivo: true, id: 'hoja' }); }
  function stat(n, v, extra) { return h('div.stat', {}, h('div.v', {}, v), h('div.n', {}, n), extra || null); }
  function hojaPJ(c, pj, propio) {
    const dv = pj.derivados || {};
    if (S.panel && S.panel.cab) S.panel.cab.querySelector('p') ? S.panel.cab.querySelector('p').textContent = cabPJ(pj, dv) : S.panel.cab.append(h('p', {}, cabPJ(pj, dv)));
    c.append(h('div.titsec', {}, 'Atributos' + (propio && pj.mejorasAtributo ? ' · tienes ' + pj.mejorasAtributo + ' mejora(s): toca un atributo' : '')));
    const at = h('div.stats', {});
    R.ATRIBUTOS.forEach(a => { const v = pj.atributos[a]; const s = stat(R.NOMBRE_ATR[a], (v >= 0 ? '+' : '') + v, h('div.n', { style: 'font-size:12px' }, R.USO_ATR[a])); if (propio && pj.mejorasAtributo && v < R.ATR_MAX) { s.style.cursor = 'pointer'; s.onclick = () => act('mejorar', { atributo: a }); s.style.borderColor = '#C9A24A'; } at.append(s); });
    c.append(at);
    c.append(h('div.titsec', {}, 'Valores calculados (nivel efectivo ' + dv.NE + ')'));
    const vs = h('div.stats', {});
    vs.append(stat('Vida', pj.vida + ' / ' + dv.vida, h('div.barrav', {}, h('i', { style: 'width:' + Math.round(100 * pj.vida / dv.vida) + '%' }))));
    vs.append(stat('Defensa', dv.defensa)); vs.append(stat('Energía', pj.energia + ' / ' + dv.energia)); vs.append(stat('Bono de nivel', '+' + dv.bonoNivel));
    vs.append(stat('Iniciativa', (dv.iniciativa >= 0 ? '+' : '') + dv.iniciativa)); vs.append(stat('Carga', dv.cargaUsada + ' / ' + dv.carga)); vs.append(stat('Heridas', (pj.heridas || 0) + ' / 3'));
    vs.append(stat('Esquirlas', pj.esquirlas));
    c.append(vs);
    const avisos = [];
    if (pj.fractura) avisos.push('Tienes una Fractura: −1 a todo hasta que la cures (en un templo).');
    if (pj.heridas) avisos.push('Cada Herida da −1 a todas tus tiradas. Un descanso largo cura 1.');
    if (dv.sobrecarga) avisos.push('Cargas de más: tu movimiento baja a la mitad y tienes desventaja en Agilidad.');
    avisos.forEach(a => c.append(h('p.nota', {}, a)));
    c.append(h('div.titsec', {}, 'Equipo'));
    c.append(h('p', {}, 'Arma: ' + (dv.arma ? dv.arma.nombre + ' (' + dv.arma.dado + (dv.arma.dist ? ', a distancia' : '') + ')' : 'ninguna (puños, d4)') + ' · Armadura: ' + (dv.armadura ? dv.armadura.nombre : 'ninguna') + (dv.escudo ? ' · ' + dv.escudo.nombre : '')));
    c.append(h('div.titsec', {}, 'Talentos' + (propio && pj.puntosTalento ? ' · tienes ' + pj.puntosTalento + ' punto(s)' : '')));
    const tl = h('div.lista', {});
    R.TALENTOS.forEach(t => {
      const r = (pj.talentos || {})[t.id] || 0;
      if (!r && !(propio && pj.puntosTalento)) return;
      tl.append(h('div.item', {}, h('div.t', {}, h('b', {}, t.nombre + (r ? ' ' + R.ROMANO(r) : '')), h('small', {}, t.fuente + ' · ' + t.tipo + (r ? ' · ' + t.r.slice(0, r).join(' / ') : ' · I: ' + t.r[0]))),
        propio && pj.puntosTalento && r < 3 ? btn(r ? 'Subir a ' + R.ROMANO(r + 1) : 'Aprender', () => act('mejorar', { talento: t.id }), 'mini') : null));
    });
    c.append(tl);
    c.append(h('div.titsec', {}, 'Portales'));
    const ps = (S.V.epopeyas || []).filter(e => (pj.portales || {})[e.id]);
    c.append(ps.length ? h('div.lista', {}, ps.map(e => h('div.item', {}, h('div.t', {}, h('b', {}, e.nombre), h('small', {}, (pj.portales[e.id].completado ? 'Completada ' + pj.portales[e.id].completado + ' vez/veces' : 'Visitado en persona') + ' · ' + e.lugar))))) : h('p.nota', {}, 'Aún no has llegado a ningún portal en persona.'));
  }
  const cabPJ = (pj, dv) => 'Nivel ' + pj.nivel + ' · reino ' + (dv.reino || 'Mortal') + ' · ' + (pj.px || 0) + (dv.pxSiguiente ? ' / ' + dv.pxSiguiente : '') + ' PX' + (pj.oficio ? ' · ' + pj.oficio : '') + (pj.origen ? ' · ' + pj.origen : '');

  // inventario
  function abrirInventario() { abrirHoja('Inventario', null, c => inventario(c), { vivo: true, id: 'inv' }); }
  function inventario(c) {
    const pj = yo(), dv = pj.derivados;
    S.panel.cab.querySelector('p') ? S.panel.cab.querySelector('p').textContent = 'Carga ' + dv.cargaUsada + ' / ' + dv.carga + ' espacios · ' + pj.esquirlas + ' esquirlas' : S.panel.cab.append(h('p', {}, 'Carga ' + dv.cargaUsada + ' / ' + dv.carga + ' espacios · ' + pj.esquirlas + ' esquirlas'));
    if (dv.sobrecarga) c.append(h('p.error', {}, 'Cargas más de lo que puedes: tu movimiento baja a la mitad.'));
    const l = h('div.lista', {});
    const equipables = pj.inventario.filter(i => { const o = OBJ.get(i.id); return o && ['arma', 'armadura', 'escudo'].includes(o.tipo); });
    pj.inventario.forEach(it => {
      const o = OBJ.get(it.id) || { nombre: it.id, tipo: '?' };
      const det = [];
      if (o.dado) det.push(o.dado + (o.dist ? ' a distancia' : ' cuerpo a cuerpo'));
      if (o.def) det.push('+' + o.def + ' Defensa'); if (o.tipo === 'escudo') det.push('+1 Defensa');
      det.push((o.espacios || 0) + (o.paquete ? ' esp. cada ' + o.paquete : ' esp.'));
      if (it.runas && it.runas.length) det.push('runas: ' + it.runas.join(', '));
      if (o.desc) det.push(o.desc);
      const acc = h('div.acc', {});
      if (['arma', 'armadura', 'escudo'].includes(o.tipo)) acc.append(btn(it.equipado ? 'Quitar' : 'Equipar', () => act('equipar', { uid: it.uid }), 'mini'));
      if (o.cura || o.energia) acc.append(btn(miTurno() ? 'Beber (acción menor)' : 'Beber', () => miTurno() ? act('combate', { op: 'menor', uid: it.uid }) : act('usar', { uid: it.uid }), 'mini'));
      if (o.tipo === 'runa') equipables.forEach(e => acc.append(btn('Engarzar en ' + OBJ.nombreDe(e), () => act('engarzar', { runa: it.uid, destino: e.uid }), 'mini sec')));
      if (o.tipo === 'mapa') acc.append(btn('Ver', abrirMapaItem, 'mini'));
      acc.append(btn('Soltar', () => { if (confirm('¿Dejar ' + OBJ.nombreDe(it) + ' en el suelo?')) act('soltar', { uid: it.uid }); }, 'mini sec'));
      l.append(h('div.item' + (it.equipado ? '.equip' : ''), {}, h('div.t', {}, h('b', {}, OBJ.nombreDe(it) + (it.cant > 1 ? ' × ' + it.cant : ''), it.equipado ? h('span.etq.oro', {}, 'equipado') : null, it.rareza ? h('span.etq.azul', {}, it.rareza) : null), h('small', {}, det.join(' · '))), acc));
    });
    if (!pj.inventario.length) l.append(h('p.nota', {}, 'No llevas nada.'));
    c.append(l);
  }

  // mapa comprado
  function abrirMapaItem() {
    const areas = areasMapa();
    abrirHoja('Tu mapa', areas.length ? 'El cuadro rojo es la zona donde estás.' : null, c => {
      if (!areas.length) { c.append(h('p', {}, 'No tienes ningún mapa. Sin mapa no puedes ver la región ni saber en qué zona estás.'), h('p.nota', {}, 'El Cartógrafo Ilmar, en Valdren, vende el Mapa del Reino de Livan con toda la región. Las tiendas de los pueblos venden mapas de sus alrededores.')); return; }
      const cv = h('canvas.mini-mapa', { width: 1200, height: 800 }); c.append(cv); dibujarMapaItem(cv, areas);
      const p = yo().pos; c.append(h('p', {}, 'Estás en la zona ' + nomZona(Math.floor(p.cx / 100), Math.floor(p.cy / 100)) + ', casilla ' + p.cx + ', ' + p.cy + '.'));
    }, { id: 'mapa' });
  }

  // registro y charla
  function abrirRegistro() {
    abrirHoja('Registro', 'Lo que pasa en la partida', c => {
      const r = h('div.registro', {});
      S.V.log.forEach(l => r.append(h('p.' + l.tipo, {}, h('time', {}, new Date(l.ts).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })), l.txt)));
      c.append(r);
      const inp = h('input', { placeholder: esDM() ? 'Narrar o escribir…' : 'Escribe a la mesa…', 'aria-label': 'Mensaje', maxlength: 500 });
      const narr = esDM() ? h('label', { style: 'display:flex;align-items:center;gap:4px;font-size:14px' }, h('input', { type: 'checkbox', id: 'narrar', checked: true }), 'Narrar') : null;
      const f = h('form.chatf', { onsubmit: async e => { e.preventDefault(); const txt = inp.value.trim(); if (!txt) return; const r = await act(esDM() && $('narrar').checked ? 'narrar' : 'chat', { txt }); if (r.ok) inp.value = ''; } }, inp, narr, btn('Enviar', null, '', { type: 'submit' }));
      c.append(f);
      setTimeout(() => { c.scrollTop = c.scrollHeight; }, 0);
    }, { vivo: true, id: 'reg' });
  }

  // acciones fuera de combate
  function abrirAcciones() {
    abrirHoja('Acción', enCombateYo() ? 'Estás en combate' : 'Todos eligen en secreto; se aplica cuando terminan todos', c => {
      const pj = yo(), p = pj.pos, V = S.V;
      if (enCombateYo()) {
        c.append(h('p', {}, miTurno() ? 'Es tu turno. Toca una casilla azul para moverte o toca a un enemigo para atacar.' : 'Espera tu turno.'));
        const pod = [];
        if (pj.talentos.encantar) pod.push(btn('Encantar arma (1 Energía)', () => act('combate', { op: 'escena', poder: 'encantar' })));
        if (pj.talentos.bestial) pod.push(btn('Forma bestial (1 Energía)', () => act('combate', { op: 'escena', poder: 'bestial' })));
        if (pj.talentos.escudo_runico) pod.push(btn('Escudo rúnico sobre mí', () => act('combate', { op: 'atacar', objetivo: pj.id, poder: 'escudo_runico' })));
        if (pj.talentos.sanacion) pod.push(btn('Sanarme', () => act('combate', { op: 'atacar', objetivo: pj.id, poder: 'sanacion' })));
        if (pod.length) { c.append(h('div.titsec', {}, 'Poderes')); c.append(h('div.fila', {}, pod)); }
        c.append(h('div.titsec', {}, 'Acción menor')); c.append(h('div.fila', {}, btn('Beber una poción', abrirInventario, 'sec')));
      } else {
        c.append(h('div.titsec', {}, 'Moverte'));
        if (p.nivel === 'zona') {
          c.append(h('p', {}, 'Toca el mapa. Lo dorado es hasta donde llegas.'));
          const pv = h('div.pestanas', {}, [['hora', 'Caminar 1 hora'], ['dia', 'Viajar todo el día']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(modoViaje === k), onclick: () => { modoViaje = k; calcularAlcance(); vista.pedir(); S.panel.refrescar(); } }, t)));
          c.append(pv, h('p.nota', {}, 'Un día de viaje gasta una ración y puede haber un encuentro (1 en 1d6).' + (tiene('caballo') ? ' Con caballo llegas 1.5 veces más lejos.' : '')));
          c.append(h('div.fila', {}, btn('Detenerme y abrir esta casilla', accionEntrar)));
        } else {
          c.append(h('p', {}, 'Toca el mapa para moverte (hasta 20 casillas por turno).'));
          c.append(h('div.fila', {}, btn('Salir al mapa de la zona', () => accionSimple('salir', { pos: { nivel: 'zona', cx: p.cx, cy: p.cy } }))));
        }
        const cr = cruces(); if (cr.length) c.append(h('div.fila', {}, cr.map(([t, pos]) => btn(t, () => accionSimple('cruzar', { pos }), 'sec'))));
        c.append(h('div.titsec', {}, 'Otras acciones'));
        c.append(h('div.fila', {}, btn('Buscar', () => accionSimple('buscar'), 'sec'), btn('Descanso corto', () => accionSimple('descansar', { clase: 'corto' }), 'sec'), btn('Descanso largo (8 h)', () => accionSimple('descansar', { clase: 'largo' }), 'sec'), btn('Esperar', () => accionSimple('esperar'), 'sec')));
        c.append(h('div.titsec', {}, 'Viajar juntos o separados'));
        const G = V.grupo, enG = G.miembros.includes(pj.id);
        c.append(h('p', {}, G.miembros.length ? 'Grupo: ' + G.miembros.map(pjNombre).join(', ') + ' · guía: ' + pjNombre(G.lider) : 'No hay grupo. Si se unen, se mueven como una sola ficha.'));
        c.append(h('div.fila', {}, enG ? [btn('Viajar por mi cuenta', () => act('grupo', { op: 'salir' }), 'sec'), G.lider !== pj.id ? btn('Guiar al grupo', () => act('grupo', { op: 'lider' }), 'sec') : null] : btn('Viajar con el grupo', () => act('grupo', { op: 'unirse' }), 'sec')));
      }
      c.append(h('div.titsec', {}, '¿Se puede?'));
      const ta = h('textarea', { placeholder: 'Describe lo que quieres hacer. El DM decide si es posible.', maxlength: 400, 'aria-label': '¿Se puede?' });
      c.append(h('div.campo', {}, ta), btn('Preguntar al DM', async () => { const r = await act('sepuede', { texto: ta.value }, 'Le preguntaste al DM.'); if (r.ok) ta.value = ''; }));
      c.append(h('div.titsec', {}, 'Tirar dados'));
      const sa = h('select', {}, R.ATRIBUTOS.map(a => h('option', { value: a }, R.NOMBRE_ATR[a])));
      const sm = h('select', {}, [['', 'Normal'], ['ventaja', 'Con ventaja'], ['desventaja', 'Con desventaja']].map(([v, t]) => h('option', { value: v }, t)));
      const sd = h('select', {}, [['', 'Sin dificultad'], ...Object.entries(R.DIFICULTADES).map(([n, v]) => [v, n + ' (' + v + ')'])].map(([v, t]) => h('option', { value: v }, t)));
      const of = h('input', { type: 'checkbox' }); const mo = h('input', { placeholder: 'Motivo (opcional)', maxlength: 60 });
      c.append(h('div.dosc', {}, h('div.campo', {}, h('label', {}, 'Atributo'), sa), h('div.campo', {}, h('label', {}, 'Modo'), sm), h('div.campo', {}, h('label', {}, 'Dificultad'), sd), h('div.campo', {}, h('label', {}, 'Motivo'), mo)));
      c.append(h('label', { style: 'display:flex;gap:6px;align-items:center;margin:4px 0 8px' }, of, 'Tiene que ver con mi oficio (+2)'));
      c.append(btn('Tirar d20', () => act('tirada', { atr: sa.value, modo: sm.value, dif: sd.value, oficio: of.checked, motivo: mo.value })));
    }, { id: 'acc' });
  }

  // ---------- tiendas ----------
  async function abrirTienda(b) {
    if (b.tipo === 'observatorio') return abrirObservatorio();
    const r = await send('tienda', { edificio: { tipo: b.tipo, nombre: b.nombre }, lugar: esDM() ? (region.lugar(loc.cx, loc.cy) || {}).nombre : undefined });
    if (!r.ok) return toast(r.error, true);
    const T = r.tienda, edificio = { tipo: b.tipo, nombre: b.nombre };
    if (T.observatorio) return abrirObservatorio();
    abrirHoja(T.titulo, T.desc, c => {
      if (!esDM()) c.append(h('p', { html: 'Tienes <b>' + yo().esquirlas + '</b> esquirlas.' }));
      if (T.vende.length) {
        c.append(h('div.titsec', {}, 'Se vende'));
        c.append(h('div.lista', {}, T.vende.map((v, i) => { const o = OBJ.get(v.id) || {}; return h('div.item', {}, h('div.t', {}, h('b', {}, v.nombre), h('small', {}, [o.dado ? o.dado + (o.dist ? ' a distancia' : '') : '', o.def ? '+' + o.def + ' Defensa' : '', (o.espacios || 0) + ' esp.', o.desc || ''].filter(Boolean).join(' · '))), h('span.p', {}, v.precio + ' esq.'), esDM() ? null : btn('Comprar', () => act('comprar', { edificio, idx: i, cant: 1 }, 'Comprado: ' + v.nombre), 'mini')); })));
      }
      if (T.servicios.length) {
        c.append(h('div.titsec', {}, 'Servicios'));
        c.append(h('div.lista', {}, T.servicios.map((s, i) => h('div.item', {}, h('div.t', {}, h('b', {}, s.nombre), h('small', {}, s.desc)), h('span.p', {}, s.precio ? s.precio + ' esq.' : 'gratis'), esDM() ? null : btn('Pedir', () => act('servicio', { edificio, idx: i }, 'Hecho.').then(r => { if (r.ok && s.id === 'pasaje') cerrarHoja(); }), 'mini')))));
      }
      if (T.contratos) {
        c.append(h('div.titsec', {}, 'Tablón de contratos'));
        const cs = S.V.contratos || [];
        c.append(cs.length ? h('div.lista', {}, cs.map(k => h('div.item', {}, h('div.t', {}, h('b', {}, k.titulo), h('small', {}, k.texto + (k.pago ? ' · Paga: ' + k.pago : ''))), esDM() ? null : btn('Aceptar', () => act('contrato', { op: 'aceptar', id: k.id }, 'Contrato aceptado. El DM te dirá más.'), 'mini')))) : h('p.nota', {}, 'No hay contratos en el tablón. El DM los publica.'));
      }
      if (T.compra && !esDM()) {
        c.append(h('div.titsec', {}, 'Vender (pagan el ' + Math.round(T.compra * 100) + '%)'));
        const inv = yo().inventario.filter(i => !i.equipado);
        c.append(inv.length ? h('div.lista', {}, inv.map(it => { const o = OBJ.get(it.id) || { precio: 1 }; return h('div.item', {}, h('div.t', {}, h('b', {}, OBJ.nombreDe(it) + (it.cant > 1 ? ' × ' + it.cant : ''))), h('span.p', {}, Math.floor(o.precio * T.compra) + ' esq.'), btn('Vender 1', () => act('vender', { edificio, uid: it.uid }), 'mini sec')); })) : h('p.nota', {}, 'No tienes nada que vender (lo equipado no se vende).'));
      }
      if (!T.vende.length && !T.servicios.length && !T.contratos && !T.compra) c.append(h('p', {}, 'Aquí no hay nada que comprar.'));
    }, { vivo: true, id: 'tienda' });
  }

  // ---------- observatorio de portales ----------
  let gruesa = null;
  function rutaRegion(x0, y0, x1, y1) {
    const F = 4, W = Math.ceil(meta.w / F), H = Math.ceil(meta.h / F);
    if (!gruesa) {
      gruesa = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let c = Infinity;
        for (const [dx, dy] of [[1, 1], [2, 2], [0, 0], [3, 3], [2, 0], [0, 2]]) c = Math.min(c, region.costo(x * F + dx, y * F + dy));
        gruesa[y * W + x] = c;
      }
    }
    const a = dijkstra(W, H, (x, y) => gruesa[y * W + x], Math.floor(x0 / F), Math.floor(y0 / F));
    const r = rutaA(a, Math.floor(x1 / F), Math.floor(y1 / F)); if (!r) return null;
    const pts = r.map(([x, y]) => [x * F + 2, y * F + 2]);
    const costo = a.dist[Math.floor(y1 / F) * W + Math.floor(x1 / F)] * F;
    let largo = 0; for (let i = 1; i < pts.length; i++) largo += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const pasa = [];
    meta.lugares.forEach(l => { let best = 1e9, bi = 0; pts.forEach((p, i) => { const d = Math.hypot(p[0] - l.x, p[1] - l.y); if (d < best) { best = d; bi = i; } }); if (best < 14) pasa.push([bi, l.nombre]); });
    pasa.sort((p, q) => p[0] - q[0]);
    return { pts, leguas: Math.round(largo / 10), dias: Math.max(1, Math.ceil(costo / 80)), pasa: [...new Set(pasa.map(p => p[1]))] };
  }
  function abrirObservatorio() {
    const V = S.V; rutaObs = null;
    abrirHoja('Observatorio de Portales', 'Desde aquí solo se entra a portales donde ya estuviste en persona', c => {
      const cv = h('canvas.mini-mapa', { width: 1200, height: 800 }); c.append(cv);
      const marcas = V.epopeyas.filter(e => e.estado && e.estado.x != null).map(e => ({ x: e.estado.x, y: e.estado.y, col: e.sellado ? '#555' : e.estado.completado ? '#C9A24A' : '#5B3A86', txt: e.nombre.length > 22 ? e.nombre.slice(0, 20) + '…' : e.nombre, r: 8 }));
      const v0 = meta.lugares.find(l => l.nombre === 'Valdren'); marcas.push({ x: v0.x, y: v0.y, col: '#9A2A1A', txt: 'Valdren', r: 7 });
      dibujarMapaItem(cv, [[0, 0, meta.w, meta.h]], { marcas, ruta: rutaObs && rutaObs.pts, yo: false });
      const info = h('div', {}); c.append(info);
      if (rutaObs) info.append(h('p', { html: '<b>Camino a ' + rutaObs.nombre + '</b>: unas ' + rutaObs.leguas + ' leguas, ' + rutaObs.dias + ' día(s) de viaje a pie. Pasas por: ' + (rutaObs.pasa.join(' → ') || '—') + '.' }));
      c.append(h('div.titsec', {}, 'Portales a epopeyas'));
      c.append(h('div.lista', {}, V.epopeyas.map(e => {
        const st = e.estado || {};
        const acc = h('div.acc', {});
        if (!esDM() && st.x != null && !e.sellado) acc.append(btn('Cómo llegar', () => { const p = yo().pos; const r = rutaRegion(p.cx, p.cy, st.x, st.y); if (!r) return toast('No hay camino por tierra.', true); rutaObs = Object.assign(r, { nombre: e.nombre }); S.panel.refrescar(); S.panel.cuerpo.scrollTop = 0; }, 'mini sec'));
        if (!esDM() && (st.puede === 'entrar' || st.puede === 'repetir')) acc.append(btn(st.puede === 'repetir' ? 'Repetir epopeya' : 'Entrar desde aquí', () => act('epopeya', { op: 'pedir', epId: e.id, desde: 'observatorio' }, 'Le pediste al DM abrir el portal.'), 'mini'));
        return h('div.item', {}, h('div.t', {}, h('b', {}, e.nombre, ' ', h('span.etq', {}, 'Rango ' + R.ROMANO(e.rango)), e.repetible ? h('span.etq.verde', {}, 'repetible') : null, e.sellado ? h('span.etq.rojo', {}, 'sellado') : null),
          h('small', {}, (e.mundo ? e.mundo + '. ' : '') + 'Portal en ' + e.lugar + '. ' + (st.motivo || '') + (e.nivelAvatar ? ' Avatares de nivel ' + e.nivelAvatar + '.' : ''))), acc);
      })));
    }, { id: 'obs' });
  }

  // ---------- epopeya (jugadores) ----------
  function abrirEpopeya() {
    abrirHoja(S.V.epopeya.nombre, 'Epopeya en tablero ' + (S.V.epopeya.modo === 'fisico' ? 'físico' : 'digital'), c => {
      if (!S.V.epopeya) { c.append(h('p', {}, 'El portal se cerró. Mira el Registro para ver lo que ganaste en El Regreso.')); return; }
      const ep = S.V.epopeya, av = ep.avatares[yo().id], def = S.V.epopeyas.find(e => e.id === ep.id) || {};
      if (def.objetivo) c.append(h('p', { html: '<b>Objetivo:</b> ' + def.objetivo }));
      if (!av) {
        c.append(h('div.titsec', {}, 'Crea tu avatar (nivel ' + (def.nivelAvatar || 1) + ')'));
        c.append(h('p.nota', {}, 'Tu avatar es un personaje nuevo de este mundo. Si muere, tu viajero vuelve con una Fractura.'));
        const n = h('input', { maxlength: 40, placeholder: 'Nombre del avatar' }), cl = h('input', { maxlength: 40, placeholder: 'Clase o papel (si el códice tiene clases)' });
        const at = { fuerza: 3, agilidad: 2, mente: 1, espiritu: 0 };
        const grid = h('div.atrs', {}, R.ATRIBUTOS.map(a => h('div.atr', {}, h('b', {}, R.NOMBRE_ATR[a]), h('select', { onchange: e => { at[a] = +e.target.value; } }, R.REPARTO.map(v => h('option', { value: v, selected: at[a] === v }, (v ? '+' : '') + v))))));
        c.append(h('div.campo', {}, h('label', {}, 'Nombre'), n), h('div.campo', {}, h('label', {}, 'Clase o papel'), cl), grid, h('div.fila', {}, btn('Cruzar el portal', () => act('epopeya', { op: 'avatar', datos: { nombre: n.value, clase: cl.value, atributos: at } }))));
        return;
      }
      c.append(h('div.stats', {}, stat(av.nombre, av.clase || 'Avatar'), stat('Vida', av.vida + ' / ' + av.vidaMax), stat('Defensa', av.defensa), stat('Energía', av.energia)));
      c.append(h('div.fila', {}, btn('−1 Vida', () => act('epopeya', { op: 'tablero', datos: { avatarVida: av.vida - 1 } }), 'mini sec'), btn('+1 Vida', () => act('epopeya', { op: 'tablero', datos: { avatarVida: av.vida + 1 } }), 'mini sec')));
      if (ep.modo === 'digital') { c.append(h('div.titsec', {}, 'Tablero · toca tu ficha y luego una casilla')); c.append(tableroCanvas(ep, false)); }
      else c.append(h('p', {}, 'Esta epopeya se juega en el tablero físico. Usa este panel para tirar dados y ver tu avatar.'));
      c.append(h('div.titsec', {}, 'Tirar con tu avatar'));
      c.append(h('div.fila', {}, R.ATRIBUTOS.map(a => btn(R.NOMBRE_ATR[a] + ' ' + (av.atributos[a] >= 0 ? '+' : '') + av.atributos[a], () => act('tirada', { atr: a, motivo: 'avatar ' + av.nombre }), 'mini sec'))));
      c.append(h('div.titsec', {}, 'Lo último'));
      c.append(h('div.registro', {}, S.V.log.slice(-6).map(l => h('p.' + l.tipo, {}, l.txt))));
    }, { vivo: true, id: 'epopeya' });
  }
  let fichaSel = null, pincel = '.';
  function tableroCanvas(ep, dm) {
    const T = ep.tablero, cv = h('canvas.tablero', { width: 600, height: 600 });
    const g = cv.getContext('2d'), k = 600 / T.w;
    const COL = { '.': '#C9B79A', '#': '#3A322A', '~': '#5C8FA8', '+': '#8A5A2E', ' ': '#111' };
    for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) { g.fillStyle = COL[T.celdas[y * T.w + x]] || '#111'; g.fillRect(x * k, y * k, k, k); }
    g.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i <= T.w; i++) { g.beginPath(); g.moveTo(i * k, 0); g.lineTo(i * k, 600); g.stroke(); g.beginPath(); g.moveTo(0, i * k); g.lineTo(600, i * k); g.stroke(); }
    ep.fichas.forEach(f => { g.fillStyle = f.tipo === 'pj' ? (yo() && f.pj === yo().id ? '#B8862E' : '#3E6A8A') : '#9A2A1A'; g.beginPath(); g.arc((f.x + .5) * k, (f.y + .5) * k, k * .42, 0, 7); g.fill(); g.strokeStyle = fichaSel === f.id ? '#F2C14E' : '#F3E9D2'; g.lineWidth = fichaSel === f.id ? 3 : 1.5; g.stroke(); g.fillStyle = '#fff'; g.font = '700 ' + Math.round(k * .45) + 'px Cinzel'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.nombre[0], (f.x + .5) * k, (f.y + .55) * k); });
    let pintando = false, celdas = [];
    const celda = e => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * T.w), Math.floor((e.clientY - r.top) / r.height * T.h)]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y] = celda(e);
      const f = ep.fichas.find(q => q.x === x && q.y === y);
      if (f && (dm || (yo() && f.pj === yo().id))) { fichaSel = f.id; S.panel.refrescar(); return; }
      if (fichaSel) { act('epopeya', { op: 'tablero', datos: { ficha: fichaSel, x, y } }); fichaSel = null; return; }
      if (dm && pincel === 'enemigo') { const n = prompt('Nombre del enemigo', 'Enemigo'); if (n) act('epopeya', { op: 'tablero', datos: { nuevaFicha: true, nombre: n, x, y } }); return; }
      if (dm) { pintando = true; celdas = [[x, y]]; cv.setPointerCapture(e.pointerId); g.fillStyle = COL[pincel]; g.fillRect(x * k, y * k, k, k); }
    });
    cv.addEventListener('pointermove', e => { if (!pintando) return; const [x, y] = celda(e); if (!celdas.some(c => c[0] === x && c[1] === y)) { celdas.push([x, y]); g.fillStyle = COL[pincel]; g.fillRect(x * k, y * k, k, k); } });
    cv.addEventListener('pointerup', () => { if (pintando) { pintando = false; act('epopeya', { op: 'tablero', datos: { pintar: celdas, con: pincel } }); } });
    return cv;
  }

  // ---------- menú de cuenta ----------
  function abrirMenu() {
    abrirHoja('Cuenta', S.cuenta.usuario + ' · ' + (esDM() ? 'DM' : 'jugador'), c => {
      c.append(h('div.titsec', {}, 'Cómo se juega'));
      c.append(h('p', {}, 'Fuera de combate todos eligen su acción en secreto (moverse, buscar, descansar…). Cuando todos eligieron, se aplican a la vez. En combate se actúa por iniciativa.'));
      c.append(h('p', {}, 'En el mapa de zona ves 1 legua a tu alrededor. Para ver la región necesitas comprar un mapa. Toca los edificios de los pueblos para entrar a las tiendas.'));
      c.append(h('p', {}, 'El Observatorio de Portales de Valdren te muestra el camino a cada portal. Solo puedes entrar desde ahí a los portales donde ya estuviste en persona, y repetir las epopeyas repetibles.'));
      c.append(h('div.fila', {}, btn('Salir de la cuenta', salirCuenta, 'rojo')));
    });
  }

  // ======================= DM =======================
  function dmTap(bot, pos) {
    if (dmModo && dmModo.tipo === 'poner') { dmModo = null; dmObjeto(Object.assign({ tipo: 'enemigo', nombre: '', enemigo: { nivel: 1, categoria: 'normal', defensa: 'normal', ataque: 'normal' } }, pos)); return; }
    if (dmModo && dmModo.tipo === 'mover') { const pid = dmModo.pj; dmModo = null; act('moverPJ', { pj: pid, pos: pos.nivel === 'local' ? pos : { nivel: 'zona', cx: pos.cx, cy: pos.cy } }, 'Movido.'); return; }
    bot.push(['Poner objeto aquí', () => dmObjeto(Object.assign({ tipo: 'enemigo', nombre: '', enemigo: { nivel: 1, categoria: 'normal', defensa: 'normal', ataque: 'normal' } }, pos))]);
    (S.V.pjs || []).forEach(p => bot.push(['Traer a ' + p.nombre + ' aquí', () => act('moverPJ', { pj: p.id, pos }, p.nombre + ' movido.').then(ocultarCard), true]));
  }
  function dmObjeto(o) {
    const d = JSON.parse(JSON.stringify(o)); d.contenido = d.contenido || []; d.enemigo = d.enemigo || { nivel: 1, categoria: 'normal', defensa: 'normal', ataque: 'normal' };
    ocultarCard();
    abrirHoja(o.id ? 'Editar objeto' : 'Poner en el mapa', o.nivel === 'zona' ? 'Casilla de zona ' + o.cx + ', ' + o.cy : 'Mapa local · casilla ' + o.x + ', ' + o.y, c => {
      const campo = (lab, el) => h('div.campo', {}, h('label', {}, lab), el);
      const tipo = h('select', { onchange: e => { d.tipo = e.target.value; S.panel.refrescar(); } }, Object.keys(OBJ_COL).map(k => h('option', { value: k, selected: d.tipo === k }, ({ enemigo: 'Enemigo', cofre: 'Cofre o botín', pnj: 'Personaje (PNJ)', trampa: 'Trampa', nota: 'Nota', objeto: 'Objeto suelto' })[k])));
      const nombre = h('input', { value: d.nombre || '', maxlength: 50, oninput: e => d.nombre = e.target.value });
      const texto = h('textarea', { maxlength: 400, oninput: e => d.texto = e.target.value }, d.texto || '');
      const oculto = h('input', { type: 'checkbox', checked: !!d.oculto, onchange: e => d.oculto = e.target.checked });
      c.append(h('div.dosc', {}, campo('Tipo', tipo), campo('Nombre', nombre)), campo('Descripción (la ven los jugadores)', texto), h('label', { style: 'display:flex;gap:6px;align-items:center' }, oculto, 'Oculto (los jugadores no lo ven hasta que lo encuentren con Buscar)'));
      if (d.tipo === 'enemigo') {
        const e = d.enemigo;
        const sel2 = (k, opciones) => h('select', { onchange: ev => { e[k] = ev.target.value; S.panel.refrescar(); } }, opciones.map(v => h('option', { value: v, selected: e[k] === v }, v)));
        const niv = h('input', { type: 'number', min: 1, max: 999, value: e.nivel || 1, onchange: ev => { e.nivel = +ev.target.value; S.panel.refrescar(); } });
        c.append(h('div.titsec', {}, 'Monstruo'), h('div.dosc', {}, campo('Nivel', niv), campo('Categoría', sel2('categoria', Object.keys(R.CAT_MON))), campo('Defensa', sel2('defensa', Object.keys(R.DEF_MON))), campo('Ataque', sel2('ataque', Object.keys(R.ATK_MON)))));
        c.append(h('label', { style: 'display:flex;gap:6px;align-items:center' }, h('input', { type: 'checkbox', checked: !!e.fuerte, onchange: ev => { e.fuerte = ev.target.checked; S.panel.refrescar(); } }), 'Golpea fuerte (d10)'));
        c.append(campo('Rasgo', h('input', { value: e.rasgo || '', maxlength: 80, oninput: ev => e.rasgo = ev.target.value })));
        const m = R.monstruo(e, 0);
        c.append(h('p.nota', {}, 'En Livan (región mortal): Vida ' + m.vidaMax + ' · Defensa ' + m.defensa + ' · Ataque +' + m.ataque + ' · Daño ' + m.dano + (m.acciones > 1 ? ' · actúa dos veces por ronda' : '') + ' · da ' + m.px + ' PX.'));
      }
      c.append(h('div.titsec', {}, 'Contenido (botín al recogerlo o al vencerlo)'));
      const lista = h('div.lista', {}, d.contenido.map((it, i) => h('div.item', {}, h('div.t', {}, h('b', {}, (it.cant > 1 ? it.cant + ' × ' : '') + OBJ.nombreDe(it))), btn('Quitar', () => { d.contenido.splice(i, 1); S.panel.refrescar(); }, 'mini sec'))));
      const so = h('select', {}, OBJ.CATALOGO.map(x => h('option', { value: x.id }, x.nombre)));
      const ca = h('input', { type: 'number', min: 1, max: 99, value: 1, style: 'width:80px' });
      c.append(lista, h('div.fila', {}, so, ca, btn('Añadir', () => { d.contenido.push({ id: so.value, cant: +ca.value || 1 }); S.panel.refrescar(); }, 'mini sec')));
      c.append(campo('Esquirlas', h('input', { type: 'number', min: 0, value: d.esquirlas || 0, onchange: e => d.esquirlas = +e.target.value })));
      c.append(h('div.fila', {}, btn('Guardar', async () => { const r = await act('objeto', { datos: Object.assign({}, d, { reiniciarVida: !o.id }) }, 'Guardado.'); if (r.ok) cerrarHoja(); }), o.id ? btn('Borrar', async () => { await act('objeto', { datos: { id: o.id, borrar: true } }); cerrarHoja(); }, 'rojo') : null));
    }, { id: 'obj' });
  }
  function dmFicha(pid) {
    ocultarCard();
    abrirHoja('Ficha', null, c => {
      const p = (S.V.pjs || []).find(q => q.id === pid); if (!p) { c.append(h('p', {}, 'Ya no existe.')); return; }
      S.panel.cab.querySelector('h2').textContent = p.nombre;
      c.append(h('div.stats', {}, stat('Nivel', p.nivel), stat('Vida', p.vida + ' / ' + p.vidaMax), stat('Energía', p.energia + ' / ' + p.energiaMax), stat('Defensa', p.defensa), stat('Heridas', p.heridas + ' / 3'), stat('PX', p.px), stat('Esquirlas', p.esquirlas)));
      c.append(h('p', {}, (p.oficio ? p.oficio + ' · ' : '') + 'Talentos: ' + (Object.entries(p.talentos || {}).map(([k, r]) => R.TALENTO[k].nombre + ' ' + R.ROMANO(r)).join(', ') || 'ninguno')));
      c.append(h('p', {}, 'Inventario: ' + (p.inventario.map(i => (i.cant > 1 ? i.cant + '× ' : '') + OBJ.nombreDe(i) + (i.equipado ? ' (eq.)' : '')).join(', ') || 'nada')));
      c.append(h('p.nota', {}, 'Posición: ' + (p.pos.nivel === 'zona' ? 'zona, casilla ' + p.pos.cx + ', ' + p.pos.cy : 'mapa local de la casilla ' + p.pos.cx + ', ' + p.pos.cy + ' (mapa ' + (p.pos.sy * 3 + p.pos.sx + 1) + '), ' + p.pos.x + ', ' + p.pos.y) + (p.accion ? ' · acción elegida: ' + describirAccion(p.accion) : '')));
      c.append(h('div.fila', {}, btn('Ir a su mapa', () => { cerrarHoja(); if (p.pos.nivel === 'zona') irZona(p.pos.cx, p.pos.cy); else irLocal(p.pos.cx, p.pos.cy, p.pos.sx, p.pos.sy); }, 'mini'), btn('Moverlo (toca el mapa)', () => { dmModo = { tipo: 'mover', pj: p.id }; cerrarHoja(); toast('Toca el mapa donde quieras poner a ' + p.nombre + '.'); }, 'mini sec')));
      c.append(h('div.titsec', {}, 'Ajustar'));
      const num = (lab, k, v) => { const i = h('input', { type: 'number', value: v == null ? '' : v, 'data-k': k }); return h('div.campo', {}, h('label', {}, lab), i); };
      const f = h('div.dosc', {}, num('Sumar PX', 'sumarPx', ''), num('Sumar esquirlas (o restar con −)', 'sumarEsquirlas', ''), num('Vida', 'vida', p.vida), num('Energía', 'energia', p.energia), num('Heridas', 'heridas', p.heridas), num('Nivel', 'nivel', p.nivel));
      c.append(f);
      const so = h('select', {}, h('option', { value: '' }, '— ninguno —'), OBJ.CATALOGO.map(x => h('option', { value: x.id }, x.nombre)));
      const rar = h('select', {}, h('option', { value: '' }, 'Común'), R.RAREZAS.slice(1).map(x => h('option', { value: x }, x)));
      const nombreObj = h('input', { placeholder: 'Nombre propio (reliquia, opcional)', maxlength: 50 });
      const tal = h('select', {}, h('option', { value: '' }, '— ninguno —'), R.TALENTOS.map(t => h('option', { value: t.id }, t.nombre)));
      c.append(h('div.dosc', {}, h('div.campo', {}, h('label', {}, 'Dar objeto'), so), h('div.campo', {}, h('label', {}, 'Rareza'), rar)), h('div.campo', {}, h('label', {}, 'Nombre del objeto'), nombreObj), h('div.campo', {}, h('label', {}, 'Dar o subir talento (eco)'), tal));
      const fr = h('input', { type: 'checkbox', checked: !!p.fractura }); c.append(h('label', { style: 'display:flex;gap:6px;align-items:center;margin:6px 0' }, fr, 'Tiene una Fractura'));
      c.append(h('div.fila', {}, btn('Aplicar', async () => {
        const datos = { fractura: fr.checked }; f.querySelectorAll('input').forEach(i => { if (i.value !== '') datos[i.dataset.k] = +i.value; });
        if (so.value) { datos.objeto = so.value; datos.rareza = rar.value || undefined; datos.nombreObjeto = nombreObj.value || undefined; } if (tal.value) datos.talento = tal.value;
        const r = await act('ajustarPJ', { pj: p.id, datos }, 'Aplicado.'); if (r.ok) S.panel.refrescar();
      }), btn('Superó la Prueba de Avance', () => act('ajustarPJ', { pj: p.id, datos: { avanceSuperado: true } }, 'Anotado.'), 'sec')));
      c.append(h('div.titsec', {}, 'Pedir una prueba'));
      const sa = h('select', {}, R.ATRIBUTOS.map(a => h('option', { value: a }, R.NOMBRE_ATR[a]))), sd = h('select', {}, Object.entries(R.DIFICULTADES).map(([n, v]) => h('option', { value: v, selected: v === 15 }, n + ' (' + v + ')'))), mo = h('input', { placeholder: 'Motivo', maxlength: 80 });
      c.append(h('div.dosc', {}, sa, sd), h('div.campo', {}, mo), btn('Pedir prueba', () => act('pedirPrueba', { pj: p.id, atr: sa.value, dif: +sd.value, motivo: mo.value }, 'Prueba pedida.'), 'sec'));
      c.append(h('div.fila', {}, btn('Borrar personaje', () => { if (confirm('¿Borrar a ' + p.nombre + ' para siempre?')) act('borrarPJ', { pj: p.id }).then(cerrarHoja); }, 'rojo mini')));
    }, { vivo: true, id: 'ficha' });
  }
  function abrirDM(pest) {
    let tab = pest || 'jugadores';
    abrirHoja('Panel del DM', null, c => {
      const V = S.V;
      const tabs = [['jugadores', 'Viajeros'], ['solicitudes', 'Solicitudes'], ['combate', 'Combate'], ['epopeya', 'Epopeya'], ['mundo', 'Mundo']];
      c.append(h('div.pestanas', { style: 'flex-wrap:wrap' }, tabs.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; S.panel.refrescar(); } }, t + (k === 'solicitudes' && V.solicitudes.length ? ' (' + V.solicitudes.length + ')' : '')))));
      if (tab === 'jugadores') {
        c.append(h('p', { html: hora(V.dia, V.hora) + (V.esperando.length ? ' · esperando a <b>' + V.esperando.join(', ') + '</b>' : ' · nadie pendiente') }));
        c.append(h('div.fila', {}, btn('Resolver turno ahora', () => act('resolver', {}, 'Turno resuelto.'))));
        c.append(h('div.lista', { style: 'margin-top:10px' }, (V.pjs || []).map(p => h('div.item', {}, h('div.t', {}, h('b', {}, p.nombre, ' ', h('span.etq' + (p.online ? '.verde' : ''), {}, p.online ? 'en línea' : 'fuera'), p.muerto ? h('span.etq.rojo', {}, 'muerto') : null),
          h('small', {}, 'Nivel ' + p.nivel + ' · Vida ' + p.vida + '/' + p.vidaMax + ' · ' + (p.pos.nivel === 'zona' ? 'zona ' + p.pos.cx + ',' + p.pos.cy : 'local ' + p.pos.cx + ',' + p.pos.cy) + ' · ' + (p.accion ? 'eligió: ' + describirAccion(p.accion) : 'sin acción'))), btn('Ficha', () => dmFicha(p.id), 'mini')))));
        if (!(V.pjs || []).length) c.append(h('p.nota', {}, 'Aún no hay viajeros. Los jugadores crean su cuenta y su personaje desde el enlace.'));
      }
      if (tab === 'solicitudes') {
        if (!V.solicitudes.length) c.append(h('p', {}, 'No hay solicitudes pendientes.'));
        V.solicitudes.forEach(s => {
          const nota = h('input', { placeholder: 'Nota para el jugador (opcional)', maxlength: 300 });
          const quien = ((V.pjs || []).find(p => p.id === s.pjId) || {}).nombre || '¿?';
          const caja = h('div.item', { style: 'flex-direction:column;align-items:stretch' }, h('div.t', {}, h('b', {}, quien + ' · ' + ({ sepuede: '¿Se puede?', epopeya: 'Epopeya', servicio: 'Servicio', contrato: 'Contrato' })[s.tipo]), h('small', {}, s.texto)));
          if (s.tipo === 'epopeya') {
            const js = (s.jugadores || []).map(j => ({ id: j, chk: h('input', { type: 'checkbox', checked: true }) }));
            caja.append(h('div', {}, js.map(j => h('label', { style: 'display:inline-flex;gap:4px;margin-right:10px' }, j.chk, ((V.pjs || []).find(p => p.id === j.id) || {}).nombre || j.id))));
            caja.append(h('p.meta', {}, '¿En qué tablero se juega?'));
            const abrir = modo => act('epopeya', { op: 'abrir', sol: s.id, modo, jugadores: js.filter(j => j.chk.checked).map(j => j.id) }, 'Portal abierto.');
            caja.append(h('div.fila', {}, btn('Digital', () => abrir('digital')), btn('Físico', () => abrir('fisico')), btn('Rechazar', () => act('decidir', { sol: s.id, si: false, nota: 'Ahora no se abre el portal.' }), 'sec')));
          } else {
            caja.append(nota, h('div.fila', {}, btn('Sí se puede', () => act('decidir', { sol: s.id, si: true, nota: nota.value })), btn('No se puede', () => act('decidir', { sol: s.id, si: false, nota: nota.value }), 'sec')));
          }
          c.append(caja);
        });
      }
      if (tab === 'combate') {
        if (V.combate) {
          c.append(h('p', {}, 'Ronda ' + V.combate.ronda + '. Orden:'));
          c.append(h('div.lista', {}, V.combate.orden.map(o => h('div.item', {}, h('div.t', {}, h('b', {}, (o.id === V.combate.actual ? '▶ ' : '') + o.nombre), h('small', {}, 'Iniciativa ' + o.ini + (o.sorprendido ? ' · sorprendido' : '') + (o.vivo ? '' : ' · fuera de combate')))))));
          c.append(h('div.fila', {}, btn('Siguiente turno', () => act('combate', { op: 'fin', actor: V.combate.actual })), btn('Terminar combate', () => act('combate', { op: 'terminar' }, 'Combate terminado.'), 'rojo')));
        } else {
          if (modo !== 'local') c.append(h('p', {}, 'Abre el mapa local donde están los viajeros y los enemigos para iniciar un combate.'));
          else {
            const en = (V.objetos || []).filter(o => o.tipo === 'enemigo' && enEsteLocal(o));
            const js = (V.pjs || []).filter(p => enEsteLocal(p.pos));
            c.append(h('p', {}, 'En este mapa: ' + (en.map(o => o.nombre).join(', ') || 'sin enemigos') + ' · ' + (js.map(p => p.nombre).join(', ') || 'sin viajeros') + '.'));
            const so = h('select', {}, [['ninguna', 'Sin sorpresa'], ['tirar', 'Los viajeros intentan acercarse en sigilo (se tira)'], ['jugadores', 'Los enemigos emboscan (viajeros sorprendidos)'], ['enemigos', 'Los viajeros emboscan (enemigos sorprendidos)']].map(([v, t]) => h('option', { value: v }, t)));
            c.append(h('div.campo', {}, h('label', {}, 'Ataque sorpresa'), so), btn('Iniciar combate', () => act('combate', { op: 'iniciar', lugar: { cx: loc.cx, cy: loc.cy, sx: loc.sx, sy: loc.sy }, sorpresa: so.value }, '¡Combate!').then(r => r.ok && cerrarHoja())));
          }
        }
        c.append(h('div.titsec', {}, 'Tirada del DM'));
        const ex = h('input', { value: 'd20', maxlength: 30 }), sec = h('input', { type: 'checkbox' });
        c.append(h('div.fila', {}, ex, h('label', { style: 'display:flex;gap:4px;align-items:center' }, sec, 'Secreta'), btn('Tirar', () => act('tirada', { expr: ex.value, secreta: sec.checked }), 'sec')));
      }
      if (tab === 'epopeya') {
        const ep = V.epopeya;
        if (!ep) { c.append(h('p', {}, 'No hay epopeya abierta. Cuando un jugador pida entrar a un portal te llega en Solicitudes, y ahí eliges tablero digital o físico.')); c.append(h('p.nota', {}, 'Las epopeyas se configuran en database/epopeyas.json.')); }
        else {
          c.append(h('p', { html: '<b>' + ep.nombre + '</b> · tablero ' + (ep.modo === 'fisico' ? 'físico' : 'digital') + ' · ' + ep.jugadores.map(j => { const a = ep.avatares[j]; return (((V.pjs || []).find(p => p.id === j) || {}).nombre || j) + (a ? ' como ' + a.nombre + ' (' + a.vida + '/' + a.vidaMax + ')' : ' (creando avatar)'); }).join(', ') }));
          if (ep.modo === 'digital') {
            c.append(h('div.pincel', {}, [['.', 'Suelo'], ['#', 'Muro'], ['~', 'Agua'], ['+', 'Puerta'], [' ', 'Vacío'], ['enemigo', 'Poner enemigo']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(pincel === k), onclick: () => { pincel = k; S.panel.refrescar(); } }, t))));
            c.append(h('p.nota', {}, 'Arrastra para pintar. Toca una ficha y luego una casilla para moverla.'));
            c.append(tableroCanvas(ep, true));
          }
          c.append(h('div.titsec', {}, 'Cerrar el portal: El Regreso'));
          const res = h('select', {}, Object.keys(R.RESULTADO).map(k => h('option', { value: k }, k))), dif = h('select', {}, Object.keys(R.DIF_EPOPEYA).map(k => h('option', { value: k }, k)));
          const secun = h('input', { type: 'number', min: 0, max: 10, value: 0 }), haz = h('input', { type: 'number', min: 0, max: 10, value: 0 });
          const muertos = ep.jugadores.map(j => ({ id: j, chk: h('input', { type: 'checkbox' }) }));
          c.append(h('div.dosc', {}, h('div.campo', {}, h('label', {}, 'Resultado'), res), h('div.campo', {}, h('label', {}, 'Dificultad'), dif), h('div.campo', {}, h('label', {}, 'Objetivos secundarios'), secun), h('div.campo', {}, h('label', {}, 'Hazañas (cada uno)'), haz)));
          c.append(h('p.meta', {}, 'Avatares que murieron:'), h('div', {}, muertos.map(m => h('label', { style: 'display:inline-flex;gap:4px;margin-right:10px' }, m.chk, ((V.pjs || []).find(p => p.id === m.id) || {}).nombre || m.id))));
          c.append(h('div.fila', {}, btn('Cerrar portal y calcular', () => { if (confirm('¿Cerrar el portal y repartir PX y esquirlas?')) act('epopeya', { op: 'cerrar', datos: { resultado: res.value, dificultad: dif.value, secundarios: +secun.value, hazanasTodos: +haz.value, muertos: muertos.filter(m => m.chk.checked).map(m => m.id) } }, 'Portal cerrado.'); }, 'rojo')));
          c.append(h('p.nota', {}, 'El botín que cruza y los ecos se entregan desde la ficha de cada viajero (Dar objeto, rareza y nombre; Dar talento).'));
        }
      }
      if (tab === 'mundo') {
        c.append(h('div.titsec', {}, 'Contratos del gremio'));
        c.append(h('div.lista', {}, (V.contratos || []).map(k => h('div.item', {}, h('div.t', {}, h('b', {}, k.titulo), h('small', {}, k.texto + (k.pago ? ' · ' + k.pago : ''))), btn('Quitar', () => act('contrato', { op: 'borrar', borrar: k.id }), 'mini sec')))));
        const ti = h('input', { placeholder: 'Título', maxlength: 80 }), tx = h('input', { placeholder: 'Qué hay que hacer', maxlength: 400 }), pa = h('input', { placeholder: 'Pago (p. ej. 40 PX y 8 esquirlas)', maxlength: 60 });
        c.append(h('div.campo', {}, ti), h('div.campo', {}, tx), h('div.campo', {}, pa), btn('Publicar contrato', () => act('contrato', { op: 'nuevo', titulo: ti.value, texto: tx.value, pago: pa.value }, 'Publicado.'), 'sec'));
        c.append(h('div.titsec', {}, 'Objetos en el mapa que estás viendo'));
        const aqui = (V.objetos || []).filter(o => modo === 'local' ? enEsteLocal(o) : (o.nivel === 'zona' && Math.floor(o.cx / 100) === zona.zx && Math.floor(o.cy / 100) === zona.zy));
        c.append(aqui.length ? h('div.lista', {}, aqui.map(o => h('div.item', {}, h('div.t', {}, h('b', {}, o.nombre, o.oculto ? h('span.etq.oro', {}, 'oculto') : null), h('small', {}, o.tipo + (o.enemigo ? ' · nivel ' + o.enemigo.nivel + ' · vida ' + o.enemigo.vida : ''))), btn('Editar', () => dmObjeto(o), 'mini')))) : h('p.nota', {}, 'Nada aquí. Usa «Poner» en la barra de abajo y toca el mapa.'));
        c.append(h('div.titsec', {}, 'Cuentas'));
        c.append(h('div.lista', {}, (V.cuentas || []).map(k => h('div.item', {}, h('div.t', {}, h('b', {}, k.usuario, ' ', h('span.etq' + (k.rol === 'dm' ? '.rojo' : ''), {}, k.rol === 'dm' ? 'DM' : 'jugador'), k.online ? h('span.etq.verde', {}, 'en línea') : null)), k.id !== S.cuenta.id ? btn(k.rol === 'dm' ? 'Hacer jugador' : 'Hacer DM', () => act('rol', { cuenta: k.id, rol: k.rol === 'dm' ? 'jugador' : 'dm' }), 'mini sec') : null))));
      }
    }, { vivo: true, id: 'dm' });
  }

  // para pruebas y depuración desde la consola del navegador
  window.Antara = { S, enviar: send, abrirTienda, abrirObservatorio, abrirDM, irLocal, irZona, tapLocal: (x, y) => tapLocal(x, y, mapaAct), tapZona };

  // ---------- arranque ----------
  (async () => {
    try { await cargarMapas(); } catch (e) { $('carga').textContent = 'No se pudo cargar el mapa: ' + e.message; return; }
    conectar();
  })();
})();
