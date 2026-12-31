// Κανόνες παιχνιδιού. Τρέχουν μόνο στο κινητό που έφτιαξε το δωμάτιο.
// Χωρίς κάμερα, δίκτυο ή DOM, ώστε να ελέγχονται με node --test.
import { blankFeats, giveTitles } from './titles.js';
import { MISSION, hasMissions, pickMission, advance } from './missions.js';
import { cleanKinds } from './foes.js';
import { L } from './lang.js';

export const RULES = {
  maxPlayers: 6,
  matchMs: 5 * 60 * 1000,
  countdownMs: 5000,
  maxHp: 100,
  respawnMs: 5000,
  shieldMs: 2000,
  lateMs: 800,
  headshot: 2,
  zombieHp: 70,
  wantedHp: 300,
  duelWins: 5,
  nightGames: 5, // τόσοι αγώνες βγάζουν μία κούπα
};

export const MODES = {
  ffa: { name: L`Όλοι εναντίον όλων`, min: 2, info: L`Τα περισσότερα kills σε 5 λεπτά.` },
  duel: { name: L`Μονομαχία`, min: 2, info: L`Κινητά κάτω. Στο σήμα σηκώνεις και ρίχνεις. Όποιος βιαστεί, χάνει. Νικά όποιος φτάσει τις 5.` },
  teams: { name: L`Ομάδες`, min: 2, info: L`Κοινό σκορ, χωρίς φίλια πυρά. Αλλάζεις ομάδα πατώντας την.` },
  zombies: { name: L`Ζόμπι`, min: 3, info: L`Ένας ξεκινά μολυσμένος και χτυπά μόνο από κοντά. Όποιον σκοτώνει γίνεται ζόμπι. Οι άνθρωποι νικούν αν αντέξουν.` },
  wanted: { name: L`Καταζητούμενος`, min: 2, info: L`Ένας έχει τριπλή ζωή και τον κυνηγούν όλοι. Όποιος τον σκοτώσει παίρνει 2 πόντους και τη θέση του.` },
};

export const GUNS = ['pistol', 'rifle', 'shotgun', 'sniper', 'knife'];
export const WEAPONS = {
  pistol: { name: L`Πιστόλι`, damage: 20, cooldownMs: 280, mag: Infinity, auto: false },
  rifle: { name: L`Τουφέκι`, damage: 12, cooldownMs: 120, mag: 30, reloadMs: 2000, auto: true },
  // Τα σκάγια ανοίγουν: πετυχαίνει πιο εύκολα (spread), αλλά μόνο από κοντά (μέτρα).
  shotgun: { name: L`Καραμπίνα`, damage: 70, minDamage: 10, fullRange: 2, zeroRange: 9, spread: 0.035, cooldownMs: 900, mag: 6, reloadMs: 2600, auto: false },
  sniper: { name: 'Sniper', damage: 80, cooldownMs: 1500, mag: 5, reloadMs: 2200, auto: false, zoom: 3 },
  // Μόνο από δίπλα, αλλά το kill αξίζει παραπάνω (bonus).
  knife: { name: L`Μαχαίρι`, damage: 60, minDamage: 60, fullRange: 2.2, zeroRange: 2.2, spread: 0.05, cooldownMs: 650, mag: Infinity, auto: false, noHead: true, bonus: 2 },
  claw: { name: L`Νύχια`, damage: 50, minDamage: 50, fullRange: 2.6, zeroRange: 2.6, spread: 0.05, cooldownMs: 700, mag: Infinity, auto: false, noHead: true },
};

export const GRENADE = { perLife: 2, fuseMs: 2500, maxDamage: 90, minDamage: 20, fullRange: 2, zeroRange: 12 };

// Σταθμοί QR στους τοίχους.
export const STATIONS = {
  health: { name: L`Ζωή`, gives: L`+50 ζωή` },
  ammo: { name: L`Σφαίρες`, gives: L`20 δευτερόλεπτα χωρίς γέμισμα`, ms: 20000 },
  grenade: { name: L`Χειροβομβίδες`, gives: L`γεμάτες χειροβομβίδες` },
  double: { name: L`Διπλό damage`, gives: L`διπλό damage για 15 δευτερόλεπτα`, ms: 15000 },
};
export const STATION_WAIT = 40000;
// Κουτί ζωής με αλεξίπτωτο: μόνο όταν είσαι χαμηλά, και λίγες φορές σε κάθε αγώνα, είτε το πάρεις είτε το χάσεις.
export const CRATE = { below: 30, heal: 40, perMatch: 2, everyMs: 40000, lifeMs: 10000, holdMs: 1000 };
const crateFor = (mode, p) => mode !== 'duel' && !!p?.alive && p.side !== 'zombie' && p.side !== 'wanted'; // ο καταζητούμενος έχει ήδη τριπλή ζωή
export const crateDue = (mode, p, used, since) => crateFor(mode, p) && p.hp <= CRATE.below && used < CRATE.perMatch && since >= CRATE.everyMs;
export const DRONE = { heal: 15, perPoint: 3, maxHit: 18, everyMs: 3000, tankMs: 9000, slackMs: 9000 }; // οι εχθροί του υπολογιστή μέσα στον αγώνα

// Γεμάτο έως fullRange, πέφτει σταδιακά, μηδέν μετά το zeroRange.
function falloff(dist, max, min, fullRange, zeroRange) {
  if (!Number.isFinite(dist) || dist < 0 || dist > zeroRange) return 0;
  if (dist <= fullRange) return max;
  return Math.round(max - ((dist - fullRange) / (zeroRange - fullRange)) * (max - min));
}
export const grenadeDamage = (dist) => falloff(dist, GRENADE.maxDamage, GRENADE.minDamage, GRENADE.fullRange, GRENADE.zeroRange);
export const shotDamage = (w, dist) => (w.zeroRange ? falloff(dist, w.damage, w.minDamage, w.fullRange, w.zeroRange) : w.damage);

export function weaponsFor(mode, side) {
  if (mode === 'duel') return ['pistol'];
  if (mode === 'drones') return GUNS.filter((g) => g !== 'knife');
  return side === 'zombie' ? ['claw'] : GUNS;
}
// Ποιοι δεν χτυπιούνται μεταξύ τους.
export function allies(mode, a, b) {
  if (!a || !b) return false;
  if (mode === 'teams' || mode === 'zombies') return a.side === b.side;
  return mode === 'wanted' && a.side === 'hunter' && b.side === 'hunter';
}

// Χωρίς αόρατους χαρακτήρες και χωρίς όσους γυρίζουν ανάποδα το κείμενο γύρω τους.
const cleanName = (n) => (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, '').trim().slice(0, 14) || L`Παίκτης`;
export const validLook = (l) => Array.isArray(l) && l.length >= 1 && l.length <= 4 && l.every((c) => Array.isArray(c) && c.length === 4 && c.every((x) => typeof x === 'number' && x >= 0 && x <= 1));

const TIMES = ['respawnAt', 'diedAt', 'shieldUntil', 'lastShot', 'ammoUntil', 'doubleUntil', 'stung', 'crateAt', 'preyAt'];

export class Game {
  constructor(emit = () => {}, random = Math.random) {
    this.emit = emit;
    this.random = random;
    this.players = new Map();
    this.phase = 'lobby'; // lobby | countdown | playing | ended
    this.mode = 'ffa';
    this.stations = false;
    this.foes = []; // ποιοι εχθροί του υπολογιστή έρχονται, από το js/foes.js
    this.startsAt = 0;
    this.endsAt = 0;
    this.live = new Map();  // χειροβομβίδες στον αέρα
    this.ready = {};        // πότε ξαναγεμίζει κάθε σταθμός
    this.duel = null;
    this.winner = null;     // { id } ή { side } ή null για ισοπαλία
    this.night = { no: 1, played: 0, table: new Map(), cup: [] }; // table: id → { name, points, wins, gain }
    this.bitten = 0;        // σειρά μόλυνσης
  }

  #all() { return [...this.players.values()]; }
  #online() { return this.#all().filter((p) => p.online); }

  // ---------- Δωμάτιο ----------
  join(id, name) {
    const known = this.players.get(id);
    if (known) {
      known.online = true;
      known.name = cleanName(name);
      return { ok: true };
    }
    if (this.phase === 'countdown' || this.phase === 'playing') return { ok: false, reason: 'started' };
    if (this.players.size >= RULES.maxPlayers) return { ok: false, reason: 'full' };
    const side = this.#all().filter((p) => p.team === 'a').length <= this.#all().filter((p) => p.team === 'b').length ? 'a' : 'b';
    this.players.set(id, {
      id, name: cleanName(name), look: null, online: true, ready: false, team: side, side: null,
      hp: RULES.maxHp, maxHp: RULES.maxHp, alive: true, kills: 0, deaths: 0, score: 0, grenades: GRENADE.perLife,
      respawnAt: 0, diedAt: -Infinity, shieldUntil: 0, lastShot: 0, ammoUntil: 0, doubleUntil: 0, raised: false, out: false, downed: 0, stung: 0, preyAt: 0,
      cups: 0, title: null, nemesis: null, bitten: 0, feats: blankFeats(), mission: null,
    });
    return { ok: true };
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'ended') this.players.delete(id);
    else {
      p.online = false; // μπορεί να ξανασυνδεθεί χωρίς να χάσει το σκορ
      p.raised = false;
      if (this.mode === 'wanted' && p.side === 'wanted') { const next = this.#pick(this.#online()); if (next) { this.#hunter(p); this.#wanted(next); } }
      // Όποιος είχε αποστολή με αυτόν για στόχο παίρνει άλλη, αλλιώς δεν θα έβγαινε ποτέ.
      for (const q of this.players.values()) if (q.mission?.who === id && !q.mission.done) this.#brief(q);
    }
  }

  // Έφυγε επίτηδες. Αν δεν μένει αντίπαλος, οι άλλοι γυρίζουν στο δωμάτιο, αλλιώς συνεχίζουν χωρίς αυτόν.
  quit(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'countdown' || this.phase === 'playing') {
      const rest = this.#online().filter((q) => q !== p), has = (side) => rest.some((q) => q.side === side);
      if (rest.length < 2 || (this.mode === 'teams' && !(has('a') && has('b'))) || (this.mode === 'zombies' && !has('zombie'))) { p.online = false; this.abort(id); return; }
      this.emit({ e: 'quit', by: id });
    }
    this.leave(id);
  }
  // Ο αγώνας σταματά στη μέση, χωρίς νικητή και χωρίς βαθμούς.
  abort(by = null) {
    if (this.phase !== 'countdown' && this.phase !== 'playing') return false;
    this.emit({ e: 'stopped', by });
    this.phase = 'lobby';
    this.duel = null;
    this.live.clear();
    for (const [id, p] of this.players) if (!p.online) this.players.delete(id);
    return true;
  }

  setLook(id, look) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || !validLook(look)) return false;
    p.look = look;
    return true;
  }
  // cups: κούπες από προηγούμενες βραδιές, όπως τις θυμάται το κινητό του.
  setReady(id, cups) { const p = this.players.get(id); if (!p) return; p.ready = true; if (Number.isInteger(cups) && cups >= 0) p.cups = Math.min(999, cups); }
  setMode(mode) { if (this.phase !== 'lobby' || !Object.hasOwn(MODES, mode)) return false; this.mode = mode; return true; }
  setStations(on) { if (this.phase === 'lobby') this.stations = !!on; }
  setFoes(kinds) { if (this.phase === 'lobby') this.foes = cleanKinds(kinds); }
  switchTeam(id) { const p = this.players.get(id); if (p && this.phase === 'lobby') p.team = p.team === 'a' ? 'b' : 'a'; }

  // Τι λείπει για να ξεκινήσει: null όταν είναι όλα έτοιμα.
  missing() {
    const all = this.#all();
    if (all.length < MODES[this.mode].min) return 'players';
    if (all.some((p) => !p.look)) return 'looks';
    if (!all.every((p) => p.ready && p.online)) return 'loading';
    if (this.mode === 'teams' && new Set(all.map((p) => p.team)).size < 2) return 'teams';
    return null;
  }
  canStart() { return this.phase === 'lobby' && !this.missing(); }

  start(now) {
    if (!this.canStart()) return false;
    for (const p of this.players.values()) {
      Object.assign(p, { side: this.mode === 'teams' ? p.team : null, kills: 0, deaths: 0, score: 0, respawnAt: 0, diedAt: -Infinity, lastShot: 0, raised: false, out: false, downed: 0, stung: 0, preyAt: 0, crates: 0, crateAt: -Infinity, title: null, nemesis: null, bitten: 0, feats: blankFeats() });
      this.#revive(p, 0);
      p.shieldUntil = 0;
    }
    this.bitten = 0;
    if (this.mode === 'zombies') { for (const p of this.players.values()) p.side = 'human'; this.#infect(this.#pick(this.#all())); }
    if (this.mode === 'wanted') { for (const p of this.players.values()) this.#hunter(p); this.#wanted(this.#pick(this.#all())); }
    for (const p of this.players.values()) this.#brief(p);
    this.live.clear();
    this.ready = {};
    this.winner = null;
    this.duel = null;
    this.phase = 'countdown';
    this.startsAt = now + RULES.countdownMs;
    this.endsAt = this.startsAt + RULES.matchMs;
    return true;
  }

  backToLobby() {
    if (this.phase !== 'ended') return false;
    this.phase = 'lobby';
    if (this.night.cup.length) this.night = { no: this.night.no + 1, played: 0, table: new Map(), cup: [] };
    for (const [id, p] of this.players) if (!p.online) this.players.delete(id);
    return true;
  }

  // ---------- Ρόλοι ----------
  #pick(list) { return list[Math.floor(this.random() * list.length)]; }
  #revive(p, now) {
    const armed = this.mode !== 'duel' && p.side !== 'zombie';
    Object.assign(p, { alive: true, hp: p.maxHp, grenades: armed ? GRENADE.perLife : 0, ammoUntil: 0, doubleUntil: 0, shieldUntil: now + RULES.shieldMs });
  }
  #infect(p) { Object.assign(p, { side: 'zombie', maxHp: RULES.zombieHp, hp: RULES.zombieHp, grenades: 0, bitten: ++this.bitten }); }
  #wanted(p) { Object.assign(p, { side: 'wanted', maxHp: RULES.wantedHp, hp: RULES.wantedHp }); this.emit({ e: 'wanted', to: p.id }); }
  #hunter(p) { Object.assign(p, { side: 'hunter', maxHp: RULES.maxHp, hp: Math.min(p.hp, RULES.maxHp) }); }

  // ---------- Μυστικές αποστολές ----------
  #brief(p) {
    if (!hasMissions(this.mode)) { p.mission = null; return; }
    const others = this.#all().filter((q) => q !== p), foes = others.filter((q) => q.online && !(this.mode === 'teams' && allies(this.mode, p, q)));
    // Στην αρχή του αγώνα οι άλλοι έχουν ακόμα την προηγούμενη αποστολή τους, οπότε αποφεύγεται κι αυτή.
    p.mission = pickMission({ mode: this.mode, drones: this.foes.some((k) => k !== 'tank'), foes, taken: [p, ...others].map((q) => q.mission?.id), random: this.random });
  }
  #mission(p, e) {
    if (!advance(p.mission, p, e)) return;
    p.score += MISSION.points;
    this.emit({ e: 'mission', by: p.id });
  }
  // Στη διάρκεια του αγώνα τη μαθαίνει μόνο το κινητό του.
  missionOf(id) { const m = this.phase === 'countdown' || this.phase === 'playing' ? this.players.get(id)?.mission : null; return m ? { text: m.text, args: m.args, n: m.n, need: m.need, done: m.done } : null; }

  // ---------- Βολές ----------
  // Μια σφαίρα που βρήκε στόχο. Τις άστοχες δεν τις στέλνει κανείς. rt: χρόνος αντίδρασης στη μονομαχία.
  // ago: πριν από πόσα ms πατήθηκε η σκανδάλη. Η αναγνώριση θέλει χρόνο, και όποιος έριξε πριν πεθάνει δεν χάνει τη σφαίρα του.
  shot(from, to, weapon, zone, now, dist, rt, ago = 0) {
    const a = this.players.get(from);
    const late = Number.isFinite(ago) ? Math.max(0, Math.min(RULES.lateMs, ago)) : 0;
    if (this.phase !== 'playing' || !a || !(a.alive || now - late < a.diedAt) || !weaponsFor(this.mode, a.side).includes(weapon)) return false;
    if (this.mode === 'duel') return this.#duelHit(a, to, rt, zone === 'head', now);
    const w = WEAPONS[weapon];
    // Όριο ρυθμού βολής με ανοχή: ένα αργό κινητό στέλνει δύο-τρεις σφαίρες μαζί.
    const from0 = Math.max(a.lastShot, now - 600);
    if (from0 > now) return false;
    a.lastShot = from0 + w.cooldownMs * 0.9;
    const head = zone === 'head' && !w.noHead, dmg = shotDamage(w, dist);
    if (!dmg) return false;
    return this.#damage(a, to, dmg * (head ? RULES.headshot : 1), weapon, head, now);
  }

  throwGrenade(from, now) {
    const a = this.players.get(from);
    if (this.phase !== 'playing' || !a || !a.alive || a.grenades <= 0) return false;
    a.grenades--;
    const list = this.live.get(from) ?? [];
    list.push(now);
    this.live.set(from, list);
    this.emit({ e: 'grenade', by: from });
    return true;
  }

  explode(from, hits, now) {
    const a = this.players.get(from);
    const list = this.live.get(from);
    if (this.phase !== 'playing' || !a || !list?.length) return false;
    if (now - list[0] < GRENADE.fuseMs * 0.7) return false;
    list.shift();
    this.emit({ e: 'boom', by: from });
    const seen = new Set();
    for (const h of Array.isArray(hits) ? hits.slice(0, RULES.maxPlayers) : []) {
      if (!h || seen.has(h.id)) continue;
      seen.add(h.id);
      const dmg = grenadeDamage(h.dist);
      if (dmg) this.#damage(a, h.id, dmg, 'grenade', false, now);
    }
    return true;
  }

  #damage(a, to, dmg, weapon, head, now) {
    const t = this.players.get(to);
    if (!t || t === a || !t.alive || !t.online || allies(this.mode, a, t)) return false;
    if (now < t.shieldUntil) {
      this.emit({ e: 'blocked', by: a.id, to });
      return false;
    }
    if (now < a.doubleUntil) dmg *= 2;
    t.hp = Math.max(0, t.hp - dmg);
    t.feats.taken++;
    this.emit({ e: 'hit', by: a.id, to, dmg, head, weapon });
    this.#mission(a, { type: 'hit', by: a, to: t, head, first: t.score > 0 && this.#all().every((q) => q.score <= t.score) });
    if (t.hp === 0) this.#kill(a, t, weapon, head, now);
    return true;
  }

  #kill(a, t, weapon, head, now) {
    t.alive = false;
    t.diedAt = now;
    t.deaths++;
    t.respawnAt = now + RULES.respawnMs;
    a.kills++;
    // Εκδίκηση: ο επόμενος που ρίχνεις είναι αυτός που σε σκότωσε. Με δύο παίκτες θα ήταν κάθε kill, οπότε δεν μετράει.
    const revenge = a.nemesis === t.id && this.mode !== 'zombies' && this.players.size > 2;
    a.nemesis = null;
    t.nemesis = a.id;
    this.#feat(a, t, weapon, head);
    if (revenge) a.feats.revenge++;
    const points = (this.mode === 'wanted' && t.side === 'wanted' ? 2 : 1) + (WEAPONS[weapon]?.bonus ?? 0) + (revenge ? 1 : 0);
    a.score += points;
    this.emit({ e: 'kill', by: a.id, to: t.id, head, weapon, points, revenge });
    this.#mission(a, { type: 'kill', by: a, to: t, head });
    if (this.mode === 'zombies' && t.side === 'human') {
      this.#infect(t);
      this.emit({ e: 'infected', to: t.id });
      if (!this.#online().some((p) => p.side === 'human')) this.#end({ side: 'zombie' });
    }
    if (this.mode === 'wanted' && t.side === 'wanted') { this.#hunter(t); this.#wanted(a); }
  }

  #feat(a, t, weapon, head) {
    const f = a.feats;
    f.best = Math.max(f.best, ++f.run);
    if (head) f.heads++;
    f.guns[weapon] = (f.guns[weapon] ?? 0) + 1;
    t.feats.run = 0;
  }

  // ---------- Σταθμοί ----------
  take(id, kind, now) {
    const p = this.players.get(id);
    if (this.phase !== 'playing' || !this.stations || this.mode === 'duel' || !p?.alive || p.side === 'zombie' || !Object.hasOwn(STATIONS, kind)) return false;
    const no = (why, wait = 0) => { this.emit({ e: 'denied', to: id, kind, why, wait }); return false; };
    if ((this.ready[kind] ?? 0) > now) return no('wait', this.ready[kind] - now);
    if ((kind === 'health' && p.hp >= p.maxHp) || (kind === 'grenade' && p.grenades >= GRENADE.perLife)) return no('full');
    if (kind === 'health') p.hp = Math.min(p.maxHp, p.hp + 50);
    if (kind === 'grenade') p.grenades = GRENADE.perLife;
    if (kind === 'ammo') p.ammoUntil = now + STATIONS.ammo.ms;
    if (kind === 'double') p.doubleUntil = now + STATIONS.double.ms;
    this.ready[kind] = now + STATION_WAIT;
    this.emit({ e: 'took', by: id, kind });
    return true;
  }

  // ---------- Εχθροί του υπολογιστή ----------
  // foe: ποιος ήταν (js/foes.js). Κάθε κινητό έχει τους δικούς του εχθρούς και λέει στον host τι έγινε. Τα ζόμπι δεν τα κυνηγάει κανείς.
  #droneTarget(id, foe) {
    const p = this.players.get(id);
    return this.phase === 'playing' && this.foes.includes(foe) && this.mode !== 'duel' && p?.alive && p.side !== 'zombie' ? p : null;
  }
  droneHit(id, dmg, now, foe = 'drone') {
    const p = this.#droneTarget(id, foe);
    if (!p || !(dmg > 0) || now < p.stung || now < p.shieldUntil) return false;
    p.stung = now + 350;
    p.hp = Math.max(0, p.hp - Math.min(DRONE.maxHit, dmg));
    this.emit({ e: 'hit', by: null, to: id, dmg: Math.min(DRONE.maxHit, dmg), head: false, weapon: 'drone', foe });
    if (p.hp === 0) { // κανείς δεν παίρνει πόντο, και κανείς δεν μολύνεται
      p.alive = false; p.diedAt = now; p.deaths++; p.feats.run = 0; p.respawnAt = now + RULES.respawnMs;
      this.emit({ e: 'kill', by: null, to: id, head: false, weapon: 'drone', foe });
    }
    return true;
  }
  droneDown(id, foe, now) {
    const p = this.#droneTarget(id, foe);
    if (!p || p.preyAt - now > DRONE.slackMs) return false; // τόσοι εχθροί δεν έρχονται ποτέ τόσο γρήγορα
    p.preyAt = Math.max(p.preyAt, now) + (foe === 'tank' ? DRONE.tankMs : DRONE.everyMs);
    p.downed++;
    p.hp = Math.min(p.maxHp, p.hp + DRONE.heal);
    const point = foe === 'tank' || p.downed % DRONE.perPoint === 0; // το τανκ δίνει πόντο μόνο του
    if (point) p.score++;
    this.emit({ e: 'downed', by: id, point, left: DRONE.perPoint - (p.downed % DRONE.perPoint) });
    this.#mission(p, { type: 'drone', by: p });
    return true;
  }
  // Το κουτί το βλέπει μόνο το κινητό του, αλλά τα όρια τα κρατά ο host.
  crate(id, now) {
    const p = this.players.get(id);
    if (this.phase !== 'playing' || !crateFor(this.mode, p) || p.crates >= CRATE.perMatch || now - p.crateAt < CRATE.everyMs || p.hp >= p.maxHp) return false;
    p.crates++; p.crateAt = now;
    p.hp = Math.min(p.maxHp, p.hp + CRATE.heal);
    this.emit({ e: 'crate', by: id });
    return true;
  }
  // Πόσοι εχθροί του αναλογούν: ένας, κι άλλος ένας αν προηγείται μόνος του.
  static swarm(players, id) {
    const p = players.find((q) => q.id === id);
    return p && p.score > 0 && players.every((q) => q === p || q.score < p.score) ? 2 : 1;
  }

  // ---------- Μονομαχία ----------
  // lower: περιμένει να κατεβούν τα κινητά. wait: σιωπή πριν από το σήμα. draw: ρίξε. done: αποτέλεσμα γύρου.
  #duelRound(now) {
    for (const p of this.players.values()) p.out = false;
    this.duel = { state: 'lower', since: now, at: now + 1800, round: (this.duel?.round ?? 0) + 1, hits: [], last: null };
  }
  setRaised(id, on) { const p = this.players.get(id); if (p) p.raised = !!on; }

  early(id, now) {
    const p = this.players.get(id), d = this.duel;
    if (this.phase !== 'playing' || !d || !p || p.out || (d.state !== 'wait' && d.state !== 'lower')) return false;
    p.out = true;
    p.feats.fouls++;
    this.emit({ e: 'foul', by: id });
    const left = this.#online().filter((q) => !q.out);
    if (left.length <= 1) this.#duelDone(left[0] ?? null, null, 'foul', now);
    return true;
  }

  #duelHit(a, to, rt, head, now) {
    const d = this.duel, t = this.players.get(to);
    if (!d || d.state !== 'draw' || a.out || !t || t === a || !t.online) return false;
    // Μετρά ο χρόνος που έκανε το ίδιο το κινητό, ώστε να μην κερδίζει όποιος έχει πιο γρήγορη σύνδεση.
    if (!d.hits.length) d.at = now + 350;
    if (!d.hits.some((h) => h.a === a)) d.hits.push({ a, t, head, rt: Number.isFinite(rt) ? Math.max(100, Math.min(20000, rt)) : 20000 });
    return true;
  }

  #duelDone(winner, hit, why, now) {
    const d = this.duel;
    Object.assign(d, { state: 'done', at: now + 3600, last: { by: winner?.id ?? null, rt: hit?.rt ?? null, why } });
    if (!winner) return;
    winner.score++;
    if (hit) { winner.kills++; hit.t.deaths++; this.#feat(winner, hit.t, 'pistol', hit.head); winner.feats.rt = Math.min(winner.feats.rt || Infinity, hit.rt); this.emit({ e: 'kill', by: winner.id, to: hit.t.id, head: hit.head, weapon: 'pistol', rt: hit.rt }); }
    this.emit({ e: 'round', by: winner.id, why });
  }

  #duelTick(now) {
    const d = this.duel;
    const raised = this.#online().some((p) => p.raised && !p.out);
    if (d.state === 'lower') {
      if (raised) d.at = Math.max(d.at, now + 1200);
      else if (now >= d.at) { d.state = 'wait'; d.at = now + 1500 + this.random() * 4500; }
    } else if (d.state === 'wait') {
      if (raised) { d.state = 'lower'; d.at = now + 1200; } else if (now >= d.at) { d.state = 'draw'; d.at = now + 12000; this.emit({ e: 'draw' }); }
    } else if (d.state === 'draw' && now >= d.at) {
      const best = d.hits.sort((x, y) => x.rt - y.rt)[0];
      this.#duelDone(best?.a ?? null, best, best ? 'hit' : 'none', now);
    } else if (d.state === 'done' && now >= d.at) {
      const top = this.#all().find((p) => p.score >= RULES.duelWins);
      if (top) this.#end({ id: top.id }); else this.#duelRound(now);
    }
  }

  // ---------- Χρόνος ----------
  #end(winner) {
    this.phase = 'ended';
    this.winner = winner;
    this.#score();
    this.emit({ e: 'end' });
  }

  // Βαθμοί βραδιάς: 3 ο πρώτος, 2 ο δεύτερος, 1 οι άλλοι. Στις ομάδες 3 οι νικητές και 1 οι χαμένοι.
  #gain(p) {
    const w = this.winner, all = this.#all();
    if (!p.online) return 0;
    if (this.mode === 'teams') return !w ? 2 : w.side === p.side ? 3 : 1;
    if (this.mode === 'zombies') {
      if (w.side === 'human') return p.side === 'human' ? 3 : 1;
      return p.bitten === 1 ? 3 : p.bitten === this.bitten ? 2 : 1; // ο πρώτος τους έπιασε όλους, ο τελευταίος άντεξε πιο πολύ
    }
    const ahead = all.filter((q) => q.score > p.score || (q.score === p.score && q.deaths < p.deaths)).length;
    return Math.max(1, 3 - ahead);
  }
  #score() {
    const { table } = this.night, titles = giveTitles(this.#all());
    for (const row of table.values()) row.gain = 0;
    for (const p of this.players.values()) {
      p.title = titles[p.id];
      const row = table.get(p.id) ?? { points: 0, wins: 0 }, gain = this.#gain(p);
      table.set(p.id, { name: p.name, points: row.points + gain, wins: row.wins + (gain === 3 ? 1 : 0), gain });
    }
    if (++this.night.played < RULES.nightGames) return;
    const [first] = this.#standings();
    this.night.cup = this.#standings().filter((r) => r.points === first.points && r.wins === first.wins).map((r) => r.id);
    for (const id of this.night.cup) { const p = this.players.get(id); if (p) p.cups++; }
  }
  #standings() { return [...this.night.table].map(([id, r]) => ({ id, ...r })).sort((x, y) => y.points - x.points || y.wins - x.wins); }

  tick(now) {
    if (this.phase === 'countdown' && now >= this.startsAt) {
      this.phase = 'playing';
      if (this.mode === 'duel') this.#duelRound(now);
      this.emit({ e: 'go' });
    }
    if (this.phase !== 'playing') return;
    if (this.mode === 'duel') { this.#duelTick(now); return; }
    if (now >= this.endsAt) { this.#end(this.#leader()); return; }
    if (this.mode === 'zombies' && !this.#online().some((p) => p.side === 'human')) { this.#end({ side: 'zombie' }); return; }
    for (const p of this.players.values()) {
      if (!p.alive && now >= p.respawnAt) {
        this.#revive(p, now);
        this.emit({ e: 'respawn', to: p.id });
      }
    }
  }

  teamScore(side) { return this.#all().filter((p) => p.side === side).reduce((t, p) => t + p.score, 0); }
  #leader() {
    if (this.mode === 'zombies') return { side: 'human' };
    if (this.mode === 'teams') { const a = this.teamScore('a'), b = this.teamScore('b'); return a === b ? null : { side: a > b ? 'a' : 'b' }; }
    const [x, y] = this.ranking();
    return y && x.score === y.score && x.deaths === y.deaths ? null : { id: x.id };
  }
  ranking() { return this.#all().sort((x, y) => y.score - x.score || x.deaths - y.deaths); }

  // ---------- Συνέχεια σε άλλο κινητό ----------
  // Όλη η κατάσταση ως απλά δεδομένα, με τους χρόνους ως υπόλοιπα. host: ποιο κινητό τρέχει τώρα το παιχνίδι.
  save(now, host) {
    const rest = (t) => (Number.isFinite(t) ? t - now : null), d = this.duel;
    return {
      host, phase: this.phase, mode: this.mode, stations: this.stations, foes: this.foes, winner: this.winner, bitten: this.bitten,
      startsAt: rest(this.startsAt), endsAt: rest(this.endsAt),
      ready: Object.fromEntries(Object.entries(this.ready).map(([k, t]) => [k, rest(t)])),
      duel: d && { state: d.state, round: d.round, last: d.last, at: rest(d.at) },
      night: { ...this.night, table: [...this.night.table] },
      players: this.#all().map((p) => ({ ...p, ...Object.fromEntries(TIMES.map((k) => [k, rest(p[k])])) })),
    };
  }

  // Οι χειροβομβίδες στον αέρα χάνονται, και ο γύρος της μονομαχίας ξαναπαίζεται.
  static load(s, now, emit, random) {
    const g = new Game(emit, random), when = (t) => (t === null || t === undefined ? -Infinity : now + t);
    for (const k of ['phase', 'mode', 'stations', 'winner', 'bitten']) g[k] = s[k];
    g.foes = cleanKinds(s.foes);
    g.startsAt = when(s.startsAt); g.endsAt = when(s.endsAt);
    for (const [k, t] of Object.entries(s.ready)) g.ready[k] = when(t);
    g.night = { ...s.night, table: new Map(s.night.table) };
    for (const p of s.players) g.players.set(p.id, { ...p, ...Object.fromEntries(TIMES.map((k) => [k, when(p[k])])) });
    if (s.duel && s.phase === 'playing') {
      g.duel = { round: s.duel.round - 1 };
      if (s.duel.state === 'done') g.duel = { ...s.duel, at: when(s.duel.at), since: now, hits: [] }; else g.#duelRound(now);
    }
    return g;
  }
  // Σειρά για το ποιος συνεχίζει αν χαθεί ο host: 0 ο πρώτος, -1 κανένας.
  static heir(s, id) { return s.players.filter((p) => p.online && p.id !== s.host).findIndex((p) => p.id === id); }

  // Το κινητό κοιμήθηκε (κλήση, άλλη εφαρμογή): ο αγώνας συνεχίζει από εκεί που έμεινε, δεν τρέχει ο χρόνος στα κρυφά.
  shift(ms) {
    this.startsAt += ms; this.endsAt += ms;
    for (const k of Object.keys(this.ready)) this.ready[k] += ms;
    if (this.duel) this.duel.at += ms;
    for (const list of this.live.values()) list.forEach((t, i) => { list[i] = t + ms; });
    for (const p of this.players.values()) for (const k of TIMES) p[k] += ms;
  }

  // Χρόνοι ως υπόλοιπα: τα ρολόγια των κινητών δεν συμφωνούν μεταξύ τους.
  snapshot(now) {
    const rest = (t) => Math.max(0, t - now);
    return {
      phase: this.phase, mode: this.mode, stations: this.stations, foes: this.foes,
      startsIn: rest(this.startsAt),
      left: this.mode === 'duel' ? 0 : rest(this.endsAt),
      canStart: this.canStart(), missing: this.phase === 'lobby' ? this.missing() : null, winner: this.winner,
      wait: Object.fromEntries(Object.entries(this.ready).filter(([, t]) => t > now).map(([k, t]) => [k, t - now])),
      night: { no: this.night.no, played: this.night.played, total: RULES.nightGames, table: this.#standings(), cup: this.night.cup },
      duel: this.duel && this.phase === 'playing' ? { state: this.duel.state, round: this.duel.round, last: this.duel.last } : null,
      players: this.ranking().map((p) => ({
        id: p.id, name: p.name, look: p.look, online: p.online, ready: p.ready, team: p.team, side: p.side, hp: p.hp, maxHp: p.maxHp, alive: p.alive,
        kills: p.kills, deaths: p.deaths, score: p.score, grenades: p.grenades, cups: p.cups, crates: p.crates ?? 0, title: p.title, mission: this.phase === 'ended' && p.mission ? { text: p.mission.text, args: p.mission.args, done: p.mission.done } : null, out: p.out, raised: p.raised,
        respawnIn: p.alive ? 0 : rest(p.respawnAt), shield: now < p.shieldUntil, ammoFor: rest(p.ammoUntil), doubleFor: rest(p.doubleUntil),
      })),
    };
  }
}
