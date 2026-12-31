import { L, english, dec, setLang, translatePage } from './lang.js';
import { Game, DRONE, WEAPONS, GUNS, GRENADE, RULES, MODES, STATIONS, CRATE, crateDue, shotDamage, weaponsFor, allies } from './logic.js';
import { MISSION } from './missions.js';
import { Host, Client, cleanCode, newKey, isKey, idOf } from './net.js';
import { validState, validEvent } from './guard.js';
import { Vision, openCamera, keepCamera } from './vision.js';
import { TOO_DARK, learnLook, lookName, compare, twins, ALIKE, aimAt, boxQuad } from './vision-math.js';
import { unlock, play, hush, hum } from './sound.js';
import { Effects } from './fx.js';
import { say, warmVoice, voiceOn, setVoice } from './voice.js';
import { Drones, viewFrom } from './drones.js';
import { FOES, KINDS, cleanKinds, visitOf } from './foes.js';
import { Marks } from './marks.js';
import { Crate } from './crate.js';
import { Arsenal } from './arsenal.js';
import { BodyFx } from './bodyfx.js';
import { Cloak } from './cloak.js';
import { Tally, readStats, saveCup, saveDrones } from './stats.js';
import { capture, keep, photos, clearPhotos, sharePhoto, lastStill } from './shots.js';
import { fillScreen } from './fullview.js';
import { needsView, startView } from './view.js';
import { testing, setTesting, misses, tallyMisses, clearMisses, reason, keepMiss, shareMisses, speed, WHY } from './blackbox.js';

const $ = (id) => document.getElementById(id);
translatePage();
$('lang').textContent = english ? 'Ελληνικά' : 'English';
$('lang').lang = english ? 'el' : 'en';
$('lang').onclick = () => { if (busy) return; try { localStorage.name = $('name').value.trim(); } catch { /* ιδιωτική περιήγηση */ } setLang(english ? 'el' : 'en'); };
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const fill = fillScreen($('play'), $('swipe'), standalone);
const show = (screen) => { if (document.body.dataset.screen === screen) return; document.body.dataset.screen = screen; $('leave').close(); scrollTo(0, 0); fill(screen === 'game' || screen === 'scan'); };
// Δείγμα μπλούζας με τα χρώματά της στις πραγματικές αναλογίες.
function shirt(look) {
  if (!look) return 'none';
  let at = 0;
  const total = look.reduce((t, c) => t + c[3], 0);
  const stops = [...look].sort((x, y) => y[3] - x[3]).map(([r, g, b, w]) => `rgb(${[r, g, b].map((x) => Math.round(x * 255)).join(' ')}) ${at}% ${(at += (100 * w) / total)}%`);
  return `linear-gradient(${stops.join(', ')})`;
}
// Όχι sessionStorage.key: στο Safari αυτό είναι η μέθοδος key() και το κλειδί χάνεται, οπότε κανένα iPhone δεν μπαίνει σε δωμάτιο.
if (!isKey(sessionStorage.getItem('secret'))) sessionStorage.setItem('secret', newKey());
const key = sessionStorage.getItem('secret');                 // το ξέρει μόνο αυτό το κινητό και όποιο τρέχει το παιχνίδι
let me = '';                                    // το αποτύπωμα του κλειδιού, που το βλέπουν όλοι
const known = globalThis.crypto?.subtle ? idOf(key).then((id) => { me = id; }) : Promise.resolve(); // χωρίς https δεν ανοίγει ούτε η κάμερα

let game = null, host = null, client = null;   // game και host υπάρχουν μόνο σε όποιον έφτιαξε το δωμάτιο
let code = '', state = null, stateAt = 0, visionState = 0, busy = false;
const myLooks = new Map();                      // μπλούζες όπως τις είδε η δική μου κάμερα
const vision = new Vision($('cam'));
startView($('cam'), $('view'), needsView(navigator.userAgent, navigator.maxTouchPoints));
const fx = new Effects({ stage: $('stage'), cam: $('cam'), gun: $('gun'), body: $('gunbody'), scope: $('scope'), cross: $('cross'), grenade: $('nade'), canvas: $('fx'), world: [$('view'), $('holes'), $('air'), $('drop'), $('body'), $('cloak')] });
const marks = new Marks({ canvas: $('holes'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1) });

const arsenal = new Arsenal({ canvas: $('gl'), stage: $('stage'), video: $('cam'), pose: () => fx.pose });
fx.arsenal = arsenal;
arsenal.onlost = () => $('play').classList.remove('live'); // χάθηκε η κάρτα γραφικών: πίσω στις εικόνες
let arming = null;
function loadArsenal() {
  arming ??= arsenal.load().then(() => { $('play').classList.add('live'); if (document.body.dataset.screen === 'game') { arsenal.equip(weapon); arsenal.start(); } }).catch((e) => { console.warn('3D weapons unavailable, using images', e); });
}

// Το όπλο ακολουθεί τη στροφή του κινητού με λίγη καθυστέρηση, σαν να έχει βάρος.
let facing = null, facedAt = 0;
addEventListener('deviceorientation', (e) => {
  if (e.alpha === null || e.beta === null) return;
  const v = viewFrom(e.alpha, e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0), now = performance.now(), dt = (now - facedAt) / 1000;
  if (facing && dt > 0.004 && dt < 0.2) { const d = v.ahead.map((x, i) => x - facing[i]), on = (a) => (d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) / dt * 57; arsenal.turn(on(v.right), on(v.up)); }
  facing = v.ahead; facedAt = now;
  marks.turn(v); crate.turn(v);
});

const body = new BodyFx({
  canvas: $('body'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1),
  info: (id) => { const p = id !== me && player(id); return p ? { ...p, friend: allies(state.mode, self(), p), wait: Math.ceil((p.respawnIn - (Date.now() - stateAt)) / 1000) } : null; },
});

// Όποιος είναι εκτός δεν φαίνεται στην εικόνα μέχρι να ξαναμπεί.
const cloak = new Cloak({ canvas: $('cloak'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1), info: (id) => (id !== me && player(id)) || null });
vision.wide = () => {
  if (state?.phase !== 'playing' || solo) return 0;
  const rest = state.players.filter((p) => p.id !== me && p.online);
  return rest.every((p) => p.alive) ? 0 : !rest.some((p) => p.alive && !allies(state.mode, self(), p)) ? 1 : cloak.sees ? 2 : 4; // χωρίς ζωντανό αντίπαλο δεν υπάρχει τίποτα άλλο να κοιτάξει
};

const player = (id) => state?.players.find((p) => p.id === id);
const self = () => player(me);
const nameOf = (id, foe) => (id === null ? FOES[foe]?.name ?? FOES.drone.name : id === me ? L`εσύ` : player(id)?.name ?? '?');
vision.roster = () => (state?.players ?? []).map((p) => ({ id: p.id, self: p.id === me, looks: p.look ? [p.look, ...(myLooks.has(p.id) ? [myLooks.get(p.id)] : [])] : [] }));

let toastTimer;
function toast(text, ms = 3000) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => { $('toast').textContent = ''; }, ms);
}

// ---------- Είσοδος ----------
const VERSION = 'v27'; // φαίνεται κάτω στο μενού και σε κάθε σφάλμα, για να ξέρουμε από μια φωτογραφία ποια έκδοση τρέχει. Αλλάζει σε κάθε ανέβασμα, μαζί με αυτήν στο index.html.
const page = $('version')?.textContent; // λείπει αν η σελίδα ήρθε παλιά από τη μνήμη και μόνο ο κώδικας είναι νέος
if (page) $('version').textContent = VERSION;
try { sessionStorage.removeItem('key'); } catch { /* ιδιωτική περιήγηση */ } // έμεινε από παλιά έκδοση

// Καρτέλα που έμεινε ανοιχτή ή παλιά αρχεία στη μνήμη: αν βγήκε νέα έκδοση, τη φέρνει μόνη της. Ποτέ μέσα σε δωμάτιο, και μία φορά για κάθε έκδοση.
async function freshen() {
  const idle = () => !busy && !state && !host && !client && document.visibilityState === 'visible' && (document.body.dataset.screen === 'home' || (fromLink && document.body.dataset.screen === 'enter'));
  if (!idle()) return;
  try {
    const now = /id="version"[^>]*>(v\d+)</.exec(await (await fetch('./', { cache: 'no-store' })).text())?.[1];
    if (!now || (now === VERSION && now === page) || sessionStorage.getItem('fresh') === now) return;
    const ours = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && /\.(js|css)$/.test(u) && !u.includes('/vendor/'));
    await Promise.all(ours.map((u) => fetch(u, { cache: 'reload' })));
    if (!idle()) return;
    sessionStorage.setItem('fresh', now);
    if ($('name').value.trim()) localStorage.name = $('name').value.trim();
    location.reload();
  } catch { /* χωρίς internet: μένει αυτή που έχουμε */ }
}
const fromLink = cleanCode(location.hash);
freshen();
document.addEventListener('visibilitychange', freshen);
addEventListener('pageshow', (e) => { if (e.persisted) freshen(); });
try { $('name').value = localStorage.name ?? ''; } catch { /* ιδιωτική περιήγηση */ }

function explain(e) {
  const type = e?.type ?? e?.name;
  return {
    NoCameraApi: L`Εδώ δεν ανοίγει η κάμερα. Άνοιξε το link στο Safari ή στο Chrome, όχι μέσα από Messenger, Viber ή Instagram.`,
    NotAllowedError: L`Χρειάζεται άδεια για την κάμερα. Δώσε την από τις ρυθμίσεις του browser για αυτή τη σελίδα και δοκίμασε ξανά.`,
    NotFoundError: L`Δεν βρέθηκε κάμερα σε αυτή τη συσκευή.`,
    NotReadableError: L`Κάποια άλλη εφαρμογή χρησιμοποιεί την κάμερα. Κλείσε την και δοκίμασε ξανά.`,
    'peer-unavailable': L`Δεν υπάρχει δωμάτιο με αυτόν τον κωδικό. Έλεγξε τον, κάντε και οι δύο ανανέωση στη σελίδα και δοκίμασε ξανά.`,
    closed: L`Το δωμάτιο έκλεισε.`,
    full: L`Το δωμάτιο έχει ήδη 6 παίκτες.`,
    started: L`Το παιχνίδι έχει ξεκινήσει. Μπες μόλις τελειώσει ο γύρος.`,
    asleep: L`Δεν ήρθε απάντηση από το κινητό που έφτιαξε το δωμάτιο. Κάντε και οι δύο ανανέωση, φτιάξτε καινούργιο δωμάτιο και δοκίμασε ξανά.`,
    unreachable: L`Τα κινητά βρέθηκαν, αλλά το δίκτυο δεν τα αφήνει να μιλήσουν μεταξύ τους. Κλείστε το VPN, μην είστε σε Wi-Fi για επισκέπτες, ή ανοίξτε hotspot από ένα κινητό.`,
  }[type] ?? (e?.camera ? L`Δεν άνοιξε η κάμερα. Κλείσε τις άλλες εφαρμογές και δοκίμασε ξανά.` : null) ?? L`Δεν έγινε σύνδεση. Έλεγξε το internet και δοκίμασε ξανά.`;
}

// Μία σελίδα για ό,τι γράφεις πριν μπεις: κωδικός και όνομα, ή μόνο το όνομα.
let asks = 'join', pressed = null;
function ask(what, focus = true) {
  asks = what;
  $('enter').dataset.asks = what;
  $('enter').classList.toggle('named', what === 'create' && !!$('name').value.trim()); // το όνομα το ξέρουμε ήδη
  if (what === 'create') drawPlan();
  $('enterTitle').textContent = { create: L`Φτιάξε παιχνίδι`, join: L`Μπες σε παιχνίδι`, name: L`Το όνομά σου` }[what];
  $('join').textContent = { create: L`Φτιάξε το`, join: L`Μπες`, name: L`Εντάξει` }[what];
  problem('');
  show('enter');
  scrollTo(0, 0);
  if (focus && what !== 'create') (what === 'join' && !$('code').value ? $('code') : $('name')).focus(); // μέσα στο πάτημα, αλλιώς το iPhone δεν ανοίγει πληκτρολόγιο
}
function problem(text) { $('homeError').textContent = $('enterError').textContent = text; }
function showName() { const name = $('name').value.trim(); $('who').hidden = !name; $('who').lastElementChild.textContent = name; }

async function enter(connect, button) {
  if (busy) { if (button === pressed) client?.stop?.(); return; } // δεύτερο πάτημα: άκυρο
  const name = $('name').value.trim();
  if (!name) { $('enter').classList.remove('named'); problem(L`Γράψε πρώτα το όνομά σου.`); $('name').focus(); return; }
  document.activeElement?.blur(); // κλείνει το πληκτρολόγιο
  try { localStorage.name = name; } catch { /* ιδιωτική περιήγηση */ }
  busy = true;
  state = null;
  unlock(); warmVoice();
  Drones.askSensors(); // για την κίνηση του όπλου, το iPhone το θέλει μέσα στο πάτημα
  loadArsenal();
  problem('');
  showName();
  pressed = button;
  const face = button.querySelector('b') ?? button, label = face.textContent;
  face.textContent = L`Σύνδεση…`;
  try {
    if (!$('cam').srcObject) { await openCamera($('cam')); keepCamera($('cam')); }
    await known;
    await connect(name);
    loadVision();
  } catch (e) {
    console.warn('enter', e);
    stopHost(); client?.close(); client = null;
    problem(e.type === 'stopped' ? '' : `${explain(e)} (${[VERSION, e.type ?? e.name ?? 'Error', e.trace ?? (e.type ? '' : String(e.message ?? '').slice(0, 60))].filter(Boolean).join(' ')})`); // τα γράμματα εξηγούνται στο trace του net.js
    if (document.body.dataset.screen !== 'enter') show('home');
  }
  face.textContent = label;
  pressed = null;
  busy = false;
}

// ---------- Ποιος τρέχει το παιχνίδι ----------
// Ο host στέλνει σε όλους ό,τι χρειάζεται για να συνεχίσει άλλος αν χαθεί. Αλλάζει μόνο αυτό: ο κωδικός, το σκορ και ο χρόνος μένουν.
let beat = null, saved = null, savedAt = 0;
const RESUME_MS = 10 * 60 * 1000;
function remember(epoch) { try { sessionStorage.room = JSON.stringify({ code, epoch, at: Date.now(), save: saved }); } catch { /* ιδιωτική περιήγηση */ } }
function lastRoom() { try { const r = JSON.parse(sessionStorage.room ?? 'null'); return r && Date.now() - r.at < RESUME_MS ? r : null; } catch { return null; } }

function backUp() {
  saved = game.save(Date.now(), me); savedAt = Date.now();
  host.broadcast({ t: 'save', g: saved });
  remember(host.epoch);
}

async function startHost(load, roomCode, epoch) {
  const h = new Host({
    onJoin: (pid, n) => { if (pid === me) return { ok: false, reason: 'self' }; const r = game.join(pid, n); if (r.ok) setTimeout(() => { sync(); if (game) backUp(); }, 0); return r; },
    onLeave: (pid) => { game.leave(pid); sync(); },
    onMessage: handle,
    onKnock: (trace) => { if (document.body.dataset.screen === 'lobby') toast(L`Κάποιος προσπαθεί να μπει, αλλά δεν τα καταφέρνει (${trace})`, 15000); },
    onYield: (next) => { stopHost(); follow(next).resume(); },
  });
  host = h;
  try { code = await h.open(roomCode, epoch); } catch (e) { if (host === h) host = null; throw e; }
  if (host !== h) throw new Error('left'); // έφυγε όσο άνοιγε
  game = load((ev) => { host.broadcast({ t: 'ev', ev }); if (ev.e === 'kill') savedAt = 0; onEvent(ev); });
  document.body.classList.add('host');
  let last = Date.now();
  beat = setInterval(() => {
    const before = game.phase, now = Date.now();
    if (now - last > 3000) game.shift(now - last);
    last = now;
    game.tick(now);
    if (game.phase !== before || now - stateAt > 500) sync();
    if (game.phase !== before || now - savedAt > 1000) backUp();
  }, 100);
}

function stopHost() {
  clearInterval(beat);
  host?.close();
  host = game = null;
  document.body.classList.remove('host');
}

function follow(epoch) {
  client = new Client({
    code, epoch, key, name: $('name').value.trim(),
    onMessage: (m) => { if (m.t === 'state') { if (validState(m.s)) onState(m.s); } else if (m.t === 'ev') { if (validEvent(m.ev)) onEvent(m.ev); } else if (m.t === 'save') { saved = m.g; remember(client.epoch); } else if (m.t === 'closed') goHome(explain({ type: 'closed' })); },
    onStatus: (st, reason) => {
      if (st === 'lost') toast(L`Χάθηκε η σύνδεση. Προσπαθώ ξανά…`, 0);
      else if (st === 'refused') goHome(explain({ type: reason }));
      else { toast(''); if (visionState === 1) send({ t: 'ready', cups: readStats().cups }); }
    },
    // Ο πρώτος στη σειρά αναλαμβάνει μετά από μία αποτυχία, οι επόμενοι περιμένουν μήπως πρόλαβε εκείνος.
    onLead: (tries) => {
      const turn = saved ? Game.heir(saved, me) : -1;
      if (turn < 0 || tries < 1 + Math.min(turn, 2) * 2 || document.visibilityState !== 'visible') return false;
      takeOver(saved, client.epoch + 1);
      return true;
    },
  });
  return client;
}
function forget() { saved = null; $('resume').hidden = true; try { delete sessionStorage.room; } catch { /* ιδιωτική περιήγηση */ } }

async function takeOver(save, epoch) {
  client?.close(); client = null;
  const visit = visits;
  try { await startHost((emit) => Game.load(save, Date.now(), emit), code, epoch); } catch (e) {
    if (visit !== visits) return;
    console.warn('take over', e);
    follow(epoch).resume(); // πρόλαβε άλλος, ή δεν έχουμε internet
    return;
  }
  game.join(me, $('name').value.trim());
  if (visionState === 1) game.setReady(me, readStats().cups);
  const mine = game;
  setTimeout(() => { if (game !== mine) return; for (const p of [...game.players.keys()]) if (p !== me && !host.conns.has(p)) game.leave(p); sync(); }, 12000); // όσοι δεν ακολούθησαν
  toast(L`Το παιχνίδι συνεχίζει από το δικό σου κινητό`, 2500);
  sync(); backUp();
}

async function createRoom(name) {
  forget();
  await startHost((emit) => new Game(emit));
  game.join(me, name);
  game.setMode(plan.mode); game.setFoes(plan.foes);
  openLobby();
  sync();
}

async function joinRoom(name, epoch = 0, patient = true) {
  code = cleanCode($('code').value);
  if (code.length !== 5) throw { type: 'peer-unavailable' };
  await follow(epoch).open(patient, (type, trace, away) => {
    if (type === 'peer-unavailable') return;
    problem(`${away ? L`Το κινητό που έφτιαξε το δωμάτιο βγήκε από το παιχνίδι. Μόλις το ανοίξει ξανά, μπαίνεις μόνος σου.` : L`Αργεί να απαντήσει το άλλο κινητό. Δοκιμάζω ξανά…`} (${trace})`);
    if (pressed) pressed.textContent = L`Άκυρο`;
  });
  problem('');
  if (!state || state.phase === 'lobby') openLobby(); // αλλιώς γυρίζει κατευθείαν στον αγώνα
}

// Η σελίδα έκλεισε ή ανανεώθηκε στη μέση: πρώτα ψάχνει αν συνεχίζουν οι άλλοι, αλλιώς το ξανανοίγει από εκεί που έμεινε.
async function resumeRoom(name) {
  const r = lastRoom();
  if (!r) throw { type: 'peer-unavailable' };
  $('code').value = r.code;
  try { await joinRoom(name, r.epoch, false); } catch (e) {
    if (!r.save || !['peer-unavailable', 'unreachable', 'asleep'].includes(e.type)) throw e;
    saved = r.save;
    await takeOver(r.save, r.epoch + 1);
    if (!state || state.phase === 'lobby') openLobby();
  }
}
$('resume').hidden = !lastRoom() || !$('name').value;
$('resume').onclick = () => enter(resumeRoom, $('resume'));

$('create').onclick = () => { if (!busy) ask('create'); }; // πρώτα διαλέγει τι θα παίξουν
$('goJoin').onclick = () => { if (!busy) ask('join'); };
$('who').onclick = () => { if (!busy) ask('name'); };
$('joinForm').onsubmit = (e) => {
  e.preventDefault();
  if (asks === 'join' && !busy && cleanCode($('code').value).length !== 5) { problem(L`Ο κωδικός έχει 5 γράμματα ή αριθμούς.`); $('code').focus(); return; }
  if (asks !== 'name') { enter(asks === 'join' ? joinRoom : createRoom, $('join')); return; }
  const name = $('name').value.trim();
  if (!name) { problem(L`Γράψε πρώτα το όνομά σου.`); $('name').focus(); return; }
  try { localStorage.name = name; } catch { /* ιδιωτική περιήγηση */ }
  showName(); show('home');
};
showName();
if (fromLink) { $('code').value = fromLink; if ($('resume').hidden) ask('join', false); } // από link ή QR: μένει μόνο ένα πάτημα

// ---------- Έξοδος ----------
function leaveGame() { release(); setScope(false); arsenal.stop(); body.stop(); cloak.stop(); stopSwarm(); marks.clear(); noCrate(); }

// Πίσω στην αρχική. Ο κωδικός μένει γραμμένος, για να ξαναμπείς με ένα πάτημα.
let visits = 0; // αλλάζει κάθε φορά που φεύγεις, για να σταματά ό,τι είχε αρχίσει για το προηγούμενο δωμάτιο
function goHome(error = '') {
  visits++;
  forget();
  leaveGame();
  $('code').value = client && !error ? code : '';
  client?.close({ t: 'quit' });
  clearInterval(beat);
  host?.close({ t: 'closed' });
  client = host = game = state = null;
  scanning = null; photo = null; vision.scan = false;
  document.body.classList.remove('host');
  wakeLock?.release().catch(() => {}); wakeLock = null;
  toast('');
  problem(error);
  show('home');
}

// Ρωτάει πρώτα, για να μη φεύγει κανείς κατά λάθος. Το μεγάλο κουμπί είναι να μείνεις.
function askLeave() {
  if (solo) { endDrones(); return; }
  if (!state) return;
  release();
  const inMatch = document.body.dataset.screen === 'game', others = state.players.filter((p) => p.online && p.id !== me).length;
  if (!inMatch && !(game && others)) { goHome(); return; }
  $('leaveTitle').textContent = !inMatch ? L`Κλείνει το δωμάτιο;` : game ? L`Τέλος του αγώνα;` : L`Φεύγεις από τον αγώνα;`;
  $('leaveInfo').textContent = !inMatch ? L`Το έφτιαξες εσύ, οπότε θα βγουν και οι άλλοι.` : game ? L`Σταματά για όλους και γυρνάτε στο δωμάτιο. Αυτό το σκορ δεν μετράει.` : others > 1 ? L`Οι άλλοι συνεχίζουν. Ξαναμπαίνεις με τον ίδιο κωδικό.` : L`Ο αγώνας σταματά και αυτό το σκορ δεν μετράει.`;
  $('stay').textContent = inMatch ? L`Συνέχισε` : L`Μείνε`;
  $('goAway').textContent = !inMatch ? L`Κλείσε το` : game ? L`Πίσω στο δωμάτιο` : L`Φύγε`;
  $('goAway').onclick = () => { if (inMatch && game) { if (game.abort()) { sync(); backUp(); } $('leave').close(); } else goHome(); };
  $('leave').showModal();
}
$('stay').onclick = () => $('leave').close();
$('quit').onclick = askLeave;
for (const b of document.querySelectorAll('.leave')) b.onclick = askLeave;

// Το iPhone παγώνει τη σελίδα μόλις ανοίξεις άλλη εφαρμογή, οπότε εκείνη την ώρα δεν μπαίνει κανείς. Το λέει μόλις γυρίσεις.
let awayAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { awayAt = Date.now(); return; }
  if (game && document.body.dataset.screen === 'lobby' && Date.now() - awayAt > 3000) toast(L`Όσο είσαι σε άλλη εφαρμογή δεν μπορεί να μπει κανείς. Κράτα ανοιχτό το παιχνίδι μέχρι να μπουν όλοι.`, 7000);
});

// ---------- Στατιστικά, εκφωνητής, εγκατάσταση ----------
$('voice').checked = voiceOn();
$('voice').onchange = (e) => { setVoice(e.target.checked); if (e.target.checked) { warmVoice(); setTimeout(() => say(L`Έτοιμος!`), 200); } };
$('testmode').checked = testing();
$('testmode').onchange = (e) => setTesting(e.target.checked);
$('openStats').onclick = () => {
  const s = readStats(), top = Object.entries(s.guns).sort((x, y) => y[1] - x[1])[0]?.[0], pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const rows = [[L`Κούπες`, s.cups], [L`Αγώνες`, s.games], [L`Νίκες`, `${s.wins} (${pct(s.wins, s.games)})`], ['Kills', s.kills], [L`Θάνατοι`, s.deaths], ['Headshot', s.heads], [L`Ευστοχία`, pct(Math.min(s.hits, s.shots), s.shots)], [L`Kills στη σειρά`, s.streak],
    [L`Αγαπημένο όπλο`, top ? (top === 'grenade' ? L`Χειροβομβίδα` : WEAPONS[top]?.name) : '–'], [L`Πιο γρήγορη μονομαχία`, s.reaction ? `${(s.reaction / 1000).toFixed(2).replace('.', dec)}″` : '–'], [L`Ρεκόρ στην προπόνηση`, s.drones || '–']];
  $('statRows').replaceChildren(...rows.map(([k, v]) => { const tr = document.createElement('tr'); tr.append(cell(k), cell(v)); return tr; }));
  show('stats');
};
$('closeStats').onclick = () => show('home');
$('openHelp').onclick = () => show('help');
$('openSettings').onclick = () => show('settings');
for (const b of document.querySelectorAll('.back')) b.onclick = () => { if (busy) { if (!client?.stop) return; client.stop(); } problem(''); try { $('name').value ||= localStorage.name ?? ''; } catch { /* ιδιωτική περιήγηση */ } showName(); show('home'); }; // όσο συνδέεται, το Πίσω ακυρώνει
addEventListener('click', (e) => { if (e.target.closest('.page button')) play('empty'); }); // μόνο αφού ξεκλειδώσει ο ήχος, για να μην κόβει τη μουσική σου από την αρχική

const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
let installer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; $('install').hidden = false; });
$('install').hidden = standalone || !iPhone;
$('install').onclick = async () => {
  if (installer) { installer.prompt(); installer = null; $('install').hidden = true; return; }
  $('installHelp').hidden = !$('installHelp').hidden;
};
if (navigator.serviceWorker && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch((e) => console.warn('sw', e));

async function loadVision() {
  if (visionState === 1) { send({ t: 'ready', cups: readStats().cups }); return; }
  try {
    await vision.load((p) => { visionState = Math.min(0.99, p); renderLobby(); });
    visionState = 1;
    send({ t: 'ready', cups: readStats().cups });
    vision.start();
    renderLobby();
  } catch (e) {
    console.error('vision load', e);
    visionState = -1;
    renderLobby();
  }
}

// ---------- Μηνύματα ----------
function send(m) { if (solo) { if (m.t === 'throw') solo.grenades--; } else if (game) handle(me, m); else client?.send(m); }

const foeOf = (foe) => (typeof foe === 'string' && Object.hasOwn(FOES, foe) ? foe : 'drone');
function handle(pid, m) { // τρέχει μόνο στο κινητό που έφτιαξε το δωμάτιο
  if (!game) return;
  const now = Date.now();
  if (m.t === 'ready') game.setReady(pid, m.cups);
  else if (m.t === 'look') game.setLook(m.id, m.look);
  else if (m.t === 'shot') game.shot(pid, m.to, m.w, m.zone, now, m.dist, m.rt, m.ago);
  else if (m.t === 'throw') game.throwGrenade(pid, now);
  else if (m.t === 'boom') game.explode(pid, m.hits, now);
  else if (m.t === 'take') game.take(pid, m.kind, now);
  else if (m.t === 'sting') game.droneHit(pid, m.dmg, now, foeOf(m.foe));
  else if (m.t === 'downed') game.droneDown(pid, foeOf(m.foe), now);
  else if (m.t === 'crate') game.crate(pid, now);
  else if (m.t === 'quit') { game.quit(pid); backUp(); }
  else if (m.t === 'early') game.early(pid, now);
  else if (m.t === 'raised') game.setRaised(pid, m.on);
  else if (m.t === 'team' && (m.id === pid || pid === me)) game.switchTeam(m.id);
  else if (m.t === 'mode' && pid === me) game.setMode(m.mode);
  else if (m.t === 'stations' && pid === me) game.setStations(m.on);
  else if (m.t === 'foes' && pid === me) game.setFoes(m.kinds);
  else return;
  syncing ||= setTimeout(sync, 80);
}

// Με 6 παίκτες σε ριπή έρχονται ως 50 μηνύματα το δευτερόλεπτο. Η κατάσταση φεύγει μαζεμένη, τα χτυπήματα και τα kills φεύγουν αμέσως.
let syncing = 0;
function sync() {
  clearTimeout(syncing); syncing = 0;
  if (!game) return;
  const s = game.snapshot(Date.now());
  const own = (pid) => ({ ...s, mission: game.missionOf(pid) }); // η αποστολή του καθενός πάει μόνο στο κινητό του
  host.each((pid) => ({ t: 'state', s: own(pid) }));
  onState(own(me));
}

function onState(s) {
  const prev = state?.phase, order = state?.mission && orders(state.mission);
  if (s.duel?.state === 'lower') drawAt = null; // νέος γύρος, ή ο ίδιος από την αρχή σε άλλο κινητό
  state = s;
  stateAt = Date.now();
  if (s.phase !== prev) {
    if (s.phase === 'countdown' || (s.phase === 'playing' && prev !== 'countdown')) beginMatch();
    else if (s.phase === 'ended') showResults();
    else if (s.phase === 'lobby' && prev) { leaveGame(); openLobby(); }
  }
  if (order && s.mission && prev === 'playing' && orders(s.mission) !== order) { play('took'); toast(L`Νέα μυστική αποστολή: ${orders(s.mission)}`, 5000); }
  if (s.phase === 'lobby') renderLobby(); else if (s.phase !== 'ended') renderHud();
}

const orders = (m) => L(m.text, ...m.args);

// ---------- Δωμάτιο ----------
function openLobby() {
  const url = `${location.origin}${location.pathname}#${code}`;
  $('roomCode').textContent = code;
  const q = qrcode(0, 'M');
  q.addData(url); q.make();
  $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  $('share').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Camera Shooter', text: L`Έλα να παίξουμε. Κωδικός: ${code}`, url });
      else { await navigator.clipboard.writeText(url); toast(L`Το link αντιγράφηκε`); }
    } catch { /* ο χρήστης έκλεισε το παράθυρο */ }
  };
  show('lobby');
  stayAwake(); // αν σβήσει η οθόνη όσο περιμένει, δεν μπορεί να μπει κανείς
  renderLobby();
}

const cups = (n) => `${n} ${n === 1 ? L`κούπα` : L`κούπες`}`;
function renderLobby() {
  if (!state || document.body.dataset.screen !== 'lobby') return;
  const free = RULES.maxPlayers - state.players.length;
  $('players').replaceChildren(...state.players.map((p) => {
    const li = document.createElement('li'), box = document.createElement('i'), text = document.createElement('div');
    const b = document.createElement('b'), small = document.createElement('small');
    box.className = 'shirt';
    if (p.look) { box.classList.add('on'); box.style.background = shirt(p.look); }
    b.textContent = p.id === me ? L`${p.name} (εσύ)` : p.name;
    small.textContent = !p.ready
      ? (p.id === me ? (visionState < 0 ? L`Η αναγνώριση δεν φόρτωσε` : L`Φορτώνει ${Math.round(visionState * 100)}%`) : L`Φορτώνει…`)
      : !p.look ? L`Θέλει σκανάρισμα` : L`Έτοιμος, ${lookName(p.look)}`;
    if (p.cups) small.textContent += ` · ${cups(p.cups)}`;
    text.append(b, small);
    li.append(box, text);
    if (state.mode === 'teams') {
      const t = document.createElement('button');
      t.className = `team side-${p.team}`; t.textContent = p.team === 'a' ? L`Α` : L`Β`; t.ariaLabel = L`Αλλαγή ομάδας: ${p.name}`;
      t.disabled = !game && p.id !== me;
      t.onclick = () => send({ t: 'team', id: p.id });
      li.append(t);
    }
    if (p.id !== me) {
      const btn = document.createElement('button');
      btn.textContent = p.look ? L`Ξανά` : L`Σκάναρε`;
      btn.disabled = visionState !== 1;
      btn.onclick = () => openScan(p.id);
      li.append(btn);
    }
    return li;
  }), ...(free ? [Object.assign(document.createElement('li'), { className: 'empty', textContent: L`Ελεύθερες θέσεις: ${free}` })] : []));
  modePick.draw(state.mode, !!game);
  const { played, total, table } = state.night;
  $('night').textContent = played ? L`Βραδιά, αγώνας ${played + 1} από ${total}: ${table.map((r) => `${r.name} ${r.points}`).join(', ')}` : L`Σε ${total} αγώνες, όποιος μαζέψει τους περισσότερους βαθμούς παίρνει την κούπα.`;
  $('stationsRow').hidden = state.mode === 'duel';
  $('stations').checked = state.stations; $('stations').disabled = !game;
  foePick.draw(state.foes, state.mode, !!game);
  $('start').disabled = !state.canStart;
  const need = MODES[state.mode].min - state.players.length;
  $('lobbyHint').textContent = visionState < 0 ? L`Η αναγνώριση δεν φόρτωσε. Κάνε ανανέωση στη σελίδα και ξαναμπές.` : {
    players: need === 1 ? L`Χρειάζεται ένας ακόμα παίκτης.` : L`Χρειάζονται ${need} ακόμα παίκτες.`,
    looks: L`Σκανάρετε ο ένας τη μπλούζα του άλλου.`,
    loading: L`Περιμένουμε να φορτώσουν όλοι.`,
    teams: L`Χρειάζεται τουλάχιστον ένας σε κάθε ομάδα.`,
  }[state.missing] ?? (game ? L`Όλοι έτοιμοι.` : L`Όλοι έτοιμοι. Ξεκινά όποιος έφτιαξε το δωμάτιο.`);
  const alike = lookalikes();
  if (game && state.players.length === 1) $('lobbyHint').textContent += ` ${L`Κράτα ανοιχτό το παιχνίδι μέχρι να μπουν όλοι.`}`;
  if (alike) $('lobbyHint').textContent += ` ${L`Μοιάζουν πολύ οι μπλούζες: ${alike[0]} και ${alike[1]}. Καλύτερα να αλλάξει ο ένας.`}`;
}

// Όσο περισσότεροι παίζουν, τόσο πιο εύκολα βρίσκονται δύο ίδιες μπλούζες. Το βλέπουν όλοι πριν ξεκινήσει ο αγώνας.
let alikeKey = '', alikePair = null;
function lookalikes() {
  const key = JSON.stringify(state.players.map((p) => [p.id, p.look]));
  if (key !== alikeKey) { alikeKey = key; alikePair = twins(state.players); }
  return alikePair?.map((id) => player(id).name);
}

// Εικονίδια των παιχνιδιών: στόχαστρο, σπαθιά, δύο μπλούζες, νύχια, αστέρι.
const SHIRT = 'M8 4 3 6.5l1.4 4L6 10v9h8v-9l1.6.5 1.4-4L12 4c-.8 1.4-3.2 1.4-4 0z';
const ICON = {
  ffa: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  duel: '<path d="M4 4l14 14M20 4 6 18M3 15.5 8.5 21M21 15.5 15.5 21"/>',
  teams: `<path d="${SHIRT}" transform="translate(-1.5 0)"/><path d="M16.5 5.2 21.5 7l-1.4 4-1.6-.500V19H15"/>`,
  zombies: '<path d="M4 4c.5 7 2.5 12 6 16M10 3.500c.5 7 2.8 12.5 6.5 16.500M16 4c.4 5.5 2 10 4.5 13"/>',
  wanted: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.100L6.4 20l1.2-6.200L3 9.500l6.3-.8z"/>',
};
// Οι ίδιες επιλογές φαίνονται δύο φορές: πριν ανοίξει το δωμάτιο και μέσα σε αυτό.
function modePicker(box, pick) {
  const grid = document.createElement('div'), info = document.createElement('p');
  grid.className = 'modes'; grid.role = 'group'; grid.ariaLabel = L`Τρόπος παιχνιδιού`;
  grid.append(...Object.entries(MODES).map(([k, m]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.mode = k; b.innerHTML = `<svg class="line" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`; b.append(m.name);
    b.onclick = () => pick(k);
    return b;
  }));
  box.append(grid, info);
  return { draw(mode, mine) {
    for (const b of grid.children) { b.setAttribute('aria-pressed', b.dataset.mode === mode); b.disabled = !mine; }
    info.textContent = MODES[mode].info;
  } };
}
function foePicker(box, pick) {
  const title = document.createElement('h3'), grid = document.createElement('div'), info = document.createElement('p');
  let now = [];
  const button = (key, text, next) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.foe = key; b.append(text); b.onclick = () => pick(next());
    return b;
  };
  title.textContent = L`Έξτρα αντίπαλοι`;
  grid.className = 'foes'; grid.role = 'group'; grid.ariaLabel = L`Έξτρα αντίπαλοι`;
  grid.append(button('none', L`Κανένας`, () => []), button('all', L`Όλοι`, () => KINDS), ...KINDS.map((k) => {
    const b = button(k, FOES[k].many, () => (now.includes(k) ? now.filter((x) => x !== k) : [...now, k]));
    b.prepend(Object.assign(new Image(), { src: `img/pick-${k}.webp`, alt: '' }));
    return b;
  }));
  box.append(title, grid, info);
  return { draw(kinds, mode, mine) {
    now = kinds;
    const duel = mode === 'duel';
    grid.hidden = duel;
    for (const b of grid.children) { const k = b.dataset.foe; b.setAttribute('aria-pressed', k === 'none' ? !kinds.length : k === 'all' ? kinds.length === KINDS.length : kinds.includes(k)); b.disabled = !mine; }
    info.textContent = duel ? L`Στη μονομαχία παίζετε μόνοι σας, χωρίς έξτρα αντιπάλους.` : kinds.length ? L`Τους ελέγχει ο υπολογιστής. Κάθε τόσο έρχεται ένα από τα είδη που διάλεξες.` : L`Παίζετε μόνο μεταξύ σας.`;
  } };
}

// Τι διάλεξε όποιος φτιάχνει παιχνίδι. Το κινητό του το θυμάται για την επόμενη φορά.
const plan = { mode: 'ffa', foes: [] };
try { const p = JSON.parse(localStorage.plan ?? 'null'); if (p && Object.hasOwn(MODES, p.mode)) Object.assign(plan, { mode: p.mode, foes: cleanKinds(p.foes) }); } catch { /* ιδιωτική περιήγηση */ }
function setPlan(change) { Object.assign(plan, change); try { localStorage.plan = JSON.stringify(plan); } catch { /* ιδιωτική περιήγηση */ } }
const planModes = modePicker($('planModes'), (mode) => { setPlan({ mode }); drawPlan(); }), planFoes = foePicker($('planFoes'), (foes) => { setPlan({ foes }); drawPlan(); });
function drawPlan() { planModes.draw(plan.mode, true); planFoes.draw(plan.foes, plan.mode, true); }
const modePick = modePicker($('modePick'), (mode) => { setPlan({ mode }); send({ t: 'mode', mode }); }), foePick = foePicker($('foePick'), (foes) => { setPlan({ foes }); send({ t: 'foes', kinds: foes }); });
$('stations').onchange = (e) => send({ t: 'stations', on: e.target.checked });

$('start').onclick = () => { if (game.start(Date.now())) sync(); };
$('again').onclick = () => { if (game.backToLobby()) sync(); };

// ---------- Σκανάρισμα μπλούζας ----------
let scanning = null, photo = null; // photo: null ζωντανή κάμερα, 'busy' εξετάζεται, αλλιώς η εμφάνιση που βρέθηκε
vision.wanted = () => (scanning !== null && !photo) || (state?.phase === 'playing' && !solo && !!self()?.alive); // νεκρός δεν ρίχνει, άρα το κινητό ξεκουράζεται

function openScan(id) {
  scanning = id; vision.scan = true;
  $('scanTitle').textContent = L`Μπλούζα: ${player(id)?.name ?? ''}`;
  liveScan(L`Βάλε τον παίκτη στο πλαίσιο και βγάλε φωτογραφία.`);
  show('scan');
}

let holdUntil = 0; // για να προλαβαίνεις να διαβάσεις το μήνυμα
function liveScan(text, hold = 0) {
  photo = null;
  holdUntil = performance.now() + hold;
  $('snap').hidden = $('found').hidden = $('scanKeep').hidden = true;
  $('scanShot').hidden = $('scanShot').disabled = false;
  $('scan').classList.remove('photo', 'seen');
  $('scanInfo').textContent = text;
}

// Όποιος είναι πιο κοντά στο κέντρο της εικόνας.
function centered(targets) {
  const v = $('cam'), d = (t) => Math.hypot(t.center.x - v.videoWidth / 2, t.center.y - v.videoHeight / 2);
  return [...targets].sort((a, b) => d(a) - d(b))[0];
}

function scanPass(pass) {
  if (photo) return;
  const t = centered(pass.targets);
  $('scan').classList.toggle('seen', !!t);
  if (performance.now() < holdUntil) return;
  $('scanInfo').textContent = !t ? L`Δεν βλέπω άνθρωπο ακόμα. Δείξε τον από τη μέση και πάνω.` : t.dist > 5 ? L`Τον βλέπω, αλλά είναι μακριά. Πλησίασε λίγο.` : L`Τον βλέπω. Πάτα το κουμπί όταν φαίνεται καθαρά η μπλούζα.`;
}

async function takePhoto() {
  if (photo || scanning === null) return;
  photo = 'busy';
  unlock(); play('shutter');
  $('scanShot').disabled = true;
  $('scanInfo').textContent = L`Κοιτάω τη φωτογραφία…`;
  const v = $('cam'), snap = $('snap'), who = scanning;
  snap.width = v.videoWidth; snap.height = v.videoHeight;
  snap.getContext('2d').drawImage(v, 0, 0);
  snap.hidden = false;
  $('scan').classList.add('photo');
  let targets = [];
  try { targets = (await vision.look(true)).now.targets; } catch (e) { console.warn('photo', e); }
  if (scanning !== who || photo !== 'busy') return; // πάτησε Πίσω στο μεταξύ
  const t = centered(targets);
  if (!t) return liveScan(L`Δεν βρήκα άνθρωπο σε αυτή τη φωτογραφία. Βγάλε άλλη, από τη μέση και πάνω.`, 3500);
  const same = targets.filter((o) => Math.hypot(o.center.x - t.center.x, o.center.y - t.center.y) < t.size * 0.6); // ο ίδιος στα δύο καρέ
  const colors = same.flatMap((o) => o.colors), look = learnLook(colors);
  photo = look;
  outline(snap, t);
  const name = lookName(look), mine = compare(colors, [{ id: who, looks: [look] }])[0].score;
  const twin = compare(colors, vision.roster().filter((p) => p.id !== who))[0];
  $('found').hidden = $('scanKeep').hidden = false;
  $('scanShot').hidden = true;
  $('found').firstElementChild.style.background = shirt(look);
  $('found').lastElementChild.textContent = name[0].toUpperCase() + name.slice(1);
  $('scanInfo').textContent = twin && mine - twin.score < ALIKE
    ? L`Μοιάζει πολύ με τη μπλούζα: ${player(twin.id)?.name}. Καλύτερα να αλλάξει ο ένας, αλλιώς θα τους μπερδεύει.`
    : L`Αυτή είναι η μπλούζα; Αν το πλαίσιο δεν έπεσε πάνω της, βγάλε άλλη.`;
}

// Σκουραίνει τα υπόλοιπα και κυκλώνει το κομμάτι της μπλούζας που κρατήθηκε.
function outline(cv, t) {
  const c = cv.getContext('2d'), shape = new Path2D(), all = new Path2D();
  const q = t.body ? t.body.quad : boxQuad(t.box), m = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
  for (const p of q) shape.lineTo(m.x + (p.x - m.x) * 1.08, m.y + (p.y - m.y) * 1.02);
  shape.closePath();
  all.rect(0, 0, cv.width, cv.height); all.addPath(shape);
  c.fillStyle = '#000a'; c.fill(all, 'evenodd');
  c.strokeStyle = '#ff7a1f'; c.lineJoin = 'round'; c.lineWidth = Math.max(cv.width, cv.height) / 160; c.stroke(shape);
}

const closeScan = () => { scanning = null; photo = null; vision.scan = false; show('lobby'); renderLobby(); };
$('scanShot').onclick = takePhoto;
$('scanRetry').onclick = () => liveScan(L`Βάλε τον παίκτη στο πλαίσιο και βγάλε φωτογραφία.`);
$('scanBack').onclick = closeScan;
$('scanSave').onclick = () => {
  if (!photo || photo === 'busy') return;
  myLooks.set(scanning, photo);
  send({ t: 'look', id: scanning, look: photo });
  play('spawn');
  toast(L`Αποθηκεύτηκε: ${lookName(photo)}`, 1800);
  closeScan();
};

// ---------- Αγώνας ----------
const fullAmmo = () => Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.mag]));
let weapon = 'pistol', ammo = fullAmmo(), scoped = false, reloading = 0, nextShot = 0, held = null;
let blast = false, wakeLock = null, lastBeep = null, side = null;
let tally = new Tally(), firstBlood = false, chain = 0, chainAt = 0, said = new Set(), heartAt = 0;

async function stayAwake() {
  const old = wakeLock;
  try { if (document.visibilityState === 'visible') wakeLock = await navigator.wakeLock?.request('screen'); old?.release().catch(() => {}); } catch { /* δεν υποστηρίζεται */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (wakeLock) stayAwake(); if (state) unlock(); } });
addEventListener('beforeunload', (e) => { if (state && !solo && state.phase !== 'ended' && (host?.conns.size || client)) e.preventDefault(); });

function beginMatch() {
  toast(''); scanning = null; vision.scan = false; blast = false; lastBeep = null;
  tally = new Tally(); firstBlood = false; chain = 0; said = new Set(); killer = ''; told = []; darkFor = 0; darkSaid = false; drawAt = null; raised = false; station = null;
  clearPhotos(); clearMisses();
  $('feed').replaceChildren(); $('warn').classList.remove('on'); $('take').hidden = true;
  side = self()?.side ?? null;
  resetArms();
  marks.clear(); noCrate(); cratesSeen = 0; crateAt = -Infinity; askTilt();
  show('game');
  arsenal.start(); if (!solo) { body.start(); startSwarm(); }
  stayAwake();
  if (side === 'zombie') say(L`Είσαι το ζόμπι. Κυνήγησέ τους!`, true);
  else if (side === 'human') say(L`Ένα ζόμπι είναι ανάμεσά σας. Τρέξε!`, true);
  else if (side === 'wanted') say(L`Είσαι ο καταζητούμενος!`, true);
}

// Όρθιο κινητό: λέει μία φορά, για λίγο, ότι παίζει και στο πλάι. Δεν είναι υποχρεωτικό, οπότε δεν το ξαναλέει. Μόλις γυρίσει, το κρύβει το style.css.
let tiltSaid = false;
function askTilt() {
  if (tiltSaid) return;
  tiltSaid = true;
  $('tilt').hidden = false;
  setTimeout(() => { $('tilt').hidden = true; }, 5000);
}

// Ο ρόλος αλλάζει μέσα στον αγώνα (ζόμπι, καταζητούμενος), και μαζί του τα όπλα.
function checkRole() {
  const now = self()?.side ?? null;
  if (now === side) return;
  side = now;
  if (!weaponsFor(state.mode, side).includes(weapon)) resetArms(); else dressDeck();
}

function dressDeck() {
  const can = weaponsFor(state?.mode, side);
  for (const b of $('arms').children) b.hidden = !can.includes(b.dataset.w);
  $('play').dataset.side = side ?? '';
  $('play').classList.toggle('noarms', can.length === 1);
  $('throw').hidden = state?.mode === 'duel' || side === 'zombie';
}

function resetArms() {
  ammo = fullAmmo();
  dressDeck();
  setWeapon(weaponsFor(state?.mode, side)[0]);
}

function setWeapon(w) {
  release(); setScope(false);
  clearTimeout(reloading); reloading = 0; hush(`${weapon}-reload`); // αλλαγή όπλου ακυρώνει το γέμισμα
  weapon = w;
  $('gun').hidden = w === 'claw';
  if (w !== 'claw') $('gunimg').src = `img/${w}.webp`;
  const moves = w === 'pistol' || w === 'shotgun' || w === 'knife'; // κλείστρο, τρόμπα, κάρφωμα
  if (moves) $('gunback').src = `img/${w}-back.webp`;
  for (const el of [$('gunimg'), $('gunback')]) el.classList.toggle('moves', moves);
  fx.equip(w);
  $('cross').classList.toggle('spread', !!WEAPONS[w].spread);
  $('deck').classList.toggle('canzoom', !!WEAPONS[w].zoom);
  $('deck').classList.toggle('melee', melee(w));
  $('fire').ariaLabel = melee(w) ? L`Χτύπα` : L`Πυρ`;
  if (w === 'claw') toast(L`Νύχια: πλησίασε στα 2 μέτρα και χτύπα`, 3500);
  for (const b of $('arms').children) b.setAttribute('aria-pressed', b.dataset.w === w);
  arsenal.hidden = w === 'claw';
  renderAmmo();
}

function setScope(on) {
  scoped = on;
  vision.zoom = on ? WEAPONS[weapon].zoom : 1;
  $('play').classList.toggle('scoped', on);
  arsenal.hidden = on || weapon === 'claw';
  $('zoom').setAttribute('aria-pressed', on);
}

function renderAmmo() {
  const endless = WEAPONS[weapon].mag === Infinity || freeAmmo();
  $('ammo').textContent = endless ? '∞' : ammo[weapon];
  $('reload').className = endless ? 'endless' : reloading ? 'busy' : '';
}

const melee = (w) => w === 'claw' || w === 'knife';
const canAct = () => state?.phase === 'playing' && self()?.alive;
const freeAmmo = () => (self()?.ammoFor ?? 0) - (Date.now() - stateAt) > 0; // από τον σταθμό με τις σφαίρες

const CLICKS = { rifle: [350, 1100, 1650], shotgun: [380, 760, 1140, 1520, 2150], sniper: [450, 1300, 2300, 2700] }; // γεμιστήρας, φυσίγγια, όπλιση
function reload() {
  const w = weapon, { mag, reloadMs } = WEAPONS[w];
  if (reloading || ammo[w] === mag || !canAct()) return;
  setScope(false);
  play(`${w}-reload`);
  fx.reload(reloadMs, CLICKS[w]);
  reloading = setTimeout(() => { reloading = 0; ammo[w] = mag; renderAmmo(); }, reloadMs);
  renderAmmo();
}

function shoot() {
  const w = WEAPONS[weapon], now = performance.now(), duel = state?.mode === 'duel';
  if (!canAct() || now < nextShot - 8 || crate.pulling) return; // όσο τραβάς το κουτί δεν ρίχνεις
  if (duel && (self().out || (state.duel?.state === 'done' && drawAt === null))) return;
  if (visionState !== 1 && !solo) { toast(L`Φορτώνει η αναγνώριση…`, 1200); return; }
  if (reloading) return;
  if (ammo[weapon] <= 0 && !freeAmmo()) { play('empty'); reload(); return; }
  if (!freeAmmo()) ammo[weapon]--;
  renderAmmo();
  nextShot = now + w.cooldownMs;
  play(weapon);
  if (!solo) capture($('cam'), $('stage'), scoped ? w.zoom : 1);
  fx.shot(scoped, w.cooldownMs);
  tally.shots++;
  if (duel && drawAt === null) { send({ t: 'early' }); return; }
  const drone = !!(solo ?? swarm)?.aimed(weapon), wall = !drone && !melee(weapon) && !$('cross').classList.contains('enemy'), holes = wall ? marks.add(weapon, w.spread) : [];
  if (wall) { play('impact', 0.09); if (!w.spread && Math.random() < 0.14) play('ricochet', 0.12); }
  if (!melee(weapon)) flash(w);
  if (solo || drone) { (solo ?? swarm).shoot(weapon); } else { foretell(weapon); judge(weapon, duel ? now - drawAt : undefined, holes); }
  if (ammo[weapon] === 0) setTimeout(() => { if (ammo[weapon] === 0) reload(); }, Math.min(1150, w.cooldownMs)); // πρώτα η βολή και η όπλιση
}

// Η λάμψη φωτίζει τον χώρο, πιο πολύ στο σκοτάδι. Ποτέ πάνω από τρεις φορές το δευτερόλεπτο: περισσότερες ενοχλούν και είναι επικίνδυνες για όποιον έχει φωτοευαισθησία.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let flashAt = -1e4, blastAt = -1e4;
function flash(w) {
  const now = performance.now();
  if (calm || now - flashAt < 340) return;
  flashAt = now;
  $('glow').animate([{ opacity: Math.max(0.25, Math.min(1, 1.1 - arsenal.light)) * (w.auto ? 0.55 : 1), visibility: 'visible' }, { opacity: 0, visibility: 'visible' }], { duration: 130, easing: 'ease-out' });
}

function press(e) {
  e.preventDefault();
  unlock();
  shoot();
  release();
  if (WEAPONS[weapon].auto) held = setInterval(shoot, 20);
}
function release() { clearInterval(held); held = null; }

$('fire').addEventListener('pointerdown', press);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, release);
addEventListener('blur', release);
addEventListener('contextmenu', (e) => e.preventDefault());
for (const b of $('arms').children) b.addEventListener('pointerdown', () => { if (canAct() && b.dataset.w !== weapon) { play(b.dataset.w === 'knife' ? 'unsheathe' : 'swap'); setWeapon(b.dataset.w); } });
$('zoom').addEventListener('pointerdown', () => { if (canAct() && WEAPONS[weapon].zoom && !reloading) { play('zoom'); setScope(!scoped); } });
$('reload').addEventListener('pointerdown', reload);
$('throw').addEventListener('pointerdown', () => {
  if (!canAct() || blast || crate.pulling || self().grenades <= 0) return;
  release(); setScope(false);
  clearTimeout(reloading); reloading = 0; hush(`${weapon}-reload`); renderAmmo();
  nextShot = performance.now() + 1050; // τα χέρια είναι απασχολημένα
  play('pin', 0.2);
  play('throw', 0.54);
  blast = true;
  send({ t: 'throw' });
  setTimeout(explode, GRENADE.fuseMs);
  fx.throwGrenade(() => weapon);
});

// Το χτύπημα φαίνεται και ακούγεται αμέσως, όταν η τελευταία εικόνα έχει ήδη τον αντίπαλο στο στόχαστρο: το judge μετρά και εκείνη.
// Ζωή, kills και πόντους τα λέει πάντα ο host. Εδώ θυμάται τι έδειξε, για να μην το δείξει δεύτερη φορά.
let told = [];
function foretell(w) {
  if (!vision.last || performance.now() - vision.last.at > 250 || state.mode === 'duel') return;
  const h = under(vision.last, w), p = isEnemy(h) && player(h.id), dmg = p ? shotDamage(WEAPONS[w], h.dist) : 0;
  if (!dmg || !p.alive || p.shield || !p.online) return;
  const head = h.zone === 'head' && !WEAPONS[w].noHead;
  told.push({ to: h.id, head, at: performance.now() });
  showHit(h.id, w, head, dmg * (head ? RULES.headshot : 1));
}
function foretold(id) {
  const now = performance.now();
  told = told.filter((t) => now - t.at < 1500);
  const i = told.findIndex((t) => t.to === id);
  return i < 0 ? null : told.splice(i, 1)[0];
}
function showHit(id, w, head, dmg) {
  body.hit(id, { head, big: dmg >= 50 });
  play(w === 'knife' ? 'stab' : head ? 'head' : 'hit');
  $('mark').classList.toggle('head', head);
  $('mark').animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], 320);
}

const isEnemy = (h) => !!h?.id && h.id !== me && !allies(state?.mode, self(), player(h.id));
const under = (pass, w) => (WEAPONS[w].spread ? pellets(pass, WEAPONS[w].spread) : pass.aimed);

// Η σφαίρα κρίνεται στην εικόνα τη στιγμή που πάτησες. Αν το πάτημα κούνησε το κινητό, μετρά και η αμέσως προηγούμενη.
async function judge(w, rt, holes) {
  let look;
  const at = performance.now(), still = testing() ? lastStill() : null, zoom = scoped ? WEAPONS[w].zoom : 1;
  try { look = await vision.look(); } catch { return; }
  const h = [look.now, look.prev].map((p) => p && under(p, w)).find(isEnemy);
  if (h || under(look.now, w)) marks.remove(holes); // βρήκε άνθρωπο και όχι τοίχο
  if (h) send({ t: 'shot', to: h.id, w, zone: h.zone, dist: h.dist, rt, ago: Math.round(performance.now() - at) });
  const short = !!h && !shotDamage(WEAPONS[w], h.dist);
  if (still && (!h || short)) keepMiss({ still, pass: look.now, why: reason(look.now, short), weapon: WEAPONS[w].name, zoom, video: $('cam'), stage: $('stage'), roster: vision.roster(), names: nameOf }).catch((e) => console.warn('miss', e));
}

// Χειροβομβίδα: όποιος φαίνεται τη στιγμή που σκάει, με την απόστασή του.
async function explode() {
  if (state?.phase === 'playing') marks.scorch();
  if (solo) { blast = false; solo.explode(); onEvent({ e: 'boom', by: me }); return; }
  if (state?.mode === 'drones') return;
  const hits = new Map();
  capture($('cam'), $('stage'));
  try {
    swarm?.explode();
    const { now } = await Promise.race([vision.look(true), new Promise((_, no) => setTimeout(no, 1500))]);
    for (const t of now.targets) if (isEnemy(t) && !(hits.get(t.id) < t.dist)) hits.set(t.id, t.dist);
  } catch { /* χωρίς εικόνα σκάει χωρίς να πετύχει κανέναν */ }
  blast = false;
  send({ t: 'boom', hits: [...hits].map(([id, dist]) => ({ id, dist })) });
}

let darkFor = 0, darkSaid = false; // μία φορά σε κάθε αγώνα
vision.onPass = (pass) => {
  if (scanning) { scanPass(pass); return; }
  if (state?.phase !== 'playing') return;
  body.update(pass); cloak.update(pass); marks.people(pass.targets);
  if (vision.codes) seeStation(pass.code);
  if (pass.aside) return;
  speed(pass.ms);
  darkFor = pass.light < TOO_DARK ? darkFor + 1 : 0;
  if (darkFor === 25 && !darkSaid) { darkSaid = true; toast(L`Πολύ σκοτεινά για να ξεχωρίσει μπλούζες. Ανάψτε ένα φως.`, 3500); }
  aimHint(under(pass, weapon));
  if (state.mode === 'duel') watchArm(!!pass.aimed);
};

// Τα σκάγια πετυχαίνουν και λίγο δίπλα από το στόχαστρο. Headshot μόνο αν σημαδεύεις ακριβώς το κεφάλι.
function pellets(pass, spread) {
  const h = aimAt(pass.targets, pass.aim, pass.longSide * spread);
  return h && { ...h, zone: pass.aimed?.id === h.id ? pass.aimed.zone : 'body' };
}

let hintAt = 0;
function aimHint(a) {
  const d = swarm?.aimed(weapon);
  if (d) { // ο εχθρός είναι ανάμεσα, οπότε τρώει αυτός τη σφαίρα
    hintAt = performance.now();
    $('target').textContent = L`${d.d.f.name}, ${d.dist.toFixed(0)} μ.`;
    $('cross').classList.toggle('enemy', shotDamage(WEAPONS[weapon], d.dist) > 0);
    return;
  }
  const p = a?.id && a.id !== me ? player(a.id) : null;
  if (p) {
    hintAt = performance.now();
    const friend = !isEnemy(a);
    $('target').textContent = friend ? L`${p.name}, δικός σου` : ''; // όνομα και απόσταση γράφονται πάνω από το κεφάλι του
    $('cross').classList.toggle('enemy', !friend && p.alive && shotDamage(WEAPONS[weapon], a.dist) > 0); // κόκκινο μόνο αν φτάνει το όπλο
    aimedDist = a.dist;
  } else if (performance.now() - hintAt > 350) {
    $('target').textContent = a && !a.id ? L`Άγνωστο χρώμα` : '';
    $('cross').classList.remove('enemy');
  }
}
let aimedDist = null;

// ---------- Μονομαχία ----------
let drawAt = null, raised = false, raisedAt = 0;
// Πριν από το σήμα το κινητό πρέπει να κοιτάει κάτω. Αν η κάμερα δει άνθρωπο στο στόχαστρο, είναι σηκωμένο.
function watchArm(sees) {
  const now = performance.now();
  if (sees) raisedAt = now;
  const up = now - raisedAt < 500;
  if (up !== raised) { raised = up; send({ t: 'raised', on: up }); }
}

function duelCover(p) {
  const d = state.duel, c = [$('cover1'), $('cover2'), $('cover3')];
  const set = (cls, ...t) => { $('cover').className = `on duel ${cls}`; c.forEach((el, i) => { el.textContent = t[i] ?? ''; }); };
  if (!d) return;
  if (d.state === 'done') {
    drawAt = null;
    const w = d.last?.by, name = w === me ? L`Εσύ` : player(w)?.name;
    if (d.last?.why === 'foul') set(w === me ? 'won' : 'lost', p.out ? L`Βιάστηκες!` : L`Βιάστηκε!`, w ? `+1 ${name}` : L`Κανείς`);
    else if (w) set(w === me ? 'won' : 'lost', w === me ? L`Τον πρόλαβες!` : L`Σε πρόλαβε: ${name}`, `${(d.last.rt / 1000).toFixed(2).replace('.', dec)}″`, L`Γύρος ${d.round}`);
    else set('', L`Κανείς δεν πέτυχε`, '', L`Πάμε ξανά`);
  } else if (p.out) set('lost', L`Βιάστηκες!`, '', L`Περίμενε τον επόμενο γύρο`);
  else if (drawAt !== null) { if (performance.now() - drawAt < 700) set('fire', '', L`ΡΙΞΕ!`); else $('cover').className = ''; }
  else if (d.state === 'lower') set('', raised ? L`Κατέβασε το κινητό!` : L`Κινητά κάτω`, '', raised ? '' : (() => { const q = state.players.find((x) => x.raised && x.id !== me); return q ? L`Περιμένουμε: ${q.name}` : L`Σταθείτε αντικριστά`; })());
  else if (d.state === 'wait') set('', L`Περίμενε το σήμα…`);
}

// ---------- Σταθμοί QR ----------
let station = null, stationAt = 0, takeAt = 0;
function seeStation(text) {
  const kind = /^CS-([A-Z]+)$/.exec(text ?? '')?.[1].toLowerCase();
  if (kind && Object.hasOwn(STATIONS, kind)) { station = kind; stationAt = performance.now(); }
  else if (performance.now() - stationAt > 1400) station = null;
  const wait = station ? (state.wait?.[station] ?? 0) - (Date.now() - stateAt) : 0;
  $('take').hidden = !station || !canAct() || side === 'zombie';
  if (station) { $('take').disabled = wait > 0; $('take').className = `for-${station}`; $('take').ariaLabel = L`Πάρε: ${STATIONS[station].name}`; $('takeWait').textContent = wait > 0 ? `${Math.ceil(wait / 1000)}″` : ''; }
}
$('take').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!station || performance.now() - takeAt < 600) return;
  takeAt = performance.now();
  send({ t: 'take', kind: station });
});

// ---------- Τι βλέπω και τι ακούω ----------
const warnings = new Set();
const HOW = { grenade: L`με χειροβομβίδα`, knife: L`με μαχαίρι`, claw: L`με τα νύχια` };

function feed(text) {
  const li = document.createElement('li');
  li.textContent = text;
  li.addEventListener('animationend', () => li.remove());
  $('feed').append(li);
}

function onKill(ev, mine, onMe) {
  feed(`${nameOf(ev.by, ev.foe)} → ${nameOf(ev.to)} ${ev.revenge ? L`για εκδίκηση` : ev.head ? L`με headshot` : HOW[ev.weapon] ?? ''}`);
  const first = !firstBlood;
  firstBlood = true;
  if (mine) {
    const now = performance.now();
    chain = now - chainAt < 10000 ? chain + 1 : 1;
    chainAt = now;
    tally.kill(ev.weapon, ev.head, ev.rt);
    if (ev.weapon === 'pistol' && state.mode === 'duel') tally.hits++;
    play('kill');
    cloak.hold(ev.to);
    vision.cutout().then((c) => c && body.dissolve(ev.to, c.still, c.mask, c.crop, ev.head)).catch((e) => console.warn('dissolve', e)).finally(() => cloak.release(ev.to));
    if (ev.points > 1) toast(L`${ev.revenge ? L`Εκδίκηση! ` : ''}+${ev.points} πόντοι`, 1800);
    say(ev.revenge ? L`Εκδίκηση!` : ev.weapon === 'knife' ? L`Μαχαιριά! Τρεις πόντοι!` : chain >= 4 ? L`Ασταμάτητος!` : chain === 3 ? L`Τριπλό!` : chain === 2 ? L`Διπλό!` : ev.head ? L`Χέντσοτ!` : first ? L`Πρώτο αίμα!` : L`Τον έφαγες!`, true);
    const me_ = self()?.name ?? '', dist = aimedDist ? L`, ${aimedDist.toFixed(0)} μ.` : '';
    keep({ title: `${me_} → ${player(ev.to)?.name ?? ''}`, line: `${ev.head ? 'Headshot, ' : ''}${ev.weapon === 'grenade' ? L`Χειροβομβίδα` : WEAPONS[ev.weapon].name}${ev.rt ? `, ${(ev.rt / 1000).toFixed(2).replace('.', dec)}″` : dist}`, gun: ev.weapon !== weapon || weapon === 'claw' ? null : arsenal.ready ? arsenal.picture() : weapon === 'knife' ? $('gunback') : $('gunimg'), layer: $('body'), weapon: ev.weapon, head: ev.head }).catch((e) => console.warn('photo', e));
  }
  if (onMe) {
    tally.death();
    play('die'); navigator.vibrate?.([200, 80, 300]);
    killer = nameOf(ev.by, ev.foe);
    if (state.mode !== 'duel') resetArms();
  }
}

function onEvent(ev) {
  const mine = ev.by === me, onMe = ev.to === me;
  if (ev.e === 'go') { play('go'); if (state?.mode !== 'duel') say(L`Πάμε!`); }
  else if (ev.e === 'hit') {
    if (mine) {
      if (ev.weapon !== 'grenade') tally.hits++;
      const shown = ev.weapon !== 'grenade' && ev.weapon !== 'drone' && foretold(ev.to);
      if (!shown || (ev.head && !shown.head)) showHit(ev.to, ev.weapon, ev.head, ev.dmg);
    }
    if (onMe) {
      play('hurt'); navigator.vibrate?.(ev.dmg > 30 ? 220 : 90);
      const red = Math.min(1, 0.6 + ev.dmg / 90); // κοκκινίζει απότομα και ξεθωριάζει αργά
      $('hurt').animate([{ opacity: red }, { opacity: red * 0.75, offset: 0.2 }, { opacity: 0 }], { duration: 850 + ev.dmg * 8, easing: 'ease-out' });
      if (ev.weapon === 'drone' && (ev.foe === 'drone' || FOES[ev.foe]?.bite)) play('claw');
      if (ev.weapon === 'grenade') { play('boom'); fx.explosion(1, false); } else fx.hurt(ev.dmg);
    }
  } else if (ev.e === 'blocked' && mine) toast(L`Μόλις ξαναμπήκε, έχει προστασία`, 900);
  else if (ev.e === 'kill') onKill(ev, mine, onMe);
  else if (ev.e === 'respawn' && onMe) play('spawn');
  else if (ev.e === 'grenade' && !mine) {
    warnings.add(ev.by);
    $('warn').classList.add('on');
    for (let i = 0; i < 4; i++) setTimeout(() => play('beep'), i * 500);
    setTimeout(() => clearWarning(ev.by), GRENADE.fuseMs + 1500);
  } else if (ev.e === 'boom') {
    clearWarning(ev.by);
    play(mine ? 'boom' : 'boom-far');
    fx.explosion(mine ? 0.85 : 0.3, mine);
    if (mine && performance.now() - blastAt > 340) { blastAt = performance.now(); $('blast').animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }); }
  } else if (ev.e === 'infected') {
    play('infected');
    feed(L`${onMe ? L`Έγινες` : L`${nameOf(ev.to)} έγινε`} ζόμπι`);
    say(onMe ? L`Έγινες ζόμπι!` : L`Κι άλλο ζόμπι!`, true);
  } else if (ev.e === 'wanted' && state?.phase === 'playing') {
    feed(onMe ? L`Καταζητείσαι!` : L`Καταζητείται: ${nameOf(ev.to)}`);
    say(onMe ? L`Τώρα καταζητείσαι εσύ!` : L`Νέος καταζητούμενος!`, true);
  } else if (ev.e === 'took') {
    if (mine) { play('took'); toast(STATIONS[ev.kind].gives, 2000); say(STATIONS[ev.kind].name); if (ev.kind === 'ammo') { clearTimeout(reloading); reloading = 0; hush(`${weapon}-reload`); ammo = fullAmmo(); fx.reset(); setTimeout(renderAmmo, 60); } }
    else feed(`${nameOf(ev.by)}: ${STATIONS[ev.kind].name}`);
  } else if (ev.e === 'crate' && mine) { play('took'); toast(L`+${CRATE.heal} ζωή`, 1500);
  } else if (ev.e === 'downed' && mine) {
    toast(ev.point ? L`+1 πόντος` : L`+${DRONE.heal} ζωή, ακόμα ${ev.left} για πόντο`, 1500);
    if (ev.point) play('took');
  } else if (ev.e === 'mission' && mine) { play('go'); toast(L`Η αποστολή πέτυχε! +${MISSION.points} πόντοι`, 2600); say(L`Η αποστολή πέτυχε!`, true);
  } else if (ev.e === 'denied' && onMe) { play('denied'); toast(ev.why === 'full' ? L`Είσαι ήδη γεμάτος` : L`Ξαναγεμίζει σε ${Math.ceil(ev.wait / 1000)}″`, 1400); }
  else if (ev.e === 'draw') { drawAt = performance.now(); play('draw'); navigator.vibrate?.(250); renderHud(); }
  else if (ev.e === 'quit') feed(L`Έφυγε: ${nameOf(ev.by)}`);
  else if (ev.e === 'stopped') toast(ev.by ? L`Σταμάτησε ο αγώνας, έφυγε: ${nameOf(ev.by)}` : L`Ο αγώνας σταμάτησε`, 3500);
  else if (ev.e === 'foul') { play('denied'); if (mine) say(L`Βιάστηκες!`, true); }
}
function clearWarning(id) { warnings.delete(id); if (!warnings.size) $('warn').classList.remove('on'); }

for (const n of [...GUNS, 'pistol-back', 'shotgun-back', 'knife-back']) new Image().src = `img/${n}.webp`; // έτοιμα πριν από την πρώτη αλλαγή όπλου

const ROLE = { zombie: L`Ζόμπι`, human: L`Άνθρωπος`, wanted: L`Καταζητείσαι`, hunter: L`Κυνηγός`, a: L`Ομάδα Α`, b: L`Ομάδα Β` };
let killer = '';
function renderHud() {
  if (document.body.dataset.screen !== 'game') return;
  const p = self();
  if (!p) return;
  if (solo) { droneHud(p); return; }
  checkRole(); tickSwarm(p); tickCrate(p);
  const since = Date.now() - stateAt, duel = state.mode === 'duel';
  const left = Math.min(RULES.matchMs, Math.max(0, state.left - since));
  const sec = Math.ceil(left / 1000);
  vision.codes = state.stations && !duel && state.phase === 'playing';
  $('clock').textContent = duel ? L`Γύρος ${state.duel?.round ?? 1}` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('late', !duel && sec <= 30);
  if (!duel && state.phase === 'playing') for (const [s, line] of [[60, L`Μένει ένα λεπτό!`], [10, L`Δέκα δευτερόλεπτα!`]]) if (sec <= s && sec > s - 4 && !said.has(s)) { said.add(s); say(line, true); }
  $('hp').textContent = p.hp;
  $('hpbar').style.transform = `scaleX(${p.hp / p.maxHp})`;
  const low = p.alive && !duel && state.phase === 'playing' && p.hp <= p.maxHp * 0.3;
  $('life').classList.toggle('low', low);
  $('danger').classList.toggle('on', low);
  if (low && performance.now() - heartAt > 850) { heartAt = performance.now(); play('heart'); }
  $('nades').textContent = p.grenades;
  $('throw').disabled = p.grenades <= 0;
  const double = Math.ceil((p.doubleFor - since) / 1000), free = Math.ceil((p.ammoFor - since) / 1000);
  $('role').textContent = [ROLE[p.side], double > 0 && L`Διπλό damage ${double}″`, free > 0 && L`Χωρίς γέμισμα ${free}″`].filter(Boolean).join(' · ');
  if (freeAmmo() !== ($('ammo').textContent === '∞') && WEAPONS[weapon].mag !== Infinity) renderAmmo();
  $('ranks').replaceChildren(...state.players.map((q) => {
    const li = document.createElement('li'), i = document.createElement('i'), n = document.createElement('span'), b = document.createElement('b');
    li.className = `${q.id === me ? 'me' : ''} ${q.online ? '' : 'off'} ${q.side ? `side-${q.side}` : ''}`;
    i.style.background = shirt(q.look); n.textContent = q.name; b.textContent = q.score;
    li.append(i, n, b);
    return li;
  }));

  // Μεγάλη πριν ξεκινήσει ο αγώνας και όσο είσαι εκτός, μικρή κάτω από το ρολόι όσο παίζεις.
  const m = state.mission, big = !!m && (state.phase === 'countdown' || !p.alive);
  $('secret').hidden = !big;
  if (big) { $('secret').classList.toggle('done', m.done); $('secretText').textContent = orders(m); $('secretInfo').textContent = m.done ? L`Πέτυχε!` : L`+${MISSION.points} πόντοι, μην το πεις`; }
  $('order').textContent = m && !m.done && !big ? `${orders(m)}${m.need > 1 ? ` ${m.n}/${m.need}` : ''}` : '';

  const cover = $('cover');
  if (state.phase === 'countdown') {
    const n = Math.max(1, Math.ceil((state.startsIn - since) / 1000));
    cover.className = 'on calm';
    $('cover1').textContent = duel ? L`Σταθείτε αντικριστά` : L`Σκορπίστε!`; $('cover2').textContent = n; $('cover3').textContent = { zombie: L`Είσαι το ζόμπι`, human: L`Φύγε από το ζόμπι`, wanted: L`Σε κυνηγούν όλοι`, hunter: L`Στόχος: ${state.players.find((q) => q.side === 'wanted')?.name ?? ''}`, a: L`Ομάδα Α`, b: L`Ομάδα Β` }[p.side] ?? '';
    if (lastBeep !== n) { lastBeep = n; play('beep'); }
  } else if (duel) duelCover(p);
  else if (!p.alive) {
    cover.className = 'on';
    $('cover1').textContent = p.side === 'zombie' ? L`Γίνεσαι ζόμπι` : L`Σε σκότωσε: ${killer || '?'}`;
    $('cover2').textContent = Math.max(1, Math.ceil((p.respawnIn - since) / 1000));
    $('cover3').textContent = L`Απομακρύνσου πριν ξαναμπείς`;
  } else cover.className = '';
}
setInterval(() => { if (state?.phase === 'countdown' || state?.phase === 'playing') renderHud(); }, 150);

// ---------- Εχθροί του υπολογιστή ----------
const foeSounds = {
  charge: (kind) => play({ monster: 'roar', wolf: 'growl' }[kind] ?? 'beep'),
  fire: (kind) => { if (kind === 'gunman') play('foe-shot'); else if (kind === 'tank') play('boom-far'); },
};
function foeDown(d, x, y, size, seen) {
  if (d.kind === 'monster') play('roar-die'); else if (d.f.bite) play('yelp'); else if (d.kind === 'gunman') play('thud'); else { play(d.kind === 'tank' ? 'boom' : 'boom-far'); if (seen) fx.blast(x, y, size); }
}
const foesIn = (kinds) => [...new Set(kinds)].map((k) => FOES[k].warn);
const foeHum = (foes) => hum(foes.threat('drone'), foes.threat('tank'));

// ---------- Μέσα στον αγώνα ----------
// Κάθε κινητό βλέπει τους δικούς του: μέσα σε κτίριο τα κινητά δεν ξέρουν πού βρίσκεται το ένα ως προς το άλλο.
let swarm = null, swarmAt = 0, lastVisit = null;
function startSwarm() {
  stopSwarm();
  if (!state?.foes?.length || state.mode === 'duel') return;
  swarm = new Drones({
    canvas: $('air'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1), match: true,
    on: {
      hit: (head, w) => onEvent({ e: 'hit', by: me, head, weapon: w }),
      ...foeSounds,
      hurt: (dmg, foe) => send({ t: 'sting', dmg, foe }),
      killed: (d) => send({ t: 'downed', foe: d.kind }),
      down: foeDown,
      wave: (n, kinds) => { lastVisit = kinds[0]; for (const w of foesIn(kinds)) { feed(w); say(w); } },
    },
  });
  swarm.start();
  swarmAt = performance.now() + 14000;
}
function stopSwarm() { if (swarm) { swarm.stop(); swarm = null; hum(0); } }

function tickSwarm(p) {
  if (!swarm || state.phase !== 'playing') return;
  const now = performance.now();
  if (!p.alive || p.side === 'zombie') { if (swarm.alive) swarm.clear(); swarmAt = Math.max(swarmAt, now + 9000); }
  else if (swarm.alive) swarmAt = now + 11000 + Math.random() * 12000; // το επόμενο μετράει από τότε που καθάρισε
  else if (now >= swarmAt) { swarmAt = now + 20000; swarm.send(visitOf(Game.swarm(state.players, me), lastVisit, state.foes)); }
  foeHum(swarm);
}

// ---------- Κουτί ζωής ----------
let cratesSeen = 0, crateAt = -Infinity, pullId = null; // πόσα έπεσαν σε αυτόν τον αγώνα, και πότε τελείωσε το τελευταίο
const crate = new Crate({
  canvas: $('drop'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1),
  on: {
    got: () => { crateOver(); if (solo) { solo.hp = Math.min(100, solo.hp + CRATE.heal); onEvent({ e: 'crate', by: me }); } else send({ t: 'crate' }); },
    gone: () => crateOver(),
  },
});
function crateOver() { crateAt = performance.now(); pullId = null; $('pull').hidden = true; }
function noCrate() { if (crate.live) crateOver(); crate.clear(); $('pull').hidden = true; }

function tickCrate(p) {
  if (crate.live) {
    if (!p.alive || p.side === 'zombie') noCrate();
    return;
  }
  if (state.phase !== 'playing' || !crateDue(state.mode, p, Math.max(cratesSeen, p.crates ?? 0), performance.now() - crateAt)) return;
  if (!cratesSeen) toast(L`Σημάδεψε το κουτί και κράτα πατημένο το κουμπί`, 2600);
  cratesSeen++;
  crate.drop(); play('throw'); feed(L`Πέφτει ζωή!`); say(L`Πέφτει ζωή!`);
  showPull();
}
// Το κουμπί φαίνεται μόνο όταν το κουτί είναι στο στόχαστρο, και γεμίζει όσο το τραβάς.
function showPull() {
  if (!crate.live) return;
  $('pull').hidden = !(crate.aimed || crate.k > 0);
  $('pull').style.setProperty('--k', crate.k.toFixed(3));
  requestAnimationFrame(showPull);
}
$('pull').addEventListener('pointerdown', (e) => { e.preventDefault(); if (!canAct()) return; release(); pullId = e.pointerId; crate.holding = true; play('throw'); });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerId === pullId) { crate.holding = false; pullId = null; } });
addEventListener('blur', () => { crate.holding = false; pullId = null; });

// ---------- Προπόνηση ----------
let solo = null;
async function startDrones() {
  if (busy) return;
  busy = true;
  unlock(); warmVoice();
  const sensors = Drones.askSensors(); // πρώτα αυτό, το iPhone το θέλει μέσα στο πάτημα
  loadArsenal();
  problem('');
  try {
    if (!$('cam').srcObject) { await openCamera($('cam')); keepCamera($('cam')); }
    const allowed = await sensors;
    await known;
    state = { phase: 'playing', mode: 'drones', stations: false, players: [{ id: me, name: L`Εσύ`, look: null, online: true, side: null, hp: 100, maxHp: 100, alive: true, score: 0, kills: 0, deaths: 0, grenades: 2, ammoFor: 0, doubleFor: 0 }] };
    stateAt = Date.now();
    solo = new Drones({
      canvas: $('air'), stage: $('stage'), video: $('cam'), zoom: () => (scoped ? WEAPONS[weapon].zoom : 1),
      on: {
        hit: (head, w) => onEvent({ e: 'hit', by: me, head, weapon: w }),
        ...foeSounds,
        hurt: (dmg, foe) => onEvent({ e: 'hit', to: me, dmg, weapon: 'drone', foe }),
        down: (d, x, y, size, seen) => { foeDown(d, x, y, size, seen); if (!solo?.alive) say(L`Καθάρισε!`); },
        wave: (n, kinds) => { play('go'); const who = foesIn(kinds).slice(0, 2); feed([L`Κύμα ${n}`, ...who].join(' · ')); say(who[0], true); },
        over: endDrones,
      },
    });
    beginMatch();
    solo.start();
    if (!allowed) toast(L`Χωρίς άδεια κίνησης οι εχθροί μένουν μπροστά σου`, 3500);
  } catch (e) {
    console.warn('drones', e);
    solo = null; state = null;
    problem(explain(e));
    show('home');
  }
  busy = false;
}

function droneHud(p) {
  Object.assign(p, { hp: solo.hp, score: Math.round(solo.score), grenades: solo.grenades });
  $('clock').textContent = solo.wave ? L`Κύμα ${solo.wave}` : L`Έτοιμος;`;
  $('clock').classList.remove('late');
  $('role').textContent = L`${p.score} πόντοι`; $('order').textContent = ''; $('secret').hidden = true;
  $('ranks').replaceChildren();
  $('cover').className = '';
  $('hp').textContent = p.hp;
  $('hpbar').style.transform = `scaleX(${p.hp / 100})`;
  $('life').classList.toggle('low', p.hp <= 30); $('danger').classList.toggle('on', p.hp <= 30);
  if (p.hp <= 30 && performance.now() - heartAt > 850) { heartAt = performance.now(); play('heart'); }
  $('nades').textContent = p.grenades; $('throw').disabled = p.grenades <= 0;
  const a = solo.aimed(weapon);
  $('cross').classList.toggle('enemy', !!a && shotDamage(WEAPONS[weapon], a.dist) > 0);
  $('target').textContent = a ? L`${a.d.f.name}, ${a.dist.toFixed(0)} μ.` : '';
  foeHum(solo);
  tickCrate(p);
}

function endDrones() {
  const { score, wave, kills } = solo, points = Math.round(score);
  release(); setScope(false); hum(0); arsenal.stop(); marks.clear(); noCrate();
  play('die');
  solo.stop(); solo = null; state = null;
  $('danger').classList.remove('on');
  const record = saveDrones(points);
  $('droneScore').textContent = L`${points} πόντοι`;
  $('droneInfo').textContent = [L`Έφτασες στο κύμα ${wave}`, L`έριξες ${kills}`, tally.accuracy !== null && L`ευστοχία ${tally.accuracy}%`].filter(Boolean).join(', ');
  $('droneBest').textContent = record ? L`Νέο ρεκόρ!` : L`Ρεκόρ: ${readStats().drones}`;
  say(record ? L`Νέο ρεκόρ!` : L`Σε έριξαν!`, true);
  show('droneend');
}
$('drones').onclick = startDrones;
$('droneAgain').onclick = startDrones;
$('droneHome').onclick = () => show('home');

function cell(text, tag = 'td') { const el = document.createElement(tag); el.textContent = text; return el; }

function showResults() {
  leaveGame();
  const w = state.winner, p = self();
  const won = !!w && (w.id === me || (w.side && w.side === p?.side));
  $('winner').textContent = !w ? L`Ισοπαλία` : won ? L`Νίκησες!` : w.id ? L`Νικητής: ${player(w.id)?.name ?? ''}` : { a: L`Νίκησε η ομάδα Α`, b: L`Νίκησε η ομάδα Β`, zombie: L`Νίκησαν τα ζόμπι`, human: L`Οι άνθρωποι άντεξαν` }[w.side];
  $('results').replaceChildren(...state.players.map((q) => {
    const tr = document.createElement('tr'), n = document.createElement('td'), i = document.createElement('i');
    if (q.id === me) tr.className = 'me';
    i.style.background = shirt(q.look);
    n.append(i, q.name);
    if (q.title) { const s = document.createElement('small'); s.append(Object.assign(document.createElement('b'), { textContent: L(q.title.name) }), `, ${L(...q.title.why).replace(/(\d)\.(\d)/, `$1${dec}$2`)}`); n.append(s); }
    if (q.mission) n.append(Object.assign(document.createElement('small'), { className: `mission ${q.mission.done ? 'done' : ''}`, textContent: q.mission.done ? L`Αποστολή: ${orders(q.mission)}, +${MISSION.points}` : L`Αποστολή: ${orders(q.mission)}, δεν πέτυχε` }));
    tr.append(n, cell(q.score), cell(q.kills), cell(q.deaths));
    return tr;
  }));
  $('mine').textContent = [tally.accuracy !== null && L`Ευστοχία ${tally.accuracy}%`, tally.heads && `${tally.heads} headshot`, tally.best > 1 && L`${tally.best} kills στη σειρά`, tally.reaction && L`Πιο γρήγορη βολή ${(tally.reaction / 1000).toFixed(2).replace('.', dec)}″`].filter(Boolean).join(' · ');
  $('endHint').textContent = game ? '' : L`Νέο γύρο ξεκινά όποιος έφτιαξε το δωμάτιο.`;
  tally.save(won);
  play('kill');
  say(!w ? L`Ισοπαλία!` : won ? L`Νίκη!` : L`Έχασες. Πάμε ξανά!`, true);
  showNight();
  show('end');
  setTimeout(renderGallery, 350); // η τελευταία φωτογραφία ετοιμάζεται ακόμα
}

// Η κούπα γράφεται μία φορά, ακόμα κι αν η σελίδα ανοίξει ξανά σε αυτή την οθόνη.
function showNight() {
  const { no, played, total, table, cup } = state.night, last = cup.length > 0, most = Math.max(1, ...table.map((r) => r.points));
  $('end').classList.toggle('last', last);
  $('nightTitle').textContent = !last ? L`Βραδιά, αγώνας ${played} από ${total}` : cup.includes(me) ? (cup.length > 1 ? L`Μοιράζεσαι την κούπα!` : L`Πήρες την κούπα!`) : L`Η κούπα: ${cup.map((id) => table.find((r) => r.id === id).name).join(L` και `)}`;
  $('standings').replaceChildren(...table.map((r) => {
    const li = document.createElement('li'), name = document.createElement('span'), bar = document.createElement('i'), gain = document.createElement('small'), points = document.createElement('b');
    li.className = `${r.id === me ? 'me' : ''} ${cup.includes(r.id) ? 'cup' : ''}`;
    name.textContent = r.name; points.textContent = r.points; gain.textContent = r.gain ? `+${r.gain}` : '';
    bar.style.setProperty('--w', r.points / most);
    li.append(name, bar, gain, points);
    return li;
  }));
  $('again').textContent = last ? L`Νέα βραδιά` : L`Επόμενος αγώνας`;
  const key = `${code}-${no}`;
  if (!last || !cup.includes(me) || sessionStorage.cup === key) return;
  sessionStorage.cup = key;
  saveCup();
  play('go');
  say(L`Πήρες την κούπα!`, true);
}

function renderMisses() {
  const n = tallyMisses(), total = Object.values(n).reduce((a, b) => a + b, 0);
  $('missed').hidden = !testing();
  $('missInfo').textContent = total ? L`${total} χαμένες βολές: ${Object.entries(n).filter(([, v]) => v).map(([k, v]) => `${WHY[k]} ${v}`).join(', ')}.` : L`Καμία χαμένη βολή σε αυτόν τον αγώνα.`;
  $('missShare').hidden = !misses().length;
  $('missPhotos').replaceChildren(...misses().map((m) => Object.assign(document.createElement('img'), { src: m.url, alt: WHY[m.why] })));
}
$('missShare').onclick = shareMisses;

function renderGallery() {
  renderMisses();
  const list = photos();
  $('gallery').hidden = !list.length;
  $('photos').replaceChildren(...list.map((p) => {
    const b = document.createElement('button'), img = document.createElement('img');
    img.src = p.url; img.alt = p.title;
    b.append(img);
    b.onclick = () => { $('bigimg').src = p.url; $('bigshare').onclick = () => sharePhoto(p); $('big').showModal(); };
    return b;
  }));
}
$('bigclose').onclick = () => $('big').close();
