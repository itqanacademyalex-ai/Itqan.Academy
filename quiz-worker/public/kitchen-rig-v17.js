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
    const a = { x: nb.x + nb.width / 2, y: nb.y + nb.height * 0.16, w: nb.width, h: nb.height, cx: cx, cy: cy };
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
    g.innerHTML =
      '<g class="whole"><ellipse class="boardfood" rx="7.6" ry="6.6"/>' +
      '<path d="M0 -6.2 q2 -3.4 3.8 -2 q-1.8 2.4 -3.8 2" fill="#4a9a52" stroke="#357338" stroke-width=".7"/></g>' +
      '<g class="cut" style="display:none">' +
      '<path class="boardfood" d="M-11 2 q11 -6.4 11 1.6 q0 7.4 -11 4 z"/>' +
      '<path class="boardfood" d="M11 2 q-11 -6.4 -11 1.6 q0 7.4 11 4 z" opacity=".92"/>' +
      '<ellipse cx="-6" cy="3.6" rx="3.4" ry="3" fill="#f9c9b6" stroke="#c2553c" stroke-width=".7"/>' +
      '<ellipse cx="6" cy="3.6" rx="3.4" ry="3" fill="#f9c9b6" stroke="#c2553c" stroke-width=".7"/>' +
      '</g>' +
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
  function startWork(s, k) { W[s] = { k: k, t0: performance.now(), pieces: 0 }; rig(s); }
  function endWork(s) { W[s] = null; const R = rigs[s]; if (R) R.hand.setAttribute('opacity', '0'); }

  function paint(s, now) {
    const R = rig(s); if (!R) return;
    const w = W[s];
    let k = w ? w.k : null, t = w ? (now - w.t0) : 0;
    if (window.__wf && window.__wf.seat === s) { k = window.__wf.k; t = window.__wf.t * 1000; }
    if (!k) { R.hand.setAttribute('opacity', '0'); return; }
    R.hand.setAttribute('opacity', '1');
    const a = R.a;
    if (k === 'cut') {
      const CYC = 550;
      const p = (t % CYC) / CYC;
      const lift = Math.sin(Math.PI * p);           /* 0 at the bottom, 1 at the top */
      const y = -16 * lift;                          /* blade tip travels y-16 .. y0 */
      const rot = -8 * lift;                         /* lifts on the up-beat, flat on the down-beat */
      R.hand.setAttribute('transform',
        'translate(' + a.x.toFixed(2) + ',' + (a.y + y).toFixed(2) + ') rotate(' + rot.toFixed(2) + ')');
      /* one chop per cycle, on the way down */
      const cyc = Math.floor(t / CYC);
      if (cyc !== R.lastChop) {
        R.lastChop = cyc; R.chopped = Math.min(1, R.chopped + 1); R.flash = now;
      }
      const whole = R.food.querySelector('.whole'), cutG = R.food.querySelector('.cut'), line = R.food.querySelector('.cutline');
      if (whole) whole.style.display = R.chopped ? 'none' : '';
      if (cutG) cutG.style.display = R.chopped ? '' : 'none';
      if (line) line.setAttribute('opacity', (now - R.flash < 80) ? '1' : '0');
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
