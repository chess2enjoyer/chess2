/* Chess2 Battle Royale: real-time simulation (per-piece cooldowns, shrinking storm, loot crates).
   Runs on the server for online games and in the browser for offline practice. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2BR = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const V = C2.VALUE;
  const CD = { P: 1400, N: 2100, B: 2100, T: 1900, W: 2300, R: 2700, Q: 3400, K: 1700 };
  const GRACE = 22000, SHRINK = 6500, COUNTDOWN = 3000, PEACE = 8000;
  const R = n => (Math.random() * n) | 0;
  const pick = a => a[R(a.length)];

  function create(entries) {
    const n = entries.length;
    const size = n <= 3 ? 16 : n <= 5 ? 20 : 24;
    const s = C2.createState({
      w: size, h: size,
      players: entries.map(e => ({ name: e.name, bot: !!e.bot, kills: 0, place: 0, user: e.user || null, av: e.av || 0, rating: e.rating || null })),
      rules: { check: false, omniPawn: true, doubleStep: false, kingCapture: true, castling: false }
    });
    s.mode = 'br'; s.t = 0; s.phase = 'countdown'; s.startAt = COUNTDOWN;
    s.zone = { x0: 0, y0: 0, x1: size - 1, y1: size - 1 };
    s.nextShrink = COUNTDOWN + GRACE; s.crates = []; s.feed = []; s.last = []; s.think = []; s.winner = -1;
    const c = (size - 1) / 2, rad = size * 0.36, off = Math.random() * Math.PI * 2;
    const extras = ['B', 'T', 'W'];
    entries.forEach((e, o) => {
      const a = off + o * Math.PI * 2 / n;
      const px = Math.round(c + Math.cos(a) * rad), py = Math.round(c + Math.sin(a) * rad);
      const layout = [[0, 0, 'K'], [-1, 0, 'N'], [1, 0, pick(extras)], [-1, -1, 'P'], [0, -1, 'P'], [1, -1, 'P'], [0, 1, 'P']];
      for (const [dx, dy, t] of layout) {
        const x = Math.max(0, Math.min(size - 1, px + dx)), y = Math.max(0, Math.min(size - 1, py + dy));
        if (!s.sq[y * size + x]) s.sq[y * size + x] = { t, o, mv: false, rd: 0 };
      }
      s.think[o] = COUNTDOWN + 1500 + Math.random() * 1500;
    });
    C2.computeKings(s);
    const nc = Math.round(size * size / 20);
    let guard = 0;
    while (s.crates.length < nc && guard++ < 5000) {
      const i = R(size * size);
      if (s.sq[i] || s.crates.includes(i)) continue;
      const x = i % size, y = (i / size) | 0;
      let near = false;
      for (let k = 0; k < s.kings.length; k++) { const ki = s.kings[k]; if (Math.max(Math.abs(ki % size - x), Math.abs(((ki / size) | 0) - y)) < 3) near = true; }
      if (!near) s.crates.push(i);
    }
    return s;
  }

  function inRect(r, x, y) { return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1; }
  function nextZone(s) {
    const z = s.zone;
    if (z.x1 - z.x0 <= 1) return z;
    return { x0: z.x0 + 1, y0: z.y0 + 1, x1: z.x1 - 1, y1: z.y1 - 1 };
  }

  function log(s, msg) { s.feed.push({ at: s.t, msg }); if (s.feed.length > 8) s.feed.shift(); }
  function aliveCount(s) { return s.players.filter(p => p.alive).length; }

  function kill(s, victim, killer, how) {
    const P = s.players[victim]; if (!P.alive) return;
    P.alive = false; P.place = aliveCount(s) + 1;
    if (killer >= 0) s.players[killer].kills++;
    const drops = [];
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.o === victim) { s.sq[i] = null; drops.push(i); } }
    s.kings[victim] = -1;
    for (const i of drops.slice(0, 2)) if (!s.crates.includes(i) && !s.sq[i]) s.crates.push(i);
    log(s, how === 'storm' ? `${P.name} was consumed by the storm` : `${s.players[killer].name} eliminated ${P.name}`);
  }

  function spawnNear(s, at, t, o) {
    const w = s.w, x = at % w, y = (at / w) | 0;
    for (const d of C2.KING8) {
      const tx = x + d[0], ty = y + d[1];
      if (C2.on(s, tx, ty) && !s.sq[ty * w + tx] && inRect(s.zone, tx, ty)) { s.sq[ty * w + tx] = { t, o, mv: true, rd: s.t + 800 }; return true; }
    }
    return false;
  }

  function openCrate(s, i) {
    const p = s.sq[i], name = s.players[p.o].name;
    let got;
    switch (p.t) {
      case 'P': got = pick(['N', 'B', 'T', 'W', 'N', 'B', 'T', 'W', 'R', 'Q']); p.t = got; break;
      case 'N': case 'B': case 'T': case 'W': got = pick(['R', 'R', 'Q']); p.t = got; break;
      case 'R': got = 'Q'; p.t = 'Q'; break;
      default: got = pick(['N', 'B', 'T', 'W', 'P']); if (!spawnNear(s, i, got, p.o)) got = null;
    }
    if (got) log(s, `${name} looted a ${C2.NAMES[got]}`);
  }

  function tryMove(s, o, f, t) {
    if (s.phase !== 'play' || !s.players[o] || !s.players[o].alive) return false;
    const p = s.sq[f]; if (!p || p.o !== o || (p.rd || 0) > s.t) return false;
    if (!C2.pieceMoves(s, f, []).some(m => m.t === t)) return false;
    const cap = s.sq[t];
    if (cap && s.t < s.startAt + PEACE) return false;
    s.sq[t] = { t: p.t, o, mv: true, rd: s.t + CD[p.t] };
    s.sq[f] = null;
    if (p.t === 'K') s.kings[o] = t;
    s.last.push({ f, t, o, at: s.t, cap: !!cap }); if (s.last.length > 16) s.last.shift();
    if (cap && cap.t === 'K') kill(s, cap.o, o, 'capture');
    const ci = s.crates.indexOf(t);
    if (ci >= 0) { s.crates.splice(ci, 1); openCrate(s, t); }
    return true;
  }

  function shrink(s) {
    const nz = nextZone(s);
    if (nz === s.zone) return;
    s.zone = nz;
    const w = s.w;
    for (let i = 0; i < s.sq.length; i++) {
      const p = s.sq[i]; if (!p) continue;
      if (!inRect(nz, i % w, (i / w) | 0)) {
        s.sq[i] = null;
        if (p.t === 'K' && s.players[p.o].alive) { s.sq[i] = p; kill(s, p.o, -1, 'storm'); s.sq[i] = null; }
      }
    }
    s.crates = s.crates.filter(i => inRect(nz, i % w, (i / w) | 0));
  }

  function cheb(w, a, b) { return Math.max(Math.abs(a % w - b % w), Math.abs(((a / w) | 0) - ((b / w) | 0))); }

  function botAct(s, o) {
    const w = s.w, nz = nextZone(s), soon = s.nextShrink - s.t < 3500;
    const zc = ((nz.y0 + nz.y1) >> 1) * w + ((nz.x0 + nz.x1) >> 1);
    const enemyKings = s.kings.filter((k, q) => q !== o && k >= 0 && s.players[q].alive);
    let best = null, bestSc = 4;
    for (let f = 0; f < s.sq.length; f++) {
      const p = s.sq[f]; if (!p || p.o !== o || (p.rd || 0) > s.t) continue;
      const isK = p.t === 'K', val = isK ? 3000 : V[p.t];
      const fx = f % w, fy = (f / w) | 0;
      const dangerNow = Math.random() < 0.6 && C2.attacked(s, f, o); // bots don't always notice a threat
      const outNow = !inRect(nz, fx, fy);
      let ekDist = 99; for (const k of enemyKings) ekDist = Math.min(ekDist, cheb(w, f, k));
      for (const m of C2.pieceMoves(s, f, [])) {
        const t = m.t, tx = t % w, ty = (t / w) | 0, cap = s.sq[t];
        if (cap && s.t < s.startAt + PEACE) continue;
        let sc = 0;
        if (cap) sc += cap.t === 'K' ? 100000 : V[cap.t] * 1.1;
        s.sq[t] = p; s.sq[f] = null;
        const dangerAfter = C2.attacked(s, t, o);
        s.sq[f] = p; s.sq[t] = cap;
        if (dangerAfter) sc -= val * 0.9;
        if (dangerNow && !dangerAfter) sc += val * 0.75;
        const outAfter = !inRect(nz, tx, ty);
        if (outNow && !outAfter) sc += isK ? 4000 : 250;
        if (outAfter) sc -= soon ? (isK ? 8000 : 600) : (isK ? 200 : 40);
        if (s.crates.includes(t)) sc += 170;
        sc += (cheb(w, f, zc) - cheb(w, t, zc)) * (isK ? 3 : 7);
        if (!isK && s.t > s.startAt + GRACE * 0.6) { let d2 = 99; for (const k of enemyKings) d2 = Math.min(d2, cheb(w, t, k)); sc += (ekDist - d2) * 4; }
        else sc -= 6;
        sc += (Math.random() - 0.5) * 90;
        if (sc > bestSc) { bestSc = sc; best = { f, t }; }
      }
    }
    if (best) tryMove(s, o, best.f, best.t);
  }

  function tick(s, dt) {
    if (s.phase === 'over') return;
    s.t += dt;
    if (s.phase === 'countdown') { if (s.t >= s.startAt) { s.phase = 'play'; log(s, 'The battle begins! No captures for ' + PEACE / 1000 + 's. Storm arrives in ' + Math.round(GRACE / 1000) + 's'); } return; }
    if (s.t >= s.nextShrink) { shrink(s); s.nextShrink = s.t + SHRINK; }
    for (let o = 0; o < s.players.length; o++) {
      const P = s.players[o];
      if (!P.bot || !P.alive || s.t < s.think[o]) continue;
      botAct(s, o);
      s.think[o] = s.t + 2000 + Math.random() * 1800;
    }
    const alive = s.players.map((p, i) => p.alive ? i : -1).filter(i => i >= 0);
    if (alive.length <= 1) {
      s.phase = 'over'; s.winner = alive.length ? alive[0] : -1;
      if (s.winner >= 0) { s.players[s.winner].place = 1; log(s, s.players[s.winner].name + ' wins the Battle Royale!'); }
    }
  }

  function resign(s, o) { if (s.players[o] && s.players[o].alive) { s.players[o].alive = true; kill(s, o, -1, 'storm'); s.feed[s.feed.length - 1].msg = s.players[o].name + ' left the battle'; } }

  return { create, tick, tryMove, resign, nextZone, inRect, CD, PEACE };
});
