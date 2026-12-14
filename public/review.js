/* Chess2 Game Review: engine analysis queue, move classifications, icons, accuracy and the eval bar. */
(function () {
  'use strict';
  const DEPTH = 3;

  // name, colour, symbol (SVG inner markup in a 20x20 box)
  const CLS = {
    brilliant: { label: 'Brilliant', color: '#26c2a3', sym: '<text x="10" y="14.6" font-size="11.5" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial">!!</text>' },
    great: { label: 'Great Move', color: '#749bbf', sym: '<text x="10" y="15" font-size="13" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial">!</text>' },
    best: { label: 'Best', color: '#81b64c', sym: '<path fill="#fff" d="M10 3.6l1.9 4.1 4.4.5-3.3 3 .9 4.4L10 13.4l-3.9 2.2.9-4.4-3.3-3 4.4-.5z"/>' },
    excellent: { label: 'Excellent', color: '#81b64c', sym: '<path fill="#fff" d="M5 9h2.4v6.4H5zM8.4 15.4V9.2l2.6-4.6c.9-.3 1.7.4 1.6 1.3l-.5 2.6h3.1c.9 0 1.5.9 1.2 1.7l-1.6 4.3c-.2.6-.7.9-1.3.9z"/>' },
    good: { label: 'Good', color: '#95b776', sym: '<path fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M5.5 10.4l3 3 6-6.4"/>' },
    book: { label: 'Book', color: '#a88865', sym: '<path fill="#fff" d="M4.5 5.5c2-.6 3.9-.4 5 .7v9c-1.2-.9-3-1-5-.5zM15.5 5.5c-2-.6-3.9-.4-5 .7v9c1.2-.9 3-1 5-.5z"/>' },
    forced: { label: 'Forced', color: '#97af8b', sym: '<path fill="#fff" d="M5 8.6h6V5.5l4.6 4.5-4.6 4.5v-3.1H5z"/>' },
    inaccuracy: { label: 'Inaccuracy', color: '#f7c045', sym: '<text x="10" y="14.6" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial">?!</text>' },
    mistake: { label: 'Mistake', color: '#ffa459', sym: '<text x="10" y="15" font-size="13" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial">?</text>' },
    miss: { label: 'Miss', color: '#ff7769', sym: '<path stroke="#fff" stroke-width="2.6" stroke-linecap="round" d="M6.5 6.5l7 7M13.5 6.5l-7 7"/>' },
    blunder: { label: 'Blunder', color: '#fa412d', sym: '<text x="10" y="14.6" font-size="11.5" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial">??</text>' }
  };
  const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

  function icon(k, size) {
    const c = CLS[k]; if (!c) return '';
    return '<svg class="clsi" width="' + size + '" height="' + size + '" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9.3" fill="' + c.color + '" stroke="rgba(0,0,0,.25)" stroke-width="1"/>' + c.sym + '</svg>';
  }

  const wp = cp => 1 / (1 + Math.exp(-0.00368208 * Math.max(-2500, Math.min(2500, cp))));
  const isMate = v => Math.abs(v) > C2AI.MATE - 1000;

  function sameM(a, b) { return a.f === b.f && a.t === b.t && (a.promo || null) === (b.promo || null); }

  // A sacrifice: after the move, an opponent can take the moved piece for less than it is worth
  // (or it is simply undefended). Works for any number of players.
  function isSacrifice(pos, m) {
    const p = pos.sq[m.f]; if (!p || p.t === 'P' || p.t === 'K') return false;
    const s = C2.clone(pos), me = p.o;
    const capVal = s.sq[m.t] ? C2.VALUE[s.sq[m.t].t] : 0;
    const full = (s.rules.check ? C2.legalMoves(s, me) : C2.pseudoMoves(s, me)).find(x => sameM(x, m)); if (!full) return false;
    C2.make(s, full);
    const piece = s.sq[m.t]; if (!piece) return false;
    const V = C2.VALUE[piece.t];
    if (V - capVal < 200) return false;
    for (let q = 0; q < s.players.length; q++) {
      if (q === me || !s.players[q].alive) continue;
      let minAtt = Infinity;
      for (const r of C2.pseudoMoves(s, q)) if (r.t === m.t && s.sq[r.f]) minAtt = Math.min(minAtt, C2.VALUE[s.sq[r.f].t]);
      if (minAtt === Infinity) continue;
      if (!C2.attacked(s, m.t, q) || minAtt < V) return true;
    }
    return false;
  }

  // Chess2 has no opening database, so "Book" means a standard developing move in the opening:
  //  - still in the opening (first 8 moves each) and every earlier move was also book,
  //  - a pawn's first move forward, a Knight/Bishop/Thane/Wyvern leaving its home square, castling,
  //    or recapturing on the square where a piece was just taken (a normal exchange),
  //  - and not an actual error (at most 0.10 expected points lost).
  // Queen and rook sorties, king walks and grabbing material are never book: they are rated by the engine.
  const BOOK_PLIES = 16;
  function bookish(pos, m, ply, loss, prev) {
    if (ply >= BOOK_PLIES || loss > 0.10) return false;
    const p = pos.sq[m.f]; if (!p) return false;
    const cap = !!pos.sq[m.t] || m.ep != null;
    if (cap) return !!prev && prev.t === m.t && !!prev.capture && p.t !== 'Q' && loss <= 0.05;
    if (p.mv) return false;                                     // only a piece's first move counts as development
    if (p.t === 'P') return true;
    if (p.t === 'N' || p.t === 'W' || p.t === 'B' || p.t === 'T') return true;
    if (p.t === 'K') return !!m.castle;
    return false;
  }

  // Classify move `k` given positions[k] (before), the analysis of that position, and the previous class.
  function classify(pos, A, m, k, prevCls, inBook, prevMove) {
    if (!A || !A.moves.length) return null;
    const e = A.moves.find(x => sameM(x, m)); if (!e) return null;
    if (A.moves.length === 1) return { cls: 'forced', loss: 0 };
    const best = A.moves[0], wb = wp(best.v), wpl = wp(e.v), loss = Math.max(0, wb - wpl);
    let cls;
    if (inBook && bookish(pos, m, k, loss, prevMove)) cls = 'book';
    else if (sameM(e, best) || loss <= 0.0005) {
      const second = A.moves[1];
      if (isSacrifice(pos, m) && wpl >= 0.5 && (wb < 0.97 || isMate(e.v))) cls = 'brilliant';
      else if (k >= 6 && second && wb - wp(second.v) >= 0.15 && wb < 0.97 && wb > 0.3) cls = 'great';
      else cls = 'best';
    }
    else if (loss <= 0.02) cls = (isSacrifice(pos, m) && wpl >= 0.5 && (wb < 0.97 || isMate(e.v))) ? 'brilliant' : 'excellent';
    else if (loss <= 0.05) cls = 'good';
    else if (loss <= 0.10) cls = 'inaccuracy';
    else if (loss <= 0.20) cls = 'mistake';
    else cls = 'blunder';
    if ((cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder') && (prevCls === 'mistake' || prevCls === 'blunder') && wb >= 0.7 && wpl < 0.7) cls = 'miss';
    const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669));
    return { cls, loss, acc, best: { f: best.f, t: best.t } };
  }

  // White-perspective eval of a position from its analysis
  function whiteEval(A) { if (!A) return null; return A.turn === 0 ? A.best : -A.best; }

  function fmtEval(v) {
    if (v == null) return '';
    if (isMate(v)) { const n = Math.ceil((C2AI.MATE - Math.abs(v)) / 2); return 'M' + Math.max(1, n); }
    const x = Math.abs(v / 100);
    return x.toFixed(x >= 10 ? 0 : 1);
  }
  function barPct(v) { // % of the bar that is white
    if (v == null) return 50;
    if (isMate(v)) return v > 0 ? 100 : 0;
    return Math.max(4, Math.min(96, wp(v) * 100));
  }

  /* Analysis queue attached to a 2-player game. Calls onUpdate() after each position is analysed. */
  class Reviewer {
    constructor(onUpdate) { this.ana = []; this.cls = []; this.onUpdate = onUpdate; this.busy = false; this.positions = null; this.moves = null; this.dead = false; this.final = null; }
    destroy() { this.dead = true; clearTimeout(this.t); }
    sync(positions, moves, over) {
      this.positions = positions; this.moves = moves; this.over = over;
      if (this.ana.length > positions.length) this.ana.length = positions.length;
      if (this.cls.length > moves.length) this.cls.length = moves.length;
      this.pump();
    }
    pump() {
      if (this.busy || this.dead || !this.positions) return;
      let next = -1;
      for (let i = 0; i < this.positions.length; i++) if (!this.ana[i]) { next = i; break; }
      if (next < 0) return;
      this.busy = true;
      const pos = this.positions[next], gen = this.gen = (this.gen || 0) + 1;
      const done = a => {
        this.busy = false;
        if (this.dead || gen !== this.gen || this.positions[next] !== pos) { this.pump(); return; }
        this.ana[next] = a;
        this.recls();
        this.onUpdate();
        this.pump();
      };
      const w = Reviewer.worker();
      if (w) { Reviewer.cb[gen] = done; w.postMessage({ id: gen, pos }); }
      else this.t = setTimeout(() => done(C2AI.analyze(pos, 3)), 30);
    }
    recls() {
      for (let k = 0; k < this.moves.length; k++) {
        if (this.cls[k]) continue;
        if (!this.ana[k]) break;               // classify strictly in order (Book and Miss depend on earlier moves)
        let inBook = !this.noBook;
        for (let j = 0; j < k; j++) if (!this.cls[j] || (this.cls[j].cls !== 'book' && this.cls[j].cls !== 'forced')) { inBook = false; break; }
        let prevMove = null;
        if (k > 0) { const pm = this.moves[k - 1], pp = this.positions[k - 1]; prevMove = { t: pm.t, capture: !!pp.sq[pm.t] || pm.ep != null }; }
        this.cls[k] = classify(this.positions[k], this.ana[k], this.moves[k], k, k > 0 && this.cls[k - 1] ? this.cls[k - 1].cls : null, inBook, prevMove);
      }
    }
    static worker() {
      if (Reviewer._w !== undefined) return Reviewer._w;
      Reviewer.cb = {};
      try {
        if (location.protocol === 'file:') throw new Error('no worker on file://');
        const w = new Worker('review-worker.js');
        w.onmessage = e => { const f = Reviewer.cb[e.data.id]; delete Reviewer.cb[e.data.id]; if (f) f(e.data.a); };
        w.onerror = () => { Reviewer._w = null; };
        Reviewer._w = w;
      } catch (e) { Reviewer._w = null; }
      return Reviewer._w;
    }
    evalAt(k) {
      const pos = this.positions && this.positions[k];
      if (pos && k === this.positions.length - 1 && this.over) {
        if (this.over.winner === 0) return C2AI.MATE - 1; if (this.over.winner === 1) return -(C2AI.MATE - 1); return 0;
      }
      return whiteEval(this.ana[k]);
    }
    summary() {
      const res = [0, 1].map(() => ({ n: 0, acc: 0, counts: {} }));
      this.cls.forEach((c, k) => {
        if (!c) return; const side = this.positions[k].turn, r = res[side];
        r.counts[c.cls] = (r.counts[c.cls] || 0) + 1;
        if (c.acc != null) { r.n++; r.acc += c.acc; }
      });
      return res.map(r => ({ acc: r.n ? r.acc / r.n : null, counts: r.counts }));
    }
  }

  // ---------------------------------------------------------------- multi-player positions
  // Each living player's share of the "winning chances", from the engine's view of the position.
  function shares(pos, material) {
    if (material) { // big maps: each player's share of all the material on the board
      const m = pos.players.map(() => 0);
      for (const p of pos.sq) if (p && m[p.o] != null && pos.players[p.o].alive) m[p.o] += p.t === 'K' ? 200 : C2.VALUE[p.t];
      const tot = m.reduce((a, b) => a + b, 0) || 1;
      return m.map(x => x / tot);
    }
    const ev = C2AI.evalFor;
    const raw = pos.players.map((pl, o) => pl.alive && pos.kings[o] != null ? Math.exp(0.0045 * Math.max(-1500, Math.min(1500, ev(pos, o)))) : 0);
    const tot = raw.reduce((a, b) => a + b, 0) || 1;
    return raw.map(x => x / tot);
  }

  /* Analysis queue for 1v1v1 (and any position list with more than two players): quick 1-ply + replies search,
     classified on the same win-probability scale as Classic. */
  class MultiReviewer {
    constructor(onUpdate) { this.ana = []; this.cls = []; this.sh = []; this.onUpdate = onUpdate; this.positions = null; this.moves = null; this.dead = false; }
    destroy() { this.dead = true; clearTimeout(this.t); }
    sync(positions, moves, over) {
      this.positions = positions; this.moves = moves; this.over = over;
      if (this.ana.length > moves.length) this.ana.length = moves.length;
      if (this.sh.length > positions.length) this.sh.length = positions.length;
      if (this.cls.length > moves.length) this.cls.length = moves.length;
      this.sched();
    }
    pump() {
      this.t = null;
      if (this.dead || !this.positions) return;
      const t0 = performance.now(); let any = false, left = false;
      for (let i = 0; i < this.positions.length; i++) {
        const pos = this.positions[i];
        if (!this.sh[i]) { this.sh[i] = shares(pos); any = true; }
        if (i >= this.moves.length || this.ana[i]) continue;
        if (performance.now() - t0 > 25) { left = true; break; }
        // two armies left: the full engine search is exact here (sees sacrifices, mates in several moves)
        if (pos.players.filter(p => p.alive).length === 2) {
          if (this.busy) { left = false; break; }
          this.busy = true;
          analyzeAsync(pos, a => {
            this.busy = false;
            if (this.dead || this.positions[i] !== pos) { this.sched(); return; }
            this.ana[i] = a; this.recls(); this.onUpdate(); this.sched();
          });
          break;
        }
        this.ana[i] = C2AI.analyzeMulti(pos, pos.turn); any = true;
      }
      if (any) { this.recls(); this.onUpdate(); }
      if (left) this.sched();
    }
    sched() { if (!this.t && !this.dead) this.t = setTimeout(() => this.pump(), 20); }
    recls() {
      for (let k = 0; k < this.moves.length; k++) {
        if (this.cls[k]) continue;
        if (!this.ana[k]) break; // in order: Miss depends on the previous move
        this.cls[k] = classify(this.positions[k], this.ana[k], this.moves[k], 99, k > 0 && this.cls[k - 1] ? this.cls[k - 1].cls : null, false, null);
      }
    }
    sharesAt(k) { return this.sh[k] || (this.positions && this.positions[k] ? shares(this.positions[k]) : null); }
    summary(n) {
      const res = Array.from({ length: n }, () => ({ n: 0, acc: 0, counts: {} }));
      this.cls.forEach((c, k) => {
        if (!c || !this.positions[k]) return; const pc = this.positions[k].sq[this.moves[k].f]; if (!pc) return;
        const r = res[pc.o]; r.counts[c.cls] = (r.counts[c.cls] || 0) + 1;
        if (c.acc != null) { r.n++; r.acc += c.acc; }
      });
      return res.map(r => ({ acc: r.n ? r.acc / r.n : null, counts: r.counts }));
    }
  }

  /* Rates your own moves as you play them, for Open World and Battle Royale (no replayable move list there).
     opts: { material, filter(s, m), view(s) -> position as you can see it (fog of war) } */
  class LiveRater {
    constructor() { this.list = []; this.last = null; }
    rate(s, me, m, opts) {
      opts = opts || {};
      try {
        const pos = opts.view ? opts.view(s) : s;
        const A = C2AI.analyzeMulti(pos, me, opts);
        if (A.moves.length <= 1) { this.last = { cls: 'forced', loss: 0, t: m.t }; return this.last; }
        const prev = this.list.length ? this.list[this.list.length - 1].cls : null;
        const c = classify(pos, A, m, 99, prev, false, null);
        if (!c) return null;
        // quiet positions where nothing is at stake: don't nag about tiny differences between equal moves
        // nothing at stake (every move scores the same): call it Good and leave it out of accuracy
        if (Math.abs(A.moves[0].v - A.moves[A.moves.length - 1].v) < 30) { c.cls = 'good'; c.acc = null; }
        c.t = m.t; this.list.push(c); this.last = c; return c;
      } catch (e) { return null; }
    }
    summary() {
      const r = { n: 0, acc: 0, counts: {} };
      for (const c of this.list) { r.counts[c.cls] = (r.counts[c.cls] || 0) + 1; if (c.acc != null) { r.n++; r.acc += c.acc; } }
      return { acc: r.n ? r.acc / r.n : null, counts: r.counts, n: this.list.length };
    }
  }

  // ---------------------------------------------------------------- shared UI helpers
  const UI = {
    // eval bar to the left of the board (works for every screen built with U.layout)
    mountBar() {
      const h = document.getElementById('holder'); if (!h) return null;
      let eb = document.getElementById('evalbar');
      if (!eb) { h.insertAdjacentHTML('afterbegin', '<div class="evalbar" id="evalbar"><div class="ev-w"></div><div class="ev-multi"></div><span class="ev-t bot"></span></div>'); eb = document.getElementById('evalbar'); }
      h.parentNode.classList.add('with-eval');
      return eb;
    },
    unmountBar() { const eb = document.getElementById('evalbar'); if (eb) eb.remove(); const bc = document.querySelector('.board-col'); if (bc) bc.classList.remove('with-eval'); },
    show(on) { const eb = document.getElementById('evalbar'); if (eb) eb.style.display = on ? '' : 'none'; },
    // two-sided bar: v = score from player 0's (white's) side; flip when viewing as player 1
    bar2(v, flip, label) {
      const eb = document.getElementById('evalbar'); if (!eb) return;
      eb.classList.remove('multi'); eb.classList.toggle('flip', !!flip);
      eb.querySelector('.ev-w').style.height = barPct(v) + '%';
      const t = eb.querySelector('.ev-t'), ahead = v == null || v >= 0;
      t.textContent = label != null ? label : fmtEval(v);
      t.className = 'ev-t ' + ((ahead !== !!flip) ? 'bot' : 'top');
    },
    // stacked bar for 3+ players: shares[o] in 0..1, colors[o] = [fill, stroke]; `me` sits at the bottom
    barMulti(sh, colors, me, label) {
      const eb = document.getElementById('evalbar'); if (!eb || !sh) return;
      eb.classList.add('multi'); eb.classList.remove('flip');
      const order = sh.map((x, o) => o).filter(o => o !== me); order.unshift(me);
      const box = eb.querySelector('.ev-multi');
      if (box.children.length !== order.length) box.innerHTML = order.map(() => '<div></div>').join('');
      order.forEach((o, i) => { const d = box.children[i]; d.style.height = (sh[o] * 100).toFixed(2) + '%'; d.style.background = colors[o][0]; d.title = Math.round(sh[o] * 100) + '%'; });
      const t = eb.querySelector('.ev-t'); t.textContent = label != null ? label : Math.round((sh[me] || 0) * 100) + '%'; t.className = 'ev-t bot';
      t.style.color = colors[me] ? colors[me][2] : '';
    },
    // classification badge on the destination square
    badge(boardEl, sq, cls) {
      boardEl.querySelectorAll('.cbadge').forEach(b => b.remove());
      if (sq == null || !cls || !CLS[cls]) return;
      const el = boardEl.querySelector('[data-i="' + sq + '"]'); if (!el) return;
      const b = document.createElement('div'); b.className = 'cbadge'; b.innerHTML = icon(cls, 20); b.title = CLS[cls].label; el.appendChild(b);
    },
    // compact "your moves" box for real-time / open-world modes
    ratePanel(sm, last) {
      const lastH = last && CLS[last.cls] ? icon(last.cls, 22) + '<span style="color:' + CLS[last.cls].color + '">' + CLS[last.cls].label + '</span>' : '<span class="muted">Make a move to see its rating</span>';
      const chips = ORDER.filter(k => sm.counts[k]).map(k => '<span title="' + CLS[k].label + '" style="display:inline-flex;align-items:center;gap:3px;margin:3px 8px 0 0;color:' + CLS[k].color + ';font-weight:800">' + icon(k, 16) + sm.counts[k] + '</span>').join('');
      return '<div class="lastrate">' + lastH + '<span style="margin-left:auto" class="muted">Accuracy <b style="color:#fff">' + (sm.acc == null ? '—' : sm.acc.toFixed(1)) + '</b></span></div><div>' + chips + '</div>';
    },
    // Game Review table: cols = [{ name, acc, counts, color }]
    table(cols, title) {
      let h = '<table><tr><td><b>' + (title || 'Game Review') + '</b></td>' + cols.map(c => '<td class="n">' + c.name + '</td>').join('') + '</tr>' +
        '<tr><td><b>Accuracy</b></td>' + cols.map(c => '<td><div class="acc" style="background:' + (c.color ? c.color[0] : '#fff') + ';color:' + (c.color ? c.color[2] : '#222') + '">' + (c.acc == null ? '…' : c.acc.toFixed(1)) + '</div></td>').join('') + '</tr>';
      for (const k of ORDER) h += '<tr><td><span class="lab">' + icon(k, 18) + CLS[k].label + '</span></td>' + cols.map(c => '<td class="n" style="color:' + CLS[k].color + '">' + (c.counts[k] || 0) + '</td>').join('') + '</tr>';
      return h + '</table>';
    }
  };

  // Analyse one position in the background worker (falls back to the main thread)
  function analyzeAsync(pos, cb) {
    const w = Reviewer.worker(), id = 'a' + (analyzeAsync.n = (analyzeAsync.n || 0) + 1);
    if (w) { Reviewer.cb[id] = cb; w.postMessage({ id, pos }); }
    else setTimeout(() => cb(C2AI.analyze(pos, 3)), 20);
  }

  window.C2Review = { CLS, ORDER, icon, classify, isSacrifice, Reviewer, MultiReviewer, LiveRater, UI, shares, analyzeAsync, wp, isMate, fmtEval, barPct, whiteEval };
})();
