/* Chess2 BoardView: DOM board with rotation, viewport cropping, click & drag moves, slide animation. */
(function () {
  'use strict';
  const FILES = 'abcdefghijklmnopqrstuvwxyz';

  class BoardView {
    constructor(el, handlers) {
      this.el = el; this.h = handlers || {}; this.m = null; this.drag = null; this.ann = { arrows: [], marks: {} };
      el.classList.add('board');
      el.addEventListener('pointerdown', e => this.down(e));
      el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('wheel', e => { if (this.h.onWheel) { e.preventDefault(); this.h.onWheel(e.deltaY > 0 ? 1 : -1); } }, { passive: false });
      this._move = e => this.moveDrag(e); this._up = e => this.up(e);
    }

    dims() {
      const m = this.m, odd = (m.rot || 0) % 2 === 1;
      const W = odd ? m.h : m.w, H = odd ? m.w : m.h;
      const v = m.view || { x0: 0, y0: 0, cols: W, rows: H };
      return { W, H, v };
    }
    // display coords -> board index
    toIdx(dx, dy) {
      const m = this.m, w = m.w, h = m.h; let x, y;
      switch (m.rot || 0) {
        case 0: x = dx; y = dy; break;
        case 1: y = h - 1 - dx; x = dy; break;
        case 2: x = w - 1 - dx; y = h - 1 - dy; break;
        default: y = dx; x = w - 1 - dy;
      }
      if (x < 0 || y < 0 || x >= w || y >= h) return -1;
      return y * w + x;
    }
    toDisp(i) {
      const m = this.m, w = m.w, h = m.h, x = i % w, y = (i / w) | 0;
      switch (m.rot || 0) {
        case 0: return [x, y];
        case 1: return [h - 1 - y, x];
        case 2: return [w - 1 - x, h - 1 - y];
        default: return [y, w - 1 - x];
      }
    }

    set(model) { this.m = model; this.render(); }

    render() {
      const m = this.m; if (!m) return;
      const { v } = this.dims();
      this.el.style.aspectRatio = v.cols + ' / ' + v.rows;
      const cw = 100 / v.cols, ch = 100 / v.rows;
      const targets = m.targets || new Map();
      let html = '';
      for (let dy = 0; dy < v.rows; dy++) {
        for (let dx = 0; dx < v.cols; dx++) {
          const i = this.toIdx(dx + v.x0, dy + v.y0);
          const st = 'left:' + (dx * cw) + '%;top:' + (dy * ch) + '%;width:calc(' + cw + '% + 0.6px);height:calc(' + ch + '% + 0.6px)';
          if (i < 0 || (m.vd && m.vd[i] && !m.showVoid)) { html += '<div class="sq void" style="' + st + '"></div>'; continue; }
          const x = i % m.w, y = (i / m.w) | 0;
          let c = 'sq ' + (((x + y) & 1) ? 'dk' : 'lt');
          if (m.last && (m.last.f === i || m.last.t === i)) c += ' last';
          if (m.sel === i) c += ' sel';
          if (m.check === i) c += ' check';
          if (m.marks && m.marks[i]) c += ' ' + m.marks[i];
          if (m.extra) { const e = m.extra(i); if (e) c += ' ' + e; }
          html += '<div class="' + c + '" data-i="' + i + '" style="' + st + '">';
          if (m.overlay) { const o = m.overlay(i); if (o) html += o; }
          const p = m.sq[i];
          if (p && !(m.hidden && m.hidden(i))) {
            const col = m.colorOf(p);
            let pc = 'pc ' + C2Pieces.cls(p.t, col);
            if (this.drag && this.drag.from === i && this.drag.moved) pc += ' ghosted';
            html += '<div class="' + pc + '" data-p="' + i + '"></div>';
            if (m.cooldown) { const f = m.cooldown(i); if (f > 0) html += '<div class="cd" style="--a:' + Math.round(f * 360) + 'deg"></div>'; }
          }
          const tg = targets.get(i);
          if (tg) html += tg === 'cap' ? '<div class="ring"></div>' : '<div class="dot"></div>';
          if (m.coords) {
            const lt = !((x + y) & 1);
            if (dy === v.rows - 1) html += '<span class="cf ' + (lt ? 'on-lt' : 'on-dk') + '">' + FILES[x] + '</span>';
            if (dx === 0) html += '<span class="cr ' + (lt ? 'on-lt' : 'on-dk') + '">' + (m.h - y) + '</span>';
          }
          html += '</div>';
        }
      }
      this.el.innerHTML = html;
      this.drawAnn();
      // keep any slide that was still running when the board redrew, continuing exactly where it was
      const now = performance.now();
      this.active = (this.active || []).filter(a => now - a.start < a.ms && m.sq[a.t] && m.sq[a.t].t === a.pt);
      if (m.anim) {
        const list = Array.isArray(m.anim) ? m.anim : [m.anim]; m.anim = null;
        for (const a of list) {
          if (!m.sq[a.t]) continue;
          this.active = this.active.filter(x => x.t !== a.t);
          this.active.push({ f: a.f, t: a.t, cap: a.cap, pt: m.sq[a.t].t, start: now, ms: a.ms || BoardView.SLIDE_MS });
        }
      }
      for (const a of this.active) this.runSlide(a, now - a.start);
      if (this.snapBack) { const sb = this.snapBack; this.snapBack = null; this.slideFromPx(sb.i, sb.dx, sb.dy); }
    }

    // animate the piece on square a.t as if it is travelling from square a.f; fade out a captured piece
    runSlide(a, elapsed) {
      const pe = this.el.querySelector('[data-p="' + a.t + '"]');
      const sqEl = this.el.querySelector('[data-i="' + a.t + '"]');
      if (a.cap && sqEl && this.m.colorOf) {
        const ghost = document.createElement('div');
        ghost.className = 'pc ' + C2Pieces.cls(a.cap.t, this.m.colorOf(a.cap));
        ghost.style.zIndex = 1;
        sqEl.appendChild(ghost);
        const fa = ghost.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 1, offset: 0.55 }, { opacity: 0, transform: 'scale(.8)' }], { duration: a.ms, fill: 'forwards' });
        fa.currentTime = elapsed;
        fa.onfinish = () => ghost.remove();
      }
      if (!pe || a.f == null) return;
      const [fx, fy] = this.toDisp(a.f), [tx, ty] = this.toDisp(a.t);
      pe.style.zIndex = 6;
      const an = pe.animate([
        { transform: 'translate(' + ((fx - tx) * 100) + '%,' + ((fy - ty) * 100) + '%)' },
        { transform: 'translate(0,0)' }
      ], { duration: a.ms, easing: 'cubic-bezier(.3,.05,.25,1)' });
      an.currentTime = elapsed;
      an.onfinish = () => { pe.style.zIndex = ''; };
    }
    slideFromPx(i, dx, dy) {
      const pe = this.el.querySelector('[data-p="' + i + '"]'); if (!pe) return;
      pe.style.zIndex = 6;
      pe.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0,0)' }], { duration: 220, easing: 'cubic-bezier(.3,.05,.25,1)' }).onfinish = () => { pe.style.zIndex = ''; };
    }

    sqAt(e) {
      const r = this.el.getBoundingClientRect(), { v } = this.dims();
      const dx = Math.floor((e.clientX - r.left) / r.width * v.cols), dy = Math.floor((e.clientY - r.top) / r.height * v.rows);
      if (dx < 0 || dy < 0 || dx >= v.cols || dy >= v.rows) return -1;
      return this.toIdx(dx + v.x0, dy + v.y0);
    }

    annColor(e) {
      if (e.shiftKey) return 'g'; if (e.ctrlKey || e.metaKey) return 'r2'; if (e.altKey) return 'b'; return 'o';
    }
    clearAnn() {
      if (!this.ann.arrows.length && !Object.keys(this.ann.marks).length) return;
      this.ann = { arrows: [], marks: {} }; this.drawAnn();
    }
    drawAnn() {
      const old = this.el.querySelector('svg.ann'); if (old) old.remove();
      this.el.querySelectorAll('.annsq').forEach(x => x.remove());
      if (!this.m) return;
      const { v } = this.dims();
      for (const k in this.ann.marks) {
        const sq = this.el.querySelector('[data-i="' + k + '"]');
        if (sq) { const d = document.createElement('div'); d.className = 'annsq c-' + this.ann.marks[k]; sq.insertBefore(d, sq.firstChild); }
      }
      if (!this.ann.arrows.length) return;
      const COL = { o: 'rgba(255,170,0,.8)', g: 'rgba(159,207,63,.8)', r2: 'rgba(248,85,63,.8)', b: 'rgba(72,193,249,.8)' };
      let body = '';
      for (const a of this.ann.arrows) {
        const [fx, fy] = this.toDisp(a.f), [tx, ty] = this.toDisp(a.t);
        const p0 = [fx - v.x0 + .5, fy - v.y0 + .5], p2 = [tx - v.x0 + .5, ty - v.y0 + .5];
        const dx = Math.abs(tx - fx), dy = Math.abs(ty - fy);
        const pts = [p0];
        if ((dx === 1 && dy === 2) || (dx === 2 && dy === 1) || (dx === 1 && dy === 3) || (dx === 3 && dy === 1)) {
          pts.push(dy > dx ? [p0[0], p2[1]] : [p2[0], p0[1]]); // L-shaped arrow for leaping pieces
        }
        pts.push(p2);
        const a1 = pts[pts.length - 2], dir = [p2[0] - a1[0], p2[1] - a1[1]], len = Math.hypot(dir[0], dir[1]) || 1;
        const ux = dir[0] / len, uy = dir[1] / len, head = 0.42, hw = 0.3;
        const end = [p2[0] - ux * head, p2[1] - uy * head];
        const start = pts.length === 2 ? [p0[0] + ux * 0.28, p0[1] + uy * 0.28] : p0;
        const line = [start].concat(pts.slice(1, -1)).concat([end]).map(p => p[0].toFixed(3) + ',' + p[1].toFixed(3)).join(' ');
        const c = COL[a.c] || COL.o;
        body += '<polyline points="' + line + '" fill="none" stroke="' + c + '" stroke-width="0.2" stroke-linejoin="miter"/>' +
          '<polygon fill="' + c + '" points="' + p2[0] + ',' + p2[1] + ' ' + (end[0] - uy * hw) + ',' + (end[1] + ux * hw) + ' ' + (end[0] + uy * hw) + ',' + (end[1] - ux * hw) + '"/>';
      }
      this.el.insertAdjacentHTML('beforeend', '<svg class="ann" viewBox="0 0 ' + v.cols + ' ' + v.rows + '" preserveAspectRatio="none">' + body + '</svg>');
    }

    down(e) {
      if (!this.m) return;
      if (e.button === 2 && this.h.onRight) { const i = this.sqAt(e); if (i >= 0) this.h.onRight(i); e.preventDefault(); return; } // sandbox editor: remove
      if (e.button === 2) {
        // right-click cancels queued premoves first (like chess.com); otherwise it draws
        if (this.h.onCancelPre && this.h.onCancelPre()) { e.preventDefault(); return; }
        const i = this.sqAt(e); if (i < 0) return;
        const c = this.annColor(e);
        const upR = ev => {
          window.removeEventListener('pointerup', upR);
          if (ev.button !== 2) return;
          const j = this.sqAt(ev);
          if (j < 0 || j === i) {
            if (this.ann.marks[i] === c) delete this.ann.marks[i]; else this.ann.marks[i] = c;
          } else {
            const k = this.ann.arrows.findIndex(a => a.f === i && a.t === j);
            if (k >= 0 && this.ann.arrows[k].c === c) this.ann.arrows.splice(k, 1);
            else { if (k >= 0) this.ann.arrows.splice(k, 1); this.ann.arrows.push({ f: i, t: j, c }); }
          }
          this.drawAnn();
        };
        window.addEventListener('pointerup', upR);
        return;
      }
      if (e.button !== 0) return;
      this.clearAnn();
      const i = this.sqAt(e); if (i < 0) return;
      const m = this.m;
      if (m.sel != null && m.targets && m.targets.has(i)) { this.h.onMove && this.h.onMove(m.sel, i); return; }
      if (m.free && m.sel != null && i !== m.sel && !(m.pickable && m.pickable(i))) { this.h.onMove && this.h.onMove(m.sel, i); return; } // editor: put it anywhere
      if (m.pickable && m.pickable(i)) {
        const wasSel = m.sel === i;
        this.h.onSelect && this.h.onSelect(i);
        const r = this.el.getBoundingClientRect(), { v } = this.dims();
        this.drag = { from: i, wasSel, x: e.clientX, y: e.clientY, moved: false, size: r.width / v.cols };
      } else {
        if (this.h.onTap) { this.h.onTap(i); return; } // editor tools (place / erase)
        this.h.onSelect && this.h.onSelect(null);
        if (this.h.onPan) this.drag = { pan: true, x: e.clientX, y: e.clientY, acc: [0, 0] };
        else return;
      }
      window.addEventListener('pointermove', this._move);
      window.addEventListener('pointerup', this._up);
    }

    moveDrag(e) {
      const d = this.drag; if (!d) return;
      if (d.pan) {
        const r = this.el.getBoundingClientRect(), { v } = this.dims(), cs = r.width / v.cols;
        const ddx = Math.trunc((d.x - e.clientX) / cs), ddy = Math.trunc((d.y - e.clientY) / cs);
        if (ddx || ddy) { d.x -= ddx * cs; d.y -= ddy * cs; this.h.onPan(ddx, ddy); }
        return;
      }
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      if (!d.moved) {
        d.moved = true;
        const src = this.el.querySelector('[data-p="' + d.from + '"]');
        if (!src) return;
        const g = src.cloneNode(); g.classList.add('dragging');
        g.style.width = g.style.height = d.size + 'px';
        document.body.appendChild(g); d.ghost = g; src.classList.add('ghosted');
        requestAnimationFrame(() => g.classList.add('lifted'));
      }
      if (d.ghost) { d.ghost.style.left = (e.clientX - d.size / 2) + 'px'; d.ghost.style.top = (e.clientY - d.size / 2) + 'px'; }
      const i = this.sqAt(e);
      this.el.querySelectorAll('.hover').forEach(x => x.classList.remove('hover'));
      if (i >= 0) { const s = this.el.querySelector('[data-i="' + i + '"]'); if (s) s.classList.add('hover'); }
    }

    up(e) {
      window.removeEventListener('pointermove', this._move);
      window.removeEventListener('pointerup', this._up);
      const d = this.drag; this.drag = null;
      if (!d || d.pan) return;
      if (d.ghost) d.ghost.remove();
      const i = this.sqAt(e);
      if (d.moved) {
        if (i >= 0 && i !== d.from && this.m.targets && this.m.targets.has(i)) { this.h.onMove && this.h.onMove(d.from, i, true); return; }
        if (this.m.free && i !== d.from) { this.h.onMove && this.h.onMove(d.from, i, true); return; } // editor: anywhere, or off the board (-1) to remove
        const src = this.el.querySelector('[data-i="' + d.from + '"]');
        if (src) { const r = src.getBoundingClientRect(); this.snapBack = { i: d.from, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) }; }
        this.render();
      } else if (d.wasSel) { this.h.onSelect && this.h.onSelect(null); }
    }
  }

  BoardView.SLIDE_MS = 300;
  window.BoardView = BoardView;
})();
