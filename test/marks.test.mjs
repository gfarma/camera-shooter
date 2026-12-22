import test from 'node:test';
import assert from 'node:assert/strict';
import { viewFrom, project, smooth, focalOf } from '../js/drones.js';
import { unproject, pattern, tones } from '../js/marks.js';

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m ?? ''} ${a} αντί ${b}`);

test('σημάδι: μένει εκεί που έριξες, όρθιο ή στο πλάι', () => {
  for (const v of [viewFrom(30, 80, 5), viewFrom(0, 0, -90, 90), viewFrom(200, 10, 80, 270)]) for (const [x, y] of [[0, 0], [60, -35]]) {
    const p = project(unproject(x, y, v, 500), v, 500); near(p.x, x); near(p.y, y); assert.ok(p.depth > 0);
  }
});
test('σημάδι: γυρνάς αριστερά και φεύγει δεξιά, γυρνάς πίσω και ξαναέρχεται στο κέντρο', () => {
  const at = viewFrom(0, 90, 0), dir = unproject(0, 0, at, 500);
  assert.ok(project(dir, viewFrom(20, 90, 0), 500).x > 150);
  assert.ok(project(dir, viewFrom(180, 90, 0), 500).depth < 0);
  near(project(dir, at, 500).x, 0);
});
test('σημάδι: το φιλτράρισμα φτάνει στη σωστή θέση', () => {
  let v = viewFrom(0, 90, 0); const to = viewFrom(25, 85, 0);
  for (let i = 0; i < 40; i++) v = smooth(v, to);
  v.ahead.forEach((x, i) => near(x, to.ahead[i]));
});
test('σημάδι: τα σκάγια σκορπίζουν μέσα στον κύκλο, η σφαίρα πάει στο κέντρο', () => {
  assert.deepEqual(pattern(0), [[0, 0]]);
  const s = pattern(40); assert.equal(s.length, 9); assert.ok(s.every(([x, y]) => Math.hypot(x, y) <= 40));
});
test('στο πλάι φαίνεται τουλάχιστον 60% παραπάνω χώρος δεξιά και αριστερά (37° όρθιο, 66° στο πλάι)', () => {
  const wide = (w, h, W, H) => 2 * Math.atan(w / 2 / focalOf({ videoWidth: W, videoHeight: H }, { clientWidth: w, clientHeight: h }, 1)) * 57.3;
  assert.ok(wide(844, 390, 1920, 1080) > 1.6 * wide(390, 760, 1080, 1920));
});
test('σημάδι: το χρώμα βγαίνει από τον τοίχο, ανοιχτό στο ξεφλούδισμα και σκοτεινό στο βάθος', () => {
  const sum = (c) => c[0] + c[1] + c[2];
  for (const wall of [[235, 232, 225], [150, 70, 50], [40, 42, 48]]) { const t = tones(wall); assert.ok(sum(t.shade) < sum(wall) && sum(t.deep) < sum(t.shade) && sum(t.core) < sum(t.deep)); }
  assert.ok(sum(tones([150, 70, 50]).bare) > 270); const b = tones([150, 70, 50]).bare; assert.ok(b[0] > b[2]); // στο τούβλο μένει κοκκινωπό
});
