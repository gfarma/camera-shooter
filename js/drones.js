// Προπόνηση: drones καρφωμένα στον χώρο γύρω σου. Χωρίς δίκτυο και χωρίς αναγνώριση ανθρώπων.
import { WEAPONS, shotDamage } from './logic.js';

const RAD = Math.PI / 180, SPAN = 1.5; // άνοιγμα drone σε μέτρα
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- Πού κοιτάει το κινητό ----------
// Άξονες γης: x ανατολή, y βορράς, z πάνω. Επιστρέφει τους τρεις άξονες της οθόνης: δεξιά, πάνω, μπροστά (πίσω κάμερα).
export function viewFrom(alpha, beta, gamma, screen = 0) {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD], [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  const x = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], y = [-sa * cb, ca * cb, sb], z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
  const c = Math.cos(screen * RAD), s = Math.sin(screen * RAD), mix = (p, q, u, v) => p.map((_, i) => p[i] * u + q[i] * v);
  return { right: mix(x, y, c, -s), up: mix(x, y, s, c), ahead: z.map((v) => -v) };
}
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
export const direction = (az, el) => [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];

// Θέση στην οθόνη σε pixel από το κέντρο. depth <= 0 σημαίνει πίσω σου.
export function project(dir, view, focal) {
  const depth = dot(dir, view.ahead);
  return { x: (focal * dot(dir, view.right)) / Math.max(0.05, depth), y: (-focal * dot(dir, view.up)) / Math.max(0.05, depth), depth };
}

// Λίγο φιλτράρισμα στον αισθητήρα, για να μην τρέμει ό,τι είναι καρφωμένο στον χώρο.
export function smooth(from, to, k = 0.45) {
  const mix = (p, q) => { const v = p.map((x, i) => x + (q[i] - x) * k), n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
  return Object.fromEntries(Object.entries(to).map(([n, v]) => [n, mix(from[n], v)]));
}

// Εστίαση της κάμερας σε pixel της οθόνης.
export function focalOf({ videoWidth: W, videoHeight: H }, { clientWidth: w, clientHeight: h }, zoom) {
  return 0.77 * Math.max(W || 1280, H || 720) * Math.max(w / (W || 720), h / (H || 1280)) * zoom;
}

export class Drones {
  #list = []; #raf = 0; #last = 0; #view = viewFrom(0, 90, 0); #sensor = false; #sprites; #ctx; #next = 0; #bolts = []; #listen;

  // on: { hurt(dmg), hit(head, weapon), down(drone, x, y), wave(n), charge(), over() }
  // match: μέσα σε αγώνα. Έρχονται μόνο με send(), και τη ζωή την κρατά ο αγώνας.
  constructor({ canvas, stage, video, zoom, on, match = false }) {
    Object.assign(this, { canvas, stage, video, zoom, on, match, hp: 100, score: 0, wave: 0, grenades: 0, kills: 0, over: false });
    this.#ctx = canvas.getContext('2d');
    this.#sprites = Object.fromEntries(['front', 'left', 'right'].map((n) => [n, Object.assign(new Image(), { src: `img/drone-${n}.webp` })]));
    this.#listen = (e) => {
      if (e.alpha === null || e.beta === null) return;
      this.#sensor = true;
      this.turn(viewFrom(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0));
    };
  }

  // Πρέπει να κληθεί μέσα στο πάτημα του κουμπιού, αλλιώς το iPhone δεν ρωτάει.
  static async askSensors() {
    try { return (await globalThis.DeviceOrientationEvent?.requestPermission?.()) !== 'denied'; } catch { return false; }
  }

  start() {
    addEventListener('deviceorientation', this.#listen);
    this.#next = this.match ? Infinity : performance.now() + 1200;
    this.#last = performance.now();
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }
  stop() {
    this.over = true;
    cancelAnimationFrame(this.#raf);
    removeEventListener('deviceorientation', this.#listen);
    this.#ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  send(count) { this.#next = 0; this.#spawn(count); }
  clear() { this.#list = []; this.#bolts = []; this.#ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  turn(view) { this.#view = smooth(this.#view, view); }

  get focal() { return focalOf(this.video, this.stage, this.zoom()); }
  get threat() { return this.#list.filter((d) => !d.dying).reduce((m, d) => Math.max(m, 1 - d.dist / 14), 0); }
  get alive() { return this.#list.filter((d) => !d.dying).length; }

  // ---------- Κύματα ----------
  #spawn(sent) {
    this.wave = sent ? 2 : this.wave + 1;
    if (this.wave > 1) this.hp = Math.min(100, this.hp + 25);
    this.grenades = 2;
    const facing = Math.atan2(this.#view.ahead[0], this.#view.ahead[1]), spread = this.#sensor ? Math.min(150, 38 + this.wave * 16) : 11;
    const count = sent ?? Math.min(7, 1 + this.wave), heavy = sent ? +(Math.random() < 0.18) : Math.floor(this.wave / 3);
    for (let i = 0; i < count; i++) {
      const big = i < heavy;
      this.#list.push({
        az: facing + rand(-spread, spread) * RAD, el: rand(this.#sensor ? 2 : -4, this.#sensor ? 24 : 11) * RAD, home: facing, spread, dist: rand(9, 13), goal: rand(3.4, 7), big,
        hp: big ? 160 : 55, va: 0, ve: 0, to: 0, tilt: 0, age: 0, bob: rand(0, 6), charge: 0, wait: rand(2.6, 5.2) / (1 + this.wave * 0.07), flash: 0, dying: 0, spin: 0,
      });
    }
    this.on.wave(sent ?? this.wave);
  }

  #where(d) { return project(direction(d.az, d.el), this.#view, this.focal); }
  #size(d) { return (this.focal * SPAN * (d.big ? 1.45 : 1)) / d.dist; }

  // ---------- Βολές ----------
  aimed(name) {
    const w = WEAPONS[name], wide = (w.spread ?? 0) * this.focal * 0.9;
    let best = null;
    for (const d of this.#list) {
      if (d.dying) continue;
      const p = this.#where(d), s = this.#size(d), y = p.y + s * 0.01;
      if (p.depth <= 0 || Math.abs(p.x) > s * 0.5 + 8 + wide || Math.abs(y) > s * 0.17 + 8 + wide) continue;
      if (!best || d.dist < best.d.dist) best = { d, dist: d.dist, head: Math.hypot(p.x, p.y - s * 0.055) < s * 0.085 + 3 };
    }
    return best;
  }
  shoot(name) {
    const w = WEAPONS[name], best = this.aimed(name);
    const dmg = best ? shotDamage(w, best.d.dist) * (best.head ? 2 : 1) : 0;
    if (dmg) this.#damage(best.d, dmg, best.head, name);
    return !!dmg;
  }
  explode() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    for (const d of this.#list) {
      const p = this.#where(d);
      if (!d.dying && p.depth > 0 && Math.abs(p.x) < w / 2 && Math.abs(p.y) < h / 2) this.#damage(d, Math.max(40, 150 - d.dist * 10), false, 'grenade');
    }
  }
  #damage(d, dmg, head, weapon) {
    d.hp -= dmg; d.flash = 1; d.charge = 0; d.wait = Math.max(d.wait, 1.4); // το χτύπημα του χαλάει τη στόχευση
    this.on.hit(head, weapon);
    if (d.hp > 0) return;
    d.dying = 0.001; d.spin = rand(-9, 9); d.fall = 0;
    this.kills++;
    this.on.killed?.(d);
    this.score += (d.big ? 250 : 100) * (head ? 1.5 : 1);
  }

  // ---------- Κίνηση ----------
  #tick(now) {
    if (this.over) return;
    const dt = Math.min(0.05, (now - this.#last) / 1000);
    this.#last = now;
    if (!this.#list.length && !this.match) {
      if (!this.#next) this.#next = now + 2600;
      if (now >= this.#next) { this.#next = 0; this.#spawn(); }
    }
    for (const d of this.#list) {
      d.age += dt; d.flash = Math.max(0, d.flash - dt * 6);
      if (d.dying) {
        d.dying += dt; d.fall += 9 * dt * dt * 6; d.el -= d.fall / d.dist; d.tilt += d.spin * dt;
        if (d.dying > 0.75 && !d.gone) { d.gone = true; const p = this.#where(d); this.on.down(d, p.x, p.y, this.#size(d), p.depth > 0); }
        continue;
      }
      if (d.age > d.to) { d.to = d.age + rand(0.8, 2.4); d.wa = d.home + rand(-d.spread, d.spread) * RAD; d.we = rand(this.#sensor ? 1 : -5, this.#sensor ? 26 : 12) * RAD; }
      const speed = d.charge ? 0.25 : 1;
      d.va += ((d.wa - d.az) * 1.5 - d.va * 1.7) * dt * speed; d.ve += ((d.we - d.el) * 1.5 - d.ve * 1.9) * dt * speed;
      d.va = Math.max(-0.65, Math.min(0.65, d.va));
      d.az += d.va * dt * speed; d.el += d.ve * dt * speed + Math.sin(d.age * 2.2 + d.bob) * 0.0009;
      if (this.match && d.age > 28) { d.goal = 40; d.wait = 9; d.charge = 0; if (d.dist > 24) d.gone = true; } // βαρέθηκε, φεύγει
      d.dist += (d.goal - d.dist) * dt * 0.35;
      d.tilt += (d.va * 0.55 - d.tilt) * Math.min(1, dt * 5);
      d.wait -= dt;
      if (!d.charge && d.wait <= 0) { d.charge = 0.001; this.on.charge(); }
      if (d.charge) {
        d.charge += dt;
        if (d.charge >= 1.15) { // βολή προς εσένα
          d.charge = 0; d.wait = rand(2.4, 4.6) / (1 + this.wave * 0.08);
          this.#bolts.push({ d, age: 0 });
          if (!this.match) this.hp = Math.max(0, this.hp - (d.big ? 18 : 10));
          this.on.hurt(d.big ? 18 : 10);
          if (!this.match && !this.hp) { this.on.over(); return; }
        }
      }
    }
    this.#list = this.#list.filter((d) => !d.gone);
    this.#draw(dt);
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }

  #draw(dt) {
    const { clientWidth: w, clientHeight: h } = this.stage, dpr = Math.min(2, devicePixelRatio || 1), cv = this.canvas, c = this.#ctx;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    for (const d of [...this.#list].sort((x, y) => y.dist - x.dist)) {
      const p = this.#where(d), s = this.#size(d), x = w / 2 + p.x, y = h / 2 + p.y;
      if (p.depth <= 0.05 || x < -s || x > w + s || y < -s || y > h + s) { if (!d.dying) this.#arrow(c, p, w, h, d.charge > 0); continue; }
      const im = this.#sprites[d.va > 0.16 ? 'right' : d.va < -0.16 ? 'left' : 'front'];
      c.save(); c.translate(x, y); c.rotate(d.tilt);
      if (im.complete) {
        c.filter = d.flash ? `brightness(${1 + d.flash * 1.6})` : 'none';
        c.drawImage(im, -s * 0.715, -s * 0.402, s * 1.43, s * 0.804);
        c.filter = 'none';
      }
      const eye = d.charge ? d.charge / 1.15 : 0.18 + 0.1 * Math.sin(d.age * 7);
      if (!d.dying) { glow(c, 0, s * 0.055, s * (0.05 + eye * 0.13), `rgba(255,40,20,${0.35 + eye * 0.6})`); glow(c, 0, s * 0.055, s * 0.024 * (1 + eye), 'rgba(255,225,200,.95)'); }
      c.restore();
      if (d.dying) for (let i = 0; i < 3; i++) glow(c, x + rand(-s, s) * 0.16, y - i * s * 0.13, s * rand(0.1, 0.22), i ? 'rgba(60,58,56,.35)' : 'rgba(255,140,40,.6)');
      else if (d.big || d.hp < 55) { const k = Math.max(0, d.hp / (d.big ? 160 : 55)); c.fillStyle = '#000a'; c.fillRect(x - s * 0.22, y - s * 0.3, s * 0.44, 4); c.fillStyle = '#ff5a3c'; c.fillRect(x - s * 0.22, y - s * 0.3, s * 0.44 * k, 4); }
    }
    this.#bolts = this.#bolts.filter((b) => (b.age += dt) < 0.16);
    for (const b of this.#bolts) {
      const p = this.#where(b.d), k = b.age / 0.16;
      if (p.depth <= 0) continue;
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (const [lw, col] of [[16, `rgba(255,30,10,${0.4 * (1 - k)})`], [5, `rgba(255,190,150,${1 - k})`]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(w / 2 + p.x, h / 2 + p.y + this.#size(b.d) * 0.055); c.lineTo(w / 2, h * 1.05); c.stroke(); }
      c.restore();
    }
  }

  // Βέλος στην άκρη για όποιο δεν φαίνεται, κόκκινο όταν σε σημαδεύει.
  #arrow(c, p, w, h, angry) {
    let x = p.x, y = p.y;
    if (p.depth <= 0.05) { x = dotSign(p.x) * w * 4; y = 0; }
    const a = Math.atan2(y, x), k = Math.min((w / 2 - 26) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - 90) / Math.abs(Math.sin(a) || 1e-6));
    c.save(); c.translate(w / 2 + Math.cos(a) * k, h / 2 + Math.sin(a) * k); c.rotate(a);
    c.fillStyle = angry ? '#ff3b2e' : '#fffc'; c.shadowColor = '#000'; c.shadowBlur = 5;
    c.beginPath(); c.moveTo(16, 0); c.lineTo(-9, 12); c.lineTo(-3, 0); c.lineTo(-9, -12); c.fill(); c.restore();
  }
}
const dotSign = (v) => (v < 0 ? -1 : 1);
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}
