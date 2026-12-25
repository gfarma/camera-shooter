// Δεύτερος δρόμος: όταν το δίκτυο δεν αφήνει δύο κινητά να μιλήσουν απευθείας, τα μηνύματα περνούν από έναν server (φάκελος relay/).
// Οι συνδέσεις εδώ μοιάζουν με του PeerJS (on, send, close, open), για να μην ξεχωρίζει κανείς άλλος από πού ήρθε ένα μήνυμα.
// Κάθε διεύθυνση του παιχνιδιού έχει τον δικό της server. Κενό: μόνο απευθείας σύνδεση.
const RELAY = globalThis.location?.hostname === 'gfarma.github.io'
  ? 'wss://camera-shooter-relay.camshoot-live.workers.dev'
  : 'wss://camera-shooter.camshoot-live.workers.dev';
export const relayUrl = () => globalThis.RELAY_URL ?? RELAY;

class Line {
  constructor(put, end) { Object.assign(this, { put, end, open: false, relayed: true, serialization: 'json', on: this.on.bind(this) }); this.calls = { open: [], data: [], close: [] }; }
  on(e, f) { this.calls[e]?.push(f); }
  emit(e, x) { for (const f of this.calls[e]) f(x); }
  opened() { this.open = true; this.emit('open'); }
  got(text) { let m; try { m = JSON.parse(text); } catch { return; } this.emit('data', m); }
  send(m) { if (this.open) this.put(JSON.stringify(m)); }
  closed() { if (this.dead) return; this.dead = true; this.open = false; this.emit('close'); }
  close() { if (this.dead) return; this.end(); this.closed(); }
}

// Ο παίκτης προς το δωμάτιο. nobody: δεν υπάρχει host σε αυτή τη διεύθυνση.
export function dial(room, nobody) {
  const ws = new WebSocket(`${relayUrl()}/r/${room}`);
  const c = new Line((t) => ws.send(t), () => ws.close());
  ws.onopen = () => { if (!c.dead) c.opened(); };
  ws.onmessage = (e) => { if (!c.dead) c.got(e.data); };
  ws.onclose = () => { const early = !c.dead && !c.heard; c.closed(); if (early) nobody(); };
  c.on('data', () => { c.heard = true; });
  return c;
}

// Ο host ακούει όσο είναι ανοιχτό το δωμάτιο, και ξανασυνδέεται μόνος του. accept(c) για κάθε νέο παίκτη.
export class Exchange {
  constructor(room, token, accept) { Object.assign(this, { room, token, accept, lines: new Map() }); this.#connect(); this.timer = setInterval(() => this.#check(), 5000); }

  #connect() {
    const ws = new WebSocket(`${relayUrl()}/r/${this.room}?host=${this.token}`);
    this.ws = ws; this.heard = Date.now();
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.heard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch { return; } // pong
      if (m.l) { for (const [i, c] of [...this.lines]) if (!m.l.includes(i)) this.#gone(i, c); return; }
      let c = this.lines.get(m.i);
      if (m.c) { if (c) this.#gone(m.i, c); return; }
      if (!c) { c = this.#line(m.i); this.accept(c); c.opened(); }
      if (typeof m.d === 'string') c.got(m.d);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.retry = setTimeout(() => this.#connect(), 2000); } };
  }
  #put(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  #line(i) {
    const c = new Line((d) => this.#put({ i, d }), () => { this.lines.delete(i); this.#put({ i, c: 1 }); });
    this.lines.set(i, c);
    return c;
  }
  #gone(i, c) { this.lines.delete(i); c.closed(); }
  // Γραμμή που κόπηκε βουβά: δεν γύρισε pong.
  #check() {
    if (this.ws?.readyState !== 1) return;
    if (this.asked && Date.now() - this.asked < 9000 && this.heard < this.asked) { this.renew(); return; }
    this.asked = Date.now(); this.ws.send('ping');
  }
  renew() { this.asked = 0; clearTimeout(this.retry); const old = this.ws; this.ws = null; old?.close(); this.#connect(); }
  close() { clearInterval(this.timer); clearTimeout(this.retry); const old = this.ws; this.ws = null; old?.close(); for (const c of this.lines.values()) c.closed(); this.lines.clear(); }
}
