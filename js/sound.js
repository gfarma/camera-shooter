// Όλοι οι ήχοι φτιάχνονται επιτόπου, χωρίς αρχεία.
let ctx, out, noise;

export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume();
}

function env(node, at, gain, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  node.connect(g).connect(out);
}

function burst(delay, dur, gain, from, to, type = 'lowpass') {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noise; f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f); env(f, t, gain, dur);
  s.start(t, Math.random()); s.stop(t + dur);
}

function tone(delay, dur, gain, from, to = from, type = 'sine') {
  const t = ctx.currentTime + delay, o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(o, t, gain, dur);
  o.start(t); o.stop(t + dur);
}

const SOUNDS = {
  pistol() { burst(0, 0.22, 0.9, 6500, 350); tone(0, 0.12, 0.8, 190, 55); burst(0.02, 0.5, 0.12, 1200, 200); },
  rifle() { burst(0, 0.16, 0.8, 8000, 500); tone(0, 0.09, 0.9, 150, 50); burst(0.02, 0.35, 0.1, 1500, 250); },
  shotgun() { burst(0, 0.4, 1.3, 4200, 160); tone(0, 0.22, 1.2, 120, 38); burst(0.03, 0.8, 0.2, 900, 120); burst(0.42, 0.06, 0.6, 1700, 900, 'bandpass'); burst(0.58, 0.07, 0.7, 2400, 1100, 'bandpass'); },
  sniper() { burst(0, 0.3, 1.4, 9000, 220); tone(0, 0.2, 1.1, 170, 36); burst(0.05, 1.5, 0.28, 1400, 90); burst(0.62, 0.05, 0.5, 3400, 1800, 'bandpass'); burst(0.8, 0.05, 0.5, 2600, 1300, 'bandpass'); burst(1.02, 0.06, 0.6, 3000, 1500, 'bandpass'); },
  zoom() { burst(0, 0.03, 0.25, 4200, 3000, 'bandpass'); },
  empty() { burst(0, 0.03, 0.4, 3500, 2500, 'highpass'); },
  reload() { burst(0, 0.05, 0.5, 2500, 1200, 'bandpass'); burst(0.9, 0.06, 0.6, 1800, 900, 'bandpass'); burst(1.6, 0.05, 0.6, 3200, 1500, 'bandpass'); burst(1.72, 0.05, 0.6, 2600, 1300, 'bandpass'); },
  hit() { tone(0, 0.06, 0.35, 1500, 1200, 'square'); },
  head() { tone(0, 0.07, 0.35, 1900, 1900, 'square'); tone(0.07, 0.12, 0.35, 2500, 2500, 'square'); },
  kill() { tone(0, 0.1, 0.4, 660, 660, 'triangle'); tone(0.1, 0.1, 0.4, 880, 880, 'triangle'); tone(0.2, 0.28, 0.4, 1320, 1320, 'triangle'); },
  hurt() { tone(0, 0.18, 0.9, 130, 45); burst(0, 0.1, 0.5, 900, 200); },
  die() { tone(0, 0.7, 0.6, 320, 60, 'sawtooth'); },
  pin() { tone(0, 0.09, 0.25, 3200, 2600, 'triangle'); burst(0.02, 0.05, 0.4, 5000, 3000, 'highpass'); },
  beep() { tone(0, 0.07, 0.35, 1050, 1050, 'square'); },
  boom() { burst(0, 1.6, 1.4, 2400, 60); tone(0, 0.9, 1.3, 95, 28); },
  go() { tone(0, 0.45, 0.4, 1050, 1050, 'square'); },
  spawn() { tone(0, 0.25, 0.4, 440, 880, 'triangle'); },
};

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]();
}
