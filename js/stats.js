// Στατιστικά που μένουν σε αυτό το κινητό.
const EMPTY = { games: 0, wins: 0, kills: 0, deaths: 0, heads: 0, shots: 0, hits: 0, streak: 0, reaction: 0, drones: 0, cups: 0, guns: {} };

export function readStats() {
  try { return { ...EMPTY, ...JSON.parse(localStorage.stats ?? '{}') }; } catch { return { ...EMPTY }; }
}
const write = (s) => { try { localStorage.stats = JSON.stringify(s); } catch { /* ιδιωτική περιήγηση */ } };

export class Tally {
  constructor() { Object.assign(this, { kills: 0, deaths: 0, heads: 0, shots: 0, hits: 0, streak: 0, best: 0, reaction: 0, guns: {} }); }
  kill(weapon, head, rt) {
    this.kills++; this.streak++;
    this.best = Math.max(this.best, this.streak);
    if (head) this.heads++;
    this.guns[weapon] = (this.guns[weapon] ?? 0) + 1;
    if (rt) this.reaction = this.reaction ? Math.min(this.reaction, rt) : rt;
  }
  death() { this.deaths++; this.streak = 0; }
  get accuracy() { return this.shots ? Math.min(100, Math.round((100 * this.hits) / this.shots)) : null; }
  save(won) {
    const s = readStats();
    s.games++; if (won) s.wins++;
    for (const k of ['kills', 'deaths', 'heads', 'shots', 'hits']) s[k] += this[k];
    s.streak = Math.max(s.streak, this.best);
    if (this.reaction) s.reaction = s.reaction ? Math.min(s.reaction, this.reaction) : this.reaction;
    for (const [g, n] of Object.entries(this.guns)) s.guns[g] = (s.guns[g] ?? 0) + n;
    write(s);
  }
}
export function saveCup() { const s = readStats(); s.cups++; write(s); }
export function saveDrones(score) { const s = readStats(), record = score > s.drones; if (record) { s.drones = score; write(s); } return record; }
