/* Chess2 multiplayer server — zero dependencies. Run: node server.js  (then open http://localhost:3000) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PUB = path.join(__dirname, 'public');
const C2 = require('./public/engine.js');
const AI = require('./public/ai.js');
const Match = require('./public/match.js');
const BR = require('./public/br.js');
const Acc = require('./accounts');
const Store = require('./store');
const PORT = Number(process.env.PORT) || 3000;

// ---------------- static files ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  if ((req.url || '').startsWith('/api/')) return api(req, res).catch(e => { console.error('api error', e); json(res, 500, { err: 'Server error' }); });
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------------- accounts API ----------------
function json(res, code, obj, headers) { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers || {})); res.end(JSON.stringify(obj)); }
function body(req, max) {
  return new Promise((ok, bad) => {
    let n = 0; const parts = [];
    req.on('data', d => { n += d.length; if (n > max) { bad(new Error('too large')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { ok({}); } });
    req.on('error', bad);
  });
}
const tries = new Map(); // ip -> { n, t }: slow down password guessing
function limited(req) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(), now = Date.now();
  const e = tries.get(ip) || { n: 0, t: now }; if (now - e.t > 60000) { e.n = 0; e.t = now; }
  e.n++; tries.set(ip, e); return e.n > 12;
}
const secureReq = req => req.headers['x-forwarded-proto'] === 'https';

async function api(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, M = req.method;
  const me = await Acc.userFromCookie(req.headers.cookie);
  if (p === '/api/me') return json(res, 200, { user: Acc.publicUser(me), persistent: Store.persistent });
  if ((p === '/api/register' || p === '/api/login') && M === 'POST') {
    if (limited(req)) return json(res, 429, { err: 'Too many attempts. Wait a minute and try again.' });
    const b = await body(req, 4000);
    const r = p === '/api/register' ? await Acc.register(b.name, b.password) : await Acc.login(b.name, b.password);
    if (r.err) return json(res, 400, { err: r.err });
    const tok = await Acc.newSession(r.user);
    return json(res, 200, { user: Acc.publicUser(r.user) }, { 'Set-Cookie': Acc.cookieHeader(tok, secureReq(req)) });
  }
  if (p === '/api/logout' && M === 'POST') { Acc.endSession(req.headers.cookie); return json(res, 200, { ok: true }, { 'Set-Cookie': Acc.cookieHeader(null, secureReq(req)) }); }
  if (p === '/api/profile' && M === 'POST') {
    if (!me) return json(res, 401, { err: 'Log in first.' });
    let b; try { b = await body(req, 250000); } catch (e) { return json(res, 413, { err: 'Image too large.' }); }
    const r = await Acc.updateProfile(me, b);
    if (r.err) return json(res, 400, { err: r.err });
    refreshUser(me);
    return json(res, 200, { user: Acc.publicUser(me) });
  }
  let m;
  if ((m = /^\/api\/user\/([^/]+)$/.exec(p))) {
    const u = await Acc.getUser(decodeURIComponent(m[1]));
    if (!u) return json(res, 404, { err: 'No such player.' });
    const online = [...clients].some(c => c.user && c.user.lname === u.lname);
    return json(res, 200, { user: Acc.publicUser(u), online, games: await Acc.history(u.lname, 40) });
  }
  if ((m = /^\/api\/avatar\/([^/]+)$/.exec(p))) {
    const a = await Acc.avatar(decodeURIComponent(m[1]));
    if (!a) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': a.type, 'Cache-Control': 'public, max-age=86400' });
    return res.end(Buffer.from(a.data, 'base64'));
  }
  if ((m = /^\/api\/game\/([^/]+)$/.exec(p))) {
    const g = await Acc.game(m[1]);
    return g ? json(res, 200, { game: g }) : json(res, 404, { err: 'Game not found.' });
  }
  if (p === '/api/botgame' && M === 'POST') { // offline games vs bots go into your history (unrated)
    if (!me) return json(res, 401, { err: 'Log in first.' });
    const b = await body(req, 200000);
    if (!['classic', 'three', 'four', 'br'].includes(b.kind) || !Array.isArray(b.players) || b.players.length > 8) return json(res, 400, { err: 'Bad game.' });
    const mine = b.players.findIndex(x => x && x.me);
    if (mine < 0) return json(res, 400, { err: 'Bad game.' });
    const players = b.players.map((x, i) => ({ name: i === mine ? me.name : String(x.name || 'Bot').slice(0, 30), user: i === mine ? me.lname : null, bot: i !== mine, place: Number(x.place) || 2 }));
    const okMoves = Array.isArray(b.moves) && b.moves.length <= 1000 && b.moves.every(x => x && Number.isInteger(x.f) && Number.isInteger(x.t));
    await Acc.recordGame({ kind: b.kind, tc: null, players, result: String(b.result || '').slice(0, 40), reason: String(b.reason || '').slice(0, 60), rated: false,
      moves: okMoves ? b.moves.map(x => ({ f: x.f, t: x.t, promo: x.promo || null })) : null, sans: okMoves && Array.isArray(b.sans) ? b.sans.map(x => String(x).slice(0, 12)) : null,
      start: typeof b.start === 'string' && C2.decodePos(b.start) ? b.start.slice(0, 200) : null });
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { err: 'Not found' });
}

// ---------------- minimal WebSocket ----------------
let nextId = 1;
const clients = new Set();
server.on('upgrade', (req, sock) => {
  if (req.url !== '/ws') return sock.destroy();
  const key = req.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { id: nextId++, sock, name: 'Guest', room: null, buf: Buffer.alloc(0), alive: true, user: null, ready: null };
  clients.add(c);
  sock.on('data', d => { c.buf = Buffer.concat([c.buf, d]); c.ready.then(() => parseFrames(c)); });
  sock.on('close', () => drop(c));
  sock.on('error', () => drop(c));
  // the login cookie comes with the WebSocket handshake
  c.ready = Acc.userFromCookie(req.headers.cookie).then(async u => {
    if (u) { c.user = u; c.name = u.name; }
    send(c, { type: 'hello', id: c.id, user: Acc.publicUser(u) });
    send(c, { type: 'gchatlog', list: await Acc.chatLog(60) });
    broadcastCounts();
  }).catch(() => {});
});
function refreshUser(u) { for (const c of clients) if (c.user && c.user.lname === u.lname) { c.user = u; c.name = u.name; } }
function seatOf(c, cat) { return { name: c.name, conn: c, bot: 0, user: c.user ? c.user.lname : null, av: c.user ? c.user.av : 0, rating: c.user ? c.user.ratings[cat] : null }; }

function parseFrames(c) {
  while (c.buf.length >= 2) {
    const b = c.buf, op = b[0] & 15, masked = b[1] & 128;
    let len = b[1] & 127, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 1 << 20) return c.sock.destroy();
    const need = off + (masked ? 4 : 0) + len;
    if (b.length < need) return;
    let payload = b.slice(off + (masked ? 4 : 0), need);
    if (masked) { const mk = b.slice(off, off + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mk[i & 3]; }
    c.buf = b.slice(need);
    if (op === 8) { c.sock.end(); return; }
    if (op === 9) { rawSend(c, payload, 10); continue; }
    if (op === 1) { try { onMessage(c, JSON.parse(payload.toString('utf8'))); } catch (e) { console.error('bad message', e.message); } }
  }
}
function rawSend(c, data, op) {
  if (c.sock.destroyed) return;
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([128 | op, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 128 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 128 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  c.sock.write(Buffer.concat([head, data]));
}
function send(c, obj) { if (c && c.sock) rawSend(c, Buffer.from(JSON.stringify(obj)), 1); }

// ---------------- rooms ----------------
const rooms = new Map();
const classicQueue = new Map(); // tcKey -> client
const BOT_NAMES = ['Thane Gregor', 'Wyvernia', 'Squire Ned', 'Lady Rookwell', 'Bishop Ambrose', 'Sir Pawnsalot', 'Knightshade', 'Queen Decima', 'Castellan', 'Old Grimm', 'Baron Tenfold'];
const CAPS = { classic: 2, three: 3, four: 4, br: 8 };
const LOBBY_WAIT = { three: 30000, four: 30000, br: 25000 };

function code() { let s; do { s = Math.random().toString(36).slice(2, 7).toUpperCase(); } while (rooms.has(s)); return s; }
function botName(room) {
  const used = new Set(room.seats.map(x => x.name));
  const free = BOT_NAMES.filter(n => !used.has(n));
  return (free.length ? free[(Math.random() * free.length) | 0] : 'Bot ' + room.seats.length) + ' (bot)';
}

function newRoom(kind, opts) {
  const r = { code: code(), kind, tc: opts.tc || null, priv: !!opts.priv, seats: [], started: false, host: null, deadline: null, chat: [] };
  rooms.set(r.code, r);
  return r;
}
function members(r) { return r.seats.filter(s => s.conn).map(s => s.conn); }
function bcast(r, obj) { for (const c of members(r)) send(c, obj); }

function lobbyInfo(r) {
  return { code: r.code, kind: r.kind, start: r.start || null, priv: r.priv, tc: r.tc, cap: CAPS[r.kind], seats: r.seats.map(s => ({ name: s.name, bot: !!s.bot, user: s.user || null, av: s.av || 0, rating: s.rating || null })), startsIn: r.deadline ? Math.max(0, r.deadline - Date.now()) : null };
}
function pushLobby(r) { for (const c of members(r)) send(c, { type: 'lobby', room: lobbyInfo(r), host: r.host === c }); }

function joinRoom(c, r) {
  leave(c);
  if (r.started) return send(c, { type: 'error', msg: 'That game has already started.' });
  if (r.seats.length >= CAPS[r.kind]) return send(c, { type: 'error', msg: 'That room is full.' });
  r.seats.push(seatOf(c, catOf(r)));
  c.room = r;
  if (!r.host) r.host = c;
  if (!r.priv && LOBBY_WAIT[r.kind] && !r.deadline) r.deadline = Date.now() + LOBBY_WAIT[r.kind];
  if (r.seats.length >= CAPS[r.kind]) return startRoom(r);
  pushLobby(r);
}

function catOf(r) { return r.kind === 'classic' ? Acc.category(r.tc) : r.kind; }
function fillBots(r) { while (r.seats.length < CAPS[r.kind]) r.seats.push({ name: botName(r), conn: null, bot: r.kind === 'three' || r.kind === 'four' ? 2 : 1 }); }

function startRoom(r) {
  if (r.started) return;
  if (r.kind === 'classic') { if (r.seats.length < 2) return; if (Math.random() < 0.5) r.seats.reverse(); }
  else { fillBots(r); for (let i = r.seats.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [r.seats[i], r.seats[j]] = [r.seats[j], r.seats[i]]; } }
  r.started = true; r.deadline = null;
  r.seats.forEach((s, i) => { if (s.conn) send(s.conn, { type: 'start', kind: r.kind, seat: i, code: r.code }); });
  if (r.kind === 'br') {
    r.br = BR.create(r.seats.map(s => ({ name: s.name, bot: !s.conn, user: s.user, av: s.av, rating: s.rating })));
    let n = 0;
    r.timer = setInterval(() => {
      BR.tick(r.br, 100);
      if (++n % 1 === 0) bcast(r, { type: 'br', s: r.br });
      if (r.br.phase === 'over') { clearInterval(r.timer); finishGame(r); setTimeout(() => rooms.delete(r.code), 60000); }
    }, 100);
  } else {
    r.match = Match.create(r.kind, r.seats.map(s => ({ name: s.name, rating: s.rating, bot: s.bot, user: s.user, av: s.av })), r.tc, r.start);
    pushState(r);
    r.timer = setInterval(() => { if (Match.tick(r.match, Date.now())) afterMove(r); }, 200);
    maybeBot(r);
  }
}

function pushState(r) { const snap = Match.snapshot(r.match, Date.now()); bcast(r, { type: 'state', snap }); }
function afterMove(r) {
  pushState(r);
  if (r.match.over) { clearInterval(r.timer); finishGame(r); setTimeout(() => rooms.delete(r.code), 60000); return; }
  maybeBot(r);
}
function maybeBot(r) {
  const M = r.match; if (M.over) return;
  const seat = r.seats[M.s.turn];
  if (!seat || seat.conn || !seat.bot) return;
  const ply = M.s.ply;
  setTimeout(() => {
    if (M.over || M.s.ply !== ply) return;
    const mv = r.kind === 'classic' ? AI.bestMove2p(M.s, 3) : AI.bestMoveMulti(M.s, seat.bot);
    if (mv) Match.play(M, mv, Date.now());
    afterMove(r);
  }, 1000);
}

// save the finished game to every logged-in player's history and update ratings
async function finishGame(r) {
  if (r.recorded) return; r.recorded = true;
  try {
    let players, result = '', reason = '', moves = null, sans = null;
    if (r.br) {
      players = r.seats.map((s, i) => ({ name: s.name.replace(/ \(left\)$/, ''), user: s.user || null, bot: !!s.bot && !s.user, place: r.br.players[i].place || (r.br.winner === i ? 1 : r.seats.length) }));
      result = r.br.winner >= 0 ? r.br.players[r.br.winner].name + ' won' : 'No winner';
    } else {
      const o = r.match.over;
      players = r.seats.map((s, i) => ({ name: s.name.replace(/ \(left\)$/, ''), user: s.user || null, bot: !!s.bot && !s.user, place: o.winner < 0 ? 1 : (o.winner === i ? 1 : 2) }));
      result = o.result || (o.winner >= 0 ? r.seats[o.winner].name.replace(/ \(left\)$/, '') + ' won' : 'Draw'); reason = o.reason || '';
      moves = r.match.moves.map(m => ({ f: m.f, t: m.t, promo: m.promo || null })); sans = r.match.sans.slice();
    }
    const humans = players.filter(p => !p.bot).length;
    const rec = await Acc.recordGame({ kind: r.kind, tc: r.tc, players, result, reason, moves, sans, start: r.start || null, rated: !r.start && humans >= 2 && (r.kind !== 'classic' || !!(r.match && r.match.moves.length >= 2)) });
    bcast(r, { type: 'rated', id: rec.id, rated: rec.rated, cat: rec.cat, players: rec.players.map(p => ({ name: p.name, before: p.before, after: p.after })) });
  } catch (e) { console.error('could not record game', e); }
}

function leave(c) {
  const r = c.room; if (!r) return;
  c.room = null;
  const idx = r.seats.findIndex(s => s.conn === c);
  if (!r.started) {
    if (idx >= 0) r.seats.splice(idx, 1);
    if (r.host === c) r.host = members(r)[0] || null;
    if (!members(r).length) { rooms.delete(r.code); }
    else pushLobby(r);
    return;
  }
  if (idx < 0) return;
  const seat = r.seats[idx];
  seat.conn = null; seat.name += ' (left)';
  if (r.kind === 'br') BR.resign(r.br, idx);
  else if (r.match && !r.match.over) {
    if (r.kind === 'three' || r.kind === 'four') seat.bot = 2; // a bot takes over the seat
    Match.resign(r.match, idx, Date.now()); afterMove(r);
  }
  if (!members(r).length) { clearInterval(r.timer); rooms.delete(r.code); }
}

function drop(c) {
  if (!clients.has(c)) return;
  clients.delete(c);
  for (const [k, q] of classicQueue) if (q === c) classicQueue.delete(k);
  leave(c);
  broadcastCounts();
}

function broadcastCounts() {
  const counts = { online: clients.size, playing: [...rooms.values()].filter(r => r.started).length };
  for (const c of clients) send(c, { type: 'counts', counts });
}

function onMessage(c, msg) {
  switch (msg.type) {
    case 'name': {
      if (c.user) break; // logged-in players always use their account name
      const n = String(msg.name || 'Guest').replace(/[<>]/g, '').trim().slice(0, 20) || 'Guest';
      c.name = n;
      Acc.getUser(n).then(u => { if (u && c.name === n) c.name = n.slice(0, 13) + ' (guest)'; });
      break;
    }
    case 'gchat': {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      const now = Date.now();
      if (!text) break;
      if (c.lastChat && now - c.lastChat < 1200) return send(c, { type: 'error', msg: 'Slow down a little.' });
      c.lastChat = now;
      const m = { from: c.name, user: c.user ? c.user.lname : null, av: c.user ? c.user.av : 0, text, at: now };
      Acc.chatAdd(m);
      for (const x of clients) send(x, { type: 'gchat', m });
      break;
    }
    case 'queue': {
      for (const [k, q] of classicQueue) if (q === c) classicQueue.delete(k);
      leave(c);
      if (msg.kind === 'classic') {
        const tc = msg.tc || { base: 300000, inc: 0 }, key = tc.base + '+' + tc.inc;
        const other = classicQueue.get(key);
        if (other && other !== c && clients.has(other)) {
          classicQueue.delete(key);
          const r = newRoom('classic', { tc });
          r.seats.push(seatOf(other, Acc.category(tc)), seatOf(c, Acc.category(tc)));
          other.room = r; c.room = r; startRoom(r);
        } else { classicQueue.set(key, c); send(c, { type: 'queued', kind: 'classic' }); }
      } else if (msg.kind === 'three' || msg.kind === 'four' || msg.kind === 'br') {
        let r = [...rooms.values()].find(x => x.kind === msg.kind && !x.priv && !x.started && x.seats.length < CAPS[x.kind]);
        if (!r) r = newRoom(msg.kind, { tc: msg.kind === 'three' || msg.kind === 'four' ? { base: 300000, inc: 3000 } : null });
        joinRoom(c, r);
      }
      break;
    }
    case 'cancel': for (const [k, q] of classicQueue) if (q === c) classicQueue.delete(k); leave(c); send(c, { type: 'left' }); break;
    case 'create': {
      leave(c);
      const kind = ['classic', 'three', 'four', 'br'].includes(msg.kind) ? msg.kind : 'classic';
      let start = null;
      if (kind === 'classic' && msg.pos) { // Sandbox 1v1: the game starts from the host's position
        const s = C2.decodePos(String(msg.pos)), bad = s ? C2.posProblem(s) : 'That position code can\'t be read.';
        if (bad) return send(c, { type: 'error', msg: bad });
        start = C2.encodePos(s);
      }
      const r = newRoom(kind, { priv: true, tc: msg.tc || (kind === 'br' ? null : { base: 600000, inc: 0 }) });
      r.start = start;
      joinRoom(c, r);
      break;
    }
    case 'join': {
      const r = rooms.get(String(msg.code || '').toUpperCase().trim());
      if (!r) return send(c, { type: 'error', msg: 'No room with that code.' });
      joinRoom(c, r);
      break;
    }
    case 'startNow': { const r = c.room; if (r && !r.started && r.host === c && r.kind !== 'classic') startRoom(r); break; }
    case 'move': {
      const r = c.room; if (!r || !r.match) return;
      const seat = r.seats.findIndex(s => s.conn === c);
      if (seat !== r.match.s.turn) return send(c, { type: 'error', msg: 'Not your turn.' });
      const res = Match.play(r.match, msg.m, Date.now());
      if (!res.ok && res.err !== 'Time') send(c, { type: 'error', msg: res.err });
      afterMove(r);
      break;
    }
    case 'brmove': {
      const r = c.room; if (!r || !r.br) return;
      const seat = r.seats.findIndex(s => s.conn === c);
      BR.tryMove(r.br, seat, msg.f, msg.t);
      break;
    }
    case 'resign': {
      const r = c.room; if (!r || !r.started) return;
      const seat = r.seats.findIndex(s => s.conn === c);
      if (r.br) BR.resign(r.br, seat);
      else if (r.match) { Match.resign(r.match, seat, Date.now()); afterMove(r); }
      break;
    }
    case 'chat': {
      const r = c.room; if (!r) return;
      const text = String(msg.text || '').slice(0, 200);
      if (text.trim()) bcast(r, { type: 'chat', from: c.name, text });
      break;
    }
  }
}

// keep-alive: hosting proxies drop silent WebSocket connections, so ping every client every 25s
setInterval(() => { for (const c of clients) if (c.sock) { try { rawSend(c, Buffer.alloc(0), 9); } catch (e) { /* closed */ } } }, 25000);

// lobby countdowns
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.started || !r.deadline) continue;
    if (now >= r.deadline) startRoom(r); else pushLobby(r);
  }
}, 1000);

// Start on PORT; if it is taken (e.g. Chess2 is already open), try the next few ports.
let port = PORT;
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && port < PORT + 20) { port++; server.listen(port); return; }
  console.error('\n  Could not start the Chess2 server: ' + e.message + '\n'); process.exitCode = 1;
});
server.on('listening', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  Chess2 is running!  Keep this window open while you play; close it to quit.\n');
  console.log('  Accounts are saved in: ' + Store.backend + (Store.persistent ? '' : '  (temporary: lost on restart)'));
  console.log('  Play on this computer:   http://localhost:' + port);
  for (const ip of ips) console.log('  Friends on your Wi-Fi:   http://' + ip + ':' + port);
  console.log('');
  if (process.argv.includes('--open')) {
    const url = 'http://localhost:' + port;
    const cmd = process.platform === 'win32' ? 'start "" "' + url + '"' : process.platform === 'darwin' ? 'open "' + url + '"' : 'xdg-open "' + url + '"';
    require('child_process').exec(cmd, () => {});
  }
});
server.listen(port);
