/* ==== kitchen rig v14: ONE workhand sprite per station. No arm, no rig, no cross-fade. ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svgEl = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const tsetOf = s => { const v = svgEl(); return v && v.querySelector('.tset[data-seat="' + s + '"]'); };
  const toolOf = (s, k) => { const t = tsetOf(s); return t && t.querySelector('.tool[data-k="' + k + '"]'); };

  const css = document.createElement('style');
  css.textContent = `
.hands{display:none !important}
.workhand{pointer-events:none}
.workhand .whBlade{fill:#cfd8e0;stroke:#39434c;stroke-width:1.7;stroke-linejoin:round}
.workhand .whEdge{stroke:#ffffff;stroke-width:1.4;fill:none;opacity:.95}
.workhand .whSpine{stroke:#f6f9fc;stroke-width:2.2;fill:none;opacity:.85;stroke-linecap:round}
.workhand .whHandle{fill:#2b1d14;stroke:#150d08;stroke-width:.8}
.workhand .whPalm{fill:#ffd7bc;stroke:#c07d52;stroke-width:1.4;stroke-linejoin:round}
.workhand .whThumb{fill:#ffd7bc;stroke:#c07d52;stroke-width:1.3;stroke-linejoin:round}
.boardfood{fill:#e5492f;stroke:#a8321d;stroke-width:.8}
.cutline{stroke:#7d1f10;stroke-width:1.6;stroke-linecap:round}
.tool.on .knifeBlade{display:none !important}
.tool[data-k="cut"] .tool[data-k="hand"],.tool.on .tool[data-k="hand"]{display:none !important}
.tset .tool[data-k="cut"]>path[fill="#e5492f"],.tset .tool[data-k="cut"]>path[fill="#c33a22"],.tset .tool[data-k="cut"]>g[fill="#e5492f"]{display:none}
`;
  document.head.appendChild(css);

  /* ---------- board geometry: enlarge the board and return its anchor ---------- */
  const boards = {};
  function boardAnchor(s) {
    const cut = toolOf(s, 'cut'); if (!cut) return null;
    if (boards[s] && boards[s].cut === cut && boards[s].cut.isConnected) return boards[s].a;
    const rects = [...cut.querySelectorAll('rect')].filter(r => { const b = r.getBBox(); return b.width > 2 && b.height > 1; });
    if (!rects.length) return null;
    const wood = rects.find(r => (r.getAttribute('fill') || '').indexOf('wood') >= 0) || rects[0];
    const wb = wood.getBBox();
    const cx = wb.x + wb.width / 2, cy = wb.y + wb.height / 2;
    const S = 1.4;
    rects.forEach(r => {
      const b = r.getBBox();
      r.setAttribute('x', (cx + (b.x - cx) * S).toFixed(2));
      r.setAttribute('y', (cy + (b.y - cy) * S).toFixed(2));
      r.setAttribute('width', (b.width * S).toFixed(2));
      r.setAttribute('height', (b.height * S).toFixed(2));
    });
    const el = cut.querySelector('ellipse');
    if (el) {
      const b = el.getBBox();
      el.setAttribute('cx', cx.toFixed(2)); el.setAttribute('cy', (cy + (b.height * S) / 2).toFixed(2));
      el.setAttribute('rx', (b.width * S / 2).toFixed(2)); el.setAttribute('ry', (b.height * S / 2).toFixed(2));
    }
    const nb = wood.getBBox();
    const a = { x: nb.x + nb.width / 2, y: nb.y + nb.height * 0.04, w: nb.width, h: nb.height, cx: cx, cy: cy };
    boards[s] = { cut: cut, a: a };
    return a;
  }

  /* ---------- the one sprite: knife + mitten hand, tip of the blade at (0,0) ---------- */
  function workhand() {
    const g = mk('g', { class: 'workhand' });
    /* hand first, knife on top so the blade is never hidden */
    const hand = mk('g', {});
    hand.innerHTML =
      '<path class="whPalm" d="M-24 -28 q10 -3 15 4 q4 7 -2 12 q-7 6 -15 2 q-8 -4 -7 -11 q1 -6 9 -7 z"/>' +
      '<path class="whThumb" d="M-12 -14 q8 1 7 7 q-1 6 -9 5 q-7 -1 -6 -7 q1 -5 8 -5 z"/>';
    const knife = mk('g', {});
    knife.innerHTML =
      '<rect class="whHandle" x="-22" y="-20" width="17" height="9" rx="4"/>' +
      '<path class="whBlade" d="M-5 -21 L15 -21 Q20 -20 19 -15 L3 -2 Q-1 1 -3 -2 Z"/>' +
      '<path class="whSpine" d="M-4 -19.6 L14 -19.6"/>' +
      '<path class="whEdge" d="M18 -16 L3 -3"/>';
    g.appendChild(hand); g.appendChild(knife);
    return g;
  }

  /* ---------- board food, anchored to the same point the blade lands on ---------- */
  function foodGroup(a) {
    const g = mk('g', { class: 'bfood' });
    let slices = '';
    for (let i = 0; i < 6; i++) slices += '<rect class="slice" data-i="' + i + '" x="' + (-13 + i * 4.6).toFixed(1) + '" y="-8.2" width="3.6" height="7" rx="1.4" fill="' + (i % 2 ? '#ef6a4d' : '#e5492f') + '" opacity="0"/>';
    g.innerHTML =
      '<g class="whole"><ellipse class="boardfood" rx="7.6" ry="6.6"/>' +
      '<path d="M0 -6.2 q2 -3.4 3.8 -2 q-1.8 2.4 -3.8 2" fill="#4a9a52" stroke="#357338" stroke-width=".7"/></g>' +
      '<g class="cut" style="display:none">' +
      '<path class="boardfood" d="M-11 -4 q11 -6.4 11 1.6 q0 7.4 -11 4 z"/>' +
      '<path class="boardfood" d="M11 -4 q-11 -6.4 -11 1.6 q0 7.4 11 4 z" opacity=".92"/>' +
      '<ellipse cx="-6" cy="-2.4" rx="3.4" ry="3" fill="#f9c9b6" stroke="#c2553c" stroke-width=".7"/>' +
      '<ellipse cx="6" cy="-2.4" rx="3.4" ry="3" fill="#f9c9b6" stroke="#c2553c" stroke-width=".7"/>' +
      '</g>' + slices +
      '<path class="cutline" d="M-9 -1.5 L9 -1.5" opacity="0"/>';
    g.setAttribute('transform', 'translate(' + a.x.toFixed(2) + ',' + a.y.toFixed(2) + ')');
    return g;
  }

  const rigs = {};
  function rig(s) {
    if (rigs[s] && rigs[s].host.isConnected) return rigs[s];
    const t = tsetOf(s); if (!t) return null;
    let host = t.querySelector('.whHost[data-seat="' + s + '"]');
    if (!host) { host = mk('g', { class: 'whHost', 'data-seat': s }); t.appendChild(host); }
    host.innerHTML = '';
    const a = boardAnchor(s); if (!a) return null;
    const fg = foodGroup(a);
    const wh = workhand();
    host.appendChild(fg); host.appendChild(wh);
    rigs[s] = { host: host, food: fg, hand: wh, a: a, chopped: 0, lastChop: -1, flash: 0 };
    return rigs[s];
  }

  const W = {};
  function startWork(s, k) { W[s] = { k: k, t0: performance.now(), pieces: 0 }; const R = rig(s); if (R) { R.strokes = 0; R.lastChop = -1; R.chopped = 0; } }
  function endWork(s) {
    const R = rigs[s];
    if (R && R.strokes >= 2) flySlices(s, R);
    W[s] = null;
    if (R) R.hand.setAttribute('opacity', '0');
  }
  const flying = [];
  function flySlices(s, R) {
    const v = svgEl(), plate = toolOf(s, 'serve');
    if (!v || !plate) return;
    const pb = plate.getBBox();
    const tx = pb.x + pb.width / 2, ty = pb.y + pb.height * 0.35;
    const sl = [...R.food.querySelectorAll('.slice')].filter(e => e.getAttribute('opacity') === '1');
    sl.forEach((el, i) => {
      const g = el.cloneNode(true); g.setAttribute('opacity', '1');
      const sx = R.a.x + (-13 + i * 4.6), sy = R.a.y;
      const host = mk('g', {}); host.appendChild(g); v.appendChild(host);
      flying.push({ el: host, x0: sx, y0: sy, x1: tx, y1: ty, t0: performance.now() + i * 70, dur: 620, arc: 26 + i * 2 });
    });
  }
  function tickFly(now) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      if (now < f.t0) { f.el.setAttribute('opacity', '0'); continue; }
      const p = Math.min(1, (now - f.t0) / f.dur);
      f.el.setAttribute('opacity', '1');
      const x = f.x0 + (f.x1 - f.x0) * p, y = f.y0 + (f.y1 - f.y0) * p - Math.sin(Math.PI * p) * f.arc;
      f.el.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ') rotate(' + (p * 140).toFixed(0) + ')');
      if (p >= 1) { f.el.remove(); flying.splice(i, 1); }
    }
  }

  function paint(s, now) {
    const R = rig(s); if (!R) return;
    const w = W[s];
    let k = w ? w.k : null, t = w ? (now - w.t0) : 0;
    if (window.__wf && window.__wf.seat === s) { k = window.__wf.k; t = window.__wf.t * 1000; }
    if (!k) { R.hand.setAttribute('opacity', '0'); return; }
    R.hand.setAttribute('opacity', '1');
    const a = R.a;
    if (k === 'cut') {
      const CYC = 520;
      const p = (t % CYC) / CYC;
      const lift = Math.sin(Math.PI * p);
      const y = -16 * lift;
      const rot = -8 * lift;
      R.hand.setAttribute('transform',
        'translate(' + a.x.toFixed(2) + ',' + (a.y + y).toFixed(2) + ') rotate(' + rot.toFixed(2) + ')');
      const cyc = Math.floor(t / CYC);
      if (cyc !== R.lastChop) { R.lastChop = cyc; R.strokes = Math.min(4, (R.strokes || 0) + 1); R.flash = now; }
      const n = R.strokes || 0;
      const whole = R.food.querySelector('.whole'), cutG = R.food.querySelector('.cut'), line = R.food.querySelector('.cutline');
      if (whole) whole.style.display = n >= 1 ? 'none' : '';
      if (cutG) cutG.style.display = (n >= 1 && n < 2) ? '' : 'none';
      const sl = R.food.querySelectorAll('.slice');
      sl.forEach((el, i) => el.setAttribute('opacity', (n >= 2 && i < (n - 1) * 2) ? '1' : '0'));
      if (line) line.setAttribute('opacity', (now - R.flash < 90) ? '1' : '0');
      return;
    }
    /* blender: hand pressing the lid; pot: hand on a spoon. Same sprite, same idea. */
    const tb = toolOf(s, k === 'mix' ? 'mix' : 'stove');
    if (!tb) { R.hand.setAttribute('opacity', '0'); return; }
    const bb = tb.getBBox();
    const hx = bb.x + bb.width / 2, hy = bb.y + bb.height * (k === 'mix' ? 0.18 : 0.34);
    const p = ((t % 620) / 620);
    const bob = k === 'mix' ? -3 * Math.sin(Math.PI * p) : 0;
    const rot = k === 'mix' ? 0 : 10 * Math.sin(2 * Math.PI * p);
    R.hand.setAttribute('transform', 'translate(' + hx.toFixed(2) + ',' + (hy + bob).toFixed(2) + ') rotate(' + rot.toFixed(2) + ')');
  }

  function frame(now) {
    [0, 1].forEach(s => { try { paint(s, now); } catch (e) { } });
    try { tickFly(now); } catch (e) { }
    requestAnimationFrame(frame);
  }

  window.__rig = {
    start: (s, k) => startWork(s, k),
    end: s => endWork(s),
    state: W,
    food: rigs
  };
  requestAnimationFrame(frame);
})();

/* ==== v18 character motion layer: drives the existing parts, transform + opacity only ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svgEl = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const girlOf = s => { const v = svgEl(); return v && v.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB'); };
  const gwOf = s => { const v = svgEl(); return v && v.querySelector('.gw[data-seat="' + s + '"]'); };

  const CH = {};
  function setup(s) {
    const g = girlOf(s); if (!g) return null;
    if (CH[s] && CH[s].g === g && CH[s].g.isConnected) return CH[s];
    const c = { g: g, t0: performance.now(), state: 'idle', nextBlink: performance.now() + 1500, blinkStart: 0, nextGlance: performance.now() + 3200, glanceStart: 0, parts: {} };
    /* legs */
    const legL = g.querySelector('.legs .legL'), legR = g.querySelector('.legs .legR');
    [legL, legR].forEach(el => { if (el) { el.style.transformBox = 'fill-box'; el.style.transformOrigin = '50% 4%'; } });
    c.parts.legL = legL; c.parts.legR = legR;
    /* eyes: lids drawn over the whites, pupils for the glance */
    const whites = [...g.querySelectorAll('ellipse')].filter(e => (e.getAttribute('fill') || '') === '#fff');
    c.parts.pupils = [...g.querySelectorAll('ellipse')].filter(e => (e.getAttribute('fill') || '') === '#1b0e07');
    c.lids = whites.slice(0, 2).map(w => {
      const b = w.getBBox();
      const r = mk('ellipse', {
        cx: (b.x + b.width / 2).toFixed(2), cy: (b.y + b.height / 2).toFixed(2),
        rx: (b.width / 2 + 0.6).toFixed(2), ry: (b.height / 2 + 0.6).toFixed(2),
        fill: '#f7c7a4', opacity: '0'
      });
      r.style.transformBox = 'fill-box';
      r.style.transformOrigin = '50% 0%';
      g.appendChild(r);
      return r;
    });
    g.style.transformBox = 'fill-box';
    g.style.transformOrigin = '50% 100%';
    CH[s] = c;
    return c;
  }

  const EASE = p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  function paint(s, now) {
    const c = setup(s); if (!c) return;
    const cf = (window.__cf && window.__cf.seat === s) ? window.__cf : null;
    if (cf && typeof cf.t === 'number') now = c.t0 + cf.t * 1000;
    const gw = gwOf(s);
    const workRot = gw && gw.classList.contains('work') ? -3 : 0;
    let rot = workRot, ty = 0, sy = 1, sx = 1;
    const st = c.state;

    if (st === 'idle') {
      const p = ((now - c.t0) % 3600) / 3600;
      ty = -0.9 * Math.sin(2 * Math.PI * p);
      sy = 1 + 0.012 * Math.sin(2 * Math.PI * p);
    } else if (st === 'run') {
      const p = ((now - c.t0) % 300) / 300;
      const sw = Math.sin(2 * Math.PI * p);
      if (c.parts.legL) c.parts.legL.style.transform = 'rotate(' + (16 * sw).toFixed(1) + 'deg)';
      if (c.parts.legR) c.parts.legR.style.transform = 'rotate(' + (-16 * sw).toFixed(1) + 'deg)';
      rot = workRot - 5; ty = -14 - 1.5 * Math.abs(sw);
    } else if (st === 'correct') {
      const p = Math.min(1, (now - c.t0) / 520);
      const j = Math.sin(Math.PI * Math.min(1, p * 1.15));
      ty = -13 * j; sy = 1 + 0.07 * j; sx = 1 - 0.05 * j;
    } else if (st === 'wrong') {
      const p = Math.min(1, (now - c.t0) / 1000);
      ty = 2.4 * Math.sin(Math.PI * p);
      rot = workRot + 3.2 * Math.sin(2 * Math.PI * p * 3) * (1 - p);
      sy = 1 - 0.02 * Math.sin(Math.PI * p);
    } else if (st === 'win') {
      const p = ((now - c.t0) % 760) / 760;
      ty = -6 * Math.abs(Math.sin(2 * Math.PI * p));
      rot = workRot + 7 * Math.sin(2 * Math.PI * p);
      sy = 1 + 0.03 * Math.sin(4 * Math.PI * p);
    } else if (st === 'lose') {
      const p = ((now - c.t0) % 620) / 620;
      ty = 1.6;
      rot = workRot + 2 * Math.sin(2 * Math.PI * p);
    }
    if (st !== 'run') { if (c.parts.legL) c.parts.legL.style.transform = ''; if (c.parts.legR) c.parts.legR.style.transform = ''; }
    c.g.style.transform = 'rotate(' + rot.toFixed(2) + 'deg) translateY(' + ty.toFixed(2) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';

    if (cf && typeof cf.blink === 'number') {
      const k = cf.blink;
      c.lids.forEach(l => { l.setAttribute('opacity', k > .05 ? '1' : '0'); l.style.transform = 'scaleY(' + k.toFixed(2) + ')'; });
      c.parts.pupils.forEach(p => p.style.transform = 'translate(' + (0.9 * (cf.glance || 0)).toFixed(2) + 'px,' + (1.3 * (cf.glance || 0)).toFixed(2) + 'px)');
      return;
    }
    /* blink every 3-5s */
    if (now > c.nextBlink && !c.blinkStart) c.blinkStart = now;
    if (c.blinkStart) {
      const bp = (now - c.blinkStart) / 130;
      const k = bp < 1 ? Math.sin(Math.PI * bp) : 0;
      c.lids.forEach(l => { l.setAttribute('opacity', k > .05 ? '1' : '0'); l.style.transform = 'scaleY(' + k.toFixed(2) + ')'; });
      if (bp >= 1) { c.blinkStart = 0; c.nextBlink = now + 3000 + Math.random() * 2000; }
    }
    /* glance toward the question every ~4s */
    if (now > c.nextGlance && !c.glanceStart) c.glanceStart = now;
    if (c.glanceStart) {
      const gp = (now - c.glanceStart) / 900;
      const k = gp < 1 ? Math.sin(Math.PI * gp) : 0;
      c.parts.pupils.forEach(p => p.style.transform = 'translate(' + (0.9 * k).toFixed(2) + 'px,' + (1.3 * k).toFixed(2) + 'px)');
      if (gp >= 1) { c.glanceStart = 0; c.nextGlance = now + 3600 + Math.random() * 1800; }
    }
  }

  function loop(now) {
    [0, 1].forEach(s => { try { paint(s, now); } catch (e) { } });
    requestAnimationFrame(loop);
  }
  window.__char = {
    set: (s, st) => { const c = setup(s); if (!c) return false; c.state = st; c.t0 = performance.now(); return true; },
    get: s => (CH[s] ? CH[s].state : null)
  };
  requestAnimationFrame(loop);
})();

/* ==== v20: listen to the game itself ==== */
(function () {
  const svg = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  let last = {};
  function scan() {
    const v = svg(); if (!v) return;
    [0, 1].forEach(s => {
      const t = v.querySelector('.tset[data-seat="' + s + '"]');
      if (!t) return;
      const on = [...t.querySelectorAll('.tool.on')].map(e => e.getAttribute('data-k')).filter(Boolean);
      const key = on.join(',');
      if (last[s] === key) return;
      const prev = last[s]; last[s] = key;
      if (on.length && window.__rig) window.__rig.start(s, on[on.length - 1]);
      else if (prev && window.__rig) window.__rig.end(s);
    });
  }
  const obs = new MutationObserver(() => { try { scan(); } catch (e) { } });
  function attach() {
    const v = svg(); if (!v) return false;
    obs.observe(v, { subtree: true, attributes: true, attributeFilter: ['class'] });
    scan();
    return true;
  }
  if (!attach()) { let n = 0; const iv = setInterval(() => { if (attach() || ++n > 40) clearInterval(iv); }, 250); }
})();

/* ==== v27 fallback: no drawn arms. Her hand and the tool come up at the work, over the counter. ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const css = document.createElement('style');
  css.textContent = '.hands{display:none !important}.act{display:none !important}.arm{display:none !important}.swingL,.swingR{display:none !important}.armparts,.work24,.work26{display:none !important}';
  document.head.appendChild(css);
  const svg = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const rect = el => el.getBoundingClientRect();

  function sync() {
    for (const seat of [0, 1]) {
      const t = document.querySelector('.tset[data-seat="' + seat + '"]');
      if (!t) continue;
      const on = t.querySelector('.tool.on');
      const wh = t.querySelector('.workhand');
      if (!wh) continue;
      if (!on) { wh.style.display = ''; continue; }
      const tb = rect(on);
      const cx = tb.left + tb.width / 2;
      const cy = tb.top + (tb.height > 24 ? tb.height * 0.30 : tb.height * 0.5);
      wh.style.display = '';
      const v = svg(); if (!v) continue;
      const p = v.createSVGPoint(); p.x = cx; p.y = cy;
      const loc = p.matrixTransform(v.getScreenCTM().inverse()).matrixTransform(t.getCTM().inverse());
      wh.setAttribute('transform', 'translate(' + loc.x.toFixed(2) + ',' + loc.y.toFixed(2) + ') scale(.82)');
    }
    requestAnimationFrame(sync);
  }
  requestAnimationFrame(sync);
  window.__armsParts = 28;
})();

/* ==== v29: the steal in four beats (0.15 back, 0.4 run, 0.15 grab, 0.4 back). The game's grab arm is off. ==== */
(function () {
  const css = document.createElement('style');
  css.textContent = `
.grab{opacity:0 !important;display:none !important}
.girlA.snatch,.girlB.snatch{animation:none !important}
.girlA.shock,.girlB.shock{animation:none !important}
.rigStealing .workhand{opacity:0 !important}
.rigStealR{animation:rigStealR 1.1s cubic-bezier(.42,0,.3,1) 1 both}
.rigStealL{animation:rigStealL 1.1s cubic-bezier(.42,0,.3,1) 1 both}
.rigSurprise{animation:rigSurprise 1.1s cubic-bezier(.42,0,.3,1) 1 both}
.rigSurprise .shock{opacity:1 !important}
@keyframes rigStealR{
 0%{transform:translateX(0) translateY(0) rotate(0deg)}
 13.6%{transform:translateX(-9px) translateY(0) rotate(-3deg)}
 50%{transform:translateX(14px) translateY(-7px) rotate(2deg)}
 63.6%{transform:translateX(11px) translateY(-3px) rotate(1deg)}
 100%{transform:translateX(0) translateY(0) rotate(0deg)}
}
@keyframes rigStealL{
 0%{transform:translateX(0) translateY(0) rotate(0deg)}
 13.6%{transform:translateX(9px) translateY(0) rotate(3deg)}
 50%{transform:translateX(-14px) translateY(-7px) rotate(-2deg)}
 63.6%{transform:translateX(-11px) translateY(-3px) rotate(-1deg)}
 100%{transform:translateX(0) translateY(0) rotate(0deg)}
}
@keyframes rigSurprise{
 0%,60%{transform:translateY(0) scale(1)}
 68%{transform:translateY(-8px) scale(1.05)}
 84%{transform:translateY(0) scale(1)}
 92%{transform:translateY(-3px) scale(1.02)}
 100%{transform:translateY(0) scale(1)}
}`;
  document.head.appendChild(css);
  const svg = () => document.querySelector('.stage svg') || document.querySelector('svg[aria-label="Kitchen"]');
  const girlAt = s => { const v = svg(); return v && v.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB'); };
  function seatOf(g) {
    const gw = g.closest('.gw'); if (!gw) return -1;
    const s = gw.getAttribute('data-seat'); return s === null ? -1 : (+s);
  }
  let last = 0;
  function run(thief, victim) {
    const now = performance.now();
    if (now - last < 900) return;
    last = now;
    const a = girlAt(thief), b = girlAt(victim);
    if (!a || !b) return;
    a.classList.remove('rigStealR', 'rigStealL', 'rigSurprise'); void a.offsetWidth;
    a.classList.add(thief === 0 ? 'rigStealR' : 'rigStealL');
    const ts = document.querySelector('.tset[data-seat="' + thief + '"]'); if (ts) ts.classList.add('rigStealing');
    setTimeout(() => { try { if (ts) ts.classList.remove('rigStealing'); } catch (e) { } }, 1150);
    setTimeout(() => { try { b.classList.remove('rigStealR', 'rigStealL', 'rigSurprise'); void b.offsetWidth; b.classList.add('rigSurprise'); } catch (e) { } }, 700);
    setTimeout(() => { try { a.classList.remove('rigStealR', 'rigStealL'); } catch (e) { } }, 1150);
    setTimeout(() => { try { b.classList.remove('rigSurprise'); } catch (e) { } }, 1260);
  }
  function watch() {
    const v = svg(); if (!v) return false;
    if (v.__stealObs) return true;
    const obs = new MutationObserver(muts => {
      for (const m of muts) {
        const t = m.target;
        if (!t || !t.classList) continue;
        if (!(t.classList.contains('girlA') || t.classList.contains('girlB'))) continue;
        if (m.attributeName !== 'class') continue;
        if (!t.classList.contains('snatch')) continue;
        const seat = seatOf(t);
        if (seat < 0) continue;
        run(seat, seat === 0 ? 1 : 0);
      }
    });
    obs.observe(v, { attributes: true, attributeFilter: ['class'], subtree: true });
    v.__stealObs = obs;
    return true;
  }
  if (!watch()) { let n = 0; const iv = setInterval(() => { if (watch() || ++n > 60) clearInterval(iv); }, 250); }
  /* v31: one reaching hand at the grab beat, and dust at her feet on the run beat */
  const NS = 'http://www.w3.org/2000/svg';
  function grabHand(thief, victim) {
    const v = svg(); if (!v) return;
    const src = document.querySelector('.tset[data-seat="' + thief + '"] .workhand');
    const vt = document.querySelector('.tset[data-seat="' + victim + '"] .tool[data-k="cut"]');
    if (!src || !vt) return;
    const palm = src.querySelector('.whPalm'), thumb = src.querySelector('.whThumb');
    if (!palm || !thumb) return;
    const b = vt.getBBox();
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'rigGrabHand');
    g.appendChild(palm.cloneNode(true)); g.appendChild(thumb.cloneNode(true));
    g.setAttribute('transform', 'translate(' + (b.x + b.width * 0.62).toFixed(1) + ',' + (b.y + b.height * 0.18).toFixed(1) + ') rotate(-22) scale(.92)');
    g.style.opacity = '0'; g.style.transition = 'opacity .12s linear';
    v.appendChild(g);
    requestAnimationFrame(() => { g.style.opacity = '1'; });
    setTimeout(() => { g.style.opacity = '0'; }, 240);
    setTimeout(() => { g.remove(); }, 420);
  }
  function dust(thief) {
    const v = svg(); if (!v) return;
    const g = girlAt(thief); if (!g) return;
    const rb = g.getBoundingClientRect();
    const pt = v.createSVGPoint(); pt.x = rb.left + rb.width * 0.5; pt.y = rb.top + rb.height * 0.97;
    const loc = pt.matrixTransform(v.getScreenCTM().inverse());
    const bx = loc.x, by = loc.y;
    for (let i = 0; i < 3; i++) {
      const p = document.createElementNS(NS, 'ellipse');
      p.setAttribute('rx', '4'); p.setAttribute('ry', '2.6'); p.setAttribute('fill', '#d9c9b4'); p.setAttribute('opacity', '0');
      const start = document.createElementNS(NS, 'g');
      start.appendChild(p); v.appendChild(start);
      const sx = bx + (thief === 0 ? -6 : 6) * i, sy = by - i * 2;
      const dx = (thief === 0 ? -14 : 14) * (1 + i * 0.4);
      const t0 = performance.now() + i * 90;
      (function step() {
        const now = performance.now();
        if (now < t0) return requestAnimationFrame(step);
        const k = Math.min(1, (now - t0) / 420);
        p.setAttribute('opacity', (0.55 * (1 - k)).toFixed(2));
        start.setAttribute('transform', 'translate(' + (sx + dx * k).toFixed(1) + ',' + (sy - 5 * k).toFixed(1) + ')');
        if (k >= 1) start.remove(); else requestAnimationFrame(step);
      })();
    }
  }
  window.__steal = run;
  const _run = run;
  window.__steal = function (thief, victim) { _run(thief, victim); try { setTimeout(() => dust(thief), 220); setTimeout(() => grabHand(thief, victim), 640); } catch (e) { } };
  window.__armsParts = 37;
})();

/* ==== v31: drive the game's own reactions (happy / sad / surprise) ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = () => document.querySelector('.stage svg');
  const seatOf = g => { const gw = g.closest('.gw'); if (!gw) return -1; const s = gw.getAttribute('data-seat'); return s === null ? -1 : +s; };
  const girlAt = s => { const v = svg(); return v && v.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB'); };
  const timers = {};
  function sparkle(g) {
    const bb = g.getBBox();
    const cx = bb.x + bb.width * 0.5, cy = bb.y + bb.height * 0.06;
    const host = document.createElementNS(NS, 'g');
    host.setAttribute('class', 'rigSpark');
    for (let i = 0; i < 3; i++) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', 'M0 -4 L1.1 -1.1 L4 0 L1.1 1.1 L0 4 L-1.1 1.1 L-4 0 L-1.1 -1.1 Z');
      p.setAttribute('fill', i === 1 ? '#ffd85e' : '#fff3b0');
      p.setAttribute('opacity', '0');
      host.appendChild(p);
    }
    g.appendChild(host);
    const t0 = performance.now();
    (function step() {
      const now = performance.now(), k = Math.min(1, (now - t0) / 620);
      [...host.children].forEach((p, i) => {
        const a = -Math.PI / 2 + (i - 1) * 0.7;
        const r = 6 + 12 * k;
        p.setAttribute('transform', 'translate(' + (cx + Math.cos(a) * r).toFixed(1) + ',' + (cy + Math.sin(a) * r).toFixed(1) + ') scale(' + (0.5 + 0.9 * k).toFixed(2) + ')');
        p.setAttribute('opacity', (k < 0.75 ? 1 - k * 0.4 : (1 - k) * 2.4).toFixed(2));
      });
      if (k >= 1) host.remove(); else requestAnimationFrame(step);
    })();
  }
  function watch() {
    const v = svg(); if (!v) return false;
    if (v.__reactObs) return true;
    const obs = new MutationObserver(ms => {
      for (const m of ms) {
        const t = m.target;
        if (!t || !t.classList) continue;
        if (!(t.classList.contains('girlA') || t.classList.contains('girlB'))) continue;
        if (m.attributeName !== 'class') continue;
        const s = seatOf(t); if (s < 0) continue;
        if (!window.__char) continue;
        if (t.classList.contains('happy')) {
          window.__char.set(s, 'correct'); sparkle(t);
          clearTimeout(timers['h' + s]); timers['h' + s] = setTimeout(() => window.__char.set(s, 'idle'), 620);
        } else if (t.classList.contains('sad')) {
          window.__char.set(s, 'wrong');
          clearTimeout(timers['s' + s]); timers['s' + s] = setTimeout(() => window.__char.set(s, 'idle'), 1000);
        }
      }
    });
    obs.observe(v, { attributes: true, attributeFilter: ['class'], subtree: true });
    v.__reactObs = obs;
    return true;
  }
  if (!watch()) { let n = 0; const iv = setInterval(() => { if (watch() || ++n > 80) clearInterval(iv); }, 250); }
})();

/* ==== v31: the hand changes with the tool - press the lid, stir with a spoon, never a knife in a blender ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const css = document.createElement('style');
  css.textContent = `
.workhand.hMix .whBlade,.workhand.hMix .whHandle,.workhand.hMix .whSpine,.workhand.hMix .whEdge,
.workhand.hStove .whBlade,.workhand.hStove .whHandle,.workhand.hStove .whSpine,.workhand.hStove .whEdge{display:none !important}
.workhand.hServe{opacity:0 !important}
.workhand .whSpoon{display:none}
.workhand.hStove .whSpoon{display:block}
.tool.on[data-k="mix"]>rect:nth-last-of-type(1),.tool.on[data-k="mix"]>rect:nth-last-of-type(2){animation:rigLid 620ms ease-in-out infinite}
@keyframes rigLid{0%,100%{transform:translateY(0)}50%{transform:translateY(1.7px)}}
.rigGrabHand{pointer-events:none}
`;
  document.head.appendChild(css);
  function spoon() {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'whSpoon');
    g.innerHTML = '<path d="M-19 -21 L5 -3" stroke="#c9d2da" stroke-width="2.4" stroke-linecap="round" fill="none"/>' +
      '<ellipse cx="8" cy="0" rx="5.2" ry="3.6" fill="#dfe7ee" stroke="#8f9aa3" stroke-width=".9"/>';
    return g;
  }
  function tick() {
    for (const s of [0, 1]) {
      const t = document.querySelector('.tset[data-seat="' + s + '"]');
      const wh = t && t.querySelector('.workhand');
      if (!wh) continue;
      const on = t.querySelector('.tool.on') || t.querySelector('.tool.__force');
      const k = on ? on.getAttribute('data-k') : null;
      wh.classList.toggle('hMix', k === 'mix');
      wh.classList.toggle('hStove', k === 'stove');
      wh.classList.toggle('hServe', k === 'serve');
      if (k === 'stove' && !wh.querySelector('.whSpoon')) wh.appendChild(spoon());
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

/* ==== v32: station hands placed by hand, fire in front of the pot, the mix changes colour ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const css = document.createElement('style');
  css.textContent = `
.rigFlameFront{opacity:0;transition:opacity .25s;transform-box:fill-box;transform-origin:center bottom}
.rigFlameFront.rigOn{opacity:1;animation:rigFlame .42s ease-in-out infinite alternate}
@keyframes rigFlame{from{transform:scaleY(.9) scaleX(.96)}to{transform:scaleY(1.2) scaleX(1.08)}}
.rigTint{opacity:0;transition:opacity .3s}
.rigTint.rigOn{opacity:.5;animation:rigMix 2.6s linear infinite}
@keyframes rigMix{0%{fill:#f3e6cd}25%{fill:#efb877}50%{fill:#e0703a}75%{fill:#c2552b}100%{fill:#f3e6cd}}
.rigClapHand{pointer-events:none}
`;
  document.head.appendChild(css);
  const svg = () => document.querySelector('.stage svg');
  const tset = s => { const v = svg(); return v && v.querySelector('.tset[data-seat="' + s + '"]'); };

  /* fire that licks the front of the pot instead of hiding behind it */
  const flamePath = (x, base, h, w, lean) => 'M' + x.toFixed(1) + ' ' + base.toFixed(1) +
    ' C' + (x - w).toFixed(1) + ' ' + (base - h * .55).toFixed(1) + ' ' + (x - w * .9 + lean).toFixed(1) + ' ' + (base - h * .85).toFixed(1) + ' ' + (x + lean).toFixed(1) + ' ' + (base - h).toFixed(1) +
    ' C' + (x + w * .9 + lean).toFixed(1) + ' ' + (base - h * .8).toFixed(1) + ' ' + (x + w).toFixed(1) + ' ' + (base - h * .45).toFixed(1) + ' ' + x.toFixed(1) + ' ' + base.toFixed(1) + ' Z';
  function fireFront(t) {
    if (t.querySelector('.rigFire')) return;
    const b = t.getBBox();
    const base = b.y + b.height * 0.97, cx = b.x + b.width * 0.5;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'rigFire');
    const specs = [[-0.2, 0.36, -2], [0, 0.5, 1], [0.2, 0.32, 3]];
    specs.forEach(([dx, hh, lean]) => {
      const x = cx + b.width * dx, h = b.height * hh, w = h * 0.44;
      const one = document.createElementNS(NS, 'g');
      [[1, '#e8451b'], [0.84, '#ff7a18'], [0.62, '#ffc23d'], [0.34, '#fff3b0']].forEach(([k, c]) => {
        one.appendChild(document.createElementNS(NS, 'path'));
        const el = one.lastChild;
        el.setAttribute('d', flamePath(0, 0, h * k, w * k, lean * k));
        el.setAttribute('fill', c);
      });
      one.style.transformBox = 'fill-box';
      one.style.transformOrigin = '50% 100%';
      g.appendChild(one);
      try {
        one.animate([
          { transform: 'translate(' + x.toFixed(1) + 'px,' + base.toFixed(1) + 'px) scaleY(.84) scaleX(.93)' },
          { transform: 'translate(' + x.toFixed(1) + 'px,' + base.toFixed(1) + 'px) scaleY(1.2) scaleX(1.07)' }
        ], { duration: 340 + Math.abs(lean) * 26, delay: Math.abs(lean) * 40, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
      } catch (e) { }
    });
    t.appendChild(g);
  }
  /* the mix changes colour: a tint over the jar, cycling while it runs */
  function tint(t) {
    if (t.querySelector('.rigTint')) return;
    const g = t.querySelector('path[fill^="url(#glass)"]'); if (!g) return;
    const c = g.cloneNode(true);
    c.setAttribute('class', 'rigTint');
    c.removeAttribute('fill');
    g.parentNode.insertBefore(c, g.nextSibling);
  }
  function tick() {
    if (!window.__hard) {
      for (const s of [0, 1]) {
        const t = tset(s); if (!t) continue;
        const st = t.querySelector('.tool[data-k="stove"]'); if (st) fireFront(st);
        const mx = t.querySelector('.tool[data-k="mix"]'); if (mx) tint(mx);
        if (st) {
          fireFront(st);
          const fr = st.querySelector('.rigFire');
          if (fr) fr.style.display = (st.classList.contains('on') || st.classList.contains('__force')) ? '' : 'none';
        }
        const ti = t.querySelector('.rigTint');
        if (ti) ti.classList.toggle('rigOn', !!mx && (mx.classList.contains('on') || mx.classList.contains('__force')));
        const wh = t.querySelector('.workhand');
        if (wh) {
          const on = t.querySelector('.tool.on') || t.querySelector('.tool.__force');
          const k = on ? on.getAttribute('data-k') : null;
          wh.classList.toggle('hMix', k === 'mix');
          wh.classList.toggle('hStove', k === 'stove');
          wh.classList.toggle('hServe', k === 'serve');
          if (k === 'stove' && !wh.querySelector('.whSpoon')) {
            const sp = document.createElementNS(NS, 'g');
            sp.setAttribute('class', 'whSpoon');
            sp.innerHTML = '<path d="M-19 -21 L5 -3" stroke="#c9d2da" stroke-width="2.4" stroke-linecap="round" fill="none"/><ellipse cx="8" cy="0" rx="5.2" ry="3.6" fill="#dfe7ee" stroke="#8f9aa3" stroke-width=".9"/>';
            wh.appendChild(sp);
          }
        }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  /* hand placement per station: runs after the v28 sync, so it wins */
  function place() {
    for (const s of [0, 1]) {
      const t = tset(s); if (!t) continue;
      const wh = t.querySelector('.workhand'); if (!wh) continue;
      const on = t.querySelector('.tool.on') || t.querySelector('.tool.__force'); if (!on) continue;
      const k = on.getAttribute('data-k');
      const b = on.getBBox();
      const now = performance.now();
      let x = b.x + b.width * 0.5, y = b.y + b.height * 0.5, sc = 0.82, rot = 0;
      if (k === 'cut') {
        const p = (now % 520) / 520, lift = Math.sin(Math.PI * p);
        sc = 0.82; x = b.x + b.width * 0.5 + 13; y = b.y + b.height * 0.04 + 16 - 15 * lift; rot = -8 * lift;
      } else if (k === 'mix') {
        const p = (now % 620) / 620;
        sc = 0.7; x = b.x + b.width * 0.5 + 17; y = b.y + b.height * 0.05 + 18 - 3 * Math.sin(Math.PI * p);
      } else if (k === 'stove') {
        const p = (now % 620) / 620;
        sc = 0.62; x = b.x + b.width * 0.18 + 10; y = b.y + b.height * 0.3 + 12; rot = 9 * Math.sin(2 * Math.PI * p);
      } else if (k === 'serve') { sc = 0.7; x = b.x + b.width * 0.34 + 11; y = b.y + b.height * 0.3 + 14; }
      wh.setAttribute('transform', 'translate(' + x.toFixed(2) + ',' + y.toFixed(2) + ') scale(' + sc + ') rotate(' + rot + ')');
    }
    requestAnimationFrame(place);
  }
  requestAnimationFrame(place);
})();

/* ==== v32: the loser claps, and the stage is held so it is seen ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const HOLD_MS = 1200;
  const svg = () => document.querySelector('.stage svg');
  const girlAt = s => { const v = svg(); return v && v.querySelector('.gw[data-seat="' + s + '"] .girlA, .gw[data-seat="' + s + '"] .girlB'); };
  function clap(seat) {
    const g = girlAt(seat); if (!g) return;
    const wh = document.querySelector('.tset[data-seat="' + seat + '"] .workhand');
    const palm = wh && wh.querySelector('.whPalm'), thumb = wh && wh.querySelector('.whThumb');
    if (!palm || !thumb) return;
    const bb = g.getBBox();
    const cx = bb.x + bb.width * 0.5, cy = bb.y + bb.height * 0.86;
    const host = document.createElementNS(NS, 'g');
    host.setAttribute('class', 'rigClapHand');
    const paint = (node, src) => {
      const cs = getComputedStyle(src);
      node.setAttribute('fill', cs.fill && cs.fill !== 'none' ? cs.fill : '#ffd7bc');
      node.setAttribute('stroke', cs.stroke && cs.stroke !== 'none' ? cs.stroke : '#c07d52');
      node.setAttribute('stroke-width', cs.strokeWidth || '1.4');
      node.setAttribute('stroke-linejoin', 'round');
      return node;
    };
    const L = document.createElementNS(NS, 'g'), R = document.createElementNS(NS, 'g');
    L.appendChild(paint(palm.cloneNode(true), palm)); L.appendChild(paint(thumb.cloneNode(true), thumb));
    R.appendChild(paint(palm.cloneNode(true), palm)); R.appendChild(paint(thumb.cloneNode(true), thumb));
    host.appendChild(L); host.appendChild(R); g.appendChild(host);
    const t0 = performance.now();
    (function step() {
      const now = performance.now(), k = (now - t0) / HOLD_MS;
      const hit = Math.abs(Math.sin(k * Math.PI * 3.2));
      const gap = 18 - 14 * hit;
      L.setAttribute('transform', 'translate(' + (cx - gap).toFixed(1) + ',' + (cy - 2 * hit).toFixed(1) + ') scale(.62,.66) rotate(14)');
      R.setAttribute('transform', 'translate(' + (cx + gap).toFixed(1) + ',' + (cy - 2 * hit).toFixed(1) + ') scale(-.62,.66) rotate(14)');
      const j = Math.abs(Math.sin(k * Math.PI * 3.2));
      g.style.transformOrigin = '50% 100%';
      if (k >= 1) { host.remove(); return; }
      requestAnimationFrame(step);
    })();
  }
  let handled = null;
  function watch() {
    const el = document.getElementById('scBetween');
    if (!el) return false;
    if (el.__clapObs) return true;
    const check = () => {
      const vis = getComputedStyle(el).display !== 'none';
      if (!vis || handled === el.__round) return;
      el.__round = (el.__round || 0) + 1;
      handled = el.__round;
      const rows = [...el.querySelectorAll('.brow')];
      let loser = 1;
      if (rows.length >= 2) loser = rows[0].classList.contains('lead') ? 1 : 0;
      el.style.setProperty('display', 'none', 'important');
      try { clap(loser); } catch (e) { }
      setTimeout(() => { el.style.removeProperty('display'); }, HOLD_MS);
    };
    const obs = new MutationObserver(() => { try { check(); } catch (e) { } });
    obs.observe(el, { attributes: true, attributeFilter: ['class', 'style'], subtree: false });
    el.__clapObs = obs;
    return true;
  }
  if (!watch()) { let n = 0; const iv = setInterval(() => { if (watch() || ++n > 80) clearInterval(iv); }, 250); }
  window.__clap = clap;
  window.__holdMs = HOLD_MS;
})();

/* ==== v35: the serve sequence - the plate comes up, the lid drops on, a shine sweeps, confetti ==== */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svg = () => document.querySelector('.stage svg');
  const tset = s => { const v = svg(); return v && v.querySelector('.tset[data-seat="' + s + '"]'); };
  const busy = {};
  function play(seat) {
    if (busy[seat]) return;
    const t = tset(seat); if (!t) return;
    const tool = t.querySelector('.tool[data-k="serve"]'); if (!tool) return;
    busy[seat] = true;
    const b = tool.getBBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height * 0.42;
    const W = b.width, H = b.height;
    /* the plate comes up and forward */
    tool.style.transformBox = 'fill-box';
    tool.style.transformOrigin = '50% 100%';
    try {
      tool.animate([
        { transform: 'translateY(-9px) scale(.9)' },
        { transform: 'translateY(0) scale(1.14)' }
      ], { duration: 430, easing: 'cubic-bezier(.2,.85,.3,1)', fill: 'both' });
    } catch (e) { }
    const host = mk('g', {}); t.appendChild(host);
    /* the lid drops on and settles */
    const lid = mk('g', {});
    lid.appendChild(mk('path', { d: 'M' + (cx - W * 0.42).toFixed(1) + ' ' + cy.toFixed(1) + ' q' + (W * 0.42).toFixed(1) + ' ' + (-H * 0.62).toFixed(1) + ' ' + (W * 0.84).toFixed(1) + ' 0 z', fill: '#e6eef4', stroke: '#8f9aa3', 'stroke-width': '1.1' }));
    lid.appendChild(mk('ellipse', { cx: cx.toFixed(1), cy: (cy - H * 0.02).toFixed(1), rx: (W * 0.46).toFixed(1), ry: (H * 0.07).toFixed(1), fill: '#cfdae3', stroke: '#8f9aa3', 'stroke-width': '1' }));
    lid.appendChild(mk('ellipse', { cx: cx.toFixed(1), cy: (cy - H * 0.6).toFixed(1), rx: (W * 0.07).toFixed(1), ry: (H * 0.07).toFixed(1), fill: '#b9c6d0' }));
    host.appendChild(lid);
    try {
      lid.animate([
        { transform: 'translateY(' + (-H * 0.9).toFixed(1) + 'px)', opacity: 0 },
        { transform: 'translateY(0px)', opacity: 1 }
      ], { duration: 300, delay: 400, easing: 'cubic-bezier(.3,0,.6,1)', fill: 'both' });
    } catch (e) { }
    /* a shine sweeps across the lid */
    const shine = mk('rect', { x: (cx - 5).toFixed(1), y: (cy - H * 0.5).toFixed(1), width: '3', height: (H * 0.55).toFixed(1), fill: '#ffffff', opacity: '0', rx: '1.5' });
    shine.setAttribute('transform', 'rotate(18 ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')');
    host.appendChild(shine);
    try {
      shine.animate([
        { transform: 'translateX(' + (-W * 0.42).toFixed(1) + 'px)', opacity: 0 },
        { opacity: 0.9, offset: 0.5 },
        { transform: 'translateX(' + (W * 0.42).toFixed(1) + 'px)', opacity: 0 }
      ], { duration: 360, delay: 760, easing: 'ease-out', fill: 'both' });
    } catch (e) { }
    /* confetti */
    for (let i = 0; i < 10; i++) {
      const c = mk('rect', { x: '-1.6', y: '-1.6', width: '3.2', height: '3.2', rx: '.8', fill: ['#ffd85e', '#e5492f', '#4a9a52', '#3f7fd6', '#f2a13e'][i % 5], opacity: '0' });
      const g = mk('g', {}); g.appendChild(c); host.appendChild(g);
      g.setAttribute('transform', 'translate(' + cx.toFixed(1) + ',' + cy.toFixed(1) + ')');
      const ang = (-Math.PI / 2) + (i - 4.5) * 0.26;
      const r = 16 + (i % 4) * 5;
      const dx = Math.cos(ang) * r, dy = Math.sin(ang) * r;
      try {
        c.animate([
          { transform: 'translate(0px,0px) rotate(0deg)', opacity: 0 },
          { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) rotate(' + (120 + i * 30) + 'deg)', opacity: 1, offset: 0.45 },
          { transform: 'translate(' + (dx * 1.25).toFixed(1) + 'px,' + (dy + 20).toFixed(1) + 'px) rotate(' + (300 + i * 40) + 'deg)', opacity: 0 }
        ], { duration: 760, delay: 820 + i * 26, easing: 'cubic-bezier(.2,.6,.5,1)', fill: 'both' });
      } catch (e) { }
    }
    setTimeout(() => { try { host.remove(); } catch (e) { } busy[seat] = false; }, 2000);
  }
  function tick() {
    if (!window.__hard) {
      for (const s of [0, 1]) {
        const t = tset(s); if (!t) continue;
        const on = t.querySelector('.tool.on[data-k="serve"]') || t.querySelector('.tool.__force[data-k="serve"]');
        if (on) play(s);
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.__serve = play;
})();
