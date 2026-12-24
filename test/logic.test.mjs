import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES, WEAPONS, GRENADE, grenadeDamage, shotDamage } from '../js/logic.js';

function match(n = 3) {
  const events = [], g = new Game((e) => events.push(e));
  const ids = ['a', 'b', 'c', 'd'].slice(0, n);
  ids.forEach((id, i) => { g.join(id, id); g.setLook(id, [[i / 4, 0.5, 0.5, 1]]); g.setReady(id); });
  assert.ok(g.start(0));
  g.tick(RULES.countdownMs);
  return { g, events, t: RULES.countdownMs + 1000 };
}

test('δεν ξεκινά χωρίς χρώμα, με έναν παίκτη ή πριν φορτώσουν όλοι', () => {
  const g = new Game();
  g.join('a', 'A'); g.setLook('a', [[1, 0, 0, 1]]); g.setReady('a');
  assert.equal(g.start(0), false);
  g.join('b', 'B'); g.setReady('b');
  assert.equal(g.start(0), false);
  g.setLook('b', [[0, 0, 1, 1]]);
  assert.equal(g.start(0), true);
});

test('έως 6 παίκτες, κανένας νέος μέσα στον αγώνα, επιστροφή με το σκορ του', () => {
  const { g, t } = match(4);
  assert.equal(g.join('e', 'E').reason, 'started');
  g.shot('a', 'b', 'rifle', 'body', t);
  g.leave('b');
  assert.equal(g.shot('a', 'b', 'rifle', 'body', t + 500), false);
  assert.ok(g.join('b', 'b').ok);
  assert.equal(g.players.get('b').hp, 88);
  const h = new Game();
  for (const id of 'abcdef') assert.ok(h.join(id, id).ok);
  assert.equal(h.join('g', 'g').reason, 'full');
  assert.equal([...h.players.values()].filter((p) => p.team === 'a').length, 3);
});

test('damage πιστολιού, τουφεκιού και διπλό στο κεφάλι', () => {
  const { g, t } = match();
  g.shot('a', 'b', 'pistol', 'body', t);
  assert.equal(g.players.get('b').hp, 80);
  g.shot('a', 'b', 'pistol', 'head', t + 1000);
  assert.equal(g.players.get('b').hp, 40);
  g.shot('c', 'b', 'rifle', 'head', t + 1000);
  assert.equal(g.players.get('b').hp, 16);
});

test('kill, επιστροφή σε 5 δευτερόλεπτα με προστασία και νέες χειροβομβίδες', () => {
  const { g, events, t } = match();
  g.throwGrenade('b', t);
  for (let i = 0; i < 5; i++) g.shot('a', 'b', 'pistol', 'body', t + i * 1000);
  const b = g.players.get('b'), died = t + 4000;
  assert.equal(b.alive, false);
  assert.equal(g.players.get('a').kills, 1);
  assert.equal(g.shot('b', 'a', 'pistol', 'body', died + 100), false);
  g.tick(died + RULES.respawnMs - 1); assert.equal(b.alive, false);
  g.tick(died + RULES.respawnMs); assert.equal(b.alive, true);
  assert.deepEqual([b.hp, b.grenades], [100, GRENADE.perLife]);
  assert.equal(g.shot('a', 'b', 'pistol', 'body', died + RULES.respawnMs + 100), false);
  assert.equal(events.at(-1).e, 'blocked');
  assert.ok(g.shot('a', 'b', 'pistol', 'body', died + RULES.respawnMs + RULES.shieldMs + 1));
});

test('ρυθμός βολής: περνούν λίγες μαζί, όχι απεριόριστες', () => {
  const { g, t } = match();
  let ok = 0;
  for (let i = 0; i < 40; i++) if (g.shot('a', 'b', 'rifle', 'body', t)) ok++;
  assert.ok(ok >= 3 && ok <= 7, `πέρασαν ${ok}`);
  const m = match();
  let steady = 0;
  for (let i = 0; i < 8; i++) if (m.g.shot('a', 'b', 'rifle', 'body', m.t + i * 120)) steady++;
  assert.equal(steady, 8);
});

test('χειροβομβίδα: δύο ανά ζωή, φιτίλι, damage με την απόσταση, όχι στον εαυτό', () => {
  assert.deepEqual([1, 2, 7, 12, 12.1, NaN, -1].map(grenadeDamage), [90, 90, 55, 20, 0, 0, 0]);
  const { g, t } = match();
  assert.ok(g.throwGrenade('a', t));
  assert.equal(g.explode('a', [{ id: 'b', dist: 1 }], t + 300), false);
  assert.ok(g.explode('a', [{ id: 'b', dist: 1 }, { id: 'b', dist: 1 }, { id: 'c', dist: 7 }, { id: 'a', dist: 1 }], t + GRENADE.fuseMs));
  assert.deepEqual(['a', 'b', 'c'].map((i) => g.players.get(i).hp), [100, 10, 45]);
  assert.equal(g.explode('a', [{ id: 'b', dist: 1 }], t + 9000), false);
  assert.ok(g.throwGrenade('a', t)); assert.equal(g.throwGrenade('a', t), false);
});

test('τέλος στα 5 λεπτά, κατάταξη, νέος γύρος', () => {
  const { g, t } = match();
  for (let i = 0; i < 3; i++) g.shot('c', 'a', 'pistol', 'head', t + i * 1000);
  g.tick(RULES.countdownMs + RULES.matchMs);
  assert.equal(g.phase, 'ended');
  assert.equal(g.ranking()[0].id, 'c');
  assert.equal(g.shot('c', 'b', 'pistol', 'body', RULES.countdownMs + RULES.matchMs + 1), false);
  assert.ok(g.backToLobby() && g.start(1e6));
  assert.equal(g.players.get('c').kills, 0);
});

test('σκουπίδια από το δίκτυο δεν ρίχνουν το παιχνίδι', () => {
  const { g, t } = match();
  assert.equal(g.shot('a', 'zzz', 'pistol', 'body', t), false);
  assert.equal(g.shot('a', 'b', 'constructor', 'body', t), false);
  g.throwGrenade('a', t);
  assert.ok(g.explode('a', [null, 5, { id: 'b', dist: 'x' }], t + 3000));
  assert.equal(g.players.get('b').hp, 100);
  for (const bad of ['<b>', [], [[1, 2, 3, 1]], [[0, 0, 0]], [['x', 0, 0, 1]], null]) assert.equal(new Game().join('a', 'a') && (() => { const h = new Game(); h.join('a', 'a'); return h.setLook('a', bad); })(), false);
});

test('καραμπίνα: 70 από κοντά, λιγότερο πιο μακριά, τίποτα μετά τα 9 μέτρα', () => {
  assert.deepEqual([0.5, 2, 5.5, 9, 9.1, undefined].map((d) => shotDamage(WEAPONS.shotgun, d)), [70, 70, 40, 10, 0, 0]);
  const { g, t } = match();
  g.shot('a', 'b', 'shotgun', 'body', t, 5.5);
  assert.equal(g.players.get('b').hp, 60);
  assert.equal(g.shot('a', 'b', 'shotgun', 'head', t + 2000, 15), false);
});

test('sniper: 80 στο σώμα από όσο μακριά κι αν είναι, headshot σκοτώνει, αργή βολή', () => {
  const { g, t } = match();
  g.shot('a', 'b', 'sniper', 'body', t, 25);
  assert.equal(g.players.get('b').hp, 20);
  assert.equal(g.shot('a', 'c', 'sniper', 'head', t + 400, 25), false);
  assert.ok(g.shot('a', 'c', 'sniper', 'head', t + 1500, 25));
  assert.equal(g.players.get('c').alive, false);
});

test('η σφαίρα που έφυγε πριν πεθάνεις μετράει, όποια έφυγε μετά όχι', () => {
  const dead = () => { const m = match(); m.g.shot('a', 'b', 'sniper', 'head', m.t); return m; };
  let { g, t } = dead();
  assert.equal(g.players.get('b').alive, false);
  assert.equal(g.shot('b', 'a', 'pistol', 'body', t + 200, 3, undefined, 150), false);
  assert.ok(g.shot('b', 'a', 'pistol', 'body', t + 200, 3, undefined, 300));
  assert.equal(g.players.get('a').hp, 80);
  ({ g, t } = dead());
  assert.equal(g.shot('b', 'a', 'pistol', 'body', t + 3000, 3, undefined, 9999), false);
  for (const bad of ['x', NaN, -500, null]) assert.equal(g.shot('b', 'a', 'pistol', 'body', t + 10, 3, undefined, bad), false);
});
