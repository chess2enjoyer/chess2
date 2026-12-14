/* Chess2 opening names (Classic, from the standard start). Shared by the browser and node. */
(function (root, factory) {
  const m = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.C2);
  if (typeof module === 'object' && module.exports) module.exports = m; else root.C2Open = m;
})(typeof self !== 'undefined' ? self : this, function (C2) {
  'use strict';
  const DG = "Dragon's Gambit", NB = '9-Bit Gambit';
  const LO = 'Lernaean Opening: ' + DG;

  // White's 26 possible first moves. On this board the king stands on f and the queen on e.
  const FIRST = {
    f4: "King's Pawn Opening", f3: "King's Pawn Opening: Quiet Variation",
    e4: "Queen's Pawn Opening", e3: "Queen's Pawn Opening: Quiet Variation",
    d4: "Thane's Pawn Opening", d3: "Thane's Pawn Opening: Quiet Variation",
    g4: "Wyvern's Pawn Opening", g3: "Wyvern's Pawn Opening: Quiet Variation",
    c4: 'Decagon Opening', c3: 'Decagon Opening: Quiet Variation',
    h4: 'Highland Opening', h3: 'Highland Opening: Quiet Variation',
    b4: "Squire's Opening", b3: "Squire's Opening: Quiet Variation",
    i4: "Falconer's Opening", i3: "Falconer's Opening: Quiet Variation",
    a4: "Rook's Pawn Opening", j4: "Rook's Pawn Opening", a3: 'Edge Opening', j3: 'Edge Opening',
    Nc3: "Knight's Opening", Nh3: 'Wanderer Opening', Na3: 'Rim Knight Opening', Nj3: 'Rim Knight Opening',
    Wh4: LO, Wf4: LO
  };

  // Named lines: moves (without + or #) -> name. "*" stands for any other move at that point.
  // gambit: the gambit a quick checkmate from this line is credited to.
  const LINES = [
    // ---- King's and Queen's pawn games
    ['f4 f7', "King's Pawn Game"], ['f4 e7', "King's Pawn Opening: Queen's Counter"], ['f4 d7', "King's Pawn Opening: Thane Defense"],
    ['f4 Nc8', "King's Pawn Opening: Knight Defense"], ['f4 Nh8', "King's Pawn Opening: Wanderer Defense"],
    ['f4 f7 e4', "King's Pawn Game: Royal Center"], ['f4 f7 Nh3', "King's Pawn Game: Wanderer Variation"], ['f4 f7 Nc3', "King's Pawn Game: Knight Variation"],
    ['f4 f7 Wh4', "King's Pawn Game: Dragon Attack"], ['f4 f7 d4', "King's Pawn Game: Thane's Push"],
    ['e4 e7', "Queen's Pawn Game"], ['e4 f7', "Queen's Pawn Opening: King's Counter"], ['e4 d7', "Queen's Pawn Opening: Thane Defense"],
    ['e4 Nc8', "Queen's Pawn Opening: Knight Defense"], ['e4 Nh8', "Queen's Pawn Opening: Wanderer Defense"],
    ['e4 e7 f4', "Queen's Pawn Game: Royal Center"], ['e4 e7 Nc3', "Queen's Pawn Game: Knight Variation"], ['e4 e7 d4', "Queen's Pawn Game: Thane's Push"],
    ['e4 e7 Wh4', "Queen's Pawn Game: Dragon Attack"], ['e4 e7 Nh3', "Queen's Pawn Game: Wanderer Variation"],
    ['d4 d7', "Thane's Pawn Game"], ['d4 e7', "Thane's Pawn Opening: Queen's Reply"], ['d4 f7', "Thane's Pawn Opening: King's Reply"],
    ['d4 d7 e4', "Thane's Pawn Game: Twin Spires"], ['g4 g7', "Wyvern's Pawn Game"],
    ['Nc3 Nc8', "Knight's Opening: Mirror Knights"], ['Nh3 Nh8', 'Wanderer Opening: Mirror Knights'],

    // ---- Lernaean Opening: Dragon's Gambit (Wh4 or Wf4 threatens Wg7#)
    ['Wh4 Wh7', LO + ' - Declined'], ['Wh4 Wf7', LO + ' - Declined'], ['Wf4 Wh7', LO + ' - Declined'],
    ['Wf4 Wf7', 'Lernaean Opening: Dragon Game'],
    ['Wh4 d7', LO + ' - 1st Variation', DG], ['Wf4 d7', LO + ' - 2nd Variation', DG],
    ['Wh4 *', LO, DG], ['Wf4 *', LO, DG],
    ['Wh4 f7 Wi7', LO + ' - Extended', DG],
    ['Wh4 d7 Wg7', LO + ' - 1st Variation', DG], ['Wf4 d7 Wg7', LO + ' - 2nd Variation', DG],

    // ---- 9-Bit Gambit: the queen is given up on h8, and Nxh8 walks into Wg7#
    ['d3 h8 Qc3', "Thane's Pawn Opening: Early Queen"],
    ['d3 h8 Qc3 c8', "Thane's Pawn Opening: Early Queen"],
    ['d3 h8 Qc3 c8 Wh4', "Thane's Pawn Opening: Early Queen"],
    ['d3 h8 Qc3 c8 Wh4 Tb8', "Thane's Pawn Opening: Early Queen"],
    ['d3 h8 Qc3 c8 Wh4 Tb8 Qxh8', NB, NB],
    ['d3 h8 Qc3 c8 Wh4 Tb8 Qxh8 Nxh8', NB + ' Accepted', NB],
    ['d3 h8 Qc3 c8 Wh4 Tb8 Qxh8 *', NB + ' Declined', NB],
    ['d3 h8 Qc3 c8 Wh4 Tb8 Qxh8 Nxh8 Wg7', NB + ' Accepted', NB]
  ];

  const BOOK = new Map();
  (function build() {
    const s0 = C2.classicSetup ? C2.classicSetup() : C2.setupFor('classic');
    const strip = x => x.replace(/[+#]/g, '');
    for (const m of C2.legalMoves(s0)) {
      const s = C2.clone(s0), w = strip(C2.san(s, m)), base = FIRST[w]; if (!base) continue;
      BOOK.set(w, { name: base, gambit: base === LO ? DG : null });
      C2.make(s, m);
      // generic names for Black's reply: mirroring White, or developing the Wyvern
      for (const r of C2.legalMoves(s)) {
        const b = strip(C2.san(s, r));
        const mirror = /^[a-j]\d+$/.test(w) && b === w[0] + (11 - +w.slice(1));
        if (base === LO) continue;
        if (b === 'Wf7' || b === 'Wh7') BOOK.set(w + ' ' + b, { name: base.replace(/: Quiet Variation$/, '') + ': Wyvern Defense' });
        else if (mirror) BOOK.set(w + ' ' + b, { name: base.replace(/ Opening(: Quiet Variation)?$/, '') + ' Game' + (/Quiet/.test(base) ? ': Quiet Variation' : '') });
      }
    }
    for (const [k, name, gambit] of LINES) BOOK.set(k, { name, gambit: gambit || null });
    // every step of a named line keeps the name it had so far, so the line can be followed move by move
    for (const [k] of LINES) {
      const parts = k.split(' ');
      for (let i = 1; i < parts.length; i++) {
        const pre = parts.slice(0, i).join(' ');
        if (!BOOK.has(pre)) BOOK.set(pre, BOOK.get(parts.slice(0, i - 1).join(' ')) || { name: FIRST[parts[0]] || 'Opening', gambit: null });
      }
    }
  })();

  // The opening after the first n moves (SANs). Returns { name, ply, gambit } or null.
  function lookup(sans, n) {
    n = n == null ? sans.length : n;
    let best = null; const seq = [];
    for (let i = 0; i < n; i++) {
      const sn = String(sans[i]).replace(/[+#]/g, '');
      const key = seq.concat([sn]).join(' '), wild = seq.concat(['*']).join(' ');
      const e = BOOK.get(key) || BOOK.get(wild);
      if (!e) break;
      seq.push(sn); best = { name: e.name, ply: i + 1, gambit: e.gambit };
    }
    return best;
  }

  // A checkmate straight out of a gambit line (by the side that played the gambit) gets the gambit's name.
  function gambitMate(sans, over) {
    if (!over || over.reason !== 'checkmate' || !sans.length) return null;
    const o = lookup(sans); if (!o || !o.gambit) return null;
    const winnerIsGambiteer = over.winner === 0; // both known gambits are White's
    return winnerIsGambiteer && sans.length - o.ply <= 4 ? o.gambit : null;
  }

  return { lookup, gambitMate, FIRST, BOOK };
});
