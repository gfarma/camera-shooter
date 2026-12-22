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

export const hueGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const vivid = (c) => c.s >= 0.35 && c.v >= 0.16;

export function hueName(h) {
  const names = [[15, 'κόκκινο'], [42, 'πορτοκαλί'], [70, 'κίτρινο'], [165, 'πράσινο'], [195, 'γαλάζιο'], [255, 'μπλε'], [290, 'μωβ'], [342, 'ροζ']];
  return (names.find(([to]) => h < to) ?? [0, 'κόκκινο'])[1];
}

// Το κυρίαρχο χρώμα και πόσο μέρος της μπλούζας καλύπτει.
export function dominantHue(colors) {
  const bins = new Float32Array(36);
  const good = colors.filter(vivid);
  if (!good.length) return null;
  for (const c of good) bins[Math.floor(c.h / 10) % 36]++;
  let peak = 0, best = -1;
  for (let i = 0; i < 36; i++) {
    const sum = bins[(i + 35) % 36] + 2 * bins[i] + bins[(i + 1) % 36];
    if (sum > best) { best = sum; peak = i * 10 + 5; }
  }
  const near = good.filter((c) => hueGap(c.h, peak) <= 20);
  let x = 0, y = 0;
  for (const c of near) { x += Math.cos((c.h * Math.PI) / 180); y += Math.sin((c.h * Math.PI) / 180); }
  return { hue: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360, share: near.length / colors.length, sat: near.reduce((a, c) => a + c.s, 0) / near.length };
}

// players: [{ id, hue, sat }] μαζί με εμένα, ώστε το δικό μου χρώμα να μη γίνεται στόχος.
// Μετράνε μόνο σημεία σχεδόν τόσο έντονα όσο η σκαναρισμένη μπλούζα. Έτσι μένουν έξω δέρμα, ξύλο και γκρίζα ρούχα.
// Τα όρια βγήκαν από δοκιμή σε φωτογραφίες (κανονικό, ζεστό, λίγο φως, κούνημα).
export function identify(colors, players) {
  const known = players.filter((p) => p.hue !== null && p.hue !== undefined);
  if (!known.length || !colors.length) return null;
  const votes = new Map(known.map((p) => [p, 0]));
  let all = 0;
  for (const c of colors) {
    if (c.v < 0.06 || c.s < 0.25) continue;
    let best = null, gap = 20;
    for (const p of known) { const g = hueGap(c.h, p.hue); if (g < gap) { gap = g; best = p; } }
    if (best && c.s < Math.min(0.5, (best.sat ?? 0.8) * 0.62)) continue;
    if (!best && c.s < 0.5) continue;
    all += c.s;
    if (best) votes.set(best, votes.get(best) + c.s);
  }
  const [first, second] = [...votes].sort((x, y) => y[1] - x[1]);
  const v = first[1];
  if (v / colors.length < 0.18 * Math.min(1, (first[0].sat ?? 0.8) / 0.7) || v < all * 0.55 || (second && v < second[1] * 2)) return null;
  return first[0].id;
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
