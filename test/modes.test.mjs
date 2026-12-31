import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES, WEAPONS, STATION_WAIT, weaponsFor } from '../js/logic.js';
import { KINDS } from '../js/foes.js';

function match(mode, n = 3, { random = () => 0, stations = false, drones = false } = {}) {
  const events = [], g = new Game((e) => events.push(e), random), ids = ['a', 'b', 'c', 'd'].slice(0, n);
  ids.forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  g.setStations(stations); g.setFoes(drones ? KINDS : []);
  assert.ok(g.setMode(mode));
  assert.ok(g.start(0), g.missing());
  for (const p of g.players.values()) p.mission = null; // οι πόντοι τους έχουν δικό τους τεστ
  g.tick(RULES.countdownMs);
  return { g, events, p: (id) => g.players.get(id), t: RULES.countdownMs + 3000 };
}
const slay = (g, from, to, t, w = 'sniper') => { for (let i = 0; i < 12 && g.players.get(to).alive && g.phase === 'playing'; i++) g.shot(from, to, w, 'body', t + i * 1600, 1); return t + 12 * 1600; };

test('ομάδες: χωρίς φίλια πυρά, κοινό σκορ, δεν ξεκινά με άδεια ομάδα', () => {
  const { g, p, t } = match('teams', 4);
  const [a, mate, foe] = ['a', [...'bcd'].find((i) => p(i).side === p('a').side), [...'bcd'].find((i) => p(i).side !== p('a').side)];
  assert.equal(g.shot(a, mate, 'pistol', 'body', t), false);
  slay(g, a, foe, t); slay(g, mate, foe, t + 60000);
  assert.ok(g.teamScore(p('a').side) >= 1);
  g.tick(RULES.countdownMs + RULES.matchMs);
  assert.deepEqual(g.winner, { side: p('a').side });
  const h = new Game(); for (const id of 'ab') { h.join(id, id); h.setLook(id, [[0, 0, 0, 1]]); h.setReady(id); }
  h.setMode('teams'); h.switchTeam('b');
  assert.equal(h.missing(), 'teams');
});

test('ζόμπι: μόνο νύχια από κοντά, μολύνουν, νικούν όταν δεν μείνει άνθρωπος', () => {
  const { g, p, t } = match('zombies');
  assert.equal(p('a').side, 'zombie');
  assert.deepEqual(weaponsFor('zombies', 'zombie'), ['claw']);
  assert.equal(g.shot('a', 'b', 'sniper', 'head', t, 1), false);
  assert.equal(g.throwGrenade('a', t), false);
  assert.equal(g.shot('a', 'b', 'claw', 'head', t, 5), false);
  g.shot('a', 'b', 'claw', 'head', t + 1000, 2); assert.equal(p('b').hp, 50);
  g.shot('a', 'b', 'claw', 'body', t + 2000, 2);
  assert.equal(p('b').side, 'zombie');
  g.tick(t + 2000 + RULES.respawnMs); assert.equal(p('b').hp, RULES.zombieHp);
  assert.equal(g.shot('b', 'a', 'claw', 'body', t + 20000, 1), false);
  slay(g, 'b', 'c', t + 30000, 'claw');
  assert.equal(g.phase, 'ended'); assert.deepEqual(g.winner, { side: 'zombie' });
  const s = match('zombies'); s.g.tick(RULES.countdownMs + RULES.matchMs);
  assert.deepEqual(s.g.winner, { side: 'human' });
});

test('καταζητούμενος: 300 ζωή, οι κυνηγοί δεν χτυπιούνται, αλλάζει χέρια με 2 πόντους', () => {
  const { g, p, t } = match('wanted');
  assert.deepEqual([p('a').side, p('a').hp], ['wanted', 300]);
  assert.equal(g.shot('b', 'c', 'pistol', 'body', t), false);
  slay(g, 'b', 'a', t);
  assert.deepEqual([p('b').side, p('b').hp, p('b').score, p('a').side, p('a').maxHp], ['wanted', 300, 2, 'hunter', 100]);
  g.leave('b');
  assert.equal([...g.players.values()].filter((q) => q.side === 'wanted' && q.online).length, 1);
});

test('μονομαχία: σήμα μόνο με τα κινητά κάτω, νικά ο πιο γρήγορος και όχι όποιος έχει καλύτερη σύνδεση', () => {
  const { g, p, events } = match('duel', 2, { random: () => 0.5 });
  let t = RULES.countdownMs;
  g.setRaised('b', true); for (let i = 0; i < 60; i++) g.tick((t += 100));
  assert.equal(g.duel.state, 'lower');
  g.setRaised('b', false); for (let i = 0; i < 100 && g.duel.state !== 'draw'; i++) g.tick((t += 100));
  assert.equal(g.duel.state, 'draw'); assert.equal(events.at(-1).e, 'draw');
  g.shot('a', 'b', 'pistol', 'body', t + 700, 3, 690);
  g.shot('b', 'a', 'pistol', 'body', t + 900, 3, 610); // έφτασε μετά, αλλά πάτησε πρώτος
  g.tick(t + 1100);
  assert.deepEqual([p('a').score, p('b').score, g.duel.state], [0, 1, 'done']);
});

test('μονομαχία: όποιος βιαστεί χάνει τον γύρο, τέλος στις 5 νίκες', () => {
  const { g, p } = match('duel', 2, { random: () => 0 });
  let t = RULES.countdownMs;
  for (let r = 0; r < 5; r++) { for (let i = 0; i < 80 && g.duel.state !== 'wait'; i++) g.tick((t += 100)); assert.ok(g.early('a', t)); assert.equal(g.early('a', t), false); for (let i = 0; i < 40 && g.phase === 'playing' && g.duel.state === 'done'; i++) g.tick((t += 100)); }
  assert.equal(p('b').score, 5); assert.equal(g.phase, 'ended'); assert.deepEqual(g.winner, { id: 'b' });
});

test('σταθμοί: δίνουν μία φορά και ξαναγεμίζουν, όχι όταν είσαι γεμάτος ή αν είναι κλειστοί', () => {
  const { g, p, events, t } = match('ffa', 2, { stations: true });
  assert.equal(g.take('a', 'health', t), false); assert.equal(events.at(-1).why, 'full');
  g.shot('b', 'a', 'sniper', 'body', t, 5); assert.ok(g.take('a', 'health', t + 100)); assert.equal(p('a').hp, 70);
  assert.equal(g.take('a', 'health', t + 200), false); assert.equal(events.at(-1).why, 'wait');
  assert.ok(g.take('a', 'health', t + 100 + STATION_WAIT)); assert.equal(p('a').hp, 100);
  assert.ok(g.take('a', 'double', t + 41000)); g.shot('a', 'b', 'pistol', 'body', t + 42000, 3); assert.equal(p('b').hp, 60);
  assert.equal(g.take('a', 'constructor', t), false);
  const off = match('ffa', 2); assert.equal(off.g.take('a', 'double', off.t), false);
  assert.equal(WEAPONS.pistol.damage, 20);
});

test('μαχαίρι: μόνο από δίπλα, δύο χτυπήματα, 3 πόντοι το kill, και στις ομάδες', () => {
  const { g, p, events, t } = match('ffa', 2);
  assert.equal(g.shot('a', 'b', 'knife', 'body', t, 3), false);
  assert.ok(g.shot('a', 'b', 'knife', 'head', t + 1000, 1.8)); assert.equal(p('b').hp, 40);
  assert.ok(g.shot('a', 'b', 'knife', 'body', t + 2000, 1.8));
  assert.deepEqual([p('b').alive, p('a').score, p('a').kills, events.at(-1).points], [false, 3, 1, 3]);
  const m = match('teams', 2); slay(m.g, 'a', 'b', m.t, 'knife'); assert.equal(m.g.teamScore('a'), 3);
  const w = match('wanted', 2); slay(w.g, 'b', 'a', w.t, 'knife'); assert.equal(w.p('b').score, 4);
  assert.ok(!weaponsFor('duel').includes('knife') && !weaponsFor('drones').includes('knife') && !weaponsFor('zombies', 'zombie').includes('knife'));
});

test('drones στον αγώνα: χτυπούν, σκοτώνουν χωρίς πόντο σε κανέναν, δίνουν ζωή και πόντο στα 3', () => {
  const { g, p, events, t } = match('ffa', 2, { drones: true });
  assert.ok(g.droneHit('a', 10, t)); assert.equal(p('a').hp, 90);
  assert.equal(g.droneHit('a', 10, t + 100), false);
  assert.ok(g.droneHit('a', 9999, t + 1000)); assert.equal(p('a').hp, 72);
  g.droneDown('a', 'drone', t); assert.equal(p('a').hp, 87); g.droneDown('a', 'drone', t); assert.deepEqual([p('a').hp, p('a').score], [100, 0]);
  g.droneDown('a', 'drone', t); assert.deepEqual([p('a').score, events.at(-1).point], [1, true]);
  for (let i = 0; i < 8; i++) g.droneHit('b', 18, t + 5000 + i * 1000);
  assert.deepEqual([p('b').alive, p('b').deaths, p('a').score, events.at(-1).by], [false, 1, 1, null]);
  assert.equal(match('ffa', 2).g.droneHit('a', 10, t), false);
});
test('drones: δύο μόνο σε όποιον προηγείται, ποτέ σε ζόμπι ή μονομαχία', () => {
  const list = (a, b) => [{ id: 'a', score: a }, { id: 'b', score: b }];
  assert.deepEqual([Game.swarm(list(3, 1), 'a'), Game.swarm(list(3, 1), 'b'), Game.swarm(list(2, 2), 'a'), Game.swarm(list(0, 0), 'a')], [2, 1, 1, 1]);
  const z = match('zombies', 3, { drones: true }); assert.equal(z.g.droneHit('a', 10, z.t), false); assert.ok(z.g.droneHit('b', 10, z.t)); assert.equal(z.p('b').side, 'human');
  const d = match('duel', 2, { drones: true }); assert.equal(d.g.droneHit('a', 10, d.t), false);
});

test('έξοδος: ο host σταματά τον αγώνα για όλους, χωρίς νικητή και χωρίς βαθμούς', () => {
  const g = new Game();
  for (const id of 'abc') { g.join(id, id); g.setLook(id, [[0, 0, 0, 1]]); g.setReady(id); }
  assert.equal(g.abort(), false);
  assert.ok(g.start(0)); g.tick(RULES.countdownMs + 1); g.leave('c');
  assert.equal(g.abort(), true);
  assert.equal(g.phase, 'lobby'); assert.equal(g.night.played, 0); assert.equal(g.winner, null);
  assert.deepEqual([...g.players.keys()], ['a', 'b']);
  assert.ok(g.start(1e6), 'ξαναξεκινά με τις ίδιες μπλούζες');
});
test('έξοδος: όσο μένουν αντίπαλοι ο αγώνας συνεχίζει, αλλιώς γυρίζουν στο δωμάτιο', () => {
  const make = (mode, ids) => { const g = new Game(); for (const id of ids) { g.join(id, id); g.setLook(id, [[0, 0, 0, 1]]); g.setReady(id); } g.setMode(mode); assert.ok(g.start(0)); g.tick(RULES.countdownMs + 1); return g; };
  const g = make('ffa', 'abc');
  g.quit('c'); assert.equal(g.phase, 'playing'); assert.ok(g.join('c', 'c').ok, 'ξαναμπαίνει στον ίδιο αγώνα');
  g.quit('c'); g.quit('b'); assert.equal(g.phase, 'lobby'); assert.deepEqual([...g.players.keys()], ['a']);
  const t = make('teams', 'abc'), alone = [...t.players.values()].find((p, _, all) => all.filter((q) => q.side === p.side).length === 1);
  t.quit(alone.id); assert.equal(t.phase, 'lobby');
  const z = make('zombies', 'abcd'); z.quit([...z.players.values()].find((p) => p.side === 'zombie').id); assert.equal(z.phase, 'lobby');
  const w = make('wanted', 'abc'); w.quit([...w.players.values()].find((p) => p.side === 'wanted').id);
  assert.equal(w.phase, 'playing'); assert.equal([...w.players.values()].filter((p) => p.online && p.side === 'wanted').length, 1);
  const d = make('duel', 'ab'); d.quit('b'); assert.equal(d.phase, 'lobby'); d.tick(9e5); assert.equal(d.phase, 'lobby');
});
