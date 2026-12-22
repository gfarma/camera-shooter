// Σημάδια από σφαίρες σε τοίχους και αντικείμενα. Μένουν προς την κατεύθυνση που έριξες, με τον αισθητήρα κίνησης.
// Το κινητό δεν ξέρει πόσο μακριά είναι ο τοίχος: όταν περπατάς ξεφεύγουν λίγο, γι' αυτό σβήνουν γρήγορα.
import { project, smooth, focalOf } from './drones.js';

const LIFE = 9, FADE = 2, MAX = 40, SIZE = { pistol: 0.011, rifle: 0.009, shotgun: 0.006, sniper: 0.017 }; // ακτίνα τρύπας προς την εστίαση
const rand = (a, b) => a + Math.random() * (b - a);

// Το αντίστροφο του project: ποια κατεύθυνση στον χώρο δείχνει ένα σημείο της οθόνης (pixel από το κέντρο).
export function unproject(x, y, view, focal) {
  const v = view.ahead.map((a, i) => a * focal + view.right[i] * x - view.up[i] * y), n = Math.hypot(...v);
  return v.map((q) => q / n);
}

// Σκάγια σκορπισμένα μέσα στον κύκλο, οι υπόλοιπες σφαίρες στο κέντρο.
export const pattern = (wide) => (wide ? Array.from({ length: 9 }, () => { const a = rand(0, 6.3), r = wide * Math.sqrt(Math.random()); return [Math.cos(a) * r, Math.sin(a) * r]; }) : [[0, 0]]);

export class Marks {
  #list = []; #view = null; #raf = 0; #last = 0; #sprites = null; #boxes = []; #boxesAt = 0;

  constructor({ canvas, stage, video, zoom }) { Object.assign(this, { canvas, stage, video, zoom }); this.c = canvas.getContext('2d'); }

  turn(view) { this.#view = this.#view ? smooth(this.#view, view) : view; }
  get focal() { return focalOf(this.video, this.stage, this.zoom()); }

  // Επιστρέφει τα σημάδια της βολής, για να σβηστούν αν τελικά βρήκε άνθρωπο. Χωρίς αισθητήρα δεν μπαίνει κανένα.
  add(weapon, spread = 0) {
    if (!this.#view || !SIZE[weapon]) return [];
    this.#sprites ??= Array.from({ length: 5 }, chip);
    const f = this.focal, made = pattern(spread * f * 0.9).map(([x, y]) => ({ dir: unproject(x, y, this.#view, f), r: SIZE[weapon] * rand(0.85, 1.2), im: this.#sprites[(Math.random() * 5) | 0], a: rand(0, 6.3), age: 0 }));
    this.#list = [...this.#list, ...made].slice(-MAX);
    if (!this.#raf) { this.#last = performance.now(); this.#raf = requestAnimationFrame((t) => this.#tick(t)); }
    return made;
  }
  remove(made) { this.#list = this.#list.filter((m) => !made.includes(m)); }
  clear() { this.#list = []; cancelAnimationFrame(this.#raf); this.#raf = 0; this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  // Όσοι φαίνονται είναι μπροστά από τον τοίχο: το σημάδι δεν ζωγραφίζεται πάνω τους.
  people(targets) { this.#boxes = targets.map((t) => t.box).filter(Boolean); this.#boxesAt = performance.now(); }

  #tick(now) {
    this.#raf = 0;
    const dt = Math.min(0.1, Math.max(0, now - this.#last) / 1000), { clientWidth: w, clientHeight: h } = this.stage, dpr = Math.min(2, devicePixelRatio || 1), cv = this.canvas, c = this.c;
    this.#last = now;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    this.#list = this.#list.filter((m) => (m.age += dt) < LIFE);
    const f = this.focal, { videoWidth: W, videoHeight: H } = this.video, k = Math.max(w / W, h / H) * this.zoom(), boxes = now - this.#boxesAt < 700 ? this.#boxes : [];
    for (const m of this.#list) {
      const p = project(m.dir, this.#view, f), r = m.r * f, s = r * 7;
      if (p.depth <= 0.05 || Math.abs(p.x) > w / 2 + s || Math.abs(p.y) > h / 2 + s) continue;
      const vx = W / 2 + p.x / k, vy = H / 2 + p.y / k;
      if (boxes.some((b) => vx > b.x && vx < b.x + b.w && vy > b.y && vy < b.y + b.h)) continue;
      const x = w / 2 + p.x, y = h / 2 + p.y;
      c.globalAlpha = Math.min(1, (LIFE - m.age) / FADE);
      c.save(); c.translate(x, y); c.rotate(m.a); c.drawImage(m.im, -s / 2, -s / 2, s, s); c.restore();
      if (m.age < 0.7) { // σκόνη και πυρωμένο χείλος, μόνο στην αρχή
        const q = m.age / 0.7;
        blob(c, x, y - q * r * 5, r * (3 + q * 9), `rgba(205,196,180,${0.5 * (1 - q)})`);
        blob(c, x, y, r * 1.7, `rgba(255,150,50,${0.9 * (1 - q)})`);
      }
    }
    c.globalAlpha = 1;
    if (this.#list.length) this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }
}

function blob(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

// Μία τρύπα: σπασμένος σοβάς γύρω, ρωγμές, μαύρο κέντρο. Ζωγραφίζεται μία φορά και μετά αντιγράφεται.
function chip() {
  const cv = Object.assign(document.createElement('canvas'), { width: 140, height: 140 }), c = cv.getContext('2d'), R = 20;
  const ragged = (r, n, wild) => { c.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, q = r * rand(1 - wild, 1 + wild); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); };
  c.translate(70, 70);
  blob(c, 0, 0, 62, 'rgba(20,16,12,.5)');
  c.strokeStyle = 'rgba(18,14,10,.8)'; c.lineCap = 'round';
  for (let i = 0; i < 7; i++) { let a = i * 0.9 + rand(-0.3, 0.3), x = Math.cos(a) * R, y = Math.sin(a) * R; c.lineWidth = rand(1.2, 2.6); c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 3; j++) { a += rand(-0.45, 0.45); const l = rand(5, 14); x += Math.cos(a) * l; y += Math.sin(a) * l; c.lineTo(x, y); } c.stroke(); }
  ragged(R * 1.65, 15, 0.2); c.fillStyle = 'rgba(214,205,188,.85)'; c.fill();
  ragged(R * 1.25, 13, 0.16); c.fillStyle = 'rgba(112,102,90,.95)'; c.fill();
  ragged(R * 0.95, 12, 0.12); c.fillStyle = '#0b0907'; c.fill();
  return cv;
}
