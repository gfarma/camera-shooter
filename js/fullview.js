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

// Στο πλάι η πάνω μπάρα του Safari είναι αδιαφανής και φεύγει μόνο όταν ο ίδιος ο παίκτης κυλήσει τη σελίδα. Κώδικας δεν μπορεί να τη διώξει.
// full: το ύψος χωρίς μπάρες (της οθόνης, ή όσο μετρήθηκε αφού έφυγαν).
export const barShows = ({ ua, standalone, innerW, innerH, full }) => !standalone && /iPhone/.test(ua) && /Version\/\d/.test(ua) && innerW > innerH && full - innerH > 12;

export function fillScreen(play, hint, standalone) {
  let on = false, full = 0, before = 0, from = 0, check = 0, fails = 0, hide = 0, was = false;

  // Όσο φαίνεται η μπάρα, η σελίδα από κάτω έχει χώρο να κυλήσει και το σύρσιμο περνά ως εκεί. Μόλις φύγει, κλειδώνει ώστε να μην ξαναβγεί κατά λάθος.
  const side = () => {
    const land = on && innerWidth > innerHeight, root = document.documentElement.classList;
    if (!land) fails = 0;
    const shows = land && fails < 3 && barShows({ ua: navigator.userAgent, standalone, innerW: innerWidth, innerH: innerHeight, full: full || Math.min(screen.width, screen.height) });
    if (shows) root.add('room'); else if (!land) root.remove('room'); // αν μικρύνει η σελίδα μόλις κρυφτεί η μπάρα, το Safari την ξαναβγάζει
    play.classList.toggle('pan', shows);
    if (shows !== was) { // η οδηγία φαίνεται λίγο και φεύγει, το σύρσιμο συνεχίζει να πιάνει και μετά
      was = shows; hint.hidden = !shows; clearTimeout(hide);
      if (shows) hide = setTimeout(() => { hint.hidden = true; }, 5000);
    }
  };
  // Μετρά μόνο το δάχτυλο. Το γύρισμα του κινητού κυλά κι αυτό τη σελίδα, και δεν είναι σύρσιμο.
  // Αν τρία σύρσιμα δεν αλλάξουν τίποτα, αυτό το Safari δεν κρύβει τη μπάρα και σταματά να ρωτά. Αν έμεινε ένα κομμάτι της, αρκείται σε όσο κέρδισε.
  addEventListener('touchstart', () => { clearTimeout(check); from = scrollY; before = innerHeight; }, { passive: true });
  for (const e of ['touchend', 'touchcancel']) addEventListener(e, () => {
    clearTimeout(check);
    check = setTimeout(() => { // αφού σταματήσει η κύλιση
      if (!play.classList.contains('pan') || innerWidth < innerHeight || Math.abs(scrollY - from) < 60) return;
      if (innerHeight - before > 12) full = innerHeight; else fails++;
      side();
    }, 1200);
  }, { passive: true });

  const fit = () => {
    const b = on ? bands({ ua: navigator.userAgent, standalone, screenW: screen.width, screenH: screen.height, innerW: innerWidth, innerH: innerHeight }) : null, was = play.classList.contains('tall');
    side();
    play.classList.toggle('tall', !!b);
    if (!b) { for (const k of ['height', '--safe-t', '--safe-b']) play.style.removeProperty(k); if (was) scrollTo(0, 0); return; }
    play.style.height = `${innerHeight + b.top + b.bottom}px`;
    if (Math.abs(scrollY - b.top) > 1) scrollTo(0, b.top);
    // Με την πραγματική κύλιση και όχι με την επιθυμητή: αν το Safari δεν κυλήσει, τα κουμπιά μένουν πάλι μέσα στην οθόνη.
    play.style.setProperty('--safe-t', `${scrollY}px`);
    play.style.setProperty('--safe-b', `${Math.max(0, b.top + b.bottom - scrollY)}px`);
  };
  for (const e of ['resize', 'scroll', 'pageshow']) addEventListener(e, () => { if (on) fit(); });
  return (now) => { on = now; fit(); };
}
