// Together: open your park to up to five friends, or visit someone else's, and talk while you walk.
//
// The park belongs to its host. Their game keeps running it as it always does (the season, the trees, the fires, the
// fund) and the relay (relay/, a Cloudflare Worker) passes everything else around: where everyone is, what a guest did
// to the park, the host's snapshots of it, and voice-call setup. Voices go straight between devices over WebRTC.
//
// A guest's game loads the host's park: on joining, the host sends a snapshot of it (the run, the harm, the
// footprint), the page reloads with it standing in for the guest's own save (the little script at the head of
// index.html), and the guest drops in beside the host. The guest's own park, life clock and choices are not touched;
// their photos, journal and finds are still their own. When the host's season turns, the guests follow it.
import * as THREE from 'three';
import { simpleToon } from './toon.js';
import { RUN } from './run.js';
import { PRESSURE } from './pressure.js';
import { CARE } from './care.js';
import { PLATFORM, openExternal } from './platform.js';

const Q = new URLSearchParams(location.search);
const RELAY = (() => { const q = Q.get('relay'); return q && /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(q) ? q : 'wss://ashland-relay.samuelling.workers.dev'; })();
const WEB = 'https://samuelling.github.io/chopper/';     // where an invite link points, from the app as much as the web
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const MAX = 6;
// jackets: one per ranger, picked on the panel
export const JACKETS = ['#d9572b', '#2f7fbf', '#e2b33a', '#5a9e4b', '#9b5bb5', '#e07a9a'];
const VISIT_KEYS = ['ashland.run', 'ashland.damage', 'ashland.pressure', 'ashland.usage'];
const NEAR = 45, FAR = 140;          // voices: in the open up to NEAR m, then fading into the radio by FAR

const prefs = (() => { try { return JSON.parse(localStorage.getItem('ashland.net') || '{}'); } catch { return {}; } })();
prefs.parks ||= {}; prefs.blocked ||= [];
const savePrefs = () => { try { localStorage.setItem('ashland.net', JSON.stringify(prefs)); } catch {} };
const codeFromHash = () => { const m = location.hash.match(/^#r-([a-z0-9]{4}-[a-z0-9]{4})$/); return m ? m[1] : null; };
const cleanCode = (s) => { const t = String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return t.length === 8 ? `${t.slice(0, 4)}-${t.slice(4)}` : null; };
function newCode() { const a = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(8)); let s = ''; for (let i = 0; i < 8; i++) { s += a[b[i] % a.length]; if (i === 3) s += '-'; } return s; }
function newToken() { const b = crypto.getRandomValues(new Uint8Array(20)); return Array.from(b, (x) => (x % 36).toString(36)).join(''); }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const realGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

// ------------------------------------------------------------------ a ranger as the others see them
// No face and no body shape to speak of: a coat, a round head and a broad-brimmed hat, in that ranger's colour.
const OL = simpleToon('#1e1418', { side: THREE.BackSide });
const G = {
  coat: new THREE.CylinderGeometry(0.2, 0.3, 1.0, 10), head: new THREE.SphereGeometry(0.17, 14, 10),
  brim: new THREE.CylinderGeometry(0.33, 0.33, 0.025, 18), crown: new THREE.CylinderGeometry(0.13, 0.16, 0.16, 14),
  arm: new THREE.CylinderGeometry(0.055, 0.065, 0.62, 8), pack: new THREE.BoxGeometry(0.34, 0.42, 0.16), boot: new THREE.BoxGeometry(0.13, 0.12, 0.26),
  leg: new THREE.CylinderGeometry(0.075, 0.07, 0.5, 8), haft: new THREE.CylinderGeometry(0.018, 0.018, 0.7, 6), blade: new THREE.BoxGeometry(0.03, 0.12, 0.16),
};
function part(geo, mat, x, y, z, parent, ol = 1.08) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m);
  if (ol) { const o = new THREE.Mesh(geo, OL); o.scale.setScalar(ol); m.add(o); }
  return m;
}
function buildRanger(col) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const coat = simpleToon(col), dark = simpleToon('#3a2c28'), skin = simpleToon('#c9a07a'), hat = simpleToon('#8a6a3c');
  const legs = [-0.09, 0.09].map((x) => { const l = new THREE.Group(); l.position.set(x, 0.55, 0); body.add(l); part(G.leg, dark, 0, -0.25, 0, l); part(G.boot, dark, 0, -0.5, 0.04, l); return l; });
  part(G.coat, coat, 0, 1.0, 0, body);
  part(G.pack, simpleToon('#6b5a3a'), 0, 1.12, 0.22, body);
  const head = part(G.head, skin, 0, 1.68, 0, body);
  part(G.brim, hat, 0, 1.79, 0, body); part(G.crown, hat, 0, 1.88, 0, body);
  const arms = [-0.26, 0.26].map((x) => { const a = new THREE.Group(); a.position.set(x, 1.4, 0); body.add(a); part(G.arm, coat, 0, -0.29, 0, a); return a; });
  const axe = new THREE.Group(); part(G.haft, simpleToon('#9a7448'), 0, 0, 0, axe); part(G.blade, simpleToon('#b8bcc0'), 0, 0.32, -0.07, axe);
  axe.position.set(0, -0.55, -0.05); axe.rotation.x = -1.2; arms[1].add(axe); axe.visible = false;
  return { g, body, legs, arms, head, axe, coat };
}

// ------------------------------------------------------------------ the panel and the name tags
function panelHTML() {
  return `
  <div class="tg-card" role="dialog" aria-label="Play together">
    <button class="tg-x" data-tg="close" aria-label="Close">&times;</button>
    <h2>Play together</h2>
    <div data-tg-off>
      <p class="tg-lede">Open your park to up to five friends, or visit theirs. You see each other in the woods, look after the same forest, and talk.</p>
      <div class="tg-invite" data-tg-invite hidden></div>
      <label class="tg-row">Your name <input data-tg-name maxlength="24" autocomplete="nickname" placeholder="Ranger"></label>
      <div class="tg-row">Your coat <span class="tg-cols" data-tg-cols></span></div>
      <div class="tg-acts"><button class="tg-btn tg-main" data-tg="host">Open my park</button></div>
      <div class="tg-row tg-join">Have a code? <input data-tg-code maxlength="9" placeholder="abcd-efgh" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="tg-btn" data-tg="join">Join</button></div>
    </div>
    <div data-tg-on hidden>
      <p class="tg-where" data-tg-where></p>
      <div class="tg-acts" data-tg-share><button class="tg-btn tg-main" data-tg="copy">Copy invite link</button><span class="tg-code" data-tg-codeshow></span></div>
      <ul class="tg-list" data-tg-list></ul>
      <div class="tg-acts"><button class="tg-btn" data-tg="talk">Turn mic on</button><button class="tg-btn" data-tg="leave">Leave</button></div>
    </div>
    <p class="tg-note" data-tg-msg></p>
    <p class="tg-small">Voices go straight between your devices and are never recorded. The mic is only on while you say so, and goes off whenever Ashland is in the background. Headphones stop echoes. Only people with your link or code can come in. <a href="#" data-tg="report">Report a problem</a></p>
  </div>`;
}

export class Together {
  /** g: the game's parts (scene, camera, player, chunks, fire, poachers, careActs, lake, audio, ui, groundY, state()) */
  constructor(g) {
    this.g = g; this.peers = new Map(); this.ws = null; this.id = null; this.hostId = null; this.online = false; this.leaving = false; this.retries = 0;
    this.code = codeFromHash(); this.visit = window.__visit && window.__visit.code === this.code ? window.__visit : null;
    this.isHost = !!(this.code && prefs.parks[this.code]);
    this.guest = !!this.visit && !this.isHost;            // this page is showing someone else's park
    this.mic = null; this.micWanted = false; this.level = 0; this._an = null;
    this.lastSent = null; this.sendT = 0; this.parkT = 0; this.parkSig = ''; this.hostPlayed = null; this.listT = 0;
    this.group = new THREE.Group(); g.scene.add(this.group);
    this._ui();
    this._wrap();
    if (this.isHost || this.guest) this.connect();              // back after a reload (a season turning, a visit starting)
    else if (this.code) { this.open(); this.msg('You have been invited to a friend\u2019s park. Pick a name and press Join.'); this.$code.value = this.code; }
    addEventListener('visibilitychange', () => {                // the mic never stays on in the background
      if (document.hidden) { if (this.mic) { const w = this.micWanted; this.setMic(false); this.micWanted = w; } }
      else if (this.micWanted && this.online && !this.mic) this.setMic(true);
    });
    addEventListener('pagehide', () => { if (this.mic) this.setMic(false); });
    addEventListener('keydown', (e) => { if (e.code === 'KeyT' && !e.repeat && this.online && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) { e.stopImmediatePropagation(); this.setMic(!this.mic); } }, true);
  }

  // ---------------------------------------------------------------- UI
  _ui() {
    const p = this.panel = document.createElement('div'); p.id = 'together'; p.className = 'hidden'; p.innerHTML = panelHTML(); document.body.append(p);
    const $ = (s) => p.querySelector(s);
    this.$name = $('[data-tg-name]'); this.$code = $('[data-tg-code]'); this.$msg = $('[data-tg-msg]'); this.$list = $('[data-tg-list]');
    this.$name.value = prefs.name || '';
    const cols = $('[data-tg-cols]'); prefs.col = Math.min(JACKETS.length - 1, prefs.col | 0);
    JACKETS.forEach((c, i) => { const b = document.createElement('button'); b.className = 'tg-col'; b.style.background = c; b.setAttribute('aria-label', `Coat colour ${i + 1}`); b.classList.toggle('on', i === prefs.col); b.onclick = () => { prefs.col = i; savePrefs(); cols.querySelectorAll('.tg-col').forEach((x, j) => x.classList.toggle('on', j === i)); if (this.online) this._hello(); }; cols.append(b); });
    this.$name.addEventListener('change', () => { prefs.name = this.$name.value.trim().slice(0, 24); savePrefs(); if (this.online) this._hello(); });
    // nothing in here may start or resume the game behind it
    for (const ev of ['click', 'pointerdown', 'mousedown', 'touchstart', 'touchend', 'keydown']) p.addEventListener(ev, (e) => e.stopPropagation(), ev === 'touchstart' || ev === 'touchend' ? { passive: true } : false);
    p.addEventListener('click', (e) => {
      const a = e.target.closest('[data-tg]')?.dataset.tg; if (!a) { if (e.target === p) this.close(); return; }
      e.preventDefault();
      if (a === 'close') this.close();
      else if (a === 'host') this.host();
      else if (a === 'join') { const c = cleanCode(this.$code.value); if (!c) return this.msg('A code is eight letters and numbers, like abcd-efgh.'); this.join(c); }
      else if (a === 'copy') this.share();
      else if (a === 'talk') this.setMic(!this.mic);
      else if (a === 'leave') this.leave();
      else if (a === 'report') this.report();
      else if (a === 'mute' || a === 'block') { const id = e.target.closest('[data-id]')?.dataset.id, q = this.peers.get(id); if (q) a === 'mute' ? this._mute(q, !q.muted) : this._block(q); }
    });
    // a "Play together" button on the title and the pause menu
    for (const host of ['title', 'paused']) {
      const o = document.getElementById(host); if (!o) continue;
      const b = document.createElement('div'); b.className = 'fsbtn tgopen'; b.textContent = 'Play together';
      b.addEventListener('click', (e) => { e.stopPropagation(); this.open(); });
      o.querySelector('.go')?.after(b);                       // straight under Begin / Resume, so a phone shows it without scrolling
    }
    // name tags over the others, and a little chip saying who is here
    this.tags = document.createElement('div'); this.tags.id = 'rangers'; document.body.append(this.tags);
    this.chip = document.createElement('button'); this.chip.className = 'netchip'; this.chip.hidden = true; this.tags.append(this.chip);
    this.chip.addEventListener('click', (e) => { e.stopPropagation(); this.open(); });
    for (const ev of ['touchstart', 'touchend', 'pointerdown']) this.chip.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    // the talk button among the touch controls (shown only online)
    const t = this.talkBtn = document.createElement('div'); t.className = 'tbtn'; t.id = 'bTalk'; t.innerHTML = '<span>MIC</span>'; t.hidden = true;
    document.getElementById('touch')?.append(t);
    this.refresh();
  }
  open() { this.panel.classList.remove('hidden'); this.refresh(); document.exitPointerLock?.(); }
  close() { this.panel.classList.add('hidden'); }
  get isOpen() { return !this.panel.classList.contains('hidden'); }
  msg(t) { this.$msg.textContent = t || ''; }
  name() { return (this.$name.value.trim() || prefs.name || 'Ranger').slice(0, 24); }
  inviteURL() { const base = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : WEB; return `${base}#r-${this.code}`; }
  hostName() { if (this.isHost) return 'your'; const h = this.peers.get(this.hostId); return h?.name ? `${h.name}\u2019s` : this.visit?.hostName ? `${this.visit.hostName}\u2019s` : 'a friend\u2019s'; }
  refresh() {
    const p = this.panel, on = !!this.ws;
    p.querySelector('[data-tg-off]').hidden = on; p.querySelector('[data-tg-on]').hidden = !on;
    p.querySelector('[data-tg-share]').hidden = !this.isHost;
    p.querySelector('[data-tg-codeshow]').textContent = this.code ? `code ${this.code}` : '';
    const inv = p.querySelector('[data-tg-invite]'); inv.hidden = !(this.code && !on && !this.isHost);
    if (!inv.hidden) inv.innerHTML = `Invited to park <b>${esc(this.code)}</b>. <button class="tg-btn tg-main" data-tg="join">Join it</button>`;
    p.querySelector('[data-tg="host"]').textContent = 'Open my park';
    const n = this.peers.size + 1;
    p.querySelector('[data-tg-where]').textContent = !this.online ? 'Connecting\u2026' : this.isHost
      ? (n > 1 ? `Your park is open. ${n} of ${MAX} rangers here.` : 'Your park is open. Send someone the link or the code.')
      : `You are in ${this.hostName()} park. ${n} of ${MAX} rangers here.`;
    p.querySelector('[data-tg="talk"]').textContent = this.mic ? 'Turn mic off' : 'Turn mic on';
    p.querySelector('[data-tg="talk"]').classList.toggle('on', !!this.mic);
    p.querySelector('[data-tg="leave"]').textContent = this.isHost ? 'Close my park' : 'Back to my park';
    // the list
    this.$list.innerHTML = `<li><i style="background:${JACKETS[prefs.col | 0]}"></i><b>${esc(this.name())}</b> (you${this.isHost ? ', host' : ''})${this.mic ? ' \u00b7 mic on' : ''}</li>` +
      [...this.peers.values()].filter((q) => q.name != null).map((q) => `<li data-id="${q.id}"><i style="background:${JACKETS[q.col | 0]}"></i><b>${esc(q.name || 'Ranger')}</b>${q.id === this.hostId ? ' (host)' : ''}${q.talk ? ' \u00b7 talking' : ''}
        <span class="tg-pa"><button class="tg-mini" data-tg="mute">${q.muted ? 'Unmute' : 'Mute'}</button><button class="tg-mini" data-tg="block">Block</button></span></li>`).join('');
    this.chip.hidden = !this.online;
    if (this.online) this.chip.innerHTML = `<i class="${this.mic ? 'live' : ''}"></i>${this.isHost ? 'Your park' : esc(this.hostName().replace(/^./, (c) => c.toUpperCase())) + ' park'} \u00b7 ${n}${this.mic ? ' \u00b7 mic on' : ''}`;
    this.talkBtn.hidden = !this.online; this.talkBtn.classList.toggle('live', !!this.mic);
    document.body.classList.toggle('together', this.online);
  }

  // ---------------------------------------------------------------- joining and leaving
  host() {
    if (this.guest) return this.msg('You are visiting. Go back to your own park first.');
    prefs.name = this.name(); savePrefs();
    const code = newCode(); prefs.parks[code] = newToken(); savePrefs();
    for (const k of Object.keys(prefs.parks)) if (k !== code && Object.keys(prefs.parks).length > 8) delete prefs.parks[k];
    this.code = code; this.isHost = true; this.guest = false;
    history.replaceState(null, '', location.pathname + location.search + '#r-' + code);
    this.first = 'open'; this.connect();
  }
  join(code) {
    prefs.name = this.name(); savePrefs(); this.first = 'join';
    if (prefs.parks[code]) { this.code = code; this.isHost = true; history.replaceState(null, '', location.pathname + location.search + '#r-' + code); return this.connect(); }
    this.code = code; this.isHost = false; this.joining = true;
    history.replaceState(null, '', location.pathname + location.search + '#r-' + code);
    this.connect();
  }
  leave() {
    const wasGuest = this.guest;
    this.leaving = true; this._close(); this.close();
    try { sessionStorage.removeItem('ashland.visit'); } catch {}
    history.replaceState(null, '', location.pathname + location.search);
    this.code = null; this.isHost = false;
    if (wasGuest) { this.g.ui.toast('Heading back to your own park\u2026', 3); setTimeout(() => { const p = new URLSearchParams(location.search); ['x', 'z', 'yaw'].forEach((k) => p.delete(k)); location.replace(location.pathname + (p.toString() ? '?' + p : '')); }, 900); }
    this.refresh();
  }
  connect() {
    if (this.ws) return;
    let s; this.online = false; this.msg('Connecting\u2026'); this.refresh();
    try { s = new WebSocket(`${RELAY}/ws?room=${encodeURIComponent(this.code)}`); } catch { return this._fail("Couldn't reach the park server."); }
    this.ws = s; this.leaving = false;
    s.onmessage = (e) => { if (this.ws !== s) return; let m; try { m = JSON.parse(e.data); } catch { return; } this._on(m); };
    s.onclose = (e) => {
      if (this.ws !== s) return; const was = this.online;
      if (e.code === 4001) return this._fail('Your park was opened on another device, so it closed here.');
      if (this.first) {                                          // never got in: say so now (and forget a park that never opened)
        if (this.first === 'open') { delete prefs.parks[this.code]; savePrefs(); this.code = null; this.isHost = false; history.replaceState(null, '', location.pathname + location.search); }
        return this._fail(e.code === 4009 ? `That park is full (${MAX} rangers at most).` : 'Shared parks can\u2019t be reached right now. Check the connection, or try again later. Your own park is fine.');
      }
      if (!this.leaving && (was || this.isHost || this.guest) && this.retries < 8) { this._drop(); this.ws = null; this.online = false; this.retries++; this.msg('Reconnecting\u2026'); this.refresh(); this._retry = setTimeout(() => this.connect(), 1200 * this.retries); return; }
      this._fail(e.code === 4009 ? `That park is full (${MAX} rangers at most).` : was ? 'Disconnected.' : "Couldn't reach the park server. Check the connection and try again.");
    };
  }
  _fail(t) { this._close(); this.msg(t); this.joining = false; this.first = null; this.refresh(); }
  _close() { clearTimeout(this._retry); const s = this.ws; this.ws = null; this.online = false; this.id = null; this._drop(); if (s) { s.onclose = null; try { s.close(); } catch {} } this.setMic(false); this.refresh(); }
  _drop() { for (const q of [...this.peers.values()]) this._dropPeer(q.id); }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  _hello() { this.send({ t: 'hello', name: this.name(), col: prefs.col | 0, host: this.isHost, token: this.isHost ? prefs.parks[this.code] : undefined }); }

  _on(m) {
    const q = m.from && this.peers.get(m.from);
    switch (m.t) {
      case 'welcome':
        this.id = m.id; this.online = true; this.retries = 0; this.first = null; this.hostId = m.host; this.lastSent = null;
        for (const p of m.peers) this._addPeer(p, true);
        this._hello(); this.msg(''); this.refresh();
        break;
      case 'you':
        if (this.isHost && !m.host) { this._fail('That park code belongs to someone else. Open a new park instead.'); delete prefs.parks[this.code]; savePrefs(); this.isHost = false; return; }
        if (this.isHost) { this.hostId = this.id; this.g.ui.toast(this.peers.size ? 'Your park is open again.' : 'Your park is open. Copy the invite link from Play together and send it to someone.', 4); }
        else if (this.hostId) this.send({ t: 'need' });
        else this.msg('Waiting for the park\u2019s owner to open it\u2026');
        this.refresh();
        break;
      case 'hello': {
        const p = q || this._addPeer({ id: m.from }, false), isNew = p.name == null;
        p.name = m.name; p.col = m.col; this._paint(p);
        if (m.host) { this.hostId = m.from; if (!this.isHost) this.send({ t: 'need' }); }
        if (isNew && !this.joining) { this.g.ui.toast(`${m.name || 'A ranger'} ${m.host ? 'opened the park' : 'came into the park'}.`, 2.6); this.g.audio?.notify?.(); }
        this.refresh(); break;
      }
      case 'st': {
        const p = q || this._addPeer({ id: m.from }, false), first = !p.st;
        p.st = m; if (first) { p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.mesh.g.visible = !p.blocked; }
        if (p.talk !== m.talk) { p.talk = m.talk; p.tagEl.classList.toggle('talk', !!m.talk); }
        break;
      }
      case 'ev': this._event(m); break;
      case 'need': if (this.isHost) this.send({ t: 'snap', to: m.from, data: this._snapshot() }); break;
      case 'snap': this._snap(m.data); break;
      case 'park': if (this.guest && m.from === this.hostId) this._park(m.p); break;
      case 'season': if (this.guest) { this.g.ui.toast(`The season is turning in ${this.hostName()} park\u2026`, 5); this.turning = true; } break;
      case 'sig': this._sig(m.from, m.data); break;
      case 'leave': {
        const name = q?.name || 'A ranger'; this._dropPeer(m.from);
        if (m.host && this.guest) { this.hostPlayed = null; this.g.ui.toast(this.turning ? 'Waiting for the next season\u2026' : `${name} has left. You can keep walking here, or go back to your own park from Play together.`, 5); }
        else if (!this.joining) this.g.ui.toast(`${name} left the park.`, 2.4);
        if (m.host) this.hostId = null;
        this.refresh(); break;
      }
    }
  }

  // ---------------------------------------------------------------- the park: snapshots, sync and what guests do
  _snapshot() {
    const { chunks, lake, player } = this.g, felled = [];
    for (const [key, recs] of chunks.felledByChunk) for (const rec of recs) felled.push({ key, rec });
    const run = JSON.stringify({ ...RUN.s, felled, lake: lake.level });
    const store = { 'ashland.run': run }; for (const k of VISIT_KEYS.slice(1)) { const v = realGet(k); if (v != null) store[k] = v; }
    return { store, n: RUN.s.n | 0, hostName: this.name(), at: { x: player.pos.x, z: player.pos.z, yaw: player.yaw } };
  }
  _snap(d) {
    if (!d || !d.store || this.isHost) return;
    const sameSeason = this.guest && (d.n | 0) === (this.visit?.n | 0) && !this.turning;
    if (sameSeason) { this.visit.hostName = d.hostName; this.refresh(); return; }       // already here: the park syncs as it goes
    // into the host's park (or its next season): keep the snapshot for this tab, and reload beside the host
    const v = { code: this.code, n: d.n | 0, hostName: d.hostName || '', store: d.store };
    try { sessionStorage.setItem('ashland.visit', JSON.stringify(v)); sessionStorage.setItem('ashland.inplay', '1'); sessionStorage.setItem('ashland.fadein', '1'); } catch { return this._fail('This browser would not keep the park for this tab, so it can\u2019t visit.'); }
    const p = new URLSearchParams(location.search), a = d.at || {}, r = 2.5 + Math.random() * 2, t = Math.random() * 6.28;
    p.delete('season'); p.set('x', ((a.x || 0) + Math.cos(t) * r).toFixed(1)); p.set('z', ((a.z || 0) + Math.sin(t) * r).toFixed(1)); p.set('yaw', (a.yaw || 0).toFixed(2));
    this.g.ui.toast(this.guest ? 'Into the next season\u2026' : `Walking over to ${d.hostName ? d.hostName + '\u2019s' : 'the'} park\u2026`, 3);
    const f = document.getElementById('fade'); if (f) f.style.opacity = '1';
    this.leaving = true; try { this.ws?.close(); } catch {}
    setTimeout(() => location.replace(`${location.pathname}?${p}#r-${this.code}`), 900);
  }
  /** host: the park, small and often */
  _parkNow(force) {
    const { lake, fire, poachers } = this.g, S = RUN.s;
    const sap = S.saplings || [], lit = S.litterGone || [], burns = S.burns || [];
    const sig = `${sap.length}|${lit.length}|${burns.length}`;
    const p = { played: +(+S.played || 0).toFixed(2), fund: S.fund || 0, lake: +lake.level.toFixed(3), damage: +PRESSURE.damage.toFixed(4), seeds: S.seeds || 0, stock: S.saplingStock || 0, planted: S.planted || 0,
      fireS: fire?.s || S.fireS || null, poachS: poachers?.s || S.poachS || null, pause: !!this.g.state?.().interlude };
    if (force || sig !== this.parkSig) { this.parkSig = sig; p.saplings = sap; p.litter = lit; }
    this.send({ t: 'park', p });
  }
  /** guest: the host's park as it stands */
  _park(p) {
    const { lake, fire, poachers, careActs } = this.g, S = RUN.s, now = performance.now();
    if (this.hostPlayed && p.played > this.hostPlayed.v) this.hostPlayed.rate = Math.min(4, Math.max(0, (p.played - this.hostPlayed.v) / Math.max(0.2, (now - this.hostPlayed.t) / 1000)));
    this.hostPlayed = { v: p.played, t: now, rate: p.pause ? 0 : this.hostPlayed?.rate ?? 1 };
    if (p.pause) this.hostPlayed.rate = 0;
    S.fund = p.fund; S.seeds = p.seeds; S.saplingStock = p.stock; S.planted = p.planted;
    lake.level = p.lake; PRESSURE.damage = p.damage;
    this.applying = true;
    try {
      if (p.fireS && fire?.s) {
        const f = fire.s, was = f.phase, to = p.fireS.phase;
        if ((was === 'burning' || was === 'located') && to === 'out') { Object.assign(f, p.fireS, { phase: was }); fire._out(!f.located); }
        else if (was === 'burning' && to === 'located') { f.phase = 'burning'; fire.locate(p.fireS.located, p.fireS.prec); Object.assign(f, p.fireS); }
        else Object.assign(f, p.fireS);
      }
      if (p.poachS && poachers?.s) { const was = poachers.s.phase; if (was === 'active' && p.poachS.phase === 'caught') poachers.catch(); Object.assign(poachers.s, p.poachS); }
    } catch (e) { console.warn('ashland: park sync', e); }
    this.applying = false;
    if (p.saplings) { S.saplings = p.saplings; if (careActs) careActs._dirty = true; }
    if (p.litter && careActs) { S.litterGone = p.litter; careActs.gone = new Set(p.litter); careActs._dirty = true; }
  }
  _wrap() {
    const { chunks, fire, poachers, careActs } = this.g;
    const after = (o, name, f) => { if (!o || typeof o[name] !== 'function') return; const orig = o[name].bind(o); o[name] = (...a) => { const pre = f.pre?.(...a); const r = orig(...a); if (this.online && !this.applying) f.post(r, pre, ...a); return r; }; o['_' + name] = orig; };
    after(chunks, 'fell', { post: (r, pre, t, fx, fz) => this.send({ t: 'ev', k: 'fell', id: t.id, key: t.chunk?.key, x: t.x, z: t.z, r: t.radius, yaw: t.yaw, sx: t.sx, fx, fz }) });
    after(fire, 'locate', { post: (ok, pre, how, prec) => { if (ok && !this.isHost) this.send({ t: 'ev', k: 'locate', how: String(how || ''), prec: +prec || 0.6 }); } });
    after(poachers, 'catch', { post: (ok) => { if (ok && !this.isHost) this.send({ t: 'ev', k: 'poach' }); } });
    after(careActs, 'pickUp', { pre: () => careActs.nearest?.id, post: (ok, id) => { if (ok && id != null && !this.isHost) this.send({ t: 'ev', k: 'litter', id }); } });
    after(careActs, 'plant', { pre: () => (RUN.s.saplings || []).length, post: (r, n) => { const s = RUN.s.saplings || []; if (s.length > n && !this.isHost) { const t = s[s.length - 1]; this.send({ t: 'ev', k: 'plant', x: t.x, z: t.z, yaw: t.yaw }); } } });
    after(careActs, 'plantShore', { post: (n, pre, pl) => { if (n && !this.isHost) this.send({ t: 'ev', k: 'shore', x: pl.pos.x, z: pl.pos.z }); } });
  }
  _event(m) {
    const { chunks, fire, poachers, careActs } = this.g, who = this.peers.get(m.from);
    this.applying = true;
    try {
      if (m.k === 'fell') this._fell(m);
      else if (!this.isHost) { /* the rest is the host's to do; the park sync brings it here */ }
      else if (m.k === 'locate') { if (fire?.locate(m.how || 'friend', m.prec)) this.g.ui.toast(`${who?.name || 'A ranger'} called in the fire.`, 3); }
      else if (m.k === 'poach') { if (poachers?.catch()) this.g.ui.toast(`${who?.name || 'A ranger'} caught the poachers.`, 3); }
      else if (m.k === 'litter') { if (careActs && !careActs.gone.has(m.id)) { careActs.gone.add(m.id); RUN.s.litterGone = [...careActs.gone]; CARE.add(0.004); careActs._dirty = true; RUN.save?.(); } }
      else if (m.k === 'plant') {
        const S = RUN.s; S.saplings ||= [];
        if (!S.saplings.some((s) => Math.hypot(s.x - m.x, s.z - m.z) < 1.2)) {
          if ((S.saplingStock || 0) > 0) S.saplingStock--; else if ((S.seeds || 0) > 0) S.seeds--;
          S.saplings.push({ x: m.x, z: m.z, yaw: m.yaw || 0, age0: RUN.n + S.played / Math.max(1, RUN.len) }); S.planted = (S.planted || 0) + 1;
          careActs?._plantedCare?.(); if (careActs) careActs._dirty = true; RUN.save?.();
        }
      }
      else if (m.k === 'shore') { careActs?._plantShore?.({ pos: { x: m.x, z: m.z } }); }
    } catch (e) { console.warn('ashland: a friend\u2019s change', m.k, e); }
    this.applying = false;
    if (this.isHost && m.k !== 'fell') this._parkNow(true);
  }
  _fell(m) {
    const { chunks } = this.g;
    if (chunks.felled.has(m.id)) return;
    const ch = chunks.chunks.get(m.key), tree = ch?.trees?.find((t) => t.id === m.id);
    if (tree && tree.alive !== false) { chunks._fell(tree, m.fx ?? tree.x - 1, m.fz ?? tree.z); return; }
    // not loaded here: leave a stump for when it is
    const rec = { id: m.id, x: m.x, z: m.z, radius: m.r || 0.3, yaw: m.yaw || 0, sx: m.sx || 1 };
    chunks.felled.set(m.id, rec); if (!chunks.felledByChunk.has(m.key)) chunks.felledByChunk.set(m.key, []); chunks.felledByChunk.get(m.key).push(rec); chunks.felledCount++;
  }
  /** the host's season is ending: tell the guests, so they follow it into the next */
  seasonTurning(phase) { if (this.isHost && this.online) this.send({ t: 'season', n: RUN.s.n | 0, phase: phase || 'turn' }); }
  /** guests don't run the clock or the endings: the host's park does */
  get clockOwner() { return !this.guest; }

  // ---------------------------------------------------------------- the others: rangers in the woods, and their voices
  _addPeer(p, init) {
    if (this.peers.has(p.id)) return this.peers.get(p.id);
    const tag = document.createElement('div'); tag.className = 'rtag'; tag.hidden = true; tag.innerHTML = '<b></b><i></i>'; this.tags.append(tag);
    const q = { id: p.id, name: p.name ?? null, col: p.col | 0, st: p.st || null, x: 0, y: 0, z: 0, yaw: 0, walk: 0, tagEl: tag, pc: null, cands: [], muted: false, blocked: false, talk: false };
    q.mesh = buildRanger(JACKETS[q.col]); q.mesh.g.visible = false; this.group.add(q.mesh.g);
    if (p.st) { q.st = p.st; q.x = p.st.x; q.y = p.st.y; q.z = p.st.z; q.yaw = p.st.yaw; q.mesh.g.visible = true; }
    q.blocked = prefs.blocked.includes(q.name); if (q.blocked) q.muted = true;
    this.peers.set(p.id, q); this._paint(q);
    if (init) this._pc(q, true);
    return q;
  }
  _paint(q) {
    q.tagEl.querySelector('b').textContent = q.name || 'Ranger';
    q.mesh.coat.color.set(JACKETS[q.col | 0]);
    q.blocked = prefs.blocked.includes(q.name); if (q.blocked) { q.muted = true; this._mute(q, true); }
  }
  _dropPeer(id) {
    const q = this.peers.get(id); if (!q) return; this.peers.delete(id);
    try { q.pc?.close(); } catch {}
    q.tagEl.remove(); this.group.remove(q.mesh.g);
    for (const n of ['src', 'near', 'far', 'gain']) try { q[n]?.disconnect(); } catch {}
    if (q.el) q.el.srcObject = null;
  }
  _mute(q, on) { q.muted = on; if (q.gain) q.gain.gain.value = on ? 0 : 1; if (q.el && !q.gain) q.el.muted = on; this.refresh(); }
  _block(q) {
    if (!confirm(`Block ${q.name || 'this ranger'}? You won't hear or see them in any park, on this device.`)) return;
    if (q.name && !prefs.blocked.includes(q.name)) { prefs.blocked.push(q.name); savePrefs(); }
    q.blocked = true; q.mesh.g.visible = false; q.tagEl.hidden = true; this._mute(q, true);
  }
  report() {
    const who = [...this.peers.values()].map((q) => q.name || 'Ranger').join(', ');
    const body = `What happened:\n\n\nPark code: ${this.code || '-'}\nRangers there: ${who || '-'}\n(Ashland ${PLATFORM.app || 'web'})`;
    openExternal(`mailto:samuelling@me.com?subject=${encodeURIComponent('Ashland: a problem in a shared park')}&body=${encodeURIComponent(body)}`);
  }
  share() {
    const u = this.inviteURL(), txt = `Come walk in my Ashland park. Open this link, or enter the code ${this.code} under Play together.`;
    (async () => {
      let ok = false;
      if (navigator.share && (PLATFORM.touch || PLATFORM.app)) { try { await navigator.share({ title: 'Ashland', text: txt, url: u }); ok = true; } catch {} }
      if (!ok) { try { await navigator.clipboard.writeText(u); ok = true; this.msg('Invite link copied.'); } catch { this.msg(u); } }
    })();
  }

  // voice: one call to each of the others, mic track in when it's on
  _pc(q, init) {
    const pc = new RTCPeerConnection({ iceServers: ICE }); q.pc = pc; q.init = init;
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'sig', to: q.id, data: { c: e.candidate.toJSON() } }); };
    pc.ontrack = (e) => this._track(q, e.track);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'connected') this._attach(q); else if (pc.connectionState === 'failed' && q.init && pc.restartIce) pc.restartIce(); };
    if (init) {
      pc.addTransceiver('audio', { direction: 'sendrecv' }); this._attach(q);
      pc.onnegotiationneeded = async () => { try { await pc.setLocalDescription(await pc.createOffer()); this.send({ t: 'sig', to: q.id, data: { d: pc.localDescription.toJSON() } }); } catch {} };
    }
    return pc;
  }
  async _sig(from, data) {
    const q = this.peers.get(from) || this._addPeer({ id: from }, false);
    try {
      if (data.d) {
        const d = data.d;
        if (d.type === 'offer') {
          if (q.pc && q.pc.signalingState === 'have-local-offer') { if (this.id > from) return; await q.pc.setLocalDescription({ type: 'rollback' }); q.init = false; }
          if (!q.pc) this._pc(q, false);
          await q.pc.setRemoteDescription(d);
          for (const t of q.pc.getTransceivers()) if (t.direction === 'recvonly' || t.direction === 'inactive') t.direction = 'sendrecv';
          this._attach(q);
          await q.pc.setLocalDescription(await q.pc.createAnswer());
          this.send({ t: 'sig', to: from, data: { d: q.pc.localDescription.toJSON() } });
        } else if (d.type === 'answer' && q.pc && q.pc.signalingState === 'have-local-offer') await q.pc.setRemoteDescription(d);
        if (q.pc?.remoteDescription) for (const c of q.cands.splice(0)) await q.pc.addIceCandidate(c).catch(() => {});
      } else if (data.c) {
        if (q.pc?.remoteDescription) await q.pc.addIceCandidate(data.c).catch(() => {}); else q.cands.push(data.c);
      }
    } catch (e) { console.warn('ashland: call setup', e); }
  }
  _attach(q) {
    if (!q.pc) return; const want = this.mic ? this.mic.getAudioTracks()[0] : null;
    for (const t of q.pc.getTransceivers()) if (t.sender && t.currentDirection !== 'stopped' && t.sender.track !== want) t.sender.replaceTrack(want).catch(() => {});
  }
  _track(q, track) {
    if (track.kind !== 'audio') return;
    q.stream = new MediaStream([track]);
    // Chrome only feeds a remote stream into Web Audio while a media element is also playing it
    q.el = new Audio(); q.el.muted = true; q.el.playsInline = true; q.el.srcObject = q.stream; q.el.play().catch(() => {});
    for (const n of ['src']) try { q[n]?.disconnect(); } catch {}
    q.src = null; this._voice(q);
  }
  /** a voice in the woods: placed where that ranger stands, and, far off, coming over the radio instead */
  _voice(q) {
    const ctx = this.g.audio?.ctx, out = this.g.audio?.master;
    if (!ctx || !out || !q.stream || q.src) return;
    q.src = ctx.createMediaStreamSource(q.stream);
    if (!q.gain) {
      q.gain = ctx.createGain(); q.gain.gain.value = q.muted ? 0 : 1;
      q.near = ctx.createPanner(); Object.assign(q.near, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 3, maxDistance: 400, rolloffFactor: 0.9 });
      q.nearG = ctx.createGain(); q.near.connect(q.nearG); q.nearG.connect(out);
      // the radio: narrow, a little gritty, and the same wherever they are
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2900;
      const sh = ctx.createWaveShaper(); const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); } sh.curve = c;
      q.far = ctx.createGain(); q.far.gain.value = 0;
      q.gain.connect(q.near); q.gain.connect(hp); hp.connect(lp); lp.connect(sh); sh.connect(q.far); q.far.connect(out);
    }
    q.src.connect(q.gain);
  }
  async setMic(on) {
    this.micWanted = on;
    if (!on) { if (this.mic) { for (const t of this.mic.getTracks()) t.stop(); this.mic = null; this._an = null; } for (const q of this.peers.values()) this._attach(q); this.refresh(); return; }
    if (this.mic) return;
    if (!navigator.mediaDevices?.getUserMedia) { this.micWanted = false; this.g.ui.toast('This browser has no microphone access.', 3); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!this.micWanted || !this.online || document.hidden) { for (const t of s.getTracks()) t.stop(); return; }
      this.mic = s;
      const ctx = this.g.audio?.ctx; if (ctx) { const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(s).connect(an); this._an = an; this._buf = new Uint8Array(an.fftSize); }
      this.g.ui.toast(this.peers.size ? 'Mic on. Near you they hear you in the open; far off, over the radio.' : 'Mic on. Nobody else is here yet.', 3);
    } catch { this.micWanted = false; this.g.ui.toast('The microphone is blocked. Allow it in settings to talk.', 3.5); }
    for (const q of this.peers.values()) this._attach(q);
    this.refresh();
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    if (!this.online) return;
    const { player, camera } = this.g, now = performance.now();
    // the clock, on a guest: the host's, run on between its reports
    if (this.guest && this.hostPlayed) RUN.s.played = Math.min(RUN.len, this.hostPlayed.v + this.hostPlayed.rate * (now - this.hostPlayed.t) / 1000);
    // how loud I am right now (for the "talking" mark on my tag)
    let talk = false;
    if (this.mic && this._an) { this._an.getByteTimeDomainData(this._buf); let s = 0; for (let i = 0; i < this._buf.length; i += 4) { const v = (this._buf[i] - 128) / 128; s += v * v; } this.level = Math.max(this.level * 0.9, Math.sqrt(s / (this._buf.length / 4))); talk = this.level > 0.035; }
    // where I am, at most ten times a second and only when it changes
    if (now - this.sendT > 100) {
      const st = this.g.state(), L = this.lastSent;
      const o = { x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(2), m: st.mode, c: player.carry === 'none' ? '' : player.carry, talk };
      if (!L || Math.abs(o.x - L.x) + Math.abs(o.y - L.y) + Math.abs(o.z - L.z) > 0.03 || Math.abs(o.yaw - L.yaw) > 0.02 || o.m !== L.m || o.c !== L.c || o.talk !== L.talk || now - this.sendT > 4000) { this.send({ t: 'st', ...o }); this.lastSent = o; this.sendT = now; }
    }
    if (this.isHost && this.peers.size && now - this.parkT > 1500) { this.parkT = now; this._parkNow(false); }
    if ((this.listT += dt) > 1 && this.isOpen) { this.listT = 0; this.refresh(); }
    // the others glide to where they said they were, walk, and speak from there
    const k = Math.min(1, dt * 8), ctx = this.g.audio?.ctx, L = ctx?.listener;
    if (L) {
      const f = new THREE.Vector3(); camera.getWorldDirection(f); const c = camera.position;
      if (L.positionX) { L.positionX.value = c.x; L.positionY.value = c.y; L.positionZ.value = c.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
      else { L.setPosition(c.x, c.y, c.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
    }
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3();
    for (const q of this.peers.values()) {
      if (q.stream && !q.src) this._voice(q);           // the sound only starts with the first tap
      if (!q.st) continue;
      const s = q.st, dx = s.x - q.x, dz = s.z - q.z, moved = Math.hypot(dx, dz);
      q.x += dx * k; q.y += (s.y - q.y) * k; q.z += dz * k;
      let dy = s.yaw - q.yaw; dy -= 2 * Math.PI * Math.round(dy / (2 * Math.PI)); q.yaw += dy * k;
      const M = q.mesh; M.g.position.set(q.x, q.y, q.z); M.g.rotation.y = q.yaw;
      const sitting = s.m === 'sit' || s.m === 'boat' || s.m === 'hammock', swim = s.m === 'swim';
      q.walk += moved * 3.2 + (moved > 0.01 ? dt * 6 : 0);
      const sw = sitting || swim ? 0 : Math.min(0.6, moved * 8) * Math.sin(q.walk);
      M.legs[0].rotation.x = sitting ? -1.4 : sw; M.legs[1].rotation.x = sitting ? -1.4 : -sw;
      M.arms[0].rotation.x = -sw * 0.8; M.arms[1].rotation.x = s.c === 'axe' ? -0.5 : sw * 0.8;
      M.body.position.y = sitting ? -0.45 : swim ? -1.25 : Math.abs(Math.sin(q.walk)) * 0.03;
      M.axe.visible = s.c === 'axe';
      M.g.visible = !q.blocked && s.m !== 'hammock';
      // voice placement: in the open near by, over the radio far away
      const d = Math.hypot(q.x - camera.position.x, q.z - camera.position.z);
      if (q.near) {
        const P = q.near; if (P.positionX) { P.positionX.value = q.x; P.positionY.value = q.y + 1.65; P.positionZ.value = q.z; } else P.setPosition(q.x, q.y + 1.65, q.z);
        const t = Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR)));
        q.nearG.gain.value = 1 - t; q.far.gain.value = 0.55 * t;
      }
      // the name tag
      v.set(q.x, q.y + (sitting ? 1.6 : 2.15), q.z).project(camera);
      const show = !q.blocked && v.z < 1 && d < 600 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
      if (q.tagEl.hidden === show) q.tagEl.hidden = !show;
      if (show) { q.tagEl.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${((1 - v.y) / 2 * H).toFixed(1)}px) translate(-50%, -100%)`; q.tagEl.style.opacity = d > 150 ? '0.6' : '1'; q.tagEl.querySelector('i').textContent = d > 40 ? `${Math.round(d)} m` : ''; }
    }
  }
}
