import { Detector } from './detector.js';

const detector = new Detector();
self.onmessage = async ({ data: m }) => {
  try {
    if (m.t === 'load') {
      await detector.load('module_internal', (p) => self.postMessage({ t: 'progress', p }));
      self.postMessage({ t: 'loaded' });
    } else {
      self.postMessage({ t: 'people', people: detector.detect(m.img, m.all) });
    }
  } catch (e) {
    self.postMessage({ t: 'error', message: String(e?.message ?? e) });
  }
};
