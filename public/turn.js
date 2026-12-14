/* Chess2 Classic, 1v1v1 and 1v1v1v1 screens (local vs bots, or online through the server). */
(function () {
  'use strict';
  const P = U.P;
  const START_COUNT = { P: 10, N: 2, B: 2, T: 1, W: 1, R: 2, Q: 1 };
  const SEAT_COL = { classic: P.classic, three: P.three, four: P.four };
  const ROTS = { three: [0, 3, 1], four: [0, 3, 2, 1] }; // board rotation that puts each army at the bottom
  const MODE_NAME = { three: '1v1v1', four: '1v1v1v1' };
  const ORDER = { three: 'Red moves first, then Blue, then Green.', four: 'Red moves first, then Blue, Yellow and Green.' };

  // ======================================================================
  class TurnGame {
    constructor(scr, o) {
      Object.assign(this, o); // kind, online, mySeat, M, cfg
      this.scr = scr; this.board = scr.board; this.sel = null; this.view = null; this.flip = false; this.positions = [];
      this.pre = []; // queued premoves
      this.board.h = { onSelect: i => this.select(i), onMove: (f, t, dragged) => this.tryMove(f, t, dragged), onCancelPre: () => this.cancelPre() };
      this.showAna = localStorage.getItem('c2ana') !== '0';
      this.rev = this.kind === 'classic' ? new C2Review.Reviewer(() => this.onReview()) : new C2Review.MultiReviewer(() => this.onReview());
      C2Review.UI.mountBar();
      // every bot talks during a local Classic game (Knittens out loud)
      const botSeat = !this.online && !this.hot && this.kind === 'classic' && this.M ? this.M.seats.findIndex(x => x.bot) : -1;
      if (botSeat >= 0 && window.Coach) this.talk = new Coach.Talker(this, { seat: botSeat, persona: this.M.seats[botSeat].bot, coach: this.cfg && this.cfg.coach || null });
      this.renderPanel();
      Sound.play('start');
      if (this.talk) setTimeout(() => { if (!this.dead) this.talk.hello(); }, 450);
      if (!this.online) { this.setSnap(C2Match.snapshot(this.M, Date.now())); this.clockT = setInterval(() => this.localTick(), 200); this.maybeBot(); }
      this.uiT = setInterval(() => this.renderClocks(), 100);
      this.keyH = e => this.key(e); window.addEventListener('keydown', this.keyH);
    }
    destroy() { this.dead = true; if (this.talk) this.talk.destroy(); clearTimeout(this.preT); if (this.rev) this.rev.destroy(); C2Review.UI.unmountBar(); clearInterval(this.clockT); clearInterval(this.uiT); clearTimeout(this.botT); window.removeEventListener('keydown', this.keyH); }

    pal() { return SEAT_COL[this.kind]; }
    colorOf(s) { return p => (s.players[p.o] && !s.players[p.o].alive && this.kind !== 'classic') ? P.dead : this.pal()[p.o]; }
    // which side sits at the bottom: in the Playground you play both, so it's White unless auto-flip follows the side to move
    viewSeat() { return this.hot ? (this.autoFlip && this.snap ? this.snap.s.turn : 0) : this.mySeat; }
    rot() { return this.kind === 'classic' ? ((this.viewSeat() === 1) !== this.flip ? 2 : 0) : (ROTS[this.kind][this.mySeat] + (this.flip ? 2 : 0)) % 4; }

    setSnap(snap, mine) {
      // remember the count ourselves: local snapshots share the live moves array, so this.snap.moves.length is already updated
      if (this.hot) this.mySeat = snap.s.turn; // the Playground: you always move the side to move
      if (snap.start && this.rev) this.rev.noBook = true; // no opening "Book" moves from a custom position
      const prev = this.seenMoves || 0;
      const wasOver = this.wasOver;
      this.snap = snap; this.snapAt = performance.now();
      this.seenMoves = snap.moves.length; this.wasOver = !!snap.over;
      this.extend();
      let anim = null;
      if (snap.moves.length > prev) {
        const m = snap.moves[snap.moves.length - 1], before = this.positions[snap.moves.length - 1];
        Sound.forMove(m, snap.sans && snap.sans[snap.moves.length - 1], !!(before && (before.sq[m.t] || m.ep != null)), !!before && before.turn === this.mySeat);
        const capP = before ? (m.ep != null ? before.sq[m.ep] : before.sq[m.t]) : null;
        anim = [{ f: mine ? null : m.f, t: m.t, cap: capP && m.ep == null ? capP : null }];
        if (m.castle) anim.push({ f: m.castle.rf, t: m.castle.rt });
        if (m.ep != null && capP) anim.push({ f: null, t: m.ep, cap: capP });
        if (this.view != null) this.view = null;
        this.board.ann = { arrows: [], marks: {} };
        this.sel = null;
      }
      if (this.rev) this.rev.sync(this.positions, snap.moves, snap.over);
      if (this.talk) this.talk.tick();
      if (snap.over || !snap.s.players[this.mySeat].alive) this.pre = [];
      this.update(anim);
      if (snap.over && !wasOver) this.gameOver();
      if (this.pre.length && this.myTurn()) this.runPre();
    }

    extend() {
      const mv = this.snap.moves;
      if (!this.positions.length) this.positions.push(this.snap.start ? C2.decodePos(this.snap.start) : C2.setupFor(this.kind));
      if (this.positions.length > mv.length + 1) this.positions.length = mv.length + 1;
      while (this.positions.length <= mv.length) {
        const s = C2.clone(this.positions[this.positions.length - 1]);
        C2.make(s, mv[this.positions.length - 1]);
        this.positions.push(s);
      }
    }

    viewed() {
      if (this.view == null) return { s: this.snap.s, last: this.snap.last, live: true };
      const m = this.snap.moves[this.view - 1];
      return { s: this.positions[this.view], last: m ? { f: m.f, t: m.t } : null, live: false };
    }

    // ---- premoves: queue moves while the opponent is thinking; they play the instant your turn comes
    canPremove() { const s = this.snap.s; return !this.hot && !this.snap.over && this.view == null && s.players[this.mySeat].alive && !this.myTurn(); }
    // the position as you'll have it after your queued premoves (shown on the board)
    preState() {
      const v = C2.clone(this.snap.s);
      for (const m of this.pre) {
        const p = v.sq[m.f]; if (!p) continue;
        v.sq[m.t] = m.promo ? Object.assign({}, p, { t: m.promo }) : p; v.sq[m.f] = null;
        if (m.castle) { const r = v.sq[m.castle.rf]; v.sq[m.castle.rf] = null; if (r) v.sq[m.castle.rt] = r; }
        if (p.t === 'K') v.kings[p.o] = m.t;
      }
      v.turn = this.mySeat;
      return v;
    }
    addPre(f, t) {
      const v = this.preState(), p = v.sq[f];
      if (!p || p.o !== this.mySeat) return;
      const fake = C2.pieceMoves(v, f, []).filter(m => m.t === t);
      if (!fake.length && !this.pawnDiag(v, f).includes(t)) return;
      const promo = p.t === 'P' && (fake.some(m => m.promo) || this.reachesEnd(v, p, t)) ? 'Q' : null;
      const cm = fake.find(m => m.castle);
      this.pre.push({ f, t, promo, castle: cm ? cm.castle : null });
      this.sel = null; Sound.play('premove'); this.update();
    }
    // a pawn may be premoved diagonally onto an empty square, expecting something to capture there
    pawnDiag(s, i) {
      const p = s.sq[i]; if (!p || p.t !== 'P') return [];
      const [fx, fy] = s.players[p.o].fwd, x = i % s.w, y = (i / s.w) | 0, out = [];
      for (const k of [1, -1]) {
        const tx = x + fx + k * fy, ty = y + fy + k * fx;
        if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) continue;
        const t = ty * s.w + tx; if (s.vd && s.vd[t]) continue;
        if (!s.sq[t] || s.sq[t].o !== p.o) out.push(t);
      }
      return out;
    }
    reachesEnd(s, p, t) { const [fx, fy] = s.players[p.o].fwd, x = t % s.w, y = (t / s.w) | 0, nx = x + fx, ny = y + fy; return nx < 0 || ny < 0 || nx >= s.w || ny >= s.h || (s.vd && s.vd[ny * s.w + nx]); }
    cancelPre() { if (!this.pre.length) return false; this.pre = []; this.sel = null; this.update(); return true; }
    runPre() {
      clearTimeout(this.preT);
      this.preT = setTimeout(() => {
        if (!this.pre.length || !this.myTurn() || this.view != null) return;
        const want = this.pre.shift(), s = this.snap.s;
        const opts = C2.legalFrom(s, want.f).filter(m => m.t === want.t);
        const m = opts.find(o => (o.promo || null) === want.promo) || opts.find(o => !o.promo || o.promo === 'Q');
        if (!m) { this.pre = []; Sound.play('bad'); this.update(); return; } // no longer legal: drop the whole queue
        this.commit(m, true);
      }, 60);
    }

    myTurn() { const s = this.snap.s; return !this.snap.over && s.turn === this.mySeat && s.players[this.mySeat].alive && !this.thinking; }

    update(anim) {
      const v = this.viewed(), canMove = v.live && this.myTurn(), canPre = v.live && this.canPremove();
      const s = canPre && this.pre.length ? this.preState() : v.s;
      if (this.sel != null && (!(canMove || canPre) || !s.sq[this.sel] || s.sq[this.sel].o !== this.mySeat)) this.sel = null;
      const targets = new Map();
      if (this.sel != null && canMove) for (const m of C2.legalFrom(s, this.sel)) targets.set(m.t, (s.sq[m.t] || m.ep != null) ? 'cap' : 'move');
      if (this.sel != null && canPre) {
        const vs = C2.clone(s); vs.turn = this.mySeat;
        for (const m of C2.pieceMoves(vs, this.sel, [])) targets.set(m.t, vs.sq[m.t] ? 'cap' : 'move');
        for (const t of this.pawnDiag(vs, this.sel)) if (!targets.has(t)) targets.set(t, 'move');
      }
      const marks = {};
      if (v.live) for (const m of this.pre) { marks[m.f] = 'pre'; marks[m.t] = 'pre'; }
      s.players.forEach((p, o) => { if (p.alive && C2.inCheck(s, o)) marks[s.kings[o]] = 'check'; });
      this.board.set({
        w: s.w, h: s.h, sq: s.sq, vd: s.vd, rot: this.rot(), colorOf: this.colorOf(s), sel: this.sel, targets, last: v.last, marks,
        coords: this.kind === 'classic', anim,
        pickable: i => (canMove || canPre) && s.sq[i] && s.sq[i].o === this.mySeat
      });
      this.renderBars(s); this.renderMoves(); this.renderSide(); this.renderReview();
    }

    viewPly() { return this.view == null ? this.snap.moves.length : this.view; }

    renderReview() {
      if (!this.rev) return;
      const UI = C2Review.UI, k = this.viewPly(), multi = this.kind !== 'classic';
      UI.show(this.showAna);
      if (multi) UI.barMulti(this.rev.sharesAt(k), this.pal(), this.mySeat);
      else UI.bar2(this.rev.evalAt(k), this.rot() === 2);
      const c = k > 0 && this.showAna ? this.rev.cls[k - 1] : null;
      UI.badge(this.board.el, c ? this.snap.moves[k - 1].t : null, c && c.cls);
      const box = U.$('#reviewBox');
      if (box) {
        if (!this.snap.over || !this.showAna) { box.style.display = 'none'; return; }
        box.style.display = '';
        const n = this.snap.seats.length, sm = multi ? this.rev.summary(n) : this.rev.summary();
        const cols = this.snap.seats.map((x, i) => ({ name: U.esc(x.name), acc: sm[i].acc, counts: sm[i].counts, color: this.pal()[i] }));
        box.innerHTML = UI.table(cols) + (this.rev.ana.filter(Boolean).length < (multi ? this.snap.moves.length : this.positions.length) ? '<div class="muted">Analysing…</div>' : '');
      }
    }

    onReview() { this.renderMoves(); this.renderReview(); if (this.talk) this.talk.tick(); }

    select(i) { this.sel = i; this.update(); }

    tryMove(f, t, dragged) {
      const s = this.snap.s;
      if (this.view != null) return;
      if (this.canPremove()) return this.addPre(f, t);
      if (!this.myTurn()) return;
      const opts = C2.legalFrom(s, f).filter(m => m.t === t);
      if (!opts.length) { this.sel = null; this.update(); return; }
      if (opts.length > 1) return this.promo(opts, dragged);
      this.commit(opts[0], dragged);
    }

    promo(opts, dragged) {
      const holder = U.$('#holder'), col = this.pal()[this.mySeat];
      const el = document.createElement('div'); el.className = 'promo';
      el.innerHTML = opts.map((m, i) => '<div data-i="' + i + '" title="' + C2.NAMES[m.promo] + '"><span class="pc ' + C2Pieces.cls(m.promo, col) + '"></span></div>').join('');
      el.onclick = e => { const d = e.target.closest('[data-i]'); if (!d) return; el.remove(); this.commit(opts[+d.dataset.i], dragged); };
      holder.appendChild(el);
    }

    commit(m, dragged) {
      this.sel = null;
      if (this.online) {
        Net.send({ type: 'move', m: { f: m.f, t: m.t, promo: m.promo } });
        // optimistic local preview until the server confirms
        const s = C2.clone(this.snap.s), san = C2.san(s, m); C2.make(s, m);
        this.setSnap(Object.assign({}, this.snap, { s, sans: this.snap.sans.concat([san]), moves: this.snap.moves.concat([m]), last: { f: m.f, t: m.t } }), dragged);
        return;
      }
      C2Match.play(this.M, m, Date.now());
      this.setSnap(C2Match.snapshot(this.M, Date.now()), dragged);
      this.maybeBot();
    }

    maybeBot() {
      const M = this.M; if (M.over || this.dead) return;
      const seat = M.seats[M.s.turn]; if (!seat.bot) return;
      clearTimeout(this.botT);
      this.thinking = true;
      if (this.talk && this.talk.holding()) { this.botT = setTimeout(() => this.maybeBot(), 250); return; } // the coach is still talking about your move
      if (this.kind !== 'classic') {
        this.botT = setTimeout(() => this.botPlay(M, C2AI.bestMoveMulti(M.s, seat.bot)), 1000);
        return;
      }
      // Classic bots think in a background worker so the board (and the coach's chat) stay smooth
      const co = this.cfg && this.cfg.coach, lvl = co ? C2AI.botFor(co.elo + (co.mode === 'challenge' ? 200 : 0)) : seat.bot;
      const pace = co && co.mode === 'challenge' ? 450 : 1000, t0 = Date.now(), n = M.moves.length, tok = this.botTok = (this.botTok || 0) + 1;
      const done = mv => {
        if (this.dead || tok !== this.botTok || this.M !== M || M.moves.length !== n) return;
        this.botT = setTimeout(() => { if (!this.dead && tok === this.botTok) this.botPlay(M, mv); }, Math.max(0, pace - (Date.now() - t0)));
      };
      const w = TurnGame.botWorker();
      if (w) { const id = ++TurnGame.botId; TurnGame.botCb[id] = done; w.postMessage({ id, pos: M.s, bot: lvl }); }
      else this.botT = setTimeout(() => done(C2AI.bestMove2p(M.s, lvl)), 30);
    }
    botPlay(M, mv) {
      if (this.dead || this.M !== M || M.over) return;
      if (mv) C2Match.play(M, mv, Date.now());
      this.thinking = false;
      this.setSnap(C2Match.snapshot(M, Date.now()));
      this.maybeBot();
    }
    static botWorker() {
      if (TurnGame._bw !== undefined) return TurnGame._bw;
      TurnGame.botCb = {}; TurnGame.botId = 0;
      try {
        if (location.protocol === 'file:') throw new Error('no worker on file://');
        const w = new Worker('review-worker.js');
        w.onmessage = e => { const f = TurnGame.botCb[e.data.id]; delete TurnGame.botCb[e.data.id]; if (f) f(e.data.mv); };
        w.onerror = () => { TurnGame._bw = null; };
        TurnGame._bw = w;
      } catch (e) { TurnGame._bw = null; }
      return TurnGame._bw;
    }

    localTick() { if (C2Match.tick(this.M, Date.now())) { this.setSnap(C2Match.snapshot(this.M, Date.now())); this.maybeBot(); } }

    clockOf(i) {
      const sn = this.snap; if (!sn.clocks) return null;
      let c = sn.clocks[i];
      if (sn.running && !sn.over && sn.s.turn === i) c -= performance.now() - this.snapAt;
      return Math.max(0, c);
    }
    renderClocks() {
      if (!this.snap || !this.snap.clocks) return;
      this.snap.seats.forEach((x, i) => {
        const el = document.getElementById('ck-' + i); if (!el) return;
        const ms = this.clockOf(i); el.textContent = U.fmt(ms);
        el.classList.toggle('active', this.snap.s.turn === i && !this.snap.over);
        el.classList.toggle('low', ms < 20000);
        if (i === this.mySeat && this.snap.s.turn === i && !this.snap.over && ms > 0 && ms < 10000) { // ticking when you're low on time
          const sec = Math.ceil(ms / 1000); if (sec !== this.lastTick) { this.lastTick = sec; Sound.play('tick'); }
        }
      });
    }

    barHtml(s, i, mini) {
      const seat = this.snap.seats[i], col = this.pal()[i], pl = s.players[i];
      let sub = '';
      if (this.kind === 'classic') {
        const cnt = {}; for (const p of s.sq) if (p && p.o !== i) cnt[p.t] = (cnt[p.t] || 0) + 1;
        let caps = '', mat = { 0: 0, 1: 0 };
        for (const p of s.sq) if (p && p.t !== 'K') mat[p.o] += C2.VALUE[p.t];
        for (const t of ['P', 'N', 'B', 'T', 'W', 'R', 'Q']) for (let k = 0; k < Math.max(0, START_COUNT[t] - (cnt[t] || 0)); k++) caps += U.pc(t, this.pal()[1 - i], 18);
        const diff = Math.round((mat[i] - mat[1 - i]) / 100);
        sub = '<div class="caps">' + caps + (diff > 0 ? '<b>+' + diff + '</b>' : '') + '</div>';
      } else sub = '<div class="caps">' + (pl.alive ? pl.score + ' pts' : 'eliminated · ' + pl.score + ' pts') + '</div>';
      const name = U.profileLink(seat, U.esc(seat.name)) + (seat.bot ? '<small>(' + (this.kind === 'classic' ? seat.rating || (C2AI.BOTS.find(b => b.id === seat.bot) || {}).rating || 'bot' : 'bot') + ')</small>' : (seat.rating ? '<small>(' + seat.rating + ')</small>' : ''));
      const av = this.kind === 'classic' && Coach.isKnit(seat) ? Coach.knitAvatar(mini ? 34 : 40) : U.avatarFor(seat, col, 'K', mini ? 34 : 40);
      return '<div class="pl' + (s.turn === i && !this.snap.over ? ' turn' : '') + (pl.alive ? '' : ' dead') + '">' + av +
        '<div class="pinfo"><div class="pn">' + name + '</div>' + sub + '</div>' +
        (this.snap.clocks ? '<div class="clock' + (mini ? ' mini' : '') + '" id="ck-' + i + '">' + U.fmt(this.clockOf(i)) + '</div>' : '') + '</div>';
    }
    renderBars(s) {
      const top = U.$('#pTop'), bot = U.$('#pBot'); if (!top) return;
      const me = this.kind === 'classic' ? (this.flip ? 1 - this.viewSeat() : this.viewSeat()) : this.mySeat;
      bot.innerHTML = this.barHtml(s, me, false);
      if (this.kind === 'classic') top.innerHTML = this.barHtml(s, 1 - me, false);
      else { top.className = 'pbar multi'; top.innerHTML = s.players.map((x, i) => i).filter(i => i !== me).map(i => this.barHtml(s, i, true)).join(''); }
      this.renderClocks();
    }

    renderPanel() {
      const panel = U.$('#panel');
      const icon = U.pc(this.kind === 'classic' ? 'K' : this.kind === 'four' ? 'W' : 'N', this.kind === 'classic' ? P.classic[0] : this.pal()[0], 26);
      const title = this.title ? this.title : this.kind === 'classic' ? (this.online ? 'Online Game' : 'vs ' + U.esc(this.M.seats.find(x => x.bot).name)) : MODE_NAME[this.kind] + (this.online ? ' Online' : ' vs Bots');
      panel.innerHTML = '<div class="ph">' + icon + title + '</div>' + (this.talk ? this.talk.html() : '') +
        (this.kind !== 'classic' ? '<div class="pbody" style="flex:none;max-height:260px"><div class="plist" id="plist"></div><div class="events" id="events"></div></div>' : '') +
        (this.kind === 'classic' ? '<div class="opening" id="opening"></div>' : '') +
        '<div class="moves' + (this.kind !== 'classic' ? ' mflow' : '') + '" id="moves"></div>' +
        '<div class="review" id="reviewBox" style="display:none"></div>' +
        '<div class="navbtns"><button class="btn" data-n="first">⏮</button><button class="btn" data-n="prev">◀</button><button class="btn" data-n="next">▶</button><button class="btn" data-n="last">⏭</button></div>' +
        '<div class="actions">' + (this.hot ? '<button class="btn" data-a="undo">↶ Undo</button>' : '') + '<button class="btn" data-a="resign">⚑ Resign</button><button class="btn" data-a="flip">⇅ Flip</button><button class="btn" data-a="new">+ New Game</button>' + '<button class="btn" data-a="ana">📊 Analysis: ' + (this.showAna ? 'On' : 'Off') + '</button></div>' +
        (this.online ? '<div class="chat"><div class="chatlog" id="chatlog"><div class="muted">Chat with your opponents. Be nice!</div></div><input id="chatIn" placeholder="Send a message…" maxlength="200"></div>' : '');
      panel.onclick = e => {
        const n = e.target.closest('[data-n]'); if (n) return this.nav(n.dataset.n);
        const mv = e.target.closest('[data-ply]'); if (mv) { this.view = +mv.dataset.ply === this.snap.moves.length ? null : +mv.dataset.ply; this.sel = null; this.update(); return; }
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'flip') { this.flip = !this.flip; this.update(); }
        if (a.dataset.a === 'ana') { this.showAna = !this.showAna; localStorage.setItem('c2ana', this.showAna ? '1' : '0'); a.textContent = '📊 Analysis: ' + (this.showAna ? 'On' : 'Off'); this.update(); }
        if (a.dataset.a === 'resign') this.resign();
        if (a.dataset.a === 'undo') this.undo();
        if (a.dataset.a === 'voice' && this.talk) this.talk.toggleVoice(a);
        if ((a.dataset.a === 'takeback' || a.dataset.a === 'hint' || a.dataset.a === 'goon') && this.talk) this.talk.act(a.dataset.a);
        if (a.dataset.a === 'new') { if (this.snap.over || confirm('Leave this game? It counts as a resignation.')) { if (!this.snap.over) this.resign(true); this.scr.showSetup(); } }
      };
      if (this.talk) this.talk.mount();
      const ci = U.$('#chatIn');
      if (ci) ci.onkeydown = e => { if (e.key === 'Enter' && ci.value.trim()) { Net.send({ type: 'chat', text: ci.value }); ci.value = ''; } };
    }

    chat(from, text) {
      const log = U.$('#chatlog'); if (!log) return;
      const d = document.createElement('div'); d.innerHTML = '<b>' + U.esc(from) + ':</b> ' + U.esc(text); log.appendChild(d); log.scrollTop = 1e9;
    }

    renderMoves() {
      const el = U.$('#moves'); if (!el) return;
      const sans = this.snap.sans, cur = this.view == null ? sans.length : this.view;
      let h = '';
      if (this.kind === 'classic') {
        for (let i = 0; i < sans.length; i += 2) {
          const ic = j => (this.rev && this.showAna && this.rev.cls[j]) ? '<span title="' + C2Review.CLS[this.rev.cls[j].cls].label + '">' + C2Review.icon(this.rev.cls[j].cls, 15) + '</span>' : '';
          h += '<div class="mrow"><span class="n">' + (i / 2 + 1) + '.</span><span class="mv' + (cur === i + 1 ? ' cur' : '') + '" data-ply="' + (i + 1) + '">' + ic(i) + sans[i] + '</span>' +
            (sans[i + 1] ? '<span class="mv' + (cur === i + 2 ? ' cur' : '') + '" data-ply="' + (i + 2) + '">' + ic(i + 1) + sans[i + 1] + '</span>' : '<span></span>') + '</div>';
        }
      } else {
        sans.forEach((sn, i) => {
          const pos = this.positions[i], mover = pos && pos.sq[this.snap.moves[i].f] ? pos.sq[this.snap.moves[i].f].o : 0;
          const c = this.rev && this.showAna && this.rev.cls[i];
          h += '<span class="mv' + (cur === i + 1 ? ' cur' : '') + '" data-ply="' + (i + 1) + '"><i style="background:' + this.pal()[mover][0] + '"></i>' + (c ? '<span title="' + C2Review.CLS[c.cls].label + '">' + C2Review.icon(c.cls, 14) + '</span>' : '') + sn + '</span>';
        });
      }
      this.renderOpening(cur);
      el.innerHTML = h || '<div class="muted" style="padding:10px">' + (this.kind === 'classic' ? 'White to move. Good luck!' : ORDER[this.kind]) + '</div>';
      if (this.view == null) el.scrollTop = 1e9;
    }

    // the opening name for the position on the board (Classic games from the standard start)
    renderOpening(ply) {
      const el = U.$('#opening'); if (!el) return;
      if (this.snap.start) { el.style.display = 'none'; return; }
      const o = ply > 0 ? C2Open.lookup(this.snap.sans, ply) : null;
      el.innerHTML = '<span class="obook">' + C2Review.icon('book', 16) + '</span>' + (o ? U.esc(o.name) : '<span class="muted">' + (this.snap.sans.length ? 'Unnamed opening' : 'Starting Position') + '</span>');
      el.title = o ? o.name : '';
    }

    renderSide() {
      if (this.kind === 'classic') return;
      const s = this.snap.s, pl = U.$('#plist'), ev = U.$('#events'); if (!pl) return;
      pl.innerHTML = s.players.map((p, i) => '<div class="prow' + (i === this.mySeat ? ' me' : '') + (p.alive ? '' : ' dead') + '">' + U.avatar(this.pal()[i], 'K', 28) +
        '<div><b>' + U.esc(this.snap.seats[i].name) + '</b><div class="muted">' + C2Match.seatName({ kind: this.kind }, i) + (s.turn === i && !this.snap.over ? ' · to move' : '') + (p.alive ? '' : ' · out') + '</div></div><span class="sc">' + p.score + '</span></div>').join('');
      ev.innerHTML = this.snap.events.map(e => '<div>• ' + U.esc(e) + '</div>').join('');
    }

    nav(n) {
      const len = this.snap.moves.length; let v = this.view == null ? len : this.view;
      if (n === 'first') v = 0; if (n === 'prev') v = Math.max(0, v - 1); if (n === 'next') v = Math.min(len, v + 1); if (n === 'last') v = len;
      this.view = v === len ? null : v; this.sel = null; this.update();
    }
    key(e) {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') { if (this.cancelPre()) e.preventDefault(); return; }
      if (e.key === 'ArrowLeft') this.nav('prev'); else if (e.key === 'ArrowRight') this.nav('next');
      else if (e.key === 'ArrowUp') this.nav('first'); else if (e.key === 'ArrowDown') this.nav('last'); else return;
      e.preventDefault();
    }

    // Playground takeback: replay the game without its last move
    undo() { if (this.hot) this.takeBack(1); }
    // replay the game without its last n moves (Playground undo, coach takebacks)
    takeBack(n) {
      if (this.online || this.M.moves.length < n) return;
      const keep = this.M.moves.slice(0, -n), M = C2Match.create(this.kind, this.M.seats, null, this.M.start);
      keep.forEach(m => C2Match.play(M, m, Date.now()));
      clearTimeout(this.botT); this.botTok = (this.botTok || 0) + 1; this.thinking = false;
      this.M = M; this.seenMoves = keep.length; this.wasOver = false; this.view = null; this.sel = null; this.pre = [];
      U.closeModal(U.$('#holder'));
      this.board.ann = { arrows: [], marks: {} };
      this.setSnap(C2Match.snapshot(M, Date.now()));
      this.maybeBot();
    }

    resign(silent) {
      if (this.snap.over) return;
      if (!silent && !confirm('Are you sure you want to resign?')) return;
      if (this.online) { Net.send({ type: 'resign' }); return; }
      C2Match.resign(this.M, this.mySeat, Date.now());
      if (this.kind !== 'classic' && !this.M.over) { // let the bots finish it
        while (!this.M.over) { const mv = C2AI.bestMoveMulti(this.M.s, 1); if (!mv) break; C2Match.play(this.M, mv, Date.now()); }
      }
      this.setSnap(C2Match.snapshot(this.M, Date.now()));
    }

    gameOver() {
      const o = this.snap.over, me = this.mySeat;
      if (!this.online && !this.saved && !this.hot) { // offline games vs bots go into your game history when you're logged in
        this.saved = true;
        U.saveBotGame({ kind: this.kind, result: o.result || (o.winner >= 0 ? this.snap.seats[o.winner].name + ' won' : 'Draw'), reason: o.reason,
          players: this.snap.seats.map((x, i) => ({ name: x.name, me: i === me, place: o.winner < 0 ? 1 : (o.winner === i ? 1 : 2) })),
          moves: this.snap.moves.map(m => ({ f: m.f, t: m.t, promo: m.promo || null })), sans: this.snap.sans, start: this.snap.start || null });
      }
      Sound.play('end');
      if (this.talk) this.talk.over(o);
      let title;
      if (o.winner === me && !this.hot) title = 'You Won!';
      else if (o.winner < 0) title = 'Draw';
      else title = this.kind === 'classic' ? (o.winner === 0 ? 'White' : 'Black') + ' Won' : U.esc(this.snap.seats[o.winner].name) + ' Wins';
      const btns = [];
      if (!this.online) btns.push({ label: 'Rematch', cls: 'green sm', fn: () => this.scr.startLocal(Object.assign({}, this.cfg, this.kind === 'classic' ? { color: this.mySeat === 0 ? 'b' : 'w' } : {})) });
      btns.push({ label: 'New Game', cls: this.online ? 'green sm' : '', fn: () => this.scr.showSetup(this.online ? 'online' : this.cfg && this.cfg.coach ? 'coach' : 'bots') });
      btns.push({ label: 'Game Review', fn: () => { const b = U.$('#reviewBox'); if (b) b.scrollIntoView({ behavior: 'smooth' }); } });
      const gambit = this.kind === 'classic' && !this.snap.start ? C2Open.gambitMate(this.snap.sans, o) : null; // e.g. "by checkmate (9-Bit Gambit)"
      U.modal(U.$('#holder'), { title, sub: 'by ' + o.reason + (gambit ? ' (' + gambit + ')' : ''), buttons: btns });
    }
  }

  // ======================================================================
  class TurnScreen {
    constructor(main, kind, tab) {
      this.kind = kind; this.main = main; this.botLvl = 3; this.color = 'w'; this.str = 2;
      this.coachElo = +localStorage.getItem('c2coachElo') || 1200; this.coachMode = localStorage.getItem('c2coachMode') || 'normal';
      if (tab === 'coach' || tab === 'online' || tab === 'bots') this.tab = tab;
      main.innerHTML = U.layout('', kind !== 'classic' ? 'b3' : '');
      this.board = new BoardView(U.$('#board'), {});
      this.showSetup();
    }
    destroy() { if (this.game) this.game.destroy(); if (this.game && this.game.online && !this.game.snap.over) Net.send({ type: 'resign' }); Net.send({ type: 'cancel' }); }

    preview() {
      const s = C2.setupFor(this.kind);
      const pal = SEAT_COL[this.kind];
      this.board.h = {};
      this.board.set({ w: s.w, h: s.h, sq: s.sq, vd: s.vd, rot: 0, colorOf: p => pal[p.o], coords: this.kind === 'classic' });
      const names = ['You'].concat(s.players.slice(1).map(() => 'Opponent'));
      U.$('#pBot').className = 'pbar'; U.$('#pTop').className = 'pbar' + (this.kind !== 'classic' ? ' multi' : '');
      U.$('#pBot').innerHTML = '<div class="pl">' + U.avatar(pal[0]) + '<div class="pinfo"><div class="pn">' + U.esc(U.name()) + '</div></div></div>';
      U.$('#pTop').innerHTML = names.slice(1).map((n, i) => '<div class="pl">' + U.avatar(pal[i + 1], 'K', this.kind !== 'classic' ? 34 : 40) + '<div class="pinfo"><div class="pn">' + n + '</div></div></div>').join('');
    }

    showSetup(tab) {
      if (this.game) { this.game.destroy(); this.game = null; }
      U.closeModal(U.$('#holder'));
      this.tab = tab || this.tab || 'bots';
      this.preview();
      const panel = U.$('#panel');
      const title = this.kind === 'classic' ? U.pc('K', P.classic[0], 30) + 'Play Chess2' : U.pc(this.kind === 'four' ? 'W' : 'N', SEAT_COL[this.kind][0], 30) + 'Chess2 ' + MODE_NAME[this.kind];
      const tabs = [['bots', '🤖 Bots']].concat(this.kind === 'classic' ? [['coach', '🐱 Coach']] : []).concat([['online', '🌐 Online']]);
      panel.innerHTML = '<div class="ph">' + title + '</div><div class="tabs">' + tabs.map(([k, l]) => '<div class="tab' + (this.tab === k ? ' on' : '') + '" data-t="' + k + '">' + l + '</div>').join('') + '</div><div class="pbody" id="setup"></div>';
      panel.onclick = e => { const t = e.target.closest('[data-t]'); if (t) this.showSetup(t.dataset.t); };
      const body = U.$('#setup');
      if (this.tab === 'online') {
        this.flow = new OnlineFlow(this.kind, body, msg => this.startOnline(msg));
        this.flow.render();
        if (this.kind !== 'classic') body.insertAdjacentHTML('afterbegin', Net.ok ? '<div class="muted">' + (this.kind === 'four' ? 'Four' : 'Three') + ' players, one board. ' + ORDER[this.kind].replace('Red moves first, then', 'Red moves, then') + ' Get checkmated or lose your king and you are out — last king standing wins. Empty seats are filled by bots.</div>' : '');
        return;
      }
      this.flow = null;
      if (this.tab === 'coach' && this.kind === 'classic') return this.coachSetup(body);
      if (this.kind === 'classic') {
        body.innerHTML = '<div class="botlist">' + C2AI.BOTS.map(b => '<div class="botc' + (b.id === this.botLvl ? ' on' : '') + '" data-b="' + b.id + '">' + Coach.botAvatar(b, 44) +
          '<div><div class="bn">' + b.name + ' <span class="muted">' + b.rating + '</span></div><div class="bd">' + b.desc + '</div></div></div>').join('') + '</div>' +
          '<div class="lbl">I play as</div><div class="grid3">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(([k, l]) => '<button class="chip' + (this.color === k ? ' on' : '') + '" data-c="' + k + '">' + l + '</button>').join('') + '</div>' +
          '<button class="btn green wide" data-go="1">Play</button>';
      } else {
        const nb = this.kind === 'four' ? 3 : 2;
        body.innerHTML = '<div class="muted">You (Red) face ' + (nb === 3 ? 'three' : 'two') + ' bot kingdoms on a 16×16 cross-shaped board. Checkmate a rival or capture their king to knock them out. Points are earned for every capture.</div>' +
          '<div class="lbl">Bot strength</div><div class="grid3">' + [[1, 'Easy'], [2, 'Medium'], [3, 'Hard']].map(([k, l]) => '<button class="chip' + (this.str === k ? ' on' : '') + '" data-s="' + k + '">' + l + '</button>').join('') + '</div>' +
          '<button class="btn green wide" data-go="1">Play vs ' + nb + ' Bots</button>';
      }
      body.onclick = e => {
        const b = e.target.closest('[data-b]'); if (b) { this.botLvl = +b.dataset.b; this.showSetup(); return; }
        const c = e.target.closest('[data-c]'); if (c) { this.color = c.dataset.c; this.showSetup(); return; }
        const s = e.target.closest('[data-s]'); if (s) { this.str = +s.dataset.s; this.showSetup(); return; }
        if (e.target.closest('[data-go]')) this.startLocal(this.kind === 'classic' ? { bot: this.botLvl, color: this.color } : { str: this.str });
      };
    }

    // Coach games: Knittens at any rating, Normal (steady, explains, takebacks) or Challenge (a bit stronger, faster, no takebacks)
    coachSetup(body) {
      const MODES = { normal: 'A normally-paced game. Knittens plays steadily around her rating and talks about your captures, mistakes, misses and sacrifices — and lets you take back a bad move.',
        challenge: 'A harder, faster game. Knittens plays a bit above her rating to push you, with no takebacks.' };
      body.innerHTML = '<div class="coachhero">' + Coach.knitAvatar(88) + '<div><b>Coach Knittens</b><div class="muted">Your personal Chess2 coach. She plays at the strength you pick, explains your moves as you go, and talks to you out loud.</div></div></div>' +
        '<div class="lbl">Coach rating <b id="celo" class="celo">' + this.coachElo + '</b></div>' +
        '<input type="range" class="crange" id="crange" min="100" max="3200" step="50" value="' + this.coachElo + '">' +
        '<div class="crl muted"><span>100</span><span>Beginner</span><span>Club</span><span>Master</span><span>3200</span></div>' +
        '<div class="lbl">Setting</div><div class="grid2">' + [['normal', '😺 Normal'], ['challenge', '🔥 Challenge']].map(([k, l]) => '<button class="chip' + (this.coachMode === k ? ' on' : '') + '" data-m="' + k + '">' + l + '</button>').join('') + '</div>' +
        '<div class="muted">' + MODES[this.coachMode] + '</div>' +
        '<div class="lbl">I play as</div><div class="grid3">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(([k, l]) => '<button class="chip' + (this.color === k ? ' on' : '') + '" data-c="' + k + '">' + l + '</button>').join('') + '</div>' +
        (Coach.Voice.ok() ? '<button class="chip wide" data-v="1">' + (Coach.Voice.on ? '🔊 Knittens\' voice: On' : '🔇 Knittens\' voice: Off') + '</button>' : '') +
        '<button class="btn green wide" data-go="1">Play with Coach Knittens</button>';
      const r = U.$('#crange');
      r.oninput = () => { this.coachElo = +r.value; U.$('#celo').textContent = r.value; localStorage.setItem('c2coachElo', r.value); };
      body.onclick = e => {
        const m = e.target.closest('[data-m]'); if (m) { this.coachMode = m.dataset.m; localStorage.setItem('c2coachMode', this.coachMode); this.showSetup(); return; }
        const c = e.target.closest('[data-c]'); if (c) { this.color = c.dataset.c; this.showSetup(); return; }
        if (e.target.closest('[data-v]')) { Coach.Voice.set(!Coach.Voice.on); if (Coach.Voice.on) Coach.Voice.say('Meow! Hi there.'); this.showSetup(); return; }
        if (e.target.closest('[data-go]')) this.startLocal({ coach: { elo: this.coachElo, mode: this.coachMode }, color: this.color });
      };
    }

    startLocal(cfg) {
      if (this.game) this.game.destroy();
      U.closeModal(U.$('#holder'));
      let seats, me;
      if (this.kind === 'classic') {
        const bot = cfg.coach ? { name: 'Knittens', id: 6, rating: cfg.coach.elo } : C2AI.BOTS.find(b => b.id === cfg.bot);
        me = cfg.color === 'r' ? (Math.random() < 0.5 ? 0 : 1) : cfg.color === 'b' ? 1 : 0;
        seats = [null, null];
        seats[me] = { name: U.name(), bot: 0, user: Acc.me ? Acc.me.name : null, av: Acc.me ? Acc.me.av : 0 };
        seats[1 - me] = { name: bot.name, bot: bot.id, rating: bot.rating };
      } else {
        me = 0;
        const names = ['Baron Tenfold', 'Lady Rookwell', 'Castellan', 'Old Grimm'].sort(() => Math.random() - 0.5);
        seats = [{ name: U.name(), bot: 0, user: Acc.me ? Acc.me.name : null, av: Acc.me ? Acc.me.av : 0 }];
        for (let i = 0; i < (this.kind === 'four' ? 3 : 2); i++) seats.push({ name: names[i], bot: cfg.str });
      }
      const M = C2Match.create(this.kind, seats, null);
      this.game = new TurnGame(this, { kind: this.kind, online: false, mySeat: me, M, cfg, title: cfg.coach ? 'Coach Knittens · ' + cfg.coach.elo + ' · ' + (cfg.coach.mode === 'challenge' ? 'Challenge' : 'Normal') : undefined });
    }

    startOnline(msg) {
      if (this.game) this.game.destroy();
      this.pendingSeat = msg.seat; this.game = null;
    }

    onNet(msg) {
      if (msg.type === 'state' && msg.snap.kind === this.kind) {
        if (!this.game || !this.game.online) {
          if (this.pendingSeat == null) return;
          this.game = new TurnGame(this, { kind: this.kind, online: true, mySeat: this.pendingSeat, cfg: null });
          this.pendingSeat = null;
        }
        this.game.setSnap(msg.snap); return;
      }
      if (msg.type === 'chat' && this.game) { this.game.chat(msg.from, msg.text); return; }
      if (this.game && this.game.online) {
        if (msg.type === 'error') U.toast(msg.msg);
        if (msg.type === 'disconnected') U.toast('Disconnected from server');
        return;
      }
      if (this.flow) this.flow.onNet(msg);
    }
  }

  window.TurnGame = TurnGame;
  Screens.classic = (main, arg) => new TurnScreen(main, 'classic', arg);
  Screens.coach = main => new TurnScreen(main, 'classic', 'coach');
  Screens.three = main => new TurnScreen(main, 'three');
  Screens.four = main => new TurnScreen(main, 'four');
})();
