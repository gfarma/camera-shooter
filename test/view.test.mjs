import test from 'node:test';
import assert from 'node:assert/strict';
import { crop, needsView } from '../js/view.js';

test('η εικόνα γεμίζει την οθόνη χωρίς να παραμορφωθεί', () => {
  for (const [W, H, w, h] of [[1920, 1080, 874, 402], [1080, 1920, 402, 874], [1920, 1080, 874, 292], [1080, 1920, 874, 402]]) {
    const s = crop(W, H, w, h);
    assert.ok(Math.abs(s.w / s.h - w / h) < 1e-9);
    assert.ok(s.x >= -1e-9 && s.y >= -1e-9 && s.x + s.w <= W + 1e-9 && s.y + s.h <= H + 1e-9);
    assert.ok(Math.abs(s.w - W) < 1e-9 || Math.abs(s.h - H) < 1e-9);
  }
});

test('ζωγραφίζουμε εμείς μόνο στα iPhone που έχουν το λάθος', () => {
  const ua = (os, v) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${v}Mobile/15E148`;
  assert.equal(needsView(ua('18_7', 'Version/27.2 ')), true);
  assert.equal(needsView(ua('18_7', '')), true); // από εικονίδιο
  assert.equal(needsView(ua('18_5', 'Version/18.5 ')), false);
  assert.equal(needsView(ua('17_4', '')), false);
  assert.equal(needsView('Mozilla/5.0 (Linux; Android 16; K) Chrome/150.0 Mobile Safari/537.36', 5), false);
  assert.equal(needsView('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/27.0 Safari/605.1.15', 0), false);
});
