// Σύνδεση κινητό με κινητό (WebRTC μέσω PeerJS). Αστέρι: όλοι μιλούν με ένα κινητό, τον host.
// Αν ο host χαθεί, συνεχίζει άλλο κινητό με τον ίδιο κωδικό και επόμενο αριθμό (epoch), γιατί το παλιό όνομα μένει πιασμένο ως ένα λεπτό.
/* global Peer */
import { dial, Exchange, relayUrl } from './relay.js';
const PREFIX = 'camshooter-v17-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SILENCE_MS = 7000, HOST_SILENCE_MS = 4000; // ο host μιλά κάθε μισό δευτερόλεπτο, άρα η σιωπή του φαίνεται πιο γρήγορα
const options = () => ({ debug: 1, ...(globalThis.PEER_OPTIONS ?? {}) });

const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

// Αν κόλλησε αυτό το κινητό, σιωπούσαν όλοι μόνο γι' αυτό: δεν φταίει η σύνδεση. Λέει πόσα ms χάθηκαν από την προηγούμενη κλήση.
const STALL_MS = 2500;
function stallMeter() { let last = Date.now(); return () => { const gap = Date.now() - last; last += gap; return gap > STALL_MS ? gap : 0; }; }

// Κάθε κινητό έχει ένα μυστικό κλειδί. Οι άλλοι παίκτες βλέπουν μόνο το αποτύπωμά του.
const hex = (bytes) => Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{32}$/.test(k);
export const idOf = async (key) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).slice(0, 16);

// Πόσα μηνύματα δέχεται από μία σύνδεση: ως 40 το δευτερόλεπτο, με περιθώριο για όσα έρχονται μαζεμένα μετά από κόλλημα.
export function meter(perSecond = 40, burst = 400) {
  let left = burst, at = Date.now();
  return () => { const now = Date.now(); left = Math.min(burst, left + ((now - at) / 1000) * perSecond) - 1; at = now; return left < -5 * burst ? 'cut' : left < 0 ? 'skip' : 'ok'; };
}
const MAX_WAITING = 30, JOIN_MS = 20000; // συνδέσεις που δεν έχουν μπει ακόμα στο δωμάτιο

const address = (code, epoch) => PREFIX + code + (epoch ? `-${epoch}` : '');

function openPeer(id, ms = 12000) {
  return new Promise((ok, no) => {
    const p = id ? new Peer(id, options()) : new Peer(options());
    const t = setTimeout(() => { p.destroy(); no(Object.assign(new Error('timeout'), { type: 'network' })); }, ms);
    p.on('open', () => { clearTimeout(t); ok(p); });
    p.on('error', (e) => { clearTimeout(t); no(e); });
  });
}

// Δύο κινητά μπορεί να νομίζουν ότι είναι host. Κερδίζει όποιο έχει παίκτες, αλλιώς το πιο καινούργιο.
export const better = (a, b) => (!!a.others !== !!b.others ? !!a.others : a.epoch > b.epoch);
export const epochsNear = (epoch) => Array.from({ length: 6 }, (_, i) => Math.max(0, epoch - 2) + i);

// Γιατί δεν απάντησε κανείς. asleep: το κινητό του host δεν μίλησε καθόλου (κλειστή οθόνη, άλλη εφαρμογή).
// unreachable: απάντησε, αλλά το δίκτυο δεν αφήνει τα δύο κινητά να μιλήσουν μεταξύ τους.
const answered = (c) => !!(c.ice || c.peerConnection?.remoteDescription); // το ice μένει και αφού κλείσει η σύνδεση
export const whyLost = (conns) => (conns.some((c) => answered(c) && !c.open) && !conns.some((c) => c.open) ? 'unreachable' : 'asleep');

// Σε κάποια κινητά το κανάλι ανοίγει χωρίς να το πει, και το PeerJS περιμένει για πάντα. Το κοιτά μόνο του για λίγο. each: κάθε φορά που είναι ανοιχτό.
export function nudge(c, each, ms = 15000) {
  const from = Date.now(), t = setInterval(() => {
    if (Date.now() - from > ms) { clearInterval(t); return; }
    if (!c.open && c.dataChannel?.readyState === 'open') c.dataChannel.onopen?.();
    if (c.open) each?.();
  }, 300);
  return () => clearInterval(t);
}

// Τι ακριβώς έγινε, σε λίγα γράμματα κάτω από το σφάλμα. Χωρίς αυτό δεν ξεχωρίζει από μακριά ποιο κομμάτι κόπηκε.
// C: διευθύνσεις που ρώτησε, D: όσες δεν υπάρχουν, A: απάντησε ο host, O: άνοιξε το κανάλι, η κατάσταση του ICE, R: γραμμές αναμετάδοσης που άνοιξαν.
const trace = (conns, dead, lines) => `C${conns.length} D${dead.size} A${conns.filter(answered).length} O${conns.filter((c) => c.open).length} ${conns.map((c) => c.ice).filter(Boolean).join(',') || '-'}${lines.length ? ` R${lines.filter((c) => c.open).length}` : ''}`;

// Ρωτά πρώτα την πιο πιθανή διεύθυνση μόνη της, γιατί πολλές συνδέσεις μαζί φορτώνουν το κινητό. Τις άλλες μόνο αν αυτή λείπει, αργεί ή είναι χωρίς παίκτες.
// Επιστρέφει { c, epoch, others }.
const OTHERS_MS = 2500;
// Αν η απευθείας σύνδεση αργεί, δοκιμάζει και μέσω του server αναμετάδοσης. Όπου πέτυχε μία φορά έτσι, αρχίζει κατευθείαν από εκεί.
// line: υπόσχεση για τη γραμμή με τον server γνωριμίας. Αν δεν ανοίξει, μένει μόνο η αναμετάδοση.
const DIRECT_MS = 1500;
let needsRelay = false;
// wait: αν ο host έχει βγει για λίγο από το παιχνίδι, περιμένει να γυρίσει. Αλλιώς μετρά σαν να μην υπάρχει.
const AWAY = 8000; // ο host δίνει σημάδι στον server κάθε 5 δευτερόλεπτα
function seek(line, code, epochs, ms, first = epochs[0], wait = false) {
  return new Promise((ok, no) => {
    const conns = [], dead = new Set(), lines = [], hung = new Set(), stops = [], asked = new Set();
    let best = null, grace = null, done = false, away = false, peer = null, cut = null, empty = false;
    const finish = (error) => {
      if (done) return;
      done = true; clearTimeout(t); clearTimeout(grace); clearTimeout(later); clearTimeout(more); for (const stop of stops) stop(); peer?.off('error', onError);
      const what = trace(conns, dead, lines); // πριν κλείσουν, γιατί μετά δεν φαίνεται τίποτα
      for (const c of [...conns, ...lines]) if (c !== best?.c) c.close();
      if (best) { needsRelay = !!best.c.relayed; ok(best); } else no(Object.assign(error, { trace: what, away }));
    };
    const nobody = () => { if (dead.size === epochs.length && (!relayUrl() || hung.size === epochs.length) && !best) finish(cut && !empty ? cut : Object.assign(new Error('nobody there'), { type: 'peer-unavailable' })); };
    const noLine = (e) => { if (!relayUrl()) { finish(e); return; } cut = e; for (const n of epochs) dead.add(n); relay(); nobody(); };
    const gone = (epoch) => { dead.add(epoch); if (dead.size === epochs.length) relay(); nobody(); rest(); };
    const relay = () => {
      if (done || lines.length || !relayUrl()) return;
      for (const epoch of epochs) { const c = dial(address(code, epoch), (why) => { empty ||= why === 4004; hung.add(epoch); nobody(); }); lines.push(c); listen(c, epoch); }
    };
    const onError = (e) => {
      if (e.type !== 'peer-unavailable') { noLine(e); return; }
      const epoch = epochs.find((n) => String(e.message).endsWith(` ${address(code, n)}`));
      if (epoch !== undefined) gone(epoch);
    };
    const t = setTimeout(() => finish(Object.assign(new Error('timeout'), { type: whyLost([...conns, ...lines.filter((c) => c.open)]) })), ms);
    const later = setTimeout(relay, needsRelay ? 0 : DIRECT_MS);
    const listen = (c, epoch) => {
      const probe = () => { if (!c.found) c.send({ t: 'probe' }); };
      c.on('open', probe);
      let beats = 0;
      stops.push(nudge(c, () => { if (++beats % 4 === 0) probe(); }, ms)); // ξαναρωτά, μήπως χάθηκε η πρώτη ερώτηση
      c.on('data', (m) => {
        if (!done && m?.t === 'host') { if (m.gone && !wait) { empty = true; hung.add(epoch); nobody(); } else if (m.ago > AWAY) away = true; }
        if (done || m?.t !== 'here') return;
        c.found = true;
        const found = { c, epoch, others: m.others };
        if (!best || better(found, best) || (best.epoch === epoch && best.c.relayed && !c.relayed)) best = found;
        if (found.others) finish(); else { rest(); grace ??= setTimeout(finish, 600); } // μόνος του: μήπως υπάρχει και άλλος με παίκτες
      });
    };
    const ask = (epoch) => {
      if (done || !peer || cut || asked.has(epoch)) return;
      asked.add(epoch);
      const c = peer.connect(address(code, epoch), { reliable: true, serialization: 'json' });
      if (!c) { noLine(Object.assign(new Error('signalling lost'), { type: 'network' })); return; }
      conns.push(c);
      c.on('iceStateChanged', (st) => { c.ice = st; });
      listen(c, epoch);
    };
    const rest = () => epochs.forEach(ask), more = setTimeout(rest, OTHERS_MS);
    line.then((p) => { if (done) return; peer = p; p.on('error', onError); ask(first); }, (e) => { if (!done) noLine(e); });
  });
}

function keepSignalling(peer) {
  peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500));
}

// Όσο έστελνες το link από άλλη εφαρμογή, η γραμμή με τον server γνωριμίας μπορεί να κόπηκε χωρίς να το μάθει κανείς. Την ανοίγει ξανά.
const AWAY_MS = 3000;
function wakeSignalling(peer) {
  if (!globalThis.document) return; // στα τεστ δεν υπάρχει σελίδα
  let hiddenAt = 0;
  const seen = () => {
    if (peer.destroyed) { document.removeEventListener('visibilitychange', seen); return; }
    if (document.visibilityState !== 'visible') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > AWAY_MS && !peer.disconnected) peer.disconnect(); // το keepSignalling ξανασυνδέει
    hiddenAt = 0;
  };
  document.addEventListener('visibilitychange', seen);
}

export class Host {
  // onMessage(pid, msg), onJoin(pid, name) → { ok, reason }, onLeave(pid), onYield(epoch): άλλο κινητό έχει ήδη συνεχίσει τον αγώνα
  // onKnock(trace): κάποιος προσπάθησε να μπει και δεν τα κατάφερε
  constructor({ onMessage, onJoin, onLeave, onYield, onKnock }) {
    Object.assign(this, { onMessage, onJoin, onLeave, onYield, onKnock });
    this.conns = new Map();
    this.waiting = new Set();
    this.closed = false;
    this.aloneAt = 0; // πότε έμεινε χωρίς κανέναν, 0 αν δεν είχε ποτέ παίκτες ή έχει τώρα
  }

  // Χωρίς code φτιάχνει νέο δωμάτιο, αλλιώς συνεχίζει ένα που υπάρχει.
  async open(code = null, epoch = 0) {
    this.epoch = epoch;
    let cut = false; // ο server γνωριμίας δεν απαντά: το δωμάτιο ανοίγει μόνο με την αναμετάδοση και τον ξαναδοκιμάζει
    for (let i = 0; i < 5 && !this.peer && !cut; i++) {
      this.code = code ?? newCode();
      try { this.peer = await openPeer(address(this.code, epoch), relayUrl() ? 6000 : 12000); } catch (e) { if (e.type === 'unavailable-id') { if (code) throw e; } else if (relayUrl()) cut = true; else throw e; }
    }
    if (!this.peer && !cut) throw new Error('no free code');
    if (this.closed) { this.peer?.destroy(); return this.code; }
    if (this.peer) this.#listen(this.peer); else this.#later();
    if (relayUrl()) this.exchange = new Exchange(address(this.code, epoch), newKey(), (c) => this.#accept(c), () => { if (!this.peer && !this.conns.size && !this.closed) this.onYield(this.epoch); });
    if (code) this.aloneAt = Date.now();
    const stalled = stallMeter();
    this.timer = setInterval(() => {
      const lost = stalled();
      if (lost) for (const c of this.conns.values()) c.seen += lost;
      for (const [pid, c] of this.conns) if (Date.now() - c.seen > SILENCE_MS) this.#drop(pid, c);
      if (this.aloneAt && Date.now() - this.aloneAt < 120000) this.#look();
    }, 1000);
    return this.code;
  }

  #listen(peer) {
    keepSignalling(peer); wakeSignalling(peer);
    peer.on('connection', (c) => this.#accept(c));
    peer.on('error', (e) => { if (e.type === 'webrtc') this.fault = String(e.message).slice(0, 60); });
  }
  #later() {
    setTimeout(async () => {
      if (this.closed) return;
      try { this.peer = await openPeer(address(this.code, this.epoch)); } catch { this.#later(); return; }
      if (this.closed) this.peer.destroy(); else this.#listen(this.peer);
    }, 8000);
  }

  // Έμεινε μόνος: ίσως οι άλλοι συνεχίζουν σε άλλο κινητό, όσο αυτό ήταν σε κλήση ή χωρίς δίκτυο.
  async #look() {
    const line = this.peer && !this.peer.disconnected ? Promise.resolve(this.peer) : Promise.reject(Object.assign(new Error('signalling lost'), { type: 'network' }));
    line.catch(() => {});
    if (this.looking || (!relayUrl() && this.peer.disconnected)) return; // όχι peer.open: μετά από επανασύνδεση ο server δεν το ξαναλέει πάντα
    this.looking = true;
    try {
      const { c, epoch, others } = await seek(line, this.code, epochsNear(this.epoch).filter((n) => n !== this.epoch), 6000, this.epoch + 1);
      c.close();
      if (!this.closed && !this.conns.size && better({ epoch, others }, { epoch: this.epoch, others: 0 })) { this.onYield(epoch); return; }
    } catch { /* δεν υπάρχει άλλος */ }
    this.looking = false;
  }

  #accept(c) {
    if (c.serialization !== 'json' || this.waiting.size >= MAX_WAITING) { c.close(); return; }
    let pid = null, joining = false;
    const count = meter(), late = setTimeout(() => { if (!pid) { this.waiting.delete(c); c.close(); } }, JOIN_MS); // όποια δεν άνοιξε ποτέ δεν στέλνει close
    this.waiting.add(c);
    if (c.dataChannel !== undefined || c.peerConnection) nudge(c);
    const from = Date.now(); // αν στο μεταξύ μπήκε κάποιος, μάλλον ήταν αυτός από τον δεύτερο δρόμο
    setTimeout(() => { if (!pid && !c.probed && !c.relayed && !this.closed && !(this.joinedAt >= from)) this.onKnock?.(`A${answered(c) ? 1 : 0} O${c.open ? 1 : 0} ${c.ice ?? '-'}${this.fault ? ` ${this.fault}` : ''}`); }, 6000);
    c.on('iceStateChanged', (st) => { c.ice = st; });
    c.on('data', async (m) => {
      if (this.closed || !m || typeof m !== 'object') return;
      const load = count();
      if (load !== 'ok') { if (load === 'cut') c.close(); return; }
      c.seen = Date.now();
      if (pid) {
        if (this.conns.get(pid) === c && m.t !== 'ping') this.onMessage(pid, m);
        return;
      }
      if (m.t === 'probe') { c.probed = true; c.send({ t: 'here', others: this.conns.size }); return; }
      if (m.t !== 'join' || joining || !isKey(m.key)) return;
      joining = true;
      const id = await idOf(m.key);
      if (this.closed || !c.open) return;
      c.seen = Date.now();
      const r = this.onJoin(id, m.name);
      if (!r.ok) { c.send({ t: 'refused', reason: r.reason }); setTimeout(() => c.close(), 800); return; }
      pid = id;
      this.waiting.delete(c); clearTimeout(late);
      const old = this.conns.get(pid);
      this.conns.set(pid, c);
      this.joinedAt = Date.now();
      this.aloneAt = 0;
      if (old && old !== c) old.close();
      c.send({ t: 'welcome' });
    });
    c.on('close', () => { this.waiting.delete(c); clearTimeout(late); if (pid) this.#drop(pid, c); });
  }

  #drop(pid, c) {
    if (this.conns.get(pid) !== c) return;
    this.conns.delete(pid);
    c.close();
    if (this.closed) return;
    if (!this.conns.size) this.aloneAt = Date.now();
    this.onLeave(pid);
  }

  // Το last φεύγει πρώτα, και η σύνδεση κλείνει λίγο μετά για να προλάβει να φτάσει.
  close(last) {
    this.closed = true;
    clearInterval(this.timer);
    if (last) this.broadcast(last);
    const end = () => { this.peer?.destroy(); this.exchange?.close(); this.conns.clear(); };
    if (last) setTimeout(end, 400); else end();
  }

  broadcast(m) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  // Ό,τι διαφέρει για τον καθένα: make(pid) → μήνυμα.
  each(make) { for (const [pid, c] of this.conns) if (c.open) c.send(make(pid)); }
}

export class Client {
  // onMessage(msg), onStatus('ok' | 'lost' | 'refused', reason)
  // onLead(tries): ο host δεν απαντά μετά από τόσες προσπάθειες. Αν επιστρέψει true, αναλαμβάνει αυτό το κινητό.
  constructor({ code, epoch = 0, key, name, onMessage, onStatus, onLead }) {
    Object.assign(this, { code, epoch, key, name, onMessage, onStatus, onLead });
    this.closed = false;
    this.seen = 0;
  }

  // Λύνεται όταν μπούμε στο δωμάτιο. Αν μετά πέσει η σύνδεση, ξαναπροσπαθεί μόνο του.
  // patient: περιμένει ως 3 λεπτά να γυρίσει ο host στο παιχνίδι. onWait(type, trace, away): δεν απάντησε ακόμα και δοκιμάζει πάλι.
  async open(patient = false, onWait) {
    const stopped = new Promise((_, no) => { this.stop = () => no(Object.assign(new Error('stopped'), { type: 'stopped' })); });
    stopped.catch(() => {});
    for (let left = patient ? 14 : 0; ; left--) {
      try { await Promise.race([this.#connect(12000, patient), stopped]); break; } catch (e) {
        if (this.closed || left <= 0 || e.type === 'stopped') throw e;
        if (!['asleep', 'unreachable', 'peer-unavailable'].includes(e.type)) { left = Math.min(left, 2); await new Promise((r) => setTimeout(r, 1000)); }
        if (e.type === 'peer-unavailable') { left = Math.min(left, 1); await new Promise((r) => setTimeout(r, 2500)); if (this.closed) throw e; } // ίσως ο host μόλις ξανασυνδέεται
        onWait?.(e.type, e.trace, e.away);
        if (e.type === 'unreachable') left = Math.min(left, 1); // αν κόβει το δίκτυο, μία δεύτερη προσπάθεια φτάνει
        this.peer?.destroy(); // καινούργια γραμμή, μήπως κόπηκε η δική μας
      }
    }
    this.#watch();
  }
  // Για όποιον ήταν ήδη μέσα: δεν περιμένει, προσπαθεί μέχρι να τα καταφέρει.
  resume() { this.#watch(); this.#retry(); }

  #watch() {
    const stalled = stallMeter();
    this.timer = setInterval(() => {
      const lost = stalled();
      if (lost) { this.seen += lost; this.stalledAt = Date.now(); }
      this.send({ t: 'ping' });
      if (!this.retrying && Date.now() - this.seen > HOST_SILENCE_MS) this.#retry();
    }, 1000);
  }

  // Αν έπεσε και ο server γνωριμίας (π.χ. αλλαγή από Wi-Fi σε 4G), ξεκινά από την αρχή.
  #signalling() {
    if (this.opening) return this.opening;
    if (this.peer?.open) return Promise.resolve(this.peer);
    this.peer?.destroy(); this.peer = null;
    const line = this.opening = openPeer();
    line.then((p) => { this.opening = null; this.peer = p; if (this.closed) p.destroy(); }, () => { this.opening = null; });
    return line;
  }

  async #connect(ms, wait) {
    const { c, epoch } = await seek(this.#signalling(), this.code, epochsNear(this.epoch), ms, this.epoch, wait);
    await new Promise((ok, no) => {
      const fail = (e) => { clearTimeout(t); c.close(); no(e); };
      const t = setTimeout(() => fail(Object.assign(new Error('timeout'), { type: 'asleep' })), 6000);
      c.on('data', (m) => {
        if (this.closed || !m || typeof m !== 'object') return;
        this.seen = Date.now();
        if (m.t === 'welcome') {
          clearTimeout(t);
          this.conn = c; this.epoch = epoch; this.onStatus('ok'); ok();
        } else if (m.t === 'refused') {
          this.closed = true; fail(Object.assign(new Error('refused'), { type: m.reason }));
        } else if (m.t !== 'here' && m.t !== 'host') this.onMessage(m);
      });
      c.on('close', () => { if (this.conn === c) this.#retry(); });
      c.send({ t: 'join', key: this.key, name: this.name });
    });
  }

  async #retry() {
    if (this.retrying || this.closed) return;
    this.retrying = true;
    this.onStatus('lost');
    const old = this.conn; this.conn = null; old?.close();
    let tries = 0;
    while (!this.closed) {
      const from = Date.now();
      try { await this.#connect(6000); break; } catch (e) {
        if (this.closed) { if (e.message === 'refused') this.onStatus('refused', e.type); break; }
        const mine = Date.now() - from > 6000 + STALL_MS || this.stalledAt >= from;
        if (!mine && ['peer-unavailable', 'unreachable', 'asleep'].includes(e.type)) tries++; // χωρίς δικό μας internet δεν φταίει ο host
        if (e.type === 'asleep') this.peer?.destroy(); // μπορεί να κόπηκε η δική μας γραμμή
        if (tries && this.onLead?.(tries)) return;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    this.retrying = false;
  }

  close(last) {
    this.closed = true;
    this.stop?.();
    clearInterval(this.timer);
    if (last) this.send(last);
    const end = () => { this.conn?.close(); this.conn = null; this.peer?.destroy(); };
    if (last) setTimeout(end, 400); else end();
  }

  send(m) { if (this.conn?.open) this.conn.send(m); }
}
