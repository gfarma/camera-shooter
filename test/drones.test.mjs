import test from 'node:test';
import assert from 'node:assert/strict';
import { viewFrom, direction, project } from '../js/drones.js';

const deg = Math.PI / 180, at = (az, el, view) => project(direction(az * deg, el * deg), view, 500);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1.5, `${m ?? ''} ${a} αντί ${b}`);

test('όρθιο κινητό: μπροστά στο κέντρο, ανατολή δεξιά, ψηλά πάνω, πίσω δεν φαίνεται', () => {
  const v = viewFrom(0, 90, 0);
  let p = at(0, 0, v); near(p.x, 0); near(p.y, 0); assert.ok(p.depth > 0.99);
  p = at(20, 0, v); near(p.x, 500 * Math.tan(20 * deg)); near(p.y, 0);
  p = at(0, 20, v); near(p.y, -500 * Math.tan(20 * deg));
  assert.ok(at(180, 0, v).depth < 0);
});
test('γυρνώντας το κινητό αριστερά, ο στόχος φεύγει δεξιά. Σηκώνοντάς το, κατεβαίνει', () => {
  assert.ok(at(0, 0, viewFrom(20, 90, 0)).x > 150);
  assert.ok(at(0, 0, viewFrom(0, 110, 0)).y > 150);
});
test('σε οριζόντια θέση ο ορίζοντας μένει ίσιος', () => {
  // Κινητό γυρισμένο 90° αριστερά (gamma -90), οθόνη στις 90°.
  const v = viewFrom(0, 0, -90, 90), a = at(90, 0, v), b = at(100, 0, v), c = at(90, 10, v);
  near(a.x, 0); near(a.y, 0); assert.ok(b.x > 60, `${b.x}`); near(b.y, 0); assert.ok(c.y < -60, `${c.y}`);
});
