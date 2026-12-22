// Παίρνει εικόνες από την κάμερα, τις δίνει στην αναγνώριση και λέει τι βρίσκεται στο στόχαστρο.
// Όλα τρέχουν μέσα στο κινητό. Καμία εικόνα δεν φεύγει από εδώ.
import { bodyFrom, identify, aimAt } from './vision-math.js';

export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NoCameraApi' });
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await video.play();
}

// Οι πρώτες εικόνες αργούν σε αδύναμα κινητά, οπότε εκεί περιμένει περισσότερο.
const stuckAfter = (frames) => (frames < 5 ? 25000 : 6000);

function inWorker(onProgress) {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    let reply = null, frames = 0;
    const fail = (message) => { w.terminate(); no(new Error(message)); };
    w.onerror = (e) => { e.preventDefault(); fail(e.message || 'worker failed'); };
    w.onmessage = ({ data: m }) => {
      if (m.t === 'progress') onProgress(m.p);
      else if (m.t === 'loaded') {
        w.onerror = (e) => reply?.no(new Error(e.message));
        const detect = (img) => new Promise((yes, not) => {
          const t = setTimeout(() => not(new Error('recognition stuck')), stuckAfter(frames++));
          reply = { yes: (p) => { clearTimeout(t); yes(p); }, no: (e) => { clearTimeout(t); not(e); } };
          w.postMessage({ t: 'frame', img }, [img.data.buffer]);
        });
        detect.close = () => w.terminate();
        ok(detect);
      } else if (m.t === 'people') reply?.yes(m.people);
      else if (reply) reply.no(new Error(m.message));
      else fail(m.message);
    };
    w.postMessage({ t: 'load' });
  });
}

async function onPage(onProgress) {
  const { Detector } = await import('./detector.js');
  const d = new Detector();
  await d.load('internal', onProgress);
  return async (img) => d.detect(img);
}

export class Vision {
  #video; #ctx; #detect = null; #turn = 0; #running = false;

  constructor(video) {
    this.#video = video;
    this.#ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    this.roster = () => [];
    this.onPass = () => {};
    this.zoom = 1;
    this.wanted = () => true; // ψευδές όταν δεν χρειάζεται, για να μη ζεσταίνεται το κινητό
  }

  async load(onProgress) {
    try { this.#detect = await inWorker(onProgress); } catch (e) {
      console.warn('worker unavailable, running on page', e);
      this.#detect = await onPage(onProgress);
    }
  }

  // Εναλλάξ όλη η εικόνα και μεγεθυμένο κέντρο. Έτσι πιάνει και μακρινούς στόχους εκεί που σημαδεύεις.
  #crop() {
    const { videoWidth: W, videoHeight: H, clientWidth: cw, clientHeight: ch } = this.#video;
    const z = this.zoom, cycle = z > 1 ? 3 : 2, step = this.#turn++ % cycle, wide = step === 0;
    if (wide) {
      const k = Math.min(W / (cw || W), H / (ch || H)); // ό,τι φαίνεται στην οθόνη (object-fit: cover)
      const w = Math.min(W, (cw || W) * k) / z, h = Math.min(H, (ch || H) * k) / z;
      const f = 512 / Math.max(w, h);
      return { wide, cycle, x: (W - w) / 2, y: (H - h) / 2, w, h, cw: Math.round(w * f), ch: Math.round(h * f) };
    }
    // Με διόπτρα υπάρχει και πιο στενή εικόνα για τους πολύ μακρινούς, και η κανονική για τους κοντινούς.
    const s = Math.min(Math.max(W, H) * (z > 1 && step === 1 ? 0.15 : 0.4), W, H);
    return { wide, cycle, x: (W - s) / 2, y: (H - s) / 2, w: s, h: s, cw: 384, ch: 384 };
  }

  // Απλά pixel και όχι ImageBitmap: το δεύτερο σταματά να δουλεύει όταν τελειώσει η μνήμη γραφικών.
  #grab(c) {
    const cv = this.#ctx.canvas;
    if (cv.width !== c.cw) cv.width = c.cw;
    if (cv.height !== c.ch) cv.height = c.ch;
    this.#ctx.drawImage(this.#video, c.x, c.y, c.w, c.h, 0, 0, c.cw, c.ch);
    return this.#ctx.getImageData(0, 0, c.cw, c.ch);
  }

  async #pass() {
    const v = this.#video, c = this.#crop(), at = performance.now();
    const W = v.videoWidth, H = v.videoHeight, longSide = Math.max(W, H);
    const targets = [];
    for (const { pts, colors } of await this.#detect(this.#grab(c))) {
      const body = bodyFrom(pts.map((p) => ({ x: c.x + p.x * c.w, y: c.y + p.y * c.h, visibility: p.visibility })), longSide);
      if (!body || colors.length < 50) continue; // ο κορμός είναι σχεδόν όλος εκτός εικόνας
      targets.push({ body, colors, id: identify(colors, this.roster()) });
    }
    const aim = { x: W / 2, y: H / 2 };
    this.onPass({ at, wide: c.wide, cycle: c.cycle, targets, aim, longSide, aimed: aimAt(targets, aim, longSide * 0.006), ms: performance.now() - at });
  }

  async start() {
    if (this.#running || !this.#detect) return;
    this.#running = true;
    let last = -1, fails = 0;
    while (this.#running) {
      const v = this.#video;
      if (this.wanted() && v.readyState >= 2 && v.videoWidth && v.currentTime !== last) {
        last = v.currentTime;
        try { await this.#pass(); fails = 0; } catch (e) {
          console.warn('vision pass', e);
          await new Promise((r) => setTimeout(r, 300));
          // Κόλλησε ή χάθηκε η κάρτα γραφικών (π.χ. μετά από κλήση): ξεκινά πάλι από την αρχή.
          if (++fails >= 3 || e.message === 'recognition stuck') {
            this.#detect.close?.();
            try { await this.load(() => {}); fails = 0; } catch (err) { console.error('vision reload', err); }
          }
        }
      }
      await new Promise((r) => setTimeout(r, this.wanted() ? 6 : 100));
    }
  }

  stop() { this.#running = false; }
}
