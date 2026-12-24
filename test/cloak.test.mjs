import test from 'node:test';
import assert from 'node:assert/strict';
import { hidden, shapeOf, boundsOf, room, NEAR, FAR } from '../js/cloak.js';

test('από μακριά κρύβεται, από κοντά φαίνεται για να μην πέσεις πάνω του', () => {
  assert.equal(hidden(FAR), 1); assert.equal(hidden(6), 1);
  assert.ok(hidden(NEAR) <= 0.3 && hidden(0.4) <= 0.3);
  assert.ok(hidden(1.7) > 0.3 && hidden(1.7) < 1);
});

test('χωρίς αρθρώσεις η κάλυψη πιάνει όλο το πλαίσιο του ανθρώπου', () => {
  const box = { x: 100, y: 50, w: 80, h: 300 }, b = boundsOf(shapeOf({ body: null, box }));
  assert.ok(b.x <= 100 && b.y <= 50 && b.x + b.w >= 180 && b.y + b.h >= 350);
});

test('φόντο παίρνει μέχρι την άκρη ή τον διπλανό παίκτη, για να μη φανεί διπλός', () => {
  const r = { x: 400, y: 100, w: 200, h: 500 };
  assert.deepEqual(room(r, [], 1000), { left: 400, right: 400 });
  assert.deepEqual(room(r, [{ x: 650, y: 100, w: 100, h: 400 }], 1000), { left: 400, right: 50 });
  assert.deepEqual(room(r, [{ x: 550, y: 100, w: 100, h: 400 }], 1000), { left: 400, right: 0 });
  assert.deepEqual(room(r, [{ x: 650, y: 700, w: 100, h: 100 }], 1000), { left: 400, right: 400 });
  assert.deepEqual(room({ x: 0, y: 0, w: 1000, h: 500 }, [], 1000), { left: 0, right: 0 });
});
