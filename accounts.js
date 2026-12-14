/* Chess2 accounts: users, passwords, login sessions (cookie), profiles, ratings, game history, global chat log. */
'use strict';
const crypto = require('crypto');
const store = require('./store');

const COOKIE = 'c2sid';
const CATS = ['bullet', 'blitz', 'rapid', 'three', 'four', 'br'];
const START_RATING = 1200;

const lname = n => String(n || '').toLowerCase();
const validName = n => /^[A-Za-z0-9_-]{3,20}$/.test(n) && !/^guest/i.test(n);

function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 32).toString('hex'); }

// Classic time-control category, chess.com style: estimated game length = base + 40 x increment
function category(tc) {
  if (!tc) return 'rapid';
  const est = tc.base + 40 * (tc.inc || 0);
  return est < 180000 ? 'bullet' : est < 600000 ? 'blitz' : 'rapid';
}

function publicUser(u) {
  if (!u) return null;
  return { name: u.name, created: u.created, desc: u.desc || '', av: u.av || 0, ratings: u.ratings, stats: u.stats };
}

async function getUser(name) {
  const k = lname(name); if (!k) return null;
  const u = await store.get('user:' + k);
  if (u && u.ratings) for (const c of CATS) if (u.ratings[c] == null) u.ratings[c] = START_RATING; // categories added after the account was made
  return u;
}
function saveUser(u) { store.set('user:' + u.lname, u); }

async function register(name, pw) {
  name = String(name || '').trim();
  if (!validName(name)) return { err: 'Username must be 3–20 letters, numbers, _ or -, and cannot start with "Guest".' };
  if (String(pw || '').length < 6) return { err: 'Password must be at least 6 characters.' };
  if (await getUser(name)) return { err: 'That username is taken.' };
  const salt = crypto.randomBytes(16).toString('hex');
  const u = {
    name, lname: lname(name), salt, hash: hashPw(pw, salt), created: Date.now(), desc: '', av: 0,
    ratings: Object.fromEntries(CATS.map(c => [c, START_RATING])),
    stats: { games: 0, w: 0, l: 0, d: 0 }
  };
  saveUser(u);
  const idx = (await store.get('users')) || []; idx.push(u.lname); store.set('users', idx);
  return { user: u };
}

async function login(name, pw) {
  const u = await getUser(name);
  if (!u) return { err: 'Wrong username or password.' };
  const h = hashPw(pw, u.salt);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'))) return { err: 'Wrong username or password.' };
  return { user: u };
}

// ---- sessions (random token in an HttpOnly cookie)
async function newSession(u) {
  const tok = crypto.randomBytes(24).toString('base64url');
  store.set('sess:' + tok, { u: u.lname, at: Date.now() });
  return tok;
}
async function userFromCookie(header) {
  const m = /(?:^|;\s*)c2sid=([A-Za-z0-9_-]{20,})/.exec(header || '');
  if (!m) return null;
  const s = await store.get('sess:' + m[1]);
  if (!s) return null;
  return getUser(s.u);
}
function endSession(header) {
  const m = /(?:^|;\s*)c2sid=([A-Za-z0-9_-]{20,})/.exec(header || '');
  if (m) store.del('sess:' + m[1]);
}
function cookieHeader(tok, secure) {
  const life = tok ? 'Max-Age=31536000' : 'Max-Age=0';
  return COOKIE + '=' + (tok || '') + '; Path=/; HttpOnly; SameSite=Lax; ' + life + (secure ? '; Secure' : '');
}

// ---- profile edits
async function updateProfile(u, body) {
  if (typeof body.desc === 'string') u.desc = body.desc.slice(0, 400);
  if (typeof body.avatar === 'string') {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.avatar);
    if (!m) return { err: 'Unsupported image.' };
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length > 120000) return { err: 'Image too large.' };
    store.set('avatar:' + u.lname, { type: 'image/' + m[1], data: m[2] });
    u.av = Date.now();
  }
  if (body.avatar === null) { store.del('avatar:' + u.lname); u.av = 0; }
  saveUser(u);
  return { user: u };
}
async function avatar(name) { return store.get('avatar:' + lname(name)); }

// ---- ratings & history
const elo = (ra, rb, score, k) => Math.round(k * (score - 1 / (1 + Math.pow(10, (rb - ra) / 400))));

/* Record a finished game.
   g: { kind: classic|three|br, tc, players: [{ name, user (lname|null), bot, place (1 = winner, 0.5 = draw for classic) }],
        result, reason, moves?, sans?, rated } */
async function recordGame(g) {
  const id = crypto.randomBytes(6).toString('base64url');
  const cat = g.kind === 'classic' ? category(g.tc) : g.kind;
  const users = await Promise.all(g.players.map(p => p.user ? getUser(p.user) : null));
  const before = g.players.map((p, i) => users[i] ? users[i].ratings[cat] : START_RATING);
  const after = before.slice();
  if (g.rated) {
    const n = g.players.filter(p => !p.bot).length; // ratings only move against other people, never bots
    g.players.forEach((p, i) => {
      if (!users[i] || p.bot) return;
      let d = 0;
      g.players.forEach((q, j) => {
        if (i === j || q.bot) return;
        const s = p.place === q.place ? 0.5 : (p.place < q.place ? 1 : 0); // lower place number is better
        d += elo(before[i], before[j], s, n <= 2 ? 20 : 32 / (n - 1));
      });
      after[i] = Math.max(100, before[i] + d);
    });
  }
  const rec = {
    id, kind: g.kind, cat, tc: g.tc || null, at: Date.now(), result: g.result || '', reason: g.reason || '', rated: !!g.rated,
    players: g.players.map((p, i) => ({ name: p.name, user: p.user || null, bot: !!p.bot, place: p.place, before: users[i] ? before[i] : null, after: users[i] ? after[i] : null })),
    moves: g.moves || null, sans: g.sans || null, start: g.start || null
  };
  if (rec.moves) store.set('game:' + id, rec);
  const summary = Object.assign({}, rec, { moves: undefined, sans: undefined, n: rec.sans ? rec.sans.length : 0, replay: !!rec.moves });
  g.players.forEach((p, i) => {
    const u = users[i]; if (!u) return;
    u.ratings[cat] = after[i];
    u.stats.games++;
    const won = p.place === 1 && !g.players.every(q => q.place === p.place);
    const drew = g.players.every(q => q.place === p.place);
    if (drew) u.stats.d++; else if (won) u.stats.w++; else u.stats.l++;
    saveUser(u);
    store.lpush('hist:' + u.lname, summary, 100);
  });
  return rec;
}
async function history(name, n) { return store.lrange('hist:' + lname(name), n || 30); }
async function game(id) { return store.get('game:' + String(id).replace(/[^A-Za-z0-9_-]/g, '')); }

// ---- global chat log
async function chatLog(n) { return (await store.lrange('chat', n || 60)).slice().reverse(); }
async function chatAdd(m) { await store.lpush('chat', m, 100); }

module.exports = { register, login, newSession, userFromCookie, endSession, cookieHeader, updateProfile, avatar, getUser, publicUser,
  recordGame, history, game, chatLog, chatAdd, category, CATS, START_RATING, lname };
