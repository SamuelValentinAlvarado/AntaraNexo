// Sistema del Nexo · reglas (según el Manual del Sistema del Nexo)
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.NexoReglas = f(); })(this, function () {
  const ATRIBUTOS = ['fuerza', 'agilidad', 'mente', 'espiritu'];
  const NOMBRE_ATR = { fuerza: 'Fuerza', agilidad: 'Agilidad', mente: 'Mente', espiritu: 'Espíritu' };
  const USO_ATR = { fuerza: 'Golpear cuerpo a cuerpo, cargar, romper, aguantar', agilidad: 'Esquivar, disparar, saltar, esconderse', mente: 'Magia arcana, tecnología, saber, acertijos', espiritu: 'Runas, magia divina, convencer, resistir el miedo' };
  const REPARTO = [3, 2, 1, 0];
  const ATR_MAX = 6;
  const DIFICULTADES = { 'Fácil': 10, 'Normal': 15, 'Difícil': 20, 'Heroica': 25 };

  // ---------- reinos y escala de poder ----------
  const REINOS = [
    { n: 'Mortal', min: 1, max: 19 }, { n: 'Despertar', min: 20, max: 39 }, { n: 'Ascensión', min: 40, max: 59 },
    { n: 'Divinidad', min: 60, max: 99 }, { n: 'Origen', min: 100, max: Infinity }];
  const CUELLOS = [19, 39, 59, 99];
  const reinoDeNivel = n => n >= 100 ? 4 : n >= 60 ? 3 : n >= 40 ? 2 : n >= 20 ? 1 : 0;
  // supresión: en una zona de un reino menor el nivel baja al techo de ese reino
  const nivelEfectivo = (nivel, reinoZona) => reinoDeNivel(nivel) > reinoZona ? REINOS[reinoZona].max : nivel;
  // presión: −2 por cada reino de diferencia si la zona es de un reino mayor
  const presion = (nivel, reinoZona) => Math.min(0, -2 * (reinoZona - reinoDeNivel(nivel)));
  const escala = (neA, nivelB) => Math.max(-4, Math.min(4, Math.trunc((neA - nivelB) / 5)));
  const pxParaSubir = n => Math.floor(100 * n * (1 + n / 10));
  const portalesQuePuedeAbrir = n => Math.floor(n / 10) + 1;
  const ROMANO = n => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][n] || String(n);

  // ---------- talentos (los del manual; cada mundo puede tener los suyos) ----------
  const TALENTOS = [
    { id: 'golpe', nombre: 'Golpe poderoso', fuente: 'Marcial', tipo: 'Pasivo', r: ['+2 al daño cuerpo a cuerpo', '+4 al daño', 'Crítico con 19 o 20'] },
    { id: 'tirador', nombre: 'Tirador', fuente: 'Marcial', tipo: 'Pasivo', r: ['Sin desventaja a larga distancia', '+2 a ataques a distancia', 'Con 1 de Energía, dispara a dos objetivos'] },
    { id: 'guardian', nombre: 'Guardián', fuente: 'Marcial', tipo: 'Pasivo', r: ['+1 a Defensa', 'Reacción: recibe un ataque dirigido a un aliado junto a él', '+2 a Defensa y los aliados junto a él +1'] },
    { id: 'proyectil', nombre: 'Proyectil arcano', fuente: 'Arcano', tipo: 'Poder', atr: 'mente', alcance: 12, r: ['Ataque con Mente a 12 casillas: d8 + Mente + bono de nivel', 'd12 en lugar de d8', 'Dos proyectiles a objetivos distintos'] },
    { id: 'escudo_runico', nombre: 'Escudo rúnico', fuente: 'Rúnico', tipo: 'Poder', r: ['Acción menor: +2 a Defensa hasta su siguiente turno', '+3, y puede dárselo a un aliado', 'Puede usarlo como reacción'] },
    { id: 'sanacion', nombre: 'Sanación', fuente: 'Divino', tipo: 'Poder', atr: 'espiritu', r: ['Al tocar: cura d8 + Espíritu + bono de nivel', 'A 6 casillas', 'A todos los aliados a 2 casillas'] },
    { id: 'encantar', nombre: 'Encantar arma', fuente: 'Arcano o Rúnico', tipo: 'Poder', r: ['Un arma hace +d6 de daño elemental durante una escena', '+2d6', 'Además quema, congela o electrocuta'] },
    { id: 'dron', nombre: 'Dron de combate', fuente: 'Tecnológico', tipo: 'Poder', atr: 'mente', r: ['Un dron ataca cada turno con Mente: d6 + bono de nivel', 'd8, y vuela', 'Dos drones'] },
    { id: 'bestial', nombre: 'Forma bestial', fuente: 'Natural', tipo: 'Poder', r: ['Durante una escena, +2 a Fuerza y garras de d8', 'También +2 a Defensa', 'Elige una forma que vuela o que nada'] },
    { id: 'sombra', nombre: 'Sombra', fuente: 'Marcial', tipo: 'Pasivo', r: ['Ventaja en sigilo', 'Se mueve en sigilo a velocidad completa', 'Atacar desde el sigilo suma +2d6'] },
    { id: 'mando', nombre: 'Voz de mando', fuente: 'Social', tipo: 'Pasivo', r: ['+2 a convencer e intimidar', 'Con 1 de Energía, un aliado repite una tirada', 'Una vez por epopeya, un enemigo común se rinde'] },
    { id: 'explorador', nombre: 'Explorador de mundos', fuente: 'Natural', tipo: 'Pasivo', r: ['Ventaja para orientarse y rastrear', 'Nunca lo sorprenden en zonas salvajes', 'Sabe un dato útil de cada zona nueva'] }
  ];
  const TALENTO = Object.fromEntries(TALENTOS.map(t => [t.id, t]));
  const rango = (pj, id) => (pj.talentos && pj.talentos[id]) || 0;

  // ---------- objetos equipados ----------
  function equipado(pj, OBJ) {
    const out = { arma: null, armadura: null, escudo: null };
    for (const it of pj.inventario || []) {
      if (!it.equipado) continue;
      const o = OBJ.get(it.id); if (!o) continue;
      if (o.tipo === 'arma' && !out.arma) out.arma = Object.assign({}, o, it);
      if (o.tipo === 'armadura' && !out.armadura) out.armadura = Object.assign({}, o, it);
      if (o.tipo === 'escudo' && !out.escudo) out.escudo = Object.assign({}, o, it);
    }
    return out;
  }
  function cargaUsada(pj, OBJ) {
    let n = 0;
    for (const it of pj.inventario || []) { const o = OBJ.get(it.id); if (!o) continue; n += (o.espacios || 0) * (o.paquete ? Math.ceil((it.cant || 1) / o.paquete) : (it.cant || 1)); }
    return n;
  }

  // ---------- valores calculados ----------
  function derivados(pj, reinoZona, OBJ) {
    const A = Object.assign({ fuerza: 0, agilidad: 0, mente: 0, espiritu: 0 }, pj.atributos);
    const NE = nivelEfectivo(pj.nivel || 1, reinoZona || 0);
    const eq = equipado(pj, OBJ);
    const runas = []; [eq.arma, eq.armadura, eq.escudo].forEach(o => o && (o.runas || []).forEach(r => runas.push({ en: o.tipo, r })));
    const armadura = eq.armadura ? eq.armadura.def || 0 : 0, escudo = eq.escudo ? 1 : 0;
    const guard = rango(pj, 'guardian') >= 3 ? 2 : rango(pj, 'guardian') >= 1 ? 1 : 0;
    const vidaRuna = runas.some(x => x.r === 'vida' && x.en !== 'arma') ? 2 : 0;
    const usada = cargaUsada(pj, OBJ), carga = 8 + A.fuerza + (pj.inventario || []).some(i => i.id === 'mula') * 6;
    const heridas = (pj.heridas || 0), fractura = pj.fractura ? 1 : 0;
    return {
      NE, reino: REINOS[reinoDeNivel(pj.nivel || 1)].n,
      vida: 10 + A.fuerza * 2 + (NE - 1) * 2 + vidaRuna,
      defensa: 10 + A.agilidad + armadura + escudo + guard,
      energia: 3 + Math.max(A.mente, A.espiritu) + Math.floor(NE / 5),
      bonoNivel: Math.floor(NE / 2),
      iniciativa: A.agilidad + (runas.some(x => x.r === 'tormenta' && x.en !== 'arma') ? 1 : 0),
      carga, cargaUsada: usada, sobrecarga: usada > carga,
      penal: -heridas - fractura + presion(pj.nivel || 1, reinoZona || 0),
      presion: presion(pj.nivel || 1, reinoZona || 0),
      pxSiguiente: CUELLOS.includes(pj.nivel || 1) ? null : pxParaSubir(pj.nivel || 1),
      portales: portalesQuePuedeAbrir(pj.nivel || 1),
      arma: eq.arma, armadura: eq.armadura, escudo: eq.escudo, A
    };
  }

  // ---------- subir de nivel ----------
  // Los PX se gastan al subir. En 19, 39, 59 y 99 se queda esperando la Prueba de Avance.
  function subirNivel(pj) {
    const avisos = [];
    for (;;) {
      if (CUELLOS.includes(pj.nivel) && !pj.avanceSuperado) break;
      const coste = pxParaSubir(pj.nivel);
      if ((pj.px || 0) < coste) break;
      pj.px -= coste; pj.nivel += 1; pj.avanceSuperado = false;
      pj.puntosTalento = (pj.puntosTalento || 0) + 1;
      if (pj.nivel % 3 === 0) pj.mejorasAtributo = (pj.mejorasAtributo || 0) + 1;
      avisos.push(pj.nombre + ' sube a nivel ' + pj.nivel + '.');
    }
    if (CUELLOS.includes(pj.nivel) && !pj.avanceSuperado && (pj.px || 0) >= pxParaSubir(pj.nivel)) avisos.push(pj.nombre + ' necesita superar una Prueba de Avance para pasar del nivel ' + pj.nivel + '.');
    return avisos;
  }

  // ---------- monstruos ----------
  const DEF_MON = { 'débil': 10, 'normal': 12, 'blindado': 15, 'fortaleza': 18 };
  const ATK_MON = { 'torpe': 2, 'normal': 4, 'experto': 6, 'maestro': 8 };
  const CAT_MON = { esbirro: { vida: 0, px: 0.5, acciones: 1 }, normal: { vida: 1, px: 1, acciones: 1 }, 'élite': { vida: 2, px: 2, acciones: 2 }, jefe: { vida: 4, px: 4, acciones: 2 } };
  function monstruo(m, reinoZona) {
    const nivel = Math.max(1, +m.nivel || 1);
    const NE = nivelEfectivo(nivel, reinoZona || 0);
    const cat = CAT_MON[m.categoria] ? m.categoria : 'normal';
    const base = 8 + NE * 3;
    return {
      NE, categoria: cat,
      vidaMax: cat === 'esbirro' ? 1 : base * CAT_MON[cat].vida,
      defensa: DEF_MON[m.defensa] || 12,
      ataque: ATK_MON[m.ataque] || 4,
      dano: (m.fuerte ? 'd10' : 'd6') + '+' + Math.floor(NE / 2),
      acciones: CAT_MON[cat].acciones,
      px: Math.round(nivel * 10 * CAT_MON[cat].px)
    };
  }

  // ---------- epopeyas: El Regreso ----------
  const DIF_EPOPEYA = { normal: { mult: 1, extra: 0 }, 'difícil': { mult: 1.5, extra: 1 }, pesadilla: { mult: 3, extra: 2 } };
  const RESULTADO = { completada: 1, 'a medias': 0.5, fracaso: 0.1 };
  const RAREZAS = ['Común', 'Raro', 'Épico', 'Legendario', 'Mítico'];
  const pxBase = rango => rango <= 1 ? 150 : Math.round(50 * (10 * (rango - 1)) * (1 + (10 * (rango - 1)) / 10));
  function regreso({ rango, dificultad, resultado, secundarios, hazanas, murio }) {
    const dif = DIF_EPOPEYA[dificultad] || DIF_EPOPEYA.normal;
    const res = RESULTADO[resultado] != null ? RESULTADO[resultado] : 1;
    let px = pxBase(rango) * dif.mult * res * (1 + 0.10 * (secundarios || 0) + 0.05 * (hazanas || 0));
    if (murio) return { px: Math.floor(px * 0.1), esquirlas: 0, objetos: 0, eco: false, fractura: true, rareza: null };
    px = Math.floor(px);
    return { px, esquirlas: Math.floor(px / 10), objetos: rango + 1 + dif.extra, eco: resultado === 'completada', fractura: false, rareza: RAREZAS[Math.min(4, Math.max(0, rango <= 2 ? rango - 1 : Math.ceil(rango / 2)))] };
  }
  const costoFractura = rango => Math.floor(pxBase(rango) / 10);

  // ---------- crear un viajero ----------
  function validarCreacion(d) {
    const errores = [];
    if (!d || typeof d.nombre !== 'string' || d.nombre.trim().length < 2) errores.push('Ponle un nombre.');
    const vals = ATRIBUTOS.map(a => +((d.atributos || {})[a]));
    if (vals.slice().sort((a, b) => b - a).join() !== REPARTO.join()) errores.push('Reparte +3, +2, +1 y 0 entre los cuatro atributos.');
    const ts = d.talentos || {};
    let puntos = 0;
    for (const [id, r] of Object.entries(ts)) { if (!TALENTO[id] || r < 1 || r > 2) errores.push('Talento no válido.'); puntos += r; }
    if (puntos > 3) errores.push('Solo tienes 3 puntos de talento.');
    if (d.talentoOrigen && !TALENTO[d.talentoOrigen]) errores.push('Elige el talento de tu origen.');
    return errores;
  }

  return {
    ATRIBUTOS, NOMBRE_ATR, USO_ATR, REPARTO, ATR_MAX, DIFICULTADES, REINOS, CUELLOS, reinoDeNivel, nivelEfectivo, presion, escala,
    pxParaSubir, portalesQuePuedeAbrir, ROMANO, TALENTOS, TALENTO, rango, equipado, cargaUsada, derivados, subirNivel,
    DEF_MON, ATK_MON, CAT_MON, monstruo, DIF_EPOPEYA, RESULTADO, RAREZAS, pxBase, regreso, costoFractura, validarCreacion
  };
});
