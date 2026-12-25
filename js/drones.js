// Drones, τέρατα, λύκοι, τρομοκράτες και τανκ καρφωμένα στον χώρο γύρω σου. Χωρίς δίκτυο και χωρίς αναγνώριση ανθρώπων.
import { WEAPONS, shotDamage } from './logic.js';
import { EYE, FOES, waveOf } from './foes.js';
import { RoomLight, castShadow, darkSmoke, lit, picture, play, sheet, still } from './sprites.js';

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
  #list = []; #raf = 0; #last = 0; #view = viewFrom(0, 90, 0); #sensor = false; #sprites; #ctx; #next = 0; #bolts = []; #listen; #light;

  // on: { hurt(dmg, kind), hit(head, weapon), down(foe, x, y, size, seen), killed(foe), wave(n, kinds), charge(kind), fire(kind), over() }
  // match: μέσα σε αγώνα. Έρχονται μόνο με send(), και τη ζωή την κρατά ο αγώνας.
  constructor({ canvas, stage, video, zoom, on, match = false }) {
    Object.assign(this, { canvas, stage, video, zoom, on, match, hp: 100, score: 0, wave: 0, grenades: 0, kills: 0, over: false });
    this.#ctx = canvas.getContext('2d'); this.#light = new RoomLight(video); for (const n of ['boom', 'flash']) sheet(n); // να έχουν κατέβει πριν χρειαστούν
    this.#sprites = Object.fromEntries(['front', 'left', 'right'].map((n) => [n, picture(`img/drone-${n}.webp`)]));
    for (const f of Object.values(FOES)) if (f.sheet) this.#sprites[f.sheet.file] = picture(`img/foe-${f.sheet.file}.webp`);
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
  send(kinds) { this.#next = 0; this.#spawn(kinds); }
  clear() { this.#list = []; this.#bolts = []; this.#ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  turn(view) { this.#view = smooth(this.#view, view); }

  get focal() { return focalOf(this.video, this.stage, this.zoom()); }
  // Πόσο κοντά είναι το πιο κοντινό του είδους, 0 έως 1. Για τον βόμβο των drones και τη μηχανή του τανκ.
  threat(kind) { return this.#list.filter((d) => !d.dying && d.kind === kind).reduce((m, d) => Math.max(m, 1 - d.dist / 14), 0); }
  get alive() { return this.#list.filter((d) => !d.dying).length; }

  // ---------- Κύματα ----------
  #spawn(sent) {
    this.wave = sent ? 2 : this.wave + 1;
    if (this.wave > 1) this.hp = Math.min(100, this.hp + 25);
    this.grenades = 2;
    const facing = Math.atan2(this.#view.ahead[0], this.#view.ahead[1]), spread = this.#sensor ? Math.min(150, 38 + this.wave * 16) : 11;
    const kinds = sent ?? waveOf(this.wave);
    let heavy = sent ? +(Math.random() < 0.18) : Math.floor(this.wave / 3);
    for (const kind of kinds) {
      const f = FOES[kind], big = kind === 'drone' && heavy-- > 0, goal = f.goal ? rand(...f.goal) : rand(3.4, 7), hp = big ? 160 : f.hp;
      this.#list.push({
        kind, f, az: facing + rand(-spread, spread) * RAD, el: rand(this.#sensor ? 2 : -4, this.#sensor ? 24 : 11) * RAD, home: facing, spread, dist: f.bite ? rand(10, 15) : kind === 'tank' ? 15 : rand(9, 13), goal, big,
        hp, full: hp, va: 0, ve: 0, to: 0, tilt: 0, age: 0, bob: rand(0, 6), charge: 0, wait: rand(2.6, 5.2) / (1 + this.wave * 0.07), flash: 0, dying: 0, spin: 0, step: rand(0, 1), bite: 0, away: 0, stun: 0, kick: 0,
      });
    }
    this.on.wave(this.wave, kinds);
  }

  // Σημείο του εχθρού στην οθόνη, m: pixel ανά μέτρο εκεί που στέκεται. Όποιος πατάει κάτω μετριέται από τη μέση του. Χωρίς αισθητήρα δεν μπορείς να χαμηλώσεις το στόχαστρο, οπότε έρχεται στο ύψος του.
  #where(d) {
    if (!d.f.ground) { const p = project(direction(d.az, d.el), this.#view, this.focal); return { ...p, m: this.focal / d.dist }; }
    const low = this.#sensor ? d.f.mid - EYE : 0, p = project(direction(d.az, Math.atan2(low, d.dist)), this.#view, this.focal);
    return { ...p, m: this.focal / (Math.hypot(d.dist, low) * Math.max(0.05, p.depth)) };
  }
  #size(d) { return d.f.ground ? this.#where(d).m * (d.kind === 'tank' ? 2.4 : 1) : (this.focal * SPAN * (d.big ? 1.45 : 1)) / d.dist; }
  get #sharp() { return 1 / (Math.max(this.stage.clientWidth / (this.video.videoWidth || 720), this.stage.clientHeight / (this.video.videoHeight || 1280)) * this.zoom()); } // pixel της κάμερας ανά pixel οθόνης
  // Πόσο γέρνει ο ορίζοντας στην οθόνη: όσοι πατάνε κάτω μένουν όρθιοι όπως κι αν κρατάς το κινητό.
  get #roll() { return Math.atan2(this.#view.right[2], this.#view.up[2]); }
  // Από μέτρα πάνω στον εχθρό (δεξιά, ύψος από τα πόδια) σε pixel από το κέντρο της οθόνης.
  #spot(d, [mx, my]) {
    const p = this.#where(d), a = this.#roll, x = mx * p.m, y = (d.f.mid - my) * p.m;
    return { x: p.x + x * Math.cos(a) - y * Math.sin(a), y: p.y + x * Math.sin(a) + y * Math.cos(a), depth: p.depth };
  }
  // Από το πλάι φαίνεται όποιος τρέχει πιο πολύ δεξιά ή αριστερά παρά προς εσένα.
  #sideways(d) { return !!d.f.runSide && !d.bite && Math.abs(d.va) * d.dist > (d.kind === 'tank' ? 0.12 : 0.9); }

  // ---------- Βολές ----------
  aimed(name) {
    const w = WEAPONS[name], wide = (w.spread ?? 0) * this.focal * 0.9;
    let best = null;
    for (const d of this.#list) {
      if (d.dying || (best && d.dist >= best.d.dist)) continue;
      const head = d.f.ground ? this.#onGround(d, wide) : this.#onDrone(d, wide);
      if (head !== null) best = { d, dist: d.dist, head };
    }
    return best;
  }
  // null: δεν τον βρίσκει, αλλιώς αν είναι στο κεφάλι.
  #onDrone(d, wide) {
    const p = this.#where(d), s = this.#size(d), y = p.y + s * 0.01;
    if (p.depth <= 0 || Math.abs(p.x) > s * 0.5 + 8 + wide || Math.abs(y) > s * 0.17 + 8 + wide) return null;
    return Math.hypot(p.x, p.y - s * 0.055) < s * 0.085 + 3;
  }
  #onGround(d, wide) {
    const p = this.#where(d);
    if (p.depth <= 0.05) return null;
    const a = this.#roll, x = (-p.x * Math.cos(a) - p.y * Math.sin(a)) / p.m, y = d.f.mid + (-p.x * Math.sin(a) + p.y * Math.cos(a)) / p.m, slack = (6 + wide) / p.m; // πού σημαδεύεις, σε μέτρα πάνω του
    const side = this.#sideways(d), { box: [w, low, top], head } = side && d.f.side ? d.f.side : d.f, hx = side && d.va < 0 ? -1 : 1;
    const onHead = !!head && Math.hypot(x - head[0] * hx, y - head[1]) < head[2] + 3 / p.m;
    return onHead || (Math.abs(x) < w + slack && y > low - slack && y < top + slack) ? onHead : null;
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
    d.hp -= dmg; d.flash = 1;
    if (d.kind !== 'tank') { d.charge = 0; d.wait = Math.max(d.wait, 1.4); } // το χτύπημα του χαλάει τη στόχευση, εκτός από το τανκ
    if (d.f.bite && !d.bite) d.stun = 0.22; // τα ζώα κόβουν για λίγο ταχύτητα
    this.on.hit(head, weapon);
    if (d.hp > 0) return;
    d.dying = 0.001; d.spin = rand(-9, 9); d.fall = 0;
    this.kills++;
    this.on.killed?.(d);
    this.score += (d.big ? 250 : d.f.points) * (head ? 1.5 : 1);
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
      d.kick = Math.max(0, d.kick - dt * 5);
      if (d.dying) {
        d.dying += dt;
        if (!d.f.ground) { d.fall += 9 * dt * dt * 6; d.el -= d.fall / d.dist; d.tilt += d.spin * dt; }
        if (d.dying > (d.f.ground ? 0.12 : 0.75) && !d.told) { d.told = true; const p = this.#where(d); this.on.down(d, p.x, p.y, this.#size(d), p.depth > 0); }
        if (d.dying > (d.kind === 'tank' ? 2.2 : d.f.ground ? 1.5 : 0.75)) d.gone = true;
        continue;
      }
      if (this.match && d.age > 28 && !d.bored) { d.bored = true; d.goal = 40; d.wait = 9; d.charge = 0; } // βαρέθηκε, φεύγει
      if (d.bored && (d.dist > 24 || d.age > 42)) d.gone = true;
      if (d.f.bite) this.#hunt(d, dt); else if (d.f.ground) this.#march(d, dt); else this.#fly(d, dt);
      if (!d.f.bite) this.#aim(d, dt);
      if (this.over) return;
    }
    this.#list = this.#list.filter((d) => !d.gone);
    this.#draw(dt);
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
  }

  #fly(d, dt) {
    if (d.age > d.to) { d.to = d.age + rand(0.8, 2.4); d.wa = d.home + rand(-d.spread, d.spread) * RAD; d.we = rand(this.#sensor ? 1 : -5, this.#sensor ? 26 : 12) * RAD; }
    const speed = d.charge ? 0.25 : 1;
    d.va += ((d.wa - d.az) * 1.5 - d.va * 1.7) * dt * speed; d.ve += ((d.we - d.el) * 1.5 - d.ve * 1.9) * dt * speed;
    d.va = Math.max(-0.65, Math.min(0.65, d.va));
    d.az += d.va * dt * speed; d.el += d.ve * dt * speed + Math.sin(d.age * 2.2 + d.bob) * 0.0009;
    d.dist += (d.goal - d.dist) * dt * 0.35;
    d.tilt += (d.va * 0.55 - d.tilt) * Math.min(1, dt * 5);
  }

  // Τρομοκράτης και τανκ: πλησιάζουν ως ένα σημείο, πάνε δεξιά αριστερά, και σταματούν για να σημαδέψουν.
  #march(d, dt) {
    if (d.age > d.to) { d.to = d.age + rand(1.2, 3); d.wa = d.home + rand(-d.spread, d.spread) * RAD; }
    const go = d.charge ? 0 : 1, gap = d.goal - d.dist, across = Math.abs(d.wa - d.az) * d.dist > 0.3 ? Math.sign(d.wa - d.az) : 0;
    const vx = across * d.f.speed * (d.kind === 'tank' ? 0.35 : 0.8) * go, vz = Math.abs(gap) > 0.2 ? Math.sign(gap) * d.f.speed * go : 0;
    d.va += (vx / d.dist - d.va) * Math.min(1, dt * 6);
    d.az += d.va * dt; d.dist += vz * dt;
    d.moving = Math.hypot(d.va * d.dist, vz);
    d.step += (d.moving * dt) / (d.kind === 'tank' ? 0.3 : 0.9) * (d.va < 0 ? -1 : 1);
  }

  // Τέρας και λύκος: τρέχουν με ελιγμούς καταπάνω σου, χτυπούν, κάνουν κύκλο και ξανάρχονται.
  #hunt(d, dt) {
    d.stun = Math.max(0, d.stun - dt);
    if (d.bite) {
      d.va = 0; d.bite += dt;
      if (!d.bitten && d.bite > 0.3) { d.bitten = true; this.#strike(d); }
      if (d.bite > 0.55) { d.bite = 0; d.bitten = false; d.growled = false; d.away = rand(1.6, 2.4); d.turn = Math.random() < 0.5 ? -1 : 1; }
      return;
    }
    const pace = d.f.speed * (d.stun ? 0.15 : 1), edge = d.spread * RAD; let across, ahead;
    d.away = Math.max(0, d.away - dt);
    if (d.away || d.bored) { across = (d.turn ?? 1) * pace * 0.85; ahead = pace * 0.75; } else { across = Math.sin(d.age * 2.1 + d.bob) * pace * (d.dist > 3 ? 0.75 : 0.15); ahead = -pace * (d.dist > 3 ? 0.75 : 1.15); }
    if (Math.abs(d.az - d.home) > edge && Math.sign(across) === Math.sign(d.az - d.home)) { across = -across; d.turn = Math.sign(across); d.bob += Math.PI; }
    d.va += (across / Math.max(1.5, d.dist) - d.va) * Math.min(1, dt * 5);
    d.az += d.va * dt; d.dist = Math.max(d.f.bite, d.dist + ahead * dt);
    d.step += (pace * dt) / 1.5;
    if (!d.away && !d.bored) {
      if (!d.growled && d.dist < 5.5) { d.growled = true; this.on.charge(d.kind); } // προειδοποιεί πριν ορμήσει
      if (d.dist <= d.f.bite + 0.05) d.bite = 0.001;
    }
  }

  #aim(d, dt) {
    d.wait -= dt;
    if (!d.charge && d.wait <= 0 && !d.bored) { d.charge = 0.001; this.on.charge(d.kind); }
    if (!d.charge) return;
    d.charge += dt;
    if (d.charge < d.f.aim) return;
    d.charge = 0; d.kick = 1; d.wait = (d.kind === 'tank' ? rand(3.6, 5.2) : rand(2.4, 4.6)) / (1 + this.wave * 0.08);
    this.#bolts.push({ d, age: 0 });
    this.#strike(d);
  }

  #strike(d) {
    const dmg = d.big ? 18 : d.f.dmg;
    if (!this.match) this.hp = Math.max(0, this.hp - dmg);
    this.on.fire?.(d.kind);
    this.on.hurt(dmg, d.kind);
    if (!this.match && !this.hp) this.on.over();
  }

  #draw(dt) {
    const { clientWidth: w, clientHeight: h } = this.stage, dpr = Math.min(2, devicePixelRatio || 1), cv = this.canvas, c = this.#ctx;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    this.#light.tick(performance.now());
    for (const d of [...this.#list].sort((x, y) => y.dist - x.dist)) {
      const p = this.#where(d), s = this.#size(d), x = w / 2 + p.x, y = h / 2 + p.y;
      const far = d.f.ground ? Math.max(s, p.m * 1.2) : s; // ως πού φτάνει έξω από την οθόνη
      if (p.depth <= 0.05 || x < -far || x > w + far || y < -far || y > h + far) { if (!d.dying) this.#arrow(c, p, w, h, d.charge > 0 || !!d.growled); continue; }
      if (d.f.ground) { this.#drawGround(c, d, p, x, y); continue; }
      const im = this.#sprites[d.va > 0.16 ? 'right' : d.va < -0.16 ? 'left' : 'front'];
      c.save(); c.translate(x, y); c.rotate(d.tilt);
      if (im.complete && im.naturalWidth) {
        const W = s * 1.43, H = s * 0.804, a = lit((d.look ??= {}), im, [0, 0, im.naturalWidth, im.naturalHeight], W, H, this.#light, { sharp: this.#sharp, flash: d.flash, black: d.dying ? 0.5 : 0, haze: d.dist * 0.008 });
        c.drawImage(a.im, 0, 0, a.w, a.h, -W / 2, -H / 2, W, H);
      }
      const eye = d.charge ? d.charge / 1.15 : 0.18 + 0.1 * Math.sin(d.age * 7);
      if (!d.dying) { glow(c, 0, s * 0.055, s * (0.05 + eye * 0.13), `rgba(255,40,20,${0.35 + eye * 0.6})`); glow(c, 0, s * 0.055, s * 0.024 * (1 + eye), 'rgba(255,225,200,.95)'); }
      c.restore();
      if (d.dying) { // πέφτει καπνίζοντας
        for (let i = 3; i > 0; i--) darkSmoke(c, 0.2 + i * 0.2, x - Math.sin(i * 2) * s * 0.06, y - i * s * 0.2, s * (0.4 + i * 0.12), 0.75 - i * 0.16);
        play(c, 'boom', (d.dying * 1.4) % 1, x, y - s * 0.04, s * 0.7, { from: 6, to: 12 });
      }
      else if (d.big || d.hp < d.full) lifebar(c, x, y - s * 0.3, s * 0.44, d.hp / d.full);
    }
    this.#bolts = this.#bolts.filter((b) => (b.age += dt) < 0.16);
    for (const b of this.#bolts) {
      const p = b.d.f.ground ? this.#spot(b.d, b.d.f.gun) : this.#where(b.d), k = b.age / 0.16, from = b.d.f.ground ? 0 : this.#size(b.d) * 0.055, [out, core, fat] = b.d.f.ground ? ['255,140,30', '255,236,190', b.d.kind === 'tank' ? 2.2 : 0.6] : ['255,30,10', '255,190,150', 1];
      if (p.depth <= 0) continue;
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (const [lw, col] of [[16 * fat, `rgba(${out},${0.4 * (1 - k)})`], [5 * fat, `rgba(${core},${1 - k})`]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(w / 2 + p.x, h / 2 + p.y + from); c.lineTo(w / 2, h * 1.05); c.stroke(); }
      c.restore();
    }
  }

  #drawGround(c, d, p, x, y) {
    const { f } = d, { size: [W, H], cols, rows, foot, file } = f.sheet, im = this.#sprites[file], m = p.m, side = this.#sideways(d);
    const pick = ([from, count], k) => from + Math.min(count - 1, Math.max(0, Math.floor(k * count))), loop = ((d.step % 1) + 1) % 1;
    const frame = d.dying && f.die ? pick(f.die, d.dying / 0.45) : d.bite ? pick(f.attack, d.bite / 0.55) : f.recoil && d.kick > 0.4 ? f.recoil[0] : f.stand && (d.charge || d.moving < 0.15) ? f.stand[0] : pick(side ? f.runSide : f.run, loop);
    const flip = side && d.va < 0 ? -1 : 1, feet = f.mid * m;
    c.save(); c.translate(x, y); c.rotate(this.#roll);
    c.globalAlpha = d.dying ? Math.min(1, ((d.kind === 'tank' ? 2.2 : 1.5) - d.dying) * 2.5) : Math.min(1, d.age * 2.5);
    c.save(); c.translate(0, feet); c.scale(1, 0.2); glow(c, 0, 0, (side && f.side ? f.side : f).box[0] * m * (d.kind === 'tank' ? 1.5 : 1.45), 'rgba(0,0,0,.5)'); c.restore(); // σκιά, για να πατάει στο πάτωμα
    if (im.complete && im.naturalWidth) {
      const w = im.naturalWidth / cols, h = im.naturalHeight / rows;
      const a = lit((d.look ??= {}), im, [(frame % cols) * w, Math.floor(frame / cols) * h, w, h], W * m, H * m, this.#light, { sharp: this.#sharp, flip: flip < 0, flash: d.flash, black: d.kind === 'tank' && d.dying ? 0.72 : 0, haze: Math.min(0.16, d.dist * 0.01) });
      castShadow(c, a, 0, feet, W * m, H * m, foot, this.#light);
      c.drawImage(a.im, 0, 0, a.w, a.h, (-W / 2) * m, feet - foot * H * m, W * m, H * m);
    }
    if (d.dying) { if (d.kind === 'tank') { // καίγεται, και ο καπνός ανεβαίνει
      for (let i = 0; i < 5; i++) { const q = (d.dying * 0.55 + i / 5) % 1; darkSmoke(c, q, Math.sin(i * 2.3) * 0.45 * m, -(0.2 + q * 2.6) * m, (1.3 + q * 1.9) * m, Math.min(1, d.dying * 2) * Math.sin(Math.PI * q)); }
      for (let i = 0; i < 2; i++) play(c, 'boom', (d.dying * 1.1 + i * 0.43) % 1, (i - 0.6) * 0.95 * m, (i * 0.5 - 0.55) * m, (1.9 - i * 0.6) * m, { from: 5, to: 13, alpha: 0.9 });
    } } else {
      if (d.hp < d.full) lifebar(c, 0, feet - (f.box[2] + 0.18) * m, Math.max(34, f.box[0] * 1.6 * m), d.hp / d.full);
      if (f.gun && d.charge) { // κόκκινο σημάδι στην κάννη όσο σε σημαδεύει
        const k = d.charge / f.aim, gx = f.gun[0] * m, gy = feet - f.gun[1] * m, r = Math.max(6, (d.kind === 'tank' ? 0.4 : 0.13) * m);
        glow(c, gx, gy, r * (0.6 + k), `rgba(255,40,20,${0.35 + k * 0.6})`); glow(c, gx, gy, r * 0.3 * (1 + k), 'rgba(255,225,200,.95)');
      }
      if (f.gun && d.kick > 0.4) { c.globalCompositeOperation = 'lighter'; still(c, 'flash', d.step * 7 % 4, f.gun[0] * m, feet - f.gun[1] * m, (d.kind === 'tank' ? 4 : 0.95) * m); c.globalCompositeOperation = 'source-over'; }
    }
    c.restore();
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
function lifebar(c, x, y, w, k) { c.fillStyle = '#000a'; c.fillRect(x - w / 2, y, w, 4); c.fillStyle = '#ff5a3c'; c.fillRect(x - w / 2, y, w * Math.max(0, k), 4); }
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, color.replace(/[^,]+\)$/, '0)'));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}
