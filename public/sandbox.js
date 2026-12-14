/* Chess2 Sandbox: Playground (play both sides), the Sandbox position editor, and Sandbox 1v1 (bots or friends from your position). */
(function () {
  'use strict';
  const P = U.P;
  const KEY = 'c2sandbox';
  const START = C2.encodePos(C2.classicSetup());
  const TYPES = ['K', 'Q', 'R', 'B', 'N', 'P', 'T', 'W'];
  const TABS = [['play', '🎮 Playground'], ['edit', '✏️ Sandbox'], ['vs', '⚔️ Sandbox 1v1']];
  const SIDE = ['White', 'Black'];

  class SandboxScreen {
    constructor(main, arg) {
      this.main = main;
      this.tab = TABS.some(t => t[0] === arg) ? arg : 'edit';
      this.code = localStorage.getItem(KEY) || START;
      if (!C2.decodePos(this.code)) this.code = START;
      this.tool = 'hand'; this.sel = null; this.flipEd = false;
      this.from = 'std'; this.autoFlip = false;          // Playground options
      this.vsMode = 'bot'; this.botLvl = 3; this.color = 'w'; // Sandbox 1v1 options
      main.innerHTML = U.layout('', '');
      this.board = new BoardView(U.$('#board'), {});
      this.showSetup();
    }

    destroy() {
      if (this.game) { if (this.game.online && !this.game.snap.over) Net.send({ type: 'resign' }); this.game.destroy(); }
      Net.send({ type: 'cancel' });
    }

    pos() { return C2.decodePos(this.code) || C2.decodePos(START); }
    setPos(s) { this.code = C2.encodePos(s); localStorage.setItem(KEY, this.code); }
    problem() { return C2.posProblem(this.pos()); }

    // ---------------- setup screens ----------------
    showSetup(tab) {
      if (this.game) { if (this.game.online && !this.game.snap.over) Net.send({ type: 'resign' }); this.game.destroy(); this.game = null; }
      U.closeModal(U.$('#holder'));
      if (tab === 'online') { this.tab = 'vs'; this.vsMode = 'player'; } else if (TABS.some(t => t[0] === tab)) this.tab = tab;
      if (location.hash !== '#sandbox/' + this.tab) history.replaceState(null, '', '#sandbox/' + this.tab);
      this.sel = null; this.flow = null;
      const panel = U.$('#panel');
      panel.innerHTML = '<div class="ph">' + U.pc('T', P.classic[0], 30) + 'Chess2 Sandbox</div>' +
        '<div class="tabs sbtabs">' + TABS.map(([k, l]) => '<div class="tab' + (this.tab === k ? ' on' : '') + '" data-tab="' + k + '">' + l + '</div>').join('') + '</div>' +
        '<div class="pbody" id="setup"></div>';
      panel.onclick = e => { const t = e.target.closest('[data-tab]'); if (t) this.showSetup(t.dataset.tab); };
      if (this.tab === 'edit') this.renderEditor(); else if (this.tab === 'play') this.renderPlaySetup(); else this.renderVsSetup();
    }

    bars(s) {
      const bottom = this.tab === 'edit' && this.flipEd ? 1 : 0;
      const bar = o => '<div class="pl' + (s.turn === o ? ' turn' : '') + '">' + U.avatar(P.classic[o], 'K', 40) + '<div class="pinfo"><div class="pn">' + SIDE[o] +
        (s.turn === o ? ' <small>to move</small>' : '') + '</div></div></div>';
      U.$('#pBot').className = 'pbar'; U.$('#pTop').className = 'pbar';
      U.$('#pBot').innerHTML = bar(bottom); U.$('#pTop').innerHTML = bar(1 - bottom);
    }

    previewBoard(s) {
      this.board.h = {};
      this.board.set({ w: 10, h: 10, sq: s.sq, vd: s.vd, rot: 0, colorOf: p => P.classic[p.o], coords: true });
      this.bars(s);
    }

    status(s) {
      const bad = C2.posProblem(s);
      return bad ? '<div class="warn">⚠ ' + U.esc(bad) + '</div>' : '<div class="okmsg">✓ Legal position — ' + SIDE[s.turn] + ' to move.</div>';
    }

    // ---------------- ✏️ Sandbox editor ----------------
    renderEditor() {
      this.drawEditorBoard();
      const s = this.pos(), body = U.$('#setup');
      const toolBtn = (id, inner, title) => '<button class="tool' + (this.tool === id ? ' on' : '') + '" data-tool="' + id + '" title="' + title + '">' + inner + '</button>';
      body.innerHTML =
        '<div class="muted">Pick a piece, then click squares to place it. Drag pieces anywhere to move them. <b>Right-click</b> a piece, or drag it off the board, to remove it.</div>' +
        '<div class="sbpal">' +
          [0, 1].map(o => TYPES.map(t => toolBtn(o + t, U.pc(t, P.classic[o], 30), SIDE[o] + ' ' + C2.NAMES[t])).join('')).join('') +
        '</div>' +
        '<div class="grid2">' + toolBtn('hand', '✋ Move', 'Drag pieces around') + toolBtn('erase', '🗑 Erase', 'Click pieces to remove them') + '</div>' +
        '<div class="lbl">Side to move</div><div class="grid2">' + [0, 1].map(o => '<button class="chip' + (s.turn === o ? ' on' : '') + '" data-turn="' + o + '">' + SIDE[o] + '</button>').join('') + '</div>' +
        '<div class="grid3"><button class="btn sm" data-ed="start">Start position</button><button class="btn sm" data-ed="clear">Clear board</button><button class="btn sm" data-ed="flip">⇅ Flip</button></div>' +
        '<div class="lbl">Position code</div><div class="row joinrow codebox"><input id="posCode" spellcheck="false" value="' + U.esc(this.code) + '"><button class="btn" data-ed="load">Load</button><button class="btn" data-ed="copy">Copy</button></div>' +
        '<div id="posStatus">' + this.status(s) + '</div>' +
        '<button class="btn green wide" data-ed="play">🎮 Play it in the Playground</button>' +
        '<button class="btn wide" data-ed="vs">⚔️ Play it vs a bot or a friend</button>';
      body.onclick = e => {
        const tl = e.target.closest('[data-tool]'); if (tl) { this.tool = tl.dataset.tool; this.sel = null; this.renderEditor(); return; }
        const tu = e.target.closest('[data-turn]'); if (tu) { const p = this.pos(); p.turn = +tu.dataset.turn; this.setPos(p); this.renderEditor(); return; }
        const b = e.target.closest('[data-ed]'); if (!b) return;
        const a = b.dataset.ed;
        if (a === 'start') { this.code = START; localStorage.setItem(KEY, START); }
        if (a === 'clear') { // keep the two kings so the position stays playable
          const p = this.pos(), kings = p.sq.map((q, i) => q && q.t === 'K' ? [i, q] : null).filter(Boolean);
          p.sq = p.sq.map(() => null); kings.forEach(([i, q]) => { p.sq[i] = q; }); this.setPos(p);
        }
        if (a === 'flip') this.flipEd = !this.flipEd;
        if (a === 'load') {
          const v = U.$('#posCode').value.trim(), p = C2.decodePos(v);
          if (!p) { U.toast('That position code can\'t be read.'); return; }
          this.setPos(p); U.toast('Position loaded');
        }
        if (a === 'copy') {
          const inp = U.$('#posCode'); inp.select();
          (navigator.clipboard ? navigator.clipboard.writeText(this.code) : Promise.reject()).then(() => U.toast('Position code copied'), () => { document.execCommand('copy'); U.toast('Position code copied'); });
          return;
        }
        if (a === 'play') { const bad = this.problem(); if (bad) { U.toast(bad); return; } this.from = 'sand'; this.tab = 'play'; this.startPlay(); return; }
        if (a === 'vs') { this.showSetup('vs'); return; }
        this.renderEditor();
      };
    }

    // redraw just the board (and the status line) while editing
    drawEditorBoard() {
      const s = this.pos();
      const edit = fn => { const p = this.pos(); fn(p); this.setPos(p); this.sel = null; this.drawEditorBoard(); this.refreshStatus(); };
      this.board.h = {
        onSelect: i => { this.sel = i; this.drawEditorBoard(); },
        onMove: (f, t) => edit(p => { const pc = p.sq[f]; p.sq[f] = null; if (t >= 0 && pc) p.sq[t] = pc; Sound.play(t < 0 ? 'cap' : 'move'); }),
        onRight: i => { if (this.pos().sq[i]) edit(p => { p.sq[i] = null; Sound.play('cap'); }); },
        onTap: i => {
          if (this.tool === 'hand') { if (this.sel != null) { this.sel = null; this.drawEditorBoard(); } return; }
          if (this.tool === 'erase') { if (this.pos().sq[i]) edit(p => { p.sq[i] = null; Sound.play('cap'); }); return; }
          const o = +this.tool[0], t = this.tool[1];
          edit(p => {
            const q = p.sq[i];
            if (q && q.o === o && q.t === t) { p.sq[i] = null; Sound.play('cap'); return; } // click again to remove
            if (t === 'K') p.sq.forEach((x, j) => { if (x && x.t === 'K' && x.o === o) p.sq[j] = null; }); // only one king per side: it moves here
            p.sq[i] = { t, o, mv: true }; Sound.play('move');
          });
        }
      };
      this.board.set({ w: 10, h: 10, sq: s.sq, vd: s.vd, rot: this.flipEd ? 2 : 0, colorOf: p => P.classic[p.o], sel: this.sel, coords: true, free: true,
        pickable: i => this.tool === 'hand' && !!s.sq[i] });
      this.bars(s);
    }
    refreshStatus() {
      const st = U.$('#posStatus'); if (st) st.innerHTML = this.status(this.pos());
      const inp = U.$('#posCode'); if (inp) inp.value = this.code;
    }

    // ---------------- 🎮 Playground ----------------
    renderPlaySetup() {
      const s = this.from === 'sand' ? this.pos() : C2.classicSetup();
      this.previewBoard(s);
      const body = U.$('#setup');
      body.innerHTML = '<div class="muted">Play both sides yourself — move whichever army is to move. Every move still gets rated, with the eval bar and a full Game Review at the end. Use <b>Undo</b> to take moves back.</div>' +
        '<div class="lbl">Start from</div><div class="grid2"><button class="chip' + (this.from === 'std' ? ' on' : '') + '" data-from="std">Standard start</button><button class="chip' + (this.from === 'sand' ? ' on' : '') + '" data-from="sand">My Sandbox position</button></div>' +
        (this.from === 'sand' ? this.status(s) : '') +
        '<div class="lbl">Flip the board after each move</div><div class="grid2"><button class="chip' + (!this.autoFlip ? ' on' : '') + '" data-af="0">Off</button><button class="chip' + (this.autoFlip ? ' on' : '') + '" data-af="1">On</button></div>' +
        '<button class="btn green wide" data-go="1">Start Playground</button>';
      body.onclick = e => {
        const f = e.target.closest('[data-from]'); if (f) { this.from = f.dataset.from; this.renderPlaySetup(); return; }
        const a = e.target.closest('[data-af]'); if (a) { this.autoFlip = a.dataset.af === '1'; this.renderPlaySetup(); return; }
        if (e.target.closest('[data-go]')) this.startPlay();
      };
    }

    startPlay() {
      if (this.from === 'sand') { const bad = this.problem(); if (bad) { U.toast(bad); this.showSetup('play'); return; } }
      if (this.game) this.game.destroy();
      U.closeModal(U.$('#holder'));
      if (location.hash !== '#sandbox/play') history.replaceState(null, '', '#sandbox/play');
      this.tab = 'play';
      const me = { bot: 0, user: Acc.me ? Acc.me.name : null, av: Acc.me ? Acc.me.av : 0 };
      const seats = [Object.assign({ name: 'White' }, me), Object.assign({ name: 'Black' }, me)];
      const M = C2Match.create('classic', seats, null, this.from === 'sand' ? this.code : undefined);
      this.game = new TurnGame(this, { kind: 'classic', online: false, mySeat: M.s.turn, M, cfg: { mode: 'play' }, hot: true, autoFlip: this.autoFlip, title: 'Playground' });
    }

    // ---------------- ⚔️ Sandbox 1v1 ----------------
    renderVsSetup() {
      const s = this.pos();
      this.previewBoard(s);
      const body = U.$('#setup'), bad = C2.posProblem(s);
      let h = '<div class="muted">Play your Sandbox position against a bot, or host a private game and send a friend the code. These games are not rated.</div>' + this.status(s);
      if (bad) {
        h += '<button class="btn green wide" data-tab2="edit">✏️ Fix it in the Sandbox editor</button>';
      } else {
        h += '<div class="grid2"><button class="chip' + (this.vsMode === 'bot' ? ' on' : '') + '" data-vs="bot">🤖 vs Bot</button><button class="chip' + (this.vsMode === 'player' ? ' on' : '') + '" data-vs="player">🌐 vs Player</button></div>';
        if (this.vsMode === 'bot') {
          h += '<div class="botlist">' + C2AI.BOTS.map(b => '<div class="botc' + (b.id === this.botLvl ? ' on' : '') + '" data-b="' + b.id + '">' + U.avatar(P.classic[1], ['P', 'N', 'T', 'W', 'Q'][b.id - 1], 44) +
            '<div><div class="bn">' + b.name + ' <span class="muted">' + b.rating + '</span></div><div class="bd">' + b.desc + '</div></div></div>').join('') + '</div>' +
            '<div class="lbl">I play as</div><div class="grid3">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(([k, l]) => '<button class="chip' + (this.color === k ? ' on' : '') + '" data-c="' + k + '">' + l + '</button>').join('') + '</div>' +
            '<button class="btn green wide" data-go="1">Play</button>';
        } else h += '<div id="vsflow"></div>';
      }
      body.innerHTML = h;
      if (!bad && this.vsMode === 'player') {
        this.flow = new OnlineFlow('classic', U.$('#vsflow'), msg => this.startOnline(msg));
        this.flow.privOnly = true; this.flow.pos = () => this.code;
        this.flow.render();
      } else this.flow = null;
      body.onclick = e => {
        if (e.target.closest('#vsflow')) return; // the lobby handles its own clicks
        const t2 = e.target.closest('[data-tab2]'); if (t2) { this.showSetup(t2.dataset.tab2); return; }
        const v = e.target.closest('[data-vs]'); if (v) { if (this.vsMode === 'player' && v.dataset.vs !== 'player') Net.send({ type: 'cancel' }); this.vsMode = v.dataset.vs; this.renderVsSetup(); return; }
        const b = e.target.closest('[data-b]'); if (b) { this.botLvl = +b.dataset.b; this.renderVsSetup(); return; }
        const c = e.target.closest('[data-c]'); if (c) { this.color = c.dataset.c; this.renderVsSetup(); return; }
        if (e.target.closest('[data-go]')) this.startBot({ mode: 'bot', bot: this.botLvl, color: this.color });
      };
    }

    startBot(cfg) {
      const bad = this.problem(); if (bad) { U.toast(bad); this.showSetup('vs'); return; }
      if (this.game) this.game.destroy();
      U.closeModal(U.$('#holder'));
      this.tab = 'vs';
      const bot = C2AI.BOTS.find(b => b.id === cfg.bot) || C2AI.BOTS[2];
      const me = cfg.color === 'r' ? (Math.random() < 0.5 ? 0 : 1) : cfg.color === 'b' ? 1 : 0;
      const seats = [null, null];
      seats[me] = { name: U.name(), bot: 0, user: Acc.me ? Acc.me.name : null, av: Acc.me ? Acc.me.av : 0 };
      seats[1 - me] = { name: bot.name, bot: bot.id, rating: bot.rating };
      const M = C2Match.create('classic', seats, null, this.code);
      this.game = new TurnGame(this, { kind: 'classic', online: false, mySeat: me, M, cfg, title: 'Sandbox vs ' + U.esc(bot.name) });
    }

    // rematch / play again from the game-over window
    startLocal(cfg) { if (cfg && cfg.mode === 'play') this.startPlay(); else this.startBot(cfg || { mode: 'bot', bot: this.botLvl, color: this.color }); }

    startOnline(msg) {
      if (this.game) this.game.destroy();
      this.pendingSeat = msg.seat; this.game = null;
    }

    onNet(msg) {
      if (msg.type === 'state' && msg.snap.kind === 'classic') {
        if (!this.game || !this.game.online) {
          if (this.pendingSeat == null) return;
          this.game = new TurnGame(this, { kind: 'classic', online: true, mySeat: this.pendingSeat, cfg: null, title: 'Sandbox 1v1' });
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
      if (this.flow) { this.flow.onNet(msg); return; }
      if (msg.type === 'error') U.toast(msg.msg);
    }
  }

  Screens.sandbox = (main, arg) => new SandboxScreen(main, arg);
})();
