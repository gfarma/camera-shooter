// Οι εχθροί του υπολογιστή: τι αντέχουν, πόσο χτυπούν, πώς κινούνται και πού βρίσκεται το κάθε καρέ τους.
import { L } from './lang.js';

export const EYE = 1.4; // ύψος του κινητού από το πάτωμα, σε μέτρα

// Μέτρα από τα πόδια του: box [μισό πλάτος, από, έως], head [δεξιά, ύψος, ακτίνα], gun [δεξιά, ύψος] η κάννη. side: όσα αλλάζουν όταν φαίνεται από το πλάι.
// sheet: μέγεθος καρέ σε μέτρα, στήλες, γραμμές, και πόσο κάτω στο καρέ είναι τα πόδια.
export const FOES = {
  drone: { name: L`Drone`, many: L`Drones`, warn: L`Έρχονται drones!`, hp: 55, dmg: 10, points: 100, aim: 1.15 },
  monster: {
    name: L`Τέρας`, many: L`Τέρατα`, warn: L`Τέρας!`, hp: 130, dmg: 16, points: 200, speed: 2.4, bite: 1.9,
    ground: true, mid: 0.8, box: [0.72, 0, 1.55], head: [0.02, 1.06, 0.18], side: { box: [0.92, 0, 1.55], head: [0.6, 1.08, 0.2] },
    sheet: { file: 'monster', size: [2.7, 2.0166], cols: 8, rows: 5, foot: 0.8227 }, run: [0, 12], runSide: [12, 12], attack: [24, 6], die: [30, 6],
  },
  wolf: {
    name: L`Λύκος`, many: L`Λύκοι`, warn: L`Λύκοι!`, hp: 75, dmg: 14, points: 130, speed: 2.7, bite: 1.5,
    ground: true, mid: 0.48, box: [0.21, 0, 0.95], head: [0, 0.77, 0.16], side: { box: [0.55, 0.05, 0.95], head: [0.46, 0.79, 0.17] },
    sheet: { file: 'wolf', size: [1.5203, 1.5695], cols: 8, rows: 5, foot: 0.7992 }, run: [0, 12], runSide: [12, 12], attack: [24, 6], die: [30, 6],
  },
  gunman: {
    name: L`Τρομοκράτης`, many: L`Τρομοκράτες`, warn: L`Τρομοκράτες!`, hp: 90, dmg: 10, points: 150, speed: 1.1, aim: 1.15, goal: [5, 9],
    ground: true, mid: 0.95, box: [0.3, 0, 1.72], head: [0, 1.62, 0.15], gun: [-0.06, 1.47],
    sheet: { file: 'gunman', size: [1.1153, 1.8712], cols: 7, rows: 3, foot: 0.9223 }, run: [0, 12], stand: [12, 1], recoil: [13, 1], die: [14, 6],
  },
  tank: {
    name: L`Τανκ`, many: L`Τανκς`, warn: L`Τανκ!`, hp: 280, dmg: 26, points: 500, speed: 0.8, aim: 2, goal: [8.5, 10.5],
    ground: true, mid: 1.2, box: [1.18, 0, 2.6], head: null, gun: [-0.28, 2.45], side: { box: [1.6, 0, 2.6], head: null },
    sheet: { file: 'tank', size: [3.7107, 3.1944], cols: 4, rows: 2, foot: 0.9642 }, run: [0, 4], runSide: [4, 4],
  },
};

export const KINDS = Object.keys(FOES);
// Μόνο γνωστά είδη, μία φορά το καθένα, πάντα με την ίδια σειρά.
export const cleanKinds = (list) => KINDS.filter((k) => Array.isArray(list) && list.includes(k));

// Προπόνηση: τα πέντε πρώτα κύματα γνωρίζουν έναν έναν τους εχθρούς, μετά έρχονται ανάκατοι. Τανκ κάθε πέντε κύματα.
const FIRST = [{ monster: 1 }, { drone: 3 }, { gunman: 3 }, { wolf: 3 }, { tank: 1, drone: 2 }];
export function waveOf(n, random = Math.random) {
  const out = Object.entries(FIRST[n - 1] ?? {}).flatMap(([k, count]) => Array(count).fill(k));
  if (out.length) return out;
  if (n % 5 === 0) out.push('tank');
  const mix = ['drone', 'gunman', 'wolf', 'monster'];
  while (out.length < Math.min(7, 1 + n - (n % 5 === 0 ? 2 : 0))) out.push(mix[Math.floor(random() * mix.length)]);
  return out;
}

// Στον αγώνα έρχεται ένα είδος τη φορά από όσα διάλεξε ο host, ποτέ δύο φορές το ίδιο στη σειρά αν υπάρχει άλλο. Το τανκ έρχεται πάντα μόνο του.
const CHANCE = { drone: 27, wolf: 22, gunman: 22, monster: 20, tank: 9 };
export function visitOf(count, last = null, allowed = KINDS, random = Math.random) {
  const rest = allowed.filter((k) => k !== last), kinds = rest.length ? rest : allowed;
  let r = random() * kinds.reduce((s, k) => s + CHANCE[k], 0);
  const kind = kinds.find((k) => (r -= CHANCE[k]) < 0) ?? kinds[0];
  return Array(kind === 'tank' ? 1 : count).fill(kind);
}
