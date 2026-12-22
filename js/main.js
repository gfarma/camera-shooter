import { Game, WEAPONS, GRENADE, RULES, shotDamage } from './logic.js';
import { Host, Client, cleanCode } from './net.js';
import { Vision, openCamera, keepCamera } from './vision.js';
import { learnLook, lookName, compare, aimAt, boxQuad } from './vision-math.js';
import { unlock, play, hush } from './sound.js';
import { Effects } from './fx.js';

const $ = (id) => document.getElementById(id);
const show = (screen) => { document.body.dataset.screen = screen; };
// Δείγμα μπλούζας με τα χρώματά της στις πραγματικές αναλογίες.
function shirt(look) {
  if (!look) return 'none';
  let at = 0;
  const total = look.reduce((t, c) => t + c[3], 0);
  const stops = [...look].sort((x, y) => y[3] - x[3]).map(([r, g, b, w]) => `rgb(${[r, g, b].map((x) => Math.round(x * 255)).join(' ')}) ${at}% ${(at += (100 * w) / total)}%`);
  return `linear-gradient(${stops.join(', ')})`;
}
const me = sessionStorage.pid ||= Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16).padStart(2, '0')).join('');

let game = null, host = null, client = null;   // game και host υπάρχουν μόνο σε όποιον έφτιαξε το δωμάτιο
let code = '', state = null, stateAt = 0, visionState = 0, busy = false;
const myLooks = new Map();                      // μπλούζες όπως τις είδε η δική μου κάμερα
const vision = new Vision($('cam'));
const fx = new Effects({ stage: $('stage'), cam: $('cam'), gun: $('gun'), body: $('gunbody'), scope: $('scope'), cross: $('cross'), grenade: $('nade'), canvas: $('fx') });

const player = (id) => state?.players.find((p) => p.id === id);
const self = () => player(me);
const nameOf = (id) => (id === me ? 'εσύ' : player(id)?.name ?? '?');
vision.roster = () => (state?.players ?? []).map((p) => ({ id: p.id, looks: p.look ? [p.look, ...(myLooks.has(p.id) ? [myLooks.get(p.id)] : [])] : [] }));

let toastTimer;
function toast(text, ms = 3000) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => { $('toast').textContent = ''; }, ms);
}

// ---------- Είσοδος ----------
const fromLink = cleanCode(location.hash);
if (fromLink) { $('code').value = fromLink; document.body.classList.add('invited'); }
try { $('name').value = localStorage.name ?? ''; } catch { /* ιδιωτική περιήγηση */ }

function explain(e) {
  const type = e?.type ?? e?.name;
  return {
    NoCameraApi: 'Εδώ δεν ανοίγει η κάμερα. Άνοιξε το link στο Safari ή στο Chrome, όχι μέσα από Messenger, Viber ή Instagram.',
    NotAllowedError: 'Χρειάζεται άδεια για την κάμερα. Δώσε την από τις ρυθμίσεις του browser για αυτή τη σελίδα και δοκίμασε ξανά.',
    NotFoundError: 'Δεν βρέθηκε κάμερα σε αυτή τη συσκευή.',
    NotReadableError: 'Κάποια άλλη εφαρμογή χρησιμοποιεί την κάμερα. Κλείσε την και δοκίμασε ξανά.',
    'peer-unavailable': 'Δεν υπάρχει δωμάτιο με αυτόν τον κωδικό. Έλεγξε τον, κάντε και οι δύο ανανέωση στη σελίδα και δοκίμασε ξανά.',
    full: 'Το δωμάτιο έχει ήδη 4 παίκτες.',
    started: 'Το παιχνίδι έχει ξεκινήσει. Μπες μόλις τελειώσει ο γύρος.',
    unreachable: 'Το δωμάτιο βρέθηκε, αλλά τα δύο κινητά δεν μπορούν να συνδεθούν. Μπείτε στο ίδιο Wi-Fi ή hotspot και δοκίμασε ξανά.',
  }[type] ?? 'Δεν έγινε σύνδεση. Έλεγξε το internet και δοκίμασε ξανά.';
}

async function enter(connect, button) {
  if (busy) return;
  const name = $('name').value.trim();
  if (!name) { $('homeError').textContent = 'Γράψε πρώτα το όνομά σου.'; $('name').focus(); return; }
  try { localStorage.name = name; } catch { /* ιδιωτική περιήγηση */ }
  busy = true;
  state = null;
  unlock();
  $('homeError').textContent = '';
  const label = button.textContent;
  button.textContent = 'Σύνδεση…';
  try {
    if (!$('cam').srcObject) { await openCamera($('cam')); keepCamera($('cam')); }
    await connect(name);
    loadVision();
  } catch (e) {
    console.warn('enter', e);
    host?.peer?.destroy(); client?.peer?.destroy();
    host = client = game = null;
    $('homeError').textContent = explain(e);
    show('home');
  }
  button.textContent = label;
  busy = false;
}

async function createRoom(name) {
  game = new Game((ev) => { host.broadcast({ t: 'ev', ev }); onEvent(ev); });
  host = new Host({
    onJoin: (pid, n) => { const r = game.join(pid, n); if (r.ok) setTimeout(sync, 0); return r; },
    onLeave: (pid) => { game.leave(pid); sync(); },
    onMessage: handle,
  });
  code = await host.open();
  game.join(me, name);
  document.body.classList.add('host');
  setInterval(() => {
    const before = game.phase;
    game.tick(Date.now());
    if (game.phase !== before || Date.now() - stateAt > 500) sync();
  }, 100);
  openLobby();
  sync();
}

async function joinRoom(name) {
  code = cleanCode($('code').value);
  if (code.length !== 5) throw { type: 'peer-unavailable' };
  client = new Client({
    code, pid: me, name,
    onMessage: (m) => { if (m.t === 'state') onState(m.s); else if (m.t === 'ev') onEvent(m.ev); },
    onStatus: (s, reason) => {
      if (s === 'lost') toast('Χάθηκε η σύνδεση. Προσπαθώ ξανά…', 0);
      else if (s === 'refused') { toast(''); $('homeError').textContent = explain({ type: reason }); show('home'); }
      else { toast(''); if (visionState === 1) send({ t: 'ready' }); }
    },
  });
  await client.open();
  if (!state || state.phase === 'lobby') openLobby(); // αλλιώς γυρίζει κατευθείαν στον αγώνα
}

$('create').onclick = () => enter(createRoom, $('create'));
$('joinForm').onsubmit = (e) => { e.preventDefault(); enter(joinRoom, $('join')); };

async function loadVision() {
  if (visionState === 1) { send({ t: 'ready' }); return; }
  try {
    await vision.load((p) => { visionState = Math.min(0.99, p); renderLobby(); });
    visionState = 1;
    send({ t: 'ready' });
    vision.start();
    renderLobby();
  } catch (e) {
    console.error('vision load', e);
    visionState = -1;
    renderLobby();
  }
}

// ---------- Μηνύματα ----------
function send(m) { if (game) handle(me, m); else client?.send(m); }

function handle(pid, m) { // τρέχει μόνο στο κινητό που έφτιαξε το δωμάτιο
  const now = Date.now();
  if (m.t === 'ready') game.setReady(pid);
  else if (m.t === 'look') game.setLook(m.id, m.look);
  else if (m.t === 'shot') game.shot(pid, m.to, m.w, m.zone, now, m.dist);
  else if (m.t === 'throw') game.throwGrenade(pid, now);
  else if (m.t === 'boom') game.explode(pid, m.hits, now);
  else return;
  sync();
}

function sync() {
  if (!game) return;
  const s = game.snapshot(Date.now());
  host.broadcast({ t: 'state', s });
  onState(s);
}

function onState(s) {
  const prev = state?.phase;
  state = s;
  stateAt = Date.now();
  if (s.phase !== prev) {
    if (s.phase === 'countdown' || (s.phase === 'playing' && prev !== 'countdown')) beginMatch();
    else if (s.phase === 'ended') showResults();
    else if (s.phase === 'lobby' && prev) openLobby();
  }
  if (s.phase === 'lobby') renderLobby(); else if (s.phase !== 'ended') renderHud();
}

// ---------- Δωμάτιο ----------
function openLobby() {
  const url = `${location.origin}${location.pathname}#${code}`;
  $('roomCode').textContent = code;
  const q = qrcode(0, 'M');
  q.addData(url); q.make();
  $('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  $('share').onclick = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Camera Shooter', text: `Έλα να παίξουμε. Κωδικός: ${code}`, url });
      else { await navigator.clipboard.writeText(url); toast('Το link αντιγράφηκε'); }
    } catch { /* ο χρήστης έκλεισε το παράθυρο */ }
  };
  show('lobby');
  renderLobby();
}

function renderLobby() {
  if (!state || document.body.dataset.screen !== 'lobby') return;
  $('players').replaceChildren(...state.players.map((p) => {
    const li = document.createElement('li'), box = document.createElement('i'), text = document.createElement('div');
    const b = document.createElement('b'), small = document.createElement('small');
    box.className = 'shirt';
    if (p.look) { box.classList.add('on'); box.style.background = shirt(p.look); }
    b.textContent = p.id === me ? `${p.name} (εσύ)` : p.name;
    small.textContent = !p.ready
      ? (p.id === me ? (visionState < 0 ? 'Η αναγνώριση δεν φόρτωσε' : `Φορτώνει ${Math.round(visionState * 100)}%`) : 'Φορτώνει…')
      : !p.look ? 'Θέλει σκανάρισμα' : `Έτοιμος, ${lookName(p.look)}`;
    text.append(b, small);
    li.append(box, text);
    if (p.id !== me) {
      const btn = document.createElement('button');
      btn.textContent = p.look ? 'Ξανά' : 'Σκάναρε';
      btn.disabled = visionState !== 1;
      btn.onclick = () => openScan(p.id);
      li.append(btn);
    }
    return li;
  }));
  $('start').disabled = !state.canStart;
  $('lobbyHint').textContent =
    visionState < 0 ? 'Η αναγνώριση δεν φόρτωσε. Κάνε ανανέωση στη σελίδα και ξαναμπές.'
    : state.players.length < 2 ? 'Χρειάζεται τουλάχιστον ένας ακόμα παίκτης.'
    : state.players.some((p) => !p.look) ? 'Σκανάρετε ο ένας τη μπλούζα του άλλου.'
    : !state.canStart ? 'Περιμένουμε να φορτώσουν όλοι.'
    : game ? 'Όλοι έτοιμοι.' : 'Όλοι έτοιμοι. Ξεκινά όποιος έφτιαξε το δωμάτιο.';
}

$('start').onclick = () => { if (game.start(Date.now())) sync(); };
$('again').onclick = () => { if (game.backToLobby()) sync(); };

// ---------- Σκανάρισμα μπλούζας ----------
let scanning = null, photo = null; // photo: null ζωντανή κάμερα, 'busy' εξετάζεται, αλλιώς η εμφάνιση που βρέθηκε
vision.wanted = () => (scanning !== null && !photo) || state?.phase === 'playing';

function openScan(id) {
  scanning = id; vision.scan = true;
  $('scanTitle').textContent = `Μπλούζα: ${player(id)?.name ?? ''}`;
  liveScan('Βάλε τον παίκτη στο πλαίσιο και βγάλε φωτογραφία.');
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
  $('scanInfo').textContent = !t ? 'Δεν βλέπω άνθρωπο ακόμα. Δείξε τον από τη μέση και πάνω.' : t.dist > 5 ? 'Τον βλέπω, αλλά είναι μακριά. Πλησίασε λίγο.' : 'Τον βλέπω. Πάτα το κουμπί όταν φαίνεται καθαρά η μπλούζα.';
}

async function takePhoto() {
  if (photo || scanning === null) return;
  photo = 'busy';
  unlock(); play('shutter');
  $('scanShot').disabled = true;
  $('scanInfo').textContent = 'Κοιτάω τη φωτογραφία…';
  const v = $('cam'), snap = $('snap'), who = scanning;
  snap.width = v.videoWidth; snap.height = v.videoHeight;
  snap.getContext('2d').drawImage(v, 0, 0);
  snap.hidden = false;
  $('scan').classList.add('photo');
  let targets = [];
  try { targets = (await vision.look(true)).now.targets; } catch (e) { console.warn('photo', e); }
  if (scanning !== who || photo !== 'busy') return; // πάτησε Πίσω στο μεταξύ
  const t = centered(targets);
  if (!t) return liveScan('Δεν βρήκα άνθρωπο σε αυτή τη φωτογραφία. Βγάλε άλλη, από τη μέση και πάνω.', 3500);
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
  $('scanInfo').textContent = twin && mine - twin.score < 0.35
    ? `Μοιάζει πολύ με τη μπλούζα: ${player(twin.id)?.name}. Καλύτερα να αλλάξει ο ένας, αλλιώς θα τους μπερδεύει.`
    : 'Αυτή είναι η μπλούζα; Αν το πλαίσιο δεν έπεσε πάνω της, βγάλε άλλη.';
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
$('scanRetry').onclick = () => liveScan('Βάλε τον παίκτη στο πλαίσιο και βγάλε φωτογραφία.');
$('scanBack').onclick = closeScan;
$('scanSave').onclick = () => {
  if (!photo || photo === 'busy') return;
  myLooks.set(scanning, photo);
  send({ t: 'look', id: scanning, look: photo });
  play('spawn');
  toast(`Αποθηκεύτηκε: ${lookName(photo)}`, 1800);
  closeScan();
};

// ---------- Αγώνας ----------
const fullAmmo = () => Object.fromEntries(Object.entries(WEAPONS).map(([k, w]) => [k, w.mag]));
let weapon = 'pistol', ammo = fullAmmo(), scoped = false, reloading = 0, nextShot = 0, held = null;
let blast = false, wakeLock = null, lastBeep = null;

async function stayAwake() {
  try { if (document.visibilityState === 'visible') wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* δεν υποστηρίζεται */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (wakeLock) stayAwake(); if (state) unlock(); } });
addEventListener('beforeunload', (e) => { if (state && state.phase !== 'ended' && (host?.conns.size || client)) e.preventDefault(); });

function beginMatch() {
  scanning = null; vision.scan = false; blast = false; lastBeep = null;
  $('feed').replaceChildren(); $('warn').classList.remove('on');
  resetArms();
  show('game');
  stayAwake();
}

function resetArms() {
  ammo = fullAmmo();
  setWeapon('pistol');
}

function setWeapon(w) {
  release(); setScope(false);
  clearTimeout(reloading); reloading = 0; hush(`${weapon}-reload`); // αλλαγή όπλου ακυρώνει το γέμισμα
  weapon = w;
  $('gunimg').src = `img/${w}.webp`;
  const moves = w === 'pistol' || w === 'shotgun'; // κλείστρο, τρόμπα
  if (moves) $('gunback').src = `img/${w}-back.webp`;
  for (const el of [$('gunimg'), $('gunback')]) el.classList.toggle('moves', moves);
  fx.equip(w);
  $('cross').classList.toggle('spread', !!WEAPONS[w].spread);
  $('deck').classList.toggle('canzoom', !!WEAPONS[w].zoom);
  for (const b of $('arms').children) b.setAttribute('aria-pressed', b.dataset.w === w);
  renderAmmo();
}

function setScope(on) {
  scoped = on;
  vision.zoom = on ? WEAPONS[weapon].zoom : 1;
  $('play').classList.toggle('scoped', on);
  $('zoom').setAttribute('aria-pressed', on);
}

function renderAmmo() {
  const endless = WEAPONS[weapon].mag === Infinity;
  $('ammo').textContent = endless ? '∞' : ammo[weapon];
  $('ammoText').textContent = endless ? 'σφαίρες' : reloading ? 'γεμίζει…' : 'γέμισμα';
}

const canAct = () => state?.phase === 'playing' && self()?.alive;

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
  const w = WEAPONS[weapon], now = performance.now();
  if (!canAct() || now < nextShot - 8) return;
  if (visionState !== 1) { toast('Φορτώνει η αναγνώριση…', 1200); return; }
  if (reloading) return;
  if (ammo[weapon] <= 0) { play('empty'); reload(); return; }
  ammo[weapon]--; renderAmmo();
  nextShot = now + w.cooldownMs;
  play(weapon);
  fx.shot(scoped);
  judge(weapon);
  if (ammo[weapon] === 0) setTimeout(() => { if (ammo[weapon] === 0) reload(); }, Math.min(1150, w.cooldownMs)); // πρώτα η βολή και η όπλιση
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
for (const b of $('arms').children) b.addEventListener('pointerdown', () => { if (canAct() && b.dataset.w !== weapon) { play('swap'); setWeapon(b.dataset.w); } });
$('zoom').addEventListener('pointerdown', () => { if (canAct() && WEAPONS[weapon].zoom && !reloading) { play('zoom'); setScope(!scoped); } });
$('reload').addEventListener('pointerdown', reload);
$('throw').addEventListener('pointerdown', () => {
  if (!canAct() || blast || self().grenades <= 0) return;
  release(); setScope(false);
  clearTimeout(reloading); reloading = 0; hush(`${weapon}-reload`); renderAmmo();
  nextShot = performance.now() + 1050; // τα χέρια είναι απασχολημένα
  play('pin', 0.2);
  play('throw', 0.54);
  blast = true;
  send({ t: 'throw' });
  setTimeout(explode, GRENADE.fuseMs);
  fx.throwGrenade();
});

const isEnemy = (h) => !!h?.id && h.id !== me;
const under = (pass, w) => (WEAPONS[w].spread ? pellets(pass, WEAPONS[w].spread) : pass.aimed);

// Η σφαίρα κρίνεται στην εικόνα τη στιγμή που πάτησες. Αν το πάτημα κούνησε το κινητό, μετρά και η αμέσως προηγούμενη.
async function judge(w) {
  let look;
  try { look = await vision.look(); } catch { return; }
  const h = [look.now, look.prev].map((p) => p && under(p, w)).find(isEnemy);
  if (h) send({ t: 'shot', to: h.id, w, zone: h.zone, dist: h.dist });
}

// Χειροβομβίδα: όποιος φαίνεται τη στιγμή που σκάει, με την απόστασή του.
async function explode() {
  const hits = new Map();
  try {
    const { now } = await Promise.race([vision.look(true), new Promise((_, no) => setTimeout(no, 1500))]);
    for (const t of now.targets) if (isEnemy(t) && !(hits.get(t.id) < t.dist)) hits.set(t.id, t.dist);
  } catch { /* χωρίς εικόνα σκάει χωρίς να πετύχει κανέναν */ }
  blast = false;
  send({ t: 'boom', hits: [...hits].map(([id, dist]) => ({ id, dist })) });
}

vision.onPass = (pass) => {
  if (scanning) scanPass(pass);
  else if (state?.phase === 'playing') aimHint(under(pass, weapon));
};

// Τα σκάγια πετυχαίνουν και λίγο δίπλα από το στόχαστρο. Headshot μόνο αν σημαδεύεις ακριβώς το κεφάλι.
function pellets(pass, spread) {
  const h = aimAt(pass.targets, pass.aim, pass.longSide * spread);
  return h && { ...h, zone: pass.aimed?.id === h.id ? pass.aimed.zone : 'body' };
}

let hintAt = 0;
function aimHint(a) {
  const enemy = isEnemy(a) ? player(a.id) : null;
  if (enemy) {
    hintAt = performance.now();
    $('target').textContent = `${enemy.name}, ${a.dist.toFixed(0)} μ.`;
    $('cross').classList.toggle('enemy', enemy.alive && shotDamage(WEAPONS[weapon], a.dist) > 0); // κόκκινο μόνο αν φτάνει το όπλο
  } else if (performance.now() - hintAt > 350) {
    $('target').textContent = a && !a.id ? 'Άγνωστο χρώμα' : '';
    $('cross').classList.remove('enemy');
  }
}

// ---------- Τι βλέπω και τι ακούω ----------
const warnings = new Set();

function onEvent(ev) {
  const mine = ev.by === me, onMe = ev.to === me;
  if (ev.e === 'go') play('go');
  else if (ev.e === 'hit') {
    if (mine) {
      play(ev.head ? 'head' : 'hit');
      $('mark').classList.toggle('head', ev.head);
      $('mark').animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], 320);
    }
    if (onMe) {
      play('hurt'); navigator.vibrate?.(ev.dmg > 30 ? 220 : 90);
      $('hurt').animate([{ opacity: Math.min(1, 0.45 + ev.dmg / 80) }, { opacity: 0 }], 550);
      if (ev.weapon === 'grenade') { play('boom'); fx.explosion(1, false); } else fx.hurt(ev.dmg);
    }
  } else if (ev.e === 'blocked' && mine) toast('Μόλις ξαναμπήκε, έχει προστασία', 900);
  else if (ev.e === 'kill') {
    const li = document.createElement('li');
    const how = ev.weapon === 'grenade' ? 'με χειροβομβίδα' : ev.head ? 'με headshot' : '';
    li.textContent = `${nameOf(ev.by)} → ${nameOf(ev.to)} ${how}`;
    li.addEventListener('animationend', () => li.remove());
    $('feed').append(li);
    if (mine) play('kill');
    if (onMe) { play('die'); navigator.vibrate?.([200, 80, 300]); killer = nameOf(ev.by); resetArms(); }
  } else if (ev.e === 'respawn' && onMe) play('spawn');
  else if (ev.e === 'grenade' && !mine) {
    warnings.add(ev.by);
    $('warn').classList.add('on');
    for (let i = 0; i < 4; i++) setTimeout(() => play('beep'), i * 500);
    setTimeout(() => clearWarning(ev.by), GRENADE.fuseMs + 1500);
  } else if (ev.e === 'boom') {
    clearWarning(ev.by);
    play(mine ? 'boom' : 'boom-far');
    fx.explosion(mine ? 0.85 : 0.3, mine);
    if (mine) $('blast').animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  }
}
function clearWarning(id) { warnings.delete(id); if (!warnings.size) $('warn').classList.remove('on'); }

for (const n of [...Object.keys(WEAPONS), 'pistol-back', 'shotgun-back']) new Image().src = `img/${n}.webp`; // έτοιμα πριν από την πρώτη αλλαγή όπλου

let killer = '';
function renderHud() {
  if (document.body.dataset.screen !== 'game') return;
  const p = self();
  if (!p) return;
  const since = Date.now() - stateAt;
  const left = Math.min(RULES.matchMs, Math.max(0, state.left - since));
  const sec = Math.ceil(left / 1000);
  $('clock').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('late', sec <= 30);
  $('hp').textContent = p.hp;
  $('hpbar').style.transform = `scaleX(${p.hp / RULES.maxHp})`;
  $('life').classList.toggle('low', p.hp <= 30);
  $('nades').textContent = p.grenades;
  $('throw').disabled = p.grenades <= 0;
  $('ranks').replaceChildren(...state.players.map((q) => {
    const li = document.createElement('li'), i = document.createElement('i'), n = document.createElement('span'), b = document.createElement('b');
    li.className = `${q.id === me ? 'me' : ''} ${q.online ? '' : 'off'}`;
    i.style.background = shirt(q.look); n.textContent = q.name; b.textContent = q.kills;
    li.append(i, n, b);
    return li;
  }));

  const cover = $('cover');
  if (state.phase === 'countdown') {
    const n = Math.max(1, Math.ceil((state.startsIn - since) / 1000));
    cover.className = 'on calm';
    $('cover1').textContent = 'Σκορπίστε!'; $('cover2').textContent = n; $('cover3').textContent = '';
    if (lastBeep !== n) { lastBeep = n; play('beep'); }
  } else if (!p.alive) {
    cover.className = 'on';
    $('cover1').textContent = `Σε σκότωσε: ${killer || '?'}`;
    $('cover2').textContent = Math.max(1, Math.ceil((p.respawnIn - since) / 1000));
    $('cover3').textContent = 'Απομακρύνσου πριν ξαναμπείς';
  } else cover.className = '';
}
setInterval(() => { if (state?.phase === 'countdown' || state?.phase === 'playing') renderHud(); }, 200);

function showResults() {
  release();
  const [a, b] = state.players;
  const tie = b && a.kills === b.kills && a.deaths === b.deaths;
  $('winner').textContent = tie ? 'Ισοπαλία' : a.id === me ? 'Νίκησες!' : `Νικητής: ${a.name}`;
  $('results').replaceChildren(...state.players.map((p) => {
    const tr = document.createElement('tr'), n = document.createElement('td'), k = document.createElement('td'), d = document.createElement('td'), i = document.createElement('i');
    if (p.id === me) tr.className = 'me';
    i.style.background = shirt(p.look);
    n.append(i, p.name); k.textContent = p.kills; d.textContent = p.deaths;
    tr.append(n, k, d);
    return tr;
  }));
  $('endHint').textContent = game ? '' : 'Νέο γύρο ξεκινά όποιος έφτιαξε το δωμάτιο.';
  play('kill');
  show('end');
}
