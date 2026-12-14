/* Chess2 Open World screen: camera, fog of war, minimap, save/continue. */
(function () {
  'use strict';
  const P = U.P, NEU = 4;
  const TER = ['t0', 't1', 't2', 't3', 't4'];
  const MINI = ['#9dbf70', '#5f8a44', '#3f7fbf', '#80766a', '#d2c193'];

  class OWScreen {
    constructor(main) {
      this.main = main; this.diff = 2; this.cols = 14;
      main.innerHTML = U.layout('', 'ow');
      this.board = new BoardView(U.$('#board'), {
        onSelect: i => { this.sel = i; this.render(); },
        onMove: (f, t, d) => this.move(f, t, d),
        onPan: (dx, dy) => this.pan(dx, dy),
        onWheel: d => this.zoom(d),
        onCancelPre: () => { if (!this.pre) return false; this.pre = null; this.render(); return true; }
      });
      this.keyH = e => this.key(e); window.addEventListener('keydown', this.keyH);
      this.showAna = localStorage.getItem('c2ana') !== '0';
      this.menu();
    }
    destroy() { C2Review.UI.unmountBar(); clearTimeout(this.botT); clearTimeout(this.preT); window.removeEventListener('keydown', this.keyH); }

    menu() {
      this.s = null;
      U.closeModal(U.$('#holder'));
      C2Review.UI.unmountBar();
      const saved = localStorage.getItem('c2ow');
      const panel = U.$('#panel');
      panel.innerHTML = '<div class="ph">' + U.pc('R', P.ow[0], 30) + 'Chess2 Open World</div><div class="pbody">' +
        '<div class="box" style="color:var(--txt2);font-size:14px">A 40×40 kingdom map with rivers, forests and mountains. Explore through the <b style="color:#fff">fog of war</b>, seize <b style="color:#fff">towers</b> that train new pawns, ' +
        'fight off <b style="color:#fff">bandit camps</b> and topple the three rival kings. Capture a king and their whole army defects to you.</div>' +
        '<div class="lbl">Rival kingdoms</div><div class="grid3">' + [[1, 'Easy'], [2, 'Normal'], [3, 'Hard']].map(([k, l]) => '<button class="chip' + (this.diff === k ? ' on' : '') + '" data-d="' + k + '">' + l + '</button>').join('') + '</div>' +
        '<button class="btn green wide" data-a="new">Begin Journey</button>' + (saved ? '<button class="btn wide" data-a="cont">Continue Saved Kingdom</button>' : '') +
        '<div class="muted">Controls: drag a piece to move it · drag empty ground or use WASD / arrow keys to pan · mouse wheel to zoom · click the minimap to jump.</div></div>';
      panel.onclick = e => {
        const d = e.target.closest('[data-d]'); if (d) { this.diff = +d.dataset.d; this.menu(); return; }
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'new') this.start(C2OW.create(this.diff));
        if (a.dataset.a === 'cont') { try { this.start(JSON.parse(saved)); } catch (x) { localStorage.removeItem('c2ow'); this.menu(); } }
      };
      // preview: a fresh map, fully revealed
      const s = C2OW.create(2); s.vis = s.vis.map(() => 1); s.explored = s.explored.map(() => 1);
      this.s = s; this.cols = 40; this.cam = { x: 0, y: 0 }; this.preview = true; this.render(); this.s = null;
      U.$('#pTop').innerHTML = ''; U.$('#pBot').innerHTML = '';
    }

    start(s) {
      if (s.waiting) { C2OW.botsTurn(s); }
      this.s = s; this.preview = false; this.cols = 14; this.sel = null;
      this.rater = new C2Review.LiveRater(); this.rate = null;
      C2Review.UI.mountBar(); C2Review.UI.show(this.showAna);
      this.centerOn(s.kings[0] >= 0 ? s.kings[0] : 0);
      this.gamePanel(); this.render(); this.side();
    }

    gamePanel() {
      const panel = U.$('#panel');
      panel.innerHTML = '<div class="ph">' + U.pc('R', P.ow[0], 30) + 'Open World</div><div class="pbody">' +
        '<canvas class="minimap" id="mini" width="160" height="160"></canvas>' +
        '<div class="plist" id="plist"></div><div class="lbl">Your moves</div><div class="ratepanel" id="ratep"></div><div class="lbl">Chronicle</div><div class="feed" id="feed"></div></div>' +
        '<div class="actions"><button class="btn" data-a="king">♚ Find King</button><button class="btn" data-a="menu">☰ Menu</button><button class="btn" data-a="ana">📊 Analysis: ' + (this.showAna ? 'On' : 'Off') + '</button></div>';
      panel.onclick = e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'king') { this.centerOn(this.s.kings[0]); this.render(); }
        if (a.dataset.a === 'menu') this.menu();
        if (a.dataset.a === 'ana') { this.showAna = !this.showAna; localStorage.setItem('c2ana', this.showAna ? '1' : '0'); a.textContent = '📊 Analysis: ' + (this.showAna ? 'On' : 'Off'); C2Review.UI.show(this.showAna); this.render(); this.side(); }
      };
      const c = U.$('#mini');
      c.onclick = e => { const r = c.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left) / r.width * 40), y = Math.floor((e.clientY - r.top) / r.height * 40); this.centerOn(y * 40 + x); this.render(); this.mini(); };
    }

    centerOn(i) { if (i == null || i < 0) return; const w = this.s.w; this.cam = { x: i % w - (this.cols >> 1), y: ((i / w) | 0) - (this.cols >> 1) }; this.clamp(); }
    clamp() { const max = this.s.w - this.cols; this.cam.x = Math.max(0, Math.min(max, this.cam.x)); this.cam.y = Math.max(0, Math.min(max, this.cam.y)); }
    pan(dx, dy) { if (!this.s || this.preview) return; this.cam.x += dx; this.cam.y += dy; this.clamp(); this.render(); this.mini(); }
    zoom(d) {
      if (!this.s || this.preview) return;
      const c = this.cam.x + this.cols / 2, r = this.cam.y + this.cols / 2;
      this.cols = Math.max(8, Math.min(24, this.cols + d * 2));
      this.cam = { x: Math.round(c - this.cols / 2), y: Math.round(r - this.cols / 2) }; this.clamp(); this.render(); this.mini();
    }
    key(e) {
      if (!this.s || this.preview || e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase(), m = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }[k];
      if (m) { e.preventDefault(); this.pan(m[0], m[1]); }
    }

    render(anim) {
      const s = this.s; if (!s) return;
      const w = s.w, mine = i => s.sq[i] && s.sq[i].o === 0;
      if (this.sel != null && !mine(this.sel)) this.sel = null;
      const targets = new Map();
      if (this.sel != null && !s.over) for (const m of C2.pieceMoves(s, this.sel, [])) targets.set(m.t, s.sq[m.t] && s.vis[m.t] ? 'cap' : 'move');
      const towers = {}; for (const t of s.towers) towers[t.i] = t;
      const others = {}; for (const m of (s.others || [])) { others[m.t] = m.o; }
      const marks = {}; if (s.kings[0] >= 0 && C2.attacked(s, s.kings[0], 0)) marks[s.kings[0]] = 'check';
      if (this.pre) { marks[this.pre.f] = 'pre'; marks[this.pre.t] = 'pre'; }
      this.board.set({
        w, h: w, sq: s.sq, vd: s.vd, showVoid: true, rot: 0,
        view: { x0: this.cam.x, y0: this.cam.y, cols: this.cols, rows: this.cols },
        colorOf: p => P.ow[p.o], sel: this.sel, targets, anim, marks,
        hidden: i => !s.vis[i],
        extra: i => {
          let c = TER[s.ter[i]];
          if (towers[i]) c += ' tw';
          if (!s.explored[i]) c += ' fogx'; else if (!s.vis[i]) c += ' fog';
          if (this.myLast && (this.myLast.f === i || this.myLast.t === i)) c += ' last';
          return c;
        },
        overlay: i => {
          let h = '';
          if (towers[i]) h += '<div class="flag" style="background:' + (towers[i].owner >= 0 ? P.ow[towers[i].owner][0] : '#ddd') + '"></div>';
          if (others[i] != null && s.vis[i]) h += '<div class="botmark" style="--c:' + P.ow[others[i]][0] + '"></div>';
          return h;
        },
        pickable: i => !s.over && mine(i)
      });
      if (!this.preview) C2Review.UI.badge(this.board.el, this.rate && this.showAna && s.sq[this.rate.t] && s.sq[this.rate.t].o === 0 ? this.rate.t : null, this.rate && this.rate.cls);
    }

    // the map as you can see it: enemy pieces hidden in the fog are left out
    fogView(s) {
      const v = C2.clone(s);
      for (let i = 0; i < v.sq.length; i++) if (v.sq[i] && v.sq[i].o !== 0 && !s.vis[i]) v.sq[i] = null;
      return v;
    }
    evalBar() {
      if (!this.s || this.preview) return;
      // overall standing of the kingdoms (army strength, like the piece counts in the side panel)
      const sh = C2Review.shares(this.s, true);
      C2Review.UI.barMulti(sh, P.ow, 0);
    }

    move(f, t, dragged) {
      const s = this.s; if (!s || s.over) return;
      // while the rival kingdoms are moving, queue a premove that plays as soon as they finish
      if (s.waiting) { if (C2.pieceMoves(s, f, []).some(m => m.t === t)) { this.pre = { f, t }; this.sel = null; Sound.play('premove'); this.render(); } return; }
      const capP = s.sq[t];
      if (!C2.pieceMoves(s, f, []).some(m => m.t === t)) return;
      const rate = this.rater.rate(s, 0, { f, t }, { material: true, view: x => this.fogView(x) });
      if (!C2OW.playerMove(s, f, t)) return;
      this.rate = rate;
      this.myLast = { f, t }; this.sel = null;
      Sound.play(capP ? 'cap' : 'move');
      this.render([{ f: dragged ? null : f, t, cap: capP }]);
      this.side();
      if (s.over) { localStorage.removeItem('c2ow'); this.end(); return; }
      // give the player a second to see their move land, then the rival kingdoms respond
      this.botT = setTimeout(() => {
        if (this.s !== s) return;
        const others = C2OW.botsTurn(s);
        const anims = others.filter(m => s.vis[m.t] || s.vis[m.f]).map(m => ({ f: m.f, t: m.t, cap: m.cap }));
        if (anims.length) Sound.play(anims.some(a => a.cap) ? 'cap' : 'opp');
        this.render(anims);
        this.side();
        if (s.over) { localStorage.removeItem('c2ow'); this.end(); }
        else try { localStorage.setItem('c2ow', JSON.stringify(s)); } catch (x) { /* storage full */ }
        const pre = this.pre; this.pre = null;
        if (pre && !s.over) {
          if (s.sq[pre.f] && s.sq[pre.f].o === 0 && C2.pieceMoves(s, pre.f, []).some(m => m.t === pre.t)) this.preT = setTimeout(() => this.move(pre.f, pre.t, false), 350);
          else { Sound.play('bad'); this.render(); }
        }
      }, 1000);
    }

    side() {
      const s = this.s;
      const pl = U.$('#plist');
      if (pl) {
        pl.innerHTML = s.players.map((p, o) => {
          const n = s.sq.filter(q => q && q.o === o).length, tw = s.towers.filter(t => t.owner === o).length;
          return '<div class="prow' + (o === 0 ? ' me' : '') + (p.alive ? '' : ' dead') + '">' + U.avatar(P.ow[o], 'K', 26) + '<div><b>' + p.name + '</b><div class="muted">' +
            (p.alive ? (o === 0 || s.explored[s.kings[o]] ? n + ' pieces · ' : '') + tw + ' towers' : 'conquered') + '</div></div></div>';
        }).join('');
      }
      const fd = U.$('#feed'); if (fd) fd.innerHTML = s.log.slice(-10).reverse().map(l => '<div><span class="muted">R' + l.r + '</span> ' + U.esc(l.msg) + '</div>').join('');
      const mineN = s.sq.filter(q => q && q.o === 0).length, tw = s.towers.filter(t => t.owner === 0).length;
      U.$('#pTop').innerHTML = '<div class="pl"><div class="pinfo"><div class="pn">Round ' + s.round + '</div><div class="caps">Towers train a pawn every 5 rounds · ' + s.players.filter((p, i) => i > 0 && p.alive).length + ' rival kingdoms remain</div></div></div>';
      U.$('#pBot').innerHTML = '<div class="pl">' + U.avatar(P.ow[0]) + '<div class="pinfo"><div class="pn">' + U.esc(U.name()) + '\'s Kingdom</div><div class="caps">' + mineN + ' pieces · ' + tw + ' towers</div></div></div>';
      const rp = U.$('#ratep'); if (rp) rp.innerHTML = this.showAna ? C2Review.UI.ratePanel(this.rater.summary(), this.rate) : '<span class="muted">Analysis is off</span>';
      this.evalBar();
      this.mini();
    }

    mini() {
      const c = U.$('#mini'); if (!c || !this.s) return;
      const s = this.s, g = c.getContext('2d'), w = s.w, k = c.width / w;
      for (let i = 0; i < w * w; i++) {
        const x = i % w, y = (i / w) | 0;
        g.fillStyle = s.explored[i] ? MINI[s.ter[i]] : '#0d0f14';
        g.fillRect(x * k, y * k, k, k);
        if (s.explored[i] && !s.vis[i]) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x * k, y * k, k, k); }
        const p = s.sq[i];
        if (p && s.vis[i]) { g.fillStyle = P.ow[p.o][0]; g.fillRect(x * k + .5, y * k + .5, k - 1, k - 1); }
      }
      for (const t of s.towers) if (s.explored[t.i]) { g.strokeStyle = t.owner >= 0 ? P.ow[t.owner][0] : '#fff'; g.lineWidth = 1.5; g.strokeRect((t.i % w) * k - 1, ((t.i / w) | 0) * k - 1, k + 2, k + 2); }
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(this.cam.x * k + .5, this.cam.y * k + .5, this.cols * k - 1, this.cols * k - 1);
    }

    end() {
      Sound.play('end');
      U.modal(U.$('#holder'), { title: this.s.over.win ? 'Victory!' : 'Defeat', sub: U.esc(this.s.over.msg), buttons: [{ label: 'New Journey', cls: 'green sm', fn: () => this.start(C2OW.create(this.diff)) }, { label: 'Main Menu', fn: () => this.menu() }, { label: 'Look Around', fn: () => {} }] });
    }
  }

  Screens.ow = main => new OWScreen(main);
})();
