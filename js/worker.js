import '../vendor/jsQR.js';
import { Detector } from './detector.js';

const detector = new Detector();
self.onmessage = async ({ data: m }) => {
  try {
    if (m.t === 'load') {
      await detector.load('module_internal', (p) => self.postMessage({ t: 'progress', p }));
      self.postMessage({ t: 'loaded' });
      setTimeout(() => detector.warmCutter(), 600);
    } else if (m.cut) {
      self.postMessage({ t: 'people', people: [], mask: detector.silhouette(m.img) });
    } else {
      const code = m.codes ? self.jsQR(m.img.data, m.img.width, m.img.height, { inversionAttempts: 'dontInvert' })?.data : undefined;
      self.postMessage({ t: 'people', people: detector.detect(m.img, m.all), code });
    }
  } catch (e) {
    self.postMessage({ t: 'error', message: String(e?.message ?? e) });
  }
};
