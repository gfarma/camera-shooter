import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES } from '../js/logic.js';
import { better, epochsNear, whyLost } from '../js/net.js';

const LOOK = [[0.8, 0.1, 0.1, 1]];
function match(mode = 'ffa', ids = ['a', 'b', 'c']) {
  const g = new Game(() => {}, () => 0);
  for (const id of ids) { g.join(id, id); g.setLook(id, LOOK); g.setReady(id); }
  g.setMode(mode); g.start(0); for (const p of g.players.values()) p.mission = null; g.tick(RULES.countdownMs); // οι αποστολές έχουν δικό τους τεστ
  return { g, t: RULES.countdownMs };
}
const travel = (g, now, later, host = 'a') => Game.load(JSON.parse(JSON.stringify(g.save(now, host))), later, () => {}, () => 0); // όπως περνά από το δίκτυο, σε κινητό με άλλο ρολόι

test('ο αγώνας συνεχίζει σε άλλο κινητό με ίδιο σκορ, ζωή και χρόνο', () => {
  const { g, t } = match();
  g.shot('a', 'b', 'sniper', 'head', t); g.shot('c', 'a', 'pistol', 'body', t);
  const n = travel(g, t + 1000, 9e6);
  assert.deepEqual(n.snapshot(9e6), g.snapshot(t + 1000));
  assert.equal(n.players.get('b').alive, false);
  n.tick(9e6 + RULES.respawnMs - 1001); assert.equal(n.players.get('b').alive, false);
  n.tick(9e6 + RULES.respawnMs - 1000); assert.equal(n.players.get('b').alive, true);
  assert.ok(n.shot('c', 'a', 'pistol', 'body', 9e6 + 5000));
  n.tick(9e6 + RULES.matchMs - 1000); assert.equal(n.phase, 'ended');
  assert.equal(n.night.played, 1);
});

test('η βραδιά και οι βαθμοί περνούν στον επόμενο host', () => {
  const { g } = match();
  g.tick(RULES.countdownMs + RULES.matchMs);
  const n = travel(g, 1e6, 5);
  assert.deepEqual(n.snapshot(5).night, g.snapshot(1e6).night);
  assert.ok(n.backToLobby() && n.start(100));
});

test('μονομαχία: ο γύρος ξαναπαίζεται με τον ίδιο αριθμό, το αποτέλεσμα δεν χάνεται', () => {
  const { g, t } = match('duel', ['a', 'b']);
  const n = travel(g, t, 50);
  assert.deepEqual([n.duel.state, n.duel.round], ['lower', 1]);
  g.early('a', t + 10);
  const d = travel(g, t + 20, 50);
  assert.equal(d.duel.state, 'done'); assert.equal(d.players.get('b').score, 1);
  d.tick(50 + 4000); assert.deepEqual([d.duel.state, d.duel.round], ['lower', 2]);
});

test('σειρά διαδοχής: χωρίς τον host και χωρίς όσους λείπουν', () => {
  const { g, t } = match();
  assert.deepEqual(['a', 'b', 'c', 'x'].map((id) => Game.heir(g.save(t, 'a'), id)), [-1, 0, 1, -1]);
  g.leave('b');
  assert.equal(Game.heir(g.save(t, 'a'), 'c'), 0);
});

test('κινητό που κοιμήθηκε: ο χρόνος του αγώνα δεν τρέχει στα κρυφά', () => {
  const { g, t } = match(), left = g.snapshot(t).left;
  g.shift(60000);
  assert.equal(g.snapshot(t + 60000).left, left);
});

test('δύο host: κερδίζει όποιος έχει παίκτες, αλλιώς ο πιο καινούργιος, ποτέ και οι δύο', () => {
  const list = [0, 1, 2].flatMap((epoch) => [0, 1].map((others) => ({ epoch, others })));
  assert.ok(better({ epoch: 0, others: 1 }, { epoch: 1, others: 0 }));
  assert.ok(better({ epoch: 1, others: 0 }, { epoch: 0, others: 0 }));
  for (const a of list) for (const b of list) if (a.epoch !== b.epoch) assert.notEqual(better(a, b), better(b, a));
  assert.ok(epochsNear(0).includes(1) && epochsNear(7).includes(6) && epochsNear(7).includes(8));
});

test('οι μυστικές αποστολές συνεχίζουν με την πρόοδό τους, και δεν δίνουν δεύτερη φορά πόντους', () => {
  const { g, t } = match(), order = (id, need) => ({ id, text: id, args: [], who: null, n: 0, need, done: false });
  g.players.get('a').mission = order('heads', 3); g.players.get('b').mission = order('knife', 1);
  g.shot('a', 'c', 'pistol', 'head', t); g.shot('b', 'a', 'knife', 'body', t, 1); g.shot('b', 'a', 'knife', 'body', t + 1000, 1);
  assert.ok(g.missionOf('b').done);
  const n = travel(g, t + 2000, 500);
  for (const id of ['a', 'b', 'c']) assert.deepEqual(n.missionOf(id), g.missionOf(id));
  assert.equal(n.missionOf('a').n, 1);
  assert.equal(n.players.get('b').score, g.players.get('b').score);
  assert.ok(n.snapshot(500).players.every((p) => p.mission === null)); // μυστικές ως το τέλος
});

test('αποτυχία σύνδεσης: ξεχωρίζει το κινητό που κοιμάται από το δίκτυο που κόβει', () => {
  const quiet = { open: false, peerConnection: { remoteDescription: null } }, blocked = { open: false, peerConnection: { remoteDescription: {} } }, silent = { open: true, peerConnection: { remoteDescription: {} } };
  assert.equal(whyLost([quiet, quiet]), 'asleep');
  assert.equal(whyLost([quiet, blocked]), 'unreachable');
  assert.equal(whyLost([quiet, silent]), 'asleep');
});
