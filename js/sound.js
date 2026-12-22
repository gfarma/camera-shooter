// Ήχοι από αληθινές εγγραφές (βλ. CREDITS.md), έτοιμοι στη μνήμη ώστε να παίζουν τη στιγμή που πατάς.
const VARIANTS = { pistol: 2, rifle: 2, shotgun: 2, sniper: 2 };
const NAMES = ['rifle-reload', 'shotgun-reload', 'sniper-reload', 'empty', 'swap', 'pin', 'throw', 'boom', 'boom-far', 'hurt', 'hit', 'head', 'kill', 'die', 'spawn', 'beep', 'go', 'shutter', 'zoom', 'heart', 'claw', 'infected', 'took', 'denied', 'draw',
  ...Object.entries(VARIANTS).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => n + (i + 1)))];
const LEVEL = { hit: 0.8, head: 0.9, beep: 0.6, zoom: 0.6, swap: 0.7, 'boom-far': 0.9, spawn: 0.7 };
const NATURAL = new Set([...Object.keys(VARIANTS), 'boom', 'boom-far', 'hurt', 'throw', 'empty']); // λίγο διαφορετικός τόνος κάθε φορά

let ctx, out;
const files = new Map(), clips = new Map(), playing = new Map();
for (const n of NAMES) files.set(n, fetch(`snd/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${n} ${r.status}`)))).catch((e) => { console.warn('sound', e); return null; }));

export function unlock() {
  if (!ctx) {
    // Στο iPhone αλλιώς ο ήχος κόβεται όταν ο διακόπτης είναι στο αθόρυβο.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* παλιό Safari */ }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const limit = ctx.createDynamicsCompressor(), gain = ctx.createGain();
    Object.assign(limit.threshold, { value: -7 }); Object.assign(limit.ratio, { value: 9 }); Object.assign(limit.attack, { value: 0.001 }); Object.assign(limit.release, { value: 0.12 });
    gain.gain.value = 1.35; // δυνατά, ο περιοριστής κρατά τις κορυφές
    out = gain; gain.connect(limit); limit.connect(ctx.destination);
    for (const [name, file] of files) file.then((data) => data && new Promise((ok, no) => ctx.decodeAudioData(data, ok, no))).then((buffer) => buffer && clips.set(name, { buffer, from: start(buffer) })).catch((e) => console.warn('decode', name, e));
  }
  if (ctx.state !== 'running') ctx.resume();
}

// Το mp3 έχει λίγη σιωπή στην αρχή, που θα ακουγόταν ως καθυστέρηση.
function start(buffer) {
  const d = buffer.getChannelData(0), max = Math.min(d.length, buffer.sampleRate * 0.12);
  for (let i = 0; i < max; i++) if (Math.abs(d[i]) > 0.02) return Math.max(0, i / buffer.sampleRate - 0.002);
  return 0;
}

export function play(name, delay = 0) {
  if (ctx?.state !== 'running') return;
  const k = VARIANTS[name], clip = clips.get(k ? name + (1 + Math.floor(Math.random() * k)) : name);
  if (!clip) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = clip.buffer;
  if (NATURAL.has(name)) src.playbackRate.value = 0.96 + Math.random() * 0.08;
  g.gain.value = LEVEL[name] ?? 1;
  src.connect(g).connect(out);
  src.start(ctx.currentTime + delay, clip.from);
  playing.set(name, { src, g });
}

// Κόβει ήχο που δεν ισχύει πια, π.χ. γέμισμα που ακυρώθηκε.
export function hush(name) {
  const p = playing.get(name);
  if (!p) return;
  p.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
  p.src.stop(ctx.currentTime + 0.15);
  playing.delete(name);
}
