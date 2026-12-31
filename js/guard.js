// Ό,τι έρχεται από άλλο κινητό ελέγχεται πριν το αγγίξει η οθόνη. Λάθος μήνυμα απλά αγνοείται.
import { KINDS } from './foes.js';
import { MODES, STATIONS, WEAPONS, RULES, validLook } from './logic.js';

const PHASES = ['lobby', 'countdown', 'playing', 'ended'];
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const within = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
const isId = (id) => typeof id === 'string' && id.length <= 24;
const isName = (n) => typeof n === 'string' && n.length <= 14;

const validPlayer = (p) => isObject(p) && isId(p.id) && isName(p.name) && (p.look === null || validLook(p.look)) && within(p.hp, 1000) && within(p.maxHp, 1000) && Number.isFinite(p.score);
const validNight = (n) => isObject(n) && Array.isArray(n.cup) && Array.isArray(n.table) && n.table.length <= 100 && n.table.every((r) => isObject(r) && isId(r.id) && isName(r.name) && Number.isFinite(r.points));

export const validState = (s) => isObject(s) && PHASES.includes(s.phase) && Object.hasOwn(MODES, s.mode) && validNight(s.night)
  && Array.isArray(s.foes) && s.foes.length <= KINDS.length && s.foes.every((k) => KINDS.includes(k))
  && Array.isArray(s.players) && s.players.length <= RULES.maxPlayers && s.players.every(validPlayer);

export const validEvent = (e) => isObject(e) && typeof e.e === 'string' && (e.dmg === undefined || within(e.dmg, 1000))
  && (e.weapon === undefined || e.weapon === 'grenade' || e.weapon === 'drone' || Object.hasOwn(WEAPONS, e.weapon))
  && (e.kind === undefined || Object.hasOwn(STATIONS, e.kind));
