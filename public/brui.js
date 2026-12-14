/* Chess2 Battle Royale screen: offline practice vs bots, or online lobbies. */
(function () {
  'use strict';
  const P = U.P;

  class BRScreen {
    constructor(main) {
      this.main = main; this.nBots = 5; this.tab = 'bots';
      main.innerHTML = U.layout('');
      this.pre = new Map(); // premoves: piece square -> queued move, fired when that piece's cooldown ends
      this.board = new BoardView(U.$('#board'), { onSelect: i => { this.sel = i; this.render(); }, onMove: (f, t, d) => this.move(f, t, d), onCancelPre: () => this.cancelPre() });
      this.keyH = e => { if (e.key === 'Escape' && this.cancelPre()) e.preventDefault(); }; window.addEventListener('keydown', this.keyH);
      this.showAna = localStorage.getItem('c2ana') !== '0';
      this.setup();
    }
    destroy() { window.removeEventListener('keydown', this.keyH); C2Review.UI.unmountBar(); clearInterval(this.loop); if (this.online && this.s && this.s.phase !== 'over') Net.send({ type: 'resign' }); Net.send({ type: 'cancel' }); }

    setup(tab) {
      clearInterval(this.loop); this.s = null; this.online = false; this.seat = 0; this.pre.clear();
      U.closeModal(U.$('#holder'));
      C2Review.UI.unmountBar();
      this.tab = tab || this.tab;
      const demo = C2BR.create(Array.from({ length: 6 }, (_, i) => ({ name: 'P' + i, bot: true })));
      this.board.set({ w: demo.w, h: demo.h, sq: demo.sq, vd: demo.vd, colorOf: p => P.br[p.o], overlay: i => demo.crates.includes(i) ? '<div class="crate"></div>' : '' });
      U.$('#pTop').innerHTML = ''; U.$('#pBot').innerHTML = '<div class="pl">' + U.avatar(P.br[0]) + '<div class="pinfo"><div class="pn">' + U.esc(U.name()) + '</div><div class="caps">Last king standing wins</div></div></div>';
      const panel = U.$('#panel');
      panel.innerHTML = '<div class="ph">' + U.pc('W', P.br[4], 30) + 'Battle Royale</div><div class="tabs"><div class="tab' + (this.tab === 'bots' ? ' on' : '') + '" data-t="bots">🤖 Practice</div><div class="tab' + (this.tab === 'online' ? ' on' : '') + '" data-t="online">🌐 Online</div></div><div class="pbody" id="setup"></div>';
      panel.onclick = e => { const t = e.target.closest('[data-t]'); if (t) this.setup(t.dataset.t); };
      const body = U.$('#setup');
      const rules = '<div class="box" style="font-size:13px;color:var(--txt2)"><b style="color:#fff">Real-time chess. No turns.</b><br>Move any piece whose cooldown has finished. ' +
        'Grab <b style="color:#f4c542">loot crates</b> to upgrade pieces. The <b style="color:#b27cff">storm</b> closes in — pieces caught outside are destroyed. Lose your king and you are out.</div>';
      if (this.tab === 'online') {
        body.innerHTML = rules + '<div id="flow" style="display:flex;flex-direction:column;gap:12px"></div>';
        this.flow = new OnlineFlow('br', U.$('#flow'), msg => { this.online = true; this.seat = msg.seat; this.waiting = true; Sound.play('notify'); });
        this.flow.render();
        return;
      }
      this.flow = null;
      body.innerHTML = rules + '<div class="lbl">Opponents</div><div class="grid3">' + [3, 5, 7].map(n => '<button class="chip' + (this.nBots === n ? ' on' : '') + '" data-n="' + n + '">' + n + ' bots</button>').join('') + '</div><button class="btn green wide" data-go="1">Drop In</button>';
      body.onclick = e => {
        const n = e.target.closest('[data-n]'); if (n) { this.nBots = +n.dataset.n; this.setup(); return; }
        if (e.target.closest('[data-go]')) this.startLocal();
      };
    }

    startLocal() {
      const names = ['Knightshade', 'Queen Decima', 'Sir Pawnsalot', 'Bishop Ambrose', 'Lady Rookwell', 'Old Grimm', 'Castellan', 'Baron Tenfold'].sort(() => Math.random() - .5);
      const entries = [{ name: U.name(), bot: false, user: Acc.me ? Acc.me.name : null, av: Acc.me ? Acc.me.av : 0 }].concat(names.slice(0, this.nBots).map(n => ({ name: n, bot: true })));
      this.s = C2BR.create(entries); this.seat = 0; this.online = false; this.sel = null; this.recvAt = performance.now();
      this.gamePanel();
      let lastT = performance.now();
      this.loop = setInterval(() => {
        const now = performance.now(), dt = Math.min(250, now - lastT); lastT = now;
        const before = this.s.last.length ? this.s.last[this.s.last.length - 1] : null;
        C2BR.tick(this.s, dt); this.recvAt = now;
        this.afterUpdate(before);
      }, 100);
      this.afterUpdate(null);
    }

    gamePanel() {
      this.rater = new C2Review.LiveRater(); this.rate = null; this.barAt = 0; this.pre.clear();
      C2Review.UI.mountBar(); C2Review.UI.show(this.showAna);
      const panel = U.$('#panel');
      panel.innerHTML = '<div class="ph">' + U.pc('W', P.br[4], 30) + 'Battle Royale</div><div class="pbody">' +
        '<div class="storm-timer" id="storm"></div><div class="lbl">Players</div><div class="plist" id="plist"></div><div class="lbl">Your moves</div><div class="ratepanel" id="ratep"></div><div class="lbl">Feed</div><div class="feed" id="feed"></div></div>' +
        '<div class="actions"><button class="btn" data-a="leave">⚑ Leave</button><button class="btn" data-a="ana">📊 Analysis: ' + (this.showAna ? 'On' : 'Off') + '</button></div>' +
        (this.online ? '<div class="chat" style="height:120px"><div class="chatlog" id="chatlog"></div><input id="chatIn" placeholder="Say something…" maxlength="200"></div>' : '');
      panel.onclick = e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'ana') { this.showAna = !this.showAna; localStorage.setItem('c2ana', this.showAna ? '1' : '0'); a.textContent = '📊 Analysis: ' + (this.showAna ? 'On' : 'Off'); C2Review.UI.show(this.showAna); this.barAt = 0; this.render(); this.side(); return; }
        if (a.dataset.a === 'leave') {
          if (this.s && this.s.phase !== 'over' && this.s.players[this.seat].alive && !confirm('Leave the battle?')) return;
          if (this.online) { Net.send({ type: 'resign' }); Net.send({ type: 'cancel' }); }
          this.setup();
        }
      };
      const ci = U.$('#chatIn');
      if (ci) ci.onkeydown = e => { if (e.key === 'Enter' && ci.value.trim()) { Net.send({ type: 'chat', text: ci.value }); ci.value = ''; } };
    }

    afterUpdate(beforeLast) {
      const s = this.s; if (!s) return;
      this.firePre();
      const nl = s.last.length ? s.last[s.last.length - 1] : null;
      let anim = null;
      if (nl && nl !== beforeLast && (!beforeLast || nl.at !== beforeLast.at || nl.t !== beforeLast.t)) {
        if (nl.o !== this.seat || !this.dragged) anim = { f: nl.f, t: nl.t };
        this.dragged = false;
        if (nl.at > s.t - 300) Sound.play(nl.cap ? 'cap' : nl.o === this.seat ? 'move' : 'opp');
      }
      this.render(anim);
      this.side();
      if (s.phase === 'over' && !this.shownOver) { this.shownOver = true; this.over(); }
      if (s.phase !== 'over') this.shownOver = false;
    }

    nowT() { return this.s.t + (this.s.phase === 'play' ? Math.min(200, performance.now() - this.recvAt) : 0); }

    render(anim) {
      const s = this.s; if (!s) return;
      const me = this.seat, alive = s.players[me] && s.players[me].alive, t = this.nowT();
      if (this.sel != null && (!s.sq[this.sel] || s.sq[this.sel].o !== me)) this.sel = null;
      const targets = new Map();
      if (this.sel != null && alive) for (const m of C2.pieceMoves(s, this.sel, [])) targets.set(m.t, s.sq[m.t] ? 'cap' : 'move');
      const nz = C2BR.nextZone(s), w = s.w;
      const lastMine = s.last.filter(l => l.o === me).slice(-1)[0];
      const marks = {}; const k = s.kings[me]; if (k >= 0 && alive && C2.attacked(s, k, me)) marks[k] = 'check';
      for (const q of this.pre.values()) { marks[q.f] = 'pre'; marks[q.t] = 'pre'; }
      this.board.set({
        w: s.w, h: s.h, sq: s.sq, vd: s.vd, rot: 0, colorOf: p => P.br[p.o % 8], sel: this.sel, targets, anim,
        last: lastMine && t - lastMine.at < 1500 ? lastMine : null,
        extra: i => { const x = i % w, y = (i / w) | 0; return !C2BR.inRect(s.zone, x, y) ? 'storm' : !C2BR.inRect(nz, x, y) && s.phase === 'play' ? 'warn' : ''; },
        overlay: i => s.crates.includes(i) ? '<div class="crate"></div>' : '',
        cooldown: i => { const p = s.sq[i]; if (!p || p.o !== me || !p.rd) return 0; return Math.max(0, Math.min(1, (p.rd - t) / C2BR.CD[p.t])); },
        marks,
        pickable: i => alive && s.phase !== 'over' && s.sq[i] && s.sq[i].o === me
      });
      // badge on your last move for a few seconds, while that piece is still there
      const r = this.rate, showR = r && this.showAna && performance.now() - r.at < 3000 && s.sq[r.t] && s.sq[r.t].o === me;
      C2Review.UI.badge(this.board.el, showR ? r.t : null, r && r.cls);
      if (performance.now() - (this.barAt || 0) > 400) { this.barAt = performance.now(); C2Review.UI.barMulti(C2Review.shares(s, true), P.br.map((c, i) => P.br[i % 8]), me); }
    }

    side() {
      const s = this.s, me = this.seat;
      const st = U.$('#storm');
      if (st) {
        if (s.phase === 'countdown') st.innerHTML = '<small>BATTLE STARTS IN</small>' + Math.ceil((s.startAt - s.t) / 1000);
        else if (s.phase === 'over') st.innerHTML = '<small>BATTLE OVER</small>' + (s.winner >= 0 ? U.esc(s.players[s.winner].name) : '—');
        else if (s.t < s.startAt + C2BR.PEACE) st.innerHTML = '<small>PEACE — NO CAPTURES FOR</small>' + U.fmt(s.startAt + C2BR.PEACE - s.t);
        else { const z = s.zone; st.innerHTML = '<small>' + (z.x1 - z.x0 <= 1 ? 'FINAL ZONE' : 'STORM SHRINKS IN') + '</small>' + (z.x1 - z.x0 <= 1 ? '⚔' : U.fmt(s.nextShrink - s.t)); }
      }
      const pl = U.$('#plist');
      if (pl) {
        const order = s.players.map((p, i) => i).sort((a, b) => (s.players[b].alive - s.players[a].alive) || (s.players[a].place - s.players[b].place));
        pl.innerHTML = order.map(i => {
          const p = s.players[i], n = s.sq.filter(q => q && q.o === i).length;
          return '<div class="prow' + (i === me ? ' me' : '') + (p.alive ? '' : ' dead') + '">' + U.avatarFor(p, P.br[i % 8], 'K', 26) + '<div><b>' + U.profileLink(p, U.esc(p.name)) + '</b><div class="muted">' +
            (p.alive ? n + ' pieces' : '#' + p.place) + ' · ' + p.kills + ' kills</div></div></div>';
        }).join('');
      }
      const rp = U.$('#ratep');
      if (rp && this.rater) { const key = this.rater.list.length + '|' + this.showAna; if (rp.dataset.k !== key) { rp.dataset.k = key; rp.innerHTML = this.showAna ? C2Review.UI.ratePanel(this.rater.summary(), this.rate) : '<span class="muted">Analysis is off</span>'; } }
      const fd = U.$('#feed'); if (fd) fd.innerHTML = s.feed.slice().reverse().map(f => '<div>' + U.esc(f.msg) + '</div>').join('');
      const alive = s.players.filter(p => p.alive).length, mine = s.players[me];
      U.$('#pTop').innerHTML = '<div class="pl"><div class="pinfo"><div class="pn">' + alive + ' players alive</div><div class="caps">' + (s.zone.x1 - s.zone.x0 + 1) + '×' + (s.zone.y1 - s.zone.y0 + 1) + ' safe zone</div></div></div>';
      U.$('#pBot').innerHTML = '<div class="pl' + (mine.alive ? '' : ' dead') + '">' + U.avatar(P.br[me % 8]) + '<div class="pinfo"><div class="pn">' + U.esc(mine.name) + '</div><div class="caps">' +
        (mine.alive ? s.sq.filter(q => q && q.o === me).length + ' pieces · ' + mine.kills + ' kills' : 'Eliminated — #' + mine.place + ' (spectating)') + '</div></div></div>';
    }

    move(f, t, dragged) {
      const s = this.s; if (!s || s.phase === 'over' || !s.players[this.seat].alive) return;
      const p = s.sq[f];
      if (!p || p.o !== this.seat || !C2.pieceMoves(s, f, []).some(m => m.t === t)) { this.sel = null; this.render(); return; }
      // piece still recharging (or the battle hasn't started): premove it, it goes the moment it's ready
      if (s.phase !== 'play' || p.rd > this.nowT()) { this.pre.set(f, { f, t }); this.sel = null; this.dragged = !!dragged; Sound.play('premove'); this.render(); return; }
      this.pre.delete(f);
      this.dragged = !!dragged; this.sel = null;
      const nt = this.nowT(), c = this.rater.rate(s, this.seat, { f, t }, { material: true, filter: (x, m) => !(x.sq[m.f].rd > nt) });
      if (c) { c.at = performance.now(); this.rate = c; }
      if (this.online) { Net.send({ type: 'brmove', f, t }); return; }
      const before = s.last[s.last.length - 1];
      if (C2BR.tryMove(s, this.seat, f, t)) this.afterUpdate(before);
    }

    cancelPre() { if (!this.pre.size) return false; this.pre.clear(); this.sel = null; this.render(); return true; }
    // play every queued premove whose piece has finished recharging
    firePre() {
      const s = this.s; if (!s || !this.pre.size) return;
      if (s.phase === 'over' || !s.players[this.seat].alive) { this.pre.clear(); return; }
      if (s.phase !== 'play') return;
      const now = this.nowT() - (this.online ? 60 : 0); // online: small margin so the server agrees it's ready
      for (const [f, q] of [...this.pre]) {
        const p = s.sq[f];
        if (!p || p.o !== this.seat) { this.pre.delete(f); continue; }  // piece was captured or moved
        if (p.rd > now) continue;
        this.pre.delete(f);
        if (!C2.pieceMoves(s, f, []).some(m => m.t === q.t)) { Sound.play('bad'); continue; }
        const c = this.rater.rate(s, this.seat, { f, t: q.t }, { material: true, filter: (x, m) => !(x.sq[m.f].rd > now) });
        if (c) { c.at = performance.now(); this.rate = c; }
        this.dragged = false;
        if (this.online) Net.send({ type: 'brmove', f, t: q.t });
        else if (!C2BR.tryMove(s, this.seat, f, q.t)) Sound.play('bad');
      }
    }

    over() {
      const s = this.s, me = s.players[this.seat];
      Sound.play('end');
      const win = s.winner === this.seat;
      if (!this.online) U.saveBotGame({ kind: 'br', result: s.winner >= 0 ? s.players[s.winner].name + ' won' : 'No winner', reason: '',
        players: s.players.map((p, i) => ({ name: p.name, me: i === this.seat, place: p.place || (s.winner === i ? 1 : s.players.length) })) });
      U.modal(U.$('#holder'), {
        title: win ? '#1 Champion!' : '#' + (me.place || '?') + ' Place', sub: win ? 'Last king standing with ' + me.kills + ' kills' : (s.winner >= 0 ? U.esc(s.players[s.winner].name) + ' won the battle' : 'Nobody survived the storm'),
        buttons: [{ label: this.online ? 'Back to Lobby' : 'Play Again', cls: 'green sm', fn: () => this.online ? this.setup('online') : this.startLocal() }, { label: 'Close', fn: () => {} }]
      });
    }

    onNet(msg) {
      if (msg.type === 'br') {
        if (!this.online) return;
        const first = !this.s || this.waiting;
        const before = this.s && this.s.last.length ? this.s.last[this.s.last.length - 1] : null;
        this.s = msg.s; this.recvAt = performance.now();
        if (first) { this.waiting = false; this.shownOver = false; this.gamePanel(); }
        this.afterUpdate(before);
        return;
      }
      if (msg.type === 'chat') { const log = U.$('#chatlog'); if (log) { const d = document.createElement('div'); d.innerHTML = '<b>' + U.esc(msg.from) + ':</b> ' + U.esc(msg.text); log.appendChild(d); log.scrollTop = 1e9; } return; }
      if (this.flow && !this.s) this.flow.onNet(msg);
      else if (msg.type === 'disconnected') U.toast('Disconnected from server');
    }
  }

  Screens.br = main => new BRScreen(main);
})();
