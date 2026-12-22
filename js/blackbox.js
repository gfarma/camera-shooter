// Λειτουργία δοκιμής: κρατά στο κινητό τις βολές που χάθηκαν και γιατί, για να βελτιωθεί η αναγνώριση. Τίποτα δεν στέλνεται μόνο του.
import { L } from './lang.js';
import { compare } from './vision-math.js';

const MAX = 24;
let on = false, list = [], count = { none: 0, unknown: 0, aside: 0, far: 0 }, info = { ms: 0, n: 0 };
try { on = localStorage.testmode === 'on'; } catch { /* ιδιωτική περιήγηση */ }
export const WHY = { none: L`δεν βρήκε άνθρωπο`, unknown: L`δεν κατάλαβε ποιος είναι`, aside: L`δίπλα από τον στόχο`, far: L`μακριά για αυτό το όπλο` };

export const testing = () => on;
export function setTesting(v) { on = v; try { localStorage.testmode = on ? 'on' : 'off'; } catch { /* ιδιωτική περιήγηση */ } }
export const misses = () => list;
export const tallyMisses = () => count;
export function clearMisses() { for (const m of list) URL.revokeObjectURL(m.url); list = []; count = { none: 0, unknown: 0, aside: 0, far: 0 }; info = { ms: 0, n: 0 }; }
export const speed = (ms) => { info.ms += ms; info.n++; };

export function reason(pass, tooFar) {
  if (tooFar) return 'far';
  if (!pass.targets.length) return 'none';
  return pass.aimed && !pass.aimed.id ? 'unknown' : 'aside';
}

// still: η οθόνη τη στιγμή της βολής. pass: τι είδε η αναγνώριση. names: id → όνομα.
export async function keepMiss({ still, pass, why, weapon, zoom, video, stage, roster, names }) {
  if (!on || !still) return;
  count[why]++;
  const w = 540, h = Math.round((still.height * w) / still.width), foot = 118, cv = Object.assign(document.createElement('canvas'), { width: w, height: h + foot }), c = cv.getContext('2d');
  c.drawImage(still, 0, 0, w, h);
  const k = Math.max(stage.clientWidth / video.videoWidth, stage.clientHeight / video.videoHeight) * zoom * (w / stage.clientWidth), px = (x, y) => [w / 2 + (x - video.videoWidth / 2) * k, h / 2 + (y - video.videoHeight / 2) * k];
  const lines = [];
  c.lineWidth = 3; c.font = '700 17px sans-serif';
  for (const t of pass.targets) {
    const b = t.box ?? { x: t.center.x - t.size / 2, y: t.center.y - t.size / 2, w: t.size, h: t.size }, [x, y] = px(b.x, b.y), [r, s] = px(b.x + b.w, b.y + b.h);
    c.strokeStyle = t.id ? '#5dff7a' : '#ffb14d'; c.strokeRect(x, y, r - x, s - y);
    const rank = compare(t.colors, roster).slice(0, 2).map((q) => `${names(q.id)} ${q.score.toFixed(1)}/${q.shape.toFixed(1)}`).join(', ');
    lines.push(L`${t.dist.toFixed(1)}μ ${t.body ? L`σώμα` : L`πλαίσιο`}: ${rank}`);
  }
  c.strokeStyle = '#ff3b2e'; c.beginPath(); c.arc(w / 2, h / 2, 9, 0, 7); c.moveTo(w / 2 - 18, h / 2); c.lineTo(w / 2 + 18, h / 2); c.moveTo(w / 2, h / 2 - 18); c.lineTo(w / 2, h / 2 + 18); c.stroke();
  c.fillStyle = '#10130c'; c.fillRect(0, h, w, foot); c.fillStyle = '#fff'; c.fillText(L`${WHY[why]} | ${weapon} | ζουμ ${zoom}`, 12, h + 24);
  c.font = '15px sans-serif'; c.fillStyle = '#cfd3c0';
  lines.slice(0, 2).forEach((l, i) => c.fillText(l, 12, h + 47 + i * 20));
  c.fillText(L`${video.videoWidth}x${video.videoHeight}, αναγνώριση ${Math.round(info.ms / (info.n || 1))} ms, ${/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : L`άλλο`}`, 12, h + 104);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.82));
  if (!blob) return;
  list.push({ blob, url: URL.createObjectURL(blob), why });
  if (list.length > MAX) URL.revokeObjectURL(list.shift().url);
}

export async function shareMisses() {
  const files = list.slice(-10).map((m, i) => new File([m.blob], `voli-${i + 1}.jpg`, { type: 'image/jpeg' }));
  try { if (navigator.canShare?.({ files })) { await navigator.share({ files }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  for (const f of files) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name }); a.click(); await new Promise((r) => setTimeout(r, 300)); }
}
