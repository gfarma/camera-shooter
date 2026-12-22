import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES, CRATE, crateDue } from '../js/logic.js';
import { pull } from '../js/crate.js';

function match(mode, n = 3) {
  const events = [], g = new Game((e) => events.push(e), () => 0);
  ['a', 'b', 'c'].slice(0, n).forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  assert.ok(g.setMode(mode)); assert.ok(g.start(0)); g.tick(RULES.countdownMs);
  return { g, events, p: (id) => g.players.get(id), t: RULES.countdownMs + 3000 };
}

test('κουτί ζωής: πέφτει μόνο χαμηλά, με κενό ανάμεσα και με όριο', () => {
  const p = (o) => ({ alive: true, hp: 30, side: null, ...o }), late = Infinity;
  assert.ok(crateDue('ffa', p(), 0, late)); assert.ok(crateDue('drones', p(), 0, late));
  assert.ok(!crateDue('ffa', p({ hp: 31 }), 0, late)); assert.ok(!crateDue('ffa', p({ alive: false }), 0, late));
  assert.ok(!crateDue('ffa', p(), CRATE.perMatch, late)); assert.ok(!crateDue('ffa', p(), 1, CRATE.everyMs - 1));
  assert.ok(!crateDue('duel', p(), 0, late)); assert.ok(!crateDue('zombies', p({ side: 'zombie' }), 0, late)); assert.ok(!crateDue('wanted', p({ side: 'wanted' }), 0, late));
  assert.ok(crateDue('zombies', p({ side: 'human' }), 0, late));
});
test('κουτί ζωής: ο host κρατά τα όρια ό,τι κι αν ζητήσει το κινητό', () => {
  const { g, p, events, t } = match('ffa', 2);
  assert.equal(g.crate('a', t), false, 'γεμάτος'); assert.equal(g.crate('άγνωστος', t), false);
  p('a').hp = 20; assert.ok(g.crate('a', t)); assert.equal(p('a').hp, 60); assert.deepEqual(events.at(-1), { e: 'crate', by: 'a' });
  p('a').hp = 20; assert.equal(g.crate('a', t + CRATE.everyMs - 1), false); assert.equal(p('a').hp, 20);
  assert.ok(g.crate('a', t + CRATE.everyMs)); p('a').hp = 20;
  assert.equal(g.crate('a', t + 9 * CRATE.everyMs), false, 'όχι τρίτο'); assert.equal(g.snapshot(t).players.find((q) => q.id === 'a').crates, CRATE.perMatch);
  p('b').hp = 90; assert.ok(g.crate('b', t)); assert.equal(p('b').hp, 100);
  p('b').crates = 0; p('b').crateAt = -Infinity; p('b').hp = 10; p('b').alive = false; assert.equal(g.crate('b', t), false, 'νεκρός');
});
test('κουτί ζωής: όχι σε μονομαχία, ζόμπι ή καταζητούμενο, και νέος αγώνας ξεκινά από την αρχή', () => {
  const d = match('duel', 2); d.p('a').hp = 10; assert.equal(d.g.crate('a', d.t), false);
  for (const [mode, side] of [['zombies', 'zombie'], ['wanted', 'wanted']]) { const m = match(mode), id = 'abc'.split('').find((x) => m.p(x).side === side); m.p(id).hp = 10; assert.equal(m.g.crate(id, m.t), false, mode); }
  const { g, p, t } = match('ffa', 2); p('a').hp = 10; g.crate('a', t); assert.equal(p('a').crates, 1);
  g.tick(RULES.countdownMs + RULES.matchMs); assert.equal(g.phase, 'ended'); g.backToLobby(); assert.ok(g.start(1e6)); assert.equal(p('a').crates, 0);
});
test('κουτί ζωής: έρχεται όσο κρατάς, γυρίζει πίσω αν αφήσεις', () => {
  let k = 0; for (let i = 0; i < 30; i++) k = pull(k, true, 1 / 60); assert.ok(Math.abs(k - 0.5) < 0.01);
  for (let i = 0; i < 60; i++) k = pull(k, false, 1 / 60); assert.equal(k, 0);
  for (let i = 0; i < 61; i++) k = pull(k, true, 1 / 60); assert.equal(k, 1);
});
