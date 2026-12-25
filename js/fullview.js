// Στο iPhone από το iOS 26 και μετά, οι μπάρες του Safari είναι διάφανες, αλλά ό,τι είναι position: fixed κόβεται πριν από αυτές.
// Έτσι η κάμερα άφηνε κενό πάνω και κάτω όταν το κινητό είναι κάθετο. Μια κανονική σελίδα, κυλισμένη λίγο, φαίνεται και πίσω τους.
// Εδώ το παιχνίδι γίνεται τόσο ψηλό όσο όλη η οθόνη, ενώ κείμενα και κουμπιά μένουν ακριβώς εκεί που ήταν.

// Ύψος της πάνω μπάρας με την ώρα. Αν πέσει λίγο έξω, απλά κόβεται λίγη εικόνα εκτός οθόνης.
const statusBar = (h) => (h < 700 ? 20 : h < 850 || h === 896 ? 50 : 62);

// Πόση εικόνα χωρά πίσω από τις μπάρες, ή null όταν δεν χρειάζεται ή δεν γίνεται.
export function bands({ ua, standalone, screenW, screenH, innerW, innerH }) {
  if (standalone || !/iPhone/.test(ua) || !(+/Version\/(\d+)/.exec(ua)?.[1] >= 26)) return null;
  const tall = Math.max(screenW, screenH), top = statusBar(tall);
  if (innerW > innerH || innerH + top > tall) return null; // στο πλάι ή ήδη γεμάτη
  return { top, bottom: tall - top - innerH };
}

export function fillScreen(play, standalone) {
  let on = false;
  const fit = () => {
    const b = on ? bands({ ua: navigator.userAgent, standalone, screenW: screen.width, screenH: screen.height, innerW: innerWidth, innerH: innerHeight }) : null;
    play.classList.toggle('tall', !!b);
    if (!b) { for (const k of ['height', '--safe-t', '--safe-b']) play.style.removeProperty(k); if (on) scrollTo(0, 0); return; }
    play.style.height = `${innerHeight + b.top + b.bottom}px`;
    if (Math.abs(scrollY - b.top) > 1) scrollTo(0, b.top);
    // Με την πραγματική κύλιση και όχι με την επιθυμητή: αν το Safari δεν κυλήσει, τα κουμπιά μένουν πάλι μέσα στην οθόνη.
    play.style.setProperty('--safe-t', `${scrollY}px`);
    play.style.setProperty('--safe-b', `${Math.max(0, b.top + b.bottom - scrollY)}px`);
  };
  for (const e of ['resize', 'scroll', 'pageshow']) addEventListener(e, () => { if (on) fit(); });
  return (now) => { on = now; fit(); };
}
