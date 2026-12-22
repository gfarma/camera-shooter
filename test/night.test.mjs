import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES } from '../js/logic.js';

function room(mode, n = 3) {
  const events = [], g = new Game((e) => events.push(e), () => 0), ids = ['a', 'b', 'c', 'd'].slice(0, n);
  ids.forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  g.setMode(mode);
  let now = 0;
  const kill = (from, to, w = 'sniper') => { now += 10000; g.tick(now); for (let i = 0; i < 12 && g.players.get(to).alive && g.phase === 'playing'; i++) g.shot(from, to, w, 'body', (now += 1600), 1); };
  const play = (fn = () => {}) => { assert.ok(g.start(now)); g.tick((now += RULES.countdownMs)); now += 3000; fn(); if (g.phase !== 'ended') g.tick((now = g.endsAt)); assert.equal(g.phase, 'ended'); };
  const row = (id) => g.snapshot(now).night.table.find((r) => r.id === id);
  return { g, events, kill, play, row, title: (id) => g.players.get(id).title };
}

test('βραδιά: 3, 2, 1 βαθμοί, κούπα στους πέντε αγώνες και μετά από την αρχή', () => {
  const { g, kill, play, row } = room('ffa');
  g.setReady('a', 4);
  for (let i = 1; i <= RULES.nightGames; i++) {
    play(() => { kill('a', 'c'); kill('a', 'c'); kill('b', 'c'); });
    assert.deepEqual([row('a').gain, row('b').gain, row('c').gain], [3, 2, 1]);
    assert.deepEqual(g.night.cup, i === RULES.nightGames ? ['a'] : []);
    if (i < RULES.nightGames) g.backToLobby();
  }
  assert.equal(row('a').points, 15);
  assert.equal(g.players.get('a').cups, 5);
  g.backToLobby();
  assert.deepEqual([g.night.no, g.night.played, g.night.table.size], [2, 0, 0]);
});

test('βραδιά: όποιος φεύγει και ξαναμπαίνει κρατά τους βαθμούς του, όποιος λείπει δεν παίρνει', () => {
  const { g, kill, play, row } = room('ffa');
  play(() => kill('a', 'b'));
  g.leave('a'); g.backToLobby(); g.join('a', 'a'); g.setLook('a', [[0, 0.5, 0.5, 1]]); g.setReady('a');
  play(() => { kill('a', 'b'); g.leave('a'); });
  assert.equal(row('a').points, 3);
  assert.equal(row('a').gain, 0);
});

test('βραδιά: ομάδες και ζόμπι', () => {
  const t = room('teams', 4), side = (id) => t.g.players.get(id).team, foe = [...'bcd'].find((i) => side(i) !== side('a'));
  t.play(() => t.kill('a', foe));
  assert.deepEqual([...'abcd'].map((i) => t.row(i).gain), [...'abcd'].map((i) => (side(i) === side('a') ? 3 : 1)));
  t.g.backToLobby(); t.play();
  assert.ok([...'abcd'].every((i) => t.row(i).gain === 2));
  const z = room('zombies', 4);
  z.play(() => { z.kill('a', 'b', 'claw'); z.kill('a', 'c', 'claw'); z.kill('a', 'd', 'claw'); });
  assert.deepEqual([...'abcd'].map((i) => z.row(i).gain), [3, 1, 1, 2]);
  z.g.backToLobby(); z.play(() => z.kill('a', 'b', 'claw'));
  assert.deepEqual([...'abcd'].map((i) => z.row(i).gain), [1, 1, 3, 3]);
});

test('εκδίκηση: ένας πόντος παραπάνω, μία φορά, και όχι με δύο παίκτες', () => {
  const { g, events, kill, play } = room('ffa');
  play(() => { kill('a', 'b'); kill('b', 'a'); kill('b', 'a'); });
  assert.deepEqual(events.filter((e) => e.e === 'kill').map((e) => [e.points, e.revenge]), [[1, false], [2, true], [1, false]]);
  assert.equal(g.players.get('b').score, 3);
  const two = room('ffa', 2);
  two.play(() => { two.kill('a', 'b'); two.kill('b', 'a'); });
  assert.ok(two.events.filter((e) => e.e === 'kill').every((e) => e.points === 1 && !e.revenge));
});

test('τίτλοι: ένας στον καθένα, χωρίς διπλούς, και σβήνουν στον επόμενο αγώνα', () => {
  const { g, kill, play, title } = room('ffa', 4);
  play(() => { kill('a', 'd', 'knife'); kill('b', 'd'); kill('b', 'd'); });
  assert.equal(title('a').name, 'Χασάπης');
  assert.equal(title('b').name, 'Ελεύθερος σκοπευτής');
  assert.equal(title('c').name, 'Ειρηνιστής');
  assert.ok(title('d').why);
  g.backToLobby(); g.start(1e9);
  assert.equal(title('a'), null);
});
