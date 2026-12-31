import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FOES, KINDS, waveOf, visitOf } from '../js/foes.js';
import { Drones } from '../js/drones.js';
import { Game, RULES, DRONE } from '../js/logic.js';

test('κύματα: πρώτα ένας ένας οι εχθροί, τανκ κάθε πέντε, ποτέ πάνω από επτά', () => {
  assert.deepEqual([waveOf(1), waveOf(4)], [['monster'], ['wolf', 'wolf', 'wolf']]);
  for (let n = 1; n <= 40; n++) { const w = waveOf(n); assert.ok(w.length >= (n === 1 ? 1 : 2) && w.length <= 7 && w.every((k) => FOES[k]), `${n}`); assert.equal(w.filter((k) => k === 'tank').length, n % 5 ? 0 : 1); }
});
test('στον αγώνα: έρχονται όλα τα είδη, ποτέ το ίδιο δύο φορές, το τανκ μόνο του', () => {
  const seen = new Set(); let last = null;
  for (let i = 0; i < 400; i++) { const v = visitOf(2, last); assert.notEqual(v[0], last); assert.equal(new Set(v).size, 1); assert.equal(v.length, { tank: 1 }[v[0]] ?? 2); seen.add(last = v[0]); }
  assert.equal(seen.size, Object.keys(FOES).length);
});
test('ο αγώνας λέει ποιος σε σκότωσε, και το τανκ δίνει πόντο μόνο του', () => {
  const events = [], g = new Game((e) => events.push(e));
  ['a', 'b'].forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  g.setFoes(KINDS); assert.ok(g.start(0)); for (const p of g.players.values()) p.mission = null; g.tick(RULES.countdownMs);
  const t = RULES.countdownMs + 10000, a = g.players.get('a');
  g.droneHit('b', 14, t, 'wolf'); assert.equal(events.at(-1).foe, 'wolf');
  g.droneDown('a', 'monster', t); assert.equal(a.score, 0);
  g.droneDown('a', 'tank', t); assert.equal(a.score, 1); assert.ok(events.some((e) => e.e === 'downed' && e.point)); assert.equal(DRONE.perPoint, 3);
});

// Τρέχει η αληθινή κίνηση, με ψεύτικη οθόνη και ρολόι.
function field(on = {}, match = true) {
  const pixels = () => ({ data: new Uint8ClampedArray(96 * 96 * 4).fill(128) }), fade = () => ({ addColorStop() {} });
  const own = { canvas: { width: 1, height: 1 }, createRadialGradient: fade, createLinearGradient: fade, getImageData: pixels, createImageData: pixels };
  const c = new Proxy({}, { get: (_, k) => own[k] ?? (() => {}), set: () => true });
  let now = 0, next = null;
  Object.assign(globalThis, { document: { createElement: () => ({ width: 1, height: 1, getContext: () => c }) }, Image: class { complete = true; naturalWidth = 800; naturalHeight = 300; }, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: (f) => { next = f; return 1; }, cancelAnimationFrame() { next = null; }, devicePixelRatio: 1 });
  performance.now = () => now;
  const quiet = { hurt() {}, hit() {}, down() {}, killed() {}, wave() {}, charge() {}, fire() {}, over() {}, ...on };
  const d = new Drones({ canvas: { getContext: () => c, width: 0, height: 0 }, stage: { clientWidth: 800, clientHeight: 400 }, video: { videoWidth: 1280, videoHeight: 720 }, zoom: () => 1, on: quiet, match });
  d.start();
  return { d, run: (s, each) => { for (let i = 0; i < s * 60 && next; i++) { now += 1000 / 60; const f = next; next = null; f(now); if (each?.() === false) return; } } };
}
test('κάθε εχθρός φτάνει, χτυπά όσο πρέπει, και στο τέλος φεύγει μόνος του', () => {
  for (const [kind, f] of Object.entries(FOES)) {
    const hits = []; const { d, run } = field({ hurt: (dmg, who) => hits.push([dmg, who]) });
    d.send([kind]); run(27);
    assert.ok(hits.length >= 2 && hits.length <= 12, `${kind}: ${hits.length} χτυπήματα`);
    assert.ok(hits.every(([dmg, who]) => who === kind && (dmg === f.dmg || kind === 'drone')), kind);
    run(20); assert.equal(d.alive, 0, `${kind} έμεινε`);
  }
});
test('κάθε εχθρός πεθαίνει με βολές όταν τον έχεις στο στόχαστρο', () => {
  for (const kind of Object.keys(FOES)) {
    let killed = 0, told = 0; const { d, run } = field({ killed: () => killed++, down: () => told++ });
    d.send([kind]); let shots = 0;
    // Χωρίς αισθητήρα το κινητό κοιτά ευθεία. Ρίχνουμε μόλις περάσει μπροστά, αλλιώς με χειροβομβίδες.
    run(26, () => { if (d.aimed('rifle') && shots++ % 6 === 0) d.shoot('rifle'); });
    for (let i = 0; i < 12 && d.alive; i++) { d.explode(); run(0.1); }
    run(3); assert.deepEqual([killed, told, d.alive], [1, 1, 0], kind);
  }
});
test('στην προπόνηση τα χτυπήματα κόβουν ζωή και κάποτε χάνεις', () => {
  let over = 0; const { d, run } = field({ over: () => { over++; d.stop(); } }, false);
  run(120); assert.deepEqual([over, d.hp], [1, 0]);
});
test('έρχονται μόνο τα είδη που διάλεξε ο host', () => {
  for (const allowed of [['wolf'], ['tank'], ['drone', 'gunman']]) {
    const seen = new Set(); let last = null;
    for (let i = 0; i < 100; i++) seen.add(last = visitOf(2, last, allowed)[0]);
    assert.deepEqual([...seen].sort(), [...allowed].sort());
  }
  const g = new Game(); ['a', 'b'].forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  assert.deepEqual(g.snapshot(0).foes, []);
  g.setFoes(['wolf', 'constructor', 'drone', 'wolf']); assert.deepEqual(g.foes, ['drone', 'wolf']);
  for (const junk of [null, 'wolf', {}]) { g.setFoes(junk); assert.deepEqual(g.foes, []); }
  g.setFoes(['wolf']); assert.ok(g.start(0)); g.tick(RULES.countdownMs);
  const t = RULES.countdownMs + 9000;
  assert.equal(g.droneHit('a', 26, t, 'tank'), false); assert.equal(g.droneDown('a', 'tank', t), false); assert.ok(g.droneHit('a', 14, t, 'wolf'));
  g.setFoes(KINDS); assert.deepEqual(g.foes, ['wolf']); // όχι στη μέση του αγώνα
  assert.deepEqual(Game.load(JSON.parse(JSON.stringify(g.save(t, 'a'))), t).foes, ['wolf']); // συνεχίζει άλλο κινητό
});
