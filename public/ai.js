/* Chess2 bots: alpha-beta for 2-player, greedy-threat search for 1v1v1. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2AI = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const V = C2.VALUE;
  const MATE = 1e6;

  const BOTS = [
    { id: 1, name: 'Pawnie', rating: 400, depth: 0, noise: 0, time: 0, desc: 'Just learned how the Thane moves.' },
    { id: 2, name: 'Squire Ned', rating: 800, depth: 1, noise: 120, time: 300, desc: 'Likes grabbing pieces. Not great at keeping them.' },
    { id: 3, name: 'Thane Gregor', rating: 1200, depth: 2, noise: 40, time: 700, desc: 'A sturdy lord of the diagonals.' },
    { id: 4, name: 'Wyvernia', rating: 1600, depth: 3, noise: 10, time: 1500, desc: 'Strikes from three squares away.' },
    { id: 5, name: 'GM Decagon', rating: 2000, depth: 8, noise: 0, time: 2500, desc: 'Master of the 10x10 board.' },
    { id: 6, name: 'Knittens', rating: 3200, depth: 16, noise: 0, time: 4000, coach: true, desc: 'A sweet little cat who also happens to be the strongest player on the board. Talks — out loud.' }
  ];

  // Strength for any rating (coach games): depth, randomness and thinking time blend between these anchors.
  const ANCHORS = [[100, 1, 700, 150], [400, 1, 380, 200], [800, 1, 120, 300], [1200, 2, 40, 700], [1600, 3, 10, 1500], [2000, 8, 0, 2500], [2600, 12, 0, 3200], [3200, 16, 0, 4000]];
  function botFor(elo) {
    elo = Math.max(ANCHORS[0][0], Math.min(3400, elo));
    let a = ANCHORS[0], b = ANCHORS[0];
    for (let i = 0; i < ANCHORS.length; i++) { if (ANCHORS[i][0] <= elo) { a = ANCHORS[i]; b = ANCHORS[i + 1] || ANCHORS[i]; } }
    const f = b[0] > a[0] ? (elo - a[0]) / (b[0] - a[0]) : 0, lerp = (x, y) => x + (y - x) * f;
    return { id: 0, rating: Math.round(elo), depth: a[1], noise: Math.round(lerp(a[2], b[2])), time: Math.round(lerp(a[3], b[3]) + (elo > 3200 ? 800 : 0)) };
  }

  function advance(s, p, x, y) {
    const pl = s.players[p.o]; if (!pl) return 0;
    const f = pl.fwd;
    if (f[0] > 0) return x; if (f[0] < 0) return s.w - 1 - x;
    if (f[1] > 0) return y; if (f[1] < 0) return s.h - 1 - y;
    return 0;
  }

  // Score of position for owner o (material + simple positional terms)
  function evalFor(s, o) {
    const w = s.w, h = s.h, cx = (w - 1) / 2, cy = (h - 1) / 2, half = Math.max(cx, cy) + 0.5;
    const tot = new Array(Math.max(s.players.length, 1)).fill(0);
    let mine = 0, other = 0, pieces = 0;
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.t !== 'K' && p.t !== 'P') pieces++; }
    for (let i = 0; i < s.sq.length; i++) {
      const p = s.sq[i]; if (!p) continue;
      if (s.players[p.o] && !s.players[p.o].alive) continue;
      const x = i % w, y = (i / w) | 0;
      const c = half - Math.max(Math.abs(x - cx), Math.abs(y - cy)); // larger toward centre
      let v = p.t === 'K' ? 0 : V[p.t];
      switch (p.t) {
        case 'N': case 'W': v += c * 7; break;
        case 'B': case 'T': v += c * 4; break;
        case 'Q': v += c * 2; break;
        case 'R': v += c * 1; break;
        case 'P': { const a = advance(s, p, x, y); v += a * a * 1.6 + c * 2; break; }
        case 'K': v += pieces > 6 ? -c * 6 : c * 5; break;
      }
      if (p.o === o) mine += v; else if (s.players[p.o]) tot[p.o] += v; else other += v * 0.3;
    }
    let opp = 0, n = 0;
    for (let k = 0; k < s.players.length; k++) if (k !== o && s.players[k].alive) { opp += tot[k]; n++; }
    return mine - (n ? opp / n : 0) - other;
  }

  function isCap(s, m) { return m.ep != null || !!s.sq[m.t]; }

  function orderMoves(s, moves, best) {
    for (const m of moves) {
      let sc = 0; const c = m.ep != null ? s.sq[m.ep] : s.sq[m.t];
      if (c) sc = 10000 + V[c.t] * 10 - V[s.sq[m.f].t] / 10;
      if (m.promo) sc += m.promo === 'Q' ? 9000 : 100;
      if (best && C2.sameMove(m, best)) sc = 1e9;
      m._o = sc;
    }
    moves.sort((a, b) => b._o - a._o);
    return moves;
  }

  function qsearch(s, alpha, beta, ctx, d) {
    ctx.nodes++;
    const o = s.turn;
    const stand = evalFor(s, o);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (d > 5) return stand;
    const moves = orderMoves(s, C2.pseudoMoves(s, o).filter(m => isCap(s, m) || m.promo === 'Q'));
    for (const m of moves) {
      if (m.promo && m.promo !== 'Q') continue;
      const u = C2.make(s, m);
      if (C2.inCheck(s, o)) { C2.unmake(s, u); continue; }
      const v = -qsearch(s, -beta, -alpha, ctx, d + 1);
      C2.unmake(s, u);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function negamax(s, depth, alpha, beta, ply, ctx) {
    if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) ctx.stop = true;
    if (ctx.stop) return 0;
    if (depth <= 0) return qsearch(s, alpha, beta, ctx, 0);
    const o = s.turn;
    const moves = orderMoves(s, C2.pseudoMoves(s, o), ply === 0 ? ctx.pv : null);
    let legal = 0, best = -Infinity;
    for (const m of moves) {
      if (m.promo && m.promo !== 'Q' && m.promo !== 'W' && m.promo !== 'N') continue;
      const u = C2.make(s, m);
      if (C2.inCheck(s, o)) { C2.unmake(s, u); continue; }
      legal++;
      // with root noise, search each root move with a full window so scores are exact (not bounds)
      const full = ply === 0 && ctx.noise;
      let v = -negamax(s, depth - 1, full ? -Infinity : -beta, full ? Infinity : -alpha, ply + 1, ctx);
      C2.unmake(s, u);
      if (ctx.stop) return 0;
      if (ply === 0 && ctx.noise) v += (Math.random() - 0.5) * ctx.noise;
      if (v > best) { best = v; if (ply === 0) ctx.best = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    if (!legal) return C2.inCheck(s, o) ? -MATE + ply : 0;
    return best;
  }

  function bestMove2p(s0, level) {
    const bot = typeof level === 'object' && level ? level : (BOTS.find(b => b.id === level) || BOTS[2]);
    const s = C2.clone(s0);
    const legal = C2.legalMoves(s);
    if (!legal.length) return null;
    if (bot.depth === 0) {
      const caps = legal.filter(m => isCap(s, m));
      const pool = caps.length && Math.random() < 0.5 ? caps : legal;
      return pool[(Math.random() * pool.length) | 0];
    }
    const ctx = { nodes: 0, deadline: Date.now() + bot.time, stop: false, best: null, pv: null, noise: bot.noise };
    let chosen = legal[0];
    for (let d = 1; d <= bot.depth; d++) {
      ctx.best = null;
      negamax(s, d, -Infinity, Infinity, 0, ctx);
      if (ctx.stop) { if (ctx.best && d > 1) chosen = ctx.best; break; }
      if (ctx.best) { chosen = ctx.best; ctx.pv = ctx.best; }
    }
    return { f: chosen.f, t: chosen.t, promo: chosen.promo, castle: chosen.castle, ep: chosen.ep, dbl: chosen.dbl };
  }

  // ---- 1v1v1 bot: one ply + every opponent's best immediate reply ----
  function bestMoveMulti(s0, strength) {
    const s = C2.clone(s0), me = s.turn;
    const legal = C2.legalMoves(s, me);
    if (!legal.length) return null;
    const noise = strength >= 3 ? 15 : strength === 2 ? 60 : 160;
    let best = null, bestSc = -Infinity;
    for (const m of legal) {
      if (m.promo && m.promo !== 'Q') continue;
      const u = C2.make(s, m);
      let sc = evalFor(s, me);
      if (u.cap && u.cap.t === 'K') sc += 5000;
      // opponents' replies
      let worst = 0;
      for (let q = 0; q < s.players.length; q++) {
        if (q === me || !s.players[q].alive) continue;
        let gain = 0;
        for (const r of C2.pseudoMoves(s, q)) {
          const c = s.sq[r.t]; if (!c || c.o !== me) continue;
          let g = c.t === 'K' ? 20000 : V[c.t];
          if (c.t !== 'K' && C2.attacked(s, r.t, q)) g -= V[s.sq[r.f].t];
          if (g > gain) gain = g;
        }
        if (gain > worst) worst = gain;
      }
      sc -= worst * 0.85;
      // does this checkmate the next player?
      const nx = s.turn;
      if (nx !== me && C2.inCheck(s, nx) && C2.legalMoves(s, nx).length === 0) sc += 3000;
      C2.unmake(s, u);
      sc += (Math.random() - 0.5) * noise;
      if (sc > bestSc) { bestSc = sc; best = m; }
    }
    best = best || legal[0];
    return { f: best.f, t: best.t, promo: best.promo, castle: best.castle, ep: best.ep, dbl: best.dbl };
  }

  // Score every legal move (side-to-move perspective, centipawns). depth = plies searched per root move.
  function analyze(s0, depth, budgetMs) {
    const s = C2.clone(s0), o = s.turn, legal = C2.legalMoves(s);
    const ctx = { nodes: 0, deadline: budgetMs ? Date.now() + budgetMs : Infinity, stop: false, noise: 0 };
    const moves = [];
    for (const m of legal) {
      const u = C2.make(s, m);
      const v = -negamax(s, (depth || 2) - 1, -Infinity, Infinity, 1, ctx);
      C2.unmake(s, u);
      if (ctx.stop) return null; // ran out of time budget
      moves.push({ f: m.f, t: m.t, promo: m.promo || null, v });
    }
    moves.sort((a, b) => b.v - a.v);
    const best = moves.length ? moves[0].v : (C2.inCheck(s, o) ? -MATE : 0);
    return { turn: o, moves, best, nodes: ctx.nodes, depth: depth || 2 };
  }

  // Material-only eval (for the big Open World / Battle Royale maps, where centralisation means little)
  function matEval(s, o) {
    let mine = 0; const tot = {};
    for (const p of s.sq) {
      if (!p || p.t === 'K') continue;
      if (s.players[p.o] && !s.players[p.o].alive) continue;
      if (p.o === o) mine += V[p.t]; else tot[p.o] = (tot[p.o] || 0) + V[p.t];
    }
    let opp = 0, n = 0;
    for (let k = 0; k < s.players.length; k++) if (k !== o && s.players[k].alive) { opp += tot[k] || 0; n++; }
    return mine - (n ? opp / n : 0);
  }

  // Score every move of player `me` in a multi-player position: what the move wins, minus the worst
  // thing any opponent (or bandit) can then take from you. Used for 1v1v1, Open World and Battle Royale reviews.
  // opts.material: material-only eval; opts.filter(s, m): restrict moves (e.g. pieces still on cooldown).
  function analyzeMulti(s0, me, opts) {
    opts = opts || {};
    const s = C2.clone(s0);
    let legal = s.rules.check ? C2.legalMoves(s, me) : C2.pseudoMoves(s, me);
    if (opts.filter) legal = legal.filter(m => opts.filter(s, m));
    const ev = opts.material ? matEval : evalFor;
    const owners = new Set();
    for (const p of s.sq) if (p && p.o !== me) owners.add(p.o);
    const moves = [];
    for (const m of legal) {
      if (m.promo && m.promo !== 'Q' && legal.length > 1 && !opts.allPromos) { /* keep all promos so the played one is found */ }
      const u = C2.make(s, m);
      let sc = ev(s, me);
      if (u.cap && u.cap.t === 'K') sc += 5000;
      let worst = 0;
      for (const q of owners) {
        if (s.players[q] && !s.players[q].alive) continue;
        for (const r of C2.pseudoMoves(s, q)) {
          const c = s.sq[r.t]; if (!c || c.o !== me) continue;
          let g = c.t === 'K' ? 5000 : V[c.t];
          if (c.t !== 'K' && C2.attacked(s, r.t, q)) g -= V[s.sq[r.f].t];
          if (g > worst) worst = g;
        }
      }
      sc -= worst * 0.85;
      if (s.rules.check && s.players.length > 2) {
        const nx = s.turn;
        if (nx !== me && C2.inCheck(s, nx) && C2.legalMoves(s, nx).length === 0) sc += 3000;
      }
      C2.unmake(s, u);
      moves.push({ f: m.f, t: m.t, promo: m.promo || null, v: sc });
    }
    moves.sort((a, b) => b.v - a.v);
    return { turn: me, moves, best: moves.length ? moves[0].v : ev(s, me), multi: true };
  }

  return { BOTS, botFor, MATE, evalFor, matEval, bestMove2p, bestMoveMulti, analyze, analyzeMulti };
});
