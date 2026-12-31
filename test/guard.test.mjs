import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game, RULES, DRONE } from '../js/logic.js';
import { KINDS } from '../js/foes.js';
import { validState, validEvent } from '../js/guard.js';
import { Host, newKey, isKey, idOf, meter } from '../js/net.js';

function match(mode = 'ffa', ids = ['a', 'b', 'c']) {
  const events = [], g = new Game((e) => events.push(e));
  ids.forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  g.setMode(mode); g.setFoes(KINDS); g.setStations(true);
  assert.ok(g.start(0)); g.tick(RULES.countdownMs);
  return { g, events, t: RULES.countdownMs + 5000 };
}
const sent = (x) => JSON.parse(JSON.stringify(x));

test('ό,τι στέλνει ένας κανονικός αγώνας περνάει, σε κάθε φάση', () => {
  for (const mode of ['ffa', 'duel', 'teams', 'zombies', 'wanted']) {
    const { g, events, t } = match(mode);
    assert.ok(validState(sent(new Game().snapshot(0)))); assert.ok(validState(sent(g.snapshot(t))));
    g.shot('a', 'b', 'sniper', 'head', t); g.throwGrenade('a', t); g.explode('a', [{ id: 'c', dist: 1 }], t + 3000); g.droneHit('c', 14, t + 4000, 'wolf'); g.droneDown('c', 'tank', t + 4000);
    for (const k of ['health', 'ammo', 'double']) { g.take('a', k, t); g.take('c', k, t); }
    g.leave('b'); g.tick(RULES.countdownMs + RULES.matchMs);
    assert.ok(validState(sent(g.snapshot(t)))); for (const e of events) assert.ok(validEvent(sent(e)), JSON.stringify(e));
  }
});

test('χαλασμένα μηνύματα δεν φτάνουν στην οθόνη', () => {
  const { g, t } = match(), good = sent(g.snapshot(t)), bad = (change) => { const s = structuredClone(good); change(s); return s; };
  for (const s of [null, 5, 'x', [], {}, bad((x) => { x.mode = 'constructor'; }), bad((x) => { x.phase = 'z'; }), bad((x) => { x.players = Array(500).fill(x.players[0]); }), bad((x) => { x.players[0].name = 'x'.repeat(9999); }), bad((x) => { x.players[0].name = {}; }), bad((x) => { x.players[0].look = [['red', 0, 0, 1]]; }), bad((x) => { x.night.table = null; }), bad((x) => { x.players[0].hp = 1e9; })]) assert.equal(validState(s), false);
  for (const e of [null, {}, { e: 5 }, { e: 'took', kind: 'constructor' }, { e: 'hit', dmg: 'x' }, { e: 'hit', dmg: 1e9 }, { e: 'kill', weapon: 'toString' }]) assert.equal(validEvent(e), false);
});

test('όνομα: χωρίς αόρατους χαρακτήρες, και ό,τι δεν είναι κείμενο γίνεται Παίκτης', () => {
  const g = new Game();
  g.join('a', '\u202eΝί\u200bκος\u0007<b>'); g.join('b', { toString: 1 }); g.join('c', 'Ελένη 👩‍🚀');
  assert.deepEqual([...g.players.values()].map((p) => p.name), ['Νίκοςb', 'Παίκτης', 'Ελένη 👩‍🚀']);
});

test('εχθροί του υπολογιστή: πόντοι μόνο με ρυθμό που γίνεται', () => {
  const { g, t } = match(), a = g.players.get('a'); a.mission = null;
  for (let i = 0; i < 500; i++) g.droneDown('a', 'tank', t);
  assert.ok(a.score <= 2);
  for (let s = 1, before = a.downed; s < 10; s++) { for (let i = 0; i < 3; i++) assert.ok(g.droneDown('a', 'monster', t + 9000 + s * 11000)); assert.equal(a.downed, before + s * 3); } // το πιο γρήγορο που στέλνει το παιχνίδι
  assert.ok(3 * DRONE.everyMs <= 11000);
});

test('μετρητής: οι ριπές περνούν, η πλημμύρα κόβεται', () => {
  const m = meter(40, 400), got = Array.from({ length: 5000 }, m);
  assert.ok(got.slice(0, 400).every((x) => x === 'ok')); assert.equal(got[500], 'skip'); assert.equal(got.at(-1), 'cut');
});

// Ψεύτικο δίκτυο: ο host όπως είναι, χωρίς browser.
class Wire { constructor() { this.on_ = {}; } on(e, f) { (this.on_[e] ??= []).push(f); } off() {} async emit(e, x) { for (const f of this.on_[e] ?? []) await f(x); } }
class Conn extends Wire { constructor(serialization = 'json') { super(); this.serialization = serialization; this.open = true; this.got = []; } send(m) { this.got.push(m); } close() { if (this.open) { this.open = false; this.emit('close'); } } }
async function room() {
  let peer; globalThis.Peer = class extends Wire { constructor() { super(); peer = this; this.open = true; setTimeout(() => this.emit('open')); } destroy() {} };
  const heard = [], joined = [], h = new Host({ onJoin: (pid) => { joined.push(pid); return { ok: true }; }, onMessage: (pid, m) => heard.push([pid, m]), onLeave() {}, onYield() {} });
  await h.open();
  const call = (c = new Conn()) => { peer.emit('connection', c); return c; };
  return { h, heard, joined, call };
}

test('κάθε παίκτης αναγνωρίζεται από το κλειδί του', async (t) => {
  const { h, heard, joined, call } = await room(); t.after(() => h.close());
  const key = newKey(), id = await idOf(key), a = call();
  assert.ok(isKey(key) && !isKey(id));
  await a.emit('data', { t: 'join', key, name: 'a' }); assert.deepEqual([joined, a.got.at(-1).t], [[id], 'welcome']);
  const other = call();
  for (const m of [{ t: 'join', key: id, name: 'x' }, { t: 'join', pid: id, name: 'x' }, { t: 'join', key: [key], name: 'x' }, { t: 'quit' }, null, 'x']) await other.emit('data', m);
  assert.equal(h.conns.get(id), a); assert.deepEqual([joined.length, heard.length], [1, 0]);
  const back = call(); await back.emit('data', { t: 'join', key, name: 'a' }); // ο ίδιος, με νέα σύνδεση
  assert.equal(h.conns.get(id), back); assert.equal(a.open, false); assert.equal(h.waiting.size, 1);
  assert.ok(!JSON.stringify(heard).includes(key));
});

test('άγνωστες συνδέσεις: ως 30 μαζί, και μόνο json', async (t) => {
  const { h, call } = await room(); t.after(() => { for (const c of h.waiting) c.close(); h.close(); });
  assert.equal(call(new Conn('binary')).open, false);
  const all = Array.from({ length: 40 }, () => call()); assert.equal(all.filter((c) => c.open).length, 30);
  for (let i = 0; i < 5000; i++) await all[0].emit('data', { t: 'probe' });
  assert.equal(all[0].open, false); assert.ok(all[0].got.length < 500);
});

test('οι σελίδες δεν έχουν κώδικα μέσα στο HTML, αλλιώς τον κόβει η πολιτική ασφαλείας', () => {
  for (const f of ['index.html', 'stations.html']) {
    const s = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(s, /Content-Security-Policy/); assert.doesNotMatch(s, /<script(?![^>]*src=)|\son[a-z]+="|https?:\/\/(?!0\.peerjs\.com|sketchfab|creativecommons)[^"]*\.js/);
  }
});
