import test from 'node:test';
import assert from 'node:assert/strict';
import { bands, barShows } from '../js/fullview.js';

const ua = (v) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Mobile/15E148 Safari/604.1`;
const phone = { ua: ua('26.2'), standalone: false, screenW: 402, screenH: 874, innerW: 402, innerH: 714 };

test('κάθετα στο Safari η εικόνα πιάνει όλο το ύψος της οθόνης', () => {
  const b = bands(phone);
  assert.deepEqual(b, { top: 62, bottom: 98 });
  assert.equal(b.top + phone.innerH + b.bottom, phone.screenH);
});

test('αλλού δεν αλλάζει τίποτα', () => {
  assert.equal(bands({ ...phone, ua: ua('18.6') }), null); // παλιό Safari: οι μπάρες δεν είναι διάφανες
  assert.equal(bands({ ...phone, standalone: true }), null);
  assert.equal(bands({ ...phone, innerW: 750, innerH: 340 }), null);
  assert.equal(bands({ ...phone, innerH: 874 }), null);
  assert.equal(bands({ ...phone, ua: 'Mozilla/5.0 (Linux; Android 16; K) Chrome/150.0 Mobile Safari/537.36' }), null);
});

test('στο πλάι ζητά σύρσιμο μόνο όσο φαίνεται η μπάρα του Safari', () => {
  const side = { ua: ua('26.2'), standalone: false, innerW: 874, innerH: 330, full: 402 };
  assert.equal(barShows(side), true);
  assert.equal(barShows({ ...side, innerH: 402 }), false);
  assert.equal(barShows({ ...side, standalone: true }), false);
  assert.equal(barShows({ ...side, innerW: 402, innerH: 714, full: 812 }), false); // κάθετα
  assert.equal(barShows({ ...side, ua: 'Mozilla/5.0 (Linux; Android 16; K) Chrome/150.0 Mobile Safari/537.36' }), false);
});
