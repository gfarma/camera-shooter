import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES, DRONE } from '../js/logic.js';
import { KINDS } from '../js/foes.js';
import { pickMission, advance, MISSION } from '../js/missions.js';
import { blankFeats } from '../js/titles.js';

function match(mode = 'ffa', n = 3, drones = false) {
  const events = [], g = new Game((e) => events.push(e));
  ['a', 'b', 'c', 'd'].slice(0, n).forEach((id, i) => { g.join(id, `Π${id}`); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  g.setMode(mode); g.setFoes(drones ? KINDS : []); assert.ok(g.start(0)); g.tick(RULES.countdownMs);
  const p = (id) => g.players.get(id);
  const give = (id, mission, who = null) => { p(id).mission = { id: mission, text: '', args: [], who, n: 0, need: { shotgun: 2, sniper: 2, pistol: 2, heads: 3, run: 3, guns: 3, drones: 4, hunt: 2 }[mission] ?? 1, done: false }; };
  return { g, events, p, give, t: RULES.countdownMs + 3000, won: (id) => events.filter((e) => e.e === 'mission' && e.by === id).length };
}

test('αποστολές: διαφορετική στον καθένα, άλλη από την προηγούμενη, με στόχο πάντα αντίπαλο', () => {
  for (const mode of ['ffa', 'teams', 'wanted']) for (let i = 0; i < 60; i++) {
    const { g } = match(mode, 2 + (i % 3)), before = {};
    const check = () => {
      const all = [...g.players.values()];
      assert.equal(new Set(all.map((p) => p.mission.id)).size, all.length);
      for (const p of all) {
        assert.ok(p.mission.id !== 'drones'); assert.notEqual(p.mission.id, before[p.id]); before[p.id] = p.mission.id;
        if (p.mission.who) { const t = g.players.get(p.mission.who); assert.ok(t !== p && !(mode === 'teams' && t.side === p.side)); assert.deepEqual(p.mission.args, [t.name]); }
      }
    };
    check(); g.tick(g.endsAt); g.backToLobby(); g.start(1e6); check();
  }
});
test('αποστολές: όχι σε μονομαχία και ζόμπι', () => {
  for (const mode of ['duel', 'zombies']) { const { g } = match(mode); assert.equal(g.missionOf('a'), null); assert.ok([...g.players.values()].every((p) => p.mission === null)); }
});
test('αποστολές: 2 πόντοι μία φορά, και μυστική ως το τέλος', () => {
  const { g, p, give, t, won } = match();
  give('a', 'knife'); give('b', 'grenade'); give('c', 'run');
  g.shot('a', 'b', 'knife', 'body', t, 1); assert.equal(won('a'), 0);
  g.shot('a', 'b', 'knife', 'body', t + 1000, 1);
  assert.equal(won('a'), 1); assert.equal(p('a').score, 3 + MISSION.points);
  g.shot('a', 'c', 'knife', 'body', t + 2000, 1); g.shot('a', 'c', 'knife', 'body', t + 3000, 1);
  assert.equal(won('a'), 1); assert.equal(p('a').score, 6 + MISSION.points);
  assert.ok(g.snapshot(t).players.every((q) => q.mission === null)); assert.ok(g.missionOf('a').done); assert.ok(!g.missionOf('b').done);
  g.tick(g.endsAt);
  assert.deepEqual(g.snapshot(g.endsAt).players.map((q) => [q.id, q.mission.done]).sort(), [['a', true], ['b', false], ['c', false]]);
  assert.equal(g.missionOf('a'), null);
});
test('αποστολές: headshot στον πρώτο, μόνο αν είναι πρώτος', () => {
  const { g, p, give, t, won } = match();
  give('a', 'leader'); give('b', 'guns'); give('c', 'guns');
  g.shot('a', 'b', 'pistol', 'head', t); assert.equal(won('a'), 0, 'κανείς δεν έχει πόντους');
  p('b').score = 1; p('c').score = 2;
  g.shot('a', 'b', 'pistol', 'head', t + 1000); assert.equal(won('a'), 0);
  g.shot('a', 'c', 'pistol', 'body', t + 2000); assert.equal(won('a'), 0);
  g.shot('a', 'c', 'pistol', 'head', t + 3000); assert.equal(won('a'), 1);
});
test('αποστολές: συγκεκριμένος παίκτης, χαμηλή ζωή, headshot, σερί, διαφορετικά όπλα, εκδίκηση', () => {
  const f = (o) => ({ hp: 100, downed: 0, feats: { ...blankFeats(), ...o } });
  const run = (id, need, steps, who = null) => { const m = { id, who, n: 0, need, done: false }; return steps.map(([p, e]) => advance(m, p, { by: p, ...e })); };
  const kill = (to) => ({ type: 'kill', to: { id: to } }), hit = (to, head) => ({ type: 'hit', to: { id: to }, head });
  assert.deepEqual(run('hunt', 2, [[f(), kill('b')], [f(), kill('c')], [f(), hit('b')], [f(), kill('b')]], 'b'), [false, false, false, true]);
  assert.deepEqual(run('face', 1, [[f(), hit('c', true)], [f(), hit('b', false)], [f(), hit('b', true)]], 'b'), [false, false, true]);
  assert.deepEqual(run('low', 1, [[f(), kill('b')], [{ ...f(), hp: 0 }, kill('b')], [{ ...f(), hp: 30 }, hit('b')], [{ ...f(), hp: 30 }, kill('b')]]), [false, false, false, true]);
  assert.deepEqual(run('heads', 3, [[f(), hit('b', true)], [f(), hit('b', true)], [f(), hit('b', false)], [f(), hit('b', true)]]), [false, false, false, true]);
  assert.deepEqual(run('run', 3, [[f({ run: 2 }), kill('b')], [f({ run: 1 }), kill('b')], [f({ run: 3 }), kill('b')]]), [false, false, true]);
  assert.deepEqual(run('guns', 3, [[f({ guns: { knife: 2, pistol: 1 } }), kill('b')], [f({ guns: { knife: 1, pistol: 1, grenade: 1 } }), kill('b')]]), [false, true]);
  assert.deepEqual(run('revenge', 1, [[f(), kill('b')], [f({ revenge: 1 }), kill('b')]]), [false, true]);
});
test('αποστολές: drones μόνο όταν υπάρχουν στον αγώνα', () => {
  const pick = (drones) => { const seen = new Set(); for (let i = 0; i < 300; i++) seen.add(pickMission({ mode: 'ffa', drones, foes: [{ id: 'b', name: 'b' }], taken: [], random: Math.random }).id); return seen; };
  assert.ok(pick(true).has('drones')); assert.ok(!pick(false).has('drones'));
  for (const id of ['leader', 'face', 'hunt', 'revenge']) assert.ok(!pick(true).has(id), `${id} με δύο παίκτες`);
  const { g, give, p, won, t } = match('ffa', 2, true); give('a', 'drones');
  for (let i = 0; i < 4; i++) g.droneDown('a', 'drone', t);
  assert.equal(won('a'), 1); assert.equal(p('a').score, Math.floor(4 / DRONE.perPoint) + MISSION.points);
});
test('αποστολές: αν φύγει ο στόχος, βγαίνει άλλη, εκτός αν είχε ήδη πετύχει', () => {
  const { g, p, give } = match('ffa', 4);
  give('a', 'hunt', 'b'); give('c', 'face', 'b'); p('c').mission.done = true; give('d', 'face', 'a');
  g.leave('b');
  assert.notEqual(p('a').mission.who, 'b'); assert.equal(p('a').mission.n, 0); assert.equal(p('c').mission.who, 'b'); assert.equal(p('d').mission.who, 'a');
});
test('αποστολές: αν φύγουν όλοι οι άλλοι, το παιχνίδι δεν σπάει', () => {
  const { g, p, give } = match('ffa', 3);
  give('a', 'hunt', 'c'); g.leave('b'); g.leave('c');
  assert.equal(p('a').mission, null); assert.equal(g.missionOf('a'), null);
  g.join('c', 'c'); assert.ok(g.shot('a', 'c', 'pistol', 'body', RULES.countdownMs + 9000));
});
