// Ήχοι από αληθινές εγγραφές (βλ. CREDITS.md), έτοιμοι στη μνήμη ώστε να παίζουν τη στιγμή που πατάς.
const VARIANTS = { pistol: 2, rifle: 2, shotgun: 2, sniper: 2, knife: 2, impact: 4, ricochet: 3 };
// Φτιάχνονται επιτόπου, δεν είναι εγγραφές.
const MADE = { impact: makeImpact, ricochet: makeRicochet };
const NAMES = ['rifle-reload', 'shotgun-reload', 'sniper-reload', 'empty', 'swap', 'pin', 'throw', 'boom', 'boom-far', 'hurt', 'hit', 'head', 'kill', 'die', 'spawn', 'beep', 'go', 'shutter', 'zoom', 'heart', 'claw', 'infected', 'took', 'denied', 'draw', 'stab', 'unsheathe',
  ...Object.entries(VARIANTS).filter(([n]) => !MADE[n]).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => n + (i + 1)))];
const LEVEL = { hit: 0.8, head: 0.9, beep: 0.6, zoom: 0.6, swap: 0.7, 'boom-far': 0.9, spawn: 0.7, impact: 0.75, ricochet: 0.3 };
const NATURAL = new Set([...Object.keys(VARIANTS), 'boom', 'boom-far', 'hurt', 'throw', 'empty']); // λίγο διαφορετικός τόνος κάθε φορά

let ctx, out;
const files = new Map(), clips = new Map(), playing = new Map();
for (const n of NAMES) files.set(n, fetch(`snd/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${n} ${r.status}`)))).catch((e) => { console.warn('sound', e); return null; }));

export function unlock() {
  if (!ctx) {
    // Στο iPhone αλλιώς ο ήχος κόβεται όταν ο διακόπτης είναι στο αθόρυβο.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* παλιό Safari */ }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return; // χωρίς ήχο, το παιχνίδι συνεχίζει
    ctx = new Audio({ latencyHint: 'interactive' });
    const limit = ctx.createDynamicsCompressor(), gain = ctx.createGain();
    Object.assign(limit.threshold, { value: -7 }); Object.assign(limit.ratio, { value: 9 }); Object.assign(limit.attack, { value: 0.001 }); Object.assign(limit.release, { value: 0.12 });
    gain.gain.value = 1.35; // δυνατά, ο περιοριστής κρατά τις κορυφές
    out = gain; gain.connect(limit); limit.connect(ctx.destination);
    for (const [name, make] of Object.entries(MADE)) for (let i = 1; i <= VARIANTS[name]; i++) clips.set(name + i, { buffer: make(ctx), from: 0 });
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

// Βόμβος από έλικες, πιο δυνατός όσο πλησιάζουν (0 έως 1). Φτιάχνεται επιτόπου ώστε να επαναλαμβάνεται χωρίς κενό.
let buzz = null;
export function hum(level) {
  if (ctx?.state !== 'running') return;
  if (!buzz) {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
    for (const [f, a] of [[93, 1], [97, 0.9], [186.5, 0.55], [194, 0.5], [281, 0.35], [388.5, 0.22], [776, 0.1]]) for (let i = 0; i < d.length; i++) { const t = i / ctx.sampleRate; d[i] += a * 0.16 * (((t * f) % 1) * 2 - 1) * (1 + 0.25 * Math.sin(2 * Math.PI * t * 3.5)); }
    const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = b; src.loop = true; low.type = 'lowpass'; low.frequency.value = 1500; g.gain.value = 0;
    src.connect(low).connect(g).connect(out); src.start();
    buzz = g;
  }
  buzz.gain.setTargetAtTime(level * level * 0.55, ctx.currentTime, 0.15);
}

// Κόβει ήχο που δεν ισχύει πια, π.χ. γέμισμα που ακυρώθηκε.
export function hush(name) {
  const p = playing.get(name);
  if (!p) return;
  p.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
  p.src.stop(ctx.currentTime + 0.15);
  playing.delete(name);
}

function render(ctx, seconds, fill) {
  const rate = ctx.sampleRate, b = ctx.createBuffer(1, Math.round(rate * seconds), rate), d = b.getChannelData(0);
  fill(d, rate);
  let top = 0; for (const x of d) top = Math.max(top, Math.abs(x));
  for (let i = 0; i < d.length; i++) d[i] *= 0.8 / (top || 1);
  return b;
}
// Σφαίρα σε τοίχο: ξερό σκάσιμο, υπόκωφος χτύπος και κομματάκια σοβά που πέφτουν.
function makeImpact(ctx) {
  return render(ctx, 0.75, (d, rate) => {
    const deep = 95 + Math.random() * 50; let low = 0;
    for (let i = 0; i < rate * 0.22; i++) { const t = i / rate, n = Math.random() * 2 - 1; low += (n - low) * 0.32; d[i] += n * Math.exp(-t * 260) * 0.9 + low * Math.exp(-t * 42) * 1.1 + Math.sin(6.283 * deep * t) * Math.exp(-t * 30) * 0.5; }
    for (let k = 0; k < 11; k++) {
      const at = Math.floor((0.07 + 0.55 * Math.random() ** 1.4) * rate), f = 1500 + Math.random() * 3200, a = 0.05 + Math.random() * 0.13;
      for (let i = 0; i < rate * 0.02 && at + i < d.length; i++) { const t = i / rate; d[at + i] += a * Math.exp(-t * 330) * (Math.sin(6.283 * f * t) + (Math.random() - 0.5)); }
    }
  });
}
// Εξοστρακισμός: τόνος που πέφτει καθώς η σφαίρα απομακρύνεται.
function makeRicochet(ctx) {
  return render(ctx, 0.7, (d, rate) => {
    const from = 2600 + Math.random() * 1400; let a = 0;
    for (let i = 0; i < d.length; i++) { const t = i / rate; a += (6.283 * from * (0.32 + 0.68 * Math.exp(-t * 3.2)) * (1 + 0.012 * Math.sin(t * 230))) / rate; d[i] = (Math.sin(a) + 0.35 * Math.sin(a * 2.01) + 0.25 * (Math.random() - 0.5)) * Math.min(1, t * 250) * Math.exp(-t * 6.5); }
  });
}
