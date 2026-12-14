/* Chess2 turn-based match (Classic 1v1, 1v1v1 and 1v1v1v1): clocks, results, eliminations. Shared by client and server. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2Match = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const SEAT_NAMES = { classic: ['White', 'Black'], three: ['Red', 'Blue', 'Green'], four: ['Red', 'Blue', 'Yellow', 'Green'] };

  function create(kind, seats, tc, start) {
    const s = start ? C2.decodePos(start) : C2.setupFor(kind);
    const M = {
      kind, s, seats, tc: tc || null,
      clocks: tc ? seats.map(() => tc.base) : null, turnStart: null,
      sans: [], moves: [], reps: {}, over: null, last: null, events: [], plyLimit: kind === 'three' ? 450 : kind === 'four' ? 600 : 1e9
    };
    if (start) M.start = start;
    M.reps[C2.posKey(s)] = 1;
    return M;
  }

  function seatName(M, i) { return SEAT_NAMES[M.kind][i]; }

  function finish(M, winner, reason) {
    const result = M.kind === 'classic' ? (winner === 0 ? '1-0' : winner === 1 ? '0-1' : '1/2-1/2') : (winner >= 0 ? seatName(M, winner) + ' wins' : 'Draw');
    M.over = { winner, reason, result };
  }

  function check(M, now) {
    const s = M.s;
    if (M.kind === 'classic') {
      const st = C2.status2p(s, M.reps[C2.posKey(s)] || 0);
      if (st) finish(M, st.winner, st.reason);
      return;
    }
    // 1v1v1: eliminate players with no legal moves, last one standing wins
    for (let guard = 0; guard < 5; guard++) {
      const alive = s.players.map((p, i) => p.alive ? i : -1).filter(i => i >= 0);
      if (alive.length <= 1) { finish(M, alive.length ? alive[0] : -1, 'last king standing'); return; }
      const o = s.turn;
      if (C2.legalMoves(s, o).length) break;
      const mated = C2.inCheck(s, o);
      M.events.push(seatName(M, o) + (mated ? ' was checkmated' : ' was stalemated') + ' and is eliminated');
      C2.eliminate(s, o);
      if (M.clocks) M.turnStart = now;
    }
    if (s.ply >= M.plyLimit) {
      let best = -1, bs = -1;
      s.players.forEach((p, i) => { if (p.alive && p.score > bs) { bs = p.score; best = i; } });
      finish(M, best, 'move limit — most points');
    }
  }

  function play(M, mv, now) {
    if (M.over) return { ok: false, err: 'Game over' };
    const s = M.s, lm = C2.findLegal(s, mv);
    if (!lm) return { ok: false, err: 'Illegal move' };
    const o = s.turn;
    if (M.clocks && M.turnStart != null) {
      M.clocks[o] -= now - M.turnStart;
      if (M.clocks[o] <= 0) { M.clocks[o] = 0; timeout(M, o, now); return { ok: false, err: 'Time' }; }
      M.clocks[o] += M.tc.inc || 0;
    }
    const san = C2.san(s, lm);
    const before = s.players.map(p => p.alive);
    C2.make(s, lm);
    M.sans.push(san); M.moves.push({ f: lm.f, t: lm.t, promo: lm.promo, ep: lm.ep, dbl: lm.dbl, castle: lm.castle });
    M.last = { f: lm.f, t: lm.t };
    const k = C2.posKey(s); M.reps[k] = (M.reps[k] || 0) + 1;
    if (M.kind !== 'classic') s.players.forEach((p, i) => { if (before[i] && !p.alive) M.events.push(seatName(M, o) + ' captured the ' + seatName(M, i) + ' king!'); });
    if (M.clocks && (M.kind !== 'classic' || s.ply >= 1)) M.turnStart = now;
    check(M, now);
    return { ok: true, move: lm, san };
  }

  function timeout(M, o, now) {
    if (M.kind === 'classic') {
      let mat = false; for (const p of M.s.sq) if (p && p.o !== o && p.t !== 'K') mat = true;
      finish(M, mat ? 1 - o : -1, mat ? 'timeout' : 'timeout vs insufficient material');
    } else {
      M.events.push(seatName(M, o) + ' ran out of time');
      C2.eliminate(M.s, o); M.turnStart = now; check(M, now);
    }
  }

  function tick(M, now) {
    if (M.over || !M.clocks || M.turnStart == null) return false;
    const o = M.s.turn;
    if (M.clocks[o] - (now - M.turnStart) <= 0) { M.clocks[o] = 0; timeout(M, o, now); return true; }
    return false;
  }

  function resign(M, seat, now) {
    if (M.over) return;
    if (M.kind === 'classic') { finish(M, 1 - seat, 'resignation'); return; }
    if (!M.s.players[seat].alive) return;
    M.events.push(seatName(M, seat) + ' resigned');
    if (M.clocks && M.s.turn === seat) M.turnStart = now;
    C2.eliminate(M.s, seat); check(M, now);
  }

  function clocksNow(M, now) {
    if (!M.clocks) return null;
    return M.clocks.map((c, i) => (i === M.s.turn && M.turnStart != null && !M.over) ? Math.max(0, c - (now - M.turnStart)) : c);
  }

  function snapshot(M, now) {
    return { kind: M.kind, s: M.s, seats: M.seats.map(x => ({ name: x.name, rating: x.rating, bot: x.bot || 0, user: x.user || null, av: x.av || 0 })), tc: M.tc, clocks: clocksNow(M, now),
      running: M.turnStart != null && !M.over, start: M.start || null, sans: M.sans, moves: M.moves, over: M.over, last: M.last, events: M.events.slice(-6) };
  }

  return { create, play, tick, resign, snapshot, clocksNow, seatName, SEAT_NAMES };
});
