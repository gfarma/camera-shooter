// Παίρνει εικόνες από την κάμερα, τις δίνει στην αναγνώριση και λέει τι βρίσκεται στο στόχαστρο.
// Όλα τρέχουν μέσα στο κινητό. Καμία εικόνα δεν φεύγει από εδώ.
import { targetsFrom, aimAt, Memory } from './vision-math.js';

export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NoCameraApi' });
  const want = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  for (let tries = 0; ; tries++) {
    try { video.srcObject = await navigator.mediaDevices.getUserMedia({ audio: false, video: tries < 2 ? want : { facingMode: 'environment' } }); break; } catch (e) {
      if (tries === 2 || ['NotAllowedError', 'NotFoundError'].includes(e.name)) throw Object.assign(e, { camera: true });
      await new Promise((r) => setTimeout(r, 800)); // μόλις σκάναρες το QR, η εφαρμογή της κάμερας μπορεί να την κρατά ακόμα
    }
  }
  try { await video.play(); } catch (e) { console.warn('camera play', e); } // ξεκινά και μόνη της, αλλιώς τη σηκώνει το keepCamera
}

// Στο iPhone η κάμερα μπορεί να μείνει μαύρη μετά από κλήση, screenshot ή αλλαγή εφαρμογής.
// Πρώτα ξαναπατά play, και αν δεν φτάνει την ανοίγει από την αρχή.
let reviving = 0;
export async function reviveCamera(video) {
  if (document.visibilityState !== 'visible' || performance.now() - reviving < 4000) return;
  reviving = performance.now();
  const before = video.currentTime, track = video.srcObject?.getVideoTracks()[0];
  try { await video.play(); } catch { /* θα την ανοίξουμε ξανά */ }
  await new Promise((r) => setTimeout(r, 700));
  if (track?.readyState === 'live' && !track.muted && video.currentTime !== before && !isBlack(video)) return;
  video.srcObject?.getTracks().forEach((t) => t.stop());
  try { await openCamera(video); } catch (e) { console.warn('camera reopen', e); }
}

const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function isBlack(video) {
  probe.canvas.width = probe.canvas.height = 16;
  probe.drawImage(video, 0, 0, 16, 16);
  return !probe.getImageData(0, 0, 16, 16).data.some((x, i) => i % 4 !== 3 && x > 6);
}

export function keepCamera(video) {
  let time = -1, stuck = 0;
  const back = () => { if (document.visibilityState === 'visible') setTimeout(() => { if (video.paused || video.srcObject?.getVideoTracks()[0]?.readyState !== 'live' || isBlack(video)) reviveCamera(video); }, 400); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
  setInterval(() => {
    if (document.visibilityState !== 'visible') { stuck = 0; return; }
    stuck = video.currentTime === time || isBlack(video) ? stuck + 1 : 0;
    time = video.currentTime;
    if (stuck >= 3) { stuck = -8; reviveCamera(video); } // 3 δευτερόλεπτα χωρίς εικόνα. Μετά αφήνει χρόνο, μήπως απλά είναι στην τσέπη.
  }, 1000);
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
        const detect = (img, all, codes, cut) => new Promise((yes, not) => {
          const t = setTimeout(() => not(new Error('recognition stuck')), stuckAfter(frames++));
          reply = { yes: (p) => { clearTimeout(t); yes(p); }, no: (e) => { clearTimeout(t); not(e); } };
          w.postMessage({ t: 'frame', img, all, codes, cut }, [img.data.buffer]);
        });
        detect.close = () => w.terminate();
        ok(detect);
      } else if (m.t === 'people') reply?.yes(m);
      else if (reply) reply.no(new Error(m.message));
      else fail(m.message);
    };
    w.postMessage({ t: 'load' });
  });
}

async function onPage(onProgress) {
  await import('../vendor/jsQR.js');
  const { Detector } = await import('./detector.js');
  const d = new Detector();
  await d.load('internal', onProgress);
  setTimeout(() => d.warmCutter(), 600);
  return async (img, all, codes, cut) => {
    if (cut) return { people: [], mask: d.silhouette(img) };
    const people = d.detect(img, all);
    return { people, light: people.light, code: codes ? globalThis.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data : undefined };
  };
}

const SLACK = 0.01; // μικρή βοήθεια στο σημάδι, ως μέρος της μεγάλης πλευράς

export class Vision {
  #video; #ctx; #detect = null; #running = false; #far = 0; #turn = 0; #round = 0; #cost = 30; #wake = null; #jobs = []; #memory = new Memory(); #last = null; #best = Infinity; #seenAt = 0;

  constructor(video) {
    this.#video = video;
    this.#ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    this.roster = () => [];
    this.onPass = () => {};
    this.wide = () => 0;      // κάθε πόσες εικόνες κοιτά ολόκληρη την οθόνη (0 ποτέ), για όσους είναι εκτός και πρέπει να κρυφτούν
    this.zoom = 1;
    this.codes = false;       // ψάχνει και για σταθμούς QR
    this.scan = false;        // στο σκανάρισμα κοιτά όλη την εικόνα
    this.wanted = () => true; // ψευδές όταν δεν χρειάζεται, για να μη ζεσταίνεται το κινητό
  }

  get last() { return this.#last; }

  async load(onProgress) {
    try { this.#detect = await inWorker(onProgress); } catch (e) {
      console.warn('worker unavailable, running on page', e);
      this.#detect = await onPage(onProgress);
    }
  }

  // ---------- Καρέ ----------
  #square(part) {
    const { videoWidth: W, videoHeight: H } = this.#video;
    const s = Math.min(Math.max(W, H) * part, W, H);
    return { x: (W - s) / 2, y: (H - s) / 2, w: s, h: s, cw: 384, ch: 384 };
  }

  #whole() {
    const { videoWidth: W, videoHeight: H, clientWidth: cw, clientHeight: ch } = this.#video;
    const k = Math.min(W / (cw || W), H / (ch || H)); // ό,τι φαίνεται στην οθόνη (object-fit: cover)
    const w = Math.min(W, (cw || W) * k), h = Math.min(H, (ch || H) * k), f = 512 / Math.max(w, h);
    return { x: (W - w) / 2, y: (H - h) / 2, w, h, cw: Math.round(w * f), ch: Math.round(h * f) };
  }

  // Πρώτα κοντινό καρέ γύρω από το στόχαστρο, μετά ένα πιο στενό για μακρινούς. Με διόπτρα αρχίζει από το στενό.
  #near() { return (this.zoom > 1 ? [0.15, 0.4] : [0.4, 0.2]).map((p) => this.#square(p)); }

  // Απλά pixel και όχι ImageBitmap: το δεύτερο σταματά να δουλεύει όταν τελειώσει η μνήμη γραφικών.
  #grab(c) {
    const cv = this.#ctx.canvas;
    if (cv.width !== c.cw) cv.width = c.cw;
    if (cv.height !== c.ch) cv.height = c.ch;
    this.#ctx.drawImage(this.#video, c.x, c.y, c.w, c.h, 0, 0, c.cw, c.ch);
    return { c, img: this.#ctx.getImageData(0, 0, c.cw, c.ch) };
  }

  // ---------- Αναγνώριση ----------
  async #examine(shots, all, at, codes = false, zoom = this.zoom) {
    const { videoWidth: W, videoHeight: H } = this.#video, longSide = Math.max(W, H), aim = { x: W / 2, y: H / 2 }, slack = (longSide * SLACK) / zoom; // στη διόπτρα όλα φαίνονται μεγαλύτερα, άρα και η βοήθεια μικραίνει
    const targets = [];
    let aimed = null, code, light = 1;
    for (const { c, img } of shots) {
      const seen = await this.#detect(img, all, codes);
      code ??= seen.code; light = seen.light;
      const found = this.#memory.apply(targetsFrom(seen.people, c, longSide, this.roster()), at);
      targets.push(...found);
      const a = aimAt(found, aim, slack);
      if (a && (!aimed || (!aimed.id && a.id) || (!aimed.posed && a.posed && a.id === aimed.id))) aimed = a;
      if (aimed?.id && aimed.posed && !all) break; // χωρίς αρθρώσεις κοιτά και το άλλο καρέ, για να μη χαθεί headshot
    }
    return { at, targets, aimed, code, light, aim, longSide, ms: performance.now() - at };
  }

  // Κρατά την εικόνα τώρα και απαντά μόλις την εξετάσει. all: όλοι όσοι φαίνονται, αλλιώς όποιος είναι στο στόχαστρο.
  // prev: η αμέσως προηγούμενη εικόνα, γιατί το πάτημα του κουμπιού κουνάει το κινητό.
  look(all = false) {
    const waiting = !all && this.#jobs.find((j) => !j.all);
    if (waiting) return waiting.promise; // στη ριπή, όσες βολές προλάβουν μοιράζονται την ίδια εικόνα
    const at = performance.now();
    const job = { all, at, zoom: this.zoom, shots: (all ? [this.#whole(), this.#square(0.4)] : this.#near()).map((c) => this.#grab(c)) };
    const prev = this.#last && at - this.#last.at < 300 ? this.#last : null;
    job.promise = new Promise((ok, no) => { job.ok = (now) => ok({ now, prev }); job.no = no; });
    this.#jobs.push(job); this.#wake?.();
    return job.promise;
  }

  // Κόβει τη σιλουέτα του παίκτη που είναι στο κέντρο: { still, mask, crop } ή null.
  cutout() {
    const c = this.#near()[0], shot = this.#grab(c), still = document.createElement('canvas');
    still.width = c.cw; still.height = c.ch; still.getContext('2d').putImageData(shot.img, 0, 0);
    return new Promise((ok) => this.#jobs.push({ all: true, cut: shot.img, ok: (mask) => ok(mask && { still, mask, crop: c }), no: () => ok(null) }));
  }

  async #idle() {
    const at = performance.now();
    const every = this.scan ? 1 : this.wide(), wide = every > 0 && ++this.#round % every === 0;
    const c = wide ? this.#whole() : this.#near()[this.#far];
    const pass = await this.#examine([this.#grab(c)], wide && !this.scan ? 'big' : wide, at, this.codes && ++this.#turn % 3 === 0);
    pass.wide = wide;
    if (wide && every > 1) { pass.aside = true; if (pass.targets.length) this.#seenAt = at; this.onPass(pass); return; } // μόνο για την εξαφάνιση, το σημάδι το κρίνουν τα κοντινά καρέ
    if (!pass.aimed?.id) this.#far = 1 - this.#far; // δεν βρήκε παίκτη, δοκιμάζει την άλλη απόσταση
    this.#last = pass;
    if (!wide || this.scan) this.#cost += (pass.ms - this.#cost) * 0.2; // η ολόκληρη εικόνα αργεί πάντα περισσότερο, δεν σημαίνει ότι ζεστάθηκε
    if (pass.targets.length) this.#seenAt = at;
    this.#best = Math.min(this.#best * 1.0005, this.#cost); // ο καλύτερος χρόνος αυτού του κινητού, όσο ήταν κρύο
    this.onPass(pass);
  }

  async start() {
    if (this.#running || !this.#detect) return;
    this.#running = true;
    let last = -1, fails = 0;
    while (this.#running) {
      const v = this.#video, job = this.#jobs.shift(), fresh = v.readyState >= 2 && v.videoWidth && v.currentTime !== last;
      if (job || (this.wanted() && fresh)) {
        try {
          if (job?.cut) job.ok((await this.#detect(job.cut, false, false, true)).mask);
          else if (job) job.ok(await this.#examine(job.shots, job.all, job.at, false, job.zoom));
          else { last = v.currentTime; await this.#idle(); }
          fails = 0;
        } catch (e) {
          job?.no(e);
          console.warn('vision pass', e);
          await new Promise((r) => setTimeout(r, 300));
          // Κόλλησε ή χάθηκε η κάρτα γραφικών (π.χ. μετά από κλήση): ξεκινά πάλι από την αρχή.
          if (++fails >= 3 || e.message === 'recognition stuck') {
            this.#detect.close?.();
            try { await this.load(() => {}); fails = 0; } catch (err) { console.error('vision reload', err); }
          }
        }
      }
      // Αν έγινε πολύ πιο αργή από την αρχή, το κινητό ζεστάθηκε: ξεκουράζεται διπλάσια πριν το κόψει μόνο του. Όταν δεν φαίνεται κανείς, κοιτά πιο αραιά.
      const hot = this.#cost > this.#best * 1.6, empty = !this.scan && performance.now() - this.#seenAt > 3000, rest = Math.min(hot ? 160 : 70, this.#cost * (hot ? 1.1 : 0.55));
      // Ανάσα ανάλογη με το πόσο κράτησε: η αναγνώριση μοιράζεται την κάρτα γραφικών με την εικόνα. Οι βολές δεν περιμένουν.
      await this.#rest(this.wanted() ? Math.max(empty ? 90 : 8, rest) : 60);
    }
  }

  #rest(ms) { return new Promise((r) => { if (this.#jobs.length) { r(); return; } const t = setTimeout(r, ms); this.#wake = () => { clearTimeout(t); r(); }; }); }

  stop() { this.#running = false; }
}
