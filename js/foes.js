// Οι εχθροί του υπολογιστή: τι αντέχουν, πόσο χτυπούν, πώς κινούνται και πού βρίσκεται το κάθε καρέ τους.
import { L } from './lang.js';

export const EYE = 1.4; // ύψος του κινητού από το πάτωμα, σε μέτρα

// Μέτρα από τα πόδια του: box [μισό πλάτος, από, έως], head [δεξιά, ύψος, ακτίνα], gun [δεξιά, ύψος] η κάννη. side: όσα αλλάζουν όταν φαίνεται από το πλάι.
// sheet: μέγεθος καρέ σε μέτρα, στήλες, γραμμές, και πόσο κάτω στο καρέ είναι τα πόδια.
export const FOES = {
  drone: { name: L`Drone`, warn: L`Έρχονται drones!`, hp: 55, dmg: 10, points: 100, aim: 1.15 },
  dog: {
    name: L`Σκύλος`, warn: L`Σκυλιά!`, hp: 35, dmg: 8, points: 80, speed: 3.1, bite: 1.35,
    ground: true, mid: 0.4, box: [0.17, 0, 0.78], head: [0, 0.63, 0.13], side: { box: [0.43, 0.05, 0.78], head: [0.37, 0.64, 0.14] },
    sheet: { file: 'dog', size: [1.2031, 1.2277], cols: 8, rows: 5, foot: 0.8035 }, run: [0, 12], runSide: [12, 12], attack: [24, 6], die: [30, 6],
  },
  wolf: {
    name: L`Λύκος`, warn: L`Λύκοι!`, hp: 75, dmg: 14, points: 130, speed: 2.7, bite: 1.5,
    ground: true, mid: 0.48, box: [0.21, 0, 0.95], head: [0, 0.77, 0.16], side: { box: [0.55, 0.05, 0.95], head: [0.46, 0.79, 0.17] },
    sheet: { file: 'wolf', size: [1.5203, 1.5695], cols: 8, rows: 5, foot: 0.7992 }, run: [0, 12], runSide: [12, 12], attack: [24, 6], die: [30, 6],
  },
  gunman: {
    name: L`Ένοπλος`, warn: L`Ένοπλοι!`, hp: 90, dmg: 10, points: 150, speed: 1.1, aim: 1.15, goal: [5, 9],
    ground: true, mid: 0.95, box: [0.3, 0, 1.75], head: [0, 1.62, 0.15], gun: [-0.06, 1.47],
    sheet: { file: 'gunman', size: [1.1153, 1.9115], cols: 7, rows: 3, foot: 0.9239 }, run: [0, 12], stand: [12, 1], recoil: [13, 1], die: [14, 6],
  },
  tank: {
    name: L`Τανκ`, warn: L`Τανκ!`, hp: 280, dmg: 26, points: 500, speed: 0.8, aim: 2, goal: [8.5, 10.5],
    ground: true, mid: 1.2, box: [1.18, 0, 2.6], head: null, gun: [-0.28, 2.45], side: { box: [1.6, 0, 2.6], head: null },
    sheet: { file: 'tank', size: [3.7107, 3.1944], cols: 4, rows: 2, foot: 0.9642 }, run: [0, 4], runSide: [4, 4],
  },
};

// Προπόνηση: τα πέντε πρώτα κύματα γνωρίζουν έναν έναν τους εχθρούς, μετά έρχονται ανάκατοι. Τανκ κάθε πέντε κύματα.
const FIRST = [{ dog: 2 }, { drone: 3 }, { gunman: 2, dog: 1 }, { wolf: 3 }, { tank: 1, drone: 2 }];
export function waveOf(n, random = Math.random) {
  const out = Object.entries(FIRST[n - 1] ?? {}).flatMap(([k, count]) => Array(count).fill(k));
  if (out.length) return out;
  if (n % 5 === 0) out.push('tank');
  const mix = ['drone', 'gunman', 'wolf', 'dog'];
  while (out.length < Math.min(7, 1 + n - (n % 5 === 0 ? 2 : 0))) out.push(mix[Math.floor(random() * mix.length)]);
  return out;
}

// Στον αγώνα έρχεται ένα είδος τη φορά, ποτέ δύο φορές το ίδιο στη σειρά. Τα σκυλιά έρχονται με παρέα, το τανκ πάντα μόνο του.
const CHANCE = { drone: 30, dog: 25, wolf: 20, gunman: 18, tank: 7 };
export function visitOf(count, last = null, random = Math.random) {
  const kinds = Object.keys(CHANCE).filter((k) => k !== last);
  let r = random() * kinds.reduce((s, k) => s + CHANCE[k], 0);
  const kind = kinds.find((k) => (r -= CHANCE[k]) < 0) ?? kinds[0];
  return Array(kind === 'tank' ? 1 : kind === 'dog' ? count + 1 : count).fill(kind);
}
