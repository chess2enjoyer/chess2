/* Chess2 app shell: router, home page, learn page. */
(function () {
  'use strict';
  const P = U.P;

  const MODES = [
    { r: 'classic', t: 'K', col: P.classic[0], name: 'Classic Chess2', desc: '10×10 board with the Thane and the Wyvern. Timed online games or six talking bots.', tags: ['mp', 'bot'] },
    { r: 'coach', knit: true, name: 'Coach Knittens', desc: 'Play a talking cat coach at any rating from 100 to 3200. She explains your captures, mistakes, misses and sacrifices.', tags: ['bot'] },
    { r: 'puzzles', t: 'T', col: P.classic[0], name: 'Puzzle Chess2', desc: 'Endless engine-verified mates. Rated puzzles and 3-minute Puzzle Rush.', tags: [] },
    { r: 'ow', t: 'R', col: P.ow[1], name: 'Chess2 Open World', desc: 'Explore a 40×40 realm, seize towers and conquer three rival kingdoms.', tags: ['bot'] },
    { r: 'three', t: 'N', col: P.three[1], name: 'Chess2 1v1v1', desc: 'Three armies on one cross-shaped board. Last king standing wins.', tags: ['mp', 'bot'] },
    { r: 'four', t: 'W', col: P.four[2], name: 'Chess2 1v1v1v1', desc: 'Four armies, one from every side of the cross. Total chaos — last king standing wins.', tags: ['mp', 'bot'] },
    { r: 'br', t: 'W', col: P.br[4], name: 'Chess2 Battle Royale', desc: 'Real-time, up to 8 players, loot crates and a shrinking storm.', tags: ['mp', 'bot'] },
    { r: 'sandbox/play', t: 'P', col: P.classic[0], name: 'Chess2 Playground', desc: 'Play both sides yourself. Every move is still rated, with the eval bar and Game Review.', tags: [] },
    { r: 'sandbox/edit', t: 'T', col: P.classic[1], name: 'Chess2 Sandbox', desc: 'Build any position: place, drag or remove any piece instantly, and share it as a code.', tags: [] },
    { r: 'sandbox/vs', t: 'Q', col: P.classic[0], name: 'Chess2 Sandbox 1v1', desc: 'Play your Sandbox position against a bot, or a friend with a private lobby code.', tags: ['mp', 'bot'] },
  ];
  const TAG = { mp: '<span class="tag mp">Multiplayer</span>', bot: '<span class="tag bot">Bots</span>' };

  const PIECE_INFO = {
    K: 'Moves one square in any direction. In Classic Chess2 it castles by moving two squares toward a rook.',
    Q: 'Slides any distance in a straight line or diagonal.',
    R: 'Slides any distance horizontally or vertically.',
    B: 'Slides any distance diagonally.',
    N: 'Jumps in an L: two squares one way, one square sideways.',
    P: 'Moves forward one square (two on its first move) and captures diagonally forward. Promotes on the last rank to any piece, including Thane and Wyvern.',
    T: 'NEW. The Thane glides diagonally any distance like a bishop — but it cannot capture that way. It attacks only the four squares directly beside it (up, down, left, right). A defender that slips across the board and strikes up close.',
    W: 'NEW. The Wyvern flies in a long L — three squares one way and one sideways — leaping over anything in its path. It can also step one square up, down, left or right. It moves and captures the same way.'
  };

  // Mini board that shows where a piece moves (blue), captures (red) or both (dark)
  function pieceDemo(el, t, size) {
    const n = size || 9, c = n >> 1;
    const s = C2.createState({ w: n, h: n, players: [{ fwd: [0, -1] }, { fwd: [0, 1] }], rules: { check: false } });
    const at = t === 'P' ? (n - 3) * n + c : c * n + c;
    s.sq[at] = { t, o: 0, mv: false };
    const mv = new Set(C2.pieceMoves(s, at, []).map(m => m.t)), cap = new Set();
    for (let i = 0; i < n * n; i++) {
      if (i === at) continue;
      s.sq[i] = { t: 'P', o: 1, mv: true };
      if (C2.pieceMoves(s, at, []).some(m => m.t === i)) cap.add(i);
      s.sq[i] = null;
    }
    const marks = {};
    for (let i = 0; i < n * n; i++) { const a = mv.has(i), b = cap.has(i); if (a && b) marks[i] = 'both'; else if (a) marks[i] = 'mv-only'; else if (b) marks[i] = 'cap-only'; }
    const bv = new BoardView(el, {});
    bv.set({ w: n, h: n, sq: s.sq, vd: s.vd, colorOf: p => P.classic[p.o], marks });
    return bv;
  }

  function home(main) {
    main.innerHTML = '<div class="home"><div class="hero"><div class="hero-board" id="heroBoard"></div><div>' +
      '<h1>Chess, evolved.<br>Play Chess2.</h1><p>A 10×10 board. Two brand-new pieces. Ten ways to play.</p>' +
      '<a class="btn green" href="#classic">' + U.pc('K', P.classic[0], 44) + '<span>Play Online<small>Play with someone at your level</small></span></a>' +
      '<a class="btn" href="#classic" style="display:flex">' + U.pc('Q', P.classic[1], 44) + '<span>Play Bots<small>Challenge a bot from Beginner to Master</small></span></a>' +
      '<a class="btn" href="#coach" style="display:flex">' + Coach.knitAvatar(44) + '<span>Play with a Coach<small>Knittens explains your moves as you play</small></span></a>' +
      '<div class="stats" id="heroStats"></div></div></div>' +
      '<div class="sec-title">Game Modes</div><div class="modes">' + MODES.map(m => '<a class="mode" href="#' + m.r + '">' + (m.knit ? '<span class="mi knitmi">' + Coach.KNIT_SVG + '</span>' : '<span class="pc ' + C2Pieces.cls(m.t, m.col) + ' mi" style="position:static;display:block"></span>') + '<h3>' + m.name + '</h3><p>' + m.desc + '</p><div class="tags">' + m.tags.map(x => TAG[x]).join('') + '</div></a>').join('') + '</div>' +
      '<div class="sec-title">Meet the New Pieces</div><div class="newpieces">' +
      ['T', 'W'].map(t => '<div class="np"><div class="mini" id="np' + t + '"></div><div><h3>' + U.pc(t, P.classic[0], 30) + ' ' + C2.NAMES[t] + '</h3><p>' + PIECE_INFO[t] + '</p><div class="legend"><span><i style="background:rgba(40,100,220,.55)"></i>move</span><span><i style="background:rgba(220,40,40,.7)"></i>capture</span><span><i style="background:rgba(0,0,0,.35)"></i>both</span></div></div></div>').join('') + '</div></div>';
    const s = C2.classicSetup();
    new BoardView(U.$('#heroBoard'), {}).set({ w: 10, h: 10, sq: s.sq, vd: s.vd, colorOf: p => P.classic[p.o], coords: true });
    pieceDemo(U.$('#npT'), 'T', 7); pieceDemo(U.$('#npW'), 'W', 9);
    const st = U.$('#heroStats');
    st.textContent = Net.ok && Net.counts ? Net.counts.online + ' players online now' : (location.protocol === 'file:' ? 'Offline mode — start the server for multiplayer' : '');
    return {};
  }

  function learn(main) {
    let cur = 'T';
    const draw = () => {
      main.innerHTML = '<div class="learn"><h1>Learn Chess2</h1><div class="muted">Chess2 is played on a 10×10 board. Each side has 10 pawns and a back rank of R N B T Q K W B N R. Click a piece to see how it moves.</div>' +
        '<div class="pgrid">' + ['T', 'W', 'K', 'Q', 'R', 'B', 'N', 'P'].map(t => '<div class="pcard' + (t === cur ? ' on' : '') + '" data-p="' + t + '">' + U.pc(t, P.classic[0], 44) + '<div><b>' + C2.NAMES[t] + (t === 'T' || t === 'W' ? ' <span class="tag bot">NEW</span>' : '') + '</b><span class="d">' + ({ T: 'Diagonal glide, side strike', W: '3-1 leap + 1 step', K: 'One step', Q: 'Any line', R: 'Straight lines', B: 'Diagonals', N: 'L-jump', P: 'Forward' }[t]) + '</span></div></div>').join('') + '</div>' +
        '<div class="learn-main"><div class="lb"><div id="lboard"></div><div class="legend"><span><i style="background:rgba(40,100,220,.55)"></i>move only</span><span><i style="background:rgba(220,40,40,.7)"></i>capture only</span><span><i style="background:rgba(0,0,0,.35)"></i>move or capture</span></div></div>' +
        '<div class="txt"><h2>' + C2.NAMES[cur] + '</h2><p>' + PIECE_INFO[cur] + '</p>' +
        '<h2>Game modes</h2><p><b>Classic</b> — standard rules (check, checkmate, castling, en passant, promotion) on the 10×10 board.</p>' +
        '<p><b>Puzzles</b> — find forced mates in 1 or 2. Your rating rises and falls like a real puzzle trainer.</p>' +
        '<p><b>Open World</b> — turn-based conquest on a 40×40 map. Pawns move one step in any straight direction and capture one step diagonally. No check: kings can be captured, and capturing a king wins you their whole army.</p>' +
        '<p><b>1v1v1</b> — three armies on a 16×16 cross board, moving in turn Red → Blue → Green. You may not leave your own king in check. A player who is checkmated, stalemated, out of time, or whose king is captured is eliminated.</p>' +
        '<p><b>1v1v1v1</b> — the same cross board with a fourth army in the north. Turns go round the board: Red → Blue → Yellow → Green. Same rules as 1v1v1: get checkmated, stalemated, run out of time or lose your king and you are out. Last king standing wins.</p>' +
        '<p><b>Sandbox</b> — <b>Playground</b> lets you play both sides yourself, with move ratings and Game Review. The <b>Sandbox</b> editor builds any position: pick a piece and click to place it, drag pieces anywhere, and right-click or drag a piece off the board to remove it. Positions can be copied and shared as codes. <b>Sandbox 1v1</b> plays your position against a bot, or a friend who joins with your lobby code (unrated).</p>' +
        '<p><b>Coach Knittens</b> — every bot chats during a game, and Knittens (3200) is the strongest of them all. In <b>Coach</b> games you pick her rating (100–3200): <b>Normal</b> is a steady game where she explains your captures, mistakes, misses and sacrifices, shows the better move and lets you take a bad move back; <b>Challenge</b> plays a bit above that rating, faster, with no takebacks. Knittens talks out loud with your browser\'s most natural voice — turn it off with the 🔊 button.</p>' +
        '<p><b>Battle Royale</b> — real-time. Every piece has a cooldown after it moves. Loot crates upgrade the piece that opens them. The storm shrinks the board every few seconds. Kings can be captured; the last king standing wins.</p></div></div></div>';
      pieceDemo(U.$('#lboard'), cur, 9);
      main.onclick = e => { const p = e.target.closest('[data-p]'); if (p) { cur = p.dataset.p; draw(); } };
    };
    draw();
    return { destroy() { main.onclick = null; } };
  }

  let current = null;
  function route() {
    const full = (location.hash || '#home').slice(1), cut = full.indexOf('/');
    const r = cut < 0 ? full : full.slice(0, cut), arg = cut < 0 ? null : decodeURIComponent(full.slice(cut + 1));
    if (current && current.destroy) current.destroy();
    current = null;
    const main = U.$('#main'); main.onclick = null;
    U.$$('.nav').forEach(a => a.classList.toggle('on', a.dataset.r === r));
    if (Screens[r]) current = Screens[r](main, arg);
    else if (r === 'rules') current = learn(main);
    else current = home(main);
    window.scrollTo(0, 0);
  }

  // icons in the sidebar
  U.$('.logo-mark').classList.add('pc', C2Pieces.cls('P', P.classic[0])); U.$('.logo-mark').style.position = 'static';
  U.$$('.knitni').forEach(n => { n.innerHTML = Coach.KNIT_SVG; });
  U.$$('.ni[data-pc]').forEach(n => { n.classList.add(C2Pieces.cls(n.dataset.pc, P.classic[0])); n.style.backgroundSize = 'contain'; });
  const ni = U.$('#nameInput'); ni.value = U.name();
  ni.onchange = () => { const v = ni.value.trim().slice(0, 20) || U.name(); localStorage.setItem('c2name', v); ni.value = v; Net.send({ type: 'name', name: v }); };

  const mb = U.$('#muteBtn'), mbDraw = () => { mb.textContent = Sound.muted ? '🔇' : '🔊'; mb.classList.toggle('off', Sound.muted); };
  mbDraw(); mb.onclick = () => { Sound.setMuted(!Sound.muted); mbDraw(); Sound.play('move'); };
  Net.handler = msg => { if (current && current.onNet) current.onNet(msg); };
  Acc.load().then(() => { const n = U.$('#nameInput'); if (n && !Acc.me) n.value = U.name(); });
  Acc.listeners.push(() => { if (current && current.onAccount) current.onAccount(); });
  Net.connect();
  window.addEventListener('hashchange', route);
  route();
})();
