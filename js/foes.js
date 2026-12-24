// Οι εχθροί του υπολογιστή: τι αντέχουν, πόσο χτυπούν, πώς κινούνται και πού βρίσκεται το κάθε καρέ τους.
import { L } from './lang.js';

export const EYE = 1.4; // ύψος του κινητού από το πάτωμα, σε μέτρα

// Μέτρα από τα πόδια του: box [μισό πλάτος, από, έως], head [δεξιά, ύψος, ακτίνα], gun [δεξιά, ύψος] η κάννη. side: όσα αλλάζουν όταν φαίνεται από το πλάι.
// sheet: μέγεθος καρέ σε μέτρα, στήλες, γραμμές, και πόσο κάτω στο καρέ είναι τα πόδια.
export const FOES = {
  drone: { name: L`Drone`, warn: L`Έρχονται drones!`, hp: 55, dmg: 10, points: 100, aim: 1.15 },
  dog: {
    name: L`Σκύλος`, warn: L`Σκυλιά!`, hp: 35, dmg: 8, points: 80, speed: 3.1, bite: 1.35,
    ground: true, mid: 0.45, box: [0.2, 0, 0.86], head: [0, 0.7, 0.14], side: { box: [0.42, 0.05, 0.86], head: [0.33, 0.68, 0.15] },
    sheet: { file: 'dog', size: [1.75, 1.75], cols: 8, rows: 3, foot: 0.784 }, run: [0, 8], runSide: [8, 8], attack: [16, 4], die: [20, 4],
  },
  wolf: {
    name: L`Λύκος`, warn: L`Λύκοι!`, hp: 75, dmg: 14, points: 130, speed: 2.7, bite: 1.5,
    ground: true, mid: 0.5, box: [0.25, 0, 1], head: [0, 0.78, 0.17], side: { box: [0.55, 0.05, 0.98], head: [0.52, 0.85, 0.18] },
    sheet: { file: 'wolf', size: [1.75, 1.75], cols: 8, rows: 3, foot: 0.784 }, run: [0, 8], runSide: [8, 8], attack: [16, 4], die: [20, 4],
  },
  gunman: {
    name: L`Ένοπλος`, warn: L`Ένοπλοι!`, hp: 90, dmg: 10, points: 150, speed: 1.1, aim: 1.15, goal: [5, 9],
    ground: true, mid: 0.95, box: [0.3, 0, 1.75], head: [0, 1.62, 0.15], gun: [-0.12, 1.36],
    sheet: { file: 'gunman', size: [1.6125, 2.15], cols: 8, rows: 2, foot: 0.947 }, run: [0, 8], stand: [8, 1], recoil: [9, 1], die: [10, 5],
  },
  tank: {
    name: L`Τανκ`, warn: L`Τανκ!`, hp: 280, dmg: 26, points: 500, speed: 0.8, aim: 2, goal: [8.5, 10.5],
    ground: true, mid: 0.75, box: [1.6, 0, 1.5], head: null, gun: [-0.35, 1.22],
    sheet: { file: 'tank', size: [4.8, 3.2], cols: 4, rows: 2, foot: 0.765 }, run: [0, 4], runSide: [4, 4],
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
