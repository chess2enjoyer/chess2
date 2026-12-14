/* Chess2 talking bots: every bot chats during a game; Knittens the coach also speaks out loud. */
(function () {
  'use strict';

  // ---------------------------------------------------------------- Knittens' portrait
  // A round cartoon kitten: lavender tabby with a tangerine calico patch, teal eyes and a knitted scarf.
  const KNIT_SVG = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="100" height="100" fill="#26495c"/><circle cx="50" cy="44" r="40" fill="#2f5d73"/>' +
    // shoulders + knitted scarf
    '<ellipse cx="50" cy="108" rx="38" ry="30" fill="#9d8df1" stroke="#3a2d6b" stroke-width="2.5"/>' +
    '<rect x="62" y="74" width="12" height="26" rx="4" fill="#ff6f61" stroke="#3a2d6b" stroke-width="2.2"/>' +
    '<path d="M62 82h12M62 90h12" stroke="#ffd166" stroke-width="3"/>' +
    '<rect x="22" y="68" width="56" height="13" rx="6.5" fill="#ff6f61" stroke="#3a2d6b" stroke-width="2.5"/>' +
    '<path d="M32 69v11M42 69v11M52 69v11M62 69v11M72 70v10" stroke="#ffd166" stroke-width="3"/>' +
    // ears
    '<path d="M19 42 22 9 45 27Z" fill="#9d8df1" stroke="#3a2d6b" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M25 35 26 17 38 27Z" fill="#ffadc6"/>' +
    '<path d="M81 42 78 9 55 27Z" fill="#f6a04d" stroke="#3a2d6b" stroke-width="2.5" stroke-linejoin="round"/>' +
    '<path d="M75 35 74 17 62 27Z" fill="#ffc9a0"/>' +
    // head
    '<ellipse cx="50" cy="46" rx="32" ry="27" fill="#9d8df1" stroke="#3a2d6b" stroke-width="2.5"/>' +
    '<path d="M58 21c10-1 21 7 23 18 1 6-1 10-4 12-6-6-14-9-22-9 1-8 2-15 3-21z" fill="#f6a04d"/>' +
    '<path d="M44 21l2 9M50 20v10M56 21l-2 9" stroke="#6c5cc4" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M19 47h7M19 52l7-1" stroke="#6c5cc4" stroke-width="2.4" stroke-linecap="round"/>' +
    // muzzle + cheeks
    '<ellipse cx="50" cy="59" rx="15" ry="10" fill="#fff3e6"/>' +
    '<ellipse cx="29" cy="58" rx="5" ry="3" fill="#ff8fb1" opacity=".55"/><ellipse cx="71" cy="58" rx="5" ry="3" fill="#ff8fb1" opacity=".55"/>' +
    // eyes
    '<ellipse cx="37" cy="45" rx="8.5" ry="10" fill="#fff" stroke="#3a2d6b" stroke-width="2"/><ellipse cx="63" cy="45" rx="8.5" ry="10" fill="#fff" stroke="#3a2d6b" stroke-width="2"/>' +
    '<circle cx="38" cy="47" r="6.6" fill="#1fc8b4"/><circle cx="62" cy="47" r="6.6" fill="#1fc8b4"/>' +
    '<circle cx="38" cy="48" r="3.8" fill="#1b1b2f"/><circle cx="62" cy="48" r="3.8" fill="#1b1b2f"/>' +
    '<circle cx="40.5" cy="44.5" r="2.1" fill="#fff"/><circle cx="64.5" cy="44.5" r="2.1" fill="#fff"/><circle cx="36" cy="50" r="1" fill="#fff"/><circle cx="60" cy="50" r="1" fill="#fff"/>' +
    // nose, mouth, whiskers
    '<path d="M46.5 55h7l-3.5 3.6z" fill="#ff7aa2" stroke="#3a2d6b" stroke-width="1.2" stroke-linejoin="round"/>' +
    '<path d="M50 58.6q-1 4-5.5 3.4M50 58.6q1 4 5.5 3.4" fill="none" stroke="#3a2d6b" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M33 58 16 55M33 61l-16 2M67 58l17-3M67 61l16 2" stroke="#3a2d6b" stroke-width="1.3" stroke-linecap="round"/>' +
    '</svg>';

  function knitAvatar(size) {
    size = size || 40;
    return '<div class="av knit" style="width:' + size + 'px;height:' + size + 'px">' + KNIT_SVG + '</div>';
  }
  const isKnit = who => !!who && !!who.bot && /^Knittens/.test(who.name || '');
  function botAvatar(b, size) { return b.coach ? knitAvatar(size) : U.avatar(U.P.classic[1], ['P', 'N', 'T', 'W', 'Q'][b.id - 1] || 'K', size); }

  // ---------------------------------------------------------------- voice (Knittens only)
  // Uses the browser's own speech voices, picking the most natural one it has (Edge's "Natural" voices,
  // Google's online voices, Apple's Siri-quality voices) and avoiding the old robotic ones.
  const Voice = {
    on: localStorage.getItem('c2voice') !== '0',
    voice: null,
    set(v) { this.on = v; localStorage.setItem('c2voice', v ? '1' : '0'); if (!v) this.stop(); },
    ok() { return 'speechSynthesis' in window; },
    score(v) {
      const n = v.name; let s = 0;
      if (!/^en/i.test(v.lang)) return -1e3;
      if (/en[-_](US|GB)/i.test(v.lang)) s += 20;
      if (/natural|neural/i.test(n)) s += 120;
      if (/online/i.test(n)) s += 40;
      if (/google/i.test(n)) s += 60;
      if (/(premium|enhanced|siri)/i.test(n)) s += 70;
      if (/\b(ava|aria|jenny|emma|michelle|sonia|libby|samantha|allison|zoe|serena|ana)\b/i.test(n)) s += 25; // bright, friendly voices
      if (/female|\b(zira|aria|jenny|emma|michelle|sonia|libby|samantha|allison|zoe|serena|ava|karen|moira|tessa|susan|hazel)\b/i.test(n)) s += 15; // Knittens is a she
      if (/\b(david|zira|mark|hazel|george|susan|james)\b/i.test(n) && !/natural|online/i.test(n)) s -= 30;       // the classic robotic SAPI voices
      if (/espeak|robot|zarvox|trinoids|whisper|bells|bad news|boing|bubbles|cellos|organ|jester|superstar|wobble/i.test(n)) s -= 500;
      if (v.localService === false) s += 10;
      return s;
    },
    pick() {
      if (!this.ok()) return null;
      const vs = speechSynthesis.getVoices(); if (!vs.length) return null;
      this.voice = vs.slice().sort((a, b) => this.score(b) - this.score(a))[0];
      return this.voice;
    },
    say(text) {
      if (!this.on || !this.ok() || (window.Sound && Sound.muted)) return;
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, ''));
        const v = this.voice || this.pick(); if (v) { u.voice = v; u.lang = v.lang; }
        u.rate = 1.03; u.pitch = 1.08; u.volume = 1;
        speechSynthesis.speak(u);
      } catch (e) { /* no speech on this browser */ }
    },
    stop() { try { if (this.ok()) speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
  };
  if (Voice.ok()) { Voice.pick(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => Voice.pick()); }

  // ---------------------------------------------------------------- what each bot says
  // {piece} = the piece involved; Knittens' coaching lines get more details filled in.
  const LINES = {
    1: { // Pawnie
      hello: ["Hi! I'm Pawnie. I just learned how the Thane moves — wish me luck!", "Ooh, a game! I'll try my very best!"],
      capture: ['Hey! I needed that {piece}!', 'Oh no, my {piece}…', 'Wait, it can go there?'],
      botCap: ['Yay, I got your {piece}!', 'I took a {piece}! Did I do that right?'],
      check: ['Eek, my king!', 'Check?! Where do I go?'], botCheck: ['Check! I think? Yes — check!'],
      blunder: ['Ooh, I think you left something open!', 'Even I can see that one!'], mistake: ['Hmm, was that a good move?'],
      miss: ['Phew! I thought you had me there!'], brilliant: ['Woah, you gave that away on purpose?!'], sac: ['You gave me your {mine}? Thank you!'], great: ['Wow, nice move!'],
      win: ['I won?! I actually won! Good game!'], lose: ['Aww. Good game! Will you teach me that?'], draw: ["A draw! That's like half a win, right?"]
    },
    2: { // Squire Ned
      hello: ['Squire Ned, at your service! Mostly at the service of your pieces, which I plan to grab.'],
      capture: ['Oi! That was my {piece}!', 'Right, fair enough. Lost my {piece}.'],
      botCap: ['Mine! One {piece}, thank you very much.', "Grabbed it! Don't care if it's poisoned."],
      check: ["Steady on, that's my king!"], botCheck: ["Check! Didn't see that coming, did you?"],
      blunder: ["Ooh, free stuff! Don't mind if I do."], mistake: ['Sloppy, sloppy.'], miss: ['You had me there and let me go. Cheers!'],
      brilliant: ["You just… gave that away? And it's good? I don't get it."], sac: ['A free {mine}? Into the sack it goes!'], great: ['Alright, that was a good one.'],
      win: ['Victory for Ned! Someone write that down.'], lose: ["Well played. I'll be grabbing my things now."], draw: ['A draw. Nobody grabs the win.']
    },
    3: { // Thane Gregor
      hello: ['Thane Gregor. I hold the diagonals. Mind them.'],
      capture: ['You take my {piece}. The Thane remembers.', 'A fair strike.'],
      botCap: ['Your {piece} is forfeit.', 'I claim your {piece} for my hall.'],
      check: ["Bold, to threaten a Thane's king."], botCheck: ['Check. Kneel, or move.'],
      blunder: ['A grave error. I will not refuse the gift.'], mistake: ['Careless.'], miss: ['You had the chance and let it pass. A pity — for you.'],
      brilliant: ['A sacrifice worthy of the old sagas.'], sac: ['You offer me a {mine}? I accept.'], great: ['Well struck.'],
      win: ['The hall stands. Good game.'], lose: ['You have earned my respect. Good game.'], draw: ['Neither banner falls today.']
    },
    4: { // Wyvernia
      hello: ['Wyvernia. I strike from three squares away — and I never miss.'],
      capture: ["Grr. My {piece}! You'll pay for that.", 'Lucky strike.'],
      botCap: ['Snatched your {piece} right out of the air!', 'Scorched. Goodbye, {piece}.'],
      check: ['You dare?'], botCheck: ['Check! Feel the heat?'],
      blunder: ["Ha! I smell a mistake… and I'm hungry."], mistake: ["Hmm. That's going to burn you."], miss: ['You let me slip away. Big mistake.'],
      brilliant: ['…Fine. That was brilliant.'], sac: ['Feeding me a {mine}? How generous.'], great: ['Hm. Not bad.'],
      win: ['Burned to the ground! Good game.'], lose: ["Impressive. Next time I'm breathing fire."], draw: ['A draw. The flames die down.']
    },
    5: { // GM Decagon
      hello: ["Good luck. Ten files, ten ranks. Let's see what you know."],
      capture: ['Fine, take the {piece}.', 'Correct capture.'],
      botCap: ["I'll take the {piece}.", 'Material is material.'],
      check: ['A check is not a plan.'], botCheck: ['Check.'],
      blunder: ["That's a blunder. You'll see why shortly."], mistake: ['Inaccurate. The engine would frown.'], miss: ['You missed a tactic there.'],
      brilliant: ['Brilliant. Genuinely.'], sac: ['An interesting {mine} sacrifice. We will see.'], great: ['Strong move.'],
      win: ['Good game. Review the critical moments.'], lose: ['Well played. Truly.'], draw: ['A draw. Balanced to the end.']
    },
    6: { // Knittens (as a normal bot)
      hello: ["Hi, I'm Knittens! Let's play a purr-fectly nice game.", 'Meow! Ready when you are.'],
      capture: ['Hey! That was my {piece}! Hiss!', 'You took my {piece}. Rude, but fair.'],
      botCap: ["Ooh, a shiny {piece}! I'm keeping it.", 'Pounce! Your {piece} is mine now.'],
      check: ["Eek, don't poke my king!"], botCheck: ["Check! I'm right on your tail."],
      blunder: ["Oopsie. I think you dropped something — and I'm going to pounce on it.", "Ooh, that's a blunder. My whiskers are tingling."],
      mistake: ["Hmm, that's a mistake. I'm just saying."], miss: ['You had a chance there, and it rolled away like a ball of yarn.'],
      brilliant: ["Wow! A brilliant sacrifice! Even I'm impressed.", 'That was brilliant! Did you learn that from me?'], sac: ['A {mine} sacrifice? How daring!'], great: ['Great move! Paws up!'],
      win: ['Good game! You were so fun to play. Rematch?'], lose: ["You beat me?! Purr-fectly played. I'm so proud."], draw: ["A draw! Let's call it a cat nap."]
    }
  };

  // Knittens as your coach: she explains what happened and what was better.
  const COACH = {
    helloNormal: ["Hi! I'm Knittens, and I'm your coach today. I'll play at about {elo}, and I'll tell you about your captures, mistakes and sacrifices. If you slip up, you can take the move back. Have fun!"],
    helloChallenge: ["Challenge mode! I'll play a bit above {elo}, and I won't go easy on you. No takebacks — show me what you've learned!"],
    capture: ['Nice, you won my {piece}!', "Good capture — that's my {piece} gone.", 'You took my {piece}. Well spotted!'],
    trade: ['We traded. You took my {piece}, which is fair.', 'An even trade. My {piece} for yours.'],
    blunder: ["Uh oh, that's a blunder.", "Oh no, that one's a blunder."],
    mistake: ["Hmm, that's a mistake.", "Careful — that's a mistake."],
    inaccuracy: ['Not quite the best move.', 'That works, but there was something better.'],
    miss: ['Ooh, you missed something!', 'You missed a chance there.'],
    brilliant: ['Brilliant! You gave up your {mine}, and it works. Purr-fect!', 'Wow, a brilliant {mine} sacrifice! I did not see that coming.'],
    sac: ['A {mine} sacrifice! Bold — and it holds up.', "You offered your {mine}. Daring, and it's sound!"],
    badSac: ["Your {mine} sacrifice doesn't quite work."],
    great: ['Great move! That was the one to find.', 'Great move! The only good one, too.'],
    praise: ['Good move!', "That's what I would have played.", 'Nice, the best move.', 'Purr-fect. Keep it up!'],
    check: ['Check! Nice and forcing.'],
    botCap: ['I took your {piece}. Can you see why it was loose?', "Your {piece} wasn't protected, so I took it.", "I'll take that {piece}. Look for loose pieces before you move!"],
    botTrade: ['I take back on {sq}. An even trade.'],
    botCheck: ['Check! Watch your king.'],
    win: ["Good game! Open the Game Review and let's see where it turned."], lose: ["You won! What a game — I'm so proud of you!"], draw: ['A draw! Well fought.']
  };

  const pick = a => a[(Math.random() * a.length) | 0];
  const fill = (t, d) => t.replace(/\{(\w+)\}/g, (_, k) => d[k] != null ? d[k] : '');
  const pname = t => C2.NAMES[t] ? C2.NAMES[t].toLowerCase() : 'piece';

  // ---------------------------------------------------------------- the chat box + its brain
  class Talker {
    // g = the TurnGame; o = { seat (the bot's seat), persona (bot id), coach: { mode, elo } | null }
    constructor(g, o) {
      Object.assign(this, o);
      this.g = g; this.done = 0; this.lastAt = -9; this.log = [];
      this.voice = this.persona === 6; // only Knittens has a voice
      this.name = this.coach ? 'Coach Knittens' : (C2AI.BOTS.find(b => b.id === this.persona) || {}).name || 'Bot';
    }
    destroy() { if (this.voice) Voice.stop(); }
    html() {
      const av = this.voice ? knitAvatar(46) : botAvatar(C2AI.BOTS.find(b => b.id === this.persona) || { id: 3 }, 46);
      return '<div class="botsay" id="botsay"><div class="bsh">' + av + '<b>' + U.esc(this.name) + '</b>' +
        (this.voice ? '<button class="btn sm" data-a="voice" title="Knittens\' voice">' + (Voice.on ? '🔊 Voice' : '🔇 Voice') + '</button>' : '') + '</div>' +
        '<div class="bslog" id="bslog">' + this.log.map(t => '<div class="bub">' + U.esc(t) + '</div>').join('') + '</div><div class="bsx" id="bsx"></div></div>';
    }
    mount() { const b = U.$('#bslog'); if (b) b.scrollTop = 1e9; }
    toggleVoice(btn) { Voice.set(!Voice.on); btn.textContent = Voice.on ? '🔊 Voice' : '🔇 Voice'; }

    say(text, extra) {
      if (!text || text === this.log[this.log.length - 1]) return; // never the same thing twice in a row
      this.log.push(text); if (this.log.length > 30) this.log.shift();
      const box = U.$('#bslog');
      if (box) { const d = document.createElement('div'); d.className = 'bub new'; d.textContent = text; box.appendChild(d); box.scrollTop = 1e9; }
      this.setExtra(extra || '');
      if (this.voice) Voice.say(text);
    }
    setExtra(h) { const x = U.$('#bsx'); if (x) x.innerHTML = h; }
    line(ev, d) {
      const src = this.coach ? COACH : LINES[this.persona] || LINES[3];
      const arr = src[ev] || (this.coach && LINES[6][ev]); if (!arr) return '';
      const fresh = arr.filter(t => !this.used || this.used[t] !== true); // don't repeat a line until the others have been used
      const t = pick(fresh.length ? fresh : arr);
      if (!fresh.length) arr.forEach(x => { if (this.used) delete this.used[x]; });
      (this.used = this.used || {})[t] = true;
      return fill(t, d || {});
    }

    hello() { this.say(this.coach ? this.line(this.coach.mode === 'challenge' ? 'helloChallenge' : 'helloNormal', { elo: this.coach.elo }) : this.line('hello')); }
    over(o) {
      const ev = o.winner < 0 ? 'draw' : o.winner === this.seat ? 'win' : 'lose';
      setTimeout(() => this.say(this.line(ev)), 600);
    }

    // Called whenever moves or analysis change: comment on each ply once, in order.
    tick() {
      const g = this.g, moves = g.snap.moves, rev = g.rev;
      if (this.done > moves.length) this.done = moves.length; // a takeback
      while (this.done < moves.length) {
        const k = this.done, pos = g.positions[k], m = moves[k]; if (!pos || !m) return;
        const stale = k < moves.length - 2;
        if (pos.turn === this.seat) { this.done++; if (!stale) this.botPly(k, pos, m); continue; }
        // your move: wait for its rating (and, for the coach, the analysis of the reply)
        const c = rev && rev.cls[k];
        const needNext = this.coach && !g.snap.over;
        if (!c || (needNext && !rev.ana[k + 1])) return; // analysis updates call tick() again
        this.done++;
        if (!stale) this.userPly(k, pos, m, c);
      }
    }

    capInfo(pos, m) {
      const cp = m.ep != null ? pos.sq[m.ep] : pos.sq[m.t];
      return cp ? cp : null;
    }

    botPly(k, pos, m) {
      const cp = this.capInfo(pos, m), san = this.g.snap.sans[k] || '';
      if (/#$/.test(san)) return;
      const gap = k - this.lastAt;
      let ev = null, d = {};
      if (cp) {
        const prev = this.g.snap.moves[k - 1], prevPos = this.g.positions[k - 1];
        const took = prev && prev.t === m.t && prevPos && prevPos.sq[prev.t]; // you had just captured on this square
        const recapture = took && Math.abs(C2.VALUE[took.t] - C2.VALUE[cp.t]) <= 100;      // ...and this evens it out
        d = { piece: pname(cp.t), sq: C2.sqName(pos, m.t) };
        if (this.coach) ev = recapture ? 'botTrade' : 'botCap';
        else if (C2.VALUE[cp.t] >= 300 || gap > 4) ev = 'botCap';
      } else if (/\+$/.test(san) && (this.coach || Math.random() < 0.5) && !(this.lastEv === 'botCheck' && gap < 8)) ev = 'botCheck';
      if (!ev) return;
      if (!this.coach && gap < 2 && Math.random() < 0.6) return; // chatty, but not every single move
      this.lastAt = k; this.lastEv = ev; this.say(this.line(ev, d));
    }

    userPly(k, pos, m, c) {
      const g = this.g, san = g.snap.sans[k] || '', cls = c.cls, me = pos.turn;
      if (/#$/.test(san) || g.snap.over && k === g.snap.moves.length - 1 && g.snap.over.winner === me) return; // the ending gets its own line
      const piece = pos.sq[m.f], cp = this.capInfo(pos, m), sac = C2Review.isSacrifice(pos, m);
      const d = { piece: pname(cp ? cp.t : piece.t), mine: pname(piece.t) };
      const bad = cls === 'blunder' || cls === 'mistake' || cls === 'miss' || cls === 'inaccuracy';
      let ev = null;
      if (cls === 'brilliant') ev = 'brilliant';
      else if (cls === 'blunder' || cls === 'miss' || cls === 'mistake') ev = cls;
      else if (sac && !bad && !cp) ev = 'sac';
      else if (cls === 'great') ev = 'great';
      else if (cp) ev = 'capture';
      else if (cls === 'inaccuracy' && this.coach && this.coach.mode !== 'challenge' && Math.random() < 0.6) ev = 'inaccuracy';
      else if (/\+$/.test(san)) ev = 'check';
      else if (this.coach && (cls === 'best' || cls === 'excellent') && k - this.lastAt > 3 && Math.random() < 0.35) ev = 'praise';
      if (!ev) return;
      if (!this.coach) {
        if (ev === 'capture' && (C2.VALUE[cp.t] < 300 && Math.random() < 0.6)) return;
        if ((ev === 'check' || ev === 'capture') && (k - this.lastAt < 2 || ev === this.lastEv && k - this.lastAt < 8)) return;
        this.lastEv = ev;
        this.lastAt = k; this.say(this.line(ev, d)); return;
      }
      if (ev === 'check' && this.lastEv === 'check' && k - this.lastAt < 8) return;
      this.lastAt = k; this.lastEv = ev;
      this.coachSay(ev, k, pos, m, c, d, cp, sac);
    }

    // Knittens explains: what went wrong, what I can do now, and what was better.
    coachSay(ev, k, pos, m, c, d, cp, sac) {
      const g = this.g, rev = g.rev, after = g.positions[k + 1];
      let text, extra = '';
      if (ev === 'capture') {
        // an even trade if I can take straight back with something worth about the same
        const reply = rev.ana[k + 1] && rev.ana[k + 1].moves[0];
        const mine = pos.sq[m.f];
        text = this.line(reply && reply.t === m.t && Math.abs(C2.VALUE[mine.t] - C2.VALUE[cp.t]) <= 100 ? 'trade' : 'capture', d);
      } else if (ev === 'blunder' || ev === 'mistake' || ev === 'inaccuracy' || ev === 'miss') {
        text = this.line(ev, d);
        if (sac && !cp && ev !== 'miss') text = this.line('badSac', d) + ' ' + text;
        const A = rev.ana[k + 1], reply = A && A.moves[0];
        if (reply && after && ev !== 'inaccuracy') {
          const tk = after.sq[reply.t], mover = after.sq[reply.f];
          if (C2Review.isMate(A.best)) text += ' Now I have a checkmate coming.';
          else if (tk && mover) text += ' Now my ' + pname(mover.t) + ' can take your ' + pname(tk.t) + ' on ' + C2.sqName(after, reply.t) + '.';
        }
        const full = c.best && C2.legalMoves(pos).find(x => x.f === c.best.f && x.t === c.best.t);
        if (full && !(full.f === m.f && full.t === m.t)) {
          const bs = C2.san(pos, full);
          text += ev === 'miss' ? ' ' + bs + ' would have kept you on top.' : ' ' + bs + ' was better.';
          if (this.coach.mode !== 'challenge') {
            this.hint = { f: full.f, t: full.t, k };
            if (ev !== 'inaccuracy' && !g.snap.over) {
              this.offer = k;
              extra = '<div class="bsbtns"><button class="btn green sm" data-a="takeback">↶ Take it back</button><button class="btn sm" data-a="hint">💡 Show me</button><button class="btn sm" data-a="goon">Keep playing</button></div>';
            } else extra = '<div class="bsbtns"><button class="btn sm" data-a="hint">💡 Show me</button></div>';
          }
        }
      } else text = this.line(ev, d);
      this.say(text, extra);
    }

    // in Normal coach games, hold the coach's reply while a takeback is on offer
    holding() {
      if (!this.coach || this.coach.mode === 'challenge') return false;
      const g = this.g, n = g.snap.moves.length;
      if (this.offer != null && this.offer === n - 1) return true;
      // give the analysis a moment to rate your move before I reply
      if (n && this.done < n && Date.now() - (this.since || (this.since = Date.now())) < 4000) return true;
      this.since = 0; return false;
    }
    act(a) {
      const g = this.g;
      if (a === 'hint' && this.hint) { // show the position before your move, with the better move as a green arrow
        g.view = this.hint.k === g.snap.moves.length ? null : this.hint.k; g.sel = null; g.update();
        g.board.ann = { arrows: [{ f: this.hint.f, t: this.hint.t, c: 'g' }], marks: {} }; g.board.drawAnn(); return;
      }
      if (a === 'takeback') { this.offer = null; this.setExtra(''); this.say(pick(["Okay, let's try that again. Take your time!", 'Sure! Have another look.'])); g.takeBack(1); return; }
      if (a === 'goon') { this.offer = null; this.setExtra(''); g.view = null; g.update(); g.maybeBot(); }
    }
  }

  window.Coach = { Talker, Voice, knitAvatar, botAvatar, isKnit, KNIT_SVG };
})();
