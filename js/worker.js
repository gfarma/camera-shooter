import '../vendor/jsQR.js';
import { Detector } from './detector.js';

// Το MediaPipe σβήνει το ModuleFactory μετά από κάθε μοντέλο, και το import δεν ξανατρέχει αρχείο που έχει ήδη φορτώσει.
// Χωρίς αυτό το δεύτερο μοντέλο αποτυγχάνει και η αναγνώριση καταλήγει στην κύρια σελίδα, όπου παγώνει την εικόνα.
self.import = async (url) => { self.ModuleFactory = (await import(url)).default; };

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
      const people = detector.detect(m.img, m.all);
      self.postMessage({ t: 'people', people, light: people.light, code });
    }
  } catch (e) {
    self.postMessage({ t: 'error', message: String(e?.message ?? e) });
  }
};
