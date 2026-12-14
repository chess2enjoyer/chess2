/* Chess2 Puzzles: rated puzzles and Puzzle Rush, generated on the fly and verified by the engine. */
(function () {
  'use strict';
  const P = U.P;
  const RUSH_MS = 180000;

  class PuzzleScreen {
    constructor(main) {
      this.main = main;
      this.rating = +(localStorage.getItem('c2prating') || 800);
      this.best = +(localStorage.getItem('c2rushbest') || 0);
      this.hist = []; this.mode = 'rated';
      main.innerHTML = U.layout('');
      this.board = new BoardView(U.$('#board'), { onSelect: i => { this.sel = i; this.render(); }, onMove: (f, t, d) => this.move(f, t, d) });
      this.showAna = localStorage.getItem('c2ana') !== '0';
      C2Review.UI.mountBar(); C2Review.UI.show(this.showAna); C2Review.UI.bar2(0, false);
      this.panel();
      this.next();
      this.timer = setInterval(() => this.tick(), 200);
    }
    destroy() { this.dead = true; C2Review.UI.unmountBar(); clearInterval(this.timer); clearTimeout(this.genT); clearTimeout(this.replyT); }

    panel() {
      const p = U.$('#panel');
      p.innerHTML = '<div class="ph">' + U.pc('T', P.classic[0], 30) + 'Puzzles</div><div class="tabs"><div class="tab' + (this.mode === 'rated' ? ' on' : '') + '" data-m="rated">Rated</div><div class="tab' + (this.mode === 'rush' ? ' on' : '') + '" data-m="rush">⚡ Puzzle Rush</div></div><div class="pbody" id="pz"></div>';
      p.onclick = e => {
        const m = e.target.closest('[data-m]'); if (m && m.dataset.m !== this.mode) { this.mode = m.dataset.m; this.panel(); if (this.mode === 'rush') this.rushMenu(); else this.next(); return; }
        const a = e.target.closest('[data-a]'); if (!a) return;
        const act = a.dataset.a;
        if (act === 'next') this.next();
        if (act === 'retry') this.retry();
        if (act === 'hint') this.hint();
        if (act === 'sol') this.solution();
        if (act === 'rushgo') this.startRush();
      };
      this.body();
    }

    body() {
      const el = U.$('#pz'); if (!el) return;
      const pz = this.p;
      const side = pz ? (pz.state.turn === 0 ? 'White' : 'Black') : '';
      let status;
      if (!pz) status = '<div class="big-status">Generating puzzle…<div class="sub">Building a fresh position on the 10×10 board</div></div>';
      else if (this.solved) status = '<div class="big-status ok">✔ ' + (this.failed ? 'Solved (no rating gain)' : 'Correct!') + '<div class="sub">' + pz.theme + '</div></div>';
      else if (this.wrong) status = '<div class="big-status bad">✘ Incorrect<div class="sub">That is not the winning move.</div></div>';
      else status = '<div class="big-status">' + U.pc('K', P.classic[pz.state.turn], 22) + ' ' + side + ' to move<div class="sub">Find the ' + pz.theme.toLowerCase() + (this.step === 2 ? ' — now deliver mate!' : '') + '</div></div>';
      if (this.mode === 'rated') {
        el.innerHTML = '<div class="rating">' + this.rating + (this.delta ? ' <span class="' + (this.delta > 0 ? 'delta-up' : 'delta-dn') + '" style="font-size:20px">' + (this.delta > 0 ? '+' : '') + this.delta + '</span>' : '') + '<small>PUZZLE RATING</small></div>' +
          status + (pz ? '<div class="muted" style="text-align:center">Puzzle rating: ' + pz.rating + '</div>' : '') +
          '<div class="grid2">' + (this.solved || this.wrong ? '<button class="btn" data-a="retry">↺ Retry</button><button class="btn green sm" data-a="next">Next Puzzle ➜</button>' :
            '<button class="btn" data-a="hint">💡 Hint</button><button class="btn" data-a="sol">Solution</button>') + '</div>' +
          (this.wrong && !this.solved ? '<button class="btn wide" data-a="sol">Show Solution</button>' : '') +
          '<div class="lbl">Recent</div><div class="hist">' + this.hist.slice(-40).map(h => '<span class="' + (h ? 'w' : 'l') + '">' + (h ? '✓' : '✗') + '</span>').join('') + '</div>' +
          '<div class="muted">Puzzles are generated on the fly and verified by the engine: every one has a single winning first move. Puzzles feature the Thane and the Wyvern.</div>';
      } else {
        if (!this.rush) { this.rushMenu(); return; }
        const r = this.rush, left = Math.max(0, RUSH_MS - (Date.now() - r.start));
        el.innerHTML = '<div class="storm-timer"><small>TIME LEFT</small><span id="rushT">' + U.fmt(left) + '</span></div><div class="rating">' + r.score + '<small>SCORE</small></div>' +
          '<div class="strikes">' + [0, 1, 2].map(i => '<span class="' + (i < r.strikes ? 'x' : '') + '">✗</span>').join('') + '</div>' + status +
          '<div class="hist">' + r.hist.map(h => '<span class="' + (h ? 'w' : 'l') + '">' + (h ? '✓' : '✗') + '</span>').join('') + '</div>';
      }
    }

    rushMenu() {
      this.rush = null;
      const el = U.$('#pz');
      el.innerHTML = '<div class="rating">⚡<small>PUZZLE RUSH</small></div><div class="box">Solve as many puzzles as you can in <b>3 minutes</b>. Three mistakes and you are out. Puzzles get harder as you go.</div>' +
        '<div class="rating" style="font-size:28px">' + this.best + '<small>PERSONAL BEST</small></div><button class="btn green wide" data-a="rushgo">Start Rush</button>';
      this.p = null; this.preview();
    }
    startRush() { this.rush = { start: Date.now(), score: 0, strikes: 0, hist: [] }; this.next(); }
    endRush() {
      const r = this.rush; if (!r || r.done) return; r.done = true;
      Sound.play('end');
      if (r.score > this.best) { this.best = r.score; localStorage.setItem('c2rushbest', r.score); }
      U.modal(U.$('#holder'), { title: 'Score: ' + r.score, sub: r.strikes >= 3 ? 'Three strikes!' : 'Time is up!', buttons: [{ label: 'Play Again', cls: 'green sm', fn: () => this.startRush() }, { label: 'Close', fn: () => this.rushMenu() }] });
    }
    tick() {
      if (this.mode === 'rush' && this.rush && !this.rush.done) {
        const left = RUSH_MS - (Date.now() - this.rush.start);
        const el = U.$('#rushT'); if (el) el.textContent = U.fmt(left);
        if (left <= 0) this.endRush();
      }
    }

    preview() {
      const s = C2.classicSetup();
      this.board.set({ w: 10, h: 10, sq: s.sq, vd: s.vd, rot: 0, colorOf: p => P.classic[p.o], coords: true });
      this.bars();
    }

    bars() {
      const pz = this.p, me = pz ? pz.state.turn : 0;
      U.$('#pBot').innerHTML = '<div class="pl">' + U.avatar(P.classic[me]) + '<div class="pinfo"><div class="pn">' + U.esc(U.name()) + '</div><div class="caps">' + (pz ? pz.theme : '') + '</div></div></div>';
      U.$('#pTop').innerHTML = '<div class="pl">' + U.avatar(P.classic[1 - me], 'T') + '<div class="pinfo"><div class="pn">Puzzle' + (pz ? ' <small>(' + pz.rating + ')</small>' : '') + '</div></div></div>';
    }

    kindFor() {
      if (this.mode === 'rush') { const sc = this.rush.score; return sc < 4 ? 1 : sc < 8 ? (Math.random() < 0.5 ? 1 : 2) : 2; }
      const r = this.rating;
      return r < 900 ? (Math.random() < 0.85 ? 1 : 2) : r < 1300 ? (Math.random() < 0.5 ? 1 : 2) : (Math.random() < 0.2 ? 1 : 2);
    }

    next() {
      U.closeModal(U.$('#holder'));
      this.p = null; this.solved = false; this.wrong = false; this.failed = false; this.delta = 0; this.sel = null; this.hintSq = null;
      this.body();
      const kind = this.kindFor();
      const gen = () => {
        const pz = C2Puz.generate(kind, 120);
        if (pz) this.load(pz); else this.genT = setTimeout(gen, 0);
      };
      this.genT = setTimeout(gen, 30);
    }

    load(pz) {
      this.p = pz; this.s = C2.clone(pz.state); this.step = 0; this.me = pz.state.turn; this.last = null; this.rate = null;
      this.evalMate(pz.kind === 1 ? 1 : 3);
      this.render(); this.bars(); this.body();
    }
    retry() { this.rate = null; this.evalMate(this.p.kind === 1 ? 1 : 3); this.s = C2.clone(this.p.state); this.step = 0; this.wrong = false; this.solved = false; this.last = null; this.sel = null; this.marks = null; this.render(); this.body(); }

    render(anim) {
      if (!this.p) return;
      const s = this.s, can = !this.solved && !this.wrong && s.turn === this.me && !this.busy;
      const targets = new Map();
      if (this.sel != null && can) for (const m of C2.legalFrom(s, this.sel)) targets.set(m.t, s.sq[m.t] ? 'cap' : 'move');
      const marks = Object.assign({}, this.marks || {});
      if (this.hintSq != null) marks[this.hintSq] = 'hint';
      for (const o of [0, 1]) if (C2.inCheck(s, o)) marks[s.kings[o]] = (marks[s.kings[o]] || '') + ' check';
      this.board.set({ w: 10, h: 10, sq: s.sq, vd: s.vd, rot: this.me === 1 ? 2 : 0, colorOf: p => P.classic[p.o], coords: true, sel: this.sel, targets, last: this.last, marks, anim,
        pickable: i => can && s.sq[i] && s.sq[i].o === this.me });
      C2Review.UI.badge(this.board.el, this.rate && this.showAna ? this.rate.t : null, this.rate && this.rate.cls);
    }

    play(m, anim) {
      const cap = !!this.s.sq[m.t]; C2.make(this.s, m); this.last = { f: m.f, t: m.t };
      Sound.play(cap ? 'cap' : 'move'); this.sel = null; this.marks = null;
      this.render(anim ? { f: m.f, t: m.t } : null);
    }

    move(f, t, dragged) {
      const opts = C2.legalFrom(this.s, f).filter(m => m.t === t); if (!opts.length) return;
      const want = this.p.line[this.step];
      const m = opts.find(o => want && o.promo && o.promo === want.promo) || opts.find(o => !o.promo || o.promo === 'Q') || opts[0];
      const correct = (this.p.kind === 1 || this.step === 2) ? C2Puz.isMate(this.s, m) : (m.f === want.f && m.t === want.t);
      this.hintSq = null;
      const before = C2.clone(this.s);
      if (correct) {
        const mate = C2Puz.isMate(this.s, m);
        this.rate = { t: m.t, cls: mate ? 'best' : (C2Review.isSacrifice(before, m) ? 'brilliant' : 'great') };
        if (mate) this.evalDone(); else this.evalMate(2, true);
      } else this.rate = null;
      this.play(m, !dragged);
      if (!correct) {
        this.wrong = true; this.marks = { [m.t]: 'bad' }; this.rateWrong(before, m); this.render(); Sound.play('bad');
        this.result(false); return;
      }
      this.marks = { [m.t]: 'good' };
      if (this.p.kind === 2 && this.step === 0) {
        this.step = 1; this.busy = true; this.render();
        this.replyT = setTimeout(() => { this.busy = false; this.rate = null; this.play(this.p.line[1], true); this.evalMate(1); this.step = 2; this.body(); }, 450);
        return;
      }
      this.solved = true; this.render(); this.result(true);
    }

    // eval bar: side to move (offset 0) or the other side (afterMove) has mate in n plies
    evalMate(plies, afterMove) {
      const moverWhite = this.p.state.turn === 0, v = C2AI.MATE - plies;
      C2Review.UI.bar2(moverWhite ? v : -v, this.me === 1);
    }
    evalDone() { C2Review.UI.bar2(this.me === 0 ? C2AI.MATE - 1 : -(C2AI.MATE - 1), this.me === 1, this.me === 0 ? '1-0' : '0-1'); }
    // a wrong try: ask the engine how bad it was
    rateWrong(before, m) {
      const pz = this.p, after = C2.clone(before); C2.make(after, m);
      this.rate = { t: m.t, cls: 'miss' };
      C2Review.analyzeAsync(after, a => {
        if (this.dead || this.p !== pz || !this.wrong) return;
        const v = C2Review.whiteEval(a), mine = this.me === 0 ? v : -v, w = C2Review.wp(mine);
        this.rate = { t: m.t, cls: w >= 0.6 ? 'miss' : w >= 0.4 ? 'mistake' : 'blunder' };
        C2Review.UI.bar2(v, this.me === 1);
        this.render();
      });
    }

    result(win) {
      if (this.mode === 'rush') {
        const r = this.rush; if (!r || r.done) return;
        r.hist.push(win); if (win) r.score++; else r.strikes++;
        this.body();
        if (r.strikes >= 3) { setTimeout(() => this.endRush(), 600); return; }
        setTimeout(() => { if (this.rush === r && !r.done) this.next(); }, win ? 500 : 1100);
        return;
      }
      if (!this.failed) {
        const exp = 1 / (1 + Math.pow(10, (this.p.rating - this.rating) / 400));
        this.delta = Math.round(28 * ((win ? 1 : 0) - exp)) || (win ? 1 : -1);
        this.rating = Math.max(100, this.rating + this.delta);
        localStorage.setItem('c2prating', this.rating);
        this.hist.push(win);
      }
      this.failed = true;
      this.body();
    }

    hint() {
      if (!this.p || this.solved) return;
      const m = this.p.line[this.step] || C2Puz.mates(this.s)[0];
      if (m) { this.hintSq = m.f; this.render(); }
      if (!this.failed) this.result(false), this.failed = true;
      this.wrong = false; this.body();
    }

    solution() {
      if (!this.p) return;
      if (!this.failed && this.mode === 'rated') this.result(false);
      this.retry(); this.failed = true; this.busy = true;
      const line = this.p.line.slice(); let k = 0;
      const stepF = () => {
        if (k >= line.length) { this.busy = false; this.solved = true; this.render(); this.body(); return; }
        const m = k === 2 ? (C2Puz.mates(this.s)[0] || line[2]) : line[k];
        this.play(m, true); k++;
        this.replyT = setTimeout(stepF, 650);
      };
      this.replyT = setTimeout(stepF, 300);
    }
  }

  Screens.puzzles = main => new PuzzleScreen(main);
})();
