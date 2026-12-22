// Φωτογραφίες των kill. Μένουν στη μνήμη αυτού του κινητού μέχρι να κλείσει η σελίδα ή να ξεκινήσει νέος αγώνας.
const MAX = 12;
let last = null, list = [];

// Κρατά την εικόνα τη στιγμή της βολής, όπως φαίνεται στην οθόνη.
export function capture(video, stage, zoom = 1) {
  const { videoWidth: W, videoHeight: H } = video, { clientWidth: w, clientHeight: h } = stage;
  if (!W || !w) return;
  const k = Math.min(W / w, H / h) / zoom, sw = w * k, sh = h * k, out = Math.min(1.9, 1080 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * out); c.height = Math.round(h * out);
  c.getContext('2d').drawImage(video, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  last = { c, at: performance.now(), zoom };
}

export const lastStill = () => last?.c ?? null;
export const clearPhotos = () => { for (const p of list) URL.revokeObjectURL(p.url); list = []; last = null; };
export const photos = () => list;

export async function keep({ title, line, gun, layer, weapon, head }) {
  if (!last || performance.now() - last.at > 4000) return;
  const { c, zoom } = last, x = c.getContext('2d'), W = c.width, H = c.height, cx = W / 2, cy = H / 2, u = H / 100;
  last = null;
  if (layer?.width) x.drawImage(layer, 0, 0, W, H); // πανοπλία και σπίθες
  if (zoom > 1) { // διόπτρα
    const r = Math.min(W, H) * 0.47;
    x.fillStyle = '#000'; x.beginPath(); x.rect(0, 0, W, H); x.arc(cx, cy, r, 0, 7, true); x.fill('evenodd');
    x.strokeStyle = '#000'; x.lineWidth = u * 0.3; x.beginPath(); x.moveTo(cx - r, cy); x.lineTo(cx + r, cy); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); x.stroke();
  } else if (gun instanceof HTMLCanvasElement) x.drawImage(gun, 0, 0, W, H);
  else if (gun?.complete && gun.naturalWidth) x.drawImage(gun, cx, cy, H * 0.62, H * 0.62);
  if (weapon !== 'grenade') {
    x.strokeStyle = head ? '#ff7a1f' : '#ff3b2e'; x.lineWidth = u * 0.55; x.lineCap = 'round';
    x.shadowColor = '#000'; x.shadowBlur = u;
    x.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { x.moveTo(cx + a * u * 1.8, cy + b * u * 1.8); x.lineTo(cx + a * u * 4.4, cy + b * u * 4.4); } x.stroke();
  }
  x.shadowBlur = 0;
  const g = x.createLinearGradient(0, H * 0.66, 0, H);
  g.addColorStop(0, '#0000'); g.addColorStop(1, '#000d');
  x.fillStyle = g; x.fillRect(0, H * 0.6, W, H * 0.4);
  const text = (s, y, size, weight, color) => { do { x.font = `${weight} ${size}px Sofia, "Arial Narrow", sans-serif`; size *= 0.94; } while (x.measureText(s).width > W * 0.92); x.fillStyle = color; x.fillText(s, W * 0.04, y); };
  text(title, H * 0.915, u * 8.4, 900, '#fff');
  text(line, H * 0.965, u * 4.1, 700, '#ff9a52');
  x.textAlign = 'right'; text('', 0, 10, 400, '#fff'); x.font = `800 ${u * 3}px Sofia, "Arial Narrow", sans-serif`; x.fillStyle = '#fffb'; x.fillText('CAMERA SHOOTER', W * 0.96, u * 5); x.textAlign = 'left';
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
  if (!blob) return;
  list.push({ blob, url: URL.createObjectURL(blob), head, title });
  if (list.length > MAX) URL.revokeObjectURL(list.splice(Math.max(0, list.findIndex((p) => !p.head)), 1)[0].url); // κρατά πρώτα τα headshot
}

export async function sharePhoto(p) {
  const file = new File([p.blob], 'camera-shooter.jpg', { type: 'image/jpeg' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  Object.assign(document.createElement('a'), { href: p.url, download: 'camera-shooter.jpg' }).click();
}
