/* Chess2 social: accounts (login cookie), profiles with pictures and descriptions, game history + replays, global chat. */
(function () {
  'use strict';
  const P = U.P;

  // ---------------------------------------------------------------- icons for rating categories
  const ICON = {
    bullet: '<svg viewBox="0 0 24 24" width="SZ" height="SZ"><path fill="#e3aa24" d="M5.5 18.5l-2-2L13 7c1.7-1.7 5.1-2.9 7.6-3.1-.2 2.5-1.4 5.9-3.1 7.6l-9.5 9.5-2-2zM4 21l-1.5-1.5 2-2L6 19z"/></svg>',
    blitz: '<svg viewBox="0 0 24 24" width="SZ" height="SZ"><path fill="#f7c631" d="M14 2L4 14h6l-2 8 10-12h-6z"/></svg>',
    rapid: '<svg viewBox="0 0 24 24" width="SZ" height="SZ"><circle cx="12" cy="13" r="8" fill="none" stroke="#81b64c" stroke-width="2.6"/><path stroke="#81b64c" stroke-width="2.6" stroke-linecap="round" d="M12 13V8.5M12 13l3 2"/><path fill="#81b64c" d="M9.5 2h5v2.5h-5z"/></svg>'
  };
  const CAT = {
    bullet: { label: 'Bullet', icon: s => ICON.bullet.replace(/SZ/g, s) },
    blitz: { label: 'Blitz', icon: s => ICON.blitz.replace(/SZ/g, s) },
    rapid: { label: 'Rapid', icon: s => ICON.rapid.replace(/SZ/g, s) },
    three: { label: '1v1v1', icon: s => U.pc('N', P.three[1], s) },
    four: { label: '1v1v1v1', icon: s => U.pc('W', P.four[2], s) },
    br: { label: 'Battle Royale', icon: s => U.pc('W', P.br[4], s) }
  };

  // ---------------------------------------------------------------- account state
  const Acc = {
    me: null, persistent: true, listeners: [],
    async load() {
      if (location.protocol === 'file:') return;
      try { const r = await fetch('/api/me', { credentials: 'same-origin' }).then(r => r.json()); this.me = r.user; this.persistent = r.persistent !== false; } catch (e) { this.me = null; }
      this.changed(false);
    },
    async call(path, data) {
      const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) });
      let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
      if (!r.ok) throw new Error(j.err || 'Something went wrong.');
      return j;
    },
    async auth(kind, name, password) { const j = await this.call('/api/' + kind, { name, password }); this.me = j.user; this.changed(true); },
    async logout() { await this.call('/api/logout'); this.me = null; this.changed(true); },
    async save(data) { const j = await this.call('/api/profile', data); this.me = j.user; this.changed(false); return j.user; },
    changed(reconnect) { renderSideAccount(); if (reconnect) Net.reconnect(); this.listeners.forEach(f => f()); }
  };

  // logged-in players always use their account name
  const guestName = U.name;
  U.name = () => Acc.me ? Acc.me.name : guestName();

  // avatar: the player's uploaded picture when they have one, otherwise the piece avatar
  U.avatarImg = (user, av, size) => '<img class="av pic" src="/api/avatar/' + encodeURIComponent(user) + '?v=' + av + '" width="' + size + '" height="' + size + '" alt="" loading="lazy">';
  U.avatarFor = (who, col, t, size) => (who && who.user && who.av) ? U.avatarImg(who.user, who.av, size || 40) : U.avatar(col, t, size);
  U.profileLink = (who, html) => who && who.user ? '<a class="plink" href="#profile/' + encodeURIComponent(who.user) + '">' + html + '</a>' : html;
  U.CAT = CAT;

  // ---------------------------------------------------------------- sidebar account box
  function renderSideAccount() {
    const box = U.$('#acctBox'); if (!box) return;
    if (location.protocol === 'file:') { box.innerHTML = ''; return; }
    if (Acc.me) {
      box.innerHTML = '<a class="acct" href="#profile/' + encodeURIComponent(Acc.me.name) + '">' + U.avatarFor({ user: Acc.me.name, av: Acc.me.av }, P.classic[0], 'K', 30) +
        '<span><b>' + U.esc(Acc.me.name) + '</b><small>View profile</small></span></a><button class="btn sm" data-acct="logout">Log out</button>';
      U.$('#nameRow').style.display = 'none';
    } else {
      box.innerHTML = '<div class="grid2"><button class="btn green sm" data-acct="register">Sign up</button><button class="btn sm" data-acct="login">Log in</button></div>';
      U.$('#nameRow').style.display = '';
    }
    box.onclick = e => {
      const b = e.target.closest('[data-acct]'); if (!b) return;
      if (b.dataset.acct === 'logout') Acc.logout().then(() => U.toast('Logged out')).catch(x => U.toast(x.message));
      else authModal(b.dataset.acct);
    };
  }

  // ---------------------------------------------------------------- sign up / log in dialog
  function authModal(kind) {
    const old = U.$('#authModal'); if (old) old.remove();
    const m = document.createElement('div'); m.className = 'overlay'; m.id = 'authModal';
    const draw = () => {
      m.innerHTML = '<div class="authcard"><div class="tabs"><div class="tab' + (kind === 'register' ? ' on' : '') + '" data-k="register">Sign up</div><div class="tab' + (kind === 'login' ? ' on' : '') + '" data-k="login">Log in</div></div>' +
        '<form><label>Username<input name="name" maxlength="20" autocomplete="username" required></label>' +
        '<label>Password<input name="password" type="password" minlength="6" autocomplete="' + (kind === 'register' ? 'new-password' : 'current-password') + '" required></label>' +
        '<div class="err" id="authErr"></div><button class="btn green wide" type="submit">' + (kind === 'register' ? 'Create account' : 'Log in') + '</button></form>' +
        (kind === 'register' ? '<div class="muted">3–20 letters, numbers, _ or -. Your rating, games and profile are saved to your account.</div>' : '') +
        (!Acc.persistent ? '<div class="warn">This server keeps accounts only until it restarts.</div>' : '') +
        '<button class="x" data-close>✕</button></div>';
      const f = U.$('form', m);
      f.onsubmit = async e => {
        e.preventDefault();
        const btn = U.$('button[type=submit]', m); btn.disabled = true;
        try {
          await Acc.auth(kind, f.name.value.trim(), f.password.value);
          m.remove(); U.toast(kind === 'register' ? 'Welcome to Chess2, ' + Acc.me.name + '!' : 'Logged in as ' + Acc.me.name);
        } catch (x) { U.$('#authErr', m).textContent = x.message; btn.disabled = false; }
      };
      setTimeout(() => f.name.focus(), 30);
    };
    m.onclick = e => {
      if (e.target === m || e.target.closest('[data-close]')) { m.remove(); return; }
      const t = e.target.closest('[data-k]'); if (t) { kind = t.dataset.k; draw(); }
    };
    draw();
    document.body.appendChild(m);
  }
  U.authModal = authModal;

  // ---------------------------------------------------------------- picture upload: crop to a square and shrink to 160px
  function pickPicture() {
    return new Promise((ok, bad) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => {
        const file = inp.files[0]; if (!file) return;
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => {
          const S = 160, c = document.createElement('canvas'); c.width = c.height = S;
          const side = Math.min(img.width, img.height);
          c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
          URL.revokeObjectURL(url);
          ok(c.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => bad(new Error('That file is not an image.'));
        img.src = url;
      };
      inp.click();
    });
  }

  // ---------------------------------------------------------------- profile page
  const ago = t => { const d = (Date.now() - t) / 1000; return d < 60 ? 'just now' : d < 3600 ? Math.floor(d / 60) + ' min ago' : d < 86400 ? Math.floor(d / 3600) + ' h ago' : d < 86400 * 30 ? Math.floor(d / 86400) + ' days ago' : new Date(t).toLocaleDateString(); };
  const tcLabel = tc => !tc ? '' : (tc.inc ? (tc.base / 60000) + ' | ' + (tc.inc / 1000) : (tc.base / 60000) + ' min');

  function profileScreen(main, name) {
    let data = null, editing = false, dead = false;
    const load = async () => {
      main.innerHTML = '<div class="profile"><div class="spinner"></div></div>';
      try {
        const r = await fetch('/api/user/' + encodeURIComponent(name)); const j = await r.json();
        if (!r.ok) throw new Error(j.err || 'Not found');
        if (dead) return; data = j; draw();
      } catch (e) { if (!dead) main.innerHTML = '<div class="profile"><div class="box">' + U.esc(e.message) + '</div></div>'; }
    };
    const draw = () => {
      const u = data.user, mine = Acc.me && Acc.me.name.toLowerCase() === u.name.toLowerCase(), st = u.stats;
      const pic = u.av ? U.avatarImg(u.name, u.av, 120) : U.avatar(P.classic[0], 'K', 120);
      let h = '<div class="profile"><div class="phead">' + '<div class="ppic">' + pic + (mine ? '<button class="btn sm" data-a="pic">Change picture</button>' + (u.av ? '<button class="linkbtn" data-a="nopic">Remove</button>' : '') : '') + '</div>' +
        '<div class="pmeta"><h1>' + U.esc(u.name) + (data.online ? ' <span class="onl" title="Online now"></span>' : '') + '</h1>' +
        '<div class="muted">Joined ' + new Date(u.created).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + ' · ' + st.games + ' games · ' + st.w + ' W / ' + st.l + ' L / ' + st.d + ' D</div>';
      if (editing) h += '<textarea id="descIn" maxlength="400" placeholder="Tell people about yourself…">' + U.esc(u.desc || '') + '</textarea><div class="row"><button class="btn green sm" data-a="savedesc">Save</button><button class="btn sm" data-a="cancel">Cancel</button></div>';
      else h += '<p class="desc">' + (u.desc ? U.esc(u.desc).replace(/\n/g, '<br>') : '<span class="muted">' + (mine ? 'No description yet.' : 'This player hasn\'t written a description.') + '</span>') + '</p>' + (mine ? '<button class="btn sm" data-a="edit">✎ Edit description</button>' : '');
      h += '</div></div><div class="sec-title">Ratings</div><div class="ratings">' +
        ['bullet', 'blitz', 'rapid', 'three', 'four', 'br'].map(k => '<div class="rcard">' + CAT[k].icon(28) + '<div><small>' + CAT[k].label + '</small><b>' + u.ratings[k] + '</b></div></div>').join('') + '</div>';
      h += '<div class="sec-title">Game History</div>';
      if (!data.games.length) h += '<div class="box muted">No games yet.' + (mine ? ' Play online or against the bots while logged in and your games will appear here.' : '') + '</div>';
      else {
        h += '<table class="ghist"><tr><th></th><th>Players</th><th>Result</th><th>Moves</th><th>Date</th><th></th></tr>';
        for (const g of data.games) {
          const me = g.players.find(p => p.user === u.name.toLowerCase()) || {};
          const drew = g.players.every(p => p.place === g.players[0].place), won = !drew && me.place === 1;
          const res = drew ? '<span class="res d">Draw</span>' : won ? '<span class="res w">Won</span>' : '<span class="res l">' + (g.kind === 'br' && me.place ? '#' + me.place : 'Lost') + '</span>';
          const delta = g.rated && me.before != null ? me.after - me.before : null;
          const icon = g.kind === 'classic' ? (g.tc ? CAT[g.cat].icon(20) : U.pc('Q', P.classic[1], 20)) : CAT[g.kind].icon(20);
          const title = g.kind === 'classic' ? (g.tc ? CAT[g.cat].label + ' · ' + tcLabel(g.tc) : 'vs Bot') : CAT[g.kind].label + (g.players.every(p => p.bot || p.user === me.user) ? ' vs Bots' : '');
          h += '<tr><td title="' + title + '">' + icon + '</td><td class="pl2">' + g.players.map(p => (p.user ? '<a href="#profile/' + encodeURIComponent(p.user) + '">' + U.esc(p.name) + '</a>' : U.esc(p.name)) + (p.before != null && g.rated ? ' <small>(' + p.before + ')</small>' : '')).join(' <span class="muted">vs</span> ') + '</td>' +
            '<td>' + res + (delta != null ? ' <small class="' + (delta >= 0 ? 'up' : 'dn') + '">' + (delta >= 0 ? '+' : '') + delta + '</small>' : '') + '</td><td>' + (g.n || '') + '</td><td class="muted">' + ago(g.at) + '</td>' +
            '<td>' + (g.replay ? '<a class="btn sm" href="#game/' + g.id + '">View</a>' : '') + '</td></tr>';
        }
        h += '</table>';
      }
      main.innerHTML = h + '</div>';
    };
    main.onclick = async e => {
      const a = e.target.closest('[data-a]'); if (!a || !data) return;
      try {
        if (a.dataset.a === 'edit') { editing = true; draw(); U.$('#descIn').focus(); }
        if (a.dataset.a === 'cancel') { editing = false; draw(); }
        if (a.dataset.a === 'savedesc') { data.user = await Acc.save({ desc: U.$('#descIn').value }); editing = false; draw(); U.toast('Saved'); }
        if (a.dataset.a === 'pic') { const url = await pickPicture(); data.user = await Acc.save({ avatar: url }); draw(); U.toast('Picture updated'); }
        if (a.dataset.a === 'nopic') { data.user = await Acc.save({ avatar: null }); draw(); }
      } catch (x) { U.toast(x.message); }
    };
    load();
    return { destroy() { dead = true; main.onclick = null; } };
  }

  // ---------------------------------------------------------------- replay a saved game
  function replayScreen(main, id) {
    let g = null, k = 0, positions = [], board = null, dead = false;
    const keyH = e => { if (!g) return; if (e.key === 'ArrowLeft') go(k - 1); else if (e.key === 'ArrowRight') go(k + 1); else if (e.key === 'ArrowUp') go(0); else if (e.key === 'ArrowDown') go(positions.length - 1); };
    const go = n => { const prev = k; k = Math.max(0, Math.min(positions.length - 1, n)); draw(k === prev + 1); };
    const pal = () => g.kind === 'classic' ? P.classic : g.kind === 'four' ? P.four : P.three;
    const draw = slide => {
      const s = positions[k], m = k > 0 ? g.moves[k - 1] : null;
      board.set({ w: s.w, h: s.h, sq: s.sq, vd: s.vd, rot: 0, colorOf: p => pal()[p.o], coords: g.kind === 'classic', last: m ? { f: m.f, t: m.t } : null, anim: slide && m ? [{ f: m.f, t: m.t }] : null });
      const el = U.$('#moves');
      const op = U.$('#opening');
      if (op) { const o = k > 0 ? C2Open.lookup(g.sans, k) : null; op.innerHTML = '<span class="obook">' + C2Review.icon('book', 16) + '</span>' + (o ? U.esc(o.name) : '<span class="muted">' + (k ? 'Unnamed opening' : 'Starting Position') + '</span>'); }
      el.innerHTML = g.sans.map((sn, i) => (g.kind === 'classic' && i % 2 === 0 ? '<span class="n">' + (i / 2 + 1) + '.</span>' : '') + '<span class="mv' + (k === i + 1 ? ' cur' : '') + '" data-ply="' + (i + 1) + '">' + sn + '</span>').join('');
    };
    (async () => {
      main.innerHTML = U.layout('<div class="ph">Game replay</div><div class="pbody" id="rp"><div class="spinner"></div></div>');
      board = new BoardView(U.$('#board'), {});
      try {
        const r = await fetch('/api/game/' + encodeURIComponent(id)); const j = await r.json();
        if (!r.ok) throw new Error(j.err);
        if (dead) return;
        g = j.game;
        let s = g.start ? C2.decodePos(g.start) : C2.setupFor(g.kind); positions = [C2.clone(s)];
        for (const mv of g.moves) { const lm = C2.legalMoves(s).find(x => x.f === mv.f && x.t === mv.t && (x.promo || null) === (mv.promo || null)) || C2.pseudoMoves(s, s.turn).find(x => x.f === mv.f && x.t === mv.t); if (!lm) break; C2.make(s, lm); positions.push(C2.clone(s)); }
        k = positions.length - 1;
        const wIdx = g.players.findIndex(p => p.place === 1), solo = g.players.filter(p => p.place === 1).length === 1;
        const gambit = g.kind === 'classic' && !g.start && solo ? C2Open.gambitMate(g.sans, { reason: g.reason, winner: wIdx }) : null;
        const who = g.players.map((p, i) => '<div class="prow">' + U.avatar(pal()[i] || P.classic[0], 'K', 28) + '<b>' + (p.user ? '<a href="#profile/' + encodeURIComponent(p.user) + '">' + U.esc(p.name) + '</a>' : U.esc(p.name)) + '</b>' + (p.before != null && g.rated ? ' <small class="muted">' + p.before + ' → ' + p.after + '</small>' : '') + '</div>').join('');
        U.$('#rp').innerHTML = '<div class="muted">' + (g.kind === 'classic' ? (g.tc ? CAT[g.cat].label + ' · ' + tcLabel(g.tc) : 'Classic vs bot') : '1v1v1') + ' · ' + new Date(g.at).toLocaleString() + '</div><div class="plist">' + who + '</div>' +
          '<div class="big-status" style="font-size:16px">' + U.esc(g.result) + (g.reason ? '<div class="sub">by ' + U.esc(g.reason) + (gambit ? ' (' + U.esc(gambit) + ')' : '') + '</div>' : '') + '</div>' +
          (g.kind === 'classic' && !g.start ? '<div class="opening" id="opening"></div>' : '') +
          '<div class="moves' + (g.kind === 'classic' ? '' : ' mflow') + '" id="moves"></div><div class="navbtns"><button class="btn" data-n="0">⏮</button><button class="btn" data-n="-1">◀</button><button class="btn" data-n="1">▶</button><button class="btn" data-n="9999">⏭</button></div>';
        U.$('#panel').onclick = e => {
          const n = e.target.closest('[data-n]'); if (n) { const v = +n.dataset.n; go(v === 0 ? 0 : v === 9999 ? 9999 : k + v); return; }
          const mv = e.target.closest('[data-ply]'); if (mv) go(+mv.dataset.ply);
        };
        window.addEventListener('keydown', keyH);
        draw(false);
      } catch (e) { U.$('#rp').innerHTML = '<div class="box">' + U.esc(e.message || 'Game not found.') + '</div>'; }
    })();
    return { destroy() { dead = true; window.removeEventListener('keydown', keyH); } };
  }

  // ---------------------------------------------------------------- global chat (floating dock)
  const Chat = {
    list: [], open: false, unread: 0,
    init() {
      const b = document.createElement('button'); b.id = 'chatBtn'; b.innerHTML = '💬 <span>Global chat</span><i id="chatUnread"></i>';
      b.onclick = () => this.toggle();
      document.body.appendChild(b);
      const d = document.createElement('div'); d.id = 'chatDock';
      d.innerHTML = '<div class="cdh"><b>Global chat</b><span class="muted" id="chatOnline"></span><button class="x" id="chatClose">✕</button></div><div class="cdlog" id="cdlog"></div>' +
        '<form id="cdform"><input id="cdin" maxlength="300" placeholder="Say hi to everyone…" autocomplete="off"><button class="btn green sm">Send</button></form>';
      document.body.appendChild(d);
      this.badge();
      U.$('#chatClose').onclick = () => this.toggle(false);
      U.$('#cdform').onsubmit = e => {
        e.preventDefault(); const i = U.$('#cdin'), t = i.value.trim(); if (!t) return;
        if (!Net.ok) { U.toast('Not connected to the server'); return; }
        Net.send({ type: 'gchat', text: t }); i.value = '';
      };
    },
    toggle(on) {
      this.open = on == null ? !this.open : on;
      document.body.classList.toggle('chat-open', this.open);
      if (this.open) { this.unread = 0; this.badge(); this.render(); setTimeout(() => U.$('#cdin').focus(), 30); }
    },
    badge() { const u = U.$('#chatUnread'); if (u) { u.textContent = this.unread > 9 ? '9+' : this.unread || ''; u.style.display = this.unread ? '' : 'none'; } },
    line(m) {
      const pic = m.user && m.av ? U.avatarImg(m.user, m.av, 26) : U.avatar(P.classic[m.user ? 0 : 1], 'P', 26);
      const nm = m.user ? '<a href="#profile/' + encodeURIComponent(m.user) + '">' + U.esc(m.from) + '</a>' : '<span class="guest">' + U.esc(m.from) + '</span>';
      const t = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return '<div class="cm">' + pic + '<div><div class="cmh">' + nm + '<small>' + t + '</small></div><div class="cmt">' + U.esc(m.text) + '</div></div></div>';
    },
    render() {
      const el = U.$('#cdlog'); if (!el) return;
      el.innerHTML = this.list.length ? this.list.map(m => this.line(m)).join('') : '<div class="muted" style="padding:14px">No messages yet. Say hello!</div>';
      el.scrollTop = 1e9;
      const on = U.$('#chatOnline'); if (on) on.textContent = Net.counts ? Net.counts.online + ' online' : '';
    },
    onNet(msg) {
      if (msg.type === 'gchatlog') { this.list = msg.list || []; this.render(); return true; }
      if (msg.type === 'gchat') {
        this.list.push(msg.m); if (this.list.length > 150) this.list.shift();
        if (this.open) this.render(); else if (msg.m.from !== U.name()) { this.unread++; this.badge(); }
        return true;
      }
      if (msg.type === 'rated') {
        const me = msg.players.find(p => p.name === U.name());
        if (msg.rated && me && me.before != null) {
          const d = me.after - me.before;
          setTimeout(() => U.toast((U.CAT[msg.cat] ? U.CAT[msg.cat].label : 'Rating') + ': ' + me.after + ' (' + (d >= 0 ? '+' : '') + d + ')', 4000), 900);
          Acc.load();
        }
        return false;
      }
      if (msg.type === 'hello') { if (msg.user && (!Acc.me || Acc.me.name !== msg.user.name)) { Acc.me = msg.user; renderSideAccount(); } return false; }
      return false;
    }
  };

  // ---------------------------------------------------------------- cookie notice (shown once)
  function cookieNotice() {
    if (localStorage.getItem('c2cookies') || location.protocol === 'file:') return;
    const n = document.createElement('div'); n.className = 'cookiebar';
    n.innerHTML = '<span>🍪 Chess2 uses one cookie to keep you logged in, and your browser\'s storage for settings and offline progress. No tracking or ads.</span><button class="btn green sm">Got it</button>';
    n.querySelector('button').onclick = () => { localStorage.setItem('c2cookies', '1'); n.remove(); };
    document.body.appendChild(n);
  }

  // ---------------------------------------------------------------- save games against bots into your history
  U.saveBotGame = g => { if (Acc.me && location.protocol !== 'file:') Acc.call('/api/botgame', g).catch(() => {}); };

  window.Acc = Acc; window.Chat = Chat;
  Screens.profile = (main, arg) => profileScreen(main, arg || (Acc.me ? Acc.me.name : ''));
  Screens.game = (main, arg) => replayScreen(main, arg);
  Chat.init(); cookieNotice();
})();
