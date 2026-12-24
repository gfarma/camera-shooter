// Μυστικές αποστολές: ο καθένας έχει μία σε κάθε αγώνα, και φανερώνονται όλες στο τέλος. Τρέχει μόνο στο κινητό που έφτιαξε το δωμάτιο.
// Το κείμενο φεύγει στα ελληνικά, όπως οι τίτλοι, και το κάθε κινητό το μεταφράζει.
export const MISSION = { points: 2 };

const kills = (gun) => (p) => p.feats.guns[gun] ?? 0;

// need: πόσες φορές. now: πόσες έχει ως τώρα, ή hit/kill: αν μετράει αυτό το χτύπημα ή το kill. foes: από πόσους αντιπάλους και πάνω έχει νόημα.
// wanted: ταιριάζει και στον καταζητούμενο, όπου οι κυνηγοί δεν χτυπιούνται μεταξύ τους. target: αφορά έναν συγκεκριμένο αντίπαλο.
const MISSIONS = {
  knife: { text: 'Κάνε ένα kill με μαχαίρι', need: 1, wanted: true, now: kills('knife') },
  grenade: { text: 'Κάνε ένα kill με χειροβομβίδα', need: 1, wanted: true, now: kills('grenade') },
  shotgun: { text: 'Κάνε 2 kills με καραμπίνα', need: 2, wanted: true, now: kills('shotgun') },
  sniper: { text: 'Κάνε 2 kills με sniper', need: 2, wanted: true, now: kills('sniper') },
  pistol: { text: 'Κάνε 2 kills με πιστόλι', need: 2, wanted: true, now: kills('pistol') },
  heads: { text: 'Πέτυχε 3 headshot', need: 3, wanted: true, hit: (e) => e.head },
  run: { text: 'Κάνε 3 kills χωρίς να πεθάνεις', need: 3, now: (p) => p.feats.run },
  guns: { text: 'Κάνε kill με 3 διαφορετικά όπλα', need: 3, now: (p) => Object.keys(p.feats.guns).length },
  low: { text: 'Κάνε ένα kill με 30 ζωή ή κάτω', need: 1, kill: (e) => e.by.hp > 0 && e.by.hp <= 30 },
  drones: { text: 'Ρίξε 4 εχθρούς του υπολογιστή', need: 4, drones: true, now: (p) => p.downed },
  revenge: { text: 'Πάρε εκδίκηση από όποιον σε σκότωσε', need: 1, foes: 2, now: (p) => p.feats.revenge },
  leader: { text: 'Χτύπα στο κεφάλι όποιον είναι πρώτος', need: 1, foes: 2, ffa: true, hit: (e) => e.head && e.first },
  face: { text: 'Χτύπα στο κεφάλι τον παίκτη {0}', need: 1, foes: 2, target: true, hit: (e, m) => e.head && e.to.id === m.who },
  hunt: { text: 'Κάνε 2 kills στον παίκτη {0}', need: 2, foes: 2, target: true, kill: (e, m) => e.to.id === m.who },
};

// Στη μονομαχία οι πόντοι βγάζουν τον νικητή, και στα ζόμπι δεν μετράνε: εκεί δεν έχει αποστολές.
export const hasMissions = (mode) => mode === 'ffa' || mode === 'teams' || mode === 'wanted';

// foes: οι αντίπαλοί του. taken: αποστολές που δεν πρέπει να ξαναβγούν (των άλλων, και η προηγούμενη δική του).
export function pickMission({ mode, drones, foes, taken, random }) {
  const fits = Object.entries(MISSIONS).filter(([id, d]) => !taken.includes(id) && foes.length >= (d.foes ?? 1) && (mode !== 'wanted' || d.wanted) && (!d.ffa || mode === 'ffa') && (!d.drones || drones));
  if (!fits.length) return null; // έμεινε μόνος του
  const [id, d] = fits[Math.floor(random() * fits.length)];
  const who = d.target ? foes[Math.floor(random() * foes.length)] : null;
  return { id, text: d.text, args: who ? [who.name] : [], who: who?.id ?? null, n: 0, need: d.need, done: false };
}

// e: { type: 'hit' | 'kill' | 'drone', by, to, head, first }. true τη στιγμή που πετυχαίνει.
export function advance(m, p, e) {
  if (!m || m.done) return false;
  const d = MISSIONS[m.id];
  m.n = Math.min(m.need, d.now ? d.now(p) : m.n + (d[e.type]?.(e, m) ? 1 : 0));
  m.done = m.n >= m.need;
  return m.done;
}
