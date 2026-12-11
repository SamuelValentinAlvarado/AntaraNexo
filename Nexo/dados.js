// Sistema del Nexo · dados
// tirar('2d6+3'), d20('ventaja'), duplicarDados('d8+2') para críticos
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.NexoDados = f(); })(this, function () {
  let rnd = Math.random;
  const d = caras => 1 + Math.floor(rnd() * caras);

  function tirar(expr) {
    const partes = String(expr || '0').replace(/\s+/g, '').match(/[+-]?[^+-]+/g) || [];
    let total = 0; const detalle = [];
    for (const p of partes) {
      const signo = p[0] === '-' ? -1 : 1;
      const q = p.replace(/^[+-]/, '');
      const m = /^(\d*)d(\d+)$/i.exec(q);
      if (m) {
        const n = Math.min(100, +(m[1] || 1)), c = +m[2];
        const rs = []; for (let i = 0; i < n; i++) rs.push(d(c));
        total += signo * rs.reduce((a, b) => a + b, 0);
        detalle.push((signo < 0 ? '−' : '') + n + 'd' + c + ' [' + rs.join(', ') + ']');
      } else if (/^\d+$/.test(q)) { total += signo * +q; detalle.push((signo < 0 ? '− ' : '+ ') + q); }
    }
    return { total, detalle: detalle.join(' ') };
  }

  // modo: 'ventaja' | 'desventaja' | null
  function d20(modo) {
    const a = d(20);
    if (modo !== 'ventaja' && modo !== 'desventaja') return { nat: a, dados: [a] };
    const b = d(20);
    return { nat: modo === 'ventaja' ? Math.max(a, b) : Math.min(a, b), dados: [a, b] };
  }

  // ventaja y desventaja a la vez se anulan
  function combinar(ventajas, desventajas) {
    if (ventajas && !desventajas) return 'ventaja';
    if (desventajas && !ventajas) return 'desventaja';
    return null;
  }

  const duplicarDados = expr => String(expr).replace(/(\d*)d(\d+)/gi, (m, n, c) => (2 * +(n || 1)) + 'd' + c);

  return { d, tirar, d20, combinar, duplicarDados, setRandom: f => { rnd = f; } };
});
