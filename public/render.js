/* render.js · dibuja zonas y mapas locales en canvas, con zoom, arrastre táctil y caché por bloques */
(function () {
  'use strict';
  const M = window.NexoMundo;
  const { Z, L, hash } = M;
  const INK = '#3B2A1A';

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  // ================= VISTA GENÉRICA =================
  function Vista(canvas, opciones) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.o = opciones; // { w, h, chunk, drawCells(ctx,x0,y0,x1,y1,s), overlay(ctx,vista), onTap(x,y,ev), minS, maxS }
    this.cam = { x: 0, y: 0, s: opciones.s || 24 };
    this.cache = new Map(); this.cacheS = 0; this.dirty = true;
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.gesto = false;
    this._bind();
    this.resize();
  }
  Vista.prototype.resize = function () {
    const r = this.c.getBoundingClientRect();
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
    this.c.width = Math.round(this.W * this.dpr); this.c.height = Math.round(this.H * this.dpr);
    this.pedir();
  };
  Vista.prototype.limpiarCache = function () { this.cache.clear(); this.pedir(); };
  Vista.prototype.pedir = function () {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); });
  };
  Vista.prototype.limitar = function () {
    const o = this.o, s = this.cam.s, mw = this.W / s, mh = this.H / s, m = 0.35;
    this.cam.x = Math.max(-mw * m, Math.min(o.w - mw * (1 - m), this.cam.x));
    this.cam.y = Math.max(-mh * m, Math.min(o.h - mh * (1 - m), this.cam.y));
  };
  Vista.prototype.centrar = function (x, y) { this.cam.x = x - this.W / this.cam.s / 2; this.cam.y = y - this.H / this.cam.s / 2; this.pedir(); };
  Vista.prototype.aCelda = function (px, py) { return { x: Math.floor(this.cam.x + px / this.cam.s), y: Math.floor(this.cam.y + py / this.cam.s) }; };
  Vista.prototype.zoom = function (f, px, py) {
    const o = this.o, s0 = this.cam.s;
    const s1 = Math.max(o.minS || 4, Math.min(o.maxS || 64, s0 * f));
    const wx = this.cam.x + px / s0, wy = this.cam.y + py / s0;
    this.cam.s = s1; this.cam.x = wx - px / s1; this.cam.y = wy - py / s1;
    this.pedir();
  };
  Vista.prototype._chunk = function (cx, cy, sd) {
    const key = cx + ',' + cy;
    let e = this.cache.get(key);
    if (e) { this.cache.delete(key); this.cache.set(key, e); return e; }
    const n = this.o.chunk;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(n * sd); cv.height = Math.ceil(n * sd);
    const g = cv.getContext('2d');
    g.translate(-cx * n * sd, -cy * n * sd);
    this.o.drawCells(g, cx * n - 2, cy * n - 2, cx * n + n + 2, cy * n + n + 2, sd);
    this.cache.set(key, cv);
    while (this.cache.size > (this.o.maxChunks || 40)) this.cache.delete(this.cache.keys().next().value);
    return cv;
  };
  Vista.prototype.draw = function () {
    const ctx = this.ctx, d = this.dpr, s = this.cam.s, o = this.o;
    // cachear a escala cuantizada
    const objetivo = Math.max(2, Math.round(s * d / 2) * 2);
    // durante un gesto se reutilizan los bloques ya dibujados (escalados); al soltar se redibujan nítidos
    if (!this.cacheS || (!this.gesto && objetivo !== this.cacheS)) { this.cache.clear(); this.cacheS = objetivo; }
    const sd = this.cacheS;
    this.limitar();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = o.fondo || '#2B2620';
    ctx.fillRect(0, 0, this.c.width, this.c.height);
    const n = o.chunk, k = (s * d) / sd;
    const x0 = Math.floor(this.cam.x / n), y0 = Math.floor(this.cam.y / n);
    const x1 = Math.floor((this.cam.x + this.W / s) / n), y1 = Math.floor((this.cam.y + this.H / s) / n);
    ctx.imageSmoothingEnabled = true;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cy < 0 || cx * n >= o.w || cy * n >= o.h) continue;
      const cv = this._chunk(cx, cy, sd);
      const px = (cx * n - this.cam.x) * s * d, py = (cy * n - this.cam.y) * s * d;
      ctx.drawImage(cv, Math.floor(px), Math.floor(py), Math.ceil(cv.width * k) + 1, Math.ceil(cv.height * k) + 1);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (o.overlay) o.overlay(ctx, this);
  };
  Vista.prototype._bind = function () {
    const c = this.c, ptrs = new Map();
    let start = null, pinch = null, moved = false;
    c.style.touchAction = 'none';
    const finGesto = () => { clearTimeout(this._fg); this._fg = setTimeout(() => { this.gesto = false; this.pedir(); }, 160); };
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      this.gesto = true; clearTimeout(this._fg);
      ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (ptrs.size === 1) { start = { x: e.offsetX, y: e.offsetY, cx: this.cam.x, cy: this.cam.y, t: Date.now() }; moved = false; }
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.cam.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        moved = true;
      }
    });
    c.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (ptrs.size === 2 && pinch) {
        const [a, b] = [...ptrs.values()];
        const dd = Math.hypot(a.x - b.x, a.y - b.y);
        const target = pinch.s * dd / pinch.d;
        this.zoom(target / this.cam.s, (a.x + b.x) / 2, (a.y + b.y) / 2);
      } else if (ptrs.size === 1 && start) {
        const dx = e.offsetX - start.x, dy = e.offsetY - start.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
        if (moved) { this.cam.x = start.cx - dx / this.cam.s; this.cam.y = start.cy - dy / this.cam.s; this.pedir(); }
      }
    });
    const up = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size === 1) { const p = [...ptrs.values()][0]; start = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, t: Date.now() }; }
      if (ptrs.size === 0) {
        finGesto();
        if (!moved && start && Date.now() - start.t < 500 && this.o.onTap) {
          const cel = this.aCelda(e.offsetX, e.offsetY);
          this.o.onTap(cel.x, cel.y, e);
        }
        start = null;
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.gesto = true; finGesto(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY); }, { passive: false });
    window.addEventListener('resize', () => this.resize());
  };

  // ================= ZONA (casillas de 450 m) =================
  const ZCOL = ['#6E97A6', '#84A9B5', '#A9C8C9', '#E6D6A2', '#C9CF8E', '#DCC77F', '#A9BE82', '#8DA66E', '#C9BF8A', '#C2AC84', '#E9EBEF', '#A9B88A', '#8FB6C2'];
  const AGUA_Z = new Set([Z.MAR_P, Z.MAR, Z.BAJAS, Z.LAGO]);

  function arbolZ(g, x, y, r, col, dark) {
    g.fillStyle = 'rgba(40,30,15,.25)'; g.beginPath(); g.ellipse(x + r * .25, y + r * .9, r * .9, r * .35, 0, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = dark; g.beginPath(); g.arc(x + r * .3, y + r * .25, r * .62, 0, 7); g.fill();
    g.strokeStyle = 'rgba(40,30,15,.55)'; g.lineWidth = Math.max(.6, r * .14); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  }
  function pinoZ(g, x, y, h, col) {
    g.fillStyle = 'rgba(40,30,15,.22)'; g.beginPath(); g.ellipse(x + h * .2, y + h * .05, h * .35, h * .12, 0, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.moveTo(x - h * .32, y); g.lineTo(x, y - h); g.lineTo(x + h * .32, y); g.closePath(); g.fill();
    g.fillStyle = 'rgba(30,50,25,.35)'; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + h * .32, y); g.lineTo(x + h * .04, y); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(40,30,15,.55)'; g.lineWidth = Math.max(.6, h * .06); g.beginPath(); g.moveTo(x - h * .32, y); g.lineTo(x, y - h); g.lineTo(x + h * .32, y); g.stroke();
  }
  function montanaZ(g, x, y, s, alto, nieve) {
    const w = s * 0.62, h = s * alto;
    g.fillStyle = '#E9DDBE'; g.beginPath(); g.moveTo(x - w, y); g.lineTo(x - w * .1, y - h); g.lineTo(x + w, y); g.closePath(); g.fill();
    g.fillStyle = '#A88F68'; g.beginPath(); g.moveTo(x - w * .1, y - h); g.lineTo(x + w, y); g.lineTo(x + w * .05, y); g.closePath(); g.fill();
    if (nieve) { g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(x - w * .35, y - h * .62); g.lineTo(x - w * .1, y - h); g.lineTo(x + w * .3, y - h * .6); g.lineTo(x, y - h * .68); g.closePath(); g.fill(); }
    g.strokeStyle = INK; g.lineWidth = Math.max(.7, s * .045); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(x - w, y); g.lineTo(x - w * .1, y - h); g.lineTo(x + w, y); g.stroke();
  }

  function cajas(lineas) {
    return (lineas || []).map(l => {
      const p = l.pts || l; let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      p.forEach(q => { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); });
      return { l, a, b, c, d };
    });
  }
  // Dibuja solo la zona que empieza en (OX, OY), de 100 x 100 casillas
  function dibujarZona(region, extras, OX, OY, TAM) {
    OX = OX || 0; OY = OY || 0; TAM = TAM || Math.max(region.w, region.h);
    const v = region.meta.vectores || {};
    const cr = cajas(v.rios), cc = cajas(v.caminos), cs = cajas(v.senderos);
    return function (g, rx0, ry0, rx1, ry1, s) {
      g.save(); g.translate(-OX * s, -OY * s);
      const x0 = Math.max(OX, rx0 + OX), y0 = Math.max(OY, ry0 + OY), x1 = Math.min(OX + TAM, region.w, rx1 + OX), y1 = Math.min(OY + TAM, region.h, ry1 + OY);
      inner(g, x0, y0, x1, y1, s);
      g.restore();
    };
    function inner(g, x0, y0, x1, y1, s) {
      // 1) suelo
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const t = region.t(x, y), h = hash(x, y, 3);
        g.fillStyle = shade(ZCOL[t], (h - 0.5) * 0.08);
        g.fillRect(x * s, y * s, s + 0.6, s + 0.6);
      }
      // 2) detalle y costa
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const t = region.t(x, y), h = hash(x, y, 5), X = x * s, Y = y * s;
        if (AGUA_Z.has(t)) {
          if (h < 0.18 && s > 10) { g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = Math.max(.7, s * .05); g.beginPath(); g.moveTo(X + s * .2, Y + s * .55); g.quadraticCurveTo(X + s * .35, Y + s * .35, X + s * .5, Y + s * .55); g.quadraticCurveTo(X + s * .65, Y + s * .75, X + s * .8, Y + s * .55); g.stroke(); }
          continue;
        }
        // orilla
        g.strokeStyle = INK; g.lineWidth = Math.max(1, s * .07);
        if (AGUA_Z.has(region.t(x, y - 1))) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + s, Y); g.stroke(); }
        if (AGUA_Z.has(region.t(x, y + 1))) { g.beginPath(); g.moveTo(X, Y + s); g.lineTo(X + s, Y + s); g.stroke(); }
        if (AGUA_Z.has(region.t(x - 1, y))) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X, Y + s); g.stroke(); }
        if (AGUA_Z.has(region.t(x + 1, y))) { g.beginPath(); g.moveTo(X + s, Y); g.lineTo(X + s, Y + s); g.stroke(); }
        if (t === Z.LLANURA && h < 0.35 && s > 12) {
          g.strokeStyle = 'rgba(90,100,50,.55)'; g.lineWidth = Math.max(.6, s * .04);
          const px = X + s * (0.2 + hash(x, y, 9) * .6), py = Y + s * (0.3 + hash(x, y, 10) * .5);
          g.beginPath(); g.moveTo(px - s * .08, py); g.lineTo(px - s * .05, py - s * .14); g.moveTo(px, py); g.lineTo(px, py - s * .17); g.moveTo(px + s * .08, py); g.lineTo(px + s * .05, py - s * .14); g.stroke();
        } else if (t === Z.CULTIVOS) {
          g.strokeStyle = 'rgba(150,120,60,.55)'; g.lineWidth = Math.max(.6, s * .05);
          const dir = hash(Math.floor(x / 3), Math.floor(y / 3), 12) < 0.5;
          g.beginPath();
          for (let k = 1; k < 4; k++) { if (dir) { g.moveTo(X, Y + k * s / 4); g.lineTo(X + s, Y + k * s / 4); } else { g.moveTo(X + k * s / 4, Y); g.lineTo(X + k * s / 4, Y + s); } }
          g.stroke();
        } else if (t === Z.COLINAS) {
          if (h < 0.55) {
            const px = X + s * .5, py = Y + s * .75;
            g.fillStyle = '#DCCFA0'; g.beginPath(); g.moveTo(px - s * .42, py); g.quadraticCurveTo(px, py - s * .6, px + s * .42, py); g.closePath(); g.fill();
            g.fillStyle = 'rgba(140,115,70,.5)'; g.beginPath(); g.moveTo(px + s * .05, py - s * .3); g.quadraticCurveTo(px + s * .3, py - s * .2, px + s * .42, py); g.lineTo(px + s * .1, py); g.closePath(); g.fill();
            g.strokeStyle = INK; g.lineWidth = Math.max(.7, s * .05); g.beginPath(); g.moveTo(px - s * .42, py); g.quadraticCurveTo(px, py - s * .6, px + s * .42, py); g.stroke();
          }
        } else if (t === Z.PANTANO) {
          g.strokeStyle = 'rgba(70,90,50,.75)'; g.lineWidth = Math.max(.6, s * .05);
          const px = X + s * .5, py = Y + s * .7;
          g.beginPath(); g.moveTo(px - s * .15, py); g.lineTo(px - s * .1, py - s * .25); g.moveTo(px, py); g.lineTo(px, py - s * .3); g.moveTo(px + s * .15, py); g.lineTo(px + s * .1, py - s * .25); g.stroke();
          if (h < 0.3) { g.fillStyle = 'rgba(120,170,190,.7)'; g.beginPath(); g.ellipse(X + s * .3, Y + s * .3, s * .18, s * .08, 0, 0, 7); g.fill(); }
        }
      }
      // 3) ríos y caminos (vectores), solo los que tocan este bloque
      g.lineCap = 'round'; g.lineJoin = 'round';
      const toca = k => k.c >= x0 - 1 && k.a <= x1 + 1 && k.d >= y0 - 1 && k.b <= y1 + 1;
      g.save(); g.beginPath(); g.rect(x0 * s, y0 * s, (x1 - x0) * s, (y1 - y0) * s); g.clip();
      cr.filter(toca).map(k => k.l).forEach(r => {
        g.strokeStyle = '#5E8FA8'; g.lineWidth = Math.max(2, s * (r.ancho >= 16 ? 0.26 : r.ancho >= 10 ? 0.19 : 0.12));
        g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.stroke();
      });
      g.setLineDash([Math.max(3, s * .3), Math.max(2, s * .2)]);
      cc.filter(toca).map(k => k.l).forEach(p => { g.strokeStyle = '#7A5A33'; g.lineWidth = Math.max(1.5, s * .09); g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0] * s, q[1] * s) : g.moveTo(q[0] * s, q[1] * s)); g.stroke(); });
      g.setLineDash([Math.max(1, s * .06), Math.max(2, s * .18)]);
      cs.filter(toca).map(k => k.l).forEach(p => { g.strokeStyle = '#7A5A33'; g.lineWidth = Math.max(1, s * .06); g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0] * s, q[1] * s) : g.moveTo(q[0] * s, q[1] * s)); g.stroke(); });
      g.setLineDash([]);
      g.restore();
      // 4) árboles y montañas (por filas, para que se encimen bien)
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const t = region.t(x, y), X = x * s, Y = y * s;
        if (t === Z.BOSQUE || t === Z.BOSQUE_D) {
          const dens = t === Z.BOSQUE_D ? 4 : 3;
          for (let k = 0; k < dens; k++) {
            const px = X + s * (0.15 + hash(x, y, 20 + k) * .7), py = Y + s * (0.2 + hash(x, y, 30 + k) * .7);
            if (hash(x, y, 40 + k) < (t === Z.BOSQUE_D ? 0.45 : 0.3)) pinoZ(g, px, py + s * .15, s * .5, t === Z.BOSQUE_D ? '#5E7A4E' : '#6F8C5A');
            else arbolZ(g, px, py, s * .2, t === Z.BOSQUE_D ? '#6E8C55' : '#88A66A', t === Z.BOSQUE_D ? '#56713F' : '#6E8C52');
          }
        } else if (t === Z.MONTANA || t === Z.NIEVE) {
          const hh = hash(x, y, 50);
          if (hh < 0.75) montanaZ(g, X + s * (0.35 + hash(x, y, 51) * .3), Y + s * .95, s, t === Z.NIEVE ? 1.45 : 1.1 + hh * .3, t === Z.NIEVE);
        }
      }
      if (extras) extras(g, x0, y0, x1, y1, s);
    }
  }

  // iconos de lugares (zona)
  function iconoLugar(g, tipo, x, y, s) {
    g.save(); g.translate(x, y); const k = s / 30; g.scale(k, k);
    g.lineWidth = 1.8; g.strokeStyle = INK; g.lineJoin = 'round';
    const F = '#F3E8CB';
    const box = (a, b, c, d) => { g.fillStyle = F; g.fillRect(a, b, c, d); g.strokeRect(a, b, c, d); };
    if (tipo === 'castle') {
      box(-16, -12, 32, 18); box(-22, -24, 10, 30); box(12, -24, 10, 30); box(-5, -32, 10, 20);
      g.fillStyle = '#9A2A1A'; g.beginPath(); g.moveTo(0, -32); g.lineTo(0, -44); g.lineTo(10, -40); g.lineTo(0, -36); g.fill(); g.stroke();
      g.fillStyle = INK; g.fillRect(-4, -2, 8, 8);
    } else if (tipo === 'town' || tipo === 'port' || tipo === 'village') {
      g.fillStyle = F; g.beginPath(); g.moveTo(-14, 7); g.lineTo(-14, -6); g.lineTo(-6, -14); g.lineTo(2, -6); g.lineTo(2, 7); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, 7); g.lineTo(0, -2); g.lineTo(7, -9); g.lineTo(14, -2); g.lineTo(14, 7); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#9A2A1A'; g.beginPath(); g.moveTo(-12, -8); g.lineTo(-6, -14); g.lineTo(0, -8); g.fill();
    } else if (tipo === 'fort') {
      g.fillStyle = F; g.beginPath(); g.moveTo(-16, 8); g.lineTo(-16, -12); g.lineTo(-10, -12); g.lineTo(-10, -8); g.lineTo(-4, -8); g.lineTo(-4, -12); g.lineTo(4, -12); g.lineTo(4, -8); g.lineTo(10, -8); g.lineTo(10, -12); g.lineTo(16, -12); g.lineTo(16, 8); g.closePath(); g.fill(); g.stroke();
    } else if (tipo === 'ruin' || tipo === 'temple') {
      g.fillStyle = '#D9C79C'; g.beginPath(); g.moveTo(-11, 9); g.lineTo(-11, -16); g.lineTo(-5, -21); g.lineTo(0, -14); g.lineTo(5, -23); g.lineTo(11, -17); g.lineTo(11, 9); g.closePath(); g.fill(); g.stroke();
    } else if (tipo === 'mine' || tipo === 'cave') {
      g.fillStyle = '#B49D74'; g.beginPath(); g.moveTo(-16, 8); g.quadraticCurveTo(-10, -16, 0, -18); g.quadraticCurveTo(12, -16, 16, 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.moveTo(-7, 8); g.quadraticCurveTo(-6, -6, 0, -7); g.quadraticCurveTo(6, -6, 7, 8); g.fill();
    } else if (tipo === 'portal') {
      g.fillStyle = '#E9DEF3'; g.strokeStyle = '#5B3A86'; g.lineWidth = 2.6; g.beginPath(); g.arc(0, 0, 16, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.arc(0, 0, 9, 0, 5); g.stroke();
    } else if (tipo === 'grieta') {
      g.fillStyle = '#F1F3F6'; g.beginPath(); g.moveTo(-18, 8); g.lineTo(-6, -16); g.lineTo(2, -8); g.lineTo(8, -18); g.lineTo(18, 8); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#1C1820'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(-12, 6); g.lineTo(-4, -2); g.lineTo(0, 3); g.lineTo(6, -6); g.lineTo(12, 4); g.stroke();
      g.fillStyle = '#5B3A86'; g.beginPath(); g.arc(14, -14, 5, 0, 7); g.fill();
    } else if (tipo === 'stones') {
      g.fillStyle = '#CFC2A0'; [-12, -4, 4, 12].forEach((a, i) => { g.fillRect(a - 2, -10 + (i % 2) * 3, 5, 14); g.strokeRect(a - 2, -10 + (i % 2) * 3, 5, 14); });
    } else {
      box(-6, -16, 12, 24); g.fillStyle = '#9A2A1A'; g.beginPath(); g.moveTo(-8, -16); g.lineTo(0, -26); g.lineTo(8, -16); g.closePath(); g.fill(); g.stroke();
    }
    g.restore();
  }

  // ================= LOCAL (casillas de 1.5 m) =================
  const LCOL = {};
  LCOL[L.AGUA_P] = '#4F86A0'; LCOL[L.AGUA] = '#6FA6B8'; LCOL[L.AGUA_B] = '#8EC0C9'; LCOL[L.HIERBA] = '#9DBB6B'; LCOL[L.TIERRA] = '#B99A6B';
  LCOL[L.CALLE] = '#A9A196'; LCOL[L.PLAZA] = '#CFC3A8'; LCOL[L.MURALLA] = '#8C8580'; LCOL[L.EDIF] = '#5A4A3A'; LCOL[L.ARBOL] = '#94B266';
  LCOL[L.ARBUSTO] = '#9DBB6B'; LCOL[L.FLORES] = '#A3BF70'; LCOL[L.ROCA] = '#9DBB6B'; LCOL[L.ARENA] = '#E3D19D'; LCOL[L.MUELLE] = '#8A6A44';
  LCOL[L.PUENTE] = '#9A7A4E'; LCOL[L.CULTIVO] = '#CDB767'; LCOL[L.NIEVE] = '#F1F3F6'; LCOL[L.PENA] = '#8E867C'; LCOL[L.PANTANO] = '#8FA270';
  LCOL[L.PUERTA] = '#6B4A2A'; LCOL[L.PATIO] = '#BDB5A4'; LCOL[L.SUELO_B] = '#7F9A5A'; LCOL[L.PINO] = '#7F9A5A'; LCOL[L.JUNCO] = '#8FA270';
  LCOL[L.CAMINO] = '#AD8D5F'; LCOL[L.GRIETA] = '#1C1820';

  function dibujarLocal(mapa) {
    const N = mapa.w, H = mapa.h, C = mapa.codigos, ox = mapa.ox || 0, oy = mapa.oy || 0;
    const get = (x, y) => (x >= 0 && y >= 0 && x < N && y < H) ? C[y * N + x] : -1;
    const isW = v => v === L.AGUA || v === L.AGUA_P || v === L.AGUA_B;
    return function (g, x0, y0, x1, y1, s) {
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(N, x1); y1 = Math.min(H, y1);
      // suelo
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = C[y * N + x], h = hash(x + ox, y + oy, 3), X = x * s, Y = y * s;
        const parche = (v === L.HIERBA || v === L.SUELO_B || v === L.FLORES || v === L.CULTIVO || v === L.ARENA || v === L.NIEVE || v === L.TIERRA) ? (M.fbm((x + ox) / 14, (y + oy) / 14, 77, 2) - 0.5) * 0.22 : 0;
        g.fillStyle = shade(LCOL[v] || '#9DBB6B', (h - 0.5) * 0.07 + parche);
        g.fillRect(X, Y, s + 0.6, s + 0.6);
        if (s < 7) continue;
        switch (v) {
          case L.CALLE: {
            g.strokeStyle = 'rgba(70,60,50,.28)'; g.lineWidth = Math.max(.5, s * .05);
            const off = (y % 2) * s * .5;
            g.beginPath(); g.moveTo(X, Y + s * .5); g.lineTo(X + s, Y + s * .5); g.moveTo(X + off, Y); g.lineTo(X + off, Y + s * .5); g.moveTo(X + (off + s * .5) % s, Y + s * .5); g.lineTo(X + (off + s * .5) % s, Y + s); g.stroke();
            break;
          }
          case L.PLAZA: case L.PATIO:
            g.strokeStyle = 'rgba(90,80,60,.22)'; g.lineWidth = Math.max(.5, s * .04); g.strokeRect(X + .5, Y + .5, s - 1, s - 1); break;
          case L.MURALLA: {
            g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(X, Y + s * .5, s, s * .5);
            g.strokeStyle = 'rgba(50,45,40,.55)'; g.lineWidth = Math.max(.6, s * .06);
            g.strokeRect(X + s * .05, Y + s * .05, s * .9, s * .42); g.strokeRect(X + s * .05 + (x % 2) * s * .2, Y + s * .52, s * .7, s * .42);
            break;
          }
          case L.HIERBA: case L.SUELO_B:
            if (h < 0.22) { g.strokeStyle = v === L.HIERBA ? 'rgba(70,95,40,.5)' : 'rgba(50,70,30,.5)'; g.lineWidth = Math.max(.5, s * .05); const px = X + s * .5, py = Y + s * .7; g.beginPath(); g.moveTo(px - s * .15, py); g.lineTo(px - s * .1, py - s * .25); g.moveTo(px, py); g.lineTo(px, py - s * .3); g.moveTo(px + s * .15, py); g.lineTo(px + s * .1, py - s * .25); g.stroke(); }
            break;
          case L.FLORES: {
            const cols = ['#E8E2F2', '#F2C14E', '#D9667A', '#B48AD9'];
            for (let k = 0; k < 3; k++) { g.fillStyle = cols[Math.floor(hash(x + ox, y + oy, 60 + k) * 4)]; g.beginPath(); g.arc(X + s * (0.2 + hash(x + ox, y + oy, 70 + k) * .6), Y + s * (0.2 + hash(x + ox, y + oy, 80 + k) * .6), s * .1, 0, 7); g.fill(); }
            break;
          }
          case L.CULTIVO:
            g.strokeStyle = 'rgba(130,100,40,.5)'; g.lineWidth = Math.max(.6, s * .08);
            g.beginPath(); g.moveTo(X, Y + s * .3); g.lineTo(X + s, Y + s * .3); g.moveTo(X, Y + s * .75); g.lineTo(X + s, Y + s * .75); g.stroke(); break;
          case L.MUELLE: case L.PUENTE:
            g.strokeStyle = 'rgba(50,35,20,.55)'; g.lineWidth = Math.max(.5, s * .05);
            g.beginPath(); g.moveTo(X, Y + s * .33); g.lineTo(X + s, Y + s * .33); g.moveTo(X, Y + s * .66); g.lineTo(X + s, Y + s * .66); g.stroke(); break;
          case L.AGUA_P: case L.AGUA:
            if (h < 0.08) { g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = Math.max(.6, s * .06); g.beginPath(); g.moveTo(X + s * .15, Y + s * .5); g.quadraticCurveTo(X + s * .35, Y + s * .3, X + s * .5, Y + s * .5); g.quadraticCurveTo(X + s * .7, Y + s * .7, X + s * .85, Y + s * .5); g.stroke(); }
            break;
          case L.PENA:
            g.strokeStyle = 'rgba(40,35,30,.45)'; g.lineWidth = Math.max(.6, s * .06);
            if (h < 0.4) { g.beginPath(); g.moveTo(X + s * .2, Y + s * .2); g.lineTo(X + s * .5, Y + s * .55); g.lineTo(X + s * .45, Y + s * .9); g.stroke(); }
            break;
          case L.PANTANO: case L.JUNCO:
            if (v === L.JUNCO || h < 0.25) { g.strokeStyle = 'rgba(60,80,40,.8)'; g.lineWidth = Math.max(.6, s * .06); const px = X + s * .5, py = Y + s * .85; g.beginPath(); g.moveTo(px - s * .2, py); g.lineTo(px - s * .25, py - s * .55); g.moveTo(px, py); g.lineTo(px, py - s * .7); g.moveTo(px + s * .2, py); g.lineTo(px + s * .25, py - s * .55); g.stroke(); }
            break;
          case L.GRIETA: {
            g.fillStyle = 'rgba(70,90,120,.35)'; g.fillRect(X, Y, s + .6, s * .35);
            const arr = get(x, y - 1), ab = get(x, y + 1);
            if (arr !== L.GRIETA) { g.fillStyle = '#CFE3EC'; g.fillRect(X, Y, s + .6, s * .3); g.fillStyle = 'rgba(90,110,140,.6)'; g.fillRect(X, Y + s * .3, s + .6, s * .3); }
            if (ab !== L.GRIETA) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(X, Y + s * .8, s + .6, s * .2); }
            break;
          }
          case L.CAMINO: {
            const esC = v => v === L.CAMINO || v === L.PUENTE || v === L.CALLE || v === L.PUERTA || v === L.PLAZA;
            g.fillStyle = 'rgba(85,62,34,.38)';
            if (!esC(get(x, y - 1))) g.fillRect(X, Y, s + .6, s * .14);
            if (!esC(get(x, y + 1))) g.fillRect(X, Y + s * .86, s + .6, s * .14);
            if (!esC(get(x - 1, y))) g.fillRect(X, Y, s * .14, s + .6);
            if (!esC(get(x + 1, y))) g.fillRect(X + s * .86, Y, s * .14, s + .6);
            if (h < 0.3) { g.fillStyle = 'rgba(120,90,50,.3)'; g.beginPath(); g.arc(X + s * h * 3, Y + s * .5, s * .08, 0, 7); g.fill(); }
            break;
          }
          case L.PUERTA:
            g.strokeStyle = 'rgba(30,20,10,.6)'; g.lineWidth = Math.max(.6, s * .08); g.beginPath(); g.moveTo(X + s * .5, Y); g.lineTo(X + s * .5, Y + s); g.stroke(); break;
        }
      }
      // relieve: sombreado, curvas de nivel y acantilados
      const A = mapa.alturas;
      if (A && s >= 3) {
        const alt = (x, y) => A[Math.max(0, Math.min(H - 1, y)) * N + Math.max(0, Math.min(N - 1, x))] / 255;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const a = alt(x, y);
          if (a < 0.08) continue;
          const v = C[y * N + x];
          if (v === L.AGUA || v === L.AGUA_P || v === L.AGUA_B) continue;
          const dx = alt(x + 1, y) - alt(x - 1, y), dy = alt(x, y + 1) - alt(x, y - 1);
          const il = (dx + dy) * 9;
          if (il > 0.01) { g.fillStyle = 'rgba(255,250,235,' + Math.min(0.32, il) + ')'; g.fillRect(x * s, y * s, s + .6, s + .6); }
          else if (il < -0.01) { g.fillStyle = 'rgba(40,28,15,' + Math.min(0.42, -il) + ')'; g.fillRect(x * s, y * s, s + .6, s + .6); }
          // curvas de nivel cada 0.06
          const k = Math.floor(a / 0.06);
          g.strokeStyle = 'rgba(90,60,30,.32)'; g.lineWidth = Math.max(.6, s * .06);
          if (Math.floor(alt(x + 1, y) / 0.06) !== k) { g.beginPath(); g.moveTo((x + 1) * s, y * s); g.lineTo((x + 1) * s, (y + 1) * s); g.stroke(); }
          if (Math.floor(alt(x, y + 1) / 0.06) !== k) { g.beginPath(); g.moveTo(x * s, (y + 1) * s); g.lineTo((x + 1) * s, (y + 1) * s); g.stroke(); }
        }
        // peñas con volumen: cara del acantilado hacia el sur y sombra
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          if (C[y * N + x] !== L.PENA) continue;
          const X = x * s, Y = y * s, h = hash(x + ox, y + oy, 13);
          g.fillStyle = 'rgba(255,250,240,.16)'; g.fillRect(X, Y, s * .55, s * .45);
          const abajo = get(x, y + 1), der = get(x + 1, y);
          if (abajo !== L.PENA && abajo >= 0) {
            g.fillStyle = 'rgba(55,45,35,.75)'; g.fillRect(X, Y + s * .55, s + .6, s * .45);
            g.fillStyle = 'rgba(30,20,10,.25)'; g.fillRect(X, Y + s, s + .6, s * .5);
            g.strokeStyle = 'rgba(30,20,10,.55)'; g.lineWidth = Math.max(.6, s * .06);
            g.beginPath(); g.moveTo(X + s * (0.2 + h * .3), Y + s * .55); g.lineTo(X + s * (0.25 + h * .3), Y + s); g.stroke();
          }
          if (der !== L.PENA && der >= 0) { g.fillStyle = 'rgba(55,45,35,.45)'; g.fillRect(X + s * .7, Y, s * .3, s); }
          if (get(x, y - 1) !== L.PENA && get(x, y - 1) >= 0) { g.strokeStyle = 'rgba(255,250,240,.5)'; g.lineWidth = Math.max(.6, s * .08); g.beginPath(); g.moveTo(X, Y + 1); g.lineTo(X + s, Y + 1); g.stroke(); }
        }
      }
      // orillas del agua
      g.strokeStyle = 'rgba(40,60,70,.35)'; g.lineWidth = Math.max(.6, s * .06);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = C[y * N + x];
        if (!isW(v)) continue;
        const X = x * s, Y = y * s;
        if (!isW(get(x, y - 1)) && get(x, y - 1) >= 0) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + s, Y); g.stroke(); }
        if (!isW(get(x - 1, y)) && get(x - 1, y) >= 0) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X, Y + s); g.stroke(); }
      }
      // edificios
      (mapa.edificios || []).forEach(b => {
        if (b.x + b.w < x0 - 1 || b.x > x1 + 1 || b.y + b.h < y0 - 1 || b.y > y1 + 1) return;
        techo(g, b, s);
      });
      // props bajo copas
      (mapa.props || []).forEach(p => {
        if (p.x < x0 - 6 || p.x > x1 + 6 || p.y < y0 - 6 || p.y > y1 + 6) return;
        prop(g, p, s);
      });
      // árboles, arbustos y rocas (con volumen)
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = C[y * N + x], X = x * s + s / 2, Y = y * s + s / 2, h = hash(x + ox, y + oy, 11);
        if (v === L.ARBOL) {
          const r = s * (0.62 + h * .3);
          g.fillStyle = 'rgba(30,40,20,.28)'; g.beginPath(); g.ellipse(X + r * .25, Y + r * .35, r * .95, r * .6, 0, 0, 7); g.fill();
          g.fillStyle = shade('#5F8A44', (h - .5) * .2); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill();
          g.fillStyle = 'rgba(160,200,110,.45)'; g.beginPath(); g.arc(X - r * .28, Y - r * .3, r * .45, 0, 7); g.fill();
          g.strokeStyle = 'rgba(35,50,25,.6)'; g.lineWidth = Math.max(.6, s * .06); g.beginPath(); g.arc(X, Y, r, 0, 7); g.stroke();
        } else if (v === L.PINO) {
          const r = s * (0.55 + h * .25);
          g.fillStyle = 'rgba(30,40,20,.28)'; g.beginPath(); g.ellipse(X + r * .3, Y + r * .4, r * .8, r * .5, 0, 0, 7); g.fill();
          g.fillStyle = shade('#3F6A44', (h - .5) * .2);
          g.beginPath();
          for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, rr = k % 2 ? r * .55 : r; g.lineTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); }
          g.closePath(); g.fill();
          g.strokeStyle = 'rgba(25,40,25,.6)'; g.lineWidth = Math.max(.5, s * .05); g.stroke();
          g.fillStyle = 'rgba(140,180,120,.35)'; g.beginPath(); g.arc(X - r * .2, Y - r * .2, r * .3, 0, 7); g.fill();
        } else if (v === L.ARBUSTO) {
          const r = s * .38;
          g.fillStyle = shade('#6E9450', (h - .5) * .2); g.beginPath(); g.arc(X - r * .3, Y, r * .8, 0, 7); g.arc(X + r * .35, Y - r * .1, r * .75, 0, 7); g.fill();
          g.strokeStyle = 'rgba(35,50,25,.5)'; g.lineWidth = Math.max(.5, s * .05); g.stroke();
        } else if (v === L.ROCA) {
          const r = s * (.36 + h * .1);
          g.fillStyle = '#9A958C'; g.beginPath(); g.moveTo(X - r, Y + r * .5); g.lineTo(X - r * .6, Y - r * .6); g.lineTo(X + r * .4, Y - r * .7); g.lineTo(X + r, Y + r * .2); g.lineTo(X + r * .5, Y + r * .7); g.closePath(); g.fill();
          g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(X + r * .4, Y - r * .7); g.lineTo(X + r, Y + r * .2); g.lineTo(X + r * .5, Y + r * .7); g.lineTo(X, Y + r * .1); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(50,45,40,.6)'; g.lineWidth = Math.max(.5, s * .05); g.beginPath(); g.moveTo(X - r, Y + r * .5); g.lineTo(X - r * .6, Y - r * .6); g.lineTo(X + r * .4, Y - r * .7); g.lineTo(X + r, Y + r * .2); g.lineTo(X + r * .5, Y + r * .7); g.closePath(); g.stroke();
        }
      }
    };
  }

  function techo(g, b, s) {
    const X = b.x * s, Y = b.y * s, W = b.w * s, Hh = b.h * s;
    g.fillStyle = 'rgba(30,20,10,.3)'; g.fillRect(X + s * .4, Y + s * .5, W, Hh);
    const horiz = b.w >= b.h;
    const base = b.techo || '#9C4A32';
    g.fillStyle = shade(base, .08); g.fillRect(X, Y, W, Hh);
    g.fillStyle = shade(base, -.18);
    if (horiz) g.fillRect(X, Y + Hh / 2, W, Hh / 2); else g.fillRect(X + W / 2, Y, W / 2, Hh);
    if (s >= 6 && b.tipo !== 'puesto') {
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = Math.max(.5, s * .04);
      g.beginPath();
      const step = Math.max(s * .7, 3);
      if (horiz) { for (let yy = Y + step; yy < Y + Hh; yy += step) { g.moveTo(X, yy); g.lineTo(X + W, yy); } }
      else { for (let xx = X + step; xx < X + W; xx += step) { g.moveTo(xx, Y); g.lineTo(xx, Y + Hh); } }
      g.stroke();
    }
    g.strokeStyle = 'rgba(40,25,15,.8)'; g.lineWidth = Math.max(.8, s * .09);
    g.strokeRect(X, Y, W, Hh);
    g.beginPath(); if (horiz) { g.moveTo(X + s * .3, Y + Hh / 2); g.lineTo(X + W - s * .3, Y + Hh / 2); } else { g.moveTo(X + W / 2, Y + s * .3); g.lineTo(X + W / 2, Y + Hh - s * .3); } g.stroke();
    if (b.tipo !== 'casa' && b.tipo !== 'puesto' && b.w > 6 && s > 4) {
      // chimenea / remate
      g.fillStyle = '#5A4A40'; g.fillRect(X + W * .75, Y + Hh * .15, s * .9, s * .9); g.strokeRect(X + W * .75, Y + Hh * .15, s * .9, s * .9);
    }
    if (b.puerta && s > 5) {
      const [dx, dy] = b.puerta;
      g.fillStyle = '#4A3018';
      const px = Math.max(b.x, Math.min(b.x + b.w - 1, dx)), py = Math.max(b.y, Math.min(b.y + b.h - 1, dy));
      if (dy >= b.y + b.h) g.fillRect(px * s + s * .2, (b.y + b.h) * s - s * .25, s * .6, s * .35);
      else if (dy < b.y) g.fillRect(px * s + s * .2, b.y * s - s * .1, s * .6, s * .35);
      else if (dx < b.x) g.fillRect(b.x * s - s * .1, py * s + s * .2, s * .35, s * .6);
      else g.fillRect((b.x + b.w) * s - s * .25, py * s + s * .2, s * .35, s * .6);
    }
  }

  function prop(g, p, s) {
    const X = p.x * s, Y = p.y * s;
    g.lineWidth = Math.max(.8, s * .08); g.strokeStyle = 'rgba(40,30,20,.85)';
    switch (p.t) {
      case 'torre': {
        const r = s * (p.grande ? 4.6 : 3.6);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(X + s * .6, Y + s * .8, r, 0, 7); g.fill();
        g.fillStyle = '#9A938C'; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#B5AEA6'; g.beginPath(); g.arc(X, Y, r * .62, 0, 7); g.fill(); g.stroke();
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.fillStyle = '#7E7870'; g.fillRect(X + Math.cos(a) * r * .82 - s * .35, Y + Math.sin(a) * r * .82 - s * .35, s * .7, s * .7); }
        break;
      }
      case 'fuente':
        g.fillStyle = '#CFC6B4'; g.beginPath(); g.arc(X, Y, s * 5, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#7FB4C6'; g.beginPath(); g.arc(X, Y, s * 3.8, 0, 7); g.fill();
        g.fillStyle = '#CFC6B4'; g.beginPath(); g.arc(X, Y, s * 1.1, 0, 7); g.fill(); g.stroke();
        break;
      case 'pozo':
        g.fillStyle = '#A9A196'; g.beginPath(); g.arc(X, Y, s * 1.3, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#2E4A5A'; g.beginPath(); g.arc(X, Y, s * .7, 0, 7); g.fill(); break;
      case 'estatua':
        g.fillStyle = '#B9B2A6'; g.fillRect(X - s, Y - s, s * 2, s * 2); g.strokeRect(X - s, Y - s, s * 2, s * 2);
        g.fillStyle = '#8C8478'; g.beginPath(); g.arc(X, Y, s * .6, 0, 7); g.fill(); break;
      case 'barca':
        g.fillStyle = '#7A5530'; g.beginPath(); g.ellipse(X, Y, s * 2.4, s * .9, 0, 0, 7); g.fill(); g.stroke(); break;
      case 'portal':
        g.strokeStyle = '#5B3A86'; g.lineWidth = s * .5; g.beginPath(); g.arc(X, Y, s * 5, 0, 7); g.stroke();
        g.fillStyle = 'rgba(160,120,220,.45)'; g.beginPath(); g.arc(X, Y, s * 4.5, 0, 7); g.fill();
        g.strokeStyle = '#F0E8FF'; g.lineWidth = s * .25; g.beginPath(); g.arc(X, Y, s * 2.5, 0, 5); g.stroke(); break;
      case 'entrada':
        g.fillStyle = '#2B2016'; g.beginPath(); g.ellipse(X, Y, s * 2.4, s * 1.6, 0, Math.PI, 0); g.fill(); g.stroke(); break;
      case 'menhir':
        g.fillStyle = '#CFC2A0'; g.fillRect(X - s * .8, Y - s * 1.6, s * 1.6, s * 3.2); g.strokeRect(X - s * .8, Y - s * 1.6, s * 1.6, s * 3.2); break;
      case 'epopeya': {
        g.strokeStyle = '#5B3A86'; g.lineWidth = s * .35; g.setLineDash([s * .8, s * .5]); g.beginPath(); g.arc(X, Y + s * 6, s * 7.5, 0, 7); g.stroke(); g.setLineDash([]);
        g.fillStyle = '#4A3018'; g.fillRect(X - s * .2, Y - s * 3, s * .4, s * 5);
        g.fillStyle = '#5B3A86'; g.beginPath(); g.moveTo(X + s * .2, Y - s * 3); g.lineTo(X + s * 3.6, Y - s * 2.1); g.lineTo(X + s * .2, Y - s * 1.2); g.closePath(); g.fill(); g.strokeStyle = 'rgba(30,20,10,.8)'; g.lineWidth = Math.max(.8, s * .08); g.stroke();
        break;
      }
      case 'losa':
        g.fillStyle = '#B9B0A2'; g.fillRect(X - s * 1.8, Y - s * 1.8, s * 3.6, s * 3.6); g.strokeRect(X - s * 1.8, Y - s * 1.8, s * 3.6, s * 3.6);
        g.fillStyle = '#9A2A1A'; g.beginPath(); g.moveTo(X, Y - s * 1.2); g.quadraticCurveTo(X + s * .9, Y - s * .2, X, Y + s * 1.1); g.quadraticCurveTo(X - s * .9, Y - s * .2, X, Y - s * 1.2); g.fill();
        g.fillStyle = '#3B2A1A'; g.fillRect(X - s * .15, Y - s * .3, s * .3, s * 1.2); g.fillRect(X - s * .6, Y - s * .5, s * 1.2, s * .35);
        break;
      case 'faro':
        g.fillStyle = 'rgba(255,220,120,.35)'; g.beginPath(); g.arc(X, Y, s * 9, 0, 7); g.fill();
        g.fillStyle = '#F3E8CB'; g.beginPath(); g.arc(X, Y, s * 2.2, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#9A2A1A'; g.beginPath(); g.arc(X, Y, s * 1.1, 0, 7); g.fill();
        break;
      case 'escombros':
        g.fillStyle = '#9A958C'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(X + (k - 2) * s * .9, Y + ((k * 7) % 3 - 1) * s * .6, s * .5, 0, 7); g.fill(); } break;
    }
  }

  window.NexoRender = { Vista, dibujarZona, dibujarLocal, iconoLugar, shade, INK };
})();
