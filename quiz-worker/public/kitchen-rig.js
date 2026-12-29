/* ==== kitchen rig: real two-bone arms locked to the tool grips, and food you can watch being cut ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const TOOLSEL = s => '.tset[data-seat="' + s + '"]';
  const skin = 'url(#skin)', dress = 'url(#dress)';

  /* ---- css ---- */
  const css = document.createElement('style');
  css.textContent = `
.hands{display:none !important}
.rigset{pointer-events:none}
.rigset .ua{stroke:${skin};stroke-width:13;stroke-linecap:round;fill:none}
.rigset .fa{stroke:${skin};stroke-width:11;stroke-linecap:round;fill:none}
.rigset .slv{stroke:${dress};stroke-width:14.5;stroke-linecap:round;fill:none}
.rigset .hand ellipse{fill:#ffdcc4;stroke:#e8a887;stroke-width:.9}
.rigset .hand path{stroke:#e8a887;stroke-width:1.4;fill:none;stroke-linecap:round}
.rigset .ladle{stroke:#c3cbd1;stroke-width:2.2;fill:none;stroke-linecap:round}
.rigset .ladleB{fill:#cfd7dc;stroke:#9aa4ac;stroke-width:.7}
.tool.on .knifeBlade{animation:none !important}
.chopwhole{transition:opacity .1s}
.chopcut{opacity:0;transition:opacity .1s}
.chopcut.show{opacity:1}
.mixfood{transition:opacity .25s}
.mixpuree{opacity:0;transition:opacity .45s}
.potfood{transition:opacity .3s}
.gw.work .girlA,.gw.work .girlB{rotate:-2.4deg;transform-origin:50% 96%}
`;
  document.head.appendChild(css);

  const svg = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const girlOf = s => document.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB');
  const tsetOf = s => { const v = svg(); return v && v.querySelector(TOOLSEL(s)); };
  const toolOf = (s, k) => { const t = tsetOf(s); return t && t.querySelector('.tool[data-k="' + k + '"]'); };
  const toUser = (pt) => { const v = svg(); if (!v) return pt; const m = v.getScreenCTM(); if (!m) return pt; const p = v.createSVGPoint(); p.x = pt.x; p.y = pt.y; return p.matrixTransform(m.inverse()); };
  const rectPt = (el, fx, fy) => { const r = el.getBoundingClientRect(); return toUser({ x: r.left + r.width * fx, y: r.top + r.height * fy }); };
  const localPt = (tset, x, y) => { const v = svg(); const p = v.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(tset.getCTM()); };

  /* ---- shoulder marker inside each girl ---- */
  const shm = {};
  function markers(s) {
    if (shm[s] && shm[s].every(m => m.isConnected)) return shm[s];
    const g = girlOf(s); if (!g) return null;
    const a = mk('circle', { cx: 324, cy: 116, r: 0.6, fill: 'none' });
    const b = mk('circle', { cx: 276, cy: 116, r: 0.6, fill: 'none' });
    g.appendChild(a); g.appendChild(b); shm[s] = [a, b]; return shm[s];
  }
  /* the arm nearest the tool she is working at: no long, detached reach across her body */
  function shoulder(s, grip) {
    const m = markers(s); if (!m) return null;
    const p0 = rectPt(m[0], .5, .5), p1 = rectPt(m[1], .5, .5);
    if (!grip) return p1;
    const d0 = Math.hypot(p0.x - grip.x, p0.y - grip.y), d1 = Math.hypot(p1.x - grip.x, p1.y - grip.y);
    return d0 <= d1 ? p0 : p1;
  }

  /* ---- rig elements ---- */
  const rigs = {};
  function rig(s) {
    if (rigs[s] && rigs[s].root.isConnected) return rigs[s];
    const v = svg(); if (!v) return null;
    let host = v.querySelector('.rigset[data-seat="' + s + '"]');
    if (!host) { host = mk('g', { class: 'rigset', 'data-seat': s }); v.insertBefore(host, v.querySelector('.pantry') || v.querySelector('.fire-layer')); }
    host.innerHTML = '';
    const root = mk('g', {});
    const slv = mk('path', { class: 'slv' }), ua = mk('path', { class: 'ua' }), fa = mk('path', { class: 'fa' });
    const hand = mk('g', { class: 'hand' });
    hand.innerHTML = '<ellipse cx="0" cy="0" rx="7.4" ry="6.4"/><path d="M-5 -3.6 q4 -2.6 8.4 -.6"/><path d="M-5 .6 q4 -2.6 8.4 -.4"/><path d="M2.4 -6.6 q4.6 -1.4 5.4 3.2"/>';
    const ladle = mk('g', { class: 'ladleG', opacity: 0 });
    ladle.innerHTML = '<path class="ladle" d="M0 0 L4 12"/><ellipse class="ladleB" cx="5" cy="14" rx="4.6" ry="2.2"/>';
    root.appendChild(slv); root.appendChild(ua); root.appendChild(fa); root.appendChild(ladle); root.appendChild(hand);
    host.appendChild(root);
    rigs[s] = { root: host, slv, ua, fa, hand, ladle };
    return rigs[s];
  }

  /* ---- food inside the tools ---- */
  function buildFood(s) {
    const cut = toolOf(s, 'cut');
    if (cut && !cut.querySelector('.chopwhole')) {
      const w = mk('g', { class: 'chopwhole' });
      w.innerHTML = '<ellipse cx="86" cy="154.6" rx="6.4" ry="6" fill="#e5492f"/>' +
        '<path d="M86 148.8 q1.7 -2.9 3.3 -1.7 q-1.5 2 -3.3 1.7" fill="#4a9a52"/>' +
        '<ellipse cx="83.6" cy="152.6" rx="1.5" ry="2.2" fill="#f27a63" opacity=".85"/>' +
        '<ellipse cx="97" cy="155.6" rx="5.2" ry="4.8" fill="#f0e2cf"/>' +
        '<path d="M97 151.2 q-1.4 -2.2 0 -3.2 q1.4 1 0 3.2" fill="#9db87a"/>' +
        '<ellipse cx="103.6" cy="156.4" rx="4.2" ry="3.8" fill="#e8892f"/>';
      const c = mk('g', { class: 'chopcut' });
      const P = [[80.6, 157.4, '#e5492f', -8], [85.6, 158.6, '#f27a63', 6], [90.4, 157.8, '#e5492f', -4],
      [95.2, 158.8, '#f0e2cf', 10], [100.2, 157.6, '#e8892f', -6], [104.6, 158.6, '#f0e2cf', 4]];
      c.innerHTML = P.map((p, i) => '<g class="pc" data-p="' + i + '" opacity="0"><rect x="' + (p[0] - 2.4) + '" y="' + (p[1] - 2.2) + '" width="4.8" height="4.4" rx="1.6" fill="' + p[2] + '" transform="rotate(' + p[3] + ' ' + p[0] + ' ' + p[1] + ')"/></g>').join('');
      cut.appendChild(w); cut.appendChild(c);
    }
    const mix = toolOf(s, 'mix');
    if (mix && !mix.querySelector('.mixpuree')) {
      const puree = mk('g', { class: 'mixpuree' });
      puree.innerHTML = '<path d="M139 138.6 h14 l-1.1 21.2 h-11.8 z" fill="#e0603f" opacity=".92"/>' +
        '<ellipse cx="146" cy="138.8" rx="7" ry="2.2" fill="#f2836a" opacity=".9"/>';
      const food = mk('g', { class: 'mixfood' });
      food.innerHTML = '<circle cx="143.4" cy="145.4" r="3.1" fill="#e5492f"/><circle cx="148.6" cy="149.2" r="2.6" fill="#3f9a45"/>' +
        '<circle cx="144.2" cy="152.4" r="2.3" fill="#f2c14e"/><circle cx="149" cy="145.2" r="2.1" fill="#f0e2cf"/>';
      mix.insertBefore(puree, mix.querySelector('.swirl'));
      mix.insertBefore(food, mix.querySelector('.swirl'));
    }
    const stove = toolOf(s, 'stove');
    if (stove && !stove.querySelector('.potfood')) {
      const pf = mk('g', { class: 'potfood', opacity: 0 });
      pf.innerHTML = '<circle cx="172" cy="143.2" r="2.6" fill="#e5492f"/><circle cx="180.4" cy="142.8" r="2.4" fill="#3f9a45"/>' +
        '<circle cx="185" cy="143.6" r="2.1" fill="#e8892f"/><circle cx="176.6" cy="144" r="2" fill="#f0e2cf"/>';
      stove.appendChild(pf);
    }
  }

  /* ---- she steps into position for the station, so the hand reaches the handle with a bent arm ---- */
  const WRAP = {};
  function setStance(s, dx) {
    const g = girlOf(s); const w = g && g.parentNode; if (!w) return;
    if (!WRAP[s] || WRAP[s].el !== w) WRAP[s] = { el: w, base: w.getAttribute('transform') || '' };
    const base = WRAP[s].base;
    w.setAttribute('transform', dx ? ('translate(' + dx.toFixed(1) + ',0) ' + base) : base);
  }
  function stepIn(s, k) {
    const grip = gripPoint(s, k); if (!grip) return;
    const sh = shoulder(s, grip); if (!sh) return;
    const gap = grip.x - sh.x;
    const want = (gap >= 0 ? 1 : -1) * 20;
    let dx = gap - want;
    dx = Math.max(-72, Math.min(72, dx));
    setStance(s, dx);
  }

  /* ---- work state ---- */
  const W = {};   /* seat -> {k, t0, pieces, flying:[]} */
  function startWork(s, k) { buildFood(s); stepIn(s, k); W[s] = { k: k, t0: performance.now(), pieces: 0, lastChop: -1 }; }
  function endWork(s) {
    const w = W[s]; if (!w) return;
    if (w.k === 'cut') flyPieces(s, w.pieces);
    setStance(s, 0);
    W[s] = null;
  }

  /* ---- pieces fly from the board to her own plate ---- */
  const flying = [];
  function flyPieces(s, n) {
    if (!n) return;
    const v = svg(), tset = tsetOf(s); if (!v || !tset) return;
    const cut = toolOf(s, 'cut'), plate = toolOf(s, 'serve');
    const src = cut.querySelectorAll('.chopcut .pc');
    const dst = localPt(tset, 56, 164);
    for (let i = 0; i < Math.min(n, src.length); i++) {
      const g = src[i].cloneNode(true);
      g.setAttribute('opacity', '1');
      const bb = src[i].querySelector('rect');
      const p0 = localPt(tset, +bb.getAttribute('x') + 2.4, +bb.getAttribute('y') + 2.2);
      const el = mk('g', {});
      el.appendChild(g);
      v.appendChild(el);
      flying.push({ el: el, x0: p0.x, y0: p0.y, x1: dst.x, y1: dst.y, t0: performance.now() + i * 90, dur: 620, arc: 26 + i * 3 });
    }
  }
  function tickFly(now) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      const p = Math.max(0, Math.min(1, (now - f.t0) / f.dur));
      if (now < f.t0) { f.el.setAttribute('opacity', '0'); continue; }
      f.el.setAttribute('opacity', '1');
      const x = f.x0 + (f.x1 - f.x0) * p, y = f.y0 + (f.y1 - f.y0) * p - Math.sin(Math.PI * p) * f.arc;
      f.el.setAttribute('transform', 'translate(' + x + ',' + y + ') rotate(' + (p * 180) + ') scale(' + (1 - 0.25 * p) + ')');
      if (p >= 1) { f.el.remove(); flying.splice(i, 1); }
    }
  }

  /* ---- poses ---- */
  function gripPoint(s, k) {
    const tset = tsetOf(s); if (!tset) return null;
    const t = toolOf(s, k); if (!t) return null;
    if (k === 'cut') {
      const h = t.querySelector('.knifeBlade rect');           /* the knife handle */
      return h ? rectPt(h, .5, .5) : localPt(tset, 107, 154);
    }
    if (k === 'hand') {
      const b = t.querySelector('.hbv');
      return b ? rectPt(b, .5, .42) : localPt(tset, 126, 150);
    }
    if (k === 'mix') return localPt(tset, 146, 138);
    if (k === 'stove') return localPt(tset, 178, 141);
    if (k === 'serve') return localPt(tset, 56, 164);
    return localPt(tset, 120, 150);
  }

  function chopY(t) {
    const CH = .46, ph = (t % CH) / CH;
    if (ph < .34) return -10 + (ph / .34) * 20;      /* down to the board */
    if (ph < .46) return 10;
    return 10 - ((ph - .46) / .54) * 20;             /* back up */
  }

  function draw(s, now) {
    const R = rig(s); if (!R) return;
    const w = W[s];
    let k = w ? w.k : null, t = w ? (now - w.t0) : 0;
    if (window.__wf && window.__wf.seat === s) { k = window.__wf.k; t = window.__wf.t * 1000; }
    const toward = s === 0 ? 1 : -1;

    let grip;
    if (k) {
      const cut = toolOf(s, 'cut');
      if (k === 'cut' && cut) {
        const blade = cut.querySelector('.knifeBlade');
        const y = chopY(t / 1000);
        if (blade) blade.setAttribute('transform', 'translate(0,' + y.toFixed(2) + ')');
        const h = cut.querySelector('.knifeBlade rect');
        grip = h ? rectPt(h, .5, .5) : null;
        if (w) {
          const contact = y >= 9.4;
          if (contact && w.lastChop !== Math.floor(t / 460)) { w.lastChop = Math.floor(t / 460); w.pieces = Math.min(6, w.pieces + 1); }
          const whole = cut.querySelector('.chopwhole'), pcs = cut.querySelectorAll('.chopcut .pc');
          if (whole) whole.style.opacity = w.pieces > 0 ? '0' : '1';
          pcs.forEach((p, i) => { p.setAttribute('opacity', i < w.pieces ? '1' : '0'); });
          const cg = cut.querySelector('.chopcut'); if (cg) cg.classList.add('show');
        }
      } else if (k === 'mix') {
        const mix = toolOf(s, 'mix');
        grip = localPt(tsetOf(s), 146 + Math.sin(t / 190) * 1.8, 138);
        if (mix && w) {
          const p = Math.min(1, t / 1750);
          const puree = mix.querySelector('.mixpuree'), food = mix.querySelector('.mixfood');
          if (puree) puree.style.opacity = (p * p).toFixed(2);
          if (food) { food.style.opacity = p > .75 ? '0' : String(1 - p * .8); food.setAttribute('transform', 'translate(146,148) scale(' + (1 - .6 * p).toFixed(2) + ') translate(-146,-148)'); }
        }
      } else if (k === 'hand') {
        const tset = tsetOf(s);
        grip = localPt(tset, 126, 150 - 2.5 + Math.sin(t / 120) * 2.2);
      } else if (k === 'stove') {
        const tset = tsetOf(s);
        grip = localPt(tset, 178 + Math.sin(t / 260) * 4.2, 141 + Math.cos(t / 260) * 1.6);
        const pot = toolOf(s, 'stove');
        if (pot && w) { const pf = pot.querySelector('.potfood'); if (pf) pf.style.opacity = '1'; }
      } else {
        const tset = tsetOf(s);
        grip = localPt(tset, 56, 164 - (Math.sin(t / 300) * .8 + .8));
      }
    } else {
      /* idle: hands resting on her own counter */
      const s0 = shoulder(s, null);
      grip = s0 ? { x: s0.x + toward * 26, y: s0.y + 26 } : null;
    }
    if (!grip) return;
    const sh = shoulder(s, grip); if (!sh) return;

    /* two-bone IK */
    let dx = grip.x - sh.x, dy = grip.y - sh.y, d = Math.hypot(dx, dy) || .001;
    /* the arm keeps a gentle bend at every reach instead of folding in on itself */
    const L1 = Math.min(42, Math.max(16, (d + 10) / 2)), L2 = L1;
    const maxd = L1 + L2 - 1.2;
    if (d > maxd) { dx *= maxd / d; dy *= maxd / d; d = maxd; grip = { x: sh.x + dx, y: sh.y + dy }; }
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const ux = dx / d, uy = dy / d;
    const mx = sh.x + ux * a, my = sh.y + uy * a;
    const e1 = { x: mx - uy * hh, y: my + ux * hh }, e2 = { x: mx + uy * hh, y: my - ux * hh };
    const el = (e1.y > e2.y) ? e1 : e2;    /* elbow hangs low, the way an arm bends at a board */

    R.ua.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + el.x.toFixed(1) + ' ' + el.y.toFixed(1));
    R.fa.setAttribute('d', 'M' + el.x.toFixed(1) + ' ' + el.y.toFixed(1) + ' L' + grip.x.toFixed(1) + ' ' + grip.y.toFixed(1));
    R.slv.setAttribute('d', 'M' + sh.x.toFixed(1) + ' ' + sh.y.toFixed(1) + ' L' + (sh.x + (el.x - sh.x) * .42).toFixed(1) + ' ' + (sh.y + (el.y - sh.y) * .42).toFixed(1));
    const ang = Math.atan2(grip.y - el.y, grip.x - el.x) * 180 / Math.PI;
    R.hand.setAttribute('transform', 'translate(' + grip.x.toFixed(1) + ',' + grip.y.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')');
    /* a ladle in the stirring hand so the hand is visibly holding something */
    if (k === 'stove') {
      R.ladle.setAttribute('opacity', '1');
      R.ladle.setAttribute('transform', 'translate(' + grip.x.toFixed(1) + ',' + grip.y.toFixed(1) + ')');
    } else R.ladle.setAttribute('opacity', '0');
  }

  /* ---- loop ---- */
  let last = 0;
  function loop(now) {
    try {
      for (const s of [0, 1]) {
        if (!girlOf(s)) continue;
        buildFood(s);
        draw(s, now);
      }
      tickFly(now);
    } catch (e) { }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* ---- start and stop a station from the tool's own held class ---- */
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
