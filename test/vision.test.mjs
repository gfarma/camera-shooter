import test from 'node:test';
import assert from 'node:assert/strict';
import { anchor, follow, platesLeft } from '../js/bodyfx.js';
import { rgbToHsv, learnLook, lookName, compare, identify, bodyFrom, hitZone, aimAt, targetsFrom, Memory, brightness, relight, twins } from '../js/vision-math.js';

const cloth = (r, g, b, n = 100) => Array.from({ length: n }, (_, i) => { const k = 0.6 + (i % 5) * 0.1; return rgbToHsv(r * k, g * k, b * k); });
const wears = (id, ...c) => ({ id, looks: [learnLook(cloth(...c))] });
const team = [wears('red', 210, 25, 20), wears('yellow', 240, 205, 20), wears('green', 20, 150, 50), wears('blue', 25, 70, 200)];

test('έξι μπλούζες ξεχωρίζουν, και λέει ποιες δύο μοιάζουν πολύ', () => {
  const shirts = { red: [210, 25, 20], yellow: [240, 205, 20], green: [20, 150, 50], blue: [25, 70, 200], white: [235, 235, 235], black: [30, 30, 32] };
  const six = Object.entries(shirts).map(([id, c]) => wears(id, ...c)), room = (list) => list.map((p) => ({ id: p.id, look: p.looks[0] }));
  for (const [id, c] of Object.entries(shirts)) assert.equal(identify(cloth(...c), six.map((p) => ({ ...p, self: p.id === (id === 'red' ? 'blue' : 'red') }))), id);
  assert.equal(twins(room(six)), null);
  assert.deepEqual(twins(room([...six.slice(0, 5), wears('blue2', 28, 74, 192)])).sort(), ['blue', 'blue2']);
  assert.equal(twins([{ id: 'a', look: null }, { id: 'b', look: null }]), null);
});

test('ξεχωρίζει τις τέσσερις μπλούζες, με σκιές', () => {
  assert.equal(identify(cloth(210, 25, 20), team), 'red');
  assert.equal(identify(cloth(240, 205, 20), team), 'yellow');
  assert.equal(identify(cloth(20, 150, 50), team), 'green');
  assert.equal(identify(cloth(25, 70, 200), team), 'blue');
});
test('ρούχα που δεν φοράει κανένας παίκτης δεν είναι κανένας', () => {
  for (const c of [[128, 128, 128], [240, 240, 240], [170, 20, 200]]) assert.equal(identify(cloth(...c), team), null);
});
test('μαύρη, άσπρη, γκρι και ριγέ μπλούζα ξεχωρίζουν, και σε λιγότερο ή πιο ζεστό φως', () => {
  const stripes = (k = 1, r = 1, b = 1) => [...cloth(235 * k * r, 235 * k, 235 * k * b, 60), ...cloth(30 * k * r, 50 * k, 120 * k * b, 60)];
  const casual = [wears('black', 28, 28, 32), wears('white', 238, 238, 235), wears('gray', 128, 130, 134), { id: 'stripes', looks: [learnLook(stripes())] }];
  for (const [k, r, b] of [[1, 1, 1], [0.8, 1, 1], [0.95, 1.05, 0.85]]) {
    assert.equal(identify(cloth(28 * k * r, 28 * k, 32 * k * b), casual), 'black');
    assert.equal(identify(cloth(238 * k * r, 238 * k, 235 * k * b), casual), 'white');
    assert.equal(identify(stripes(k, r, b), casual), 'stripes');
  }
  assert.equal(lookName(casual[0].looks[0]), 'μαύρο');
});
test('σκούρο μπλε και μαύρο ξεχωρίζουν με θόρυβο κάμερας, σε λίγο φως και με ξεθωριασμένα χρώματα', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const shot = ([r, g, b], light, noise) => Array.from({ length: 140 }, () => rgbToHsv(...[r, g, b].map((c) => Math.max(0, c * light * (0.85 + (rnd() + 0.5) * 0.3) + rnd() * noise))));
  const navy = [40, 48, 72], black = [36, 37, 40], team = [{ id: 'navy', looks: [learnLook(shot(navy, 1, 8))] }, { id: 'black', looks: [learnLook(shot(black, 1, 8))] }];
  assert.deepEqual(team.map((p) => lookName(p.looks[0])), ['σκούρο μπλε', 'μαύρο']);
  for (const [light, noise] of [[1, 8], [0.8, 12], [0.6, 14]]) {
    assert.equal(identify(shot(navy, light, noise), team), 'navy', `μπλε, φως ${light}`);
    assert.equal(identify(shot(black, light, noise), team), 'black', `μαύρο, φως ${light}`);
  }
});
test('δύο ίδιες μπλούζες: καλύτερα κανένας παρά ο λάθος', () => {
  const twins = [wears('a', 25, 70, 200), wears('b', 27, 72, 198)], s = compare(cloth(25, 70, 200), twins);
  assert.ok(s[0].score - s[1].score < 0.12);
  assert.equal(identify(cloth(25, 70, 200), twins), null);
});

// Όρθιος άνθρωπος με κορμό ύψους T pixel και κέντρο ώμων στο (x, y).
function person(x, y, T) {
  const p = Array.from({ length: 33 }, () => ({ x, y, visibility: 0.9 }));
  const set = (i, dx, dy) => { p[i] = { x: x + dx * T, y: y + dy * T, visibility: 0.9 }; };
  set(0, 0, -0.42); set(7, 0.12, -0.45); set(8, -0.12, -0.45);
  set(11, 0.35, 0); set(12, -0.35, 0); set(23, 0.2, 1); set(24, -0.2, 1);
  set(13, 0.5, 0.5); set(14, -0.5, 0.5); set(15, 0.5, 0.95); set(16, -0.5, 0.95);
  set(25, 0.2, 1.8); set(26, -0.2, 1.8); set(27, 0.2, 2.6); set(28, -0.2, 2.6);
  return p;
}
test('κεφάλι, σώμα, πόδι, αέρας', () => {
  const b = bodyFrom(person(500, 400, 100), 1280);
  assert.equal(hitZone(b, { x: 500, y: 355 }), 'head');
  assert.equal(hitZone(b, { x: 500, y: 450 }), 'body');
  assert.equal(hitZone(b, { x: 520, y: 640 }), 'body');
  assert.equal(hitZone(b, { x: 640, y: 450 }), null);
  assert.equal(hitZone(b, { x: 500, y: 300 }), null);
});
test('απόσταση και ποιος είναι μπροστά', () => {
  const near = bodyFrom(person(500, 400, 240), 1280), far = bodyFrom(person(500, 400, 60), 1280);
  assert.ok(Math.abs(near.dist - 2.05) < 0.1 && Math.abs(far.dist - 8.2) < 0.2);
  assert.equal(aimAt([{ id: 'far', body: far, dist: far.dist }, { id: 'near', body: near, dist: near.dist }], { x: 500, y: 430 }, 0).id, 'near');
});

test('άνθρωπος χωρίς αρθρώσεις (πλάτη, σκοτάδι) μετρά ως σώμα, με λογική απόσταση', () => {
  const colors = cloth(25, 70, 200), c = { x: 100, y: 200, w: 400, h: 400 };
  const [t] = targetsFrom([{ box: { x: 0.4, y: 0.1, w: 0.2, h: 0.6 }, pts: null, colors }], c, 1280, team);
  assert.equal(t.id, 'blue');
  assert.ok(t.dist > 6 && t.dist < 8, `${t.dist}`);
  assert.equal(aimAt([t], { x: 300, y: 330 }, 0).zone, 'body');
  assert.equal(aimAt([t], { x: 420, y: 330 }, 0), null);
});
test('θυμάται ποιος είναι για λίγο, όχι για πάντα, και δεν μπερδεύει δύο διπλανούς', () => {
  const m = new Memory(), at = (id, x) => ({ id, center: { x, y: 300 }, size: 60 });
  for (let i = 0; i < 4; i++) m.apply([at('blue', 100 + i * 10), at('red', 400)], i * 100);
  const [a, b] = m.apply([at(null, 145), at(null, 402)], 400);
  assert.deepEqual([a.id, b.id], ['blue', 'red']);
  assert.equal(m.apply([at(null, 145)], 1500)[0].id, null);
});

test('σημάδι πάνω στο σώμα: ακολουθεί κίνηση, μέγεθος και το χέρι που σηκώνεται', () => {
  const p = person(500, 400, 100), on = anchor(p, { x: 520, y: 440 }), near = (a, x, y) => assert.ok(Math.hypot(a.x - x, a.y - y) < 1.5, `${a.x},${a.y} αντί ${x},${y}`);
  near(follow(p, on), 520, 440);
  near(follow(person(700, 300, 200), on), 740, 380);
  const wrist = anchor(p, { x: 550, y: 480 }), up = person(500, 400, 100); up[15] = { ...up[15], x: 550, y: 380 };
  assert.ok(follow(up, wrist).y < 440);
});
test('η πανοπλία χάνει πλάκες όσο πέφτει η ζωή', () => {
  const n = [100, 60, 20, 0].map((hp) => platesLeft(hp, 100));
  assert.ok(n[0] > n[1] && n[1] > n[2] && n[2] > 0 && n[3] === 0, n.join());
});

test('αντίπαλος που μοιάζει και με μένα είναι ο αντίπαλος, εκτός αν είμαι καθαρά εγώ σε καθρέφτη', () => {
  const blue = [25, 70, 200], me = { ...wears('me', 27, 72, 198), self: true };
  assert.equal(identify(cloth(...blue), [wears('foe', ...blue), me]), 'foe');
  assert.equal(identify(cloth(...blue), [wears('foe', 210, 25, 20), me]), 'me');
});
test('δύο άνθρωποι δεν παίρνουν το ίδιο όνομα: το κρατά ο πιο όμοιος', () => {
  const at = (x, colors) => ({ box: { x, y: 0.1, w: 0.2, h: 0.6 }, pts: null, colors }), c = { x: 0, y: 0, w: 400, h: 400 };
  const ids = targetsFrom([at(0.1, cloth(45, 85, 185)), at(0.7, cloth(25, 70, 200))], c, 1280, team).map((t) => t.id);
  assert.deepEqual(ids, [null, 'blue']);
});
test('δύο παίκτες που διασταυρώνονται κρατούν ο καθένας το όνομά του', () => {
  const m = new Memory(), at = (id, x) => ({ id, center: { x, y: 300 }, size: 60 });
  for (let i = 0; i <= 10; i++) {
    const pair = [at('blue', 100 + i * 30), at('red', 390 - i * 30)], got = m.apply(i % 2 ? pair.reverse() : pair, i * 100).map((t) => t.id);
    assert.deepEqual(got, i % 2 ? ['red', 'blue'] : ['blue', 'red'], `εικόνα ${i}`);
  }
});
test('δίπλα στο κεφάλι ή κάτω από απλωμένο χέρι είναι αέρας, αλλά τα πόδια που δεν βρέθηκαν μετράνε', () => {
  const pts = person(500, 400, 100); // χέρια ανοιχτά στο πλάι
  for (const [i, x] of [[13, 590], [15, 640], [14, 410], [16, 360]]) pts[i] = { x, y: 400, visibility: 0.9 };
  const box = { x: 350, y: 330, w: 300, h: 350 }, t = (p) => { const body = bodyFrom(p, 1280); return [{ id: 'red', body, box, dist: body.dist }]; };
  assert.equal(aimAt(t(pts), { x: 590, y: 345 }, 5), null);
  assert.equal(aimAt(t(pts), { x: 600, y: 520 }, 5), null);
  assert.equal(aimAt(t(pts), { x: 610, y: 400 }, 5).zone, 'body');
  for (let i = 25; i < 29; i++) pts[i] = { ...pts[i], visibility: 0.1 };
  assert.equal(aimAt(t(pts), { x: 500, y: 640 }, 5).zone, 'body');
});
test('ο ίδιος άνθρωπος βρέθηκε δύο φορές: μετρά εκείνη που ξέρει ποιος είναι', () => {
  const box = { x: 450, y: 300, w: 100, h: 300 }, t = (id, dist) => ({ id, box, dist, center: { x: 500, y: 420 }, size: 90 });
  assert.equal(aimAt([t(null, 4), t('red', 4.2)], { x: 500, y: 420 }, 0).id, 'red');
  assert.equal(aimAt([t(null, 2), { ...t('red', 6), size: 30 }], { x: 500, y: 420 }, 0).id, null); // άλλος, πιο πίσω
});
test('όποιος σκύβει δεν φαίνεται πιο μακριά', () => {
  const up = person(500, 400, 240), bent = person(500, 400, 240);
  for (const i of [23, 24]) bent[i] = { ...bent[i], y: 400 + 110 };
  assert.ok(Math.abs(bodyFrom(bent, 1280).dist - bodyFrom(up, 1280).dist) < 0.25);
});

test('σε λίγο φως οι μπλούζες δεν γίνονται όλες μαύρες, σε κανονικό δεν αλλάζει τίποτα', () => {
  const roster = [...team, wears('black', 18, 18, 20)], dim = (c, k) => cloth(...c.map((x) => x * k));
  assert.equal(identify(relight(dim([210, 25, 20], 0.15), 0.06), roster), 'red');
  assert.equal(identify(relight(dim([25, 70, 200], 0.15), 0.06), roster), 'blue');
  const c = cloth(210, 25, 20);
  assert.equal(relight(c, 0.4), c);
  const img = (v) => ({ data: new Uint8ClampedArray(64 * 64 * 4).fill(v) });
  assert.ok(Math.abs(brightness(img(255)) - 1) < 1e-6 && brightness(img(0)) === 0);
});
