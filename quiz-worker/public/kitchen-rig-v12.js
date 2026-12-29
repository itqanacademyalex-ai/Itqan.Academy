/* ==== kitchen rig v11: drawn poses, not IK. Three hand-authored arm poses cross-faded through the chop ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svgEl = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const girlOf = s => document.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB');
  const tsetOf = s => { const v = svgEl(); return v && v.querySelector('.tset[data-seat="' + s + '"]'); };
  const toolOf = (s, k) => { const t = tsetOf(s); return t && t.querySelector('.tool[data-k="' + k + '"]'); };
  const toUser = p => { const v = svgEl(); const m = v.getScreenCTM(); if (!m) return p; const q = v.createSVGPoint(); q.x = p.x; q.y = p.y; return q.matrixTransform(m.inverse()); };
  const boxUser = el => { const r = el.getBoundingClientRect(); const a = toUser({ x: r.left, y: r.top }), b = toUser({ x: r.right, y: r.bottom }); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, w: b.x - a.x, h: b.y - a.y }; };

  const css = document.createElement('style');
  css.textContent = `
.hands{display:none !important}
.rigset{pointer-events:none}
.rigset .sleeve{stroke:url(#skin);stroke-width:10.5;stroke-linecap:round;fill:none}
.rigset .cuff{stroke:url(#dress);stroke-width:11.5;stroke-linecap:round;fill:none}
.rigset .palm{fill:#ffd9bf;stroke:#c9885f;stroke-width:1.2;stroke-linejoin:round}
.rigset .thumb{fill:#ffd9bf;stroke:#c9885f;stroke-width:1.1;stroke-linejoin:round}
.rigset .finger{fill:#ffd9bf;stroke:#c9885f;stroke-width:1.1;stroke-linejoin:round}
.rigset .blade{fill:#dfe6ec;stroke:#6f7a84;stroke-width:.9;stroke-linejoin:round}
.rigset .edge{stroke:#ffffff;stroke-width:.9;fill:none;opacity:.9}
.rigset .handle{fill:#2f2118;stroke:#1b120c;stroke-width:.7}
.rigset .pose{transition:opacity .05s linear}
.tool.on .knifeBlade{display:none !important}
.tool[data-k="cut"]>path[fill="#e5492f"],.tool[data-k="cut"]>path[fill="#c33a22"],.tool[data-k="cut"]>g[fill="#e5492f"]{display:none}
.gw.work .girlA,.gw.work .girlB{rotate:-3deg;transform-origin:50% 96%}
`;
  document.head.appendChild(css);

  function raiseTools() {
    const v = svgEl(); if (!v) return;
    const fire = v.querySelector('.fire-layer[data-seat="0"]');
    if (!fire) return;
    [0, 1].forEach(s => { const t = tsetOf(s); if (t) v.insertBefore(t, fire); });
  }

  const shm = {};
  function markers(s) {
    if (shm[s] && shm[s].every(m => m.isConnected)) return shm[s];
    const g = girlOf(s); if (!g) return null;
    const a = mk('circle', { cx: 324, cy: 116, r: .6, fill: 'none' });
    const b = mk('circle', { cx: 276, cy: 116, r: .6, fill: 'none' });
    g.appendChild(a); g.appendChild(b); shm[s] = [a, b]; return shm[s];
  }
  const rectCenter = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  function shoulder(s, near) {
    const m = markers(s); if (!m) return null;
    const p0 = toUser(rectCenter(m[0])), p1 = toUser(rectCenter(m[1]));
    if (!near) return p1;
    return (Math.hypot(p0.x - near.x, p0.y - near.y) <= Math.hypot(p1.x - near.x, p1.y - near.y)) ? p0 : p1;
  }

  /* one drawn pose: sleeve, hand, chef's knife */
  function buildPose(withKnife) {
    const g = mk('g', { class: 'pose' });
    const cuff = mk('path', { class: 'cuff' }), sleeve = mk('path', { class: 'sleeve' });
    const hand = mk('g', {});
    hand.innerHTML =
      '<path class="palm" d="M-4.8 -5.6 q5.6 -1.8 9.6 1 q2.6 2 1.6 5.4 q-1 3.4 -4.8 3.6 q-4.6 .3 -6.6 -2.8 q-1.6 -2.8 .2 -7.2 z"/>' +
      '<path class="thumb" d="M-3.4 -1.2 q-4.6 -1.8 -5.2 2.2 q-.4 3.2 3.8 3.6 q2.8 .3 3.6 -1.8 z"/>' +
      '<path class="finger" d="M3.2 4.4 q3.8 1.4 3.2 4.6 q-.7 2.8 -3.8 2.1 q-3 -.7 -2.8 -3.6 z"/>' +
      '<path class="finger" d="M-1.6 5 q3.6 1.3 3 4.4 q-.7 2.7 -3.8 2.1 q-2.8 -.6 -2.6 -3.4 z"/>';
    const knife = mk('g', {});
    /* a real chef's knife: wide triangular blade with a bright edge, dark handle */
    knife.innerHTML =
      '<path class="blade" d="M-1.6 -1.8 h6.4 q1.2 0 1.2 1.4 l-1 13.6 q-3.4 3.4 -6.8 .6 z"/>' +
      '<path class="edge" d="M5.2 0 q1 6.4 -1.6 12.4"/>' +
      '<rect class="handle" x="-3.6" y="-6.4" width="6.6" height="5.2" rx="2.2"/>';
    g.appendChild(cuff); g.appendChild(sleeve);
    if (withKnife) g.appendChild(knife);
    g.appendChild(hand);
    return { g, cuff, sleeve, hand, knife: withKnife ? knife : null };
  }

  const rigs = {};
  function rig(s) {
    if (rigs[s] && rigs[s].root.isConnected) return rigs[s];
    const v = svgEl(); if (!v) return null;
    let host = v.querySelector('.rigset[data-seat="' + s + '"]');
    if (!host) { host = mk('g', { class: 'rigset', 'data-seat': s }); v.appendChild(host); }
    host.innerHTML = '';
    const A = buildPose(true), B = buildPose(true), C = buildPose(true), W = buildPose(false);
    const board = mk('g', { class: 'boardG' });
    const root = mk('g', {});
    [board, A.g, B.g, C.g, W.g].forEach(n => root.appendChild(n));
    host.appendChild(root);
    rigs[s] = { root: host, board, A, B, C, W };
    return rigs[s];
  }

  /* ---- food on the board ---- */
  const FOOD = {};
  function buildFood(s) {
    const cut = toolOf(s, 'cut'); const R = rig(s);
    if (!cut || !R) return;
    const boardEl = cut.querySelector('rect'); if (!boardEl) return;
    const b = boxUser(boardEl);
    const g = R.board;
    if (!FOOD[s]) {
      g.innerHTML =
        '<g class="whole"><ellipse class="boardfood" rx="6.6" ry="5.8" fill="#e5492f"/>' +
        '<path d="M0 -5.4 q1.8 -3 3.4 -1.8 q-1.6 2.1 -3.4 1.8" fill="#4a9a52"/>' +
        '<ellipse cx="-2.2" cy="-1" rx="1.7" ry="2.5" fill="#f2826a" opacity=".9"/></g>' +
        '<g class="onion"><ellipse class="boardfood" rx="5.6" ry="5" fill="#f4e8d4"/><path d="M0 -4.6 q-1.6 -2.4 0 -3.4 q1.6 1 0 3.4" fill="#9db87a"/></g>' +
        '<g class="pieces">' + Array.from({ length: 6 }, (_, i) =>
          '<g class="pc" data-p="' + i + '" opacity="0"><rect x="-3.9" y="-3.5" width="7.8" height="7" rx="2.2" fill="' + ['#e5492f', '#f2826a', '#e5492f', '#f4e8d4', '#e8892f', '#f4e8d4'][i] + '"/></g>').join('') + '</g>';
      FOOD[s] = true;
    }
    const cx = b.cx + 12, cy = b.y1 + b.h * 0.45;
    const whole = g.querySelector('.whole'), onion = g.querySelector('.onion'), pcs = g.querySelectorAll('.pc');
    if (whole) whole.setAttribute('transform', 'translate(' + (cx - 7).toFixed(1) + ',' + (cy - 2).toFixed(1) + ')');
    if (onion) onion.setAttribute('transform', 'translate(' + (cx + 6).toFixed(1) + ',' + (cy - 1).toFixed(1) + ')');
    const spots = [[-11, 1], [-3, 2], [5, 1], [11, 2], [-7, -3], [7, -2]];
    pcs.forEach((p, i) => p.setAttribute('transform', 'translate(' + (cx + spots[i][0]).toFixed(1) + ',' + (cy + spots[i][1]).toFixed(1) + ') rotate(' + (i % 2 ? 8 : -6) + ')'));
  }

  const W = {};
  function startWork(s, k) { buildFood(s); W[s] = { k: k, t0: performance.now(), pieces: 0, lastChop: -1 }; }
  function endWork(s) {
    const w = W[s]; if (!w) return;
    if (w.k === 'cut') flyPieces(s, w.pieces);
    W[s] = null;
  }

  const flying = [];
  function flyPieces(s, n) {
    if (!n) return;
    const v = svgEl(), plate = toolOf(s, 'serve'), R = rig(s);
    if (!v || !plate || !R) return;
    const pcs = R.board.querySelectorAll('.pc');
    const pb = boxUser(plate);
    for (let i = 0; i < Math.min(n, pcs.length); i++) {
      const g = pcs[i].cloneNode(true); g.setAttribute('opacity', '1');
      const m = (pcs[i].getAttribute('transform') || '').match(/translate\(([-\d.]+),([-\d.]+)\)/);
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

  function paint(P, sh, wrist, handRot, knifeRot, opacity) {
    P.g.setAttribute('opacity', opacity.toFixed(2));
    if (opacity <= 0.01) return;
    const dx = wrist.x - sh.x, dy = wrist.y - sh.y, d = Math.hypot(dx, dy) || .001;
    const wx = wrist.x - dx / d * 6, wy = wrist.y - dy / d * 6;
    P.sleeve.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + wx.toFixed(1) + ' ' + wy.toFixed(1));
    P.cuff.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + (sh.x + (wx - sh.x) * .5).toFixed(1) + ' ' + (sh.y + (wy - sh.y) * .5).toFixed(1));
    P.hand.setAttribute('transform', 'translate(' + wrist.x.toFixed(1) + ',' + wrist.y.toFixed(1) + ') rotate(' + handRot.toFixed(0) + ') scale(1.2)');
    if (P.knife) P.knife.setAttribute('transform', 'translate(' + wrist.x.toFixed(1) + ',' + wrist.y.toFixed(1) + ') rotate(' + knifeRot.toFixed(0) + ') scale(1.7)');
  }

  function draw(s, now) {
    const R = rig(s); if (!R) return;
    const w = W[s];
    let k = w ? w.k : null, t = w ? (now - w.t0) : 0;
    if (window.__wf && window.__wf.seat === s) { k = window.__wf.k; t = window.__wf.t * 1000; }

    /* nothing active: one resting pose at the counter */
    if (!k) {
      const sh = shoulder(s, null);
      if (!sh) return;
      const wrist = { x: sh.x + (s === 0 ? 30 : -30), y: sh.y + 22 };
      paint(R.W, sh, wrist, 0, 0, 1);
      [R.A, R.B, R.C].forEach(P => P.g.setAttribute('opacity', '0'));
      R.W.knife = null;
      return;
    }
    R.W.g.setAttribute('opacity', '0');

    if (k === 'cut') {
      const cut = toolOf(s, 'cut');
      const b = cut && boxUser(cut.querySelector('rect'));
      if (!b) return;
      const sh = shoulder(s, { x: b.cx, y: b.y1 });
      const bx = b.cx, by = b.y1;
      const ph = (t % 460) / 460;
      /* A rest -> B raised -> C cut -> B -> A */
      let aO = 0, bO = 0, cO = 0;
      if (ph < .12) { aO = 1 - ph / .12; bO = ph / .12; }
      else if (ph < .3) { bO = 1 - (ph - .12) / .18; cO = (ph - .12) / .18; }
      else if (ph < .42) { cO = 1 - (ph - .3) / .12; bO = (ph - .3) / .12; }
      else { bO = 1 - (ph - .42) / .58; aO = (ph - .42) / .58; }
      paint(R.A, sh, { x: bx + 14, y: by - 5 }, -8, 12, aO);
      paint(R.B, sh, { x: bx + 12, y: by - 26 }, -18, -32, bO);
      paint(R.C, sh, { x: bx + 9, y: by - 7 }, -4, 6, cO);
      if (w) {
        const atCut = ph >= .12 && ph < .42;
        if (atCut && w.lastChop !== Math.floor(t / 460)) { w.lastChop = Math.floor(t / 460); w.pieces = Math.min(6, w.pieces + 1); }
        const whole = R.board.querySelector('.whole'), onion = R.board.querySelector('.onion');
        const pcs = R.board.querySelectorAll('.pc');
        if (whole) whole.style.opacity = w.pieces > 0 ? '0' : '1';
        if (onion) onion.style.opacity = w.pieces > 1 ? '0' : '1';
        pcs.forEach((p, i) => p.setAttribute('opacity', i < w.pieces ? '1' : '0'));
      }
      return;
    }

    /* every other station: one pose, hand on the tool */
    let grip = null;
    if (k === 'mix') { const jar = toolOf(s, 'mix').querySelector('path'); const b = boxUser(jar); grip = { x: b.cx, y: b.y1 + 3 }; }
    else if (k === 'hand') { const b = boxUser(toolOf(s, 'hand').querySelector('.hbv')); grip = { x: b.cx, y: b.y1 + 2 }; }
    else if (k === 'stove') { const b = boxUser(toolOf(s, 'stove').querySelector('.charbody')); grip = { x: b.cx + 1, y: b.y1 + 3 }; }
    else if (k === 'serve') { const b = boxUser(toolOf(s, 'serve')); grip = { x: b.cx, y: b.y1 + 2 }; }
    if (!grip) return;
    const sh = shoulder(s, grip); if (!sh) return;
    const wob = Math.sin(t / 160) * 2.4;
    paint(R.W, sh, { x: grip.x, y: grip.y + wob }, 0, 0, 1);
    [R.A, R.B, R.C].forEach(P => P.g.setAttribute('opacity', '0'));
    if (k === 'stove' || k === 'serve') {
      /* reuse the knife group as a serving spoon in the stirring hand */
      R.W.knife = null;
    }
  }

  function loop(now) {
    try {
      raiseTools();
      for (const s of [0, 1]) { if (girlOf(s)) draw(s, now); }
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
