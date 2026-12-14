/* Chess2 shared rules engine — works in the browser (window.C2) and in Node (require). */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2 = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VALUE = { P: 100, N: 300, B: 320, T: 300, W: 330, R: 500, Q: 900, K: 20000 };
  const NAMES = { P: 'Pawn', N: 'Knight', B: 'Bishop', R: 'Rook', Q: 'Queen', K: 'King', T: 'Thane', W: 'Wyvern' };
  const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const KING8 = ORTH.concat(DIAG);
  const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const CAMEL = [[1, 3], [3, 1], [-1, 3], [-3, 1], [1, -3], [3, -1], [-1, -3], [-3, -1]];
  const PROMOS = ['Q', 'R', 'W', 'B', 'T', 'N'];
  const BACK = ['R', 'N', 'B', 'T', 'Q', 'K', 'W', 'B', 'N', 'R'];
  const FILES = 'abcdefghijklmnopqrstuvwxyz';

  function createState(o) {
    const n = o.w * o.h;
    return {
      w: o.w, h: o.h,
      sq: new Array(n).fill(null),
      vd: new Array(n).fill(0),
      players: o.players.map(p => Object.assign({ fwd: [0, 0], alive: true, score: 0 }, p)),
      rules: Object.assign({ check: true, castling: false, omniPawn: false, doubleStep: true, kingCapture: false }, o.rules || {}),
      turn: 0, ep: null, half: 0, ply: 0, kings: []
    };
  }

  function on(s, x, y) { return x >= 0 && y >= 0 && x < s.w && y < s.h && !s.vd[y * s.w + x]; }
  function inB(s, x, y) { return x >= 0 && y >= 0 && x < s.w && y < s.h; }

  function computeKings(s) {
    s.kings = [];
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.t === 'K') s.kings[p.o] = i; }
    for (let o = 0; o < s.players.length; o++) if (s.kings[o] == null) s.kings[o] = -1;
  }

  function clone(s) { return JSON.parse(JSON.stringify(s)); }

  // Pseudo-legal moves for the piece on square i, pushed into out.
  function pieceMoves(s, i, out) {
    const p = s.sq[i]; if (!p) return out;
    const o = p.o, w = s.w, x = i % w, y = (i / w) | 0, sq = s.sq;
    const pushLeap = (dx, dy, canMove, canCap) => {
      const tx = x + dx, ty = y + dy; if (!on(s, tx, ty)) return;
      const t = ty * w + tx, q = sq[t];
      if (!q) { if (canMove) out.push({ f: i, t }); } else if (canCap && q.o !== o) out.push({ f: i, t });
    };
    const slide = (dirs, canMove, canCap) => {
      for (let k = 0; k < dirs.length; k++) {
        const dx = dirs[k][0], dy = dirs[k][1]; let tx = x + dx, ty = y + dy;
        while (on(s, tx, ty)) {
          const t = ty * w + tx, q = sq[t];
          if (!q) { if (canMove) out.push({ f: i, t }); }
          else { if (canCap && q.o !== o) out.push({ f: i, t }); break; }
          tx += dx; ty += dy;
        }
      }
    };
    switch (p.t) {
      case 'P': {
        if (s.rules.omniPawn) {
          for (const d of ORTH) pushLeap(d[0], d[1], true, false);
          for (const d of DIAG) pushLeap(d[0], d[1], false, true);
          break;
        }
        const pl = s.players[o]; const fx = pl ? pl.fwd[0] : 0, fy = pl ? pl.fwd[1] : 0;
        if (!fx && !fy) break;
        const pushPawn = (t, tx, ty, extra) => {
          if (!inB(s, tx + fx, ty + fy)) { for (const pr of PROMOS) out.push(Object.assign({ f: i, t, promo: pr }, extra)); }
          else out.push(Object.assign({ f: i, t }, extra));
        };
        let tx = x + fx, ty = y + fy;
        if (on(s, tx, ty) && !sq[ty * w + tx]) {
          pushPawn(ty * w + tx, tx, ty, null);
          const tx2 = tx + fx, ty2 = ty + fy;
          if (s.rules.doubleStep && !p.mv && on(s, tx2, ty2) && !sq[ty2 * w + tx2]) out.push({ f: i, t: ty2 * w + tx2, dbl: 1 });
        }
        const sides = fx === 0 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
        for (const sd of sides) {
          const cx = x + fx + sd[0], cy = y + fy + sd[1]; if (!on(s, cx, cy)) continue;
          const t = cy * w + cx, q = sq[t];
          if (q) { if (q.o !== o) pushPawn(t, cx, cy, null); }
          else if (s.ep && s.ep.sq === t && s.ep.o !== o && sq[s.ep.pawn]) out.push({ f: i, t, ep: s.ep.pawn });
        }
        break;
      }
      case 'N': for (const d of KNIGHT) pushLeap(d[0], d[1], true, true); break;
      case 'W': for (const d of CAMEL) pushLeap(d[0], d[1], true, true); for (const d of ORTH) pushLeap(d[0], d[1], true, true); break;
      case 'B': slide(DIAG, true, true); break;
      case 'R': slide(ORTH, true, true); break;
      case 'Q': slide(DIAG, true, true); slide(ORTH, true, true); break;
      case 'T': slide(DIAG, true, false); for (const d of ORTH) pushLeap(d[0], d[1], false, true); break;
      case 'K': {
        for (const d of KING8) pushLeap(d[0], d[1], true, true);
        if (s.rules.castling && !p.mv && !attacked(s, i, o)) {
          // castle along this army's own back rank (perpendicular to its pawn direction)
          const pl = s.players[o], ax = pl && pl.fwd[0] !== 0 ? 0 : 1, ay = 1 - ax;
          for (const dir of [1, -1]) {
            const dx = ax * dir, dy = ay * dir;
            let rx = x + dx, ry = y + dy, clear = true, rook = -1, n = 1;
            while (inB(s, rx, ry)) {
              const q = sq[ry * w + rx];
              if (q) { if (q.t === 'R' && q.o === o && !q.mv) rook = ry * w + rx; else clear = false; break; }
              rx += dx; ry += dy; n++;
            }
            if (!clear || rook < 0 || n < 3) continue;
            const s1 = (y + dy) * w + x + dx, s2 = (y + 2 * dy) * w + x + 2 * dx;
            if (attacked(s, s1, o) || attacked(s, s2, o)) continue;
            out.push({ f: i, t: s2, castle: { rf: rook, rt: s1, short: n <= 4 } });
          }
        }
        break;
      }
    }
    return out;
  }

  // Is square i attacked by any live opponent of owner o?
  function attacked(s, i, o) {
    const w = s.w, x = i % w, y = (i / w) | 0, sq = s.sq, P = s.players;
    const en = q => q.o !== o && (!P[q.o] || P[q.o].alive);
    for (let k = 0; k < 4; k++) {
      const dx = ORTH[k][0], dy = ORTH[k][1]; let tx = x + dx, ty = y + dy, n = 1;
      while (on(s, tx, ty)) {
        const q = sq[ty * w + tx];
        if (q) {
          if (en(q)) { const t = q.t; if (t === 'R' || t === 'Q') return true; if (n === 1 && (t === 'K' || t === 'T' || t === 'W')) return true; }
          break;
        }
        tx += dx; ty += dy; n++;
      }
    }
    for (let k = 0; k < 4; k++) {
      const dx = DIAG[k][0], dy = DIAG[k][1]; let tx = x + dx, ty = y + dy, n = 1;
      while (on(s, tx, ty)) {
        const q = sq[ty * w + tx];
        if (q) {
          if (en(q)) {
            const t = q.t; if (t === 'B' || t === 'Q') return true;
            if (n === 1) {
              if (t === 'K') return true;
              if (t === 'P') {
                if (s.rules.omniPawn) return true;
                const f = P[q.o] ? P[q.o].fwd : [0, 0];
                if (-(dx * f[0] + dy * f[1]) === 1) return true;
              }
            }
          }
          break;
        }
        tx += dx; ty += dy; n++;
      }
    }
    for (let k = 0; k < 8; k++) {
      let tx = x + KNIGHT[k][0], ty = y + KNIGHT[k][1];
      if (on(s, tx, ty)) { const q = sq[ty * w + tx]; if (q && q.t === 'N' && en(q)) return true; }
      tx = x + CAMEL[k][0]; ty = y + CAMEL[k][1];
      if (on(s, tx, ty)) { const q = sq[ty * w + tx]; if (q && q.t === 'W' && en(q)) return true; }
    }
    return false;
  }

  function nextTurn(s, from) {
    const n = s.players.length; let t = from == null ? s.turn : from;
    for (let k = 0; k < n; k++) { t = (t + 1) % n; if (s.players[t].alive) return t; }
    return t;
  }

  function make(s, m) {
    const p = s.sq[m.f];
    const cap = m.ep != null ? s.sq[m.ep] : s.sq[m.t];
    const u = { m, p, cap, ep: s.ep, half: s.half, turn: s.turn, kf: -1, killed: -1, sc: 0, rook: null };
    if (m.ep != null) s.sq[m.ep] = null;
    s.sq[m.t] = m.promo ? { t: m.promo, o: p.o, mv: true } : (p.mv ? p : { t: p.t, o: p.o, mv: true });
    s.sq[m.f] = null;
    if (m.castle) { const r = s.sq[m.castle.rf]; u.rook = r; s.sq[m.castle.rf] = null; s.sq[m.castle.rt] = { t: 'R', o: r.o, mv: true }; }
    if (p.t === 'K') { u.kf = m.f; s.kings[p.o] = m.t; }
    if (cap) {
      if (s.players[p.o] && (!s.players[cap.o] || s.players[cap.o].alive)) { u.sc = VALUE[cap.t] === 20000 ? 20 : Math.round(VALUE[cap.t] / 100); s.players[p.o].score += u.sc; }
      if (cap.t === 'K' && s.players[cap.o]) {
        s.kings[cap.o] = -1;
        if (s.players[cap.o].alive) { s.players[cap.o].alive = false; u.killed = cap.o; }
      }
    }
    s.ep = m.dbl ? { sq: (m.f + m.t) / 2, pawn: m.t, o: p.o } : null;
    s.half = (p.t === 'P' || cap) ? 0 : s.half + 1;
    s.ply++;
    s.turn = nextTurn(s);
    return u;
  }

  function unmake(s, u) {
    const m = u.m;
    s.sq[m.f] = u.p; s.sq[m.t] = null;
    if (m.ep != null) s.sq[m.ep] = u.cap; else s.sq[m.t] = u.cap;
    if (m.castle) { s.sq[m.castle.rf] = u.rook; s.sq[m.castle.rt] = null; }
    if (u.kf >= 0) s.kings[u.p.o] = u.kf;
    if (u.cap) {
      if (s.players[u.p.o]) s.players[u.p.o].score -= u.sc;
      if (u.cap.t === 'K' && s.players[u.cap.o]) s.kings[u.cap.o] = m.ep != null ? m.ep : m.t;
    }
    if (u.killed >= 0) s.players[u.killed].alive = true;
    s.ep = u.ep; s.half = u.half; s.turn = u.turn; s.ply--;
  }

  function pseudoMoves(s, o) {
    const out = [];
    for (let i = 0; i < s.sq.length; i++) { const p = s.sq[i]; if (p && p.o === o) pieceMoves(s, i, out); }
    return out;
  }

  function inCheck(s, o) { const k = s.kings[o]; return k != null && k >= 0 && attacked(s, k, o); }

  function legalMoves(s, o) {
    if (o == null) o = s.turn;
    const ps = pseudoMoves(s, o);
    if (!s.rules.check) return ps;
    const out = [];
    for (const m of ps) {
      const u = make(s, m);
      if (!inCheck(s, o)) out.push(m);
      unmake(s, u);
    }
    return out;
  }

  function legalFrom(s, i) {
    const p = s.sq[i]; if (!p) return [];
    const ps = pieceMoves(s, i, []);
    if (!s.rules.check) return ps;
    return ps.filter(m => { const u = make(s, m); const ok = !inCheck(s, p.o); unmake(s, u); return ok; });
  }

  function sameMove(a, b) { return a.f === b.f && a.t === b.t && (a.promo || null) === (b.promo || null); }

  function findLegal(s, m) {
    const p = s.sq[m.f]; if (!p || p.o !== s.turn) return null;
    return legalFrom(s, m.f).find(x => sameMove(x, m)) || null;
  }

  function sqName(s, i) { const x = i % s.w, y = (i / s.w) | 0; return FILES[x] + (s.h - y); }

  // Standard-ish algebraic notation
  function san(s, m) {
    const p = s.sq[m.f]; if (!p) return '?';
    if (m.castle) return m.castle.short ? 'O-O' : 'O-O-O';
    const cap = m.ep != null || !!s.sq[m.t];
    let str = '';
    if (p.t === 'P') { str = cap ? FILES[m.f % s.w] + 'x' : ''; }
    else {
      str = p.t;
      const others = pseudoMoves(s, p.o).filter(x => x.t === m.t && x.f !== m.f && s.sq[x.f].t === p.t);
      if (others.length) {
        const sameFile = others.some(x => x.f % s.w === m.f % s.w);
        str += sameFile ? String(s.h - ((m.f / s.w) | 0)) : FILES[m.f % s.w];
        if (sameFile && others.some(x => ((x.f / s.w) | 0) === ((m.f / s.w) | 0))) str = p.t + sqName(s, m.f);
      }
      if (cap) str += 'x';
    }
    str += sqName(s, m.t);
    if (m.promo) str += '=' + m.promo;
    const u = make(s, m);
    if (s.rules.check) {
      const opp = s.turn;
      if (inCheck(s, opp)) str += legalMoves(s, opp).length ? '+' : '#';
    }
    unmake(s, u);
    return str;
  }

  // Result for a 2-player game with check rules: null | {result:'1-0'|'0-1'|'1/2-1/2', reason}
  function status2p(s, repCount) {
    const o = s.turn, moves = legalMoves(s, o);
    if (!moves.length) {
      if (inCheck(s, o)) return { winner: 1 - o, result: o === 0 ? '0-1' : '1-0', reason: 'checkmate' };
      return { winner: -1, result: '1/2-1/2', reason: 'stalemate' };
    }
    if (s.half >= 100) return { winner: -1, result: '1/2-1/2', reason: '50-move rule' };
    if (repCount >= 3) return { winner: -1, result: '1/2-1/2', reason: 'repetition' };
    let mat = 0, minors = 0;
    for (const p of s.sq) if (p && p.t !== 'K') { if (p.t === 'N' || p.t === 'B') minors++; else mat++; }
    if (!mat && minors <= 1) return { winner: -1, result: '1/2-1/2', reason: 'insufficient material' };
    return null;
  }

  function posKey(s) {
    let k = '';
    for (const p of s.sq) k += p ? (p.t + p.o) : '.';
    return k + '|' + s.turn + '|' + (s.ep ? s.ep.sq : '');
  }

  // ---------- Setups ----------
  function classicSetup() {
    const s = createState({ w: 10, h: 10, players: [{ fwd: [0, -1] }, { fwd: [0, 1] }], rules: { check: true, castling: true } });
    for (let x = 0; x < 10; x++) {
      s.sq[90 + x] = { t: BACK[x], o: 0, mv: false }; s.sq[80 + x] = { t: 'P', o: 0, mv: false };
      s.sq[x] = { t: BACK[x], o: 1, mv: false }; s.sq[10 + x] = { t: 'P', o: 1, mv: false };
    }
    computeKings(s);
    return s;
  }

  // 1v1v1: 16x16 cross board (3x3 corners removed). South, West, East armies.
  function threeSetup() {
    const W = 16, L = W - 1;
    const s = createState({ w: W, h: W, players: [{ fwd: [0, -1] }, { fwd: [1, 0] }, { fwd: [-1, 0] }], rules: { check: true, kingCapture: true, castling: true } });
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if ((x < 3 || x > L - 3) && (y < 3 || y > L - 3)) s.vd[y * W + x] = 1;
    for (let k = 0; k < 10; k++) {
      s.sq[L * W + 3 + k] = { t: BACK[k], o: 0, mv: false }; s.sq[(L - 1) * W + 3 + k] = { t: 'P', o: 0, mv: false };
      s.sq[(3 + k) * W + 0] = { t: BACK[k], o: 1, mv: false }; s.sq[(3 + k) * W + 1] = { t: 'P', o: 1, mv: false };
      s.sq[(L - 3 - k) * W + L] = { t: BACK[k], o: 2, mv: false }; s.sq[(L - 3 - k) * W + L - 1] = { t: 'P', o: 2, mv: false };
    }
    computeKings(s);
    return s;
  }

  // 1v1v1v1: same cross board, four armies. Turn order goes round the board: South, West, North, East.
  function fourSetup() {
    const W = 16, L = W - 1;
    const s = createState({ w: W, h: W, players: [{ fwd: [0, -1] }, { fwd: [1, 0] }, { fwd: [0, 1] }, { fwd: [-1, 0] }], rules: { check: true, kingCapture: true, castling: true } });
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if ((x < 3 || x > L - 3) && (y < 3 || y > L - 3)) s.vd[y * W + x] = 1;
    for (let k = 0; k < 10; k++) {
      s.sq[L * W + 3 + k] = { t: BACK[k], o: 0, mv: false }; s.sq[(L - 1) * W + 3 + k] = { t: 'P', o: 0, mv: false };
      s.sq[(3 + k) * W + 0] = { t: BACK[k], o: 1, mv: false }; s.sq[(3 + k) * W + 1] = { t: 'P', o: 1, mv: false };
      s.sq[0 * W + L - 3 - k] = { t: BACK[k], o: 2, mv: false }; s.sq[1 * W + L - 3 - k] = { t: 'P', o: 2, mv: false };
      s.sq[(L - 3 - k) * W + L] = { t: BACK[k], o: 3, mv: false }; s.sq[(L - 3 - k) * W + L - 1] = { t: 'P', o: 3, mv: false };
    }
    computeKings(s);
    return s;
  }
  // ---------- Sandbox position codes (10x10, FEN-style) ----------
  // ranks top to bottom separated by "/", White = UPPERCASE, Black = lowercase, digits = empty squares, then " w" or " b".
  // e.g. the start position: rnbtqkwbnr/pppppppppp/10/10/10/10/10/10/PPPPPPPPPP/RNBTQKWBNR w
  const PIECE_CH = 'KQRBNPTW';
  function encodePos(s) {
    const rows = [];
    for (let y = 0; y < 10; y++) {
      let r = '', e = 0;
      for (let x = 0; x < 10; x++) {
        const p = s.sq[y * 10 + x];
        if (!p) { e++; continue; }
        if (e) { r += e; e = 0; }
        r += p.o === 0 ? p.t : p.t.toLowerCase();
      }
      if (e) r += e;
      rows.push(r);
    }
    return rows.join('/') + ' ' + (s.turn === 1 ? 'b' : 'w');
  }
  // returns a playable state, or null if the code can't be read
  function decodePos(code) {
    if (typeof code !== 'string' || code.length > 200) return null;
    const parts = code.trim().split(/\s+/), rows = parts[0].split('/');
    if (rows.length !== 10) return null;
    const s = createState({ w: 10, h: 10, players: [{ fwd: [0, -1] }, { fwd: [0, 1] }], rules: { check: true, castling: true } });
    for (let y = 0; y < 10; y++) {
      let x = 0; const r = rows[y];
      for (let i = 0; i < r.length; i++) {
        const ch = r[i];
        if (ch >= '0' && ch <= '9') { let n = ch; while (i + 1 < r.length && r[i + 1] >= '0' && r[i + 1] <= '9') n += r[++i]; x += +n; continue; }
        const t = ch.toUpperCase(); if (PIECE_CH.indexOf(t) < 0 || x > 9) return null;
        const o = ch === t ? 0 : 1;
        s.sq[y * 10 + x] = { t, o, mv: true }; x++;
      }
      if (x !== 10) return null;
    }
    // pieces still on their starting squares count as unmoved (pawn double steps, castling)
    for (let x = 0; x < 10; x++) {
      for (const [o, back, pawn] of [[0, 9, 8], [1, 0, 1]]) {
        const b = s.sq[back * 10 + x], p = s.sq[pawn * 10 + x];
        if (b && b.o === o && b.t === BACK[x] && (b.t === 'K' || b.t === 'R')) b.mv = false;
        if (p && p.o === o && p.t === 'P') p.mv = false;
      }
    }
    s.turn = parts[1] === 'b' ? 1 : 0;
    computeKings(s);
    return s;
  }
  // why a position can't be played (or null if it's fine)
  function posProblem(s) {
    const kings = [0, 0];
    for (const p of s.sq) if (p && p.t === 'K') kings[p.o]++;
    if (kings[0] !== 1 || kings[1] !== 1) return 'Each side needs exactly one king.';
    for (let x = 0; x < 10; x++) for (const y of [0, 9]) { const p = s.sq[y * 10 + x]; if (p && p.t === 'P') return 'Pawns can\'t stand on the first or last rank.'; }
    if (inCheck(s, 1 - s.turn)) return (s.turn === 0 ? 'Black' : 'White') + ' is in check, but it\'s ' + (s.turn === 0 ? 'White' : 'Black') + '\'s move.';
    if (!legalMoves(s, s.turn).length) return (s.turn === 0 ? 'White' : 'Black') + ' has no legal moves — the game would already be over.';
    return null;
  }

  function setupFor(kind) { return kind === 'classic' ? classicSetup() : kind === 'four' ? fourSetup() : threeSetup(); }

  // Eliminate a player in a multi-player game: their pieces turn grey (owner stays, alive=false)
  function eliminate(s, o) { if (s.players[o]) { s.players[o].alive = false; if (s.turn === o) s.turn = nextTurn(s); } }

  return {
    VALUE, NAMES, ORTH, DIAG, KING8, KNIGHT, CAMEL, PROMOS, BACK, FILES,
    createState, on, inB, computeKings, clone, pieceMoves, attacked, make, unmake, nextTurn,
    pseudoMoves, legalMoves, legalFrom, inCheck, findLegal, sameMove, san, sqName, status2p, posKey,
    classicSetup, threeSetup, fourSetup, setupFor, eliminate, encodePos, decodePos, posProblem
  };
});
