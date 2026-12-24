// Εφέ καρφωμένα πάνω στους παίκτες: ολογραφική πανοπλία, σπίθες, ονόματα, διάλυση. Φανταστικά, ποτέ αληθοφανείς πληγές.
import { L } from './lang.js';

const rand = (a, b) => a + Math.random() * (b - a), mix = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2;
const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [11, 12], [23, 24]];
const COLS = 6, ROWS = 7;
export const TINT = { enemy: [255, 96, 60], ally: [90, 190, 255], zombie: [125, 255, 70], wanted: [255, 60, 60], shield: [120, 225, 255] };
const css = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;

// Κάθε πλάκα πέφτει σε άλλη στιγμή καθώς χάνεται η ζωή. Σταθερή σειρά, να μην τρεμοπαίζουν.
const ORDER = Array.from({ length: COLS * ROWS }, (_, i) => ((i * 7919 + 13) % 101) / 101);
export const platesLeft = (hp, max) => ORDER.filter((o) => o < hp / max).length;

// Σημείο πάνω στο σώμα που θυμάται πού βρίσκεται καθώς ο παίκτης κινείται: το κοντινότερο κόκαλο, πόσο κατά μήκος και πόσο δίπλα.
export function anchor(pts, p) {
  let best = null;
  const size = torso(pts);
  for (const [a, b] of BONES) {
    const A = pts[a], B = pts[b], dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / l2)), ox = p.x - A.x - t * dx, oy = p.y - A.y - t * dy, d = Math.hypot(ox, oy);
    if (!best || d < best.d) { const l = Math.sqrt(l2); best = { a, b, t, d, side: (-ox * dy + oy * dx) / l / size, fore: (ox * dx + oy * dy) / l / size }; }
  }
  return best;
}
export function follow(pts, k) {
  const A = pts[k.a], B = pts[k.b], dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1, s = torso(pts);
  return { x: A.x + dx * k.t + ((-dy * k.side + dx * k.fore) / l) * s, y: A.y + dy * k.t + ((dx * k.side + dy * k.fore) / l) * s };
}
const torso = (p) => Math.hypot((p[11].x + p[12].x - p[23].x - p[24].x) / 2, (p[11].y + p[12].y - p[23].y - p[24].y) / 2) || 1;

export class BodyFx {
  #tracks = new Map(); #bits = []; #raf = 0; #last = 0; #ghosts = []; #dirty = true;

  // info(id) → { name, hp, maxHp, alive, side, friend, shield, wait } ή null. zoom(): 1 ή 3.
  constructor({ canvas, stage, video, info, zoom }) { Object.assign(this, { canvas, stage, video, info, zoom }); this.c = canvas.getContext('2d'); }

  start() { if (!this.#raf) { this.#last = performance.now(); this.#raf = requestAnimationFrame((t) => this.#tick(t)); } }
  stop() { cancelAnimationFrame(this.#raf); this.#raf = 0; this.#tracks.clear(); this.#bits = []; this.#ghosts = []; this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  // Νέα εικόνα από την αναγνώριση. Ανάμεσα στις εικόνες οι θέσεις προβλέπονται, για να μη μένουν πίσω τα εφέ.
  update(pass) {
    for (const t of pass.targets) {
      if (!t.id) continue;
      const pts = t.body?.pts ?? null, old = this.#tracks.get(t.id), dt = old ? Math.max(0.02, (pass.at - old.at) / 1000) : 0, fresh = !old || pass.at - old.at > 600;
      const box = t.box ?? around(pts), k = fresh ? this.#tracks.set(t.id, (this.#k = { id: t.id, hits: [], flare: 0, shown: null })) && this.#k : old;
      const vel = (now, was) => (fresh || !was ? 0 : (now - was) / dt);
      k.vx = mix(k.vx ?? 0, vel(t.center.x, k.center?.x), 0.6); k.vy = mix(k.vy ?? 0, vel(t.center.y, k.center?.y), 0.6);
      Object.assign(k, { at: pass.at, center: t.center, box, size: t.size, dist: t.dist });
      if (pts) { k.pts = pts; k.ptsAt = pass.at; }
    }
  }
  #k = null;

  has(id) { return this.#tracks.has(id); }

  // Χτύπημα μου στο κέντρο της οθόνης.
  hit(id, { head, big }) {
    const k = this.#tracks.get(id);
    if (!k) return;
    k.flare = 1; k.spot = { x: this.video.videoWidth / 2, y: this.video.videoHeight / 2 };
    const p = this.#px(k.spot);
    if (k.pts) k.hits.push({ on: anchor(k.pts, k.spot), age: 0, life: 7, r: rand(0.035, 0.05) * (big ? 1.5 : 1), head });
    if (k.hits.length > 14) k.hits.shift();
    const n = big ? 30 : 16, tint = this.#tint(id);
    for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(90, 460); this.#bits.push({ t: 'spark', ...p, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rand(0.2, 0.6), age: 0, c: i % 3 ? [255, 205, 120] : tint }); }
    this.#bits.push({ t: 'ring', ...p, r: head ? 74 : 52, life: 0.35, age: 0, c: head ? [255, 170, 60] : tint });
  }

  // Πλάκες που έπεσαν γίνονται θραύσματα.
  #shed(k, i, tint) {
    const q = this.#quad(k);
    if (!q) return;
    const p = at(q, ((i % COLS) + 0.5) / COLS, (((i / COLS) | 0) + 0.5) / ROWS), s = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) / COLS;
    this.#bits.push({ t: 'shard', ...p, vx: rand(-150, 150), vy: rand(-240, -40), a: rand(0, 6), va: rand(-12, 12), s: s * 0.55, life: rand(0.6, 1.1), age: 0, c: tint });
  }

  // still: καρέ της στιγμής, mask: σιλουέτα (0 έως 255), crop: ποιο κομμάτι του βίντεο δείχνουν.
  dissolve(id, still, mask, crop, head) {
    const n = 64, w = mask.width, m = mask.data, cells = [];
    const cut = Object.assign(document.createElement('canvas'), { width: still.width, height: still.height }), x = cut.getContext('2d'), img = still.getContext('2d').getImageData(0, 0, still.width, still.height);
    for (let y = 0; y < still.height; y++) for (let q = 0; q < still.width; q++) img.data[(y * still.width + q) * 4 + 3] = m[(((y * mask.height) / still.height) | 0) * w + (((q * w) / still.width) | 0)];
    x.putImageData(img, 0, 0);
    let top = n, low = 0;
    for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) if (m[(((y + 0.5) * mask.height) / n | 0) * w + (((q + 0.5) * w) / n | 0)] > 120) { cells.push([q, y]); top = Math.min(top, y); low = Math.max(low, y); }
    if (cells.length < 20) return;
    const tint = this.#tint(id);
    this.#ghosts.push({ cut, crop, n, tint, age: 0, life: 1.5, cells: cells.map(([q, y]) => ({ q, y, at: (head ? (y - top) / (low - top + 1) : 1 - (y - top) / (low - top + 1)) * 0.95 + rand(0, 0.28), gone: false })) });
  }

  // ---------- Συντεταγμένες ----------
  #px(p) { const g = this.g; return { x: g.w / 2 + (p.x - g.W / 2) * g.k, y: g.h / 2 + (p.y - g.H / 2) * g.k }; }
  #tint(id) { const i = this.info(id); return !i ? TINT.enemy : i.friend ? TINT.ally : TINT[i.side] ?? TINT.enemy; }
  #ahead(k, now) { const s = Math.min(0.14, (now - k.at) / 1000); return { x: k.vx * s, y: k.vy * s }; }
  #points(k) {
    if (!k.pts || k.at - k.ptsAt > 350) return null;
    const d = k.lead; return k.pts.map((p) => this.#px({ x: p.x + d.x, y: p.y + d.y }));
  }
  #quad(k) {
    const p = this.#points(k);
    if (!p) return null;
    const wide = (a, b, f) => ({ x: a.x + (a.x - b.x) * f, y: a.y + (a.y - b.y) * f }), l = p[11].x < p[12].x ? 11 : 12, r = l === 11 ? 12 : 11, hl = l + 12, hr = r + 12;
    const up = (a, b, f) => ({ x: a.x + (a.x - b.x) * f, y: a.y + (a.y - b.y) * f });
    return [up(wide(p[l], p[r], 0.08), p[hl], 0.05), up(wide(p[r], p[l], 0.08), p[hr], 0.05), wide(p[hr], p[hl], 0.2), wide(p[hl], p[hr], 0.2)];
  }

  // ---------- Σχέδιο ----------
  #tick(now) {
    this.#raf = requestAnimationFrame((t) => this.#tick(t));
    if (now - this.#last < 10.5) return; // οθόνες 120 Hz: τα μισά καρέ φτάνουν, και ζεσταίνεται λιγότερο
    const dt = Math.min(0.05, (now - this.#last) / 1000), { clientWidth: w, clientHeight: h } = this.stage, dpr = Math.min(2, devicePixelRatio || 1), cv = this.canvas, c = this.c;
    this.#last = now;
    const W = this.video.videoWidth, H = this.video.videoHeight;
    if (!w || !W) return;
    const busy = this.#tracks.size + this.#bits.length + this.#ghosts.length > 0;
    if (!busy && !this.#dirty) return; // τίποτα να ζωγραφιστεί
    this.#dirty = busy;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    this.g = { w, h, W, H, k: Math.max(w / W, h / H) * this.zoom() };
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const real = performance.now();
    for (const [id, k] of this.#tracks) {
      const age = real - k.at, who = this.info(id);
      if (age > 900 || !who) { this.#tracks.delete(id); continue; }
      const goal = this.#ahead(k, real); // ομαλή κίνηση ανάμεσα στις εικόνες
      const target = { x: k.center.x + goal.x, y: k.center.y + goal.y }, f = 1 - Math.exp(-dt * 26);
      k.shown = k.shown ? { x: mix(k.shown.x, target.x, f), y: mix(k.shown.y, target.y, f) } : target;
      k.lead = { x: k.shown.x - k.center.x, y: k.shown.y - k.center.y };
      c.globalAlpha = Math.min(1, (900 - age) / 350);
      k.flare = Math.max(0, k.flare - dt * 2.2);
      k.back = who.alive ? Math.min(1, (k.back ?? 1) + dt / 0.8) : 0; // η πανοπλία ανάβει όσο ξαναεμφανίζεται
      if (who.alive) { c.globalAlpha *= k.back; if (who.side === 'zombie') this.#rot(k, real); this.#armor(k, who, real); this.#marks(k, dt); }
      this.#tag(k, who);
      c.globalAlpha = 1;
    }
    this.#dissolving(dt);
    this.#particles(dt, h);
  }

  #armor(k, who, now) {
    const q = this.#quad(k), c = this.c, tint = who.shield ? TINT.shield : this.#tint(k.id), left = who.hp / who.maxHp;
    if (k.left === undefined || left > k.left) k.left = left;
    if (!q) return;
    for (let i = 0; i < ORDER.length; i++) if (ORDER[i] >= left && ORDER[i] < k.left) this.#shed(k, i, tint);
    k.left = left;
    const hit = k.spot ? this.#px({ x: k.spot.x + k.lead.x, y: k.spot.y + k.lead.y }) : null, size = Math.hypot(q[0].x - q[3].x, q[0].y - q[3].y), wave = (1 - k.flare) * size * 1.6;
    const calm = who.friend ? 0.2 : 0.32;
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineWidth = Math.max(0.9, size / 95);
    for (let i = 0; i < ORDER.length; i++) {
      if (ORDER[i] >= left) continue;
      const u = i % COLS, v = (i / COLS) | 0, odd = v % 2 ? 0.5 : 0, m = at(q, (u + 0.5 + odd * 0.9 - 0.2) / COLS, (v + 0.5) / ROWS);
      const ripple = k.flare && hit ? Math.max(0, 1 - Math.abs(Math.hypot(m.x - hit.x, m.y - hit.y) - wave) / (size * 0.3)) * k.flare : 0;
      const a = calm + 0.07 * Math.sin(now / 420 + u * 1.3 + v * 0.8) + ripple * 0.95 + (who.shield ? 0.35 : 0);
      c.beginPath();
      for (let s = 0; s < 6; s++) { const an = (s / 6) * TAU + TAU / 12, p = at(q, (u + 0.5 + odd * 0.9 - 0.2 + Math.cos(an) * 0.47) / COLS, (v + 0.5 + Math.sin(an) * 0.57) / ROWS); c.lineTo(p.x, p.y); }
      c.closePath(); c.fillStyle = css(tint, a * 0.42); c.fill(); c.strokeStyle = css(tint, Math.min(1, a * 1.7)); c.stroke();
    }
    c.restore();
  }

  #marks(k, dt) { // πυρωμένα σημάδια που κρυώνουν πάνω στην πανοπλία
    const c = this.c, pts = this.#points(k);
    k.hits = k.hits.filter((m) => (m.age += dt) < m.life);
    if (!pts) return;
    const size = torso(pts);
    c.save();
    for (const m of k.hits) {
      const p = follow(pts, m.on), r = m.r * size, hot = Math.max(0, 1 - m.age / 2.6), fade = Math.min(1, (m.life - m.age) / 1.5);
      c.globalCompositeOperation = 'source-over'; glow(c, p.x, p.y, r * 2.1, `rgba(8,10,14,${0.62 * fade})`);
      c.globalCompositeOperation = 'lighter'; glow(c, p.x, p.y, r * (1.5 + hot), `rgba(255,${Math.round(90 + 110 * hot)},${Math.round(20 + 60 * hot)},${(0.25 + 0.75 * hot) * fade})`);
      c.strokeStyle = `rgba(255,150,70,${0.7 * hot})`; c.lineWidth = Math.max(0.8, r * 0.22); c.beginPath();
      for (let i = 0; i < 5; i++) { const a = m.on.t * 40 + i * 1.31, l = r * (2 + ((i * 37) % 10) / 7); c.moveTo(p.x + Math.cos(a) * r * 0.7, p.y + Math.sin(a) * r * 0.7); c.lineTo(p.x + Math.cos(a + 0.2) * l, p.y + Math.sin(a + 0.2) * l); }
      c.stroke();
    }
    c.restore();
  }

  #rot(k, now) { // ζόμπι: μάτια που φέγγουν και πράσινες φλέβες ενέργειας
    const p = this.#points(k), c = this.c;
    if (!p) return;
    const s = torso(p);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (const [a, b] of BONES) {
      if ((k.pts[a].visibility ?? 1) < 0.4 || (k.pts[b].visibility ?? 1) < 0.4) continue;
      for (const [lw, al] of [[0.07, 0.16], [0.018, 0.75]]) {
        c.strokeStyle = css(TINT.zombie, al * (0.75 + 0.25 * Math.sin(now / 90 + a))); c.lineWidth = s * lw; c.beginPath(); c.moveTo(p[a].x, p[a].y);
        for (let i = 1; i <= 5; i++) { const j = i < 5 ? Math.sin(now / 60 + i * 9 + a * 3) * s * 0.035 : 0; c.lineTo(mix(p[a].x, p[b].x, i / 5) + j, mix(p[a].y, p[b].y, i / 5) - j); }
        c.stroke();
      }
    }
    if ((k.pts[0].visibility ?? 0) > 0.5) for (const e of [2, 5]) { glow(c, p[e].x, p[e].y, s * 0.13, css(TINT.zombie, 0.55)); glow(c, p[e].x, p[e].y, s * 0.04, 'rgba(240,255,210,1)'); }
    c.restore();
    if (Math.random() < 0.35) this.#bits.push({ t: 'mist', x: mix(p[11].x, p[24].x, Math.random()), y: mix(p[11].y, p[24].y, Math.random()), vx: rand(-14, 14), vy: rand(-50, -18), s: s * rand(0.1, 0.24), life: rand(0.8, 1.5), age: 0, c: TINT.zombie });
  }

  #tag(k, who) {
    const c = this.c, d = k.lead, b = k.box, p = this.#px({ x: b.x + b.w / 2 + d.x, y: b.y + d.y }), g = this.g, head = k.pts && this.#points(k);
    const x = Math.max(60, Math.min(g.w - 60, head ? head[0].x : p.x)), y = Math.max(96, Math.min(g.h * 0.8, (head ? head[0].y - torso(head) * 0.52 : p.y) - 12)), tint = this.#tint(k.id), wide = 84;
    c.save(); c.textAlign = 'center'; c.shadowColor = '#000'; c.shadowBlur = 5; c.font = '800 21px Sofia, "Arial Narrow", sans-serif';
    c.fillStyle = who.alive ? '#fff' : '#bbb'; c.fillText(`${who.side === 'wanted' ? '★ ' : ''}${who.name}${who.friend ? '' : L`, ${k.dist.toFixed(0)} μ.`}`, x, y - 12); c.shadowBlur = 0;
    if (who.alive) {
      const n = 10, on = Math.ceil((who.hp / who.maxHp) * n);
      for (let i = 0; i < n; i++) { c.fillStyle = i < on ? css(tint, 1) : '#0009'; c.beginPath(); const q = x - wide / 2 + (i * wide) / n; c.moveTo(q + 3, y - 5); c.lineTo(q + wide / n - 1 + 2, y - 5); c.lineTo(q + wide / n - 2, y + 2); c.lineTo(q, y + 2); c.fill(); }
    } else { c.font = '700 17px Sofia, "Arial Narrow", sans-serif'; c.fillStyle = '#ff9a7a'; c.fillText(who.wait > 0 ? L`εκτός, ${who.wait}″` : L`εκτός`, x, y + 5); }
    c.restore();
  }

  #dissolving(dt) {
    const c = this.c;
    this.#ghosts = this.#ghosts.filter((g) => (g.age += dt) < g.life);
    for (const g of this.#ghosts) {
      const a = this.#px({ x: g.crop.x, y: g.crop.y }), b = this.#px({ x: g.crop.x + g.crop.w, y: g.crop.y + g.crop.h }), w = b.x - a.x, h = b.y - a.y, cw = w / g.n, ch = h / g.n, sw = g.cut.width / g.n, sh = g.cut.height / g.n;
      const flash = Math.max(0, 1 - g.age / 0.16);
      for (const q of g.cells) {
        const left = q.at - g.age, x = a.x + q.q * cw, y = a.y + q.y * ch;
        if (left > 0) {
          c.drawImage(g.cut, q.q * sw, q.y * sh, sw, sh, x, y, cw + 0.6, ch + 0.6);
          const heat = Math.max(flash * 0.8, 1 - left / 0.16); // η άκρη καίγεται πριν φύγει
          if (heat > 0) { c.globalCompositeOperation = 'lighter'; c.fillStyle = `rgba(255,${Math.round(110 + 110 * flash)},${Math.round(30 + 170 * flash)},${Math.min(1, heat)})`; c.fillRect(x, y, cw + 0.6, ch + 0.6); c.globalCompositeOperation = 'source-over'; }
        } else {
          if (!q.gone) { q.gone = true; if (Math.random() < 0.55) this.#bits.push({ t: 'ember', x, y, vx: rand(-45, 45), vy: rand(-170, -40), s: rand(1.4, 3.6) * Math.max(0.6, cw / 7), life: rand(0.6, 1.7), age: 0, c: Math.random() < 0.3 ? g.tint : [255, 130, 40] }); }
          const veil = 0.55 * Math.max(0, 1 - (g.age - q.at) / 0.6); // μια σκιά μένει για λίγο
          if (veil > 0.02) { c.fillStyle = `rgba(6,8,12,${veil})`; c.fillRect(x, y, cw + 0.6, ch + 0.6); }
        }
      }
    }
  }

  #particles(dt, h) {
    const c = this.c;
    this.#bits = this.#bits.filter((o) => (o.age += dt) < o.life);
    if (this.#bits.length > 420) this.#bits.splice(0, this.#bits.length - 420);
    c.save();
    for (const o of this.#bits) {
      const k = o.age / o.life;
      if (o.vx !== undefined) { o.vy += (o.t === 'shard' ? 900 : o.t === 'spark' ? 620 : o.t === 'ember' ? -30 : -6) * dt; if (o.t === 'ember') o.vx += Math.sin(o.age * 9 + o.s) * 90 * dt; o.x += o.vx * dt; o.y += o.vy * dt; }
      c.globalCompositeOperation = o.t === 'mist' ? 'source-over' : 'lighter';
      if (o.t === 'spark') { c.strokeStyle = css(o.c, 1 - k); c.lineWidth = 2.1; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x - o.vx * 0.028, o.y - o.vy * 0.028); c.stroke(); }
      else if (o.t === 'ring') { c.strokeStyle = css(o.c, 0.9 * (1 - k)); c.lineWidth = 5 * (1 - k) + 0.6; c.beginPath(); for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU + 0.5, r = o.r * (0.25 + k); c.lineTo(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r); } c.stroke(); }
      else if (o.t === 'shard') { c.save(); c.translate(o.x, o.y); c.rotate((o.a += o.va * dt)); c.fillStyle = css(o.c, 0.55 * (1 - k)); c.strokeStyle = css(o.c, 1 - k); c.lineWidth = 1.2; c.beginPath(); c.moveTo(-o.s, -o.s * 0.5); c.lineTo(o.s * 0.8, -o.s * 0.7); c.lineTo(o.s * 0.5, o.s * 0.8); c.closePath(); c.fill(); c.stroke(); c.restore(); }
      else if (o.t === 'ember') { glow(c, o.x, o.y, o.s * 2.4, css(o.c, 0.5 * (1 - k))); c.fillStyle = `rgba(255,225,170,${1 - k})`; c.fillRect(o.x - o.s / 2, o.y - o.s / 2, o.s, o.s); }
      else if (o.t === 'mist') glow(c, o.x, o.y, o.s * (1 + k), css(o.c, 0.13 * Math.sin(Math.PI * k)));
    }
    c.restore();
  }
}

const at = (q, u, v) => ({ x: mix(mix(q[0].x, q[1].x, u), mix(q[3].x, q[2].x, u), v), y: mix(mix(q[0].y, q[1].y, u), mix(q[3].y, q[2].y, u), v) });
function around(p) { const xs = p.map((q) => q.x), ys = p.map((q) => q.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; }
function glow(c, x, y, r, color) { if (!(r > 0)) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, color.replace(/[^,]+\)$/, '0)')); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
