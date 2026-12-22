// Εκφωνητής με τη φωνή του κινητού στη γλώσσα του παιχνιδιού. Αν δεν υπάρχει τέτοια φωνή, μένει σιωπηλός.
import { lang } from './lang.js';

const synth = globalThis.speechSynthesis;
let voice = null, on = true;
try { on = localStorage.voice !== 'off'; } catch { /* ιδιωτική περιήγηση */ }

const rank = (v) => 2 * /premium|enhanced|natural/i.test(v.name) + /samantha|daniel|google/i.test(v.name); // το iPhone έχει και αστείες αγγλικές φωνές
function find() { voice = synth?.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang)).sort((a, b) => rank(b) - rank(a))[0] ?? voice; }
find();
synth?.addEventListener?.('voiceschanged', find);

export const voiceOn = () => on;
export function setVoice(value) { on = value; if (!on) synth?.cancel(); try { localStorage.voice = on ? 'on' : 'off'; } catch { /* ιδιωτική περιήγηση */ } }

// Το iPhone θέλει την πρώτη ομιλία μέσα σε πάτημα κουμπιού.
let warmed = false;
export function warmVoice() {
  if (warmed || !synth) return;
  warmed = true;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
  find();
}

// now: διακόπτει ό,τι λέει. Αλλιώς, αν μιλάει ήδη, δεν στοιβάζει ατάκες που θα ακούγονταν αργά.
export function say(text, now = false) {
  if (!on || !voice || !synth) return;
  if (now) synth.cancel(); else if (synth.speaking || synth.pending) return;
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice, lang: voice.lang, rate: 1.12, pitch: 0.75, volume: 1 });
  synth.speak(u);
}
