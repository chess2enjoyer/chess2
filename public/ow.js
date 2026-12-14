/* Chess2 Open World: a 40x40 map with terrain, fog of war, towers, bandits and three rival kingdoms. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2OW = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const V = C2.VALUE;
  const SIZE = 40, NEUTRAL = 4, SPAWN_EVERY = 5, VISION = 3;
  const FACTIONS = ['You', 'Crimson Kingdom', 'Azure Kingdom', 'Violet Kingdom'];
  const R = n => (Math.random() * n) | 0;

  function noiseGrid(w, cell) {
    const gw = Math.ceil(w / cell) + 2, g = [];
    for (let i = 0; i < gw * gw; i++) g.push(Math.random());
    const out = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const gx = x / cell, gy = y / cell, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      out[y * w + x] = (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    }
    return out;
  }

  function create(difficulty) {
    const w = SIZE;
    const s = C2.createState({
      w, h: w,
      players: FACTIONS.map((n, i) => ({ name: n, bot: i > 0 })),
      rules: { check: false, omniPawn: true, doubleStep: false, kingCapture: true, castling: false }
    });
    s.mode = 'ow'; s.round = 1; s.difficulty = difficulty || 2; s.log = []; s.over = null;
    // terrain: 0 grass, 1 forest, 2 water, 3 mountain, 4 road
    const n1 = noiseGrid(w, 7), n2 = noiseGrid(w, 5), n3 = noiseGrid(w, 3);
    s.ter = new Array(w * w).fill(0);
    for (let i = 0; i < w * w; i++) {
      if (n1[i] < 0.27) s.ter[i] = 2; else if (n2[i] > 0.78) s.ter[i] = 3; else if (n3[i] > 0.62) s.ter[i] = 1;
    }
    const starts = [[6, 33], [33, 6], [6, 6], [33, 33]];
    const towers = [[20, 20], [20, 6], [6, 20], [33, 20], [20, 33], [13, 13], [27, 27], [13, 27], [27, 13]];
    const clear = (cx, cy, r, t) => {
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
        if (x >= 0 && y >= 0 && x < w && y < w && s.ter[y * w + x] >= 2) s.ter[y * w + x] = t == null ? 0 : t;
    };
    const road = (ax, ay, bx, by) => {
      let x = ax, y = ay;
      while (x !== bx || y !== by) {
        if (x !== bx && (y === by || Math.random() < 0.5)) x += Math.sign(bx - x); else y += Math.sign(by - y);
        s.ter[y * w + x] = 4;
      }
    };
    for (const [x, y] of starts) { clear(x, y, 4); road(x, y, 20, 20); }
    for (const [x, y] of towers) { clear(x, y, 2); road(x, y, 20, 20); }
    // flood fill from player's start; unreachable land becomes water
    const seen = new Uint8Array(w * w), st = [starts[0][1] * w + starts[0][0]];
    seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i / w) | 0;
      for (const d of C2.KING8) {
        const tx = x + d[0], ty = y + d[1]; if (tx < 0 || ty < 0 || tx >= w || ty >= w) continue;
        const j = ty * w + tx; if (seen[j] || s.ter[j] === 2 || s.ter[j] === 3) continue;
        seen[j] = 1; st.push(j);
      }
    }
    for (let i = 0; i < w * w; i++) { if (!seen[i] && s.ter[i] < 2) s.ter[i] = 2; s.vd[i] = s.ter[i] === 2 || s.ter[i] === 3 ? 1 : 0; }

    const put = (x, y, t, o) => { const i = y * w + x; if (C2.on(s, x, y) && !s.sq[i]) { s.sq[i] = { t, o, mv: false }; return true; } return false; };
    const army = [[0, 0, 'K'], [-1, 0, 'Q'], [1, 0, 'T'], [0, -1, 'R'], [0, 1, 'W'], [-1, -1, 'B'], [1, 1, 'N'], [1, -1, 'P'], [-1, 1, 'P'], [-2, 0, 'P'], [2, 0, 'P'], [0, -2, 'P'], [0, 2, 'P']];
    starts.forEach(([sx, sy], o) => { for (const [dx, dy, t] of army) put(sx + dx, sy + dy, t, o); });
    s.towers = towers.map(([x, y]) => ({ i: y * w + x, owner: -1 }));
    // bandit camps guard the towers
    const camps = [['R', 'P', 'P'], ['N', 'B', 'P'], ['T', 'W', 'P'], ['Q', 'P', 'P'], ['B', 'N', 'P', 'P']];
    towers.forEach(([x, y], k) => {
      const camp = camps[k === 0 ? 3 : R(camps.length)];
      let n = 0;
      for (const d of C2.KING8) { if (n >= camp.length) break; if (put(x + d[0], y + d[1], camp[n], NEUTRAL)) n++; }
    });
    C2.computeKings(s);
    s.explored = new Array(w * w).fill(0);
    updateVision(s);
    addLog(s, 'Your kingdom awakens in the south-west. Conquer the three rival kings!');
    return s;
  }

  function addLog(s, msg) { s.log.push({ r: s.round, msg }); if (s.log.length > 60) s.log.shift(); }

  function updateVision(s) {
    const w = s.w, vis = new Uint8Array(w * w);
    const reveal = (i, r) => {
      const x = i % w, y = (i / w) | 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(w - 1, y + r); yy++)
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) { vis[yy * w + xx] = 1; s.explored[yy * w + xx] = 1; }
    };
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.o === 0) reveal(i, p.t === 'K' ? VISION + 1 : VISION); }
    for (const t of s.towers) if (t.owner === 0) reveal(t.i, 2);
    s.vis = Array.from(vis);
  }

  function conquer(s, victim, by) {
    const P = s.players[victim]; P.alive = false;
    let n = 0;
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.o === victim) { s.sq[i] = { t: p.t, o: by, mv: true }; n++; } }
    for (const t of s.towers) if (t.owner === victim) t.owner = by;
    s.kings[victim] = -1;
    addLog(s, `${s.players[by].name === 'You' ? 'You' : s.players[by].name} captured the king of ${P.name}! ${n} pieces defect.`);
  }

  function applyMove(s, o, f, t) {
    const p = s.sq[f], cap = s.sq[t];
    s.sq[t] = { t: p.t, o, mv: true }; s.sq[f] = null;
    if (p.t === 'K') s.kings[o] = t;
    s.lastMove = { f, t, o, cap: cap ? { t: cap.t, o: cap.o } : null };
    if (cap) {
      if (cap.t === 'K' && cap.o !== NEUTRAL && s.players[cap.o] && s.players[cap.o].alive) {
        if (cap.o === 0) { s.players[0].alive = false; s.over = { win: false, msg: `Your king fell to the ${o === NEUTRAL ? 'bandits' : s.players[o].name}.` }; addLog(s, 'Your king has fallen!'); }
        else conquer(s, cap.o, o);
      } else if (o === 0) addLog(s, `You captured a ${C2.NAMES[cap.t]}${cap.o === NEUTRAL ? ' (bandit)' : ' of ' + s.players[cap.o].name}.`);
      else if (cap.o === 0) addLog(s, `${o === NEUTRAL ? 'Bandits' : s.players[o].name} captured your ${C2.NAMES[cap.t]}.`);
    }
    const tw = s.towers.find(x => x.i === t);
    if (tw && o !== NEUTRAL && tw.owner !== o) { tw.owner = o; addLog(s, `${o === 0 ? 'You' : s.players[o].name} claimed a tower.`); }
  }

  function cheb(w, a, b) { return Math.max(Math.abs(a % w - b % w), Math.abs(((a / w) | 0) - ((b / w) | 0))); }

  // What faction o can currently see (same vision rules as the player)
  function visionOf(s, o) {
    const w = s.w, vis = new Uint8Array(w * w);
    const reveal = (i, r) => {
      const x = i % w, y = (i / w) | 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(w - 1, y + r); yy++)
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) vis[yy * w + xx] = 1;
    };
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.o === o) reveal(i, p.t === 'K' ? VISION + 1 : VISION); }
    for (const t of s.towers) if (t.owner === o) reveal(t.i, 2);
    return vis;
  }

  // Rival kingdoms plan using only what they can see: hidden pieces are invisible to them too.
  function botMove(s, o) {
    const w = s.w, vis = visionOf(s, o);
    const view = Object.assign({}, s, { sq: s.sq.map((p, i) => (p && p.o !== o && !vis[i]) ? null : p), kings: s.kings.slice() });
    const king = view.kings[o];
    const kingAttacked = king >= 0 && C2.attacked(view, king, o);
    const targets = s.towers.filter(t => t.owner !== o).map(t => t.i); // towers are known landmarks
    const enemies = [];
    for (let i = 0; i < view.sq.length; i++) { const p = view.sq[i]; if (p && p.o !== o) enemies.push(i); }
    const cands = [];
    const aggression = s.round > 15 ? 0.8 : 0.35;
    const noise = s.difficulty >= 3 ? 30 : s.difficulty === 2 ? 90 : 200;
    for (let f = 0; f < view.sq.length; f++) {
      const p = view.sq[f]; if (!p || p.o !== o) continue;
      const isK = p.t === 'K', val = isK ? 50000 : V[p.t];
      const dangerNow = C2.attacked(view, f, o);
      let goal = -1, gd = 1e9;
      if (!isK) {
        for (const t of targets) { const d = cheb(w, f, t); if (d < gd) { gd = d; goal = t; } }
        for (const e of enemies) { const d = cheb(w, f, e) / aggression + (view.sq[e].o === NEUTRAL ? 4 : 0); if (d < gd) { gd = d; goal = e; } }
      }
      for (const m of C2.pieceMoves(view, f, [])) {
        const t = m.t, cap = view.sq[t];
        let sc = 0;
        if (cap) sc += cap.t === 'K' ? 200000 : V[cap.t] * 1.2;
        view.sq[t] = p; view.sq[f] = null; if (isK) view.kings[o] = t;
        const dangerAfter = C2.attacked(view, t, o);
        const kingSafe = view.kings[o] < 0 || !C2.attacked(view, view.kings[o], o);
        view.sq[f] = p; view.sq[t] = cap; if (isK) view.kings[o] = f;
        if (!kingSafe) sc -= 100000;
        if (dangerAfter) sc -= val * 0.9;
        if (dangerNow && !dangerAfter) sc += val * 0.6;
        if (goal >= 0) sc += (cheb(w, f, goal) - cheb(w, t, goal)) * 9;
        if (isK && !kingAttacked) sc -= 30;
        if (s.towers.some(x => x.i === t && x.owner !== o)) sc += 120;
        if (s.towers.some(x => x.i === f && x.owner === o) && !kingAttacked) sc -= 25;
        sc += (Math.random() - 0.5) * noise;
        cands.push({ f, t, sc });
      }
    }
    cands.sort((a, b) => b.sc - a.sc);
    // the real board may differ (a hidden piece can block a slide) — play the best move that is actually legal
    for (const c of cands) {
      if (C2.pieceMoves(s, c.f, []).some(m => m.t === c.t)) { applyMove(s, o, c.f, c.t); return; }
    }
  }

  function neutralAct(s) {
    // bandits only strike at pieces that come within reach of their camp
    const w = s.w;
    let best = null, bestSc = 0;
    for (let f = 0; f < s.sq.length; f++) {
      const p = s.sq[f]; if (!p || p.o !== NEUTRAL) continue;
      for (const m of C2.pieceMoves(s, f, [])) {
        const cap = s.sq[m.t]; if (!cap || cap.o === NEUTRAL) continue;
        if (cheb(w, f, m.t) > 3) continue;
        const sc = (cap.t === 'K' ? 5000 : V[cap.t]) - (C2.attacked(s, m.t, NEUTRAL) ? V[p.t] : 0);
        if (sc > bestSc) { bestSc = sc; best = m; }
      }
    }
    if (best && Math.random() < 0.7) applyMove(s, NEUTRAL, best.f, best.t);
  }

  function endRound(s) {
    s.round++;
    if (s.round % SPAWN_EVERY === 0) {
      for (const t of s.towers) {
        if (t.owner < 0 || !s.players[t.owner].alive) continue;
        const cnt = s.sq.filter(p => p && p.o === t.owner).length; if (cnt >= 30) continue;
        const x = t.i % s.w, y = (t.i / s.w) | 0;
        for (const d of C2.KING8) {
          const tx = x + d[0], ty = y + d[1];
          if (C2.on(s, tx, ty) && !s.sq[ty * s.w + tx]) { s.sq[ty * s.w + tx] = { t: 'P', o: t.owner, mv: true }; break; }
        }
      }
      const mine = s.towers.filter(t => t.owner === 0).length;
      if (mine) addLog(s, `Your ${mine} tower${mine > 1 ? 's' : ''} trained new pawns.`);
    }
    if (!s.over && [1, 2, 3].every(o => !s.players[o].alive)) s.over = { win: true, msg: `You conquered every kingdom in ${s.round} rounds!` };
  }

  // The player's move only. Call botsTurn() afterwards (the UI waits a moment so you can see each side's move).
  function playerMove(s, f, t) {
    const p = s.sq[f]; if (s.over || s.waiting || !p || p.o !== 0) return false;
    if (!C2.pieceMoves(s, f, []).some(m => m.t === t)) return false;
    applyMove(s, 0, f, t);
    s.others = [];
    updateVision(s);
    s.waiting = !s.over;
    return true;
  }

  // Every rival kingdom and the bandits take one move. Returns the moves made (with captured pieces).
  function botsTurn(s) {
    const others = [];
    const track = o => { if (s.lastMove && s.lastMove.o === o && !others.includes(s.lastMove)) others.push(s.lastMove); };
    for (let o = 1; o <= 3 && !s.over; o++) {
      if (!s.players[o].alive) continue;
      s.lastMove = null; botMove(s, o); track(o);
    }
    if (!s.over) { s.lastMove = null; neutralAct(s); track(NEUTRAL); }
    endRound(s);
    updateVision(s);
    s.others = others; s.waiting = false;
    return others;
  }

  return { create, playerMove, botsTurn, updateVision, NEUTRAL, FACTIONS, SIZE };
});
