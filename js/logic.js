// Κανόνες παιχνιδιού. Τρέχουν μόνο στο κινητό που έφτιαξε το δωμάτιο.
// Χωρίς κάμερα, δίκτυο ή DOM, ώστε να ελέγχονται με node --test.

export const RULES = {
  maxPlayers: 4,
  matchMs: 5 * 60 * 1000,
  countdownMs: 5000,
  maxHp: 100,
  respawnMs: 5000,
  shieldMs: 2000,
  headshot: 2,
};

export const WEAPONS = {
  pistol: { name: 'Πιστόλι', damage: 20, cooldownMs: 280, mag: Infinity, auto: false },
  rifle: { name: 'Τουφέκι', damage: 12, cooldownMs: 120, mag: 30, reloadMs: 2000, auto: true },
  // Τα σκάγια ανοίγουν: πετυχαίνει πιο εύκολα (spread), αλλά μόνο από κοντά (μέτρα).
  shotgun: { name: 'Καραμπίνα', damage: 70, minDamage: 10, fullRange: 2, zeroRange: 9, spread: 0.035, cooldownMs: 900, mag: 6, reloadMs: 2600, auto: false },
  sniper: { name: 'Sniper', damage: 80, cooldownMs: 1500, mag: 5, reloadMs: 3200, auto: false, zoom: 3 },
};

export const GRENADE = { perLife: 2, fuseMs: 2500, maxDamage: 90, minDamage: 20, fullRange: 2, zeroRange: 12 };

// Γεμάτο έως fullRange, πέφτει σταδιακά, μηδέν μετά το zeroRange.
function falloff(dist, max, min, fullRange, zeroRange) {
  if (!Number.isFinite(dist) || dist < 0 || dist > zeroRange) return 0;
  if (dist <= fullRange) return max;
  return Math.round(max - ((dist - fullRange) / (zeroRange - fullRange)) * (max - min));
}

export const grenadeDamage = (dist) => falloff(dist, GRENADE.maxDamage, GRENADE.minDamage, GRENADE.fullRange, GRENADE.zeroRange);
export const shotDamage = (w, dist) => (w.zeroRange ? falloff(dist, w.damage, w.minDamage, w.fullRange, w.zeroRange) : w.damage);

const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Παίκτης';
const validLook = (l) => Array.isArray(l) && l.length >= 1 && l.length <= 4 && l.every((c) => Array.isArray(c) && c.length === 4 && c.every((x) => typeof x === 'number' && x >= 0 && x <= 1));

export class Game {
  constructor(emit = () => {}) {
    this.emit = emit;
    this.players = new Map();
    this.phase = 'lobby'; // lobby | countdown | playing | ended
    this.startsAt = 0;
    this.endsAt = 0;
    this.live = new Map(); // χειροβομβίδες στον αέρα
  }

  join(id, name) {
    const known = this.players.get(id);
    if (known) {
      known.online = true;
      known.name = cleanName(name);
      return { ok: true };
    }
    if (this.phase === 'countdown' || this.phase === 'playing') return { ok: false, reason: 'started' };
    if (this.players.size >= RULES.maxPlayers) return { ok: false, reason: 'full' };
    this.players.set(id, {
      id, name: cleanName(name), look: null, online: true, ready: false,
      hp: RULES.maxHp, alive: true, kills: 0, deaths: 0, grenades: GRENADE.perLife,
      respawnAt: 0, shieldUntil: 0, lastShot: 0,
    });
    return { ok: true };
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'ended') this.players.delete(id);
    else p.online = false; // μπορεί να ξανασυνδεθεί χωρίς να χάσει το σκορ
  }

  setLook(id, look) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby' || !validLook(look)) return false;
    p.look = look;
    return true;
  }

  setReady(id) {
    const p = this.players.get(id);
    if (p) p.ready = true;
  }

  canStart() {
    const all = [...this.players.values()];
    return this.phase === 'lobby' && all.length >= 2 && all.every((p) => p.look !== null && p.ready && p.online);
  }

  start(now) {
    if (!this.canStart()) return false;
    for (const p of this.players.values()) {
      Object.assign(p, { hp: RULES.maxHp, alive: true, kills: 0, deaths: 0, grenades: GRENADE.perLife, respawnAt: 0, shieldUntil: 0, lastShot: 0 });
    }
    this.live.clear();
    this.phase = 'countdown';
    this.startsAt = now + RULES.countdownMs;
    this.endsAt = this.startsAt + RULES.matchMs;
    return true;
  }

  backToLobby() {
    if (this.phase !== 'ended') return false;
    this.phase = 'lobby';
    for (const [id, p] of this.players) if (!p.online) this.players.delete(id);
    return true;
  }

  // Μια σφαίρα που βρήκε στόχο. Τις άστοχες δεν τις στέλνει κανείς.
  shot(from, to, weapon, zone, now, dist) {
    const a = this.players.get(from);
    const w = Object.hasOwn(WEAPONS, weapon) ? WEAPONS[weapon] : null;
    if (this.phase !== 'playing' || !a || !w || !a.alive) return false;
    // Όριο ρυθμού βολής με ανοχή: ένα αργό κινητό στέλνει δύο-τρεις σφαίρες μαζί.
    const from0 = Math.max(a.lastShot, now - 600);
    if (from0 > now) return false;
    a.lastShot = from0 + w.cooldownMs * 0.9;
    const head = zone === 'head', dmg = shotDamage(w, dist);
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
    if (!t || t === a || !t.alive || !t.online) return false;
    if (now < t.shieldUntil) {
      this.emit({ e: 'blocked', by: a.id, to });
      return false;
    }
    t.hp = Math.max(0, t.hp - dmg);
    this.emit({ e: 'hit', by: a.id, to, dmg, head, weapon });
    if (t.hp === 0) {
      t.alive = false;
      t.deaths++;
      t.respawnAt = now + RULES.respawnMs;
      a.kills++;
      this.emit({ e: 'kill', by: a.id, to, head, weapon });
    }
    return true;
  }

  tick(now) {
    if (this.phase === 'countdown' && now >= this.startsAt) {
      this.phase = 'playing';
      this.emit({ e: 'go' });
    }
    if (this.phase !== 'playing') return;
    if (now >= this.endsAt) {
      this.phase = 'ended';
      this.emit({ e: 'end' });
      return;
    }
    for (const p of this.players.values()) {
      if (!p.alive && now >= p.respawnAt) {
        Object.assign(p, { alive: true, hp: RULES.maxHp, grenades: GRENADE.perLife, shieldUntil: now + RULES.shieldMs });
        this.emit({ e: 'respawn', to: p.id });
      }
    }
  }

  ranking() {
    return [...this.players.values()].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths);
  }

  // Χρόνοι ως υπόλοιπα: τα ρολόγια των κινητών δεν συμφωνούν μεταξύ τους.
  snapshot(now) {
    return {
      phase: this.phase,
      startsIn: Math.max(0, this.startsAt - now),
      left: Math.max(0, this.endsAt - now),
      canStart: this.canStart(),
      players: this.ranking().map((p) => ({
        id: p.id, name: p.name, look: p.look, online: p.online, ready: p.ready, hp: p.hp, alive: p.alive,
        kills: p.kills, deaths: p.deaths, grenades: p.grenades,
        respawnIn: p.alive ? 0 : Math.max(0, p.respawnAt - now), shield: now < p.shieldUntil,
      })),
    };
  }
}
