// Έτοιμα καρέ από προσομοίωση (φωτιά, καπνός, λάμψη κάννης, κάλυκες) και φως του χώρου, ώστε ό,τι προσθέτει το παιχνίδι να δένει με την εικόνα της κάμερας.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k;

const BOOKS = { boom: [5, 5], puff: [4, 4], flash: [2, 2], shells: [12, 3] }; // στήλες, γραμμές
const images = {};
export function picture(src) { const im = Object.assign(new Image(), { src }); im.decode?.().catch(() => {}); return im; } // ανοίγει από πριν, να μην κολλήσει στο πρώτο καρέ
export function sheet(name) { return (images[name] ??= picture(`img/fx-${name}.webp`)); }
const ready = (im) => im.complete !== false && (im.naturalWidth || im.width) > 0;

// Ένα καρέ με κέντρο το x, y. im: άλλη εκδοχή του ίδιου φύλλου, π.χ. βαμμένη.
export function still(c, name, i, x, y, size, im = sheet(name)) {
  if (!ready(im)) return;
  const [cols, rows] = BOOKS[name], w = (im.naturalWidth || im.width) / cols, h = (im.naturalHeight || im.height) / rows, n = clamp(Math.floor(i), 0, cols * rows - 1);
  c.drawImage(im, (n % cols) * w, Math.floor(n / cols) * h, w, h, x - size / 2, y - size / 2, size, size);
}
// Κίνηση από from έως to, k: 0 έως 1. Κάθε καρέ σβήνει μέσα στο επόμενο, για να μη φαίνονται σκαλιά.
export function play(c, name, k, x, y, size, { alpha = 1, from = 0, to = BOOKS[name][0] * BOOKS[name][1] - 1, im } = {}) {
  const f = mix(from, to, clamp(k)), i = Math.floor(f), part = f - i, was = c.globalAlpha;
  c.globalAlpha = was * alpha; still(c, name, i, x, y, size, im);
  if (part > 0.05 && i < to) { c.globalAlpha = was * alpha * part; still(c, name, i + 1, x, y, size, im); }
  c.globalAlpha = was;
}
// Μαύρος καπνός: το τέλος της έκρηξης.
export const darkSmoke = (c, k, x, y, size, alpha) => play(c, 'boom', k, x, y, size, { alpha, from: 17, to: 24 });

const layer = (w = 1, h = 1) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');

// Σκόνη στο χρώμα του τοίχου.
export function dyed(name, [r, g, b], size = 384) {
  const im = sheet(name);
  if (!ready(im)) return undefined;
  const c = layer(size, size);
  c.drawImage(im, 0, 0, size, size); c.globalCompositeOperation = 'multiply'; c.fillStyle = `rgb(${r},${g},${b})`; c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'destination-in'; c.drawImage(im, 0, 0, size, size);
  return c.canvas;
}

// ---------- Φως του χώρου ----------
// Από μια εικόνα 8x4 της κάμερας: πόσο φως έχει, τι χρώμα, και αν έρχεται από δεξιά ή αριστερά.
export function lightOf(d) {
  const n = d.length / 4, all = [0, 0, 0], sides = [0, 0];
  for (let i = 0; i < n; i++) { const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765; for (let q = 0; q < 3; q++) all[q] += d[i * 4 + q] / 255 / n; sides[i % 8 < 4 ? 0 : 1] += (l * 2) / n; }
  const mean = (all[0] + all[1] + all[2]) / 3;
  return { mean, tint: all.map((v) => clamp(mix(1, v / Math.max(0.02, mean), 0.6), 0.6, 1.4)), lean: clamp((sides[1] - sides[0]) / Math.max(0.08, mean), -1, 1) };
}
export class RoomLight {
  #c = null; #at = -1e9; #goal = { mean: 0.5, tint: [1, 1, 1], lean: 0 };
  turn = 0; // αλλάζει όταν αλλάξει το φως
  constructor(video) { this.video = video; Object.assign(this, structuredClone(this.#goal)); }
  tick(now) {
    if (now - this.#at < 400 || !this.video.videoWidth) return this;
    const first = this.#at < 0; this.#at = now;
    this.#c ??= Object.assign(document.createElement('canvas'), { width: 8, height: 4 }).getContext('2d', { willReadFrequently: true });
    this.#c.drawImage(this.video, 0, 0, 8, 4); this.#goal = lightOf(this.#c.getImageData(0, 0, 8, 4).data);
    const k = first ? 1 : 0.35, g = this.#goal, far = (a, b) => Math.abs(a - b) > 0.025;
    if (!first && !far(this.mean, g.mean) && !far(this.lean * 0.5, g.lean * 0.5) && !this.tint.some((v, i) => far(v * 0.5, g.tint[i] * 0.5))) return this;
    this.turn++;
    this.mean = mix(this.mean, g.mean, k); this.lean = mix(this.lean, g.lean, k); this.tint = this.tint.map((v, i) => mix(v, g.tint[i], k));
    return this;
  }
}

let grain = null;
function noise() {
  const c = layer(96, 96), d = c.createImageData(96, 96);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < 0.5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() ** 2 * 60; }
  c.putImageData(d, 0, 0);
  return c.canvas;
}

// Ένα κομμάτι εικόνας όπως θα το έβλεπε η κάμερα εδώ: ίδιο φως, ίδια ευκρίνεια, λίγος κόκκος. Επιστρέφει καμβά έτοιμο για σχέδιο.
// Κρατιέται στο store (ένα αντικείμενο για κάθε πράγμα που φαίνεται) και ξαναβγαίνει μόνο όταν αλλάξει το καρέ, το φως ή αρκετά το μέγεθος.
// cut: [x, y, w, h] στο im. wide, high: μέγεθος στην οθόνη. sharp: pixel της κάμερας ανά pixel της οθόνης. flip: καθρέφτης.
export function lit(store, im, cut, wide, high, light, { sharp = 1.5, flip = false, flash = 0, black = 0, haze = 0 } = {}) {
  const s = Math.min(1, 1.09 ** Math.ceil(Math.log(Math.max(0.01, Math.min((wide * sharp * 1.1) / cut[2], 760 / cut[3]))) / Math.log(1.09))), w = Math.max(8, Math.round(cut[2] * s)), h = Math.max(8, Math.round(cut[3] * s));
  flash = Math.round(flash * 5) / 5; haze = Math.round(haze * 40) / 40;
  const key = [cut[0], cut[1], w, h, +flip, flash, black, haze, light.turn].join();
  if (store.key === key && store.src === im) return store;
  const c = (store.c ??= layer()), cv = c.canvas;
  Object.assign(store, { key, src: im, im: cv, w, h, dusk: false });
  if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, w + 2, h + 2);
  c.imageSmoothingQuality = 'high';
  if (flip) c.setTransform(-1, 0, 0, 1, w, 0);
  c.drawImage(im, ...cut, 0, 0, w, h); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  const fill = (style) => { c.fillStyle = style; c.fillRect(0, 0, w, h); }, { mean, tint, lean } = light;
  const air = tint.map((t) => Math.round(255 * clamp(mean * t))), dim = clamp(0.62 - mean * 1.35, 0, 0.6);
  fill(`rgba(${air.map((v) => Math.round(v * 0.45)).join(',')},${(0.1 + dim).toFixed(3)})`); // το χρώμα και το σκοτάδι του χώρου
  if (haze > 0) fill(`rgba(${air.join(',')},${haze.toFixed(3)})`);
  if (Math.abs(lean) > 0.05) { const g = c.createLinearGradient(lean > 0 ? 0 : w, 0, lean > 0 ? w : 0, 0); g.addColorStop(0.15, `rgba(0,0,0,${(0.45 * Math.abs(lean)).toFixed(3)})`); g.addColorStop(0.75, 'rgba(0,0,0,0)'); fill(g); }
  if (black) fill(`rgba(8,7,6,${black})`);
  if (flash) fill(`rgba(255,236,214,${(0.5 * flash).toFixed(3)})`);
  grain ??= noise(); c.globalAlpha = clamp(0.75 - mean, 0.2, 0.7); c.save(); c.translate((Math.random() * -40) | 0, (Math.random() * -40) | 0); c.fillStyle = c.createPattern(grain, 'repeat'); c.fillRect(0, 0, w + 40, h + 40); c.restore(); // ο κόκκος που έχει κάθε κάμερα
  c.globalAlpha = 1;
  return store;
}
// Η σκιά του στο πάτωμα: η ίδια σιλουέτα, πλαγιασμένη προς τη σκοτεινή πλευρά. Μικρή εικόνα, άρα θολή.
export function castShadow(c, store, x, feet, wide, high, foot, light) {
  const { im, w, h } = store, H = 72, W = Math.max(8, Math.round((H * w) / h)), q = (store.q ??= layer());
  if (!store.dusk) {
    store.dusk = true;
    if (q.canvas.width < W || q.canvas.height < H) { q.canvas.width = Math.max(q.canvas.width, W); q.canvas.height = H; }
    q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, q.canvas.width, H); q.drawImage(im, 0, 0, w, h, 0, 0, W, H);
    q.globalCompositeOperation = 'source-in'; q.fillStyle = '#000'; q.fillRect(0, 0, W, H);
  }
  c.save(); c.globalAlpha *= clamp(0.2 + light.mean * 0.45, 0.2, 0.42);
  c.transform(1, 0, light.lean * 0.8 + (light.lean < 0 ? -0.22 : 0.22), 0.2, x, feet); // πάνω στην εικόνα γίνεται πίσω στο πάτωμα
  c.drawImage(q.canvas, 0, 0, W, H, -wide / 2, -foot * high, wide, high);
  c.restore();
}
