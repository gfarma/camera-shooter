// Ένας τίτλος για τον καθένα στο τέλος του αγώνα. Τρέχει μόνο στο κινητό που έφτιαξε το δωμάτιο.
export const blankFeats = () => ({ heads: 0, run: 0, best: 0, revenge: 0, taken: 0, fouls: 0, rt: 0, guns: {} });

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const gun = (name) => (p) => p.feats.guns[name] ?? 0;

// Με τη σειρά, από τον πιο σπάνιο. value: ποιος τον αξίζει περισσότερο. from: από πόσο και πάνω μετράει.
const TITLES = [
  { name: 'Πιο γρήγορο χέρι', from: 1, value: (p) => (p.feats.rt ? 20001 - p.feats.rt : 0), why: (p) => `${(p.feats.rt / 1000).toFixed(2).replace('.', ',')}″` },
  { name: 'Βιαστικός', from: 1, value: (p) => p.feats.fouls, why: (p) => many(p.feats.fouls, 'φορά πριν το σήμα', 'φορές πριν το σήμα') },
  { name: 'Χασάπης', from: 1, value: gun('knife'), why: (p) => `${p.feats.guns.knife} με μαχαίρι` },
  { name: 'Εκδικητής', from: 2, value: (p) => p.feats.revenge, why: (p) => `${p.feats.revenge} εκδικήσεις` },
  { name: 'Μπουρλοτιέρης', from: 2, value: gun('grenade'), why: (p) => `${p.feats.guns.grenade} με χειροβομβίδα` },
  { name: 'Ελεύθερος σκοπευτής', from: 2, value: gun('sniper'), why: (p) => `${p.feats.guns.sniper} με sniper` },
  { name: 'Κυνηγός κεφαλιών', from: 2, value: (p) => p.feats.heads, why: (p) => `${p.feats.heads} headshot` },
  { name: 'Ασταμάτητος', from: 3, value: (p) => p.feats.best, why: (p) => `${p.feats.best} kills στη σειρά` },
  { name: 'Φόβος των drones', from: 4, value: (p) => p.downed, why: (p) => `έριξε ${p.downed}` },
  { name: 'Σουρωτήρι', from: 8, value: (p) => p.feats.taken, why: (p) => `έφαγε ${p.feats.taken} χτυπήματα` },
  { name: 'Άπιαστος', from: 1, value: (p) => (p.deaths ? 0 : p.kills), why: () => 'κανένας θάνατος' },
];

// { id: { name, why } }, κάθε τίτλος σε έναν και κάθε παίκτης έναν.
export function giveTitles(players) {
  const out = {};
  for (const t of TITLES) {
    const best = players.filter((p) => !out[p.id] && t.value(p) >= t.from).sort((a, b) => t.value(b) - t.value(a))[0];
    if (best) out[best.id] = { name: t.name, why: t.why(best) };
  }
  for (const p of players) out[p.id] ??= p.kills ? { name: 'Σταθερή αξία', why: many(p.kills, 'kill', 'kills') } : { name: 'Ειρηνιστής', why: 'κανένα kill' };
  return out;
}
