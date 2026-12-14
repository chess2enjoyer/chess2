/* Chess2 puzzle generator: verified unique mate-in-1 and mate-in-2 positions on the 10x10 board. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2Puz = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const R = n => (Math.random() * n) | 0;
  const pick = arr => arr[R(arr.length)];
  const ATT = ['Q', 'R', 'R', 'B', 'N', 'T', 'T', 'T', 'W', 'W', 'W', 'P'];
  const DEF = ['P', 'P', 'P', 'R', 'B', 'N', 'T', 'W'];

  function blank() {
    return C2.createState({ w: 10, h: 10, players: [{ fwd: [0, -1] }, { fwd: [0, 1] }], rules: { check: true, castling: false } });
  }
  function put(s, x, y, t, o) {
    if (!C2.on(s, x, y)) return false;
    const i = y * 10 + x; if (s.sq[i]) return false;
    if (t === 'P' && (y === 0 || y === 9)) return false;
    s.sq[i] = { t, o, mv: true }; return true;
  }

  function isMate(s, m) {
    const u = C2.make(s, m);
    const r = C2.inCheck(s, s.turn) && C2.legalMoves(s, s.turn).length === 0;
    C2.unmake(s, u); return r;
  }
  function mates(s) { return C2.legalMoves(s).filter(m => (!m.promo || m.promo === 'Q' || m.promo === 'W' || m.promo === 'T' || m.promo === 'N' || m.promo === 'R' || m.promo === 'B') && isMate(s, m)); }
  function uniqTargets(ms) { const k = new Set(ms.map(m => m.f + '-' + m.t)); return k.size; }

  function randomPosition(kind) {
    const s = blank();
    const kx = R(10), ky = R(kind === 2 ? 3 : 2);
    put(s, kx, ky, 'K', 1);
    // defenders hugging the king
    const nd = 1 + R(kind === 2 ? 4 : 3);
    for (let k = 0; k < nd; k++) {
      const t = pick(DEF);
      if (t === 'P') put(s, kx + R(3) - 1, ky + 1, 'P', 1);
      else put(s, kx + R(5) - 2, ky + R(3), t, 1);
    }
    put(s, R(10), 6 + R(4), 'K', 0);
    const na = 2 + R(2);
    for (let k = 0; k < na; k++) {
      const t = pick(ATT);
      let tries = 0;
      while (tries++ < 20 && !put(s, R(10), t === 'P' ? 1 + R(3) : R(8), t, 0));
    }
    C2.computeKings(s);
    if (s.kings[0] < 0 || s.kings[1] < 0) return null;
    // kings not adjacent
    const a = s.kings[0], b = s.kings[1];
    if (Math.abs(a % 10 - b % 10) <= 1 && Math.abs(((a / 10) | 0) - ((b / 10) | 0)) <= 1) return null;
    s.turn = 0;
    if (C2.inCheck(s, 1) || C2.inCheck(s, 0)) return null;
    return s;
  }

  function flipColors(s) {
    const n = C2.createState({ w: 10, h: 10, players: [{ fwd: [0, -1] }, { fwd: [0, 1] }], rules: s.rules });
    for (let i = 0; i < 100; i++) {
      const p = s.sq[i]; if (!p) continue;
      const x = i % 10, y = (i / 10) | 0;
      n.sq[(9 - y) * 10 + x] = { t: p.t, o: 1 - p.o, mv: p.mv };
    }
    n.turn = 1 - s.turn; C2.computeKings(n); return n;
  }
  function mapMove(m) { if (!m) return m; const f = (9 - ((m.f / 10) | 0)) * 10 + m.f % 10, t = (9 - ((m.t / 10) | 0)) * 10 + m.t % 10; return Object.assign({}, m, { f, t }); }

  function rate(s, kind, key) {
    const n = C2.legalMoves(s).length;
    let r = (kind === 1 ? 350 : 1150) + n * 8 + R(120);
    const p = s.sq[key.f];
    if (p && (p.t === 'T' || p.t === 'W')) r += 120;
    if (C2.san(s, key).indexOf('x') < 0) r += 80; // quiet key moves are harder
    return Math.round(r / 10) * 10;
  }

  // Try for up to `budget` ms. Returns puzzle or null.
  function generate(kind, budget) {
    const end = Date.now() + (budget || 150);
    while (Date.now() < end) {
      const s = randomPosition(kind);
      if (!s) continue;
      const m1 = mates(s);
      if (kind === 1) {
        if (m1.length < 1 || uniqTargets(m1) !== 1) continue;
        return finish(s, kind, [m1[0]]);
      }
      if (m1.length) continue;
      const legal = C2.legalMoves(s);
      if (legal.length < 6) continue;
      const keys = [];
      let line = null;
      for (const m of legal) {
        if (m.promo && m.promo !== 'Q') continue;
        const u = C2.make(s, m);
        const replies = C2.legalMoves(s);
        let ok = replies.length > 0;
        let sample = null;
        for (const r of replies) {
          const u2 = C2.make(s, r);
          const mm = mates(s);
          C2.unmake(s, u2);
          if (!mm.length) { ok = false; break; }
          if (!sample || Math.random() < 0.4) sample = [r, mm[0]];
        }
        C2.unmake(s, u);
        if (ok) { keys.push(m); line = [m].concat(sample); if (keys.length > 1) break; }
      }
      if (keys.length !== 1) continue;
      return finish(s, kind, line);
    }
    return null;
  }

  function finish(s, kind, line) {
    let st = s, ln = line;
    const rating = rate(s, kind, line[0]);
    if (Math.random() < 0.5) { st = flipColors(s); ln = line.map(mapMove); }
    return { state: st, line: ln, kind, rating, theme: kind === 1 ? 'Mate in 1' : 'Mate in 2' };
  }

  return { generate, isMate, mates };
});
