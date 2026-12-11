// Sistema del Nexo · objetos y tiendas
// Precios en esquirlas. Una epopeya de rango I da unas 15 esquirlas, así que el equipo cuesta.
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.NexoObjetos = f(); })(this, function () {
  // tamaño: 'aldea' (se vende en todas partes), 'pueblo' (pueblos, puertos y capital), 'capital' (solo Valdren)
  const L = [
    // armas: ligera d4 (0 esp.), normal d6, pesada d8, a dos manos d10 (2 esp.)
    ['daga', 'Daga', 'arma', 0, 3, { dado: 'd4', tam: 'aldea', desc: 'Arma ligera. Se esconde fácil.' }],
    ['cuchillo', 'Cuchillo de caza', 'arma', 0, 2, { dado: 'd4', tam: 'aldea' }],
    ['honda', 'Honda', 'arma', 0, 1, { dado: 'd4', dist: true, tam: 'aldea', desc: 'A distancia, con piedras.' }],
    ['lanza', 'Lanza', 'arma', 1, 6, { dado: 'd6', tam: 'aldea' }],
    ['hacha_mano', 'Hacha de leñador', 'arma', 1, 5, { dado: 'd6', tam: 'aldea' }],
    ['espada', 'Espada', 'arma', 1, 10, { dado: 'd6', tam: 'pueblo' }],
    ['arco_corto', 'Arco corto', 'arma', 1, 10, { dado: 'd6', dist: true, tam: 'pueblo' }],
    ['arpon', 'Arpón', 'arma', 1, 6, { dado: 'd6', dist: true, tam: 'aldea', entorno: 'mar' }],
    ['pico', 'Pico de minero', 'arma', 1, 5, { dado: 'd6', tam: 'aldea', entorno: 'montana', desc: 'Sirve para picar roca y hielo.' }],
    ['hacha_guerra', 'Hacha de guerra', 'arma', 1, 14, { dado: 'd8', tam: 'pueblo' }],
    ['martillo', 'Martillo de guerra', 'arma', 1, 14, { dado: 'd8', tam: 'capital' }],
    ['arco_largo', 'Arco largo', 'arma', 1, 16, { dado: 'd8', dist: true, tam: 'capital', entorno: 'bosque' }],
    ['ballesta', 'Ballesta', 'arma', 1, 18, { dado: 'd8', dist: true, tam: 'capital' }],
    ['mandoble', 'Mandoble', 'arma', 2, 25, { dado: 'd10', manos: 2, tam: 'capital' }],
    ['alabarda', 'Alabarda', 'arma', 2, 22, { dado: 'd10', manos: 2, tam: 'capital' }],
    // armaduras y escudos
    ['gambeson', 'Gambesón acolchado', 'armadura', 1, 8, { def: 1, tam: 'aldea', desc: 'Armadura ligera: +1 a Defensa.' }],
    ['cuero', 'Armadura de cuero', 'armadura', 1, 10, { def: 1, tam: 'pueblo', desc: 'Armadura ligera: +1 a Defensa.' }],
    ['malla', 'Cota de malla', 'armadura', 1, 25, { def: 2, tam: 'pueblo', desc: 'Armadura media: +2 a Defensa.' }],
    ['placas', 'Armadura de placas', 'armadura', 2, 60, { def: 3, tam: 'capital', sigilo: true, desc: 'Armadura pesada: +3 a Defensa y desventaja en sigilo.' }],
    ['escudo_madera', 'Escudo de madera', 'escudo', 1, 6, { tam: 'aldea', desc: '+1 a Defensa.' }],
    ['escudo_hierro', 'Escudo de hierro', 'escudo', 1, 10, { tam: 'pueblo', desc: '+1 a Defensa.' }],
    // consumibles
    ['racion', 'Ración de viaje', 'consumible', 1, 1, { paquete: 3, tam: 'aldea', desc: 'Cada día de viaje gasta una. 3 raciones ocupan 1 espacio.' }],
    ['pescado', 'Pescado seco', 'consumible', 1, 1, { paquete: 3, tam: 'aldea', entorno: 'mar', racion: true, desc: 'Cuenta como ración. 3 ocupan 1 espacio.' }],
    ['pocion_menor', 'Poción de vida menor', 'consumible', 1, 6, { cura: '2d4+2', tam: 'aldea', desc: 'Cura 2d4 + 2. Beberla es una acción menor.' }],
    ['pocion', 'Poción de vida', 'consumible', 1, 15, { cura: '4d4+4', tam: 'capital', desc: 'Cura 4d4 + 4.' }],
    ['tonico', 'Tónico de energía', 'consumible', 1, 12, { energia: 2, tam: 'pueblo', desc: 'Recupera 2 de Energía.' }],
    ['antidoto', 'Antídoto', 'consumible', 1, 5, { tam: 'aldea', desc: 'Quita un veneno.' }],
    ['aceite', 'Frasco de aceite inflamable', 'consumible', 1, 4, { tam: 'pueblo', desc: 'Arrojadizo: 2d6 de fuego en 1 casilla.' }],
    // equipo
    ['antorchas', 'Antorchas', 'equipo', 1, 1, { paquete: 3, tam: 'aldea', desc: '3 antorchas ocupan 1 espacio.' }],
    ['cuerda', 'Cuerda (15 m)', 'equipo', 1, 2, { tam: 'aldea' }],
    ['odre', 'Odre de agua', 'equipo', 1, 1, { tam: 'aldea' }],
    ['saco', 'Saco de dormir', 'equipo', 1, 2, { tam: 'aldea' }],
    ['tienda', 'Tienda de campaña', 'equipo', 2, 6, { tam: 'pueblo' }],
    ['linterna', 'Linterna de aceite', 'equipo', 1, 5, { tam: 'pueblo' }],
    ['ganzuas', 'Ganzúas', 'equipo', 0, 8, { tam: 'capital', desc: 'Para abrir cerraduras.' }],
    ['kit_sanador', 'Kit de sanador', 'equipo', 1, 6, { tam: 'pueblo', desc: 'Ventaja para levantar a un aliado caído.' }],
    ['red', 'Red de pesca', 'equipo', 1, 3, { tam: 'aldea', entorno: 'mar' }],
    ['cana', 'Caña de pescar', 'equipo', 1, 2, { tam: 'aldea', entorno: 'mar' }],
    ['abrigo', 'Ropa de abrigo', 'equipo', 1, 6, { tam: 'aldea', entorno: 'montana', desc: 'Sin penalizaciones por frío en la nieve.' }],
    ['capa', 'Capa de viaje', 'equipo', 1, 3, { tam: 'aldea' }],
    ['botas', 'Botas de montaña', 'equipo', 1, 5, { tam: 'pueblo', entorno: 'montana' }],
    ['catalejo', 'Catalejo', 'equipo', 1, 20, { tam: 'capital' }],
    // runas (0 espacios, se engarzan en armas y armaduras)
    ['runa_fuego', 'Runa de fuego', 'runa', 0, 40, { tam: 'capital', desc: 'Arma: +d4 de fuego. Armadura: resiste 5 de fuego.' }],
    ['runa_hielo', 'Runa de hielo', 'runa', 0, 40, { tam: 'capital', desc: 'Arma: +d4 de frío; con 20 natural congela. Armadura: resiste 5 de frío.' }],
    ['runa_tormenta', 'Runa de tormenta', 'runa', 0, 45, { tam: 'capital', desc: 'Arma: +d4 eléctrico que salta a otro enemigo. Armadura: +1 a iniciativa.' }],
    ['runa_vida', 'Runa de vida', 'runa', 0, 50, { tam: 'capital', desc: 'Arma: al matar recupera 2 de Vida. Armadura: +2 de Vida máxima.' }],
    ['runa_vacio', 'Runa de vacío', 'runa', 0, 60, { tam: 'capital', desc: 'Arma: ignora 1 de Defensa. Armadura: anula un poder enemigo por escena.' }],
    // mapas (0 espacios). Sin mapa no se ve la región.
    ['mapa_livan', 'Mapa del Reino de Livan', 'mapa', 0, 30, { tam: 'capital', desc: 'Muestra toda la región y en qué casilla estás.' }],
    ['mapa_alrededores', 'Mapa de los alrededores', 'mapa', 0, 8, { tam: 'aldea', desc: 'Muestra las zonas alrededor del pueblo donde se compró.' }],
    // monturas y barcas (no ocupan espacios)
    ['caballo', 'Caballo de monta', 'montura', 0, 60, { tam: 'pueblo', desc: 'Viajas más lejos por día (×1.5).' }],
    ['poni', 'Poni', 'montura', 0, 30, { tam: 'aldea', desc: 'Viajas un poco más lejos por día (×1.25).' }],
    ['mula', 'Mula de carga', 'montura', 0, 35, { tam: 'aldea', desc: '+6 espacios de carga.' }],
    ['barca', 'Barca', 'montura', 0, 40, { tam: 'aldea', entorno: 'mar', desc: 'Permite navegar por aguas bajas, lagos y ríos.' }]
  ];
  const CATALOGO = L.map(([id, nombre, tipo, espacios, precio, x]) => Object.assign({ id, nombre, tipo, espacios, precio }, x));
  const POR_ID = new Map(CATALOGO.map(o => [o.id, o]));
  const get = id => POR_ID.get(id);
  const nombreDe = it => (it && it.nombre) || (get(it.id) || {}).nombre || it.id;
  const TAM = { aldea: 0, pueblo: 1, capital: 2 };
  const tamDeLugar = tipo => tipo === 'castle' ? 2 : (tipo === 'town' || tipo === 'port') ? 1 : 0;

  // ---------- servicios ----------
  const SERVICIOS = {
    cuarto: { nombre: 'Cuarto por una noche', precio: 2, desc: 'Descanso largo: recuperas toda la Vida y la Energía y curas 1 Herida. Pasan 8 horas.' },
    comida: { nombre: 'Comida caliente', precio: 1, desc: 'Recuperas 2 de Vida.' },
    rumores: { nombre: 'Escuchar rumores', precio: 1, desc: 'El DM te cuenta lo que se dice por aquí.', dm: true },
    curar_herida: { nombre: 'Curar una Herida', precio: 10, desc: 'Los sacerdotes curan 1 Herida.' },
    curar_fractura: { nombre: 'Curar la Fractura', precio: 15, desc: 'Cura la Fractura que deja la muerte de un avatar (rango I).' },
    bendicion: { nombre: 'Bendición', precio: 2, desc: 'Ventaja en tu siguiente tirada.' },
    investigar: { nombre: 'Investigar un tema', precio: 2, desc: 'Le pides al DM que investigues algo en los libros.', dm: true },
    audiencia: { nombre: 'Pedir audiencia', precio: 0, desc: 'Solicitas hablar con alguien importante. El DM decide.', dm: true },
    guardia: { nombre: 'Hablar con la guardia', precio: 0, desc: 'Preguntas a la guardia. El DM responde.', dm: true }
  };

  function multEntorno(o, e, tam) {
    let m = 1;
    if (!e) return m;
    if (e.mar > 0.15 && (o.id === 'pescado' || o.id === 'racion' || o.id === 'barca' || o.id === 'red')) m *= 0.6;
    if (e.bosque > 0.4 && (o.id.startsWith('arco') || o.id === 'hacha_mano' || o.id === 'lanza')) m *= 0.7;
    if ((e.montana > 0.15 || e.colinas > 0.3) && ['abrigo', 'botas', 'pico', 'cuerda'].includes(o.id)) m *= 0.75;
    if (e.pantano > 0.1 && o.id === 'antidoto') m *= 0.6;
    if (e.cultivos > 0.3 && (o.id === 'racion' || o.id === 'mula' || o.id === 'poni')) m *= 0.8;
    if (tam === 0 && (o.tipo === 'arma' || o.tipo === 'armadura')) m *= 1.25;
    return m;
  }
  function disponible(o, e, tam) {
    const t = TAM[o.tam || 'aldea'];
    if (o.entorno) {
      const hay = e && ((o.entorno === 'mar' && e.mar > 0.1) || (o.entorno === 'montana' && (e.montana > 0.1 || e.colinas > 0.3 || e.nieve > 0.05)) || (o.entorno === 'bosque' && e.bosque > 0.3));
      if (hay) return t <= tam + 1;    // lo típico de la zona se consigue aunque el pueblo sea pequeño
      return tam === 2 && (o.entorno !== 'mar' || o.id === 'pescado');   // en la capital llega casi de todo
    }
    return t <= tam;
  }
  const precio = (o, e, tam) => Math.max(1, Math.round(o.precio * multEntorno(o, e, tam)));

  const POR_TIENDA = {
    herreria: o => o.tipo === 'arma' && !o.dist || o.id === 'escudo_madera' || o.tipo === 'runa',
    armeria: o => o.tipo === 'armadura' || o.tipo === 'escudo' || (o.tipo === 'arma' && o.dist),
    alquimista: o => ['pocion_menor', 'pocion', 'tonico', 'antidoto', 'aceite'].includes(o.id),
    mercado: o => ['racion', 'pescado', 'antorchas', 'cuerda', 'odre', 'saco', 'tienda', 'linterna', 'kit_sanador', 'red', 'cana', 'abrigo', 'capa', 'honda', 'cuchillo', 'catalejo', 'gambeson', 'pocion_menor', 'pico', 'arpon', 'mapa_alrededores'].includes(o.id),
    sastre: o => ['abrigo', 'capa', 'botas', 'saco', 'tienda', 'gambeson'].includes(o.id),
    cartografo: o => o.tipo === 'mapa',
    posada: o => ['racion', 'odre'].includes(o.id),
    taberna: o => ['racion', 'odre'].includes(o.id),
    templo: o => o.id === 'pocion_menor',
    establo: o => ['caballo', 'poni', 'mula'].includes(o.id),
    almacen: o => ['racion', 'pescado', 'cuerda', 'red', 'cana', 'antorchas'].includes(o.id),
    capitania: o => o.id === 'barca',
    astillero: o => o.id === 'barca' || o.id === 'cuerda',
    cambio: () => false
  };
  const SERV_TIENDA = { posada: ['cuarto', 'comida'], taberna: ['comida', 'rumores'], templo: ['curar_herida', 'curar_fractura'], capilla: ['bendicion'], biblioteca: ['investigar'], castillo: ['audiencia'], cuartel: ['guardia'], casa: ['audiencia'] };
  const DESC_TIENDA = {
    herreria: 'Armas forjadas aquí mismo.', armeria: 'Armaduras, escudos y armas a distancia.', alquimista: 'Pociones y remedios.', mercado: 'De todo un poco para el camino.',
    sastre: 'Ropa para el viaje y el frío.', cartografo: 'Sin un mapa no sabes en qué casilla de la región estás.', posada: 'Cama, comida y descanso.', taberna: 'Comida, bebida y rumores.',
    templo: 'Curan heridas y fracturas.', capilla: 'Una bendición antes del camino.', establo: 'Monturas para viajar más lejos.', almacen: 'Provisiones al por mayor.', capitania: 'Barcos, barcas y pasajes por mar.',
    astillero: 'Aquí se construyen y venden barcas.', cambio: 'Compran tu botín mejor que nadie: pagan el 60%.', biblioteca: 'Libros, crónicas y saber antiguo.', castillo: 'La corte del Reino de Livan.', cuartel: 'La guardia de la ciudad.',
    gremio: 'Contratos y misiones para viajeros.', observatorio: 'Muestra los portales a epopeyas que conoces.'
  };
  const PUERTOS = ['Puerto Merenth', 'Salmuera', 'Rocanegra'];
  const CARAVANAS = ['Brakkel', 'Hollin', 'Ylvaren', 'Puerto Merenth'];

  // edificio: { tipo, nombre }, lugar: { nombre, tipo, x, y }, entornos: entornos.json, lugares: mapa.json lugares
  function tienda(edificio, lugar, entornos, lugares) {
    const tipo = edificio.tipo, tam = tamDeLugar(lugar.tipo), e = entornos ? entornos[lugar.nombre] : null;
    let clave = tipo;
    if (/Lonja|Pescado/.test(edificio.nombre)) clave = 'mercado';
    if (/Posta de Caravanas/.test(edificio.nombre)) clave = 'establo';
    if (/Cobertizo|Almac/.test(edificio.nombre)) clave = 'almacen';
    if (/barquero/i.test(edificio.nombre)) clave = 'capitania';
    const filtro = POR_TIENDA[clave];
    const vende = [];
    if (filtro) for (const o of CATALOGO) {
      if (!filtro(o) || !disponible(o, e, tam)) continue;
      if (clave === 'mercado' && /Lonja|Pescado/.test(edificio.nombre) && !['pescado', 'racion', 'red', 'cana', 'arpon', 'cuerda'].includes(o.id)) continue;
      if (o.id === 'mapa_alrededores') {
        if (clave === 'cartografo') {
          for (const l of lugares || []) if (l.tipo === 'town' || l.tipo === 'port') vende.push({ id: o.id, nombre: 'Mapa de los alrededores de ' + l.nombre, precio: precio(o, e, tam), datos: { nombre: 'Mapa de los alrededores de ' + l.nombre, area: areaAlrededor(l) } });
          continue;
        }
        if (lugar.tipo === 'castle') continue;
        vende.push({ id: o.id, nombre: 'Mapa de los alrededores de ' + lugar.nombre, precio: precio(o, e, tam), datos: { nombre: 'Mapa de los alrededores de ' + lugar.nombre, area: areaAlrededor(lugar) } });
        continue;
      }
      vende.push({ id: o.id, nombre: o.nombre, precio: precio(o, e, tam) });
    }
    const servicios = (SERV_TIENDA[clave] || []).map(id => Object.assign({ id }, SERVICIOS[id]));
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    if (clave === 'capitania' && PUERTOS.includes(lugar.nombre)) {
      for (const n of PUERTOS) if (n !== lugar.nombre) {
        const l = (lugares || []).find(q => q.nombre === n); if (!l) continue;
        const dd = dist(lugar, l);
        servicios.push({ id: 'pasaje', nombre: 'Pasaje en barco a ' + n, precio: Math.max(2, Math.ceil(dd / 100) * 3), desc: 'Llegas en ' + Math.max(1, Math.ceil(dd / 150)) + ' día(s) de navegación.', datos: { destino: n, dias: Math.max(1, Math.ceil(dd / 150)) } });
      }
    }
    if (/Posta de Caravanas/.test(edificio.nombre)) {
      for (const n of CARAVANAS) {
        const l = (lugares || []).find(q => q.nombre === n); if (!l || n === lugar.nombre) continue;
        const dd = dist(lugar, l);
        servicios.push({ id: 'pasaje', nombre: 'Caravana a ' + n, precio: Math.max(2, Math.ceil(dd / 100) * 2), desc: 'Llegas en ' + Math.max(1, Math.ceil(dd / 60)) + ' día(s). Comes con la caravana.', datos: { destino: n, dias: Math.max(1, Math.ceil(dd / 60)) } });
      }
    }
    return {
      titulo: edificio.nombre, clave, desc: DESC_TIENDA[clave] || '', vende, servicios,
      compra: clave === 'cambio' ? 0.6 : (filtro || clave === 'cambio' ? 0.5 : 0),
      contratos: clave === 'gremio', observatorio: clave === 'observatorio'
    };
  }
  // el mapa de un pueblo muestra las 3 x 3 zonas de alrededor (cada zona: 100 x 100 casillas)
  function areaAlrededor(l) {
    const zx = Math.floor(l.x / 100), zy = Math.floor(l.y / 100);
    return [Math.max(0, zx - 1) * 100, Math.max(0, zy - 1) * 100, Math.min(24, zx + 2) * 100, Math.min(16, zy + 2) * 100];
  }

  // equipo inicial de un viajero nuevo
  const EQUIPO_INICIAL = [{ id: 'espada', cant: 1, equipado: true }, { id: 'gambeson', cant: 1, equipado: true }, { id: 'racion', cant: 3 }, { id: 'antorchas', cant: 3 }, { id: 'odre', cant: 1 }, { id: 'pocion_menor', cant: 1 }];
  const ESQUIRLAS_INICIALES = 40;

  return { CATALOGO, get, nombreDe, SERVICIOS, tienda, areaAlrededor, tamDeLugar, EQUIPO_INICIAL, ESQUIRLAS_INICIALES, PUERTOS };
});
