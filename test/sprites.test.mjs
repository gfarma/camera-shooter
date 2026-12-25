import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { lightOf } from '../js/sprites.js';
import { FOES } from '../js/foes.js';

const room = (at) => Uint8ClampedArray.from({ length: 8 * 4 * 4 }, (_, i) => (i % 4 === 3 ? 255 : at((i >> 2) % 8, i % 4)));

test('το φως του χώρου: ένταση, χρώμα και πλευρά', () => {
  const grey = lightOf(room(() => 128));
  assert.ok(Math.abs(grey.mean - 0.5) < 0.01); assert.ok(Math.abs(grey.lean) < 0.01); assert.ok(grey.tint.every((t) => Math.abs(t - 1) < 0.01));
  assert.ok(lightOf(room((x) => (x > 3 ? 220 : 40))).lean > 0.5);
  assert.ok(lightOf(room((x) => (x > 3 ? 40 : 220))).lean < -0.5);
  const warm = lightOf(room((_, q) => [200, 140, 80][q])); assert.ok(warm.tint[0] > 1.1 && warm.tint[2] < 0.9);
  const black = lightOf(room(() => 0)); assert.ok(Object.values(black).flat().every(Number.isFinite));
});

test('κάθε κίνηση εχθρού χωράει στο φύλλο του, και τα φύλλα υπάρχουν', () => {
  for (const [kind, f] of Object.entries(FOES)) {
    if (!f.sheet) continue;
    for (const part of ['run', 'runSide', 'stand', 'recoil', 'attack', 'die']) if (f[part]) assert.ok(f[part][0] + f[part][1] <= f.sheet.cols * f.sheet.rows, `${kind} ${part}`);
    assert.ok(existsSync(new URL(`../img/foe-${f.sheet.file}.webp`, import.meta.url)));
  }
  for (const n of ['fx-boom', 'fx-puff', 'fx-flash', 'fx-shells', 'crate', 'chute']) assert.ok(existsSync(new URL(`../img/${n}.webp`, import.meta.url)), n);
});
