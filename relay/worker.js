// Ashland relay: one Durable Object per room. A room is somebody's park, opened to up to five friends.
// The host (whoever opened the park, proved by a token kept on their device) holds the park itself: its season,
// its trees, its fires and its fund. The relay only passes messages: where everyone is, what they did to the park,
// the host's snapshots of it, and the small setup messages for voice calls. Voices go browser to browser (WebRTC).
const MAX_PEERS = 6, MAX_BYTES = 8192, PARK_BYTES = 65536, SNAP_BYTES = 900000, NAME = 24;
const ROOM = /^[a-z0-9][a-z0-9-]{3,47}$/, TOKEN = /^[a-z0-9]{16,64}$/;
// what a guest may ask the host to do to the park; the host's game checks each one before it does it
const EVENTS = new Set(['fell', 'locate', 'out', 'poach', 'plant', 'shore', 'litter', 'wave', 'photo']);

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
const txt = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v)) ? Math.min(hi, Math.max(lo, v)) : 0;
const newId = () => { const b = new Uint8Array(6); crypto.getRandomValues(b); return Array.from(b, x => (x % 36).toString(36)).join(''); };

export function originOk(origin, env) {
  if (!origin) return false;
  for (const o of String(env.ORIGINS || '').split(/\s+/).filter(Boolean)) {
    if (o.endsWith(':*')) { if (origin.startsWith(o.slice(0, -1))) return true; }
    else if (origin === o) return true;
  }
  return false;
}
// where someone is and what they are doing: x, y, z in metres, yaw and pitch, and a few states
const MODES = ['walk', 'boat', 'swim', 'sit', 'drone', 'rope', 'hammock'];
const CARRY = ['', 'axe', 'rod', 'phone', 'camera', 'binoculars', 'seeds', 'skis', 'drone', 'hammock'];
function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  return {
    x: num(s.x, -6000, 6000), y: num(s.y, -200, 400), z: num(s.z, -6000, 6000), yaw: num(s.yaw, -1e4, 1e4), pitch: num(s.pitch, -1.6, 1.6),
    m: MODES.includes(s.m) ? s.m : 'walk', c: CARRY.includes(s.c) ? s.c : '', talk: !!s.talk,
  };
}
function cleanEvent(m) {
  if (!EVENTS.has(m.k)) return null;
  const o = { k: m.k };
  for (const f of ['x', 'z', 'fx', 'fz', 'r', 'yaw', 'sx', 'prec']) if (typeof m[f] === 'number') o[f] = num(m[f], -6000, 6000);
  for (const f of ['id', 'how', 'item']) if (typeof m[f] === 'string' || typeof m[f] === 'number') o[f] = typeof m[f] === 'number' ? m[f] : txt(m[f], 64);
  if (typeof m.key === 'number') o.key = num(m.key, -1e7, 1e7);
  return o;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/status') return json({ open: true, app: 'ashland' });
    if (url.pathname !== '/ws') return new Response('Ashland relay', { status: 200 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!originOk(req.headers.get('Origin'), env)) return new Response('Not from Ashland', { status: 403 });
    const room = String(url.searchParams.get('room') || '').toLowerCase();
    if (!ROOM.test(room)) return new Response('Bad room code', { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
  }
};

export class Room {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  all() { return this.ctx.getWebSockets().filter(w => { const a = w.deserializeAttachment(); return a && a.id && !a.gone; }); }
  others(ws) { return this.all().filter(w => w !== ws); }
  send(ws, o) { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch (e) {} }
  hostWs() { return this.all().find(w => (w.deserializeAttachment() || {}).host); }
  who(w) { const a = w.deserializeAttachment() || {}; return { id: a.id, name: a.name, col: a.col, host: !!a.host, st: a.st }; }
  async fetch(req) {
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (this.all().length >= MAX_PEERS) { server.close(4009, 'Park full'); return new Response(null, { status: 101, webSocket: client }); }
    const id = newId();
    server.serializeAttachment({ id, name: '', col: 0, host: false, st: null, tok: 60, at: Date.now() });
    const h = this.hostWs();
    this.send(server, { t: 'welcome', id, host: h ? (h.deserializeAttachment() || {}).id : null, peers: this.others(server).map(w => this.who(w)) });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    let m; try { m = JSON.parse(raw.length > SNAP_BYTES ? '' : raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (raw.length > (m.t === 'snap' ? SNAP_BYTES : m.t === 'park' ? PARK_BYTES : MAX_BYTES)) return;
    const a = ws.deserializeAttachment() || {};
    if (!a.id || a.gone) return;
    // token bucket: 30 messages a second, bursts of 60
    const now = Date.now(); a.tok = Math.min(60, (a.tok ?? 60) + (now - (a.at || now)) * 0.03); a.at = now;
    if (a.tok < 1) { ws.serializeAttachment(a); return; }
    a.tok -= 1;
    const out = { t: m.t, from: a.id };
    switch (m.t) {
      case 'hello': {
        a.name = txt(m.name, NAME) || 'Ranger'; a.col = Math.round(num(m.col, 0, 11));
        // the park's owner: the first device to claim the room keeps its token; only that device can be its host again
        if (m.host && typeof m.token === 'string' && TOKEN.test(m.token)) {
          const kept = await this.ctx.storage.get('token');
          if (!kept) await this.ctx.storage.put('token', m.token);
          if (!kept || kept === m.token) {
            // the owner is back (a reload, or another of their devices): the token proves it, so any stale host goes
            const old = this.hostWs();
            if (old && old !== ws) { const oa = old.deserializeAttachment() || {}; oa.host = false; oa.gone = true; try { old.serializeAttachment(oa); old.close(4001, 'Opened elsewhere'); } catch (e) {} for (const w of this.others(old)) if (w !== ws) this.send(w, { t: 'leave', from: oa.id, host: true }); }
            a.host = true;
          }
        }
        Object.assign(out, { name: a.name, col: a.col, host: a.host });
        ws.serializeAttachment(a);
        this.send(ws, { t: 'you', host: a.host });
        for (const w of this.others(ws)) this.send(w, out);
        return;
      }
      case 'st': a.st = cleanState(m); if (!a.st) break; Object.assign(out, a.st); break;
      case 'ev': { const e = cleanEvent(m); if (!e) { ws.serializeAttachment(a); return; } Object.assign(out, e); break; }
      // the host's view of the park: small, often (park), or whole, to one guest who asked (snap); and the turn of a season
      case 'park': if (!a.host || !m.p || typeof m.p !== 'object') { ws.serializeAttachment(a); return; } out.p = m.p; break;
      case 'season': if (!a.host) { ws.serializeAttachment(a); return; } out.n = Math.round(num(m.n, 0, 1e5)); out.phase = txt(m.phase, 16); break;
      case 'need': { ws.serializeAttachment(a); const h = this.hostWs(); if (h && h !== ws) this.send(h, { t: 'need', from: a.id }); return; }
      case 'snap': case 'sig': {
        // a snapshot of the park (host only), and call setup, go only to the one guest they are for
        ws.serializeAttachment(a);
        if (typeof m.to !== 'string' || (m.t === 'snap' && !a.host)) return;
        const target = this.others(ws).find(w => (w.deserializeAttachment() || {}).id === m.to);
        if (!target || !m.data || typeof m.data !== 'object') return;
        this.send(target, { t: m.t, from: a.id, data: m.data });
        return;
      }
      default: ws.serializeAttachment(a); return;
    }
    ws.serializeAttachment(a);
    const s = JSON.stringify(out);
    for (const w of this.others(ws)) this.send(w, s);
  }
  async webSocketClose(ws) { this.left(ws); }
  async webSocketError(ws) { this.left(ws); }
  left(ws) {
    const a = ws.deserializeAttachment() || {};
    if (a.gone || !a.id) return;
    a.gone = true; try { ws.serializeAttachment(a); } catch (e) {}
    for (const w of this.others(ws)) this.send(w, { t: 'leave', from: a.id, host: !!a.host });
  }
}
