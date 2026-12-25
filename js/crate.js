// Κουτί ζωής με αλεξίπτωτο. Το βάζεις στο στόχαστρο, κρατάς το κουμπί και έρχεται πάνω σου. Ένα κάθε φορά, και μόνο δικό σου.
// Λευκός σταυρός σε πράσινο: ο κόκκινος σταυρός σε λευκό είναι προστατευμένο έμβλημα και δεν μπαίνει σε παιχνίδια.
// Το πότε και το πόσες φορές το λέει το CRATE στο logic.js.
import { CRATE } from './logic.js';
import { direction, focalOf, project, smooth, viewFrom } from './drones.js';
import { RoomLight, lit, picture } from './sprites.js';

const RAD = Math.PI / 180, WIDE = 1.05, FAR = 8; // πλάτος σε μέτρα, απόσταση
const mix = (a, b, k) => a + (b - a) * k;

// Πόσο έχει έρθει (0 έως 1). Αν αφήσεις το κουμπί, γυρίζει πίσω.
export const pull = (k, holding, dt) => Math.max(0, Math.min(1, k + (holding ? dt / (CRATE.holdMs / 1000) : -dt * 1.6)));

export class Crate {
  #view = viewFrom(0, 90, 0); #sensor = false; #raf = 0; #last = 0; #box = null; #art = null; #looks = {};

  // on: { got(), gone() }
  constructor({ canvas, stage, video, zoom, on }) { Object.assign(this, { canvas, stage, video, zoom, on, holding: false, aimed: false }); this.c = canvas.getContext('2d'); this.light = new RoomLight(video); this.#art = Object.fromEntries(['crate', 'chute'].map((n) => [n, picture(`img/${n}.webp`)])); }

  turn(view) { this.#view = this.#sensor ? smooth(this.#view, view) : view; this.#sensor = true; }
  get live() { return !!this.#box; }
  get k() { return this.#box?.k ?? 0; }
  get pulling() { return this.holding && this.live; }

  drop() {
    const facing = Math.atan2(this.#view.ahead[0], this.#view.ahead[1]), side = Math.random() < 0.5 ? -1 : 1;
    this.#box = { az: facing + side * (this.#sensor ? 25 + Math.random() * 65 : 6) * RAD, age: 0, k: 0 };
    this.#last = performance.now();
    this.#raf ||= requestAnimationFrame((t) => this.#tick(t));
  }
  clear() { this.#box = null; this.holding = this.aimed = false; cancelAnimationFrame(this.#raf); this.#raf = 0; this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  #tick(now) {
    this.#raf = 0;
    const b = this.#box, dt = Math.min(0.1, Math.max(0, now - this.#last) / 1000), { clientWidth: w, clientHeight: h } = this.stage, dpr = Math.min(2, devicePixelRatio || 1), cv = this.canvas, c = this.c;
    if (!b) return;
    this.#last = now; b.age += dt;
    const life = CRATE.lifeMs / 1000, f = focalOf(this.video, this.stage, this.zoom());
    b.k = pull(b.k, this.holding && (this.aimed || b.k > 0), dt);
    if (b.k >= 1) { this.clear(); this.on.got(); return; }
    if (b.age > life && !b.k) { this.clear(); this.on.gone(); return; }
    // Κατεβαίνει αργά και κουνιέται. Όσο το τραβάς, φεύγει από τη θέση του και έρχεται προς το πρόσωπό σου.
    const near = b.k * b.k, fall = direction(b.az + Math.sin(b.age * 1.1) * 1.6 * RAD, mix(15, -4, Math.min(1, b.age / life)) * RAD), dir = fall.map((v, i) => mix(v, this.#view.ahead[i] - this.#view.up[i] * 0.12, near));
    const p = project(dir, this.#view, f), size = (f * WIDE) / mix(FAR, 1.1, near), x = w / 2 + p.x, y = h / 2 + p.y;
    this.aimed = p.depth > 0 && Math.abs(p.x) < size * 0.75 + 12 && Math.abs(p.y) < size * 0.95 + 12;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    if (p.depth <= 0.05 || x < -size * 0.4 || x > w + size * 0.4 || y < -size * 0.6 || y > h + size * 1.4) this.#arrow(p, w, h, b.age);
    else {
      const swing = Math.sin(b.age * 1.7) * 0.09 * (1 - near) + near * Math.sin(b.age * 14) * 0.05, blink = b.age > life - 2.5 && !b.k ? 0.55 + 0.45 * Math.sin(b.age * 16) : 1;
      c.save(); c.translate(x, y - size * 0.75); c.rotate(swing); c.translate(0, size * 0.75);
      this.light.tick(performance.now());
      const put = (im, x, y, W, H) => { if (!im.complete || !im.naturalWidth) return; const a = lit((this.#looks[im.src] ??= {}), im, [0, 0, im.naturalWidth, im.naturalHeight], W, H, this.light, { sharp: Math.max(this.video.videoWidth, 1) / Math.max(w, 1), haze: 0.05 * (1 - near) }); c.drawImage(a.im, 0, 0, a.w, a.h, x, y, W, H); };
      c.globalAlpha = blink * Math.max(0, 1 - b.k * 5); if (c.globalAlpha) put(this.#art.chute, -size * 0.84, -size * 2.22, size * 1.68, size * 1.904);
      c.globalAlpha = blink; put(this.#art.crate, -size * 0.6, -size * 0.48, size * 1.2, size * 0.96);
      c.restore();
    }
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }

  // Πράσινο βέλος στην άκρη, προς τα εκεί που πρέπει να γυρίσεις.
  #arrow(p, w, h, age) {
    const c = this.c, behind = p.depth <= 0.05, a = Math.atan2(behind ? 0 : p.y, behind ? (p.x < 0 ? -1 : 1) : p.x);
    const k = Math.min((w / 2 - 34) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - 92) / Math.abs(Math.sin(a) || 1e-6)), r = 17 + Math.sin(age * 6) * 1.5;
    c.save(); c.translate(w / 2 + Math.cos(a) * k, h / 2 + Math.sin(a) * k); c.shadowColor = '#000'; c.shadowBlur = 6; c.fillStyle = '#3fae5a';
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    c.save(); c.rotate(a); c.beginPath(); c.moveTo(r + 11, 0); c.lineTo(r - 2, 9); c.lineTo(r - 2, -9); c.fill(); c.restore();
    c.shadowBlur = 0; c.fillStyle = '#fff'; c.fillRect(-3, -9, 6, 18); c.fillRect(-9, -3, 18, 6); c.restore();
  }
}
