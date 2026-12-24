// Το βαρύ κομμάτι της αναγνώρισης. Τρέχει σε worker, ή στην κύρια σελίδα αν ο browser δεν το υποστηρίζει.
import { torsoColors, boxQuad, brightness, relight } from './vision-math.js';

async function fetchWithProgress(url, type, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const chunks = [];
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks, { type });
}

const at = (p) => new URL(`../${p}`, import.meta.url).href;

export class Detector {
  #pose; #finder; #cutter = null; #makeCutter;

  // kind: 'module_internal' για module worker, 'internal' για την κύρια σελίδα.
  async load(kind, onProgress) {
    const { PoseLandmarker, ObjectDetector } = await import('../vendor/vision_bundle.mjs');
    const total = 13793942 + 5777746 + 7254339; // wasm + μοντέλα
    let got = 0;
    const count = (n) => { got += n; onProgress(Math.min(1, got / total)); };
    const [wasm, model, people] = await Promise.all([
      fetchWithProgress(at(`vendor/wasm/vision_wasm_${kind}.wasm`), 'application/wasm', count),
      fetchWithProgress(at('models/pose_landmarker_lite.task'), 'application/octet-stream', count),
      fetchWithProgress(at('models/efficientdet_lite0.tflite'), 'application/octet-stream', count),
    ]);
    const fileset = { wasmLoaderPath: at(`vendor/wasm/vision_wasm_${kind}.js`), wasmBinaryPath: URL.createObjectURL(wasm) };
    const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
    // Στην κάρτα γραφικών ο εντοπισμός ανθρώπων κόβει καρέ από την εικόνα. Στον worker η CPU δεν ενοχλεί κανέναν, στην κύρια σελίδα θα την πάγωνε.
    const finderOn = kind === 'module_internal' ? 'CPU' : null;
    const make = async (delegate) => {
      this.#finder = await ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: await bytes(people), delegate: finderOn ?? delegate },
        runningMode: 'IMAGE', scoreThreshold: 0.3, maxResults: 8, categoryAllowlist: ['person'],
      });
      this.#pose = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: await bytes(model), delegate },
        runningMode: 'IMAGE', numPoses: 3, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5,
      });
      // Η πρώτη εκτέλεση είναι αργή, ας γίνει πριν αρχίσει το παιχνίδι.
      const blank = new ImageData(new Uint8ClampedArray(384 * 384 * 4).fill(255), 384, 384);
      this.#finder.detect(blank); this.#pose.detect(blank);
    };
    // Δεύτερο, πιο ακριβό αντίγραφο που δίνει και σιλουέτα. Φτιάχνεται μετά, και τρέχει μόνο τη στιγμή του kill.
    this.#makeCutter = async () => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: await bytes(model), delegate: 'GPU' }, runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true,
    });
    try { await make('GPU'); } catch (e) { console.warn('GPU delegate failed, using CPU', e); await make('CPU'); }
  }

  async warmCutter() {
    try { this.#cutter = await this.#makeCutter(); this.#cutter.detect(new ImageData(new Uint8ClampedArray(384 * 384 * 4).fill(255), 384, 384)).close?.(); } catch (e) { console.warn('no silhouettes', e); this.#cutter = null; }
  }
  silhouette(img) {
    if (!this.#cutter) return null;
    const res = this.#cutter.detect(img), m = res.segmentationMasks?.[0];
    const out = m ? { width: m.width, height: m.height, data: new Uint8Array(m.getAsUint8Array()) } : null;
    res.close?.();
    return out;
  }

  #poses(img) {
    const res = this.#pose.detect(img);
    const list = res.landmarks.map((lm) => lm.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility })));
    res.close?.();
    return list;
  }

  // Βρίσκει πρώτα ολόκληρους ανθρώπους (αντέχει πλάτη, σκύψιμο, σκοτάδι) και μετά τις αρθρώσεις για κεφάλι και κορμό.
  // all: αρθρώσεις για όλους, 'big' για τους δύο πιο μεγάλους έναν έναν. Αλλιώς μόνο για όποιον είναι στο κέντρο, που είναι και πιο ακριβές.
  detect(img, all) {
    const { width: W, height: H } = img;
    const people = this.#finder.detect(img).detections.map(({ boundingBox: b }) => ({ box: { x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H }, pts: null }));
    if (all === true || !people.length) {
      for (const pts of this.#poses(img)) {
        const c = center(pts), p = people.find((o) => !o.pts && inside(o.box, c));
        if (p) p.pts = pts; else people.push({ box: null, pts });
      }
    } else {
      const aim = { x: 0.5, y: 0.5 };
      const picked = all === 'big' ? [...people].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h).slice(0, 2) : people.filter((o) => inside(o.box, aim, 0.04)).sort((a, b) => off(a.box) - off(b.box)).slice(0, 1);
      for (const p of picked) {
        const cut = crop(img, p.box);
        const pts = this.#poses(cut.img).map((l) => l.map((q) => ({ ...q, x: (cut.x + q.x * cut.img.width) / W, y: (cut.y + q.y * cut.img.height) / H })));
        p.pts = pts.filter((l) => inside(p.box, center(l))).sort((a, b) => Math.abs(center(a).x - p.box.x - p.box.w / 2) - Math.abs(center(b).x - p.box.x - p.box.w / 2))[0] ?? null;
      }
    }
    const light = brightness(img);
    for (const p of people) {
      const px = (q) => ({ x: q.x * W, y: q.y * H });
      p.colors = torsoColors(img, (p.pts ? [p.pts[11], p.pts[12], p.pts[24], p.pts[23]] : boxQuad(p.box)).map(px));
      if (p.colors.length < 50 && p.box) p.colors = torsoColors(img, boxQuad(p.box).map(px)); // κορμός σχεδόν εκτός εικόνας
      p.colors = relight(p.colors, light);
    }
    return Object.assign(people.filter((p) => p.colors.length >= 50), { light });
  }
}

const center = (l) => ({ x: (l[11].x + l[12].x + l[23].x + l[24].x) / 4, y: (l[11].y + l[12].y + l[23].y + l[24].y) / 4 });
const inside = (b, p, pad = 0) => p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad;
const off = (b) => Math.abs(b.x + b.w / 2 - 0.5);

// Ο άνθρωπος με λίγο χώρο γύρω του, ως ξεχωριστή εικόνα.
function crop(img, b) {
  const pad = 0.15 * Math.max(b.w * img.width, b.h * img.height);
  const x = Math.max(0, Math.floor(b.x * img.width - pad)), y = Math.max(0, Math.floor(b.y * img.height - pad));
  const w = Math.min(img.width - x, Math.ceil(b.w * img.width + 2 * pad)), h = Math.min(img.height - y, Math.ceil(b.h * img.height + 2 * pad));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) data.set(img.data.subarray(((y + j) * img.width + x) * 4, ((y + j) * img.width + x + w) * 4), j * w * 4);
  return { img: new ImageData(data, w, h), x, y };
}
