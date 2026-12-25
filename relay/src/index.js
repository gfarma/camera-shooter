// Ένα δωμάτιο είναι ένα Durable Object. Ο host έχει μία γραμμή, κάθε παίκτης τη δική του, και τα μηνύματα περνούν όπως είναι.
// Προς και από τον host: { i: παίκτης, o: 1 } μπήκε, { i, c: 1 } έκλεισε, { i, d } μήνυμα, { l: [παίκτες] } ποιοι είναι μέσα.
import { DurableObject } from 'cloudflare:workers';

const MAX_GUESTS = 35, MAX_SIZE = 64 * 1024, PER_SECOND = 120, BURST = 1200;

export default {
  async fetch(req, env) {
    const url = new URL(req.url), room = /^\/r\/([A-Za-z0-9-]{5,40})$/.exec(url.pathname)?.[1];
    if (!room) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    if (![url.origin, env.ORIGIN].includes(req.headers.get('Origin') ?? '')) return new Response('forbidden', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.load = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  #host() { return this.ctx.getWebSockets('host').find((w) => w.readyState === WebSocket.OPEN); }
  #guests() { return this.ctx.getWebSockets('guest').filter((w) => w.readyState === WebSocket.OPEN); }
  #tell(m) { try { this.#host()?.send(JSON.stringify(m)); } catch { /* μόλις έκλεισε */ } }

  async fetch(req) {
    const token = new URL(req.url).searchParams.get('host');
    const [client, ws] = Object.values(new WebSocketPair());
    const refuse = (code, why) => { ws.accept(); ws.close(code, why); return new Response(null, { status: 101, webSocket: client }); };
    const host = this.#host(), guests = this.#guests();
    if (token !== null) {
      if (!/^[0-9a-f]{32}$/.test(token)) return refuse(4000, 'bad token');
      if (host) {
        if (host.deserializeAttachment().token !== token) return refuse(4009, 'taken');
        host.close(4001, 'replaced');
      }
      this.ctx.acceptWebSocket(ws, ['host']);
      ws.serializeAttachment({ token });
      ws.send(JSON.stringify({ l: guests.map((g) => g.deserializeAttachment().i) }));
    } else {
      if (!host) return refuse(4004, 'nobody there');
      if (guests.length >= MAX_GUESTS) return refuse(4029, 'full');
      const i = crypto.randomUUID().slice(0, 8);
      this.ctx.acceptWebSocket(ws, ['guest', i]);
      ws.serializeAttachment({ i });
      this.#tell({ i, o: 1 });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  #allowed(ws) {
    const now = Date.now(), l = this.load.get(ws) ?? { left: BURST, at: now };
    l.left = Math.min(BURST, l.left + ((now - l.at) / 1000) * PER_SECOND) - 1; l.at = now;
    this.load.set(ws, l);
    return l.left >= 0;
  }

  webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > MAX_SIZE || !this.#allowed(ws)) { ws.close(4008, 'too much'); this.#gone(ws); return; }
    const { i } = ws.deserializeAttachment();
    if (i) { this.#tell({ i, d: data }); return; }
    let m; try { m = JSON.parse(data); } catch { return; }
    if (typeof m?.i !== 'string') return;
    const to = this.ctx.getWebSockets(m.i)[0];
    if (!to || to === ws) return;
    if (m.c) to.close(4000, 'closed'); else if (typeof m.d === 'string') try { to.send(m.d); } catch { /* μόλις έκλεισε */ }
  }

  #gone(ws) { this.load.delete(ws); const { i } = ws.deserializeAttachment() ?? {}; if (i) this.#tell({ i, c: 1 }); }
  webSocketClose(ws) { try { ws.close(); } catch { /* έκλεισε ήδη */ } this.#gone(ws); }
  webSocketError(ws) { this.#gone(ws); }
}
