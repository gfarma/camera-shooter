// Σύνδεση κινητό με κινητό (WebRTC μέσω PeerJS). Αστέρι: όλοι μιλούν με όποιον έφτιαξε το δωμάτιο.
/* global Peer */
const PREFIX = 'camshooter-v11-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SILENCE_MS = 7000;
const options = () => ({ debug: 1, ...(globalThis.PEER_OPTIONS ?? {}) });

const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function keepSignalling(peer) {
  peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500));
}

export class Host {
  // onMessage(pid, msg), onJoin(pid, name) → { ok, reason }, onLeave(pid)
  constructor({ onMessage, onJoin, onLeave }) {
    Object.assign(this, { onMessage, onJoin, onLeave });
    this.conns = new Map();
  }

  async open() {
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      try {
        this.peer = await new Promise((ok, no) => {
          const p = new Peer(PREFIX + code, options());
          const t = setTimeout(() => { p.destroy(); no(Object.assign(new Error('timeout'), { type: 'network' })); }, 12000);
          p.on('open', () => { clearTimeout(t); ok(p); });
          p.on('error', (e) => { clearTimeout(t); no(e); });
        });
        this.code = code;
        break;
      } catch (e) { if (e.type !== 'unavailable-id') throw e; }
    }
    if (!this.peer) throw new Error('no free code');
    keepSignalling(this.peer);
    this.peer.on('connection', (c) => this.#accept(c));
    this.timer = setInterval(() => {
      for (const [pid, c] of this.conns) if (Date.now() - c.seen > SILENCE_MS) this.#drop(pid, c);
    }, 1000);
    return this.code;
  }

  #accept(c) {
    let pid = null;
    c.on('data', (m) => {
      if (this.closed || !m || typeof m !== 'object') return;
      c.seen = Date.now();
      if (pid) {
        if (this.conns.get(pid) === c && m.t !== 'ping') this.onMessage(pid, m);
        return;
      }
      if (m.t !== 'join' || typeof m.pid !== 'string' || !/^[a-z0-9]{8,24}$/.test(m.pid)) return;
      const r = this.onJoin(m.pid, m.name);
      if (!r.ok) { c.send({ t: 'refused', reason: r.reason }); setTimeout(() => c.close(), 800); return; }
      pid = m.pid;
      const old = this.conns.get(pid);
      this.conns.set(pid, c);
      if (old && old !== c) old.close();
      c.send({ t: 'welcome' });
    });
    c.on('close', () => { if (pid) this.#drop(pid, c); });
  }

  #drop(pid, c) {
    if (this.conns.get(pid) !== c) return;
    this.conns.delete(pid);
    c.close();
    if (this.closed) return;
    this.onLeave(pid);
  }

  // Το last φεύγει πρώτα, και η σύνδεση κλείνει λίγο μετά για να προλάβει να φτάσει.
  close(last) {
    this.closed = true;
    clearInterval(this.timer);
    if (last) this.broadcast(last);
    setTimeout(() => { this.peer?.destroy(); this.conns.clear(); }, last ? 400 : 0);
  }

  broadcast(m) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  // Ό,τι διαφέρει για τον καθένα: make(pid) → μήνυμα.
  each(make) { for (const [pid, c] of this.conns) if (c.open) c.send(make(pid)); }
}

export class Client {
  // onMessage(msg), onStatus('ok' | 'lost' | 'refused', reason)
  constructor({ code, pid, name, onMessage, onStatus }) {
    Object.assign(this, { code, pid, name, onMessage, onStatus });
    this.closed = false;
    this.seen = 0;
  }

  // Λύνεται όταν μπούμε στο δωμάτιο. Αν μετά πέσει η σύνδεση, ξαναπροσπαθεί μόνο του.
  async open() {
    await this.#connect();
    this.timer = setInterval(() => {
      this.send({ t: 'ping' });
      if (!this.retrying && Date.now() - this.seen > SILENCE_MS) this.#retry();
    }, 2000);
  }

  // Αν έπεσε και ο server γνωριμίας (π.χ. αλλαγή από Wi-Fi σε 4G), ξεκινά από την αρχή.
  async #signalling() {
    if (this.peer?.open) return;
    this.peer?.destroy();
    this.peer = await new Promise((ok, no) => {
      const p = new Peer(options());
      const t = setTimeout(() => { p.destroy(); no(Object.assign(new Error('timeout'), { type: 'network' })); }, 12000);
      p.on('open', () => { clearTimeout(t); ok(p); });
      p.on('error', (e) => { clearTimeout(t); no(e); });
    });
  }

  async #connect() {
    await this.#signalling();
    await new Promise((ok, no) => {
      const c = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      if (!c) { no(new Error('signalling lost')); return; }
      const fail = (e) => { clearTimeout(t); this.peer.off('error', fail); c.close(); no(e); };
      const t = setTimeout(() => fail(Object.assign(new Error('timeout'), { type: 'unreachable' })), 12000);
      this.peer.on('error', fail);
      c.on('open', () => c.send({ t: 'join', pid: this.pid, name: this.name }));
      c.on('data', (m) => {
        if (this.closed) return;
        this.seen = Date.now();
        if (m.t === 'welcome') {
          clearTimeout(t); this.peer.off('error', fail);
          this.conn = c; this.onStatus('ok'); ok();
        } else if (m.t === 'refused') {
          this.closed = true; fail(Object.assign(new Error('refused'), { type: m.reason }));
        } else this.onMessage(m);
      });
      c.on('close', () => { if (this.conn === c) this.#retry(); });
    });
  }

  async #retry() {
    if (this.retrying || this.closed) return;
    this.retrying = true;
    this.onStatus('lost');
    const old = this.conn; this.conn = null; old?.close();
    while (!this.closed) {
      try { await this.#connect(); break; } catch (e) {
        if (this.closed) { if (e.message === 'refused') this.onStatus('refused', e.type); }
        else await new Promise((r) => setTimeout(r, 2000));
      }
    }
    this.retrying = false;
  }

  close(last) {
    this.closed = true;
    clearInterval(this.timer);
    if (last) this.send(last);
    setTimeout(() => { this.conn = null; this.peer?.destroy(); }, last ? 400 : 0);
  }

  send(m) { if (this.conn?.open) this.conn.send(m); }
}
