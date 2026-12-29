/* ==== kitchen rig v7: the hand is the hero. Sleeve + readable hand + knife in the hand, food on the board ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svgEl = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const girlOf = s => document.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB');
  const tsetOf = s => { const v = svgEl(); return v && v.querySelector('.tset[data-seat="' + s + '"]'); };
  const toolOf = (s, k) => { const t = tsetOf(s); return t && t.querySelector('.tool[data-k="' + k + '"]'); };
  const toUser = p => { const v = svgEl(); const m = v.getScreenCTM(); if (!m) return p; const q = v.createSVGPoint(); q.x = p.x; q.y = p.y; return q.matrixTransform(m.inverse()); };
  const boxUser = el => { const v = svgEl(); const r = el.getBoundingClientRect(); const a = toUser({ x: r.left, y: r.top }), b = toUser({ x: r.right, y: r.bottom }); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, w: b.x - a.x, h: b.y - a.y }; };

  const css = document.createElement('style');
  css.textContent = `
.hands{display:none !important}
.rigset{pointer-events:none}
.rigset .sleeve{stroke:url(#skin);stroke-width:11;stroke-linecap:round;fill:none}
.rigset .cuff{stroke:url(#dress);stroke-width:12;stroke-linecap:round;fill:none}
.rigset .palm{fill:#ffd9bf;stroke:#d9946f;stroke-width:1.1;stroke-linejoin:round}
.rigset .thumb{fill:#ffd9bf;stroke:#d9946f;stroke-width:1;stroke-linejoin:round}
.rigset .finger{fill:#ffd9bf;stroke:#d9946f;stroke-width:1;stroke-linejoin:round}
.rigset .blade{fill:#e9eef2;stroke:#8d979f;stroke-width:1}
.rigset .bolster{fill:#4a3122}
.rigset .boardfood{stroke:#a8331f;stroke-width:.5}
.tool.on .knifeBlade{display:none !important}
.tool[data-k="cut"]>path[fill="#e5492f"],.tool[data-k="cut"]>path[fill="#c33a22"],.tool[data-k="cut"]>g[fill="#e5492f"]{display:none}
.gw.work .girlA,.gw.work .girlB{rotate:-3deg;transform-origin:50% 96%}
`;
  document.head.appendChild(css);

  /* ---- tools draw in front of the girl: she stands behind her counter ---- */
  function raiseTools() {
    const v = svgEl(); if (!v) return;
    const fire = v.querySelector('.fire-layer[data-seat="0"]');
    if (!fire) return;
    [0, 1].forEach(s => { const t = tsetOf(s); if (t) v.insertBefore(t, fire); });
  }

  /* ---- shoulder anchors inside the girl ---- */
  const shm = {};
  function markers(s) {
    if (shm[s] && shm[s].every(m => m.isConnected)) return shm[s];
    const g = girlOf(s); if (!g) return null;
    const a = mk('circle', { cx: 324, cy: 116, r: .6, fill: 'none' });
    const b = mk('circle', { cx: 276, cy: 116, r: .6, fill: 'none' });
    g.appendChild(a); g.appendChild(b); shm[s] = [a, b]; return shm[s];
  }
  function shoulder(s, grip) {
    const m = markers(s); if (!m) return null;
    const p0 = toUser(rectCenter(m[0])), p1 = toUser(rectCenter(m[1]));
    if (!grip) return p1;
    return (Math.hypot(p0.x - grip.x, p0.y - grip.y) <= Math.hypot(p1.x - grip.x, p1.y - grip.y)) ? p0 : p1;
  }
  function rectCenter(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  /* ---- rig elements ---- */
  const rigs = {};
  function rig(s) {
    if (rigs[s] && rigs[s].root.isConnected) return rigs[s];
    const v = svgEl(); if (!v) return null;
    let host = v.querySelector('.rigset[data-seat="' + s + '"]');
    if (!host) { host = mk('g', { class: 'rigset', 'data-seat': s }); v.appendChild(host); }
    host.innerHTML = '';
    const cuff = mk('path', { class: 'cuff' }), sleeve = mk('path', { class: 'sleeve' });
    const hand = mk('g', { class: 'hand' });
    hand.innerHTML =
      '<path class="palm" d="M-4.6 -5.4 q5.2 -1.6 9.2 .8 q2.6 1.8 1.6 5.2 q-.9 3.4 -4.6 3.6 q-4.4 .3 -6.4 -2.6 q-1.6 -2.6 .2 -7 z"/>' +
      '<path class="thumb" d="M-3.2 -1.4 q-4.4 -1.6 -5 2.2 q-.4 3 3.6 3.4 q2.6 .3 3.4 -1.6 z"/>' +
      '<path class="finger" d="M3.4 4.2 q3.6 1.4 3 4.4 q-.6 2.6 -3.6 2 q-2.8 -.6 -2.6 -3.4 z"/>' +
      '<path class="finger" d="M-1.4 4.8 q3.4 1.2 2.8 4.2 q-.6 2.6 -3.6 2 q-2.6 -.6 -2.4 -3.2 z"/>';
    const knife = mk('g', { class: 'knifeG' });
    knife.innerHTML = '<rect class="bolster" x="-2.8" y="-3.2" width="5.6" height="4" rx="1.4"/>' +
      '<path class="blade" d="M-2.6 -0.2 h5.2 l-1.1 11.4 q-1.5 1.6 -3 0 z"/>';
    const board = mk('g', { class: 'boardG' });
    const root = mk('g', {});
    root.appendChild(cuff); root.appendChild(sleeve); root.appendChild(board); root.appendChild(hand); root.appendChild(knife);
    host.appendChild(root);
    rigs[s] = { root: host, cuff, sleeve, hand, knife, board };
    return rigs[s];
  }

  /* ---- food on the board, placed from the board's own box ---- */
  const FOOD = {};
  function buildFood(s) {
    const cut = toolOf(s, 'cut'); if (!cut) return;
    const R = rig(s); if (!R) return;
    const boardEl = cut.querySelector('rect'); if (!boardEl) return;
    const b = boxUser(boardEl);
    const g = R.board;
    if (!FOOD[s]) {
      g.innerHTML =
        '<g class="whole"><ellipse class="boardfood" rx="6.4" ry="5.6" fill="#e5492f"/>' +
        '<path d="M0 -5.2 q1.8 -3 3.4 -1.8 q-1.6 2.1 -3.4 1.8" fill="#4a9a52"/>' +
        '<ellipse cx="-2" cy="-1" rx="1.6" ry="2.4" fill="#f2826a" opacity=".9"/></g>' +
        '<g class="onion"><ellipse class="boardfood" rx="5.6" ry="5" fill="#f2e6d2"/><path d="M0 -4.6 q-1.6 -2.4 0 -3.4 q1.6 1 0 3.4" fill="#9db87a"/></g>' +
        '<g class="pieces">' + Array.from({ length: 6 }, (_, i) =>
          '<g class="pc" data-p="' + i + '" opacity="0"><rect x="-3.8" y="-3.4" width="7.6" height="6.8" rx="2" fill="' + ['#e5492f', '#f2826a', '#e5492f', '#f2e6d2', '#e8892f', '#f2e6d2'][i] + '"/></g>').join('') + '</g>';
      FOOD[s] = true;
    }
    /* board centre, food sits on its top face */
    const cx = b.cx, cy = b.y1 + b.h * 0.42;
    const whole = g.querySelector('.whole'), onion = g.querySelector('.onion'), pcs = g.querySelectorAll('.pc');
    if (whole) whole.setAttribute('transform', 'translate(' + (cx - 6).toFixed(1) + ',' + (cy - 3).toFixed(1) + ')');
    if (onion) onion.setAttribute('transform', 'translate(' + (cx + 7).toFixed(1) + ',' + (cy - 1).toFixed(1) + ')');
    const spots = [[-11, 1], [-4, 2], [3, 1], [10, 2], [-7, -3], [7, -2]];
    pcs.forEach((p, i) => p.setAttribute('transform', 'translate(' + (cx + spots[i][0]).toFixed(1) + ',' + (cy + spots[i][1]).toFixed(1) + ') rotate(' + ((i % 2 ? 8 : -6)) + ')'));
  }

  /* ---- work state ---- */
  const W = {};
  function startWork(s, k) { buildFood(s); W[s] = { k: k, t0: performance.now(), pieces: 0, lastChop: -1 }; }
  function endWork(s) {
    const w = W[s]; if (!w) return;
    if (w.k === 'cut') flyPieces(s, w.pieces);
    W[s] = null;
  }

  /* ---- pieces fly from the board to her own plate ---- */
  const flying = [];
  function flyPieces(s, n) {
    if (!n) return;
    const v = svgEl(), cut = toolOf(s, 'cut'), plate = toolOf(s, 'serve');
    if (!v || !cut || !plate) return;
    const R = rig(s); if (!R) return;
    const pcs = R.board.querySelectorAll('.pc');
    const pb = boxUser(plate);
    for (let i = 0; i < Math.min(n, pcs.length); i++) {
      const g = pcs[i].cloneNode(true);
      g.setAttribute('opacity', '1');
      const m = pcs[i].getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/);
      const x0 = m ? +m[1] : 0, y0 = m ? +m[2] : 0;
      const el = mk('g', {}); el.appendChild(g); v.appendChild(el);
      flying.push({ el, x0, y0, x1: pb.cx, y1: pb.cy, t0: performance.now() + i * 80, dur: 600, arc: 24 + i * 3 });
    }
  }
  function tickFly(now) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      if (now < f.t0) { f.el.setAttribute('opacity', '0'); continue; }
      const p = Math.min(1, (now - f.t0) / f.dur);
      f.el.setAttribute('opacity', '1');
      const x = f.x0 + (f.x1 - f.x0) * p, y = f.y0 + (f.y1 - f.y0) * p - Math.sin(Math.PI * p) * f.arc;
      f.el.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + (p * 160).toFixed(0) + ')');
      if (p >= 1) { f.el.remove(); flying.splice(i, 1); }
    }
  }

  /* ---- grip points, read from the live tool ---- */
  function gripPoint(s, k) {
    const t = toolOf(s, k); if (!t) return null;
    const tset = tsetOf(s);
    if (k === 'cut') {
      const b = boxUser(t.querySelector('rect'));
      return { x: b.cx, y: b.y1 - 7 };
    }
    if (k === 'hand') { const b = t.querySelector('.hbv'); return b ? boxUser(b) : null; }
    const el = { mix: 'path', stove: 'ellipse', serve: 'ellipse' }[k];
    const n = el ? t.querySelector(el) : null;
    if (n) { const bb = boxUser(n); return { x: bb.cx, y: bb.y1 + bb.h * .3 }; }
    return null;
  }

  function chopY(t) {
    const CH = .46, ph = (t % CH) / CH;
    if (ph < .34) return -9 + (ph / .34) * 18;
    if (ph < .46) return 9;
    return 9 - ((ph - .46) / .54) * 18;
  }

  function draw(s, now) {
    const R = rig(s); if (!R) return;
    const w = W[s];
    let k = w ? w.k : null, t = w ? (now - w.t0) : 0;
    if (window.__wf && window.__wf.seat === s) { k = window.__wf.k; t = window.__wf.t * 1000; }

    let grip = null;
    if (k === 'cut') {
      const cut = toolOf(s, 'cut');
      const blade = cut && cut.querySelector('.knifeBlade');
      const y = chopY(t / 1000);
      if (blade) blade.setAttribute('transform', 'translate(0,' + y.toFixed(2) + ')');
      grip = gripPoint(s, 'cut');
      if (w && cut) {
        const contact = y >= 8.6;
        if (contact && w.lastChop !== Math.floor(t / 460)) { w.lastChop = Math.floor(t / 460); w.pieces = Math.min(6, w.pieces + 1); }
        const whole = R.board.querySelector('.whole'), onion = R.board.querySelector('.onion');
        const pcs = R.board.querySelectorAll('.pc');
        if (whole) whole.style.opacity = w.pieces > 0 ? '0' : '1';
        if (onion) onion.style.opacity = w.pieces > 1 ? '0' : '1';
        pcs.forEach((p, i) => p.setAttribute('opacity', i < w.pieces ? '1' : '0'));
      }
    } else if (k === 'mix') {
      const mix = toolOf(s, 'mix');
      const jar = mix && mix.querySelector('path');
      const b = jar ? boxUser(jar) : null;
      grip = b ? { x: b.cx + Math.sin(t / 180) * 2, y: b.y1 + 4 } : null;
      if (mix && w) {
        const p = Math.min(1, t / 1750);
        const swirl = mix.querySelector('.swirl');
        if (swirl) swirl.setAttribute('opacity', String(Math.max(0, 1 - p * 1.4)));
      }
    } else if (k === 'hand') {
      const tset = tsetOf(s); const hb = toolOf(s, 'hand');
      const b = hb && boxUser(hb.querySelector('.hbv'));
      grip = b ? { x: b.cx, y: b.y1 + 2 + Math.sin(t / 110) * 1.6 } : null;
    } else if (k === 'stove') {
      const pot = toolOf(s, 'stove');
      const b = pot && boxUser(pot.querySelector('.charbody') || pot);
      grip = b ? { x: b.cx + Math.sin(t / 240) * 4, y: b.y1 + 3 } : null;
    } else if (k === 'serve') {
      const pl = toolOf(s, 'serve');
      const b = pl && boxUser(pl);
      grip = b ? { x: b.cx, y: b.y1 + 2 } : null;
    }
    if (!grip) {
      const sh0 = shoulder(s, null);
      grip = sh0 ? { x: sh0.x + (s === 0 ? 26 : -26), y: sh0.y + 24 } : null;
    }
    if (!grip) return;

    const sh = shoulder(s, grip); if (!sh) return;

    /* short sleeve: shoulder -> wrist, always behind the hand */
    const dx = grip.x - sh.x, dy = grip.y - sh.y, d = Math.hypot(dx, dy) || .001;
    const wristR = 6.5;
    const wx = grip.x - dx / d * wristR, wy = grip.y - dy / d * wristR;
    R.sleeve.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + wx.toFixed(1) + ' ' + wy.toFixed(1));
    R.cuff.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + (sh.x + (wx - sh.x) * .45).toFixed(1) + ' ' + (sh.y + (wy - sh.y) * .45).toFixed(1));
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    R.hand.setAttribute('transform', 'translate(' + grip.x.toFixed(1) + ',' + grip.y.toFixed(1) + ') rotate(' + (ang - 90).toFixed(1) + ') scale(1.25)');

    /* the knife: handle inside the hand, blade pointing down at the board */
    if (k === 'cut') {
      const tilt = -10 + (chopY(t / 1000) + 9) * 0.8;
      R.knife.setAttribute('opacity', '1');
      R.knife.setAttribute('transform', 'translate(' + (grip.x + 1).toFixed(1) + ',' + (grip.y + 2).toFixed(1) + ') rotate(' + tilt.toFixed(1) + ') scale(1.3)');
    } else R.knife.setAttribute('opacity', '0');
  }

  let last = 0;
  function loop(now) {
    try {
      raiseTools();
      for (const s of [0, 1]) {
        if (!girlOf(s)) continue;
        draw(s, now);
      }
      tickFly(now);
    } catch (e) { }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function scan() {
    if (window.__wf) return;
    for (const s of [0, 1]) {
      const tset = tsetOf(s); if (!tset) continue;
      const held = tset.querySelector('.tool.held');
      const cur = W[s];
      if (held) {
        const k = held.getAttribute('data-k');
        if (!cur || cur.k !== k || performance.now() - cur.t0 > 2600) startWork(s, k);
      } else if (cur) endWork(s);
    }
  }
  setInterval(scan, 80);

  window.__rig = { start: startWork, end: endWork, state: W, food: buildFood };
})();
