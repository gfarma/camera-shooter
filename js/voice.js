// Εκφωνητής με την ελληνική φωνή του κινητού. Αν δεν υπάρχει ελληνική φωνή, μένει σιωπηλός.
const synth = globalThis.speechSynthesis;
let voice = null, on = true;
try { on = localStorage.voice !== 'off'; } catch { /* ιδιωτική περιήγηση */ }

function find() { voice = synth?.getVoices().filter((v) => v.lang.toLowerCase().startsWith('el')).sort((a, b) => /premium|enhanced|natural/i.test(b.name) - /premium|enhanced|natural/i.test(a.name))[0] ?? voice; }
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
