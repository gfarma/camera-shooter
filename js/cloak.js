// Όποιος πεθαίνει εξαφανίζεται από την εικόνα μέχρι να ξαναμπεί: πάνω του μπαίνει το φόντο που φαίνεται δεξιά και αριστερά του.
// Η κάμερα δεν ξέρει τι υπάρχει πίσω του, άρα είναι κάλυψη και όχι πραγματική αορατότητα. Μένει πάντα ένα αχνό περίγραμμα,
// και από κοντά φαίνεται σχεδόν κανονικά, για να μην πέσει κανείς πάνω του.
const TAU = Math.PI * 2, mix = (a, b, k) => a + (b - a) * k, clamp = (x) => Math.max(0, Math.min(1, x));
const HIDE = 0.35, SHOW = 0.8, KEEP = 900, HOLD = 700; // δευτερόλεπτα, και ms
const TALL = 420, MASK = 72; // μέγιστο ύψος του μπαλώματος και της μάσκας. Η μικρή μάσκα απλώνει μόνη της και σβήνει τις άκρες.

// Πόσο κρύβεται ανάλογα με την απόσταση σε μέτρα.
export const NEAR = 1.2, FAR = 2.2;
export const hidden = (dist) => mix(0.3, 1, clamp((dist - NEAR) / (FAR - NEAR)));

// Το σώμα ως χοντρές γραμμές { a, b, r } σε pixel του βίντεο. Λίγο μεγαλύτερο από τον άνθρωπο, για μαλλιά, ρούχα και το κινητό που κρατά.
export function shapeOf({ body, box }) {
  if (!body) {
    const r = Math.min(box.w, box.h) * 0.5, x = box.x + box.w / 2, y = box.y + box.h / 2, dx = Math.max(0, box.w / 2 - r), dy = Math.max(0, box.h / 2 - r);
    return [{ a: { x: x - dx, y: y - dy }, b: { x: x + dx, y: y + dy }, r: r * 1.05 }];
  }
  const { pts, torso, head, parts } = body, pad = torso * 0.1, seen = (i) => (pts[i].visibility ?? 1) > 0.4;
  const out = parts.map((p) => ({ a: p.a, b: p.b, r: p.r + pad }));
  out.push({ a: { x: head.x, y: head.y - head.r * 0.35 }, b: pts[11] && { x: (pts[11].x + pts[12].x) / 2, y: (pts[11].y + pts[12].y) / 2 }, r: head.r * 1.2 });
  for (const [i, j] of [[27, 31], [28, 32], [15, 19], [16, 20]]) if (seen(i) && seen(j)) out.push({ a: pts[i], b: { x: pts[j].x * 1.4 - pts[i].x * 0.4, y: pts[j].y * 1.4 - pts[i].y * 0.4 }, r: torso * 0.16 });
  if (box && !(seen(27) && seen(28))) { // πόδια που δεν βρέθηκαν: τα ξέρει το πλαίσιο
    const hip = { x: (pts[23].x + pts[24].x) / 2, y: (pts[23].y + pts[24].y) / 2 }, r = Math.max(torso * 0.3, box.w * 0.3), low = box.y + box.h - r * 0.6;
    if (low > hip.y) out.push({ a: hip, b: { x: box.x + box.w / 2, y: low }, r });
  }
  return out;
}

export function boundsOf(shape) {
  const x = Math.min(...shape.map((p) => Math.min(p.a.x, p.b.x) - p.r)), y = Math.min(...shape.map((p) => Math.min(p.a.y, p.b.y) - p.r));
  return { x, y, w: Math.max(...shape.map((p) => Math.max(p.a.x, p.b.x) + p.r)) - x, h: Math.max(...shape.map((p) => Math.max(p.a.y, p.b.y) + p.r)) - y };
}

// Πόσο φόντο υπάρχει δεξιά και αριστερά του r, μέχρι την άκρη της εικόνας (W) ή τον επόμενο άνθρωπο. Αλλιώς θα φαινόταν ένας παίκτης διπλός.
export function room(r, others, W) {
  let left = r.x, right = W - r.x - r.w;
  for (const o of others) {
    if (o.y > r.y + r.h || o.y + o.h < r.y) continue;
    if (o.x + o.w / 2 < r.x + r.w / 2) left = Math.min(left, r.x - o.x - o.w); else right = Math.min(right, o.x - r.x - r.w);
  }
  const enough = (n) => (n > r.w * 0.05 ? n : 0); // πιο λίγο απλώνεται σε γραμμές
  return { left: enough(left), right: enough(right) };
}

// Ο ίδιος άνθρωπος που βρέθηκε και δεύτερη φορά, χωρίς όνομα.
const same = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 && w * h > 0.6 * Math.min(a.w * a.h, b.w * b.h); };

const layer = () => document.createElement('canvas').getContext('2d');
function sized(c, w, h) {
  if (c.canvas.width !== w || c.canvas.height !== h) { c.canvas.width = w; c.canvas.height = h; } else { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  return c;
}

export class Cloak {
  #tracks = new Map(); #people = []; #raf = 0; #last = 0; #seenAt = -1e4; #patch = layer(); #side = layer(); #mask = layer(); #rim = layer();

  // info(id) → { alive } ή null. zoom(): 1 ή 3.
  constructor({ canvas, stage, video, info, zoom }) { Object.assign(this, { canvas, stage, video, info, zoom }); this.c = canvas.getContext('2d'); }

  stop() { cancelAnimationFrame(this.#raf); this.#raf = 0; this.#tracks.clear(); this.#people = []; this.#clear(); }
  #clear() { this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  // Φαίνεται τώρα κάποιος που πρέπει να κρυφτεί;
  get sees() { return performance.now() - this.#seenAt < 1500; }

  // Περίμενε να αρχίσει η διάλυση του kill, αλλιώς ο αντίπαλος χάνεται και ξαναφαίνεται για μια στιγμή.
  hold(id) { this.#track(id).until = performance.now() + HOLD; }
  release(id) { this.#track(id).until = 0; }
  #track(id) { let k = this.#tracks.get(id); if (!k) this.#tracks.set(id, (k = { gone: 0, back: 1, until: 0, at: -1e4, vx: 0, vy: 0 })); return k; }

  // Μόνο από ολόκληρη εικόνα (wide), γιατί το κοντινό καρέ κόβει τα πόδια.
  update(pass) {
    if (!pass.wide) return;
    const now = pass.targets.map((t) => ({ id: t.id, dist: t.dist, shape: shapeOf(t), at: pass.at })).map((p) => ({ ...p, box: boundsOf(p.shape) }));
    // Όποιον δεν βρήκε αυτή τη φορά τον θυμάται για λίγο, αλλιώς θα έμπαινε για φόντο.
    this.#people = [...now, ...this.#people.filter((p) => pass.at - p.at < 700 && !now.some((q) => (p.id && p.id === q.id) || same(p.box, q.box)))];
    let out = false;
    for (const t of pass.targets) {
      const who = t.id && this.info(t.id);
      if (!who) continue;
      const k = this.#track(t.id);
      if (!who.alive) { out = true; this.#seenAt = performance.now(); }
      const mid = t.box ? { x: t.box.x + t.box.w / 2, y: t.box.y + t.box.h / 2 } : t.center, dt = (pass.at - k.at) / 1000, fresh = dt > 0.6;
      if (dt <= 0) continue;
      k.vx = fresh ? 0 : mix(k.vx, (mid.x - k.center.x) / dt, 0.6); k.vy = fresh ? 0 : mix(k.vy, (mid.y - k.center.y) / dt, 0.6);
      if (t.body || !(pass.at - k.posedAt < 1000)) { k.shape = shapeOf(t); k.from = mid; k.size = t.size; } // χωρίς αρθρώσεις κρατά για λίγο το προηγούμενο περίγραμμα
      if (t.body) k.posedAt = pass.at;
      if (fresh) k.shown = null;
      if (!fresh || dt < 3) k.gap = mix(k.gap ?? dt * 1000, dt * 1000, 0.4);
      k.center = mid; k.at = pass.at; k.dist = t.dist;
    }
    if (out && !this.#raf) { this.#last = performance.now(); this.#raf = requestAnimationFrame(() => this.#tick()); }
  }

  #tick() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.#last) / 1000), { clientWidth: w, clientHeight: h } = this.stage, { videoWidth: W, videoHeight: H } = this.video, cv = this.canvas, c = this.c;
    this.#raf = 0;
    if (dt < 0.014) { this.#raf = requestAnimationFrame(() => this.#tick()); return; } // ως 60 καρέ και σε οθόνες 120 Hz
    this.#last = now;
    const cw = Math.round(w), ch = Math.round(h);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    this.#clear();
    let busy = false;
    const g = { w, h, W, H, k: Math.max(w / W, h / H) * this.zoom() };
    for (const [id, k] of this.#tracks) {
      const who = this.info(id);
      if (!who) { this.#tracks.delete(id); continue; }
      if (!who.alive) { k.back = 0; if (now > k.until) k.gone = Math.min(1, k.gone + dt / HIDE); busy = true; }
      else if (k.gone > 0) { k.back = Math.min(1, k.back + dt / SHOW); if (k.back === 1) k.gone = 0; else busy = true; }
      const age = now - k.at, keep = Math.min(2000, Math.max(KEEP, 3 * (k.gap ?? 0))); // σε αργό κινητό οι εικόνες έρχονται πιο αραιά
      if (k.gone > 0 && k.shape && W && w && age < keep) this.#hide(id, k, g, dt, now, clamp((keep - age) / 300));
    }
    if (busy) this.#raf = requestAnimationFrame(() => this.#tick());
  }

  #hide(id, k, g, dt, now, fade) {
    // Ανάμεσα στις εικόνες της αναγνώρισης η θέση προβλέπεται. Όσο πιο γρήγορα κινείται, τόσο πιο φαρδιά η κάλυψη.
    const ahead = Math.min(0.25, (now - k.at) / 1000), goal = { x: k.center.x + k.vx * ahead, y: k.center.y + k.vy * ahead }, f = 1 - Math.exp(-dt * 26);
    k.shown = k.shown ? { x: mix(k.shown.x, goal.x, f), y: mix(k.shown.y, goal.y, f) } : goal;
    const dx = k.shown.x - k.from.x, dy = k.shown.y - k.from.y, loose = Math.min(k.size * 0.3, Math.hypot(k.vx, k.vy) * 0.05);
    const move = (p) => ({ x: p.x + dx, y: p.y + dy }), shape = k.shape.map((p) => ({ a: move(p.a), b: move(p.b), r: p.r + loose }));
    const all = boundsOf(shape), pad = all.w * 0.06, x = Math.max(0, all.x - pad), y = Math.max(0, all.y - pad);
    const r = { x, y, w: Math.min(g.W, all.x + all.w + pad) - x, h: Math.min(g.H, all.y + all.h + pad) - y };
    if (r.w < 8 || r.h < 8) return;
    const others = this.#people.filter((p) => p.id !== id && (p.id || !same(p.box, boundsOf(k.shape)))), space = room(r, others.map((p) => p.box), g.W);
    if (!space.left && !space.right) return; // πιάνει όλη την εικόνα: είναι δίπλα σου, καλύτερα να τον βλέπεις

    const s = Math.min(1, g.k, TALL / r.h), pw = Math.max(8, Math.round(r.w * s)), ph = Math.max(8, Math.round(r.h * s)), patch = sized(this.#patch, pw, ph);
    if (space.left) this.#mirror(patch, r, -1, space.left, 1, pw, ph);
    if (space.right) this.#mirror(patch, r, 1, space.right, space.left ? 0.62 : 1, pw, ph);

    const ms = MASK / Math.max(r.w, r.h), mw = Math.max(4, Math.round(r.w * ms)), mh = Math.max(4, Math.round(r.h * ms)), mask = sized(this.#mask, mw, mh);
    draw(mask, shape, r, ms, 0);
    mask.globalCompositeOperation = 'destination-out'; // όποιος στέκεται μπροστά του μένει ολόκληρος
    for (const p of others) if (p.dist < k.dist && !(p.id && this.info(p.id)?.alive === false)) draw(mask, p.shape, r, ms, 0);
    patch.globalCompositeOperation = 'destination-in'; patch.imageSmoothingEnabled = true; patch.drawImage(mask.canvas, 0, 0, pw, ph);

    const c = this.c, left = g.w / 2 + (r.x - g.W / 2) * g.k, top = g.h / 2 + (r.y - g.H / 2) * g.k, sw = r.w * g.k, sh = r.h * g.k, line = 1 - k.back; // ξαναχτίζεται από τα πόδια προς το κεφάλι
    c.save();
    c.beginPath(); c.rect(left, top, sw, sh * line); c.clip();
    c.globalAlpha = k.gone * fade * hidden(k.dist); c.drawImage(patch.canvas, left, top, sw, sh);
    // Αχνό περίγραμμα που ανασαίνει αργά: ο χώρος δεν είναι άδειος.
    const rim = sized(this.#rim, mw, mh);
    rim.drawImage(mask.canvas, 0, 0); rim.globalCompositeOperation = 'source-in'; rim.fillStyle = '#9fe6ff'; rim.fillRect(0, 0, mw, mh);
    rim.globalCompositeOperation = 'destination-out'; draw(rim, shape, r, ms, 2.2 / ms);
    c.globalAlpha = k.gone * fade * (0.38 + 0.08 * Math.sin(now / 500)); c.drawImage(rim.canvas, left, top, sw, sh);
    c.restore();
    if (k.back > 0) this.#scan(left, top + sh * line, sw, sh, Math.sin(Math.PI * k.back));
  }

  // Ο καθρέφτης του διπλανού φόντου. Στην άκρη ταιριάζει με την εικόνα, και προς τα μέσα σβήνει για να ενωθεί με την άλλη πλευρά.
  #mirror(patch, r, dir, space, part, pw, ph) {
    const side = sized(this.#side, pw, ph), want = r.w * part, take = Math.min(space, want), wide = pw * part;
    side.save();
    if (dir < 0) { side.translate(wide, 0); side.scale(-1, 1); side.drawImage(this.video, r.x - take, r.y, take, r.h, 0, 0, wide, ph); }
    else { side.translate(pw, 0); side.scale(-1, 1); side.drawImage(this.video, r.x + r.w, r.y, take, r.h, 0, 0, wide, ph); }
    side.restore();
    if (part < 1) {
      const fade = side.createLinearGradient(pw - wide, 0, pw - wide + pw * 0.24, 0);
      fade.addColorStop(0, '#0000'); fade.addColorStop(1, '#000');
      side.globalCompositeOperation = 'destination-in'; side.fillStyle = fade; side.fillRect(0, 0, pw, ph);
    }
    patch.drawImage(side.canvas, 0, 0);
  }

  #scan(x, y, w, h, a) {
    const c = this.c, tall = h * 0.05, glow = c.createLinearGradient(0, y - tall, 0, y + tall);
    glow.addColorStop(0, 'rgba(120,225,255,0)'); glow.addColorStop(0.5, `rgba(190,245,255,${0.8 * a})`); glow.addColorStop(1, 'rgba(120,225,255,0)');
    c.save(); c.beginPath(); c.ellipse(x + w / 2, y, w * 0.55, tall, 0, 0, TAU); c.clip(); c.fillStyle = glow; c.fillRect(x - w * 0.1, y - tall, w * 1.2, tall * 2); c.restore();
  }
}

function draw(c, shape, r, s, less) {
  c.lineCap = 'round'; c.strokeStyle = '#000';
  for (const p of shape) {
    const wide = (p.r - less) * 2 * s;
    if (wide <= 0) continue;
    c.lineWidth = wide; c.beginPath(); c.moveTo((p.a.x - r.x) * s, (p.a.y - r.y) * s); c.lineTo((p.b.x - r.x) * s + 0.01, (p.b.y - r.y) * s); c.stroke();
  }
}
