// Σημάδια από σφαίρες σε τοίχους και αντικείμενα. Μένουν προς την κατεύθυνση που έριξες, με τον αισθητήρα κίνησης.
// Το κινητό δεν ξέρει πόσο μακριά είναι ο τοίχος: όταν περπατάς ξεφεύγουν λίγο, γι' αυτό σβήνουν γρήγορα.
import { project, smooth, focalOf } from './drones.js';
import { darkSmoke, dyed, play, sheet } from './sprites.js';

const LIFE = 9, BURNT = 12, FADE = 2, MAX = 40, SIZE = { pistol: 0.008, rifle: 0.0065, shotgun: 0.0045, sniper: 0.012 }; // ακτίνα τρύπας προς την εστίαση
const rand = (a, b) => a + Math.random() * (b - a);

// Το αντίστροφο του project: ποια κατεύθυνση στον χώρο δείχνει ένα σημείο της οθόνης (pixel από το κέντρο).
export function unproject(x, y, view, focal) {
  const v = view.ahead.map((a, i) => a * focal + view.right[i] * x - view.up[i] * y), n = Math.hypot(...v);
  return v.map((q) => q / n);
}

// Σκάγια σκορπισμένα μέσα στον κύκλο, οι υπόλοιπες σφαίρες στο κέντρο.
export const pattern = (wide) => (wide ? Array.from({ length: 9 }, () => { const a = rand(0, 6.3), r = wide * Math.sqrt(Math.random()); return [Math.cos(a) * r, Math.sin(a) * r]; }) : [[0, 0]]);

export class Marks {
  #list = []; #view = null; #raf = 0; #last = 0; #eye = null; #boxes = []; #boxesAt = 0;

  constructor({ canvas, stage, video, zoom }) { Object.assign(this, { canvas, stage, video, zoom }); this.c = canvas.getContext('2d'); sheet('puff'); }

  turn(view) { this.#view = this.#view ? smooth(this.#view, view) : view; }
  get focal() { return focalOf(this.video, this.stage, this.zoom()); }

  // Επιστρέφει τα σημάδια της βολής, για να σβηστούν αν τελικά βρήκε άνθρωπο. Χωρίς αισθητήρα δεν μπαίνει κανένα.
  add(weapon, spread = 0) {
    if (!this.#view || !SIZE[weapon]) return [];
    const wall = this.#wall(), chips = Array.from({ length: spread ? 3 : 1 }, () => chip(wall)), dust = tones(wall).bare, cloud = dyed('puff', dust);
    const f = this.focal, made = pattern(spread * f * 0.9).map(([x, y]) => ({ dir: unproject(x, y, this.#view, f), r: SIZE[weapon] * rand(0.85, 1.2), im: chips[(Math.random() * chips.length) | 0], dust, cloud, turn: rand(0, 6.3), age: 0, bits: Array.from({ length: spread ? 3 : 8 }, () => [rand(-9, 9), rand(-13, 2), rand(0.25, 0.7)]) }));
    this.#push(made);
    return made;
  }
  // Κάψιμο από χειροβομβίδα, λίγο κάτω από το στόχαστρο, εκεί που δείχνει η έκρηξη.
  scorch() {
    if (!this.#view) return;
    const f = this.focal, y = this.stage.clientHeight * 0.1;
    this.#push([{ dir: unproject(0, y, this.#view, f), r: 0.021, im: burn(), burnt: true, age: 0 }]);
  }
  #push(made) {
    this.#list = [...this.#list, ...made].slice(-MAX);
    if (!this.#raf) { this.#last = performance.now(); this.#raf = requestAnimationFrame((t) => this.#tick(t)); }
  }

  // Το χρώμα του τοίχου εκεί που έριξες.
  #wall() {
    const { videoWidth: W, videoHeight: H } = this.video;
    if (!W) return [176, 168, 154];
    this.#eye ??= Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
    const s = (Math.max(W, H) * 0.07) / this.zoom();
    this.#eye.drawImage(this.video, (W - s) / 2, (H - s) / 2, s, s, 0, 0, 8, 8);
    const d = this.#eye.getImageData(0, 0, 8, 8).data;
    return [0, 1, 2].map((q) => { let t = 0; for (let i = q; i < d.length; i += 4) t += d[i]; return Math.round(t / 64); });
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
    this.#list = this.#list.filter((m) => (m.age += dt) < (m.burnt ? BURNT : LIFE));
    const f = this.focal, { videoWidth: W, videoHeight: H } = this.video, k = Math.max(w / W, h / H) * this.zoom(), boxes = now - this.#boxesAt < 700 ? this.#boxes : [];
    for (const m of this.#list) {
      const p = project(m.dir, this.#view, f), r = m.r * f, s = r * 10;
      if (p.depth <= 0.05 || Math.abs(p.x) > w / 2 + s || Math.abs(p.y) > h / 2 + s) continue;
      const vx = W / 2 + p.x / k, vy = H / 2 + p.y / k;
      if (boxes.some((b) => vx > b.x && vx < b.x + b.w && vy > b.y && vy < b.y + b.h)) continue;
      const x = w / 2 + p.x, y = h / 2 + p.y;
      c.globalAlpha = Math.min(1, ((m.burnt ? BURNT : LIFE) - m.age) / FADE);
      c.drawImage(m.im, x - s / 2, y - s / 2, s, s);
      if (m.burnt) { // κάρβουνα που σβήνουν και καπνός που ανεβαίνει
        if (m.age < 1.6) blob(c, x, y, r * 1.6, `rgba(255,120,40,${0.3 * (1 - m.age / 1.6) * (0.8 + 0.2 * Math.sin(m.age * 23))})`);
        for (let i = 0; i < 4; i++) { const q = (m.age / 3.2 + i / 4) % 1; darkSmoke(c, q, x + Math.sin(i * 2.4 + m.age) * r * (0.6 + q * 1.6), y - q * r * 11, r * (4 + q * 9), 0.5 * Math.sin(Math.PI * q) * Math.max(0, 1 - m.age / 9)); }
      } else if (m.age < 1.1) { // σκόνη και θραύσματα στο χρώμα του τοίχου, και μια στιγμιαία λάμψη
        const q = m.age / 1.1, t = m.age;
        c.save(); c.translate(x + r * q * 2, y - q * r * 3); c.rotate(m.turn); play(c, 'puff', 0.1 + 0.9 * Math.sqrt(q), 0, 0, r * (9 + Math.sqrt(q) * 20), { alpha: 0.85 * (1 - q) ** 1.3, im: m.cloud }); c.restore();
        if (t < 0.1) blob(c, x, y, r * 2.4, `rgba(255,214,150,${0.9 * (1 - t / 0.1)})`);
        c.fillStyle = css(m.dust, 1 - q);
        for (const [vx, vy, z] of m.bits) c.fillRect(x + vx * t * r, y + (vy * t + 26 * t * t) * r, z * r, z * r);
      }
    }
    c.globalAlpha = 1;
    if (this.#list.length) this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }
}

function blob(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[^,]+\)$/, '0)'));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

// Μαύρο κάψιμο με ακτίνες προς τα έξω.
function burn() {
  const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), c = cv.getContext('2d');
  c.translate(128, 128); c.lineCap = 'round';
  blob(c, 0, 0, 100, 'rgba(24,18,14,0.62)');
  for (let i = 0; i < 26; i++) { const a = rand(0, 6.283), q = rand(0, 58); blob(c, Math.cos(a) * q, Math.sin(a) * q, rand(9, 30), `rgba(12,9,7,${rand(0.12, 0.4)})`); }
  for (let i = 0; i < 46; i++) { const a = rand(0, 6.283), q = rand(14, 52), l = rand(22, 72), g = c.createLinearGradient(Math.cos(a) * q, Math.sin(a) * q, Math.cos(a) * (q + l), Math.sin(a) * (q + l)); g.addColorStop(0, `rgba(10,8,6,${rand(0.08, 0.32)})`); g.addColorStop(1, 'rgba(10,8,6,0)'); c.strokeStyle = g; c.lineWidth = rand(1.5, 9); c.beginPath(); c.moveTo(Math.cos(a) * q, Math.sin(a) * q); c.lineTo(Math.cos(a) * (q + l), Math.sin(a) * (q + l)); c.stroke(); }
  return cv;
}

// Τα χρώματα της τρύπας βγαίνουν από τον ίδιο τον τοίχο: μέσα από τη βαφή είναι πιο ανοιχτός, στο βάθος σκοτεινός.
export function tones(wall) {
  const to = (goal, k) => wall.map((v, i) => Math.round(v + (goal[i] - v) * k)), dark = (wall[0] + wall[1] + wall[2]) / 3 < 90;
  return { bare: to([236, 228, 214], dark ? 0.3 : 0.42), shade: to([14, 11, 9], 0.45), deep: to([14, 11, 9], 0.78), core: [9, 7, 6] };
}
const css = (c, a = 1) => `rgba(${c.join(',')},${a})`;

// Μία τρύπα, κάθε φορά άλλο σχήμα. Το φως έρχεται από πάνω: σκιά στο πάνω χείλος, φωτεινό το κάτω.
function chip(wall) {
  const cv = Object.assign(document.createElement('canvas'), { width: 192, height: 192 }), c = cv.getContext('2d'), R = 15, t = tones(wall);
  const shape = (r, n, wild) => { const p = new Path2D(), ks = Array.from({ length: n }, () => rand(1 - wild, 1 + wild)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; p.lineTo(Math.cos(a) * r * ks[i], Math.sin(a) * r * ks[i]); } p.closePath(); return p; };
  c.translate(96, 96); c.lineCap = c.lineJoin = 'round';
  blob(c, 0, 0, 78, css(t.deep, 0.3)); // καπνιά γύρω
  for (let i = 0, n = 3 + ((Math.random() * 3) | 0); i < n; i++) { // λεπτές ρωγμές που σβήνουν προς τα έξω
    let a = (i / n) * 6.283 + rand(-0.6, 0.6), x = Math.cos(a) * R * 1.7, y = Math.sin(a) * R * 1.7;
    for (let j = 0, k = 3 + ((Math.random() * 3) | 0); j < k; j++) {
      a += rand(-0.55, 0.55); const l = rand(5, 12), X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l;
      for (const [off, col] of [[1.1, css(t.bare, 0.5)], [0, css(t.deep, 0.85)]]) { c.strokeStyle = col; c.lineWidth = 1.7 * (1 - j / k) + 0.4; c.beginPath(); c.moveTo(x, y + off); c.lineTo(X, Y + off); c.stroke(); }
      x = X; y = Y;
    }
  }
  const flake = shape(R * 2.15, 17, 0.24), pit = shape(R * 1.3, 13, 0.18);
  c.save(); c.translate(0, 1.6); c.strokeStyle = css(t.bare, 0.55); c.lineWidth = 1.6; c.stroke(flake); c.restore(); // κάτω χείλος στο φως
  let g = c.createLinearGradient(0, -R * 2.2, 0, R * 2.2); g.addColorStop(0, css(t.shade)); g.addColorStop(0.35, css(t.bare)); g.addColorStop(1, css(t.bare));
  c.fillStyle = g; c.fill(flake);
  c.save(); c.clip(flake);
  for (let i = 0; i < 130; i++) { const a = rand(0, 6.3), r = R * 2.5 * Math.sqrt(Math.random()), q = rand(0.6, 2.2); c.fillStyle = css(Math.random() < 0.6 ? t.shade : [255, 250, 240], rand(0.08, 0.35)); c.fillRect(Math.cos(a) * r, Math.sin(a) * r, q, q); } // κόκκοι του σοβά
  c.translate(0, -1.5); c.strokeStyle = css(t.core, 0.55); c.lineWidth = 3; c.stroke(flake); // σκιά κάτω από τη βαφή
  c.restore();
  g = c.createLinearGradient(0, -R * 1.3, 0, R * 1.4); g.addColorStop(0, css(t.core)); g.addColorStop(0.6, css(t.deep)); g.addColorStop(1, css(t.shade));
  c.fillStyle = g; c.fill(pit);
  blob(c, 0, -1, R * 1.15, css(t.core, 1)); c.fillStyle = css(t.core); c.fill(shape(R * 0.72, 11, 0.13));
  for (let i = 0; i < 9; i++) { const a = rand(0, 6.3), r = R * rand(2.5, 4.2); c.fillStyle = css(Math.random() < 0.5 ? t.bare : t.shade, 0.7); c.fill(((p) => { const q = new Path2D(); q.addPath(p, new DOMMatrix([1, 0, 0, 1, Math.cos(a) * r, Math.sin(a) * r])); return q; })(shape(rand(0.8, 2.4), 5, 0.4))); } // μικρά ξεφλουδίσματα
  return cv;
}
