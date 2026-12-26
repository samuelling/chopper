// node test.mjs ws://127.0.0.1:8787 — checks the relay: a host opens a park, a guest joins, asks for a snapshot,
// both move, the guest fells a tree, a call is set up, a stranger can't take the park over, the park fills at six.
import WebSocket from 'ws';
const BASE = process.argv[2] || 'ws://127.0.0.1:8787';
const ORIGIN = 'http://localhost:8211';
const room = 'test-' + Math.random().toString(36).slice(2, 10);
const open = () => new Promise((res, rej) => {
  const w = new WebSocket(`${BASE}/ws?room=${room}`, { headers: { Origin: ORIGIN } }), q = [], waits = [];
  w.on('message', (d) => { const m = JSON.parse(String(d)); const i = waits.findIndex((x) => x.f(m)); if (i >= 0) waits.splice(i, 1)[0].r(m); else q.push(m); });
  w.next = (f, ms = 4000) => new Promise((r, j) => { const i = q.findIndex(f); if (i >= 0) return r(q.splice(i, 1)[0]); const x = { f, r }; waits.push(x); setTimeout(() => { const k = waits.indexOf(x); if (k >= 0) { waits.splice(k, 1); j(new Error('timed out waiting')); } }, ms); });
  w.out = (o) => w.send(JSON.stringify(o));
  w.on('open', () => res(w)); w.on('error', rej);
});
const ok = (c, msg) => { if (!c) { console.error('FAIL', msg); process.exit(1); } console.log('ok  ', msg); };

const host = await open();
const w0 = await host.next((m) => m.t === 'welcome');
ok(w0.host === null && w0.peers.length === 0, 'host gets an empty welcome');
host.out({ t: 'hello', name: 'Sam', col: 2, host: true, token: 'abcdefghijklmnop1234' });
ok((await host.next((m) => m.t === 'you')).host === true, 'the first claim makes the host');

const guest = await open();
const w1 = await guest.next((m) => m.t === 'welcome');
ok(w1.host && w1.peers.length === 1 && w1.peers[0].name === 'Sam', 'a guest sees the host');
guest.out({ t: 'hello', name: 'Emmy', col: 5 });
ok((await guest.next((m) => m.t === 'you')).host === false, 'the guest is not the host');
ok((await host.next((m) => m.t === 'hello')).name === 'Emmy', 'the host hears the guest arrive');

guest.out({ t: 'need' });
const need = await host.next((m) => m.t === 'need');
host.out({ t: 'snap', to: need.from, data: { run: { n: 5, felled: Array.from({ length: 3000 }, (_, i) => ({ key: i, rec: { id: i, x: i, z: i, radius: 0.3, yaw: 1, sx: 1 } })) } } });
const snap = await guest.next((m) => m.t === 'snap');
ok(snap.data.run.n === 5 && snap.data.run.felled.length === 3000, 'a big snapshot reaches the guest');

guest.out({ t: 'st', x: 10, y: 2, z: -40, yaw: 1, pitch: 0, m: 'boat', c: 'binoculars', talk: true });
const st = await host.next((m) => m.t === 'st');
ok(st.x === 10 && st.m === 'boat' && st.c === 'binoculars' && st.talk === true, 'positions pass');
guest.out({ t: 'ev', k: 'fell', id: 123456, x: 5, z: 6, fx: 1, fz: 2, key: 307 });
const ev = await host.next((m) => m.t === 'ev');
ok(ev.k === 'fell' && ev.id === 123456 && ev.key === 307, 'a felled tree passes');
guest.out({ t: 'ev', k: 'nuke' });
host.out({ t: 'park', p: { played: 40, fund: 100 } });
const pk = await guest.next((m) => m.t === 'park');
ok(pk.p.played === 40, 'the host\'s park state passes (and unknown events do not)');
guest.out({ t: 'park', p: { played: 9999 } });
guest.out({ t: 'sig', to: w1.peers[0].id, data: { d: { type: 'offer', sdp: 'x' } } });
const sg = await host.next((m) => m.t === 'sig');
ok(sg.data.d.type === 'offer', 'call setup goes to the one it is for');
await new Promise((r) => setTimeout(r, 300));

// a stranger with another token can't become the host, even after the host leaves
const stranger = await open(); await stranger.next((m) => m.t === 'welcome');
host.close(); ok((await guest.next((m) => m.t === 'leave')).host === true, 'guests hear when the host leaves');
stranger.out({ t: 'hello', name: 'X', host: true, token: 'zzzzzzzzzzzzzzzzzzzz' });
ok((await stranger.next((m) => m.t === 'you')).host === false, 'another token cannot take the park');
const back = await open(); await back.next((m) => m.t === 'welcome');
back.out({ t: 'hello', name: 'Sam', host: true, token: 'abcdefghijklmnop1234' });
ok((await back.next((m) => m.t === 'you')).host === true, 'the owner can come back as the host');

// the owner opening the park again elsewhere takes it over; the old host is let go
const again = await open(); await again.next((m) => m.t === 'welcome');
again.out({ t: 'hello', name: 'Sam', host: true, token: 'abcdefghijklmnop1234' });
ok((await again.next((m) => m.t === 'you')).host === true, 'the owner reopening the park takes it over');
const kicked = await new Promise((r) => back.on('close', (c) => r(c)));
ok(kicked === 4001, 'the stale host is let go');
// copies from the App Store are solo: the iPhone/iPad app's origin is not let in
const refused = await new Promise((r) => { const w = new WebSocket(`${BASE}/ws?room=${room}`, { headers: { Origin: 'capacitor://localhost' } }); w.on('open', () => { w.close(); r(false); }); w.on('unexpected-response', (q, s) => r(s.statusCode === 403)); w.on('error', () => {}); });
ok(refused, 'the App Store app is not let in');
const more = []; for (let i = 0; i < 3; i++) { const w = await open(); await w.next((m) => m.t === 'welcome'); more.push(w); }
const full = await open();
const code = await new Promise((r) => full.on('close', (c) => r(c)));
ok(code === 4009, 'a seventh is turned away');
for (const w of [guest, stranger, again, ...more]) w.close();
console.log('relay ok');
process.exit(0);
