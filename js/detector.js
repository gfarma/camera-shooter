// Το βαρύ κομμάτι της αναγνώρισης. Τρέχει σε worker, ή στην κύρια σελίδα αν ο browser δεν το υποστηρίζει.
import { torsoColors } from './vision-math.js';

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
  #pose;

  // kind: 'module_internal' για module worker, 'internal' για την κύρια σελίδα.
  async load(kind, onProgress) {
    const { PoseLandmarker } = await import('../vendor/vision_bundle.mjs');
    const total = 13793942 + 5777746; // wasm + μοντέλο
    let got = 0;
    const count = (n) => { got += n; onProgress(Math.min(1, got / total)); };
    const [wasm, model] = await Promise.all([
      fetchWithProgress(at(`vendor/wasm/vision_wasm_${kind}.wasm`), 'application/wasm', count),
      fetchWithProgress(at('models/pose_landmarker_lite.task'), 'application/octet-stream', count),
    ]);
    const fileset = { wasmLoaderPath: at(`vendor/wasm/vision_wasm_${kind}.js`), wasmBinaryPath: URL.createObjectURL(wasm) };
    const make = async (delegate) => {
      this.#pose = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: new Uint8Array(await model.arrayBuffer()), delegate },
        runningMode: 'IMAGE', numPoses: 3, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5,
      });
      this.#pose.detect(new ImageData(new Uint8ClampedArray(384 * 384 * 4).fill(255), 384, 384)); // η πρώτη εκτέλεση είναι αργή, ας γίνει πριν αρχίσει το παιχνίδι
    };
    try { await make('GPU'); } catch (e) { console.warn('GPU delegate failed, using CPU', e); await make('CPU'); }
  }

  // Σημεία σώματος (0 έως 1 μέσα στην εικόνα) και χρώματα κορμού για κάθε άνθρωπο. img: ImageData.
  detect(img) {
    const res = this.#pose.detect(img);
    const toPx = (p) => ({ x: p.x * img.width, y: p.y * img.height });
    const people = res.landmarks.map((lm) => ({
      pts: lm.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility })),
      colors: torsoColors(img, [lm[11], lm[12], lm[24], lm[23]], toPx),
    }));
    res.close?.();
    return people;
  }
}
