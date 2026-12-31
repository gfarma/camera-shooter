// Στα νέα iPhone το Safari ζωγραφίζει καμιά φορά την κάμερα στο 56% του μεγέθους της, με μαύρο γύρω γύρω (bugs.webkit.org 330932).
// Η σελίδα δεν μπορεί να το καταλάβει, γιατί το στοιχείο video λέει πάντα το σωστό μέγεθος. Εκεί λοιπόν ζωγραφίζουμε εμείς την εικόνα, πάνω από το video.

// Μόνο iPhone και iPad από το iOS 26. Ως εφαρμογή στην αρχική οθόνη το iPhone δεν λέει έκδοση Safari, και από το 26 το σύστημα δηλώνει πάντα 18.
export function needsView(ua, touch = 0) {
  if (!/iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && touch > 1)) return false;
  const safari = +/Version\/(\d+)/.exec(ua)?.[1], os = +/ OS (\d+)_/.exec(ua)?.[1];
  return safari ? safari >= 26 : !(os < 18);
}

// Το κομμάτι της εικόνας που χωρά στην οθόνη, γεμάτη ως τις άκρες, όπως το object-fit: cover.
export function crop(W, H, w, h) {
  const k = Math.min(W / w, H / h), sw = w * k, sh = h * k;
  return { x: (W - sw) / 2, y: (H - sh) / 2, w: sw, h: sh };
}

export function startView(video, canvas, needed) {
  canvas.hidden = !needed;
  if (!needed) return;
  const c = canvas.getContext('2d');
  let last = 0, id = 0;
  const paint = () => {
    last = performance.now();
    const { videoWidth: W, videoHeight: H } = video, { clientWidth: w, clientHeight: h } = canvas;
    if (!W || !w || !h || video.readyState < 2) return;
    const s = crop(W, H, w, h), cw = Math.round(s.w), ch = Math.round(s.h); // όσα pixel έχει η κάμερα, ούτε πιο θολά ούτε πιο βαριά
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    c.drawImage(video, s.x, s.y, s.w, s.h, 0, 0, cw, ch);
  };
  const wait = () => { id = video.requestVideoFrameCallback(() => { paint(); wait(); }); }; // μία φορά για κάθε νέα εικόνα
  if (!video.requestVideoFrameCallback) { const loop = () => { paint(); requestAnimationFrame(loop); }; loop(); return; }
  wait();
  addEventListener('resize', paint);
  setInterval(() => { if (performance.now() - last > 400 && document.visibilityState === 'visible') { video.cancelVideoFrameCallback(id); paint(); wait(); } }, 500); // αν η κάμερα άνοιξε ξανά και σταμάτησε να ειδοποιεί
}
