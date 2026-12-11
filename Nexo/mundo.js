/* Nexo · mundo.js
   Terrenos, costos de movimiento y generación de mapas locales a partir de la región.
   Escalas: región (zonas de 100 x 100 casillas) → zona (casillas de 450 m) → local (300 x 300 casillas de 1.5 m por casilla de zona). */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.NexoMundo = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ESCALA = { zona: 100, local: 300, metrosZona: 450, metrosLocal: 1.5, leguaKm: 4.5 };

  // Terrenos de zona (canal R de mundo.png)
  const Z = { MAR_P: 0, MAR: 1, BAJAS: 2, PLAYA: 3, LLANURA: 4, CULTIVOS: 5, BOSQUE: 6, BOSQUE_D: 7, COLINAS: 8, MONTANA: 9, NIEVE: 10, PANTANO: 11, LAGO: 12 };
  const Z_NOMBRE = ['Mar profundo', 'Mar', 'Aguas bajas', 'Playa', 'Llanura', 'Cultivos', 'Bosque', 'Bosque denso', 'Colinas', 'Montaña', 'Montaña nevada', 'Pantano', 'Lago'];
  const Z_COSTO = [8, 6, 4, 1, 1, 1, 2, 3, 2, 3, 4, 3, 5];          // agua: a nado (mar profundo casi imposible sin barca)
  const Z_AGUA = [true, true, true, false, false, false, false, false, false, false, false, false, true];
  // Capas (canal G)
  const CAPA = { NADA: 0, RIO: 1, CAMINO: 2, PUENTE: 3, LUGAR: 4, SENDERO: 5 };

  // Terrenos locales
  const L = { AGUA_P: 0, AGUA: 1, HIERBA: 2, TIERRA: 3, CALLE: 4, PLAZA: 5, MURALLA: 6, EDIF: 7, ARBOL: 8, ARBUSTO: 9, FLORES: 10, ROCA: 11, ARENA: 12, MUELLE: 13, PUENTE: 14, CULTIVO: 15, NIEVE: 16, PENA: 17, PANTANO: 18, PUERTA: 19, PATIO: 20, SUELO_B: 21, AGUA_B: 22, PINO: 23, JUNCO: 24, CAMINO: 25, GRIETA: 26 };
  const L_NOMBRE = ['Agua profunda', 'Agua', 'Hierba', 'Tierra', 'Calle', 'Plaza', 'Muralla', 'Edificio', 'Árbol', 'Arbusto', 'Flores', 'Roca', 'Arena', 'Muelle', 'Puente', 'Cultivo', 'Nieve', 'Peña', 'Pantano', 'Puerta', 'Patio', 'Suelo de bosque', 'Agua baja', 'Pino', 'Juncos', 'Camino', 'Grieta'];
  const I = Infinity;
  const L_COSTO = [4, 3, 1, 1, 1, 1, I, I, I, 2, 1, I, 1, 1, 1, 1, 2, I, 2, 1, 1, 1, 2, I, 2, 1, I];   // agua: a nado
  const L_AGUA = new Set([L.AGUA_P, L.AGUA, L.AGUA_B]);

  // ---------- ruido determinista ----------
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, s, oct) {
    let t = 0, a = 1, n = 0, f = 1;
    for (let i = 0; i < (oct || 3); i++) { t += a * vnoise(x * f, y * f, s + i * 17); n += a; a *= 0.5; f *= 2; }
    return t / n;
  }
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); s ^= s >>> 16; return (s >>> 0) / 4294967296; };
  }

  // ---------- región ----------
  function Region(meta, rgba) {
    this.meta = meta; this.w = meta.w; this.h = meta.h; this.d = rgba;
    this.lugarPorId = {};
    (meta.lugares || []).forEach(l => { this.lugarPorId[l.id] = l; });
  }
  Region.prototype.idx = function (x, y) {
    x = Math.max(0, Math.min(this.w - 1, x | 0)); y = Math.max(0, Math.min(this.h - 1, y | 0));
    return (y * this.w + x) * 4;
  };
  Region.prototype.t = function (x, y) { return this.d[this.idx(x, y)]; };
  Region.prototype.g = function (x, y) { return this.d[this.idx(x, y) + 1]; };
  Region.prototype.b = function (x, y) { return this.d[this.idx(x, y) + 2]; };
  Region.prototype.lugar = function (x, y) { const b = this.b(x, y); return b ? this.lugarPorId[b] : null; };
  Region.prototype.costo = function (x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return Infinity;
    const g = this.g(x, y);
    if (g === CAPA.PUENTE || g === CAPA.LUGAR) return 1;
    let c = Z_COSTO[this.t(x, y)];
    if (g === CAPA.CAMINO && c < Infinity) c = 0.5;
    if (g === CAPA.SENDERO && c < Infinity) c = Math.min(c, 1);
    if (g === CAPA.RIO && !Z_AGUA[this.t(x, y)]) c = c + 2;
    return c;
  };
  Region.prototype.zonaDe = function (x, y) {
    const col = Math.floor(x / ESCALA.zona), fila = Math.floor(y / ESCALA.zona);
    return String.fromCharCode(65 + col) + (fila + 1);
  };

  // segmentos de vectores (en coordenadas de región) que tocan un rectángulo
  function segmentosCerca(lineas, x0, y0, x1, y1, margen) {
    const out = [];
    for (const ln of lineas) {
      const p = ln.pts || ln;
      for (let k = 0; k < p.length - 1; k++) {
        const ax = p[k][0], ay = p[k][1], bx = p[k + 1][0], by = p[k + 1][1];
        if (Math.max(ax, bx) < x0 - margen || Math.min(ax, bx) > x1 + margen || Math.max(ay, by) < y0 - margen || Math.min(ay, by) > y1 + margen) continue;
        out.push([ax, ay, bx, by, ln.ancho || 0]);
      }
    }
    return out;
  }
  function distSeg(px, py, s) {
    const dx = s[2] - s[0], dy = s[3] - s[1];
    const L2 = dx * dx + dy * dy || 1e-9;
    let t = ((px - s[0]) * dx + (py - s[1]) * dy) / L2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = s[0] + t * dx - px, qy = s[1] + t * dy - py;
    return Math.sqrt(qx * qx + qy * qy);
  }

  // ---------- mapa local generado ----------
  // Altura base de cada terreno de zona (0..1), para relieve continuo entre casillas
  const ALT_Z = [0, 0, 0.01, 0.03, 0.06, 0.05, 0.09, 0.11, 0.26, 0.62, 0.82, 0.03, 0];
  function alturaBase(region, wx, wy) {
    const x = wx - 0.5, y = wy - 0.5, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const a = ALT_Z[region.t(xi, yi)], b = ALT_Z[region.t(xi + 1, yi)], c = ALT_Z[region.t(xi, yi + 1)], d = ALT_Z[region.t(xi + 1, yi + 1)];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  // Un mapa local de 100 x 100: la parte (sx, sy) de las 3 x 3 de la casilla de zona (cx, cy)
  function generarLocal(region, cx, cy, sx, sy) {
    if (sx === undefined) { sx = 1; sy = 1; }
    const lugar = region.lugar(cx, cy);
    if (lugar) {
      const llave = cx + ',' + cy;
      let full = CACHE_LUGAR.get(llave);
      if (!full) {
        full = generarCelda(region, cx, cy, 0, 0, ESCALA.local);
        generarLugar(full, lugar, cx, cy);
        CACHE_LUGAR.set(llave, full);
        if (CACHE_LUGAR.size > 6) CACHE_LUGAR.delete(CACHE_LUGAR.keys().next().value);
      }
      return recortar(full, sx, sy);
    }
    const m = generarCelda(region, cx, cy, sx * 100, sy * 100, 100);
    m.sx = sx; m.sy = sy;
    return m;
  }
  const CACHE_LUGAR = new Map();
  // Parte (sx, sy) de las 3 x 3 donde está el centro del asentamiento de una casilla
  function parteDelLugar(region, cx, cy) {
    if (!region.lugar(cx, cy)) return { sx: 1, sy: 1 };
    generarLocal(region, cx, cy, 1, 1);
    const full = CACHE_LUGAR.get(cx + ',' + cy);
    const c = (full && (full.orilla || full.centro)) || [150, 150];
    return { sx: Math.max(0, Math.min(2, Math.floor(c[0] / 100))), sy: Math.max(0, Math.min(2, Math.floor(c[1] / 100))) };
  }

  // Recorta un mapa de 300 x 300 (ciudad o lugar) a la parte (sx, sy)
  function recortar(full, sx, sy) {
    const N = 100, W = full.w, x0 = sx * N, y0 = sy * N;
    const codigos = new Uint8Array(N * N), alturas = full.alturas ? new Uint8Array(N * N) : null;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      codigos[y * N + x] = full.codigos[(y0 + y) * W + x0 + x];
      if (alturas) alturas[y * N + x] = full.alturas[(y0 + y) * W + x0 + x];
    }
    const dentro = (x, y, w, h) => x + w > x0 && x < x0 + N && y + h > y0 && y < y0 + N;
    return {
      w: N, h: N, codigos, alturas, nombre: full.nombre, cx: full.cx, cy: full.cy, sx, sy,
      ox: (full.ox || 0) + x0, oy: (full.oy || 0) + y0,
      edificios: (full.edificios || []).filter(b => dentro(b.x, b.y, b.w, b.h)).map(b => Object.assign({}, b, { x: b.x - x0, y: b.y - y0, puerta: b.puerta ? [b.puerta[0] - x0, b.puerta[1] - y0] : null })),
      props: (full.props || []).filter(p => dentro(p.x - 6, p.y - 6, 12, 12)).map(p => Object.assign({}, p, { x: p.x - x0, y: p.y - y0 }))
    };
  }

  // Genera el terreno de una ventana cuadrada (lx0, ly0, tamaño) dentro de la casilla de zona (cx, cy)
  function generarCelda(region, cx, cy, lx0, ly0, size) {
    const N = ESCALA.local;
    const codes = new Uint8Array(size * size);
    const alts = new Float32Array(size * size);
    const meta = region.meta;
    const vec = meta.vectores || { rios: [], caminos: [], senderos: [] };
    const bx0 = cx + lx0 / N, by0 = cy + ly0 / N, bx1 = cx + (lx0 + size) / N, by1 = cy + (ly0 + size) / N;
    const rios = segmentosCerca(vec.rios, bx0, by0, bx1, by1, 0.12);
    const caminos = segmentosCerca(vec.caminos, bx0, by0, bx1, by1, 0.05);
    const senderos = segmentosCerca(vec.senderos, bx0, by0, bx1, by1, 0.05);
    const tipos = new Uint8Array(size * size);
    const mar = new Uint8Array(size * size);
    for (let j = 0; j < size; j++) {
      const ly = ly0 + j;
      for (let i = 0; i < size; i++) {
        const lx = lx0 + i;
        const gx = cx * N + lx, gy = cy * N + ly;
        const wx = cx + (lx + 0.5) / N, wy = cy + (ly + 0.5) / N;
        const jx = (fbm(wx * 2.2, wy * 2.2, 11) - 0.5) * 1.1;
        const jy = (fbm(wx * 2.2, wy * 2.2, 23) - 0.5) * 1.1;
        const t = region.t(Math.floor(wx + jx), Math.floor(wy + jy));
        tipos[j * size + i] = t;
        if (t === Z.MAR_P || t === Z.MAR || t === Z.BAJAS) mar[j * size + i] = 1;
        else if (t === Z.PLAYA) {
          // la arena solo junto al agua (unos 50 m); tierra adentro, hierba de costa
          const px = wx + jx, py = wy + jy, R0 = 0.11;
          for (let q = 0; q < 8; q++) { const tq = region.t(Math.floor(px + Math.cos(q * 0.785) * R0), Math.floor(py + Math.sin(q * 0.785) * R0)); if (tq <= Z.BAJAS || tq === Z.LAGO) { mar[j * size + i] = 2; break; } }
        }
        const hb = alturaBase(region, wx, wy);
        const ridge = 1 - Math.abs(2 * fbm(gx / 34, gy / 34, 101, 3) - 1);
        alts[j * size + i] = Math.max(0, hb + (hb > 0.15 ? hb * 0.55 * (ridge - 0.45) : 0.02 * (fbm(gx / 50, gy / 50, 103) - 0.5)));
      }
    }
    const A = (i, j) => alts[Math.max(0, Math.min(size - 1, j)) * size + Math.max(0, Math.min(size - 1, i))];
    for (let j = 0; j < size; j++) {
      const ly = ly0 + j;
      for (let i = 0; i < size; i++) {
        const lx = lx0 + i;
        const gx = cx * N + lx, gy = cy * N + ly;
        const wx = cx + (lx + 0.5) / N, wy = cy + (ly + 0.5) / N;
        const t = tipos[j * size + i];
        const r = hash(gx, gy, 7);
        const n = fbm(gx / 22, gy / 22, 31);
        const n2 = fbm(gx / 9, gy / 9, 47, 2);
        const a = alts[j * size + i];
        const pend = Math.max(Math.abs(A(i + 1, j) - A(i - 1, j)), Math.abs(A(i, j + 1) - A(i, j - 1)));
        let c;
        switch (t) {
          case Z.MAR_P: case Z.MAR: c = L.AGUA_P; break;
          case Z.BAJAS: c = n > 0.6 ? L.AGUA : L.AGUA_B; break;
          case Z.PLAYA:
            if (mar[j * size + i] === 2) c = r < 0.006 ? L.ROCA : L.ARENA;
            else { c = n2 > 0.7 && r < 0.5 ? L.ARENA : L.HIERBA; if (r < 0.03) c = L.ARBUSTO; else if (n > 0.66 && r < 0.3) c = L.FLORES; else if (r < 0.034) c = L.ROCA; }
            break;
          case Z.LLANURA:
            c = L.HIERBA;
            if (n > 0.66 && r < 0.45) c = L.FLORES;
            else if (n2 > 0.66 && r < 0.10) c = L.ARBUSTO;
            else if (n < 0.28 && n2 > 0.58 && r < 0.12) c = L.ARBOL;
            else if (r < 0.008) c = L.ARBUSTO;
            else if (r < 0.011) c = L.ROCA;
            else if (r > 0.9975) c = L.ARBOL;
            break;
          case Z.CULTIVOS: {
            const ox = Math.floor(fbm(gx / 60, gy / 60, 5) * 30), oy = Math.floor(fbm(gx / 60, gy / 60, 6) * 30);
            const bx = (gx + ox) % 26, by = (gy + oy) % 19;
            c = (bx === 0 || by === 0) ? (r < 0.5 ? L.ARBUSTO : L.TIERRA) : L.CULTIVO;
            break;
          }
          case Z.BOSQUE:
            c = L.SUELO_B;
            if (n > 0.70) c = r < 0.03 ? L.ARBUSTO : L.HIERBA;
            else if (r < 0.15) c = n2 > 0.55 ? L.PINO : L.ARBOL;
            else if (r < 0.20) c = L.ARBUSTO;
            else if (r < 0.205) c = L.ROCA;
            break;
          case Z.BOSQUE_D:
            c = L.SUELO_B;
            if (r < 0.30) c = n2 > 0.5 ? L.PINO : L.ARBOL;
            else if (r < 0.37) c = L.ARBUSTO;
            break;
          case Z.COLINAS:
            c = n > 0.58 ? L.TIERRA : L.HIERBA;
            if (pend > 0.022 && r < 0.5) c = L.ROCA;
            else if (r < 0.025) c = L.ROCA; else if (r > 0.993) c = L.PINO; else if (r > 0.985) c = L.ARBUSTO;
            break;
          case Z.MONTANA:
            if (pend > 0.026 || a > 0.86) c = L.PENA;
            else { c = n2 > 0.62 ? L.ROCA : L.TIERRA; if (c === L.TIERRA && r < 0.05) c = L.ROCA; else if (c === L.TIERRA && a < 0.55 && r > 0.975) c = L.PINO; }
            if (a > 0.9 && c !== L.PENA) c = L.NIEVE;
            break;
          case Z.NIEVE:
            if (pend > 0.03) c = L.PENA;
            else c = (a < 0.7 && n2 > 0.6) ? L.ROCA : L.NIEVE;
            if (c === L.NIEVE && r < 0.015) c = L.ROCA;
            break;
          case Z.PANTANO:
            c = n > 0.55 ? L.AGUA_B : L.PANTANO;
            if (r < 0.13) c = L.JUNCO; else if (r > 0.992) c = L.ARBOL;
            break;
          case Z.LAGO: c = n < 0.35 ? L.AGUA_B : L.AGUA; break;
          default: c = L.HIERBA;
        }
        if (rios.length) {
          let best = Infinity, w = 0;
          for (const s of rios) { const d = distSeg(wx, wy, s) * N; if (d < best) { best = d; w = s[4]; } }
          const wob = (fbm(gx / 40, gy / 40, 61) - 0.5) * 4;
          const half = w / 2 + wob * 0.5;
          if (best < half * 0.45) c = L.AGUA_P;
          else if (best < half) c = L.AGUA;
          else if (best < half + 1.6) c = L.AGUA_B;
          else if (best < half + 3.2 && c !== L.AGUA_P && c !== L.AGUA) c = r < 0.3 ? L.JUNCO : L.ARENA;
          if (best < half + 1.6) alts[j * size + i] = Math.min(a, 0.04);
        }
        let enCamino = false;
        if (caminos.length) for (const s of caminos) { if (distSeg(wx, wy, s) * N < 2.1) { enCamino = true; break; } }
        if (!enCamino && senderos.length) for (const s of senderos) { if (distSeg(wx, wy, s) * N < 1.1) { enCamino = true; break; } }
        if (enCamino) {
          if (c === L.AGUA || c === L.AGUA_P || c === L.AGUA_B) c = L.PUENTE;
          else c = L.CAMINO;
        }
        codes[j * size + i] = c;
      }
    }
    const alturas = new Uint8Array(size * size);
    for (let k = 0; k < alturas.length; k++) alturas[k] = Math.max(0, Math.min(255, Math.round(alts[k] * 255)));
    return { w: size, h: size, codigos: codes, alturas, mar, edificios: [], props: [], nombre: null, cx, cy, ox: cx * N + lx0, oy: cy * N + ly0 };
  }

  // ---------- asentamientos genéricos (sobre el mapa de 300 x 300 de la casilla) ----------
  function generarLugar(map, lugar, cx, cy) {
    const N = map.w, C = map.codigos;
    const R = rng(cx * 7919 + cy * 104729);
    const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < N && y < N) C[y * N + x] = v; };
    const get = (x, y) => (x >= 0 && y >= 0 && x < N && y < N) ? C[y * N + x] : L.AGUA_P;
    const libre = (x, y, w, h) => {
      for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) {
        const v = get(i, j);
        if (L_COSTO[v] === Infinity || L_AGUA.has(v) || v === L.ARENA || v === L.CAMINO || v === L.PUENTE || v === L.PLAZA || v === L.MUELLE) return false;
      }
      return true;
    };
    const roofs = ['#9C4A32', '#A85A3A', '#8A3E2E', '#6E5A4A', '#7A4A3A', '#5E5A60', '#9A6A3A', '#B0603E'];
    const edif = (nombre, tipo, x, y, w, h, techo) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, L.EDIF);
      map.edificios.push({ id: map.edificios.length + 1, nombre, tipo, x, y, w, h, techo: techo || roofs[Math.floor(R() * roofs.length)], puerta: [x + (w >> 1), y + h] });
    };
    const disco = (cx0, cy0, rad, fn) => {
      for (let j = Math.floor(cy0 - rad); j <= cy0 + rad; j++) for (let i = Math.floor(cx0 - rad); i <= cx0 + rad; i++) {
        const d = Math.hypot(i + 0.5 - cx0, j + 0.5 - cy0);
        if (d <= rad) fn(i, j, d);
      }
    };
    const despejar = (rad) => disco(150, 150, rad, (i, j) => {
      const v = get(i, j);
      if ([L.ARBOL, L.PINO, L.ARBUSTO, L.ROCA, L.PENA, L.SUELO_B, L.NIEVE, L.JUNCO, L.PANTANO].includes(v)) set(i, j, L.HIERBA);
    });
    map.nombre = lugar.nombre;
    const t = lugar.tipo;
    // ¿es costero? Si hay mar en la casilla, el pueblo se planta en la orilla con su puerto
    let CX = 150, CY = 150, haciaMar = null;
    if (map.mar && t !== 'grieta') {
      let sx = 0, sy = 0, n = 0;
      for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) if (map.mar[j * N + i] && L_AGUA.has(C[j * N + i])) { sx += i; sy += j; n++; }
      if (n > 60) {
        const mx = sx / n - 150, my = sy / n - 150;
        // dirección cardinal hacia el mar: costa y muelles rectos
        const dx = Math.abs(mx) >= Math.abs(my) ? Math.sign(mx) : 0, dy = dx ? 0 : Math.sign(my);
        const Sx = 150 + dx * 118, Sy = 150 + dy * 118;          // punto de la orilla
        haciaMar = { dx, dy, px: -dy, py: dx, Sx, Sy };
        CX = Sx - dx * 30; CY = Sy - dy * 30;                     // plaza del pueblo
        // dar forma a la costa: agua del lado del mar, playa en la orilla, tierra firme detrás
        disco(Sx, Sy, 125, (i, j, d) => {
          const pl = (i - Sx) * dx + (j - Sy) * dy + (fbm(i / 14, j / 14, 303) - 0.5) * (d > 60 ? 14 : 6);
          const v = get(i, j), k = j * N + i;
          if (pl > 1.5) { if (v !== L.MUELLE) set(i, j, pl > 26 ? L.AGUA_P : pl > 10 ? L.AGUA : L.AGUA_B); }
          else if (pl > -2.5) set(i, j, L.ARENA);
          else if (L_AGUA.has(v) && map.mar[k]) set(i, j, pl > -9 ? L.ARENA : L.HIERBA);
          else if (v === L.ARENA && pl < -12) set(i, j, L.HIERBA);
        });
      }
    }
    map.centro = [CX, CY];
    // punto, en coordenadas del puerto: a = hacia el mar desde la orilla, p = a lo largo de la costa
    const AP = (a, p) => [Math.round(haciaMar.Sx + haciaMar.dx * a + haciaMar.px * p), Math.round(haciaMar.Sy + haciaMar.dy * a + haciaMar.py * p)];
    const rectAP = (a0, a1, p0, p1) => {
      const [x0, y0] = AP(a0, p0), [x1, y1] = AP(a1 - 1, p1 - 1);
      return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 };
    };
    const pintarAP = (a0, a1, p0, p1, cod) => { const r = rectAP(a0, a1, p0, p1); for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) set(i, j, cod); };
    if (haciaMar) map.orilla = AP(-14, 0);
    const discoC = (rad, fn) => disco(CX, CY, rad, fn);
    const despejarC = (rad) => discoC(rad, (i, j) => {
      const v = get(i, j);
      if ([L.ARBOL, L.PINO, L.ARBUSTO, L.ROCA, L.PENA, L.SUELO_B, L.NIEVE, L.JUNCO, L.PANTANO].includes(v)) set(i, j, L.HIERBA);
    });
    // camino desde el centro de la casilla (donde llegan las rutas) hasta la plaza y el puerto
    const caminoA = (x0, y0, x1, y1) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 0; k <= n; k++) {
        const x = Math.round(x0 + (x1 - x0) * k / n), y = Math.round(y0 + (y1 - y0) * k / n);
        for (let w = -1; w <= 1; w++) for (let u = -1; u <= 1; u++) { const v = get(x + w, y + u); if (!L_AGUA.has(v) && v !== L.MUELLE && v !== L.PUENTE) set(x + w, y + u, L.CAMINO); }
      }
    };
    // el puerto: paseo de madera, muelles, barcas y los edificios del muelle
    const puerto = (muellesN, largo, edificiosPuerto) => {
      if (!haciaMar) return;
      const sep = 14, ext = (muellesN - 1) * sep / 2 + 8;
      pintarAP(-3, 0, -ext, ext + 1, L.MUELLE);                        // paseo a lo largo de la orilla
      for (let q = 0; q < muellesN; q++) {
        const p = Math.round(-((muellesN - 1) * sep) / 2 + q * sep);
        pintarAP(-1, largo, p - 1, p + 2, L.MUELLE);                    // muelle de 3 de ancho
        if (q % 2 === 0) pintarAP(largo - 4, largo, p - 3, p + 4, L.MUELLE);   // cabeza en T
        const [bx, by] = AP(Math.round(largo * 0.55), p + (q % 2 ? -4 : 4));
        map.props.push({ t: 'barca', x: bx, y: by });
      }
      caminoA(150, 150, CX, CY);
      caminoA(CX, CY, ...AP(-4, 0));
      (edificiosPuerto || []).forEach(([nombre, tipo, techo, a0, a1, p0, p1]) => {
        const r = rectAP(a0, a1, p0, p1);
        for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) set(i, j, L.TIERRA);
        edif(nombre, tipo, r.x, r.y, r.w, r.h, techo);
      });
    };
    if (t === 'grieta') {
      // la grieta de "La Grieta del Bastión Olvidado": una hendidura en el hielo de la montaña
      const pts = []; let gx = 70, gy = 120 + R() * 40, ang = 0.15;
      for (let k = 0; k < 170; k++) { pts.push([gx, gy]); ang += (R() - 0.5) * 0.35; ang = Math.max(-0.5, Math.min(0.6, ang)); gx += Math.cos(ang) * 1; gy += Math.sin(ang) * 1; }
      pts.forEach(([px, py], k) => {
        const anch = 1.5 + 3.5 * Math.sin(Math.PI * k / pts.length) + (fbm(k / 9, 3, 201) - 0.5) * 2;
        disco(px, py, anch + 3, (i, j, d) => {
          if (d <= anch) set(i, j, L.GRIETA);
          else { const v = get(i, j); if (v !== L.GRIETA) set(i, j, (hash(i, j, 9) < 0.35) ? L.ROCA : L.NIEVE); }
        });
      });
      // acceso despejado: nieve firme alrededor y sendero hacia la salida del elevador
      disco(150, 150, 70, (i, j) => { const v = get(i, j); if (v === L.PENA && hash(i, j, 5) < 0.75) set(i, j, L.NIEVE); });
      const mid = pts[Math.floor(pts.length / 2)];
      map.centro = [Math.round(mid[0]), Math.round(mid[1])];
      map.props.push({ t: 'epopeya', x: Math.round(mid[0]), y: Math.round(mid[1]) - 9, nombre: 'Epopeya: La Grieta del Bastión Olvidado' });
      // la losa con el martillo en llamas (salida del elevador de la sala 8), a pocos pasos del sendero
      let best = null;
      for (let j = 0; j < N; j += 3) for (let i = 0; i < N; i += 3) if (get(i, j) === L.CAMINO) { const d = Math.hypot(i - mid[0], j - mid[1]); if (d > 40 && (!best || d < best[0])) best = [d, i, j]; }
      const lx = best ? best[1] + 6 : Math.round(mid[0] + 60), ly = best ? best[2] - 6 : Math.round(mid[1] - 40);
      disco(lx, ly, 4, (i, j) => set(i, j, L.ROCA));
      disco(lx, ly, 2, (i, j) => set(i, j, L.PATIO));
      map.props.push({ t: 'losa', x: lx, y: ly, nombre: 'Losa del martillo en llamas (salida secreta del bastión)' });
      return;
    }
    if (t === 'town' || t === 'port' || t === 'village') {
      const grande = t !== 'village';
      if (haciaMar) puerto(grande ? 4 : 2, grande ? 20 : 13, grande
        ? [['Lonja del puerto', 'mercado', '#4E6A7A', -15, -5, -16, -3], ['Capitanía del puerto', 'capitania', '#3F5E7A', -15, -5, 3, 13],
           ['Almacén del puerto', 'almacen', '#7A6048', -16, -5, -34, -20], ['Astillero', 'astillero', '#6B4F33', -16, -5, 19, 33]]
        : [['Cobertizo de pesca', 'almacen', '#7A6048', -12, -5, -12, -3], ['Casa del barquero', 'capitania', '#3F5E7A', -12, -5, 3, 10]]);
      const rad = grande ? 70 : 42;
      despejarC(rad + 6);
      if (grande) {
        for (let j = CY - 7; j < CY + 7; j++) for (let i = CX - 10; i < CX + 10; i++) { const v = get(i, j); if (v !== L.AGUA && v !== L.AGUA_P && v !== L.AGUA_B) set(i, j, L.PLAZA); }
        map.props.push({ t: 'pozo', x: CX, y: CY });
      }
      const nombres = grande
        ? [['Posada', 'posada', '#A8452E'], ['Herrería', 'herreria', '#5A4A40'], ['Tienda general', 'mercado', '#4E6A7A'], ['Templo menor', 'templo', '#C9A24A'], ['Casa del alcalde', 'casa', '#6A3E3E']]
        : [['Taberna', 'taberna', '#8E3B2A'], ['Tienda del pueblo', 'mercado', '#4E6A7A']];
      // celdas de camino cerca del centro: las casas se alinean con los caminos
      const viaC = [];
      for (let j = CY - rad; j <= CY + rad; j++) for (let i = CX - rad; i <= CX + rad; i++) {
        if (get(i, j) === L.CAMINO && Math.hypot(i - CX, j - CY) < rad) viaC.push([i, j]);
      }
      let puestas = 0, intentos = 0;
      const total = grande ? 46 : 16;
      while (puestas < total && intentos < 6000) {
        intentos++;
        const w = 5 + Math.floor(R() * 4), h = 4 + Math.floor(R() * 4);
        let x, y;
        if (viaC.length && R() < 0.65) {
          const [vx, vy] = viaC[Math.floor(R() * viaC.length)];
          const lado = R() < 0.5 ? -1 : 1;
          if (R() < 0.5) { x = vx + (lado > 0 ? 3 : -3 - w); y = vy - (h >> 1); }
          else { x = vx - (w >> 1); y = vy + (lado > 0 ? 3 : -3 - h); }
        } else {
          const a = R() * Math.PI * 2, d = (grande ? 12 : 6) + Math.pow(R(), 1.5) * rad * 0.8;
          x = Math.round(CX + Math.cos(a) * d - w / 2); y = Math.round(CY + Math.sin(a) * d - h / 2);
        }
        if (!libre(x, y, w, h)) continue;
        const nm = puestas < nombres.length ? nombres[puestas] : ['Casa', 'casa', null];
        edif(nm[0], nm[1], x, y, w, h, nm[2]);
        // corral o huerto pegado a algunas casas
        if (nm[1] === 'casa' && R() < 0.35) {
          const fx = x + w + 1, fy = y;
          for (let j = fy; j < fy + h; j++) for (let i = fx; i < fx + 4; i++) if (get(i, j) === L.HIERBA) set(i, j, R() < 0.25 ? L.ARBUSTO : L.CULTIVO);
        }
        puestas++;
      }
      // senderos de tierra entre las casas y la plaza
      map.edificios.forEach(b => {
        if (R() < 0.6) return;
        let [px, py] = [b.x + (b.w >> 1), b.y + b.h];
        for (let k = 0; k < 40; k++) {
          const v = get(px, py);
          if (v === L.CAMINO || v === L.PLAZA) break;
          if (v === L.HIERBA || v === L.FLORES || v === L.ARBUSTO) set(px, py, L.TIERRA);
          if (Math.abs(px - CX) > Math.abs(py - CY)) px += px > CX ? -1 : 1; else py += py > CY ? -1 : 1;
        }
      });
      // huertos alrededor
      discoC(rad + 14, (i, j, d) => { if (d > rad && get(i, j) === L.HIERBA && fbm(i / 7, j / 7, 91) > 0.62) set(i, j, L.CULTIVO); });
    } else if (t === 'fort') {
      despejar(40);
      const x0 = 128, y0 = 128, s = 44;
      for (let j = y0; j < y0 + s; j++) for (let i = x0; i < x0 + s; i++) {
        const borde = i < x0 + 2 || j < y0 + 2 || i >= x0 + s - 2 || j >= y0 + s - 2;
        set(i, j, borde ? L.MURALLA : L.PATIO);
      }
      for (let i = 147; i < 153; i++) { set(i, y0 + s - 1, L.PUERTA); set(i, y0 + s - 2, L.PUERTA); }
      [[x0, y0], [x0 + s, y0], [x0, y0 + s], [x0 + s, y0 + s]].forEach(p => map.props.push({ t: 'torre', x: p[0], y: p[1], grande: true }));
      edif('Torre del homenaje', 'cuartel', 140, 134, 20, 14, '#6E6A72');
      edif('Barracones', 'cuartel', 134, 152, 14, 9, '#7A6048');
      edif('Armería del fuerte', 'armeria', 154, 152, 12, 9, '#6A3E3E');
    } else if (t === 'ruin' || t === 'temple') {
      despejar(30);
      const x0 = 132, y0 = 136, w = 36, h = 28;
      for (let j = y0; j < y0 + h; j++) for (let i = x0; i < x0 + w; i++) {
        const borde = i < x0 + 2 || j < y0 + 2 || i >= x0 + w - 2 || j >= y0 + h - 2;
        if (borde) set(i, j, R() < 0.68 ? L.MURALLA : L.ROCA);
        else set(i, j, t === 'temple' ? (R() < 0.4 ? L.AGUA_B : L.PATIO) : (R() < 0.08 ? L.ROCA : L.PATIO));
      }
      map.props.push({ t: t === 'temple' ? 'estatua' : 'escombros', x: 150, y: 150 });
      if (t === 'ruin') map.props.push({ t: 'entrada', x: 150, y: 146, nombre: 'Entrada a la mazmorra' });
    } else if (t === 'mine' || t === 'cave') {
      disco(150, 150, 22, (i, j, d) => { if (d > 8) set(i, j, R() < 0.8 ? L.PENA : L.ROCA); else set(i, j, L.TIERRA); });
      for (let j = 150; j < 175; j++) for (let i = 147; i < 153; i++) set(i, j, L.TIERRA);
      map.props.push({ t: 'entrada', x: 150, y: 150, nombre: t === 'mine' ? 'Bocamina' : 'Entrada de la cueva' });
    } else if (t === 'portal' || t === 'stones') {
      despejar(26);
      disco(150, 150, 14, (i, j) => set(i, j, L.HIERBA));
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        set(Math.round(150 + Math.cos(a) * 11), Math.round(150 + Math.sin(a) * 11), L.ROCA);
      }
      map.props.push({ t: t === 'portal' ? 'portal' : 'menhir', x: 150, y: 150, nombre: lugar.nombre });
    } else if (t === 'tower' || t === 'light') {
      if (haciaMar && t === 'light') { [CX, CY] = AP(-9, -16); map.centro = [CX, CY]; }
      despejarC(14);
      edif(lugar.nombre, 'torre', CX - 5, CY - 5, 10, 10, '#6E6A72');
      if (t === 'light') { map.props.push({ t: 'faro', x: CX, y: CY }); puerto(1, 12, []); }
    }
  }

  // ---------- caminos (Dijkstra limitado) ----------
  function alcance(costoFn, sx, sy, presupuesto) {
    const res = new Map();
    const key = (x, y) => x + ',' + y;
    res.set(key(sx, sy), { c: 0, px: null, py: null });
    const pq = [[0, sx, sy]];
    const vec = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (pq.length) {
      let bi = 0;
      for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[bi][0]) bi = i;
      const [c, x, y] = pq.splice(bi, 1)[0];
      if (c > res.get(key(x, y)).c) continue;
      for (const [dx, dy] of vec) {
        const nx = x + dx, ny = y + dy;
        const k = costoFn(nx, ny);
        if (!(k < Infinity)) continue;
        const nc = c + k * (dx && dy ? 1.5 : 1);
        if (nc > presupuesto + 1e-9) continue;
        const kk = key(nx, ny);
        const prev = res.get(kk);
        if (!prev || nc < prev.c) { res.set(kk, { c: nc, px: x, py: y }); pq.push([nc, nx, ny]); }
      }
    }
    return res;
  }
  function rutaHasta(mapaAlcance, x, y) {
    const out = [];
    let k = x + ',' + y, cur = mapaAlcance.get(k);
    if (!cur) return null;
    while (cur) { out.push([x, y]); if (cur.px === null) break; x = cur.px; y = cur.py; cur = mapaAlcance.get(x + ',' + y); }
    return out.reverse();
  }

  return { ESCALA, Z, Z_NOMBRE, Z_COSTO, CAPA, L, L_NOMBRE, L_COSTO, hash, vnoise, fbm, rng, Region, generarLocal, recortar, parteDelLugar, alcance, rutaHasta, Z_AGUA, L_AGUA };
});
