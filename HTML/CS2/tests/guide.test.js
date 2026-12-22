// Verifica della città guida: node HTML/CS2/tests/guide.test.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'cs2-reference.html'), 'utf8');
const m = html.match(/<script id="guide-model">([\s\S]*?)<\/script>/);
assert(m, 'manca lo script guide-model');
const G = vm.runInNewContext(m[1] + '\n;GUIDE', {});
const N = G.STEPS.length;
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const all = fn => { for (let i = 0; i < N; i++) fn(G.stateAt(i), i, G.STEPS[i]); };
const HALF = { small: 8, medium: 12, large: 16 };
const roadBox = r => r.a[0] === r.b[0]
  ? [r.a[0] - HALF[r.t], Math.min(r.a[1], r.b[1]), r.a[0] + HALF[r.t], Math.max(r.a[1], r.b[1])]
  : [Math.min(r.a[0], r.b[0]), r.a[1] - HALF[r.t], Math.max(r.a[0], r.b[0]), r.a[1] + HALF[r.t]];
const box = q => [q.x, q.y, q.x + q.w * 8, q.y + q.h * 8];
const hit = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
const show = o => JSON.stringify(o);

test('da 10 a 15 passi, milestone mai in calo', () => {
  assert(N >= 10 && N <= 15);
  for (let i = 1; i < N; i++) assert(G.STEPS[i].m >= G.STEPS[i - 1].m);
});
test('ogni passo ha perché, segnale per proseguire e qualcosa da fare', () => G.STEPS.forEach(s => {
  assert(s.title && s.why && s.next, s.title);
  assert(s.roads.length + s.zones.length + s.services.length > 0, s.title);
}));
test('controllo del terreno al passo 1 e dove si posa un edificio grande', () => {
  assert(G.STEPS[0].ground.length >= 3);
  G.STEPS.forEach((s, i) => {
    (s.ground || []).forEach(g => assert(g.length === 2 && g[0] && g[1], s.title));
    if (s.services.some(q => ['EDU2', 'HOSP', 'UNI'].includes(q.k))) assert(s.ground, 'passo ' + (i + 1));
  });
});
// larghezza con cui la strada nasce: il Viale parte medio, le celle si contano da lì
const born = r => r.viale ? 12 : HALF[r.t];
test('tra due strade parallele c\'è un numero intero di celle, contate dal bordo', () => all((st, i) => {
  st.roads.forEach(r => assert(r.a[0] === r.b[0] || r.a[1] === r.b[1], show(r)));
  G.segments(i).forEach(s => {
    const ax = s.a[0] === s.b[0] ? 1 : 0;
    const half = p => Math.max(...st.roads.filter(r => !r.ramp && (r.a[0] === r.b[0] ? 1 : 0) !== ax && r.a[ax] === p[ax] && p[1 - ax] >= Math.min(r.a[1 - ax], r.b[1 - ax]) && p[1 - ax] <= Math.max(r.a[1 - ax], r.b[1 - ax])).map(born));
    const ends = [s.a, s.b];
    if (ends.some(p => p[1] === 0)) return assert(s.len % 8 === 0, show(s));      // tratto dallo svincolo
    assert.strictEqual((s.len - half(s.a) - half(s.b)) % 8, 0, i + ' ' + show(s));
  });
}));
test('misure viste nel gioco: 124 dal Viale, 112 tra le interne, 116 alla strada media, 216 tra le traverse', () => {
  const L = n => G.segments(2).filter(s => s.name.startsWith(n) && s.a[0] >= 0).map(s => s.len);
  assert.deepStrictEqual([...L('Corso Primo')].sort(), [112, 112, 112, 116, 124]);
  assert.deepStrictEqual([...new Set(L('Via Tre'))], [216]);
});
test('nel perimetro del passo 3 ci sono tre isolati pieni', () => {
  const z = G.STEPS[2].zones.filter(q => q.z === 'LOW');
  assert.strictEqual(z.length, 3); z.forEach(q => assert(q.w === 12 && q.h === 24));
});
test('nessun tratto sotto i 100 m', () => all((st, i) => G.segments(i).forEach(s => assert(s.len >= 100, i + ' ' + show(s)))));
test('zone ed edifici a celle intere', () => all(st => st.zones.concat(st.services).forEach(q =>
  assert(Number.isInteger(q.w) && Number.isInteger(q.h) && q.w > 0 && q.h > 0, show(q)))));
test('niente si sovrappone: strade, zone, edifici', () => all((st, i) => {
  const items = st.zones.concat(st.services);
  items.forEach((p, a) => {
    items.slice(a + 1).forEach(q => assert(!hit(box(p), box(q)), i + ' ' + show(p) + show(q)));
    st.roads.forEach(r => assert(!hit(box(p), roadBox(r)), i + ' ' + show(p) + show(r)));
  });
}));
test('ogni cella zonizzata è entro 6 celle dal bordo di una strada', () => all((st, i) => st.zones.filter(z => z.z !== 'PARK').forEach(z => {
  for (let c = 0; c < z.w; c++) for (let d = 0; d < z.h; d++) {
    const x = z.x + c * 8 + 4, y = z.y + d * 8 + 4;
    const ok = st.roads.some(r => { const b = roadBox(r);
      return (x > b[0] && x < b[2] && Math.max(b[1] - y, y - b[3]) <= 48) || (y > b[1] && y < b[3] && Math.max(b[0] - x, x - b[2]) <= 48); });
    assert(ok, i + ' ' + show(z) + ' cella ' + c + ',' + d);
  }
})));
test('ogni edificio di servizio tocca una strada (al massimo 8 m)', () => all((st, i) => st.services.forEach(s => {
  const b = box(s), g = [b[0] - 8.1, b[1] - 8.1, b[2] + 8.1, b[3] + 8.1];
  assert(st.roads.some(r => hit(g, roadBox(r))), i + ' ' + show(s));
})));
test('nulla prima del suo sblocco', () => G.STEPS.forEach(s => {
  s.zones.forEach(z => assert(G.ZONES[z.z].m <= s.m, s.title + ' ' + z.z));
  s.services.forEach(v => assert(G.SERVICES[v.k].m <= s.m, s.title + ' ' + v.k));
}));
test('strade grandi solo dalla M1', () => all((st, i, s) => { if (s.m < 1) assert(!st.roads.some(r => r.t === 'large'), s.title); }));
test('nessun edificio a filo del viale prima che sia allargato', () => all((st, i) => {
  const med = st.roads.filter(r => r.viale && r.t !== 'large');
  st.zones.concat(st.services).forEach(q => med.forEach(r => {
    const b = roadBox(r); assert(!hit(box(q), [b[0] - 4, b[1], b[2] + 4, b[3]]), i + ' ' + show(q));
  }));
}));
test('fino all\'acquisto di caselle tutto sta nell\'area iniziale', () => all((st, i, s) => {
  if (G.STEPS.slice(0, i + 1).some(q => q.tiles)) return;
  const A = G.START;
  st.zones.concat(st.services).map(box).concat(st.roads.map(roadBox)).forEach(b =>
    assert(b[0] >= A[0] && b[1] >= A[1] && b[2] <= A[2] && b[3] <= A[3], s.title + ' ' + show(b)));
}));
test('area iniziale non più grande di 9 caselle', () => assert(G.START[2] - G.START[0] <= 1800 && G.START[3] - G.START[1] <= 1800));
test('la rete è collegata allo svincolo a ogni passo', () => all((st, i) => {
  const segs = G.segments(i), k = p => p.join(), seen = new Set(['0,0']);
  for (let go = true; go;) { go = false; segs.forEach(s => { const a = seen.has(k(s.a)), b = seen.has(k(s.b)); if (a !== b) { seen.add(k(s.a)); seen.add(k(s.b)); go = true; } }); }
  segs.forEach(s => assert(seen.has(k(s.a)), i + ' ' + show(s)));
}));
test('case e lavoro crescono insieme', () => { const r = []; for (let i = 0; i < N; i++) { const t = G.totals(i); r.push(t.jobs / (t.res / 2)); }
  console.log('    posti per lavoratore: ' + r.map(x => x.toFixed(2)).join(' '));
  r.forEach((x, i) => assert(x >= 0.6 && x <= 1.6, 'passo ' + (i + 1) + ': ' + x.toFixed(2))); });
test('l\'industria va avanti con la città: quasi un isolato alla fondazione, due alla M1, tre alla M2 con lo svincolo, cinque alla M4, sette alla M8', () => {
  const at = m => { const i = G.STEPS.map(s => s.m).lastIndexOf(m); return [G.totals(i).by.IND, G.stateAt(i).roads.some(r => r.ramp)]; };
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 8].map(m => at(m)[0]), [288, 816, 1224, 1632, 2040, 2448, 2856]);
  assert(at(2)[1], 'svincolo dei camion entro la M2');
});
test('abitanti a fine passo 12 vicini alla partita vera (6.225 alla milestone 6)', () => { const r = G.totals(11).res; assert(r > 5600 && r < 6900, r); });
test('la città cresce per gradi: mai più del triplo delle celle in un passo', () => { for (let i = 1; i < N; i++) assert(G.totals(i).cells <= 3 * G.totals(i - 1).cells, 'passo ' + (i + 1)); });
test('le linee corrono su strade costruite', () => all((st, i) => st.lines.filter(l => l.t !== 'metro').forEach(l => {
  for (let k = 1; k < l.p.length; k++) {
    const a = l.p[k - 1], b = l.p[k];
    for (let u = 0; u <= 1; u += 0.05) { const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
      assert(st.roads.some(r => { const q = roadBox(r); return x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]; }), i + ' ' + l.n + ' ' + x + ',' + y); }
  }
})));
console.log('OK: ' + n + ' test');
