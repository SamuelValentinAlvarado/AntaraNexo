// Sistema del Nexo · motor de la partida
// Turnos simultáneos fuera de combate, combate por iniciativa, grupo, tiendas, epopeyas y observatorio.
// Lo usa el servidor; no guarda nada por sí mismo: el servidor guarda lo que cambia.
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f; else root.NexoPartida = f; })(this, function crearMotor(ctx) {
  const { estado: E, pjs, epopeyas, meta, entornos, OBJ, R, D } = ctx;
  const REINO_REGION = 0;                      // Livan es una región mortal
  const CH = 5, BW = Math.ceil(meta.w / CH), BH = Math.ceil(meta.h / CH);   // bloques de 5 x 5 casillas para lo explorado
  const lugarPorNombre = n => meta.lugares.find(l => l.nombre === n);
  const lugarEn = (x, y) => meta.lugares.find(l => l.x === x && l.y === y);
  const VALDREN = lugarPorNombre('Valdren');
  const id = () => Math.random().toString(36).slice(2, 10);
  const ok = (extra) => Object.assign({ ok: true }, extra || {});
  const err = (m) => ({ ok: false, error: m });
  const nom = pjId => (pjs.get(pjId) || {}).nombre || '¿?';

  E.dia = E.dia || 1; E.hora = E.hora == null ? 8 : E.hora;
  E.acciones = E.acciones || {}; E.grupo = E.grupo || { miembros: [], lider: null };
  E.objetos = E.objetos || []; E.solicitudes = E.solicitudes || []; E.contratos = E.contratos || []; E.log = E.log || [];
  E.combate = E.combate || null; E.epopeya = E.epopeya || null; E.pruebas = E.pruebas || [];
  // solo los enemigos llevan valores de combate (un PNJ guardado con 'enemigo' tumbaba el servidor)
  E.objetos.forEach(o => { if (o.tipo !== 'enemigo') delete o.enemigo; });

  function log(txt, tipo, para) {
    E.log.push({ ts: Date.now(), txt, tipo: tipo || 'info', para: para || null });
    if (E.log.length > 300) E.log.splice(0, E.log.length - 300);
  }

  // ---------- personajes ----------
  function crearPersonaje(cuentaId, d) {
    const errores = R.validarCreacion(d);
    if (errores.length) return err(errores.join(' '));
    const pj = {
      id: 'pj_' + id(), cuenta: cuentaId, nombre: d.nombre.trim().slice(0, 40), origen: String(d.origen || '').slice(0, 60), oficio: String(d.oficio || '').slice(0, 30),
      nivel: 1, px: 0, atributos: {}, talentos: {}, puntosTalento: 0, mejorasAtributo: 0, heridas: 0, fractura: false,
      esquirlas: OBJ.ESQUIRLAS_INICIALES, inventario: OBJ.EQUIPO_INICIAL.map(it => Object.assign({ uid: id() }, it)),
      pos: { nivel: 'local', cx: VALDREN.x, cy: VALDREN.y, sx: 1, sy: 1, x: 76, y: 62 }, explorado: '', portales: {}, temp: {}, creado: Date.now()
    };
    R.ATRIBUTOS.forEach(a => pj.atributos[a] = +d.atributos[a]);
    for (const [t, r] of Object.entries(d.talentos || {})) pj.talentos[t] = +r;
    if (d.talentoOrigen) pj.talentos[d.talentoOrigen] = Math.max(pj.talentos[d.talentoOrigen] || 0, 1);
    const dv = R.derivados(pj, REINO_REGION, OBJ); pj.vida = dv.vida; pj.energia = dv.energia;
    pjs.set(pj.id, pj); marcarExplorado(pj);
    log(pj.nombre + ' llega a Valdren. Es ' + (pj.oficio || 'viajero') + (pj.origen ? ', de ' + pj.origen : '') + '.');
    return ok({ pj });
  }
  const der = pj => R.derivados(pj, REINO_REGION, OBJ);

  // ---------- lo explorado (bits de bloques de 5 x 5) ----------
  const bitsCache = new Map();
  function bits(pj) {
    let b = bitsCache.get(pj.id);
    if (!b) { b = new Uint8Array(Math.ceil(BW * BH / 8)); if (pj.explorado) { const raw = typeof Buffer !== 'undefined' ? Buffer.from(pj.explorado, 'base64') : Uint8Array.from(atob(pj.explorado), c => c.charCodeAt(0)); b.set(raw.subarray(0, b.length)); } bitsCache.set(pj.id, b); }
    return b;
  }
  function marcarExplorado(pj) {
    const b = bits(pj), { cx, cy } = pj.pos;
    for (let y = cy - 5; y <= cy + 5; y += 1) for (let x = cx - 5; x <= cx + 5; x += 1) {
      if (x < 0 || y < 0 || x >= meta.w || y >= meta.h) continue;
      const k = Math.floor(y / CH) * BW + Math.floor(x / CH); b[k >> 3] |= 1 << (k & 7);
    }
    pj.explorado = typeof Buffer !== 'undefined' ? Buffer.from(b).toString('base64') : btoa(String.fromCharCode.apply(null, b));
  }

  // ---------- quién debe actuar ----------
  const enCombate = pjId => !!(E.combate && E.combate.orden.some(o => o.id === pjId));
  const enEpopeya = pjId => !!(E.epopeya && E.epopeya.jugadores.includes(pjId));
  function activos(online) {
    return [...pjs.values()].filter(p => online.has(p.cuenta) && !p.muerto && !enCombate(p.id) && !enEpopeya(p.id) && !seguidor(p.id));
  }
  const seguidor = pjId => E.grupo.miembros.includes(pjId) && E.grupo.lider && E.grupo.lider !== pjId;

  // ---------- acciones simultáneas (fuera de combate) ----------
  const TIPOS = ['mover', 'entrar', 'salir', 'cruzar', 'descansar', 'buscar', 'esperar'];
  function ponerAccion(pjId, a, online) {
    const pj = pjs.get(pjId); if (!pj) return err('No tienes personaje.');
    if (enCombate(pjId)) return err('Estás en combate: actúa en tu turno.');
    if (enEpopeya(pjId)) return err('Estás dentro de una epopeya.');
    if (seguidor(pjId) && ['mover', 'entrar', 'salir', 'cruzar'].includes(a.tipo)) return err('Viajas en grupo: el líder decide a dónde van.');
    if (!TIPOS.includes(a.tipo)) return err('Acción desconocida.');
    E.acciones[pjId] = Object.assign({}, a, { ts: Date.now() });
    const faltan = activos(online).filter(p => !E.acciones[p.id]);
    if (!faltan.length) return resolver(online);
    return ok();
  }
  function cancelarAccion(pjId) { delete E.acciones[pjId]; return ok(); }
  const posValida = p => p && (p.nivel === 'zona' || p.nivel === 'local') && Number.isInteger(p.cx) && Number.isInteger(p.cy) && p.cx >= 0 && p.cy >= 0 && p.cx < meta.w && p.cy < meta.h &&
    (p.nivel === 'zona' || ([p.sx, p.sy].every(v => v >= 0 && v <= 2) && [p.x, p.y].every(v => Number.isInteger(v) && v >= 0 && v < 100)));

  function resolver() {
    const acts = Object.entries(E.acciones);
    if (!acts.length) return ok();
    let horas = 0; const lineas = [];
    for (const [pjId, a] of acts) {
      const pj = pjs.get(pjId); if (!pj) continue;
      const dv = der(pj);
      if (a.tipo === 'mover' || a.tipo === 'entrar' || a.tipo === 'salir' || a.tipo === 'cruzar') {
        if (!posValida(a.pos)) continue;
        const grupo = E.grupo.lider === pjId ? E.grupo.miembros.map(m => pjs.get(m)).filter(Boolean) : [pj];
        for (const g of grupo) { g.pos = Object.assign({}, a.pos); marcarExplorado(g); }
        if (a.tipo === 'mover' && a.pos.nivel === 'zona') {
          if (a.modo === 'dia') {
            horas = Math.max(horas, 10);
            for (const g of grupo) {
              const r = g.inventario.find(i => (i.id === 'racion' || i.id === 'pescado') && i.cant > 0);
              if (r) { r.cant--; if (!r.cant) g.inventario.splice(g.inventario.indexOf(r), 1); }
              else lineas.push(g.nombre + ' viajó todo el día sin raciones.');
            }
            const t = D.d(6);
            if (t === 1) log('Encuentro posible (1 en 1d6) para ' + grupo.map(g => g.nombre).join(', ') + ' en la casilla ' + a.pos.cx + ', ' + a.pos.cy + '.', 'dm', 'dm');
          } else horas = Math.max(horas, 1);
        }
        lineas.push((grupo.length > 1 ? 'El grupo (' + grupo.map(g => g.nombre).join(', ') + ')' : pj.nombre) + ({ mover: ' se mueve', entrar: ' se detiene y explora la casilla', salir: ' sale al mapa de la zona', cruzar: ' pasa al mapa de al lado' }[a.tipo]) + '.');
        for (const g of grupo) visitarPortal(g);
      } else if (a.tipo === 'descansar') {
        if (a.clase === 'largo') { horas = Math.max(horas, 8); pj.vida = dv.vida; pj.energia = dv.energia; if (pj.heridas > 0) pj.heridas--; lineas.push(pj.nombre + ' descansa 8 horas.'); }
        else { pj.vida = Math.min(dv.vida, pj.vida + Math.floor(dv.vida / 2)); pj.energia = Math.min(dv.energia, pj.energia + Math.floor(dv.energia / 2)); lineas.push(pj.nombre + ' descansa un rato.'); }
      } else if (a.tipo === 'buscar') {
        const t = D.d20(null), total = t.nat + dv.A.mente + dv.penal;
        const exito = t.nat === 20 || (t.nat !== 1 && total >= 15);
        lineas.push(pj.nombre + ' busca con atención: ' + t.nat + ' + Mente = ' + total + (exito ? ' (encuentra algo si lo hay).' : ' (no encuentra nada).'));
        if (exito) E.objetos.forEach(o => { if (o.oculto && mismoLugar(o, pj.pos) && (pj.pos.nivel === 'zona' ? Math.max(Math.abs(o.cx - pj.pos.cx), Math.abs(o.cy - pj.pos.cy)) <= 2 : Math.hypot(o.x - pj.pos.x, o.y - pj.pos.y) <= 8)) { o.oculto = false; lineas.push(pj.nombre + ' descubre: ' + o.nombre + '.'); } });
      } else lineas.push(pj.nombre + ' espera.');
    }
    E.acciones = {};
    avanzarHoras(horas);
    log('Turno resuelto · Día ' + E.dia + ', ' + String(E.hora).padStart(2, '0') + ':00. ' + lineas.join(' '));
    return ok({ resuelto: true });
  }
  function avanzarHoras(h) { E.hora += h; while (E.hora >= 24) { E.hora -= 24; E.dia++; } }
  function mismoLugar(o, p) {
    if (o.nivel !== p.nivel) return false;
    if (o.nivel === 'zona') return true;
    return o.cx === p.cx && o.cy === p.cy && o.sx === p.sx && o.sy === p.sy;
  }
  function visitarPortal(pj) {
    for (const ep of epopeyas) {
      const l = lugarPorNombre(ep.lugar); if (!l) continue;
      if (pj.pos.cx === l.x && pj.pos.cy === l.y) {
        pj.portales[ep.id] = pj.portales[ep.id] || { visitado: false, completado: 0 };
        if (!pj.portales[ep.id].visitado) { pj.portales[ep.id].visitado = true; log(pj.nombre + ' llega en persona al portal de «' + ep.nombre + '». Ya puede volver a él desde el Observatorio de Portales.'); }
      }
    }
  }

  // ---------- grupo ----------
  function grupo(pjId, op) {
    const G = E.grupo, pj = pjs.get(pjId); if (!pj) return err('Sin personaje.');
    if (op === 'unirse') {
      if (G.miembros.includes(pjId)) return ok();
      const lider = G.lider && pjs.get(G.lider);
      if (lider && (lider.pos.cx !== pj.pos.cx || lider.pos.cy !== pj.pos.cy)) return err('Para unirte al grupo tienes que estar en la misma casilla que ' + lider.nombre + '.');
      G.miembros.push(pjId); if (!G.lider) G.lider = pjId;
      if (lider) pj.pos = Object.assign({}, lider.pos);
      delete E.acciones[pjId];
      log(pj.nombre + ' viaja con el grupo' + (lider ? ' de ' + lider.nombre : '') + '.');
    } else if (op === 'salir') {
      G.miembros = G.miembros.filter(m => m !== pjId);
      if (G.lider === pjId) G.lider = G.miembros[0] || null;
      log(pj.nombre + ' viaja por su cuenta.');
    } else if (op === 'lider') {
      if (!G.miembros.includes(pjId)) return err('No estás en el grupo.');
      G.lider = pjId; log(pj.nombre + ' guía al grupo.');
    }
    return ok();
  }

  // ---------- inventario ----------
  function agregar(pj, idObj, cant, datos) {
    const o = OBJ.get(idObj); if (!o) return null;
    if (o.paquete || o.tipo === 'consumible') {
      const ya = pj.inventario.find(i => i.id === idObj && !i.nombre);
      if (ya && !datos) { ya.cant = (ya.cant || 1) + cant; return ya; }
    }
    const it = Object.assign({ uid: id(), id: idObj, cant }, datos || {});
    pj.inventario.push(it); return it;
  }
  function quitar(pj, uid, cant) {
    const it = pj.inventario.find(i => i.uid === uid); if (!it) return null;
    it.cant = (it.cant || 1) - (cant || 1);
    if (it.cant <= 0) pj.inventario.splice(pj.inventario.indexOf(it), 1);
    return it;
  }
  function equipar(pjId, uid) {
    const pj = pjs.get(pjId); const it = pj && pj.inventario.find(i => i.uid === uid); if (!it) return err('No tienes ese objeto.');
    const o = OBJ.get(it.id); if (!o || !['arma', 'armadura', 'escudo'].includes(o.tipo)) return err('Eso no se equipa.');
    if (it.equipado) { it.equipado = false; return ok(); }
    pj.inventario.forEach(i => { const oi = OBJ.get(i.id); if (i.equipado && oi && oi.tipo === o.tipo) i.equipado = false; });
    if (o.tipo === 'escudo') pj.inventario.forEach(i => { const oi = OBJ.get(i.id); if (i.equipado && oi && oi.manos === 2) i.equipado = false; });
    if (o.manos === 2) pj.inventario.forEach(i => { const oi = OBJ.get(i.id); if (i.equipado && oi && oi.tipo === 'escudo') i.equipado = false; });
    it.equipado = true; return ok();
  }
  function usar(pjId, uid) {
    const pj = pjs.get(pjId); const it = pj && pj.inventario.find(i => i.uid === uid); if (!it) return err('No tienes ese objeto.');
    const o = OBJ.get(it.id), dv = der(pj);
    if (o.cura) { const t = D.tirar(o.cura); pj.vida = Math.min(dv.vida, pj.vida + t.total); pj.inconsciente = false; quitar(pj, uid); log(pj.nombre + ' bebe ' + o.nombre + ' y recupera ' + t.total + ' de Vida (' + t.detalle + ').'); return ok(); }
    if (o.energia) { pj.energia = Math.min(dv.energia, pj.energia + o.energia); quitar(pj, uid); log(pj.nombre + ' bebe ' + o.nombre + '.'); return ok(); }
    if (o.tipo === 'consumible') { quitar(pj, uid); log(pj.nombre + ' usa ' + o.nombre + '.'); return ok(); }
    return err('Eso no se usa así.');
  }
  function soltar(pjId, uid) {
    const pj = pjs.get(pjId); const it = pj && pj.inventario.find(i => i.uid === uid); if (!it) return err('No tienes ese objeto.');
    pj.inventario.splice(pj.inventario.indexOf(it), 1);
    E.objetos.push(Object.assign({ id: 'ob_' + id(), tipo: 'objeto', nombre: OBJ.nombreDe(it), contenido: [it], oculto: false }, posObjeto(pj.pos)));
    log(pj.nombre + ' deja ' + OBJ.nombreDe(it) + ' en el suelo.');
    return ok();
  }
  function engarzar(pjId, runaUid, destUid) {
    const pj = pjs.get(pjId); const ru = pj && pj.inventario.find(i => i.uid === runaUid), de = pj && pj.inventario.find(i => i.uid === destUid);
    if (!ru || !de) return err('Falta la runa o el objeto.');
    const o = OBJ.get(de.id); if (!o || !['arma', 'armadura', 'escudo'].includes(o.tipo)) return err('Las runas van en armas y armaduras.');
    const ranuras = ({ 'Común': 0, 'Raro': 1, 'Épico': 2, 'Legendario': 3, 'Mítico': 4 })[de.rareza || 'Común'] || 0;
    if ((de.runas || []).length >= Math.max(1, ranuras)) return err('Ese objeto no tiene ranuras libres.');
    de.runas = (de.runas || []).concat(ru.id.replace('runa_', '')); quitar(pj, runaUid);
    log(pj.nombre + ' engarza una runa en ' + OBJ.nombreDe(de) + '.'); return ok();
  }
  const posObjeto = p => p.nivel === 'zona' ? { nivel: 'zona', cx: p.cx, cy: p.cy } : { nivel: 'local', cx: p.cx, cy: p.cy, sx: p.sx, sy: p.sy, x: p.x, y: p.y };
  function recoger(pjId, obId) {
    const pj = pjs.get(pjId), o = E.objetos.find(q => q.id === obId);
    if (!pj || !o || o.oculto || o.tipo === 'enemigo' || o.tipo === 'pnj') return err('No hay nada que recoger.');
    if (!mismoLugar(o, pj.pos)) return err('Está lejos.');
    if (pj.pos.nivel === 'local' && Math.max(Math.abs(o.x - pj.pos.x), Math.abs(o.y - pj.pos.y)) > 1) return err('Acércate a una casilla para recogerlo.');
    (o.contenido || []).forEach(it => { const ob = OBJ.get(it.id); if (ob) agregar(pj, it.id, it.cant || 1, it.nombre ? { nombre: it.nombre, area: it.area, rareza: it.rareza } : null); });
    if (o.esquirlas) pj.esquirlas += o.esquirlas;
    log(pj.nombre + ' recoge ' + o.nombre + '.');
    E.objetos.splice(E.objetos.indexOf(o), 1); return ok();
  }

  // ---------- tiendas y servicios ----------
  function tiendaDe(pj, edificio) {
    if (!edificio || typeof edificio.tipo !== 'string') return null;
    const l = lugarEn(pj.pos.cx, pj.pos.cy);
    if (!l || pj.pos.nivel !== 'local') return null;
    return OBJ.tienda({ tipo: edificio.tipo, nombre: String(edificio.nombre || '') }, l, entornos, meta.lugares);
  }
  function comprar(pjId, edificio, idx, cant) {
    const pj = pjs.get(pjId); const t = pj && tiendaDe(pj, edificio); if (!t) return err('Tienes que estar dentro del pueblo para comprar.');
    const v = t.vende[idx]; if (!v) return err('Ese objeto no se vende aquí.');
    cant = Math.max(1, Math.min(20, +cant || 1));
    const total = v.precio * cant;
    if (pj.esquirlas < total) return err('No te alcanzan las esquirlas (cuesta ' + total + ').');
    if (v.id === 'mapa_alrededores' && pj.inventario.some(i => i.id === 'mapa_alrededores' && i.nombre === v.nombre)) return err('Ya tienes ese mapa.');
    if (v.id === 'mapa_livan' && pj.inventario.some(i => i.id === 'mapa_livan')) return err('Ya tienes ese mapa.');
    pj.esquirlas -= total; agregar(pj, v.id, cant, v.datos ? Object.assign({}, v.datos) : null);
    log(pj.nombre + ' compra ' + (cant > 1 ? cant + ' × ' : '') + v.nombre + ' por ' + total + ' esquirlas.', 'info', [pjId]);
    const dv = der(pj); return ok({ aviso: dv.sobrecarga ? 'Cargas más de lo que puedes: tu movimiento baja a la mitad.' : null });
  }
  function vender(pjId, edificio, uid) {
    const pj = pjs.get(pjId); const t = pj && tiendaDe(pj, edificio); if (!t || !t.compra) return err('Aquí no compran.');
    const it = pj.inventario.find(i => i.uid === uid); if (!it) return err('No tienes eso.');
    const o = OBJ.get(it.id); const pago = Math.floor((o ? o.precio : 1) * t.compra);
    quitar(pj, uid, 1); pj.esquirlas += pago;
    log(pj.nombre + ' vende ' + OBJ.nombreDe(it) + ' por ' + pago + ' esquirlas.', 'info', [pjId]); return ok();
  }
  function servicio(pjId, edificio, idx) {
    const pj = pjs.get(pjId); const t = pj && tiendaDe(pj, edificio); if (!t) return err('Aquí no hay ese servicio.');
    const s = t.servicios[idx]; if (!s) return err('Ese servicio no existe.');
    if (pj.esquirlas < s.precio) return err('No te alcanzan las esquirlas.');
    const dv = der(pj);
    if (s.id === 'curar_herida' && !pj.heridas) return err('No tienes Heridas.');
    if (s.id === 'curar_fractura' && !pj.fractura) return err('No tienes una Fractura.');
    pj.esquirlas -= s.precio;
    if (s.id === 'cuarto') { pj.vida = dv.vida; pj.energia = dv.energia; if (pj.heridas) pj.heridas--; log(pj.nombre + ' duerme en ' + t.titulo + '.'); }
    else if (s.id === 'comida') { pj.vida = Math.min(dv.vida, pj.vida + 2); log(pj.nombre + ' come caliente en ' + t.titulo + '.'); }
    else if (s.id === 'curar_herida') { pj.heridas--; log('En ' + t.titulo + ' curan una Herida de ' + pj.nombre + '.'); }
    else if (s.id === 'curar_fractura') { pj.fractura = false; log('En ' + t.titulo + ' curan la Fractura de ' + pj.nombre + '.'); }
    else if (s.id === 'bendicion') { pj.temp.bendicion = true; log(pj.nombre + ' recibe una bendición: ventaja en su siguiente tirada.'); }
    else if (s.id === 'pasaje') {
      const l = lugarPorNombre(s.datos.destino); if (!l) return err('Destino desconocido.');
      const grupoIds = E.grupo.lider === pjId ? E.grupo.miembros : [pjId];
      for (const gid of grupoIds) { const g = pjs.get(gid); if (!g) continue; g.pos = { nivel: 'zona', cx: l.x, cy: l.y }; marcarExplorado(g); visitarPortal(g); }
      avanzarHoras(24 * s.datos.dias);
      log(pj.nombre + ' toma ' + s.nombre.toLowerCase() + ' y llega en ' + s.datos.dias + ' día(s).');
    } else if (s.dm) { solicitud(pjId, 'servicio', s.nombre + ' en ' + t.titulo); log(pj.nombre + ' pide: ' + s.nombre + ' (' + t.titulo + ').'); }
    return ok();
  }

  // ---------- mejoras al subir de nivel ----------
  function mejorar(pjId, m) {
    const pj = pjs.get(pjId); if (!pj) return err('Sin personaje.');
    if (m.atributo) {
      if (!(pj.mejorasAtributo > 0)) return err('No tienes mejoras de atributo pendientes.');
      if (!R.ATRIBUTOS.includes(m.atributo) || pj.atributos[m.atributo] >= R.ATR_MAX) return err('Ese atributo ya está al máximo.');
      pj.atributos[m.atributo]++; pj.mejorasAtributo--;
      log(pj.nombre + ' mejora su ' + R.NOMBRE_ATR[m.atributo] + '.');
    } else if (m.talento) {
      if (!(pj.puntosTalento > 0)) return err('No tienes puntos de talento.');
      if (!R.TALENTO[m.talento]) return err('Talento desconocido.');
      if ((pj.talentos[m.talento] || 0) >= 3) return err('Ya está en rango III.');
      pj.talentos[m.talento] = (pj.talentos[m.talento] || 0) + 1; pj.puntosTalento--;
      log(pj.nombre + ' aprende ' + R.TALENTO[m.talento].nombre + ' ' + R.ROMANO(pj.talentos[m.talento]) + '.');
    }
    return ok();
  }

  // ---------- tiradas ----------
  function tirada(pjId, t) {
    const pj = pjs.get(pjId); if (!pj) return err('Sin personaje.');
    const dv = der(pj), atr = R.ATRIBUTOS.includes(t.atr) ? t.atr : 'fuerza';
    let modo = t.modo === 'ventaja' || t.modo === 'desventaja' ? t.modo : null;
    if (pj.temp.bendicion) { modo = D.combinar(true, modo === 'desventaja'); pj.temp.bendicion = false; }
    const r = D.d20(modo); const of = t.oficio ? 2 : 0;
    const total = r.nat + dv.A[atr] + of + dv.penal;
    const dif = +t.dif || 0;
    const res = r.nat === 20 ? ' · ¡20 natural, éxito asegurado!' : r.nat === 1 ? ' · 1 natural: fallo con complicación' : dif ? (total >= dif ? ' · éxito' : ' · fallo') : '';
    log(pj.nombre + ' tira ' + R.NOMBRE_ATR[atr] + (t.motivo ? ' (' + String(t.motivo).slice(0, 60) + ')' : '') + ': d20 ' + (r.dados.length > 1 ? '[' + r.dados.join(', ') + '] ' : '') + r.nat + (dv.A[atr] >= 0 ? ' + ' : ' − ') + Math.abs(dv.A[atr]) + (of ? ' + 2 oficio' : '') + (dv.penal ? ' − ' + Math.abs(dv.penal) + ' heridas/presión' : '') + ' = ' + total + (dif ? ' contra ' + dif : '') + res, 'tirada');
    if (t.prueba) E.pruebas = E.pruebas.filter(p => p.id !== t.prueba);
    return ok({ total, nat: r.nat });
  }
  function pedirPrueba(pjId, atr, dif, motivo) {
    if (!pjs.get(pjId)) return err('Ese personaje no existe.');
    E.pruebas.push({ id: id(), pjId, atr, dif: +dif || 15, motivo: String(motivo || '').slice(0, 80) });
    log('El DM pide a ' + nom(pjId) + ' una prueba de ' + R.NOMBRE_ATR[atr] + ' contra ' + (+dif || 15) + (motivo ? ' (' + motivo + ')' : '') + '.');
    return ok();
  }

  // ---------- ¿Se puede? y solicitudes ----------
  function solicitud(pjId, tipo, texto, extra) {
    const s = Object.assign({ id: 'so_' + id(), pjId, tipo, texto: String(texto || '').slice(0, 400), estado: 'pendiente', ts: Date.now() }, extra || {});
    E.solicitudes.push(s); if (E.solicitudes.length > 60) E.solicitudes.shift(); return s;
  }
  function sePuede(pjId, texto) {
    if (!texto || !String(texto).trim()) return err('Describe lo que quieres hacer.');
    solicitud(pjId, 'sepuede', texto);
    log(nom(pjId) + ' pregunta al DM: «' + String(texto).slice(0, 200) + '»', 'info', ['dm', pjId]);
    return ok();
  }
  function decidir(solId, si, nota) {
    const s = E.solicitudes.find(q => q.id === solId); if (!s) return err('Esa solicitud ya no existe.');
    s.estado = si ? 'aprobada' : 'rechazada'; s.nota = String(nota || '').slice(0, 300);
    log('DM a ' + nom(s.pjId) + ': ' + (si ? 'Sí se puede.' : 'No se puede.') + (s.nota ? ' ' + s.nota : ''), 'dm');
    return ok();
  }

  // ---------- objetos del DM en los mapas ----------
  function objetoDM(d) {
    if (d.borrar) { E.objetos = E.objetos.filter(o => o.id !== d.id); return ok(); }
    let o = d.id && E.objetos.find(q => q.id === d.id);
    if (!o) { o = { id: 'ob_' + id() }; E.objetos.push(o); }
    const campos = ['tipo', 'nombre', 'texto', 'oculto', 'nivel', 'cx', 'cy', 'sx', 'sy', 'x', 'y', 'contenido', 'esquirlas', 'enemigo'];
    campos.forEach(k => { if (d[k] !== undefined) o[k] = d[k]; });
    o.nombre = String(o.nombre || 'Objeto').slice(0, 50);
    if (o.tipo !== 'enemigo') delete o.enemigo;
    if (o.tipo === 'enemigo') {
      const m = R.monstruo(o.enemigo || {}, REINO_REGION);
      o.enemigo = Object.assign({ nivel: 1, categoria: 'normal', defensa: 'normal', ataque: 'normal', fuerte: false, rasgo: '' }, o.enemigo || {}, { calc: m });
      if (o.enemigo.vida == null || d.reiniciarVida) o.enemigo.vida = m.vidaMax;
    }
    return ok({ objeto: o });
  }
  function moverPJ(pjId, pos) {
    const pj = pjs.get(pjId); if (!pj || !posValida(pos)) return err('Posición no válida.');
    pj.pos = Object.assign({}, pos); marcarExplorado(pj); visitarPortal(pj);
    return ok();
  }
  function ajustarPJ(pjId, d) {
    const pj = pjs.get(pjId); if (!pj) return err('Ese personaje no existe.');
    const num = (k, min, max) => { if (d[k] != null && d[k] !== '') pj[k] = Math.max(min, Math.min(max, Math.round(+d[k]))); };
    const antes = { px: pj.px, esquirlas: pj.esquirlas };
    if (d.sumarPx) pj.px = (pj.px || 0) + Math.round(+d.sumarPx);
    if (d.sumarEsquirlas) pj.esquirlas = Math.max(0, pj.esquirlas + Math.round(+d.sumarEsquirlas));
    num('vida', 0, 9999); num('energia', 0, 999); num('heridas', 0, 3); num('nivel', 1, 999);
    if (d.fractura != null) pj.fractura = !!d.fractura;
    if (d.muerto != null) pj.muerto = !!d.muerto;
    if (d.avanceSuperado) pj.avanceSuperado = true;
    if (d.talento && R.TALENTO[d.talento]) pj.talentos[d.talento] = Math.min(3, (pj.talentos[d.talento] || 0) + 1);
    if (d.objeto && OBJ.get(d.objeto)) agregar(pj, d.objeto, Math.max(1, +d.cant || 1), d.rareza ? { rareza: d.rareza, nombre: d.nombreObjeto || undefined } : (d.nombreObjeto ? { nombre: d.nombreObjeto } : null));
    if (pj.heridas >= 3) pj.muerto = true;
    const avisos = R.subirNivel(pj);
    const cambios = [];
    if (pj.px !== antes.px && d.sumarPx) cambios.push((d.sumarPx > 0 ? '+' : '') + d.sumarPx + ' PX');
    if (d.sumarEsquirlas) cambios.push((d.sumarEsquirlas > 0 ? '+' : '') + d.sumarEsquirlas + ' esquirlas');
    if (d.objeto) cambios.push('recibe ' + (OBJ.get(d.objeto) || {}).nombre);
    if (cambios.length) log(pj.nombre + ': ' + cambios.join(', ') + '.');
    avisos.forEach(a => log(a));
    return ok();
  }

  // ---------- combate ----------
  const C = () => E.combate;
  function combatienteDe(idc) {
    if (pjs.has(idc)) return { tipo: 'pj', pj: pjs.get(idc) };
    const o = E.objetos.find(q => q.id === idc); return o ? { tipo: 'en', o } : null;
  }
  function iniciarCombate(d) {
    if (E.combate) return err('Ya hay un combate.');
    const lugar = d.lugar; if (!posValida(Object.assign({ x: 0, y: 0 }, lugar, { nivel: 'local' }))) return err('El combate se juega en un mapa local.');
    const enemigos = E.objetos.filter(o => o.tipo === 'enemigo' && o.nivel === 'local' && o.cx === lugar.cx && o.cy === lugar.cy && o.sx === lugar.sx && o.sy === lugar.sy && (!d.enemigos || d.enemigos.includes(o.id)) && o.enemigo.vida > 0);
    const jugadores = [...pjs.values()].filter(p => !p.muerto && p.pos.nivel === 'local' && p.pos.cx === lugar.cx && p.pos.cy === lugar.cy && p.pos.sx === lugar.sx && p.pos.sy === lugar.sy && !enEpopeya(p.id));
    if (!enemigos.length || !jugadores.length) return err('Tiene que haber enemigos y jugadores en este mapa local.');
    let sorpresa = d.sorpresa || 'ninguna';
    const lineas = [];
    if (sorpresa === 'tirar') {
      const perc = Math.max(...enemigos.map(o => 10 + Math.floor(o.enemigo.calc.NE / 5)));
      const todos = jugadores.every(p => {
        const dv = der(p), modo = D.combinar(R.rango(p, 'sombra') > 0, dv.armadura && dv.armadura.sigilo);
        const r = D.d20(modo), tot = r.nat + dv.A.agilidad + dv.penal;
        lineas.push(p.nombre + ' sigilo ' + tot); return tot >= perc;
      });
      sorpresa = todos ? 'enemigos' : 'ninguna';
      lineas.push(todos ? '¡Los enemigos no los ven venir!' : 'Los enemigos los descubren (percepción ' + perc + ').');
    }
    const orden = [];
    jugadores.forEach(p => { const r = D.d(20) + der(p).iniciativa; orden.push({ id: p.id, ini: r, sorprendido: sorpresa === 'jugadores' && !(R.rango(p, 'explorador') >= 2) }); p.temp = {}; delete E.acciones[p.id]; });
    enemigos.forEach(o => {
      const r = D.d(20) + Math.floor(o.enemigo.calc.ataque / 2);
      orden.push({ id: o.id, ini: r, sorprendido: sorpresa === 'enemigos' });
      if (o.enemigo.calc.acciones > 1) orden.push({ id: o.id, ini: Math.max(1, r - 10), sorprendido: sorpresa === 'enemigos', segunda: true });
    });
    orden.sort((a, b) => b.ini - a.ini);
    E.combate = { lugar: { cx: lugar.cx, cy: lugar.cy, sx: lugar.sx, sy: lugar.sy }, orden, turno: -1, ronda: 1, usados: {}, px: 0, vencidos: [] };
    log('¡Combate! Iniciativa: ' + orden.map(o => (combatienteDe(o.id).pj || combatienteDe(o.id).o).nombre + ' ' + o.ini + (o.sorprendido ? ' (sorprendido)' : '')).join(', ') + '. ' + lineas.join(' '), 'combate');
    siguienteTurno();
    return ok();
  }
  function vivo(o) {
    const c = combatienteDe(o.id); if (!c) return false;
    if (c.tipo === 'pj') return !c.pj.muerto && !c.pj.inconsciente;
    return c.o.enemigo.vida > 0;
  }
  function siguienteTurno() {
    const cb = C(); if (!cb) return;
    for (let n = 0; n < cb.orden.length * 2 + 2; n++) {
      cb.turno++;
      if (cb.turno >= cb.orden.length) { cb.turno = 0; cb.ronda++; }
      const o = cb.orden[cb.turno];
      if (!vivo(o)) continue;
      if (o.sorprendido && cb.ronda === 1) continue;
      cb.usados = { mov: 0, acc: false, menor: false, corre: false };
      const c = combatienteDe(o.id); if (c.tipo === 'pj') { c.pj.temp.escudo = 0; }
      return;
    }
  }
  const actual = () => C() && C().orden[C().turno];
  function esTurno(idc) { const a = actual(); return a && a.id === idc; }
  const posDe = c => c.tipo === 'pj' ? c.pj.pos : c.o;
  const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

  function moverEnCombate(idc, x, y, costo) {
    if (!esTurno(idc)) return err('No es tu turno.');
    const cb = C(), c = combatienteDe(idc), dv = c.tipo === 'pj' ? der(c.pj) : null;
    const max = (cb.usados.corre ? 12 : 6) / (dv && dv.sobrecarga ? 2 : 1);
    costo = Math.max(1, Math.round(+costo || 1));
    if (cb.usados.mov + costo > max) return err('Solo te quedan ' + (max - cb.usados.mov) + ' casillas de movimiento.');
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > 99 || y > 99) return err('Casilla no válida.');
    const p = posDe(c); p.x = x; p.y = y; cb.usados.mov += costo;
    return ok();
  }
  function correr(idc) { if (!esTurno(idc)) return err('No es tu turno.'); const cb = C(); if (cb.usados.acc) return err('Ya usaste tu acción.'); cb.usados.acc = true; cb.usados.corre = true; return ok(); }

  function atacar(idc, objetivo, poder) {
    if (!esTurno(idc)) return err('No es tu turno.');
    const cb = C(), A = combatienteDe(idc), B = combatienteDe(objetivo);
    if (!B || !cb.orden.some(o => o.id === objetivo) || !vivo({ id: objetivo })) return err('Objetivo no válido.');
    if (A.tipo === 'en') return ataqueEnemigo(A.o, B);
    const pj = A.pj, dv = der(pj);
    if (poder === 'sanacion' || poder === 'escudo_runico') return usarPoder(pj, poder, B);
    if (cb.usados.acc) return err('Ya usaste tu acción este turno.');
    if (B.tipo !== 'en') return err('Ataca a un enemigo.');
    const en = B.o.enemigo, d = dist(pj.pos, B.o);
    let atr, dado, alcance, extraDano = 0, etiqueta, modo = null;
    if (poder === 'proyectil') {
      const r = R.rango(pj, 'proyectil'); if (!r) return err('No conoces ese poder.');
      if (pj.energia < 1) return err('No te queda Energía.');
      pj.energia--; atr = 'mente'; dado = r >= 2 ? 'd12' : 'd8'; alcance = 12; etiqueta = 'Proyectil arcano';
    } else {
      const arma = dv.arma || { nombre: 'Puños', dado: 'd4' };
      atr = arma.dist ? 'agilidad' : 'fuerza'; dado = arma.dado; etiqueta = arma.nombre;
      if (pj.temp.bestial && !arma.dist) { dado = 'd8'; etiqueta = 'Garras'; }
      alcance = arma.dist ? 24 : 1;
      if (arma.dist && d > 12 && !R.rango(pj, 'tirador')) modo = 'desventaja';
      if (!arma.dist) extraDano += R.rango(pj, 'golpe') >= 2 ? 4 : R.rango(pj, 'golpe') >= 1 ? 2 : 0;
      if (arma.dist && R.rango(pj, 'tirador') >= 2) extraDano += 0;
    }
    if (d > alcance) return err('Está fuera de alcance (' + d + ' casillas; alcance ' + alcance + ').');
    cb.usados.acc = true;
    const fuerzaExtra = pj.temp.bestial && atr === 'fuerza' ? 2 : 0;
    const bonoAtr = dv.A[atr] + fuerzaExtra;
    const esc = R.escala(dv.NE, en.calc.NE);
    const bonoTirador = (atr === 'agilidad' && R.rango(pj, 'tirador') >= 2) ? 2 : 0;
    if (pj.temp.bendicion) { modo = D.combinar(true, modo === 'desventaja'); pj.temp.bendicion = false; }
    const r = D.d20(modo);
    const total = r.nat + bonoAtr + esc + dv.penal + bonoTirador;
    const critMin = (atr === 'fuerza' && R.rango(pj, 'golpe') >= 3) ? 19 : 20;
    const crit = r.nat >= critMin, impacta = r.nat !== 1 && (crit || total >= en.calc.defensa);
    let txt = pj.nombre + ' ataca a ' + B.o.nombre + ' con ' + etiqueta + ': d20 ' + (r.dados.length > 1 ? '[' + r.dados.join(', ') + '] ' : '') + r.nat + ' → ' + total + ' contra Defensa ' + en.calc.defensa;
    if (impacta) {
      let expr = dado + '+' + (bonoAtr + dv.bonoNivel + extraDano);
      (dv.arma && poder !== 'proyectil' ? dv.arma.runas || [] : []).forEach(ru => { if (['fuego', 'hielo', 'tormenta'].includes(ru)) expr += '+d4'; });
      if (pj.temp.encantado && poder !== 'proyectil') expr += '+' + pj.temp.encantado;
      if (crit) expr = D.duplicarDados(expr);
      const t = D.tirar(expr); const dano = Math.max(1, t.total);
      en.vida = Math.max(0, en.vida - dano);
      txt += crit ? ' · ¡CRÍTICO! ' : ' · impacta: ';
      txt += dano + ' de daño (' + t.detalle + '). ' + B.o.nombre + ' queda con ' + en.vida + '/' + en.calc.vidaMax + '.';
      if (en.vida <= 0) { txt += ' ¡' + B.o.nombre + ' cae!'; cb.px += en.calc.px; cb.vencidos.push(B.o.id); }
    } else txt += r.nat === 1 ? ' · 1 natural: falla con una complicación.' : ' · falla.';
    log(txt, 'combate');
    finSiTermino();
    return ok();
  }
  function usarPoder(pj, poder, B) {
    const cb = C(), dv = der(pj), r = R.rango(pj, poder);
    if (!r) return err('No conoces ese poder.');
    if (pj.energia < 1) return err('No te queda Energía.');
    if (poder === 'escudo_runico') {
      if (cb.usados.menor) return err('Ya usaste tu acción menor.');
      const obj = r >= 2 && B && B.tipo === 'pj' ? B.pj : pj;
      cb.usados.menor = true; pj.energia--; obj.temp.escudo = r >= 2 ? 3 : 2;
      log(pj.nombre + ' alza un escudo rúnico sobre ' + (obj === pj ? 'sí mismo' : obj.nombre) + ': +' + obj.temp.escudo + ' a Defensa hasta su siguiente turno.', 'combate');
      return ok();
    }
    if (poder === 'sanacion') {
      if (cb.usados.acc) return err('Ya usaste tu acción.');
      if (!B || B.tipo !== 'pj') return err('Sana a un aliado.');
      const alc = r >= 2 ? 6 : 1; if (dist(pj.pos, B.pj.pos) > alc) return err('Tienes que estar a ' + alc + ' casilla(s).');
      cb.usados.acc = true; pj.energia--;
      const t = D.tirar('d8+' + (dv.A.espiritu + dv.bonoNivel)); const dvB = der(B.pj);
      B.pj.vida = Math.min(dvB.vida, B.pj.vida + t.total); B.pj.inconsciente = false;
      log(pj.nombre + ' sana a ' + B.pj.nombre + ': +' + t.total + ' de Vida (' + t.detalle + ').', 'combate');
      return ok();
    }
    return err('Poder no válido.');
  }
  function poderEscena(idc, poder) {
    if (!esTurno(idc)) return err('No es tu turno.');
    const pj = pjs.get(idc); if (!pj) return err('Solo los personajes.');
    const r = R.rango(pj, poder); if (!r) return err('No conoces ese poder.');
    if (pj.energia < 1) return err('No te queda Energía.');
    const cb = C(); if (cb.usados.acc) return err('Ya usaste tu acción.');
    cb.usados.acc = true; pj.energia--;
    if (poder === 'encantar') pj.temp.encantado = r >= 2 ? '2d6' : 'd6';
    if (poder === 'bestial') pj.temp.bestial = true;
    log(pj.nombre + ' usa ' + R.TALENTO[poder].nombre + ' (' + R.TALENTO[poder].r[r - 1] + ').', 'combate');
    return ok();
  }
  function accionMenor(idc, uid) {
    if (!esTurno(idc)) return err('No es tu turno.');
    const cb = C(); if (cb.usados.menor) return err('Ya usaste tu acción menor.');
    const res = usar(idc, uid); if (res.ok) cb.usados.menor = true; return res;
  }
  function ataqueEnemigo(o, B) {
    const cb = C(); if (cb.usados.acc) return err('Ese enemigo ya atacó en este turno.');
    if (B.tipo !== 'pj') return err('Los enemigos atacan a personajes.');
    const pj = B.pj, dv = der(pj), en = o.enemigo;
    cb.usados.acc = true;
    const esc = R.escala(en.calc.NE, dv.NE);
    const r = D.d20(null), total = r.nat + en.calc.ataque + esc;
    const def = dv.defensa + (pj.temp.escudo || 0);
    let txt = o.nombre + ' ataca a ' + pj.nombre + ': d20 ' + r.nat + ' → ' + total + ' contra Defensa ' + def;
    if (r.nat !== 1 && (r.nat === 20 || total >= def)) {
      let expr = en.calc.dano; if (r.nat === 20) expr = D.duplicarDados(expr);
      const t = D.tirar(expr), dano = Math.max(1, t.total);
      pj.vida = Math.max(0, pj.vida - dano);
      txt += (r.nat === 20 ? ' · ¡CRÍTICO! ' : ' · impacta: ') + dano + ' de daño (' + t.detalle + '). ' + pj.nombre + ' queda con ' + pj.vida + '.';
      if (pj.vida <= 0) {
        pj.inconsciente = true; pj.heridas = (pj.heridas || 0) + 1;
        txt += ' ¡' + pj.nombre + ' cae inconsciente y gana 1 Herida (' + pj.heridas + '/3)!';
        if (pj.heridas >= 3) { pj.muerto = true; txt += ' ' + pj.nombre + ' muere.'; }
      }
    } else txt += ' · falla.';
    log(txt, 'combate');
    finSiTermino();
    return ok();
  }
  function finSiTermino() {
    const cb = C(); if (!cb) return;
    const quedanEn = cb.orden.some(o => !pjs.has(o.id) && vivo(o));
    const quedanPj = cb.orden.some(o => pjs.has(o.id) && vivo(o));
    if (!quedanEn || !quedanPj) log(!quedanEn ? 'No quedan enemigos en pie. El DM puede terminar el combate.' : 'Todos los personajes han caído. El DM decide qué pasa.', 'combate');
  }
  function terminarTurno(idc, esDM) {
    if (!esDM && !esTurno(idc)) return err('No es tu turno.');
    siguienteTurno(); return ok();
  }
  function terminarCombate() {
    const cb = C(); if (!cb) return err('No hay combate.');
    const ids = [...new Set(cb.orden.filter(o => pjs.has(o.id)).map(o => o.id))];
    const lineas = [];
    for (const pid of ids) {
      const pj = pjs.get(pid); pj.temp = {};
      if (pj.inconsciente && !pj.muerto) { pj.inconsciente = false; pj.vida = 1; lineas.push(pj.nombre + ' despierta con 1 de Vida.'); }
      if (cb.px && !pj.muerto) { pj.px = (pj.px || 0) + cb.px; R.subirNivel(pj).forEach(a => lineas.push(a)); }
    }
    for (const oid of cb.vencidos) {
      const o = E.objetos.find(q => q.id === oid); if (!o) continue;
      if ((o.contenido && o.contenido.length) || o.esquirlas) { o.tipo = 'cofre'; o.nombre = 'Botín de ' + o.nombre; delete o.enemigo; }
      else E.objetos.splice(E.objetos.indexOf(o), 1);
    }
    log('Fin del combate.' + (cb.px ? ' Cada personaje gana ' + cb.px + ' PX.' : '') + ' ' + lineas.join(' '), 'combate');
    E.combate = null; return ok();
  }

  // ---------- epopeyas y observatorio ----------
  function estadoPortal(pj, ep) {
    const p = (pj.portales || {})[ep.id] || { visitado: false, completado: 0 };
    const l = lugarPorNombre(ep.lugar);
    let puede = 'ir', motivo = 'Aún no has ido en persona a este portal.';
    if (ep.sellado) { puede = 'sellado'; motivo = ep.llave ? 'Sellado: necesita ' + ep.llave + '.' : 'Sellado: necesita su llave.'; }
    else if (R.portalesQuePuedeAbrir(pj.nivel) < (ep.rango || 1)) { puede = 'nivel'; motivo = 'Tu nivel solo abre portales hasta el rango ' + R.ROMANO(R.portalesQuePuedeAbrir(pj.nivel)) + '.'; }
    else if (p.completado && !ep.repetible) { puede = 'hecha'; motivo = 'Ya la completaste y no se puede repetir.'; }
    else if (p.completado) { puede = 'repetir'; motivo = 'Ya la completaste. Puedes repetirla desde aquí.'; }
    else if (p.visitado) { puede = 'entrar'; motivo = 'Ya estuviste en el portal: puedes entrar desde aquí.'; }
    return { visitado: !!p.visitado, completado: p.completado || 0, puede, motivo, x: l ? l.x : null, y: l ? l.y : null };
  }
  function pedirEpopeya(pjId, epId, desde) {
    const pj = pjs.get(pjId), ep = epopeyas.find(e => e.id === epId); if (!pj || !ep) return err('Esa epopeya no existe.');
    if (E.epopeya) return err('Ya hay una epopeya en curso. Espera a que se cierre el portal.');
    const st = estadoPortal(pj, ep);
    if (desde === 'observatorio') {
      if (!(pj.pos.cx === VALDREN.x && pj.pos.cy === VALDREN.y)) return err('Tienes que estar en el Observatorio de Portales de Valdren.');
      if (!['entrar', 'repetir'].includes(st.puede)) return err(st.motivo);
    } else {
      if (!(pj.pos.cx === st.x && pj.pos.cy === st.y)) return err('Tienes que estar en el portal.');
      if (['sellado', 'nivel', 'hecha'].includes(st.puede)) return err(st.motivo);
    }
    if (E.solicitudes.some(s => s.tipo === 'epopeya' && s.estado === 'pendiente' && s.epId === epId)) return err('Ya hay una solicitud para esta epopeya.');
    const grupoIds = E.grupo.miembros.includes(pjId) ? E.grupo.miembros.slice() : [pjId];
    solicitud(pjId, 'epopeya', 'Quiere entrar a «' + ep.nombre + '» desde ' + (desde === 'observatorio' ? 'el Observatorio de Portales' : 'el portal') + (st.puede === 'repetir' ? ' (repetir)' : ''), { epId, jugadores: grupoIds, desde });
    log(pj.nombre + ' pide entrar a la epopeya «' + ep.nombre + '». El DM decide si se juega en tablero digital o físico.');
    return ok();
  }
  function abrirEpopeya(solId, modo, jugadores) {
    const s = E.solicitudes.find(q => q.id === solId && q.tipo === 'epopeya'); if (!s) return err('Solicitud no encontrada.');
    const ep = epopeyas.find(e => e.id === s.epId); if (!ep) return err('Epopeya no encontrada.');
    if (E.epopeya) return err('Ya hay una epopeya en curso.');
    const js = (jugadores && jugadores.length ? jugadores : s.jugadores).filter(j => pjs.has(j));
    s.estado = 'aprobada';
    E.epopeya = { id: ep.id, nombre: ep.nombre, modo: modo === 'fisico' ? 'fisico' : 'digital', jugadores: js, avatares: {}, inicio: Date.now(), tablero: { w: 30, h: 30, celdas: '#'.repeat(900) }, fichas: [] };
    js.forEach(j => { delete E.acciones[j]; E.grupo.miembros = E.grupo.miembros.filter(m => m !== j); if (E.grupo.lider === j) E.grupo.lider = E.grupo.miembros[0] || null; });
    log('Se abre el portal de «' + ep.nombre + '» para ' + js.map(nom).join(', ') + '. Se juega en tablero ' + (E.epopeya.modo === 'fisico' ? 'FÍSICO' : 'DIGITAL') + '. Cada quien crea su avatar.');
    return ok();
  }
  function crearAvatar(pjId, d) {
    const ep = E.epopeya; if (!ep || !ep.jugadores.includes(pjId)) return err('No estás en la epopeya.');
    const vals = R.ATRIBUTOS.map(a => +((d.atributos || {})[a]));
    if (vals.slice().sort((a, b) => b - a).join() !== R.REPARTO.join()) return err('Reparte +3, +2, +1 y 0.');
    const def = epopeyas.find(e => e.id === ep.id) || {};
    const av = { nombre: String(d.nombre || 'Avatar').slice(0, 40), clase: String(d.clase || '').slice(0, 40), nivel: def.nivelAvatar || 1, atributos: {}, talentos: {}, inventario: [], heridas: 0 };
    R.ATRIBUTOS.forEach(a => av.atributos[a] = +d.atributos[a]);
    const dv = R.derivados(av, REINO_REGION, OBJ); av.vida = dv.vida; av.vidaMax = dv.vida; av.energia = dv.energia; av.defensa = dv.defensa;
    ep.avatares[pjId] = av;
    if (!ep.fichas.some(f => f.pj === pjId)) ep.fichas.push({ id: 'fi_' + id(), pj: pjId, nombre: av.nombre, tipo: 'pj', x: 2 + ep.fichas.length, y: 2 });
    log(nom(pjId) + ' cruza como ' + av.nombre + (av.clase ? ' (' + av.clase + ')' : '') + '.');
    return ok();
  }
  function tablero(d, esDM, pjId) {
    const ep = E.epopeya; if (!ep) return err('No hay epopeya.');
    if (d.pintar && esDM) {
      const arr = ep.tablero.celdas.split('');
      for (const [x, y] of d.pintar) if (x >= 0 && y >= 0 && x < ep.tablero.w && y < ep.tablero.h) arr[y * ep.tablero.w + x] = ['.', '#', '~', '+', ' '].includes(d.con) ? d.con : '.';
      ep.tablero.celdas = arr.join(''); return ok();
    }
    if (d.ficha) {
      const f = ep.fichas.find(q => q.id === d.ficha); if (!f) return err('Ficha no encontrada.');
      if (!esDM && f.pj !== pjId) return err('Solo mueves tu ficha.');
      if (d.borrar && esDM) { ep.fichas = ep.fichas.filter(q => q !== f); return ok(); }
      f.x = Math.max(0, Math.min(ep.tablero.w - 1, +d.x | 0)); f.y = Math.max(0, Math.min(ep.tablero.h - 1, +d.y | 0)); return ok();
    }
    if (d.nuevaFicha && esDM) { ep.fichas.push({ id: 'fi_' + id(), nombre: String(d.nombre || 'Enemigo').slice(0, 30), tipo: 'en', x: +d.x | 0, y: +d.y | 0 }); return ok(); }
    if (d.avatarVida != null) { const av = ep.avatares[d.pj || pjId]; if (!av || (!esDM && d.pj && d.pj !== pjId)) return err('Avatar no encontrado.'); av.vida = Math.max(0, Math.min(av.vidaMax, +d.avatarVida | 0)); return ok(); }
    return err('Acción de tablero no válida.');
  }
  function cerrarEpopeya(d) {
    const ep = E.epopeya; if (!ep) return err('No hay epopeya abierta.');
    const def = epopeyas.find(e => e.id === ep.id) || { rango: 1 };
    const lineas = [];
    for (const pid of ep.jugadores) {
      const pj = pjs.get(pid); if (!pj) continue;
      const murio = (d.muertos || []).includes(pid);
      const r = R.regreso({ rango: def.rango || 1, dificultad: d.dificultad || def.dificultad || 'normal', resultado: d.resultado || 'completada', secundarios: +d.secundarios || 0, hazanas: +((d.hazanas || {})[pid] || d.hazanasTodos || 0), murio });
      pj.px = (pj.px || 0) + r.px; pj.esquirlas += r.esquirlas; if (r.fractura) pj.fractura = true;
      pj.portales[ep.id] = pj.portales[ep.id] || { visitado: true, completado: 0 };
      pj.portales[ep.id].visitado = true;
      if (!murio && (d.resultado || 'completada') === 'completada') pj.portales[ep.id].completado++;
      lineas.push(pj.nombre + ': +' + r.px + ' PX, +' + r.esquirlas + ' esquirlas' + (r.objetos && !murio ? ', pueden cruzar ' + r.objetos + ' objetos (' + r.rareza + ')' : '') + (r.eco ? ', gana un eco' : '') + (r.fractura ? ', vuelve con una Fractura' : '') + '.');
      R.subirNivel(pj).forEach(a => lineas.push(a));
    }
    log('El Regreso de «' + ep.nombre + '» (' + (d.resultado || 'completada') + ', ' + (d.dificultad || def.dificultad || 'normal') + '). ' + lineas.join(' ') + ' El DM entrega el botín y los ecos desde su panel.');
    E.epopeya = null; return ok();
  }

  // ---------- lo que ve cada quien ----------
  const cheb = (a, b) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  function visibleParaPJ(pj, pos) {
    if (pj.pos.nivel === 'local') return pos.nivel === 'local' && pos.cx === pj.pos.cx && pos.cy === pj.pos.cy && pos.sx === pj.pos.sx && pos.sy === pj.pos.sy;
    return cheb(pj.pos, pos) <= 5;
  }
  function resumenPJ(p, completo) {
    const dv = der(p);
    const base = { id: p.id, nombre: p.nombre, nivel: p.nivel, pos: p.pos, vida: p.vida, vidaMax: dv.vida, inconsciente: !!p.inconsciente, muerto: !!p.muerto, cuenta: p.cuenta };
    return completo ? Object.assign(base, { energia: p.energia, energiaMax: dv.energia, heridas: p.heridas, fractura: p.fractura, esquirlas: p.esquirlas, px: p.px, defensa: dv.defensa, oficio: p.oficio, inventario: p.inventario, talentos: p.talentos }) : base;
  }
  function vista(cuenta, online) {
    const dm = cuenta.rol === 'dm';
    const pj = dm ? null : [...pjs.values()].find(p => p.cuenta === cuenta.id) || null;
    const act = activos(online);
    const nombreCombatiente = idc => { const c = combatienteDe(idc); return c ? (c.pj || c.o).nombre : '¿?'; };
    const comb = E.combate && {
      lugar: E.combate.lugar, ronda: E.combate.ronda, actual: actual() ? actual().id : null, usados: E.combate.usados, px: E.combate.px,
      orden: E.combate.orden.map(o => ({ id: o.id, nombre: nombreCombatiente(o.id), ini: o.ini, sorprendido: o.sorprendido, vivo: vivo(o), pj: pjs.has(o.id) }))
    };
    const v = {
      yo: { id: cuenta.id, usuario: cuenta.usuario, rol: cuenta.rol }, dia: E.dia, hora: E.hora, grupo: E.grupo,
      esperando: act.filter(p => !E.acciones[p.id]).map(p => p.nombre), listos: act.filter(p => E.acciones[p.id]).map(p => p.nombre),
      combate: comb, contratos: E.contratos, pruebas: E.pruebas.filter(p => dm || (pj && p.pjId === pj.id)),
      log: E.log.filter(l => dm || !l.para || (pj && Array.isArray(l.para) && l.para.includes(pj.id))).slice(-120),
      epopeyas: epopeyas.map(ep => Object.assign({ id: ep.id, nombre: ep.nombre, lugar: ep.lugar, rango: ep.rango, dificultad: ep.dificultad, repetible: !!ep.repetible, desc: ep.desc, mundo: ep.mundo, objetivo: ep.objetivo, nivelAvatar: ep.nivelAvatar, sellado: !!ep.sellado }, pj ? { estado: estadoPortal(pj, ep) } : {}))
    };
    if (dm) {
      v.pjs = [...pjs.values()].map(p => Object.assign(resumenPJ(p, true), { online: online.has(p.cuenta), accion: E.acciones[p.id] || null }));
      v.objetos = E.objetos; v.solicitudes = E.solicitudes.filter(s => s.estado === 'pendiente'); v.acciones = E.acciones; v.epopeya = E.epopeya;
    } else if (pj) {
      v.pj = Object.assign({}, pj, { derivados: der(pj), accion: E.acciones[pj.id] || null });
      v.otros = [...pjs.values()].filter(p => p.id !== pj.id && visibleParaPJ(pj, p.pos)).map(p => resumenPJ(p, false));
      v.objetos = E.objetos.filter(o => !o.oculto && visibleParaPJ(pj, o)).map(o => {
        const c = Object.assign({}, o);
        if (o.enemigo) c.enemigo = { categoria: o.enemigo.categoria, vida: o.enemigo.vida, vidaMax: o.enemigo.calc ? o.enemigo.calc.vidaMax : o.enemigo.vida, rasgo: o.enemigo.rasgo };
        delete c.contenido; return c;
      });
      v.solicitudes = E.solicitudes.filter(s => s.pjId === pj.id).slice(-10);
      if (E.epopeya && E.epopeya.jugadores.includes(pj.id)) v.epopeya = E.epopeya;
    }
    return v;
  }

  return {
    crearPersonaje, der, ponerAccion, cancelarAccion, resolver, grupo, equipar, usar, soltar, engarzar, recoger, comprar, vender, servicio, mejorar,
    tirada, pedirPrueba, sePuede, decidir, objetoDM, moverPJ, ajustarPJ, iniciarCombate, moverEnCombate, correr, atacar, poderEscena, accionMenor,
    terminarTurno, terminarCombate, estadoPortal, pedirEpopeya, abrirEpopeya, crearAvatar, tablero, cerrarEpopeya, vista, log, activos, enCombate, combatienteDe, actual,
    contrato: (d) => { if (d.borrar) E.contratos = E.contratos.filter(c => c.id !== d.borrar); else E.contratos.push({ id: id(), titulo: String(d.titulo || '').slice(0, 80), texto: String(d.texto || '').slice(0, 400), pago: String(d.pago || '').slice(0, 60) }); return ok(); },
    aceptarContrato: (pjId, cid) => { const c = E.contratos.find(q => q.id === cid); if (!c) return err('Ese contrato ya no está.'); solicitud(pjId, 'contrato', 'Acepta el contrato «' + c.titulo + '»'); log(nom(pjId) + ' acepta el contrato «' + c.titulo + '».'); return ok(); },
    narrar: (txt) => { log(String(txt).slice(0, 1000), 'dm'); return ok(); },
    chat: (quien, txt) => { log(quien + ': ' + String(txt).slice(0, 500), 'chat'); return ok(); }
  };
});
