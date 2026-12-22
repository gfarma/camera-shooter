import test from 'node:test';
import assert from 'node:assert/strict';
import { rgbToHsv, hueGap, dominantHue, identify, bodyFrom, hitZone, aimAt, targetsFrom, Memory } from '../js/vision-math.js';

const cloth = (r, g, b, n = 100) => Array.from({ length: n }, (_, i) => { const k = 0.6 + (i % 5) * 0.1; return rgbToHsv(r * k, g * k, b * k); });
const team = [{ id: 'red', hue: 2 }, { id: 'yellow', hue: 52 }, { id: 'green', hue: 130 }, { id: 'blue', hue: 220 }];

test('ξεχωρίζει τις τέσσερις μπλούζες, με σκιές', () => {
  assert.equal(identify(cloth(210, 25, 20), team), 'red');
  assert.equal(identify(cloth(240, 205, 20), team), 'yellow');
  assert.equal(identify(cloth(20, 150, 50), team), 'green');
  assert.equal(identify(cloth(25, 70, 200), team), 'blue');
});
test('γκρι, μαύρο, άσπρο και ξένο χρώμα δεν είναι κανένας', () => {
  for (const c of [[128, 128, 128], [12, 12, 14], [240, 240, 240], [170, 20, 200]]) assert.equal(identify(cloth(...c), team), null);
});
test('το κόκκινο δεν σπάει στο 0/360 και αγνοεί μια στάμπα', () => {
  const d = dominantHue([...cloth(200, 20, 30, 50), ...cloth(200, 30, 20, 50), ...cloth(255, 255, 255, 30)]);
  assert.ok(hueGap(d.hue, 0) < 6); assert.ok(d.share > 0.7);
  assert.equal(dominantHue(cloth(100, 100, 100)), null);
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
test('ξεθωριασμένη μπλούζα αναγνωρίζεται αν σκαναρίστηκε έτσι, το δέρμα δεν γίνεται κόκκινος παίκτης', () => {
  assert.equal(identify(cloth(110, 140, 185), [{ id: 'blue', hue: 216, sat: 0.4 }, { id: 'red', hue: 2, sat: 0.9 }]), 'blue');
  assert.equal(identify(cloth(205, 150, 125), team), null);
});
test('θυμάται ποιος είναι για λίγο, όχι για πάντα, και δεν μπερδεύει δύο διπλανούς', () => {
  const m = new Memory(), at = (id, x) => ({ id, center: { x, y: 300 }, size: 60 });
  for (let i = 0; i < 4; i++) m.apply([at('blue', 100 + i * 10), at('red', 400)], i * 100);
  const [a, b] = m.apply([at(null, 145), at(null, 402)], 400);
  assert.deepEqual([a.id, b.id], ['blue', 'red']);
  assert.equal(m.apply([at(null, 145)], 1500)[0].id, null);
});
