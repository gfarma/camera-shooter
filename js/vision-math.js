// Βρίσκει ανθρώπους στην εικόνα, ποιος είναι ο καθένας (χρώμα μπλούζας) και τι σημαδεύει το στόχαστρο.
// Όλα τρέχουν μέσα στο κινητό. Καμία εικόνα δεν φεύγει από εδώ.
import { L } from './lang.js';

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
  if (v < 0.1 || (v < 0.27 && s < 0.28)) return L`μαύρο`;
  if (s < 0.2) return v > 0.7 ? L`άσπρο` : L`γκρι`;
  const names = [[15, L`κόκκινο`], [42, v < 0.55 ? L`καφέ` : L`πορτοκαλί`], [70, L`κίτρινο`], [165, L`πράσινο`], [195, L`γαλάζιο`], [255, L`μπλε`], [290, L`μωβ`], [342, L`ροζ`]];
  return (v < 0.4 ? L`σκούρο ` : '') + (names.find(([to]) => h < to) ?? [0, L`κόκκινο`])[1];
}
export const lookName = (look) => [...new Set([...look].sort((x, y) => y[3] - x[3]).filter((c) => c[3] > 0.2).map(colorName))].slice(0, 2).join(', ');

// ---------- Εμφάνιση μπλούζας ----------
// look: έως 4 χρώματα [r, g, b, μερίδιο], όλα 0 έως 1. Πιάνει και μαύρες, άσπρες, γκρι ή με στάμπα.
// Οι τιμές βγήκαν από δοκιμή σε φωτογραφίες ανθρώπων με κανονικά ρούχα.
const SPREAD = 0.1, OUTLIER = 0.01, ENOUGH = -2.6, MARGIN = 0.12, MIRROR = 0.35;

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
const LIGHTS = [0.33, 0.45, 0.6, 0.8, 1, 1.25].flatMap((gain) => [-0.12, -0.06, 0, 0.06, 0.12, 0.18, 0.24]
  .map((warm) => ({ gain, warm, cost: 0.2 * Math.log(gain) ** 2 + 0.1 * (warm / 0.12) ** 2 })));
const cache = new Map();
function underLights(look) {
  const key = look.join();
  if (!cache.has(key)) {
    if (cache.size > 40) cache.clear();
    cache.set(key, LIGHTS.map(({ gain, warm }) => look.map(([r, g, b, w]) => {
      const rgb = [r * gain * (1 + warm), g * gain, b * gain * (1 - warm * 1.3)].map((x) => Math.min(1, x));
      const [x, y, v] = feature(rgbToHsv(...rgb.map((c) => c * 255)));
      return { x, y, v, w, tint: tint(...rgb) };
    })));
  }
  return cache.get(key);
}

// Προς ποιο χρώμα γέρνει, άσχετα από το πόσο φωτεινό είναι.
function tint(r, g, b) {
  const sum = r + g + b + 0.03;
  return [(r - b) / sum, (r + b - 2 * g) / sum];
}

// score: πόσο μοιάζει. shape: το ίδιο χωρίς τη σύγκριση μέσου χρώματος, για να κριθεί αν είναι ξένος.
// Ο μέσος όρος όλης της μπλούζας σβήνει τον θόρυβο της κάμερας. Έτσι φαίνεται το λίγο μπλε που χωρίζει το σκούρο μπλε από το μαύρο.
const TINT = 150;
function likeness(points, look) {
  let score = -99, shape = -99;
  const sums = look.map(() => [0, 0, 0, 0]);
  underLights(look).forEach((lit, i) => {
    let sum = 0;
    for (const s of sums) s.fill(0);
    for (const { f, rgb } of points) {
      let q = 0, top = 0, mine = 0;
      for (let k = 0; k < lit.length; k++) {
        const c = lit[k], e = ((f[0] - c.x) ** 2 + (f[1] - c.y) ** 2 + (f[2] - c.v) ** 2) / (2 * SPREAD ** 2);
        if (e >= 12) continue;
        const p = c.w * Math.exp(-e);
        q += p;
        if (p > top) { top = p; mine = k; }
      }
      sum += Math.log(q * (1 - OUTLIER) + OUTLIER);
      if (top > 0.02) { const s = sums[mine]; s[0] += rgb[0]; s[1] += rgb[1]; s[2] += rgb[2]; s[3]++; }
    }
    let off = 0, n = 0;
    lit.forEach((c, k) => {
      const [r, g, b, count] = sums[k];
      if (count < 3) return;
      const [x, y] = tint(r / count, g / count, b / count);
      off += count * Math.min(0.04, (x - c.tint[0]) ** 2 + (y - c.tint[1]) ** 2);
      n += count;
    });
    const base = sum / points.length - LIGHTS[i].cost;
    shape = Math.max(shape, base);
    score = Math.max(score, base - TINT * (n ? off / n : 0.04));
  });
  return { score, shape };
}

// players: [{ id, looks: [look, …] }] μαζί με εμένα. Από τον πιο όμοιο στον λιγότερο.
export function compare(colors, players) {
  const step = Math.max(1, Math.floor(colors.length / 47)), points = colors.filter((_, i) => i % step === 0).map((c) => ({ f: feature(c), rgb: toRgb(c) }));
  return players.filter((p) => p.looks?.length)
    .map((p) => ({ id: p.id, self: !!p.self, ...p.looks.map((l) => likeness(points, l)).reduce((x, y) => (y.score > x.score ? y : x)) }))
    .sort((x, y) => y.score - x.score);
}

// Δύο μπλούζες που θα μπερδεύονται: [id, id] για το πιο όμοιο ζευγάρι, ή null. Αρκούν οι εμφανίσεις, χωρίς φωτογραφία.
// Σε προσομοίωση με 700 φωτογραφίες, κάτω από αυτό το όριο βρισκόταν σωστά μόνο η μισή, και μία στις οκτώ πήγαινε σε λάθος παίκτη.
export const ALIKE = 0.35;
export function twins(players) {
  const all = players.filter((p) => p.look).map((p) => ({ id: p.id, looks: [p.look], colors: p.look.flatMap(([r, g, b, w]) => Array(Math.max(1, Math.round(w * 40))).fill(rgbToHsv(r * 255, g * 255, b * 255))) }));
  let worst = null;
  for (const p of all) {
    const scores = compare(p.colors, all), own = scores.find((s) => s.id === p.id), near = scores.find((s) => s.id !== p.id);
    if (near && own.score - near.score < (worst?.gap ?? ALIKE)) worst = { gap: own.score - near.score, pair: [p.id, near.id] };
  }
  return worst?.pair ?? null;
}

// Η κάμερά μου δεν βλέπει εμένα, εκτός από καθρέφτη. Αν λοιπόν κάποιος μοιάζει και με μένα (self) και με αντίπαλο, είναι ο αντίπαλος.
function match(colors, players) {
  if (!colors.length) return null;
  const all = compare(colors, players), [first, second] = all.filter((p) => !p.self), mine = all.find((p) => p.self);
  if (mine && mine.shape >= ENOUGH && (!first || mine.score - first.score >= MIRROR)) return mine;
  return !first || first.shape < ENOUGH || (second && first.score - second.score < MARGIN) ? null : first;
}
export const identify = (colors, players) => match(colors, players)?.id ?? null;

// ---------- Σώμα ----------
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const TORSO_M = 0.5;       // ώμοι έως γοφοί, μέσος ενήλικας
const SHOULDERS_M = 0.36;  // ώμος με ώμο
const FOCAL = 0.77;        // εστιακή απόσταση κύριας κάμερας ως μέρος της μεγάλης πλευράς

// pts: 33 σημεία του MediaPipe σε pixel του βίντεο.
export function bodyFrom(pts, longSide) {
  const vis = (i) => pts[i].visibility ?? 1;
  if (Math.max(vis(11), vis(12)) < 0.5) return null;
  const sh = mid(pts[11], pts[12]), hip = mid(pts[23], pts[24]);
  const torso = len(sh, hip), wide = len(pts[11], pts[12]);
  if (torso < 8) return null;
  const ears = mid(pts[7], pts[8]);
  const parts = [{ a: sh, b: hip, r: Math.max(wide * 0.55, torso * 0.24) }];
  const limb = (i, j, r) => { if (vis(i) > 0.4 && vis(j) > 0.4) parts.push({ a: pts[i], b: pts[j], r: torso * r }); };
  limb(23, 25, 0.16); limb(24, 26, 0.16); limb(25, 27, 0.12); limb(26, 28, 0.12);
  limb(11, 13, 0.11); limb(12, 14, 0.11); limb(13, 15, 0.09); limb(14, 16, 0.09);
  return {
    pts, torso, legs: vis(25) > 0.4 || vis(26) > 0.4,
    head: { x: (ears.x * 2 + pts[0].x) / 3, y: (ears.y * 2 + pts[0].y) / 3, r: torso * 0.27 },
    parts, quad: [pts[11], pts[12], pts[24], pts[23]],
    // Όποιος σκύβει ή γυρνάει στο πλάι φαίνεται πιο μικρός, ποτέ πιο μεγάλος. Μετρά όποιο από τα δύο φαίνεται ολόκληρο.
    dist: (FOCAL * longSide) / Math.max(torso / TORSO_M, wide / SHOULDERS_M),
  };
}

export function hitZone(body, aim, slack = 0) {
  if (Math.hypot(aim.x - body.head.x, aim.y - body.head.y) <= body.head.r + slack / 3) return 'head';
  return body.parts.some((p) => segDist(aim, p.a, p.b) <= p.r + slack) ? 'body' : null;
}

const LOOSE = 0.08; // φαρδιά ρούχα και μικρά λάθη στις αρθρώσεις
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
    const who = match(p.colors, roster);
    out.push({ body, box, center, size, colors: p.colors, id: who?.id ?? null, score: who?.score ?? -99, dist: body ? body.dist : boxDist(box, longSide) });
  }
  // Κανείς δεν είναι σε δύο μέρη μαζί: το όνομα το κρατά όποιος του μοιάζει πιο πολύ.
  for (const t of out) if (t.id && out.some((o) => o !== t && o.id === t.id && o.score > t.score && !samePerson(o, t))) t.lost = true;
  for (const t of out) if (t.lost) t.id = null;
  return out;
}

// Ο ίδιος άνθρωπος, που βρέθηκε δύο φορές ή σε δύο καρέ.
function samePerson(a, b) {
  if (!a.center || !b.center) return false;
  const big = Math.max(a.size, b.size);
  return Math.min(a.size, b.size) > big * 0.55 && len(a.center, b.center) < big * 0.6;
}

function targetZone(t, aim, slack) {
  const zone = t.body && hitZone(t.body, aim, slack);
  if (zone || !t.box) return zone;
  // Όταν φαίνονται οι αρθρώσεις, το κενό δίπλα στο κεφάλι ή κάτω από ένα απλωμένο χέρι είναι αέρας. Το πλαίσιο μετρά μόνο για πόδια που δεν βρέθηκαν.
  if (t.body && (t.body.legs || aim.y < mid(t.body.quad[2], t.body.quad[3]).y)) return hitZone(t.body, aim, slack + t.body.torso * LOOSE) && 'body';
  const { x, y, w, h } = t.box;
  return aim.x > x + w * EDGE - slack && aim.x < x + w * (1 - EDGE) + slack && aim.y > y - slack && aim.y < y + h + slack ? 'body' : null;
}

// Ο πιο κοντινός άνθρωπος κάτω από το στόχαστρο.
export function aimAt(targets, aim, slack) {
  const under = targets.map((t) => ({ t, zone: targetZone(t, aim, slack) })).filter((h) => h.zone).sort((a, b) => a.t.dist - b.t.dist);
  if (!under.length) return null;
  // Αν ο ίδιος άνθρωπος βρέθηκε δύο φορές, κρατά εκείνη που ξέρει ποιος είναι.
  const { t, zone } = under[0].t.id ? under[0] : under.find((h) => h.t.id && samePerson(h.t, under[0].t)) ?? under[0];
  return { id: t.id, zone, dist: t.dist, posed: !!t.body };
}

// Θυμάται ποιος ήταν ο καθένας στις προηγούμενες εικόνες, για όταν το χρώμα δεν φαίνεται για μια στιγμή.
export class Memory {
  #tracks = [];
  apply(targets, now) {
    this.#tracks = this.#tracks.filter((k) => now - k.at < 700);
    // Πρώτα τα πιο σίγουρα ζευγάρια. Άλλο χρώμα από αυτό που θυμάται σημαίνει μάλλον άλλος άνθρωπος, π.χ. όταν διασταυρώνονται δύο.
    const pairs = [], found = new Map(), taken = new Set();
    for (const t of targets) for (const k of this.#tracks) {
      const ratio = k.size / t.size, cost = Math.hypot(k.x - t.center.x, k.y - t.center.y) / t.size + (t.id && k.id && t.id !== k.id ? 0.9 : 0);
      if (cost < 1.6 && ratio > 0.5 && ratio < 2) pairs.push({ t, k, cost });
    }
    for (const { t, k } of pairs.sort((a, b) => a.cost - b.cost)) if (!found.has(t) && !taken.has(k)) { found.set(t, k); taken.add(k); }
    for (const t of targets) {
      let k = found.get(t);
      if (!k) this.#tracks.push((k = { votes: new Map() }));
      for (const [id, v] of k.votes) k.votes.set(id, v * 0.75);
      if (t.id) k.votes.set(t.id, (k.votes.get(t.id) ?? 0) + 1);
      Object.assign(k, { x: t.center.x, y: t.center.y, size: t.size, at: now });
      const [top] = [...k.votes].sort((x, y) => y[1] - x[1]);
      k.id = top && top[1] > 0.6 ? top[0] : null;
      if (k.id) t.id = k.id;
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

// Πόσο φωτεινή είναι η εικόνα, 0 έως 1.
export function brightness({ data }) {
  let sum = 0, n = 0;
  for (let i = 0; i < data.length; i += 116, n++) sum += data[i] * 2 + data[i + 1] * 5 + data[i + 2];
  return sum / n / 8 / 255;
}
// Στο σκοτάδι όλες οι μπλούζες μοιάζουν μαύρες, και η βολή πήγαινε σε λάθος παίκτη. Τα χρώματα φωτίζονται όσο λείπει από την εικόνα.
// Τα όρια βγήκαν από φωτογραφίες που σκοτείνιασαν τεχνητά, με θόρυβο κάμερας. Σε κανονικό φως δεν αλλάζει τίποτα.
const DIM = 0.2, LIT = 0.3;
export const TOO_DARK = 0.05; // από εδώ και κάτω δεν ξεχωρίζουν ούτε έτσι
export const relight = (colors, light) => (light >= DIM ? colors : colors.map((c) => ({ ...c, v: Math.min(1, c.v * Math.min(6, LIT / Math.max(light, 0.001))) })));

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
