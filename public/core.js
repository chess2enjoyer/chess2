/* Chess2 UI core: helpers, networking, sound, shared online lobby flow. */
(function () {
  'use strict';
  const P = C2Pieces.PALETTES;

  const U = {
    $: (s, e) => (e || document).querySelector(s),
    $$: (s, e) => Array.from((e || document).querySelectorAll(s)),
    esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    toast(msg, ms) {
      const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
      clearTimeout(U._tt); U._tt = setTimeout(() => t.classList.remove('show'), ms || 2200);
    },
    fmt(ms) {
      if (ms == null) return '';
      ms = Math.max(0, ms);
      if (ms < 20000) return (ms / 1000).toFixed(1);
      const s = Math.ceil(ms / 1000);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    },
    pc(t, col, size) { return C2Pieces.img(t, col, size); },
    avatar(col, t, size) {
      size = size || 40;
      return '<div class="av" style="width:' + size + 'px;height:' + size + 'px;background:' + (col[0] === '#f9f9f9' ? '#55524e' : '#3c3a37') + '">' + C2Pieces.img(t || 'K', col, size * 0.85) + '</div>';
    },
    name() {
      let n = localStorage.getItem('c2name');
      if (!n) { n = 'Guest' + (1000 + Math.floor(Math.random() * 9000)); localStorage.setItem('c2name', n); }
      return n;
    },
    layout(panel, cls) {
      return '<div class="game"><div class="board-col"><div class="pbar" id="pTop"></div><div class="board-holder ' + (cls || '') +
        '" id="holder"><div id="board"></div></div><div class="pbar" id="pBot"></div></div><div class="panel" id="panel">' + panel + '</div></div>';
    },
    modal(holder, o) {
      U.closeModal(holder);
      const m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = '<div class="mcard"><div class="mh">' + o.title + '</div><div class="ms">' + (o.sub || '') + '</div><div class="mb">' +
        o.buttons.map((b, i) => '<button class="btn ' + (b.cls || '') + '" data-b="' + i + '">' + b.label + '</button>').join('') + '</div></div>';
      m.addEventListener('click', e => {
        const b = e.target.closest('[data-b]');
        if (b) { const fn = o.buttons[+b.dataset.b].fn; U.closeModal(holder); fn && fn(); }
        else if (e.target === m) U.closeModal(holder);
      });
      holder.appendChild(m);
    },
    closeModal(holder) { const m = holder && holder.querySelector('.modal'); if (m) m.remove(); },
    TCS: [{ label: '1 min', base: 60000, inc: 0, cat: 'bullet' }, { label: '3 | 2', base: 180000, inc: 2000, cat: 'blitz' }, { label: '5 min', base: 300000, inc: 0, cat: 'blitz' },
      { label: '10 min', base: 600000, inc: 0, cat: 'rapid' }, { label: '15 | 10', base: 900000, inc: 10000, cat: 'rapid' }, { label: '30 min', base: 1800000, inc: 0, cat: 'rapid' }],
    P
  };

  // ---------------- sound ----------------
  // Small wooden "clack" sounds made on the fly with Web Audio (no sound files to download).
  const Sound = {
    ctx: null, noise: null,
    muted: localStorage.getItem('c2mute') === '1',
    setMuted(v) { this.muted = v; localStorage.setItem('c2mute', v ? '1' : '0'); },
    init() {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const c = this.ctx, b = c.createBuffer(1, c.sampleRate * 0.25, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.noise = b;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    // one piece-on-board knock: a short filtered click plus a damped "wood" tone
    knock(at, { pitch = 1, vol = 1, bright = 1 } = {}) {
      const c = this.ctx, out = c.destination;
      const src = c.createBufferSource(); src.buffer = this.noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400 * bright * pitch; bp.Q.value = 0.9;
      const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, at); ng.gain.exponentialRampToValueAtTime(0.55 * vol, at + 0.002); ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
      src.connect(bp).connect(ng).connect(out); src.start(at, Math.random() * 0.15, 0.05);
      [[420, 0.5, 0.07], [960, 0.22, 0.045]].forEach(([f, v, len]) => {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
        o.frequency.setValueAtTime(f * pitch * 1.15, at); o.frequency.exponentialRampToValueAtTime(f * pitch, at + 0.02);
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v * vol, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
      });
    },
    // a soft bell-like note
    tone(at, f, { vol = 0.12, len = 0.35, type = 'sine' } = {}) {
      const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.01;
      const g2 = c.createGain(); g2.gain.value = 0.25;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g); o2.connect(g2).connect(g); g.connect(c.destination);
      o.start(at); o2.start(at); o.stop(at + len + 0.05); o2.stop(at + len + 0.05);
    },
    play(kind) {
      if (this.muted) return;
      try {
        this.init();
        const t = this.ctx.currentTime + 0.005;
        switch (kind) {
          case 'move': this.knock(t); break;                                              // your move
          case 'opp': this.knock(t, { pitch: 0.82, bright: 0.85 }); break;                // opponent's move
          case 'cap': this.knock(t, { pitch: 1.12, vol: 1.25, bright: 1.3 }); this.knock(t + 0.035, { pitch: 0.9, vol: 0.7 }); break;
          case 'castle': this.knock(t); this.knock(t + 0.11, { pitch: 0.92 }); break;
          case 'check': this.knock(t, { vol: 1.1 }); this.tone(t + 0.02, 1175, { vol: 0.07, len: 0.22, type: 'triangle' }); break;
          case 'promote': this.knock(t); this.tone(t + 0.04, 784, { vol: 0.08, len: 0.2 }); this.tone(t + 0.13, 1175, { vol: 0.08, len: 0.3 }); break;
          case 'premove': this.knock(t, { pitch: 1.5, vol: 0.4, bright: 1.4 }); break;
          case 'bad': this.tone(t, 196, { vol: 0.09, len: 0.12, type: 'square' }); this.tone(t + 0.13, 165, { vol: 0.09, len: 0.16, type: 'square' }); break;
          case 'start': this.tone(t, 659, { vol: 0.1, len: 0.25 }); this.tone(t + 0.12, 988, { vol: 0.1, len: 0.45 }); break;
          case 'end': this.tone(t, 988, { vol: 0.1, len: 0.25 }); this.tone(t + 0.13, 784, { vol: 0.1, len: 0.25 }); this.tone(t + 0.26, 659, { vol: 0.11, len: 0.6 }); break;
          case 'notify': this.tone(t, 880, { vol: 0.09, len: 0.3 }); break;
          case 'tick': this.knock(t, { pitch: 1.9, vol: 0.35, bright: 1.6 }); break;            // low time
        }
      } catch (e) { /* audio unavailable */ }
    },
    // pick the sound for a move: check > promotion > castle > capture > normal
    forMove(m, san, cap, mine) {
      if (san && /[+#]$/.test(san)) return this.play('check');
      if (m.promo) return this.play('promote');
      if (m.castle) return this.play('castle');
      this.play(cap ? 'cap' : mine ? 'move' : 'opp');
    }
  };
  // browsers only allow audio after the first click/key, so warm it up then
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => { try { Sound.init(); } catch (e) { /* no audio */ } }, { once: true, capture: true }));

  // ---------------- network ----------------
  const Net = {
    ws: null, ok: false, handler: null, counts: null,
    connect() {
      if (location.protocol === 'file:') { this.status(); return; }
      try { this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return; }
      this.ws.onopen = () => { this.ok = true; this.send({ type: 'name', name: U.name() }); this.status(); };
      this.ws.onclose = () => {
        const was = this.ok; this.ok = false; this.status();
        if (was && this.handler) this.handler({ type: 'disconnected' });
        setTimeout(() => this.connect(), 3000);
      };
      this.ws.onmessage = e => {
        let msg; try { msg = JSON.parse(e.data); } catch (x) { return; }
        if (msg.type === 'counts') { this.counts = msg.counts; this.status(); return; }
        if (window.Chat && Chat.onNet(msg)) return;
        if (msg.type === 'hello') return;
        if (this.handler) this.handler(msg);
      };
    },
    send(o) { if (this.ok) this.ws.send(JSON.stringify(o)); },
    // reconnect right away (after logging in or out, so the server sees the new login cookie)
    reconnect() {
      if (location.protocol === 'file:') return;
      if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch (e) { /* closed */ } }
      const was = this.ok; this.ok = false;
      if (was && this.handler) this.handler({ type: 'disconnected' });
      this.connect();
    },
    status() {
      const el = document.getElementById('netStatus'); if (!el) return;
      el.className = 'net ' + (this.ok ? 'on' : 'off');
      el.textContent = this.ok ? (this.counts ? this.counts.online + ' online' : 'Online') : (location.protocol === 'file:' ? 'Offline (no server)' : 'Connecting…');
    }
  };

  // ---------------- online lobby flow ----------------
  const KIND_LABEL = { classic: 'Classic', three: '1v1v1', four: '1v1v1v1', br: 'Battle Royale' };
  class OnlineFlow {
    constructor(kind, el, onStart) { this.kind = kind; this.el = el; this.onStart = onStart; this.tc = U.TCS[3]; this.state = 'menu'; }
    render() {
      const el = this.el;
      if (!Net.ok) {
        el.innerHTML = '<div class="box"><b>Multiplayer server not connected.</b><p class="muted">Start the Chess2 server (double-click <b>START.bat</b> or run <code>node server.js</code>) and open <b>http://localhost:3000</b>. Friends on your network can join using the Network address the server prints.</p></div>';
        return;
      }
      if (this.state === 'searching') {
        el.innerHTML = '<div class="big-status">Searching for an opponent…<div class="sub">' + (this.tc ? this.tc.label + ' · ' : '') + KIND_LABEL[this.kind] + '</div></div><div class="spinner"></div><button class="btn wide" data-a="cancel">Cancel</button>';
      } else if (this.state === 'lobby') {
        const r = this.room, cap = r.cap;
        let seats = '';
        for (let i = 0; i < cap; i++) {
          const s = r.seats[i];
          seats += '<div class="prow">' + (s ? U.avatarFor(s, this.seatCol(i), 'K', 30) + '<b>' + U.profileLink(s, U.esc(s.name)) + '</b>' + (s.rating ? ' <small class="muted">' + s.rating + '</small>' : '') : '<div class="av" style="width:30px;height:30px;background:#2a2926"></div><span class="muted">Waiting for player…</span>') + '</div>';
        }
        el.innerHTML = '<div class="big-status">' + (r.start ? 'Sandbox 1v1' : KIND_LABEL[r.kind]) + ' lobby<div class="sub">' + r.seats.length + ' / ' + cap + ' players' +
          (r.startsIn != null ? ' · starts in ' + Math.ceil(r.startsIn / 1000) + 's (empty seats become bots)' : '') + '</div></div>' +
          (r.start ? '<div class="muted">♟ Starts from a Sandbox position.</div>' : '') +
          (r.priv ? '<div class="lbl">Invite code — share it with friends</div><div class="code">' + r.code + '</div>' : '') +
          '<div class="plist">' + seats + '</div>' +
          (this.host && r.kind !== 'classic' ? '<button class="btn green sm wide" data-a="startNow">Start now' + (r.seats.length < cap ? ' (fill with bots)' : '') + '</button>' : '') +
          (r.kind === 'classic' && r.priv ? '<div class="muted">The game starts as soon as your friend joins.</div>' : '') +
          '<button class="btn wide" data-a="cancel">Leave lobby</button>';
      } else {
        const tcBtn = i => { const t = U.TCS[i]; return '<button class="chip' + (t === this.tc ? ' on' : '') + '" data-tc="' + i + '">' + t.label + '</button>'; };
        if (this.privOnly) { // Sandbox 1v1: private games with a code only
          el.innerHTML = '<div class="lbl">Time control</div><div class="grid3">' + U.TCS.map((t, i) => tcBtn(i)).join('') + '</div>' +
            '<button class="btn green wide" data-a="create">Create game with a code</button>' +
            '<div class="lbl">Got a code from a friend?</div><div class="row joinrow"><input id="joinCode" placeholder="CODE" maxlength="5"><button class="btn" data-a="join">Join</button></div>';
        } else
        el.innerHTML = (this.kind === 'classic' ? '<div class="tcmain">' + [0, 2, 3].map(i => { const t = U.TCS[i], c = U.CAT[t.cat];
            return '<button class="tcbig' + (t === this.tc ? ' on' : '') + '" data-tc="' + i + '">' + c.icon(26) + '<b>' + c.label + '</b><span>' + t.label + '</span>' + (Acc.me ? '<small>' + Acc.me.ratings[t.cat] + '</small>' : '') + '</button>'; }).join('') + '</div>' +
          '<div class="grid3 tcmore">' + [1, 4, 5].map(tcBtn).join('') + '</div>' : '') +
          '<button class="btn green wide" data-a="quick">Play Online</button>' +
          '<button class="btn wide" data-a="create">Create private game</button>' +
          '<div class="row joinrow"><input id="joinCode" placeholder="CODE" maxlength="5"><button class="btn" data-a="join">Join</button></div>' +
          (Net.counts ? '<div class="muted" style="text-align:center">' + Net.counts.online + ' players online · ' + Net.counts.playing + ' games in progress</div>' : '');
      }
      el.onclick = e => {
        const tc = e.target.closest('[data-tc]'); if (tc) { this.tc = U.TCS[+tc.dataset.tc]; this.render(); return; }
        const a = e.target.closest('[data-a]'); if (!a) return;
        const act = a.dataset.a;
        if (act === 'quick') { Net.send({ type: 'queue', kind: this.kind, tc: this.kind === 'classic' ? { base: this.tc.base, inc: this.tc.inc } : null }); if (this.kind === 'classic') { this.state = 'searching'; this.render(); } }
        if (act === 'create') Net.send({ type: 'create', kind: this.kind, tc: this.kind === 'classic' ? { base: this.tc.base, inc: this.tc.inc } : undefined, pos: this.pos ? this.pos() : undefined });
        if (act === 'join') { const c = U.$('#joinCode', el).value.trim(); if (c) Net.send({ type: 'join', code: c }); }
        if (act === 'cancel') { Net.send({ type: 'cancel' }); this.state = 'menu'; this.render(); }
        if (act === 'startNow') Net.send({ type: 'startNow' });
      };
    }
    seatCol(i) { return this.kind === 'classic' ? P.classic[i] : this.kind === 'three' ? P.three[i] : this.kind === 'four' ? P.four[i] : P.br[i % 8]; }
    // returns true if the message was handled
    onNet(msg) {
      if (msg.type === 'queued') { this.state = 'searching'; this.render(); return true; }
      if (msg.type === 'lobby') {
        if (msg.room.kind !== this.kind) return true;
        this.state = 'lobby'; this.room = msg.room; this.host = msg.host; this.render(); return true;
      }
      if (msg.type === 'left') { this.state = 'menu'; this.render(); return true; }
      if (msg.type === 'error') { U.toast(msg.msg); return true; }
      if (msg.type === 'start') { this.state = 'menu'; this.onStart(msg); return true; }
      if (msg.type === 'disconnected') { this.state = 'menu'; this.render(); return true; }
      return false;
    }
  }

  window.U = U; window.Sound = Sound; window.Net = Net; window.OnlineFlow = OnlineFlow;
  window.Screens = {};
})();
