// Βρίσκει ανθρώπους στην εικόνα, ποιος είναι ο καθένας (χρώμα μπλούζας) και τι σημαδεύει το στόχαστρο.
// Όλα τρέχουν μέσα στο κινητό. Καμία εικόνα δεν φεύγει από εδώ.

// ---------- Χρώμα ----------
export function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max ? d / max : 0, v: max / 255 };
}

// Κάθε απόχρωση μέσα σε ένα εύρος, και το γκρι ανάλογα με το πόσο φωτεινό είναι.
function colorName([r, g, b]) {
  const { h, s, v } = rgbToHsv(r * 255, g * 255, b * 255);
  if (v < 0.14 || (v < 0.27 && s < 0.4)) return 'μαύρο';
  if (s < 0.2) return v > 0.7 ? 'άσπρο' : 'γκρι';
  const names = [[15, 'κόκκινο'], [42, v < 0.55 ? 'καφέ' : 'πορτοκαλί'], [70, 'κίτρινο'], [165, 'πράσινο'], [195, 'γαλάζιο'], [255, 'μπλε'], [290, 'μωβ'], [342, 'ροζ']];
  return (v < 0.4 ? 'σκούρο ' : '') + (names.find(([to]) => h < to) ?? [0, 'κόκκινο'])[1];
}
export const lookName = (look) => [...new Set([...look].sort((x, y) => y[3] - x[3]).filter((c) => c[3] > 0.2).map(colorName))].slice(0, 2).join(', ');

// ---------- Εμφάνιση μπλούζας ----------
// look: έως 4 χρώματα [r, g, b, μερίδιο], όλα 0 έως 1. Πιάνει και μαύρες, άσπρες, γκρι ή με στάμπα.
// Οι τιμές βγήκαν από δοκιμή σε φωτογραφίες ανθρώπων με κανονικά ρούχα.
const SPREAD = 0.1, OUTLIER = 0.01, ENOUGH = -2.6, MARGIN = 0.12;

function toRgb({ h, s, v }) {
  const f = (n) => { const k = (n + h / 60) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return [f(5), f(3), f(1)];
}

// Στα πολύ σκούρα η απόχρωση είναι θόρυβος, οπότε μετρά λιγότερο.
function feature({ h, s, v }) {
  const c = s * Math.min(1, v / 0.3), a = (h * Math.PI) / 180;
  return [c * Math.cos(a), c * Math.sin(a), v];
}

export function learnLook(colors) {
  const pts = colors.map((c) => ({ f: feature(c), rgb: toRgb(c) }));
  const dist = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + ((p[2] - q[2]) * 0.6) ** 2;
  let centers = [pts[pts.length >> 1].f], groups = [];
  while (centers.length < 4) centers.push(pts.reduce((best, p) => { const d = Math.min(...centers.map((c) => dist(p.f, c))); return d > best.d ? { d, f: p.f } : best; }, { d: -1 }).f);
  for (let i = 0; i < 12; i++) {
    groups = centers.map(() => []);
    for (const p of pts) groups[centers.reduce((b, c, j) => (dist(p.f, c) < dist(p.f, centers[b]) ? j : b), 0)].push(p);
    centers = centers.map((c, j) => (groups[j].length ? [0, 1, 2].map((k) => groups[j].reduce((t, p) => t + p.f[k], 0) / groups[j].length) : c));
  }
  const round = (x) => Math.round(x * 1000) / 1000;
  return groups.filter((g) => g.length >= pts.length * 0.05)
    .map((g) => [...[0, 1, 2].map((k) => round(g.reduce((t, p) => t + p.rgb[k], 0) / g.length)), round(g.length / pts.length)]);
}

// Το ίδιο ρούχο αλλάζει χρώμα με τον φωτισμό και από κινητό σε κινητό. Η εμφάνιση δοκιμάζεται σε κάθε φωτισμό,
// με μικρή ποινή όσο απέχει από εκείνον του σκαναρίσματος.
const LIGHTS = [0.33, 0.45, 0.6, 0.8, 1, 1.25].flatMap((gain) => [-0.12, 0, 0.12, 0.24].map((warm) => ({ gain, warm, cost: 0.1 * Math.log(gain) ** 2 + 0.1 * (warm / 0.12) ** 2 })));
const cache = new Map();
function underLights(look) {
  const key = look.join();
  if (!cache.has(key)) {
    if (cache.size > 40) cache.clear();
    const dim = (x, k) => Math.min(255, x * k * 255);
    cache.set(key, LIGHTS.map(({ gain, warm }) => look.map(([r, g, b, w]) => [...feature(rgbToHsv(dim(r, gain * (1 + warm)), dim(g, gain), dim(b, gain * (1 - warm * 1.3)))), w])));
  }
  return cache.get(key);
}

function likeness(points, look) {
  let best = -99;
  underLights(look).forEach((lit, i) => {
    let sum = 0;
    for (const f of points) {
      let q = 0;
      for (const [x, y, v, w] of lit) {
        const e = ((f[0] - x) ** 2 + (f[1] - y) ** 2 + (f[2] - v) ** 2) / (2 * SPREAD ** 2);
        if (e < 12) q += w * Math.exp(-e);
      }
      sum += Math.log(q * (1 - OUTLIER) + OUTLIER);
    }
    best = Math.max(best, sum / points.length - LIGHTS[i].cost);
  });
  return best;
}

// players: [{ id, looks: [look, …] }] μαζί με εμένα. Από τον πιο όμοιο στον λιγότερο.
export function compare(colors, players) {
  const step = Math.max(1, Math.floor(colors.length / 48)), points = colors.filter((_, i) => i % step === 0).map(feature);
  return players.filter((p) => p.looks?.length).map((p) => ({ id: p.id, score: Math.max(...p.looks.map((l) => likeness(points, l))) })).sort((x, y) => y.score - x.score);
}

export function identify(colors, players) {
  if (!colors.length) return null;
  const [first, second] = compare(colors, players);
  return !first || first.score < ENOUGH || (second && first.score - second.score < MARGIN) ? null : first.id;
}

// ---------- Σώμα ----------
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const TORSO_M = 0.5;       // ώμοι έως γοφοί, μέσος ενήλικας
const FOCAL = 0.77;        // εστιακή απόσταση κύριας κάμερας ως μέρος της μεγάλης πλευράς

// pts: 33 σημεία του MediaPipe σε pixel του βίντεο.
export function bodyFrom(pts, longSide) {
  const vis = (i) => pts[i].visibility ?? 1;
  if (Math.max(vis(11), vis(12)) < 0.5) return null;
  const sh = mid(pts[11], pts[12]), hip = mid(pts[23], pts[24]);
  const torso = len(sh, hip);
  if (torso < 8) return null;
  const ears = mid(pts[7], pts[8]);
  const parts = [{ a: sh, b: hip, r: Math.max(len(pts[11], pts[12]) * 0.55, torso * 0.24) }];
  const limb = (i, j, r) => { if (vis(i) > 0.4 && vis(j) > 0.4) parts.push({ a: pts[i], b: pts[j], r: torso * r }); };
  limb(23, 25, 0.16); limb(24, 26, 0.16); limb(25, 27, 0.12); limb(26, 28, 0.12);
  limb(11, 13, 0.11); limb(12, 14, 0.11); limb(13, 15, 0.09); limb(14, 16, 0.09);
  return {
    torso,
    head: { x: (ears.x * 2 + pts[0].x) / 3, y: (ears.y * 2 + pts[0].y) / 3, r: torso * 0.27 },
    parts, quad: [pts[11], pts[12], pts[24], pts[23]],
    dist: (TORSO_M * FOCAL * longSide) / torso,
  };
}

export function hitZone(body, aim, slack = 0) {
  if (Math.hypot(aim.x - body.head.x, aim.y - body.head.y) <= body.head.r + slack / 3) return 'head';
  return body.parts.some((p) => segDist(aim, p.a, p.b) <= p.r + slack) ? 'body' : null;
}

const EDGE = 0.12; // το πλαίσιο ανθρώπου έχει λίγο φόντο στα πλάγια

// Χωρίς αρθρώσεις, απόσταση από το πλαίσιο: όρθιος 1,7 μ., σκυφτός ή κομμένος ανάλογα με το σχήμα.
export const boxDist = (box, longSide) => (Math.min(1.7, (0.65 * box.h) / box.w) * FOCAL * longSide) / box.h;

// people: ό,τι βρήκε το Detector (0 έως 1 μέσα στο καρέ c). Επιστρέφει στόχους σε pixel του βίντεο.
export function targetsFrom(people, c, longSide, roster) {
  const px = (p) => ({ x: c.x + p.x * c.w, y: c.y + p.y * c.h, visibility: p.visibility });
  const out = [];
  for (const p of people) {
    const body = p.pts ? bodyFrom(p.pts.map(px), longSide) : null;
    if (!body && !p.box) continue;
    const box = p.box ? { ...px(p.box), w: p.box.w * c.w, h: p.box.h * c.h } : null;
    const center = body ? mid(body.quad[0], body.quad[2]) : { x: box.x + box.w / 2, y: box.y + box.h * 0.4 };
    const size = body ? body.torso : box.h * 0.3;
    out.push({ body, box, center, size, colors: p.colors, id: identify(p.colors, roster), dist: body ? body.dist : boxDist(box, longSide) });
  }
  return out;
}

function targetZone(t, aim, slack) {
  const zone = t.body && hitZone(t.body, aim, slack);
  if (zone || !t.box) return zone;
  const { x, y, w, h } = t.box;
  return aim.x > x + w * EDGE - slack && aim.x < x + w * (1 - EDGE) + slack && aim.y > y - slack && aim.y < y + h + slack ? 'body' : null;
}

// Ο πιο κοντινός άνθρωπος κάτω από το στόχαστρο.
export function aimAt(targets, aim, slack) {
  let best = null;
  for (const t of targets) {
    const zone = targetZone(t, aim, slack);
    if (zone && (!best || t.dist < best.dist)) best = { id: t.id, zone, dist: t.dist };
  }
  return best;
}

// Θυμάται ποιος ήταν ο καθένας στις προηγούμενες εικόνες, για όταν το χρώμα δεν φαίνεται για μια στιγμή.
export class Memory {
  #tracks = [];
  apply(targets, now) {
    this.#tracks = this.#tracks.filter((k) => now - k.at < 700);
    const free = new Set(this.#tracks);
    for (const t of targets) {
      let k = null, near = t.size * 1.6;
      for (const o of free) {
        const d = Math.hypot(o.x - t.center.x, o.y - t.center.y), ratio = o.size / t.size;
        if (d < near && ratio > 0.5 && ratio < 2) { near = d; k = o; }
      }
      if (k) free.delete(k); else this.#tracks.push((k = { votes: new Map() }));
      for (const [id, v] of k.votes) k.votes.set(id, v * 0.75);
      if (t.id) k.votes.set(t.id, (k.votes.get(t.id) ?? 0) + 1);
      Object.assign(k, { x: t.center.x, y: t.center.y, size: t.size, at: now });
      const [top] = [...k.votes].sort((x, y) => y[1] - x[1]);
      if (top && top[1] > 0.6) t.id = top[0];
    }
    return targets;
  }
}

// Μέσος όρος 3x3 γύρω από το σημείο: σε λίγο φως ο θόρυβος της κάμερας χαλάει το χρώμα του κάθε pixel.
function sample(img, x, y) {
  x = Math.round(x); y = Math.round(y);
  if (x < 1 || y < 1 || x >= img.width - 1 || y >= img.height - 1) return null;
  let r = 0, g = 0, b = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const k = ((y + j) * img.width + x + i) * 4;
    r += img.data[k]; g += img.data[k + 1]; b += img.data[k + 2];
  }
  return rgbToHsv(r / 9, g / 9, b / 9);
}

// quad σε pixel της img: ώμος, ώμος, γοφός, γοφός.
export function torsoColors(img, [ls, rs, rh, lh]) {
  const out = [];
  for (let i = 0; i < 14; i++) {
    const v = 0.12 + (0.7 * i) / 13;
    for (let j = 0; j < 10; j++) {
      const u = 0.2 + (0.6 * j) / 9;
      const c = sample(img, (ls.x * (1 - u) + rs.x * u) * (1 - v) + (lh.x * (1 - u) + rh.x * u) * v, (ls.y * (1 - u) + rs.y * u) * (1 - v) + (lh.y * (1 - u) + rh.y * u) * v);
      if (c) out.push(c);
    }
  }
  return out;
}

// Πού είναι περίπου ο κορμός μέσα στο πλαίσιο, όταν δεν υπάρχουν αρθρώσεις.
export function boxQuad({ x, y, w, h }) {
  const tall = h / w > 1.7, top = y + h * (tall ? 0.2 : 0.28), bottom = y + h * (tall ? 0.48 : 0.7);
  return [{ x: x + w * 0.22, y: top }, { x: x + w * 0.78, y: top }, { x: x + w * 0.78, y: bottom }, { x: x + w * 0.22, y: bottom }];
}
