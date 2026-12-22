// Ένας τίτλος για τον καθένα στο τέλος του αγώνα. Τρέχει μόνο στο κινητό που έφτιαξε το δωμάτιο.
export const blankFeats = () => ({ heads: 0, run: 0, best: 0, revenge: 0, taken: 0, fouls: 0, rt: 0, guns: {} });

// Τα κινητά μπορεί να έχουν άλλη γλώσσα από του δωματίου: φεύγει το ελληνικό κείμενο με τα νούμερα χωριστά, και το καθένα το μεταφράζει.
const gun = (name) => (p) => p.feats.guns[name] ?? 0;

// Με τη σειρά, από τον πιο σπάνιο. value: ποιος τον αξίζει περισσότερο. from: από πόσο και πάνω μετράει. why: [κείμενο, νούμερο].
const TITLES = [
  { name: 'Πιο γρήγορο χέρι', from: 1, value: (p) => (p.feats.rt ? 20001 - p.feats.rt : 0), why: (p) => ['{0}″', (p.feats.rt / 1000).toFixed(2)] },
  { name: 'Βιαστικός', from: 1, value: (p) => p.feats.fouls, why: (p) => [p.feats.fouls === 1 ? '{0} φορά πριν το σήμα' : '{0} φορές πριν το σήμα', p.feats.fouls] },
  { name: 'Χασάπης', from: 1, value: gun('knife'), why: (p) => ['{0} με μαχαίρι', p.feats.guns.knife] },
  { name: 'Εκδικητής', from: 2, value: (p) => p.feats.revenge, why: (p) => ['{0} εκδικήσεις', p.feats.revenge] },
  { name: 'Μπουρλοτιέρης', from: 2, value: gun('grenade'), why: (p) => ['{0} με χειροβομβίδα', p.feats.guns.grenade] },
  { name: 'Ελεύθερος σκοπευτής', from: 2, value: gun('sniper'), why: (p) => ['{0} με sniper', p.feats.guns.sniper] },
  { name: 'Κυνηγός κεφαλιών', from: 2, value: (p) => p.feats.heads, why: (p) => ['{0} headshot', p.feats.heads] },
  { name: 'Ασταμάτητος', from: 3, value: (p) => p.feats.best, why: (p) => ['{0} kills στη σειρά', p.feats.best] },
  { name: 'Φόβος των drones', from: 4, value: (p) => p.downed, why: (p) => ['έριξε {0}', p.downed] },
  { name: 'Σουρωτήρι', from: 8, value: (p) => p.feats.taken, why: (p) => ['έφαγε {0} χτυπήματα', p.feats.taken] },
  { name: 'Άπιαστος', from: 1, value: (p) => (p.deaths ? 0 : p.kills), why: () => ['κανένας θάνατος'] },
];

// { id: { name, why } }, κάθε τίτλος σε έναν και κάθε παίκτης έναν.
export function giveTitles(players) {
  const out = {};
  for (const t of TITLES) {
    const best = players.filter((p) => !out[p.id] && t.value(p) >= t.from).sort((a, b) => t.value(b) - t.value(a))[0];
    if (best) out[best.id] = { name: t.name, why: t.why(best) };
  }
  for (const p of players) out[p.id] ??= p.kills ? { name: 'Σταθερή αξία', why: [p.kills === 1 ? '{0} kill' : '{0} kills', p.kills] } : { name: 'Ειρηνιστής', why: ['κανένα kill'] };
  return out;
}
