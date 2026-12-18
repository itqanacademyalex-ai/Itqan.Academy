/* render2.js — night broadcast render layer for Quiz Football (VISUAL ONLY)
   Owns nothing but pixels: it reads a snapshot of the game state handed to it by
   game.js and draws the pitch, stadium, ball and overlays. Game logic, scoring,
   online sync, questions and PDF loading are untouched.
   Flag: index.html loads it only when the URL has ?rv=2 ; without it the old
   renderer runs exactly as before, so rollback is the query string. */

const CW = 900, CH = 360, BAND_STAD = 58, BAND_BOARD = 76;
/* same projection the game logic uses (game.js Pr/Sc). Pure math, no state. */
const Pr = (u, v) => [450 + (u - .5) * (640 + 190 * v), 78 + v * 262];
const Sc = v => .62 + .5 * v;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

let cv = null, g = null, S = 1, K = 1, L = null, boards = [], shoot = null, Q = 'med', ready = false;
/* camera: option A - wide during every question, gentle push only in the gap after a correct answer and in the shot */
const cam = { x: CW / 2, y: CH / 2, z: 1 }; let lastTm = 0;
/* quality tiers: auto measures the frame cost and steps resolution down before frames drop */
let dyn = 1, auto = false, fSamples = [];
const CAM_TAU = .35, CAM_ZOOM = 1.06;
const params = new URLSearchParams(location.search);

function mul(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * K)); c.height = Math.max(1, Math.round(h * K)); const x = c.getContext('2d'); x.scale(K, K); return [c, x] }

/* ---------- static art ---------- */
function buildStadium() {
  const W = CW + 60, [c, x] = mk(W, BAND_STAD + 6);
  const R = mul(7);
  // night sky + roof structure
  let sky = x.createLinearGradient(0, 0, 0, BAND_STAD);
  sky.addColorStop(0, '#050a18'); sky.addColorStop(.55, '#0a1430'); sky.addColorStop(1, '#122244');
  x.fillStyle = sky; x.fillRect(0, 0, W, BAND_STAD + 6);
  // roof truss
  x.strokeStyle = 'rgba(120,150,200,.18)'; x.lineWidth = 1;
  for (let i = 0; i < 12; i++) { const px = i * 84 + 20; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + 60, 9); x.stroke(); }
  x.fillStyle = '#060b18'; x.fillRect(0, 0, W, 7);
  x.fillStyle = 'rgba(140,170,220,.10)'; x.fillRect(0, 6, W, 2);

  // upper tier
  const rows = Q === 'low' ? 3 : 5;
  const pal = ['#e8e8ee', '#d33b3b', '#2f6df0', '#ffd84a', '#33a05a', '#f08a3c', '#8e9bb5', '#c8d0e0'];
  for (let r = 0; r < rows; r++) {
    const y = 10 + r * 5.2;
    x.globalAlpha = .5 + r * .07;
    for (let k = 0; k < (W / 4.4 | 0); k++) {
      if (R() < .12) continue;
      x.fillStyle = pal[(R() * pal.length) | 0];
      x.fillRect(k * 4.4 + (r % 2) * 2 + 2, y + 1.6, 2.6, 2.6);
      x.fillStyle = '#c79a74'; x.fillRect(k * 4.4 + (r % 2) * 2 + 2.6, y + .6, 1.4, 1.4);
    }
  }
  // walkway + wall between tiers
  x.globalAlpha = 1; x.fillStyle = '#0b1426'; x.fillRect(0, 35, W, 5);
  x.fillStyle = 'rgba(150,180,225,.18)'; x.fillRect(0, 35, W, 1);
  // lower tier
  for (let r = 0; r < (Q === 'low' ? 2 : 3); r++) {
    const y = 40 + r * 5;
    x.globalAlpha = .72 + r * .08;
    for (let k = 0; k < (W / 4.4 | 0); k++) {
      if (R() < .1) continue;
      x.fillStyle = pal[(R() * pal.length) | 0];
      x.fillRect(k * 4.4 + (r % 2) * 2 + 2, y + 1.6, 2.6, 2.6);
      x.fillStyle = '#c79a74'; x.fillRect(k * 4.4 + (r % 2) * 2 + 2.6, y + .6, 1.4, 1.4);
    }
  }
  // aisles
  x.globalAlpha = 1; x.fillStyle = 'rgba(4,8,18,.75)';
  for (let px = 40; px < W; px += 150) x.fillRect(px, 8, 9, BAND_STAD - 8);
  // front barrier
  x.fillStyle = '#0d1a30'; x.fillRect(0, BAND_STAD - 6, W, 6);
  x.fillStyle = 'rgba(150,185,235,.22)'; x.fillRect(0, BAND_STAD - 6, W, 1);

  // stadium screen
  const sx = W / 2 - 62, sy = 13, sw = 124, sh = 24;
  x.fillStyle = '#06101f'; x.fillRect(sx - 2, sy - 2, sw + 4, sh + 4);
  const scr = x.createLinearGradient(sx, sy, sx, sy + sh);
  scr.addColorStop(0, '#123055'); scr.addColorStop(1, '#0a1a2e');
  x.fillStyle = scr; x.fillRect(sx, sy, sw, sh);
  x.fillStyle = 'rgba(120,220,255,.85)'; x.font = 'bold 9px Tahoma'; x.textAlign = 'center';
  x.fillText('QUIZ FOOTBALL', sx + sw / 2, sy + 11);
  x.fillStyle = 'rgba(255,216,74,.9)'; x.font = 'bold 8px Tahoma';
  x.fillText('ITQAN ACADEMY', sx + sw / 2, sy + 20);
  x.strokeStyle = 'rgba(120,220,255,.35)'; x.lineWidth = 1; x.strokeRect(sx, sy, sw, sh);
  // screen glow
  const gl = x.createRadialGradient(sx + sw / 2, sy + sh / 2, 4, sx + sw / 2, sy + sh / 2, 90);
  gl.addColorStop(0, 'rgba(90,180,255,.13)'); gl.addColorStop(1, 'rgba(90,180,255,0)');
  x.fillStyle = gl; x.fillRect(sx - 90, sy - 60, sw + 180, sh + 120);

  // floodlight pylons
  for (const px of [110, 330, 570, 790]) {
    x.fillStyle = '#0a1222'; x.fillRect(px - 2, 0, 4, 16);
    x.fillStyle = '#16233c'; x.fillRect(px - 14, 0, 28, 9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      x.fillStyle = 'rgba(255,246,214,.95)'; x.fillRect(px - 12 + i * 9, 1.5 + j * 4, 6, 3);
    }
    const fg = x.createRadialGradient(px, 4, 2, px, 4, 46);
    fg.addColorStop(0, 'rgba(255,248,220,.20)'); fg.addColorStop(1, 'rgba(255,248,220,0)');
    x.fillStyle = fg; x.fillRect(px - 46, -6, 92, 60);
  }
  return c;
}

function boardTex(i) {
  const [c, x] = mk(CW / 4, BAND_BOARD - BAND_STAD);
  const h = BAND_BOARD - BAND_STAD;
  const bg = ['#12233f', '#3a1220', '#122e1e', '#2a2410'][i];
  const fg = ['#8fc4ff', '#ff9aa6', '#9fe6b4', '#ffe08a'][i];
  const tx = ['QUIZ FOOTBALL', 'FAIR PLAY', 'ITQAN ACADEMY', 'GOAL!'][i];
  x.fillStyle = bg; x.fillRect(0, 0, CW / 4, h);
  x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(0, 0, CW / 4, 2);
  x.fillStyle = fg; x.font = 'bold 9px Tahoma'; x.textAlign = 'center';
  x.fillText(tx, CW / 8, h / 2 + 3.2);
  return c;
}

function buildPitch() {
  const [c, x] = mk(CW, CH);
  const R = mul(23);
  const P = (u, v) => Pr(u, v);
  const poly = (pts, fill) => { x.beginPath(); pts.forEach((q, i) => { const z = P(q[0], q[1]); i ? x.lineTo(z[0], z[1]) : x.moveTo(z[0], z[1]) }); x.closePath(); if (fill) { x.fillStyle = fill; x.fill() } };
  const line = (pts, w) => { x.beginPath(); pts.forEach((q, i) => { const z = P(q[0], q[1]); i ? x.lineTo(z[0], z[1]) : x.moveTo(z[0], z[1]) }); x.lineWidth = w || 2.2; x.stroke() };

  // surround (outside the touchlines)
  const ap = x.createLinearGradient(0, BAND_BOARD, 0, CH);
  ap.addColorStop(0, '#123a22'); ap.addColorStop(.5, '#17512c'); ap.addColorStop(1, '#1b5c33');
  x.fillStyle = ap; x.fillRect(0, BAND_BOARD, CW, CH - BAND_BOARD);
  const sg = x.createLinearGradient(0, BAND_BOARD, 0, CH);
  sg.addColorStop(0, 'rgba(0,0,0,.45)'); sg.addColorStop(.4, 'rgba(0,0,0,.05)'); sg.addColorStop(1, 'rgba(0,0,0,.25)');
  x.fillStyle = sg; x.fillRect(0, BAND_BOARD, CW, CH - BAND_BOARD);

  // pitch body
  poly([[0, 0], [1, 0], [1, 1], [0, 1]], '#1b5f30');
  x.save();
  x.beginPath(); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((q, i) => { const z = P(q[0], q[1]); i ? x.lineTo(z[0], z[1]) : x.moveTo(z[0], z[1]) }); x.closePath(); x.clip();
  // mowing stripes
  for (let k = 0; k < 14; k++) {
    const u0 = k / 14, u1 = (k + 1) / 14;
    x.fillStyle = k % 2 ? '#267c3b' : '#1f6f34';
    x.beginPath(); [[u0, 0], [u1, 0], [u1, 1], [u0, 1]].forEach((q, i) => { const z = P(q[0], q[1]); i ? x.lineTo(z[0], z[1]) : x.moveTo(z[0], z[1]) }); x.closePath(); x.fill();
  }
  // depth shading: darker far, warmer near
  const dg = x.createLinearGradient(0, 78, 0, CH);
  dg.addColorStop(0, 'rgba(2,12,26,.50)'); dg.addColorStop(.35, 'rgba(4,16,32,.14)'); dg.addColorStop(1, 'rgba(255,238,190,.04)');
  x.fillStyle = dg; x.fillRect(0, 78, CW, CH - 78);
  // grain
  for (let i = 0; i < (Q === 'low' ? 1500 : 3400); i++) {
    const u = R(), v = R(), z = P(u, v);
    x.fillStyle = R() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)';
    x.fillRect(z[0], z[1], 1, 1.4);
  }
  // worn patches
  const worn = [[.10, .5, 46, 20], [.90, .5, 46, 20], [.5, .5, 40, 16], [.5, .12, 70, 10]];
  for (const [u, v, rx, ry] of worn) {
    const z = P(u, v);
    const wg = x.createRadialGradient(z[0], z[1], 1, z[0], z[1], rx);
    wg.addColorStop(0, 'rgba(120,100,60,.22)'); wg.addColorStop(1, 'rgba(120,100,60,0)');
    x.save(); x.translate(z[0], z[1]); x.scale(1, ry / rx); x.translate(-z[0], -z[1]);
    x.fillStyle = wg; x.beginPath(); x.arc(z[0], z[1], rx, 0, 7); x.fill(); x.restore();
  }
  x.restore();

  // markings
  x.strokeStyle = 'rgba(255,255,255,.82)'; x.lineJoin = 'round'; x.lineCap = 'round';
  line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], 2.4);
  line([[.5, 0], [.5, 1]], 2.2);
  const circ = []; for (let a = 0; a <= 40; a++) circ.push([.5 + .087 * Math.cos(a / 40 * 6.283), .5 + .135 * Math.sin(a / 40 * 6.283)]);
  line(circ, 2.2);
  [0, 1].forEach(s => {
    const f = u => s ? 1 - u : u;
    line([[f(0), .204], [f(.157), .204], [f(.157), .796], [f(0), .796]], 2.2);
    line([[f(0), .365], [f(.052), .365], [f(.052), .635], [f(0), .635]], 2.2);
    const sp = P(f(.105), .5);
    x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(sp[0], sp[1], 2.2, 0, 7); x.fill();
    const arc = []; for (let a = -1.05; a <= 1.05; a += .12) arc.push([f(.105) + (s ? .075 : -.075) * Math.cos(a), .5 + .105 * Math.sin(a)]);
    line(arc, 2);
  });
  const cs = P(.5, .5); x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(cs[0], cs[1], 2.4, 0, 7); x.fill();
  // corner arcs
  [[0, 0, 0, .5], [1, 0, Math.PI - .5, Math.PI], [0, 1, -.5, 0], [1, 1, Math.PI, Math.PI + .5]].forEach(([u, v, a0, a1]) => {
    const z = P(u, v), r = 8 * Sc(v);
    x.beginPath(); x.arc(z[0], z[1], r, a0, a1); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.7)'; x.stroke();
  });

  // goals + nets (small 3D box behind each goal line)
  [0, 1].forEach(s2 => {
    const gx = u => s2 ? 1 - u : u;
    const D = .030, v1 = .446, v2 = .554;
    const f1 = P(gx(0), v1), f2 = P(gx(0), v2);
    const b1 = P(gx(-D), v1), b2 = P(gx(-D), v2);
    const h = 32 * Sc(.5), hb = h * .86;
    x.fillStyle = 'rgba(5,12,24,.55)';
    x.beginPath(); x.moveTo(f1[0], f1[1]); x.lineTo(b1[0], b1[1]); x.lineTo(b2[0], b2[1]); x.lineTo(f2[0], f2[1]); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(235,242,255,.30)'; x.lineWidth = .7;
    for (let i = 0; i <= 6; i++) { const t = i / 6; const px = b1[0] + (b2[0] - b1[0]) * t, py = b1[1] + (b2[1] - b1[1]) * t; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - hb); x.stroke() }
    for (let j = 0; j <= 4; j++) { const y = -hb * j / 4; x.beginPath(); x.moveTo(b1[0], b1[1] + y); x.lineTo(b2[0], b2[1] + y); x.stroke() }
    x.strokeStyle = 'rgba(235,242,255,.20)';
    for (let i = 0; i <= 4; i++) { const t = i / 4; x.beginPath(); x.moveTo(f1[0] + (f2[0] - f1[0]) * t, f1[1] + (f2[1] - f1[1]) * t - h); x.lineTo(b1[0] + (b2[0] - b1[0]) * t, b1[1] + (b2[1] - b1[1]) * t - hb); x.stroke() }
    x.beginPath(); x.moveTo(f1[0], f1[1] - h); x.lineTo(b1[0], b1[1] - hb); x.moveTo(f2[0], f2[1] - h); x.lineTo(b2[0], b2[1] - hb); x.stroke();
    x.strokeStyle = '#f6f9ff'; x.lineWidth = 2.2; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(f1[0], f1[1]); x.lineTo(f1[0], f1[1] - h); x.lineTo(f2[0], f2[1] - h); x.lineTo(f2[0], f2[1]); x.stroke();
  });

  // corner flags
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([u, v]) => {
    const z = P(u, v), h = 17 * Sc(v), fw = 9 * Sc(v);
    x.strokeStyle = '#e8eef8'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(z[0], z[1]); x.lineTo(z[0], z[1] - h); x.stroke();
    x.fillStyle = u ? '#e03a3a' : '#ffd84a';
    x.beginPath(); x.moveTo(z[0], z[1] - h); x.lineTo(z[0] + (u ? -fw : fw), z[1] - h + fw * .55); x.lineTo(z[0], z[1] - h + fw * 1.1); x.closePath(); x.fill();
  });

  // floodlight pools + vignette
  [[300, 210], [600, 210]].forEach(([px, py]) => {
    const fg = x.createRadialGradient(px, py, 10, px, py, 240);
    fg.addColorStop(0, 'rgba(255,250,225,.06)'); fg.addColorStop(1, 'rgba(255,250,225,0)');
    x.fillStyle = fg; x.fillRect(0, BAND_BOARD, CW, CH - BAND_BOARD);
  });
  const vg = x.createRadialGradient(CW / 2, CH * .62, 150, CW / 2, CH * .62, 560);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.42)');
  x.fillStyle = vg; x.fillRect(0, BAND_BOARD, CW, CH - BAND_BOARD);
  return c;
}

function buildShoot() {
  const [c, x] = mk(CW, CH);
  const R = mul(91);
  let sky = x.createLinearGradient(0, 0, 0, 60);
  sky.addColorStop(0, '#04070f'); sky.addColorStop(1, '#0a1222');
  x.fillStyle = sky; x.fillRect(0, 0, CW, CH);
  x.fillStyle = '#04070f'; x.fillRect(0, 0, CW, 11);
  x.fillStyle = 'rgba(130,165,220,.10)'; x.fillRect(0, 10, CW, 1.5);
  const pal = ['#b9bcc6', '#9c3131', '#2a5cbf', '#c9a63c', '#2c7a46', '#b96a2c', '#6f7c93'];
  for (let r = 0; r < (Q === 'low' ? 6 : 10); r++) {
    const y = 13 + r * 4.6;
    x.globalAlpha = .30 + r * .035;
    for (let k = 0; k < 210; k++) {
      if (R() < .14) continue;
      x.fillStyle = pal[(R() * pal.length) | 0];
      x.fillRect(k * 4.4 + (r % 2) * 2, y + 1.4, 2.3, 2.3);
    }
  }
  x.globalAlpha = 1;
  x.fillStyle = '#070c16'; x.fillRect(0, 56, CW, 8);
  for (const px of [150, 450, 750]) {
    x.fillStyle = '#080f1c'; x.fillRect(px - 2, 0, 4, 9); x.fillStyle = '#131f36'; x.fillRect(px - 12, 0, 24, 7);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { x.fillStyle = 'rgba(255,246,214,.92)'; x.fillRect(px - 10 + i * 8, 1 + j * 3, 5, 2.5) }
    const fg = x.createRadialGradient(px, 4, 2, px, 4, 46); fg.addColorStop(0, 'rgba(255,248,220,.16)'); fg.addColorStop(1, 'rgba(255,248,220,0)');
    x.fillStyle = fg; x.fillRect(px - 46, -8, 92, 56);
  }
  for (let k = 0; k < 4; k++) {
    x.fillStyle = ['#0d1a2e', '#2c0d17', '#0d2318', '#221d0b'][k]; x.fillRect(k * 225, 64, 225, 13);
    x.fillStyle = ['#7fb4f0', '#e2808c', '#84cfa0', '#e6c877'][k]; x.font = 'bold 9px Tahoma'; x.textAlign = 'center';
    x.fillText(['QUIZ FOOTBALL', 'FAIR PLAY', 'ITQAN ACADEMY', 'GOAL!'][k], k * 225 + 112, 73.5);
  }
  let y = 77, h = 9, k = 0;
  while (y < CH) { x.fillStyle = k % 2 ? '#25743a' : '#1d6630'; x.fillRect(0, y, CW, h); y += h; h *= 1.35; k++ }
  const dg = x.createLinearGradient(0, 77, 0, CH);
  dg.addColorStop(0, 'rgba(2,10,22,.55)'); dg.addColorStop(.35, 'rgba(2,10,22,.12)'); dg.addColorStop(1, 'rgba(255,240,190,.03)');
  x.fillStyle = dg; x.fillRect(0, 77, CW, CH - 77);
  for (let i = 0; i < (Q === 'low' ? 1200 : 2600); i++) { x.fillStyle = R() < .5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)'; x.fillRect(R() * CW, 77 + R() * (CH - 77), 1, 1.4) }
  x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(40, 220); x.lineTo(860, 220); x.stroke();
  x.beginPath(); x.moveTo(270, 220); x.lineTo(220, 262); x.lineTo(680, 262); x.lineTo(630, 220); x.stroke();
  x.beginPath(); x.moveTo(150, 220); x.lineTo(60, 360); x.moveTo(750, 220); x.lineTo(840, 360); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(450, 330, 5, 2.5, 0, 0, 7); x.fill();
  const ng = x.createLinearGradient(0, 120, 0, 220);
  ng.addColorStop(0, 'rgba(3,8,16,.55)'); ng.addColorStop(1, 'rgba(3,8,16,.10)');
  x.fillStyle = ng; x.fillRect(300, 120, 300, 100);
  x.strokeStyle = 'rgba(226,236,255,.30)'; x.lineWidth = .9;
  for (let i = 0; i <= 20; i++) { const px = 300 + i * 15; x.beginPath(); x.moveTo(px, 120); x.lineTo(px, 220); x.stroke() }
  for (let j = 0; j <= 10; j++) { const py = 120 + j * 10; x.beginPath(); x.moveTo(300, py); x.lineTo(600, py); x.stroke() }
  const vg = x.createRadialGradient(CW / 2, CH * .6, 140, CW / 2, CH * .6, 560);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  x.fillStyle = vg; x.fillRect(0, 0, CW, CH);
  return c;
}


/* ---------- players: one sprite, many variations ---------- */
const SKIN = ['#f2cfae', '#e0b184', '#c68a5b', '#a06a41', '#7b4f2e'];
const HAIRC = ['#1b1310', '#2c1c11', '#4a2b15', '#0f0f10', '#6d4a26', '#8d6a3f'];
const BOOT = ['#101318', '#f4f6ff', '#ffd84a', '#e03a3a'];
const NAMEC = ['#5aa0ff', '#ff6b6b'];

function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) }

function skinSprite(key, kit, num, sw, armsUp) {
  const [c, x] = mk(44, 82);
  const h = hash(key);
  const skin = SKIN[h % SKIN.length], hair = HAIRC[(h >> 3) % HAIRC.length], style = (h >> 6) % 4, boot = BOOT[(h >> 9) % BOOT.length];
  const dark = shade(kit, -.28), light = shade(kit, .16);
  x.save(); x.translate(22, 74);
  x.fillStyle = 'rgba(0,0,0,.30)'; x.beginPath(); x.ellipse(0, 0, 12, 4, 0, 0, 7); x.fill();
  x.lineCap = 'round';
  const lx1 = -4 + sw * 8, lx2 = 4 - sw * 8;
  x.strokeStyle = skin; x.lineWidth = 4;
  x.beginPath(); x.moveTo(-4, -14); x.lineTo(lx1, -7); x.moveTo(4, -14); x.lineTo(lx2, -7); x.stroke();
  x.strokeStyle = kit; x.lineWidth = 4.6;
  x.beginPath(); x.moveTo(lx1, -7); x.lineTo(lx1, -2.5); x.moveTo(lx2, -7); x.lineTo(lx2, -2.5); x.stroke();
  x.strokeStyle = boot; x.lineWidth = 5;
  x.beginPath(); x.moveTo(lx1, -2.5); x.lineTo(lx1 + 3, -1); x.moveTo(lx2, -2.5); x.lineTo(lx2 + 3, -1); x.stroke();
  x.fillStyle = '#f3f5fa'; x.fillRect(-8.5, -22, 17, 8);
  x.fillStyle = dark; x.fillRect(-8.5, -22, 17, 1.4);
  x.fillStyle = kit; x.beginPath(); x.moveTo(-9, -40); x.lineTo(9, -40); x.lineTo(9.6, -20); x.lineTo(-9.6, -20); x.closePath(); x.fill();
  x.fillStyle = light; x.fillRect(-9, -40, 18, 1.6);
  x.fillStyle = dark; x.fillRect(-9, -40, 1.6, 20); x.fillRect(7.4, -40, 1.6, 20);
  x.fillStyle = '#f3f5fa'; x.beginPath(); x.moveTo(-3.5, -40); x.lineTo(3.5, -40); x.lineTo(0, -36.5); x.closePath(); x.fill();
  if (num) { x.fillStyle = '#ffffff'; x.font = 'bold 11px Tahoma'; x.textAlign = 'center'; x.fillText(num, 0, -26) }
  x.strokeStyle = skin; x.lineWidth = 3.4;
  if (armsUp) { x.beginPath(); x.moveTo(-8.6, -36); x.lineTo(-16, -53); x.moveTo(8.6, -36); x.lineTo(16, -53); x.stroke();
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(-16.5, -54.5, 3.6, 0, 7); x.arc(16.5, -54.5, 3.6, 0, 7); x.fill(); }
  else { x.beginPath(); x.moveTo(-8.6, -36); x.lineTo(-11 - sw * 4, -24); x.moveTo(8.6, -36); x.lineTo(11 + sw * 4, -24); x.stroke(); }
  x.fillStyle = skin; x.beginPath(); x.arc(0, -46.5, 6.4, 0, 7); x.fill();
  x.fillStyle = hair;
  if (style === 0) { x.beginPath(); x.arc(0, -47.5, 6.5, Math.PI, 0); x.fill(); x.fillRect(-6.5, -47.5, 13, 1.6) }
  else if (style === 1) { x.beginPath(); x.arc(0, -47.5, 6.2, Math.PI * 1.05, -.05); x.fill() }
  else if (style === 2) { x.beginPath(); x.arc(0, -48.5, 7.1, Math.PI, 0); x.fill(); x.beginPath(); x.arc(-4, -51, 2.4, 0, 7); x.arc(3, -51.5, 2.2, 0, 7); x.fill() }
  else { x.beginPath(); x.arc(0, -47.5, 6.5, Math.PI, 0); x.fill(); x.fillRect(2.2, -47.5, 4.6, 2.2) }
  x.fillStyle = '#2a1d14';
  x.fillRect(-2.6, -46.4, 1.1, 1.1); x.fillRect(1.5, -46.4, 1.1, 1.1);
  x.fillRect(-1.1, -43.4, 2.2, .9);
  x.restore();
  return c;
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g2 = (n >> 8) & 255, b2 = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return '#' + (((f(r) << 16) | (f(g2) << 8) | f(b2)) >>> 0).toString(16).padStart(6, '0');
}
const sprites = new Map();
export function fig(x, y, s, o) {
  const sw = Math.max(-1, Math.min(1, o.sw || 0));
  const frame = Math.round((sw + 1) * 3);
  const key = o.c + '|' + (o.num || '') + '|' + (o.arms ? 'a' : 'b') + '|' + frame;
  let sp = sprites.get(key);
  if (!sp) { sp = skinSprite(key, o.c, o.num, (frame / 3) - 1, !!o.arms); sprites.set(key, sp) }
  g.save(); g.translate(x, y); if (o.lean) { g.translate(0, -22); g.rotate(o.lean); g.translate(0, 22) }
  g.drawImage(sp, -22 * s, -74 * s, 44 * s, 82 * s);
  g.restore();
}

const tags = []; let lastPoss = -1, lastFL = null;
function tag(x, y, text, team) {
  if (!text) return;
  for (const q of tags) if (q.text === text) return;
  tags.push({ x, y, text, team, t: 0, w: 0 });
}
function drawTags(dt) {
  for (let i = tags.length - 1; i >= 0; i--) {
    const q = tags[i]; q.t += dt;
    if (q.t > 1.6) { tags.splice(i, 1); continue }
    const a = q.t < .18 ? q.t / .18 : Math.max(0, 1 - (q.t - .18) / 1.42);
    g.save(); g.globalAlpha = a; g.font = 'bold 11px Tahoma'; g.textAlign = 'center';
    if (!q.w) q.w = g.measureText(q.text).width + 12;
    const w = q.w;
    const rx = q.x - w / 2, ry = q.y - 14, rh = 15, rr = 7;
    g.fillStyle = 'rgba(6,12,24,.78)'; g.beginPath();
    g.moveTo(rx + rr, ry); g.arcTo(rx + w, ry, rx + w, ry + rh, rr); g.arcTo(rx + w, ry + rh, rx, ry + rh, rr);
    g.arcTo(rx, ry + rh, rx, ry, rr); g.arcTo(rx, ry, rx + w, ry, rr); g.fill();
    g.strokeStyle = NAMEC[q.team] || '#fff'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#eef4ff'; g.fillText(q.text, q.x, q.y - 3);
    g.restore();
  }
}
export function overlay(dt) { if (ready) drawTags(dt || .016) }

/* ---------- init ---------- */
function tier() {
  const forced = params.get('q');
  if (forced === 'low' || forced === 'med' || forced === 'high') return forced;
  const cores = navigator.hardwareConcurrency || 4;
  const small = Math.min(screen.width, screen.height) < 500;
  const dpr = window.devicePixelRatio || 1;
  if (small && (cores <= 4 || dpr > 2.5)) return 'low';
  return 'med';
}

function fit() {
  const cssW = cv.clientWidth || CW;
  const dpr = window.devicePixelRatio || 1;
  const cap = Q === 'low' ? 1.5 : Q === 'high' ? 3 : 2;
  const maxW = Q === 'low' ? 1100 : Q === 'high' ? 2400 : 1900;
  let s = Math.min(dpr, cap) * dyn;
  if (cssW * s > maxW) s = maxW / cssW;
  s = Math.max(1, s);
  const bw = Math.round(cssW * s), bh = Math.round(cssW * s * CH / CW);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  K = cv.width / CW;
  return s;
}

function build() {
  L = { stad: buildStadium(), pitch: buildPitch() };
  boards = [boardTex(0), boardTex(1), boardTex(2), boardTex(3)];
  shoot = buildShoot();
  ready = true;
  window.__R2INFO = { tier: auto ? 'auto' : Q, q: Q, dyn: +dyn.toFixed(2), scale: +K.toFixed(3), backing: cv.width + 'x' + cv.height, css: cv.clientWidth + 'x' + cv.clientHeight };
}

function refit() { S = fit(); build(); }
export function setTier(t) {
  if (!cv) { Q = 'med'; return; }
  if (t === 'auto') { auto = true; dyn = 1; Q = tier(); }
  else { auto = false; dyn = 1; Q = (t === 'low' || t === 'high') ? t : 'med'; }
  S = fit(); build();
}
export function init() {
  cv = document.getElementById('cv');
  if (!cv) return;
  g = cv.getContext('2d');
  Q = tier();
  S = fit();
  build();
  addEventListener('resize', () => { const s = fit(); if (s !== S) { S = s; build(); } });
}

/* ---------- per-frame ---------- */
function ball(sn) {
  const [x, y] = Pr(sn.bu, sn.bv);
  const s = Sc(sn.bv);
  let z = 0;
  if (sn.FL) z = Math.sin(Math.min(1, sn.FL.t) * Math.PI) * 26;
  else if (sn.H) z = Math.abs(Math.sin(sn.T[sn.H.t][sn.H.i].ph)) * 5;
  g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(x, y, 6.4 * s, 2.6 * s, 0, 0, 7); g.fill();
  const by = y - (z + 5) * s, r = 6.4 * s;
  const bg = g.createRadialGradient(x - r * .35, by - r * .35, r * .15, x, by, r);
  bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#cfd6e2');
  g.fillStyle = bg; g.beginPath(); g.arc(x, by, r, 0, 7); g.fill();
  g.fillStyle = '#20242c'; g.beginPath(); g.arc(x, by, r * .34, 0, 7); g.fill();
  g.strokeStyle = 'rgba(30,34,42,.55)'; g.lineWidth = 1; g.beginPath(); g.arc(x, by, r * .78, 0, 7); g.stroke();
}

export function play(sn) {
  if (!ready) { init(); if (!ready) return }
  const t0 = performance.now();
  const t = sn.tm;
  const dt = Math.min(.05, Math.max(0, t - lastTm)); lastTm = t;
  /* target: wide + centred unless the round is over and we are in the gap before the next question */
  const bxp = Pr(sn.bu, sn.bv);
  const tz = sn.done ? CAM_ZOOM : 1;
  const tx2 = sn.done ? bxp[0] : CW / 2, ty2 = sn.done ? bxp[1] : CH / 2;
  const k = 1 - Math.exp(-dt / CAM_TAU);
  cam.z += (tz - cam.z) * k;
  cam.x += (tx2 - cam.x) * k;
  cam.y += (ty2 - cam.y) * k;
  const hw = CW / (2 * cam.z), hh = CH / (2 * cam.z);
  const cx = cl(cam.x, hw, CW - hw), cy = cl(cam.y, hh, CH - hh);
  g.setTransform(K * cam.z, 0, 0, K * cam.z, K * (CW / 2 - cx * cam.z), K * (CH / 2 - cy * cam.z));
  g.clearRect(0, 0, CW, CH);
  const par = Q === 'low' ? 0 : 2.4 * Math.sin(t * .13);
  // stadium (parallax drift) then boards then pitch
  g.drawImage(L.stad, -30 + par, 0, CW + 60, BAND_STAD + 6);
  const bi = Math.floor(t / 4) % 4;
  for (let k = 0; k < 4; k++) g.drawImage(boards[k === bi ? bi : k], k * 225, BAND_STAD, 225, BAND_BOARD - BAND_STAD);
  g.drawImage(L.pitch, 0, 0, CW, CH);

  // possession / pass lanes
  if (sn.H && sn.poss >= 0) {
    const h = sn.T[sn.H.t][sn.H.i], a = Pr(h.u, h.v);
    const col = sn.H.t ? '255,110,110' : '110,160,255';
    g.setLineDash([6, 8]); g.lineWidth = 1.6; g.strokeStyle = 'rgba(' + col + ',.30)';
    for (let i = 1; i < 5; i++) {
      if (i === sn.H.i) continue;
      const q = sn.T[sn.H.t][i], b = Pr(q.u, q.v);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    g.setLineDash([]);
  }
  if (sn.FL) {
    const to = sn.T[sn.FL.to.t][sn.FL.to.i], a = Pr(sn.FL.fu, sn.FL.fv), b = Pr(to.u, to.v);
    const an = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const col = sn.FL.to.t ? '255,110,110' : '110,160,255';
    g.strokeStyle = 'rgba(' + col + ',.85)'; g.fillStyle = g.strokeStyle; g.lineWidth = 3;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - 12 * Math.cos(an - .45), b[1] - 12 * Math.sin(an - .45)); g.lineTo(b[0] - 12 * Math.cos(an + .45), b[1] - 12 * Math.sin(an + .45)); g.fill();
    g.lineWidth = 2.4; g.beginPath(); g.ellipse(b[0], b[1], 18 + Math.sin(t * 14) * 2.5, 7, 0, 0, 7); g.stroke();
  }

  // players, far to near
  const list = [];
  for (let tm2 = 0; tm2 < 2; tm2++) for (let i = 0; i < 5; i++) {
    if (sn.H && sn.H.t === tm2 && sn.H.i === i) continue;
    list.push({ t: tm2, i, v: sn.T[tm2][i].v });
  }
  list.sort((a, b) => a.v - b.v);
  for (const p of list) sn.drawPlayer(p.t, p.i);
  if (sn.H) sn.drawPlayer(sn.H.t, sn.H.i);

  // active carrier ring + name labels
  if (sn.poss >= 0) {
    const c0 = sn.T[sn.poss][sn.H ? sn.H.i : 0];
    const cq = Pr(c0.u, c0.v), cs = Sc(c0.v);
    g.strokeStyle = sn.poss ? 'rgba(255,110,110,.85)' : 'rgba(110,160,255,.85)';
    g.lineWidth = 2; g.beginPath(); g.ellipse(cq[0], cq[1], 15 * cs + Math.sin(t * 5) * 1.2, 5.4 * cs, 0, 0, 7); g.stroke();
    g.globalAlpha = .25; g.lineWidth = 5; g.beginPath(); g.ellipse(cq[0], cq[1], 15 * cs, 5.4 * cs, 0, 0, 7); g.stroke(); g.globalAlpha = 1;
    const hi = sn.H ? sn.H.i : 0;
    if (sn.poss !== lastPoss && hi !== 0) { tag(cq[0], cq[1] - 62 * cs, sn.nm[sn.poss], sn.poss); }
  }
  lastPoss = sn.poss;
  if (sn.FL && !lastFL) {
    const tp = sn.T[sn.FL.to.t][sn.FL.to.i], tq = Pr(tp.u, tp.v);
    tag(tq[0], tq[1] - 62 * Sc(tp.v), sn.nm[sn.FL.to.t], sn.FL.to.t);
  }
  lastFL = sn.FL;

  // ball ring + ball
  const [bx, by] = Pr(sn.bu, sn.bv), bs = Sc(sn.bv);
  g.strokeStyle = sn.poss >= 0 ? (sn.poss ? 'rgba(255,90,90,.9)' : 'rgba(90,150,255,.9)') : 'rgba(255,255,255,.85)';
  g.lineWidth = 2.4; g.beginPath(); g.ellipse(bx, by, 14 * bs + Math.sin(t * 8) * 1.4, 5.6 * bs, 0, 0, 7); g.stroke();
  ball(sn);

  // message / commentary
  if (sn.msgT > 0 && sn.msg) {
    g.font = '900 56px Tahoma'; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.65)';
    g.strokeText(sn.msg, CW / 2, CH / 2 + 10); g.fillStyle = '#ffd84a'; g.fillText(sn.msg, CW / 2, CH / 2 + 10);
  }
  if (sn.capT > 0 && sn.cap) {
    g.fillStyle = 'rgba(4,8,18,.62)'; g.fillRect(0, CH - 30, CW, 30);
    g.fillStyle = 'rgba(120,220,255,.9)'; g.fillRect(0, CH - 30, CW, 1);
    g.fillStyle = '#eaf2ff'; g.font = 'italic 17px Tahoma'; g.textAlign = 'center';
    g.fillText('🎙 ' + sn.cap, CW / 2, CH - 9);
  }
  drawTags(dt);
  if (auto) {
    fSamples.push(performance.now() - t0);
    if (fSamples.length >= 90) {
      const avg = fSamples.reduce((a, b) => a + b, 0) / fSamples.length;
      fSamples = [];
      if (avg > 9 && dyn > .6) { dyn = Math.max(.6, dyn - .15); refit() }
      else if (avg < 4.5 && dyn < 1) { dyn = Math.min(1, dyn + .15); refit() }
    }
  }
  // gentle light wash (cheap, no re-render)
  if (Q !== 'low') { g.globalAlpha = .03 + .012 * Math.sin(t * .7); g.fillStyle = '#bfe4ff'; g.fillRect(0, BAND_BOARD, CW, CH - BAND_BOARD); g.globalAlpha = 1 }
}

let lastRes = null, lastFly = false;
export function beginShoot(S, nm) {
  if (S && nm) {
    if (S.fly && !lastFly) tag(CW / 2, 150, nm[S.att] + ' shoots', S.att);
    if (S.res && S.res !== lastRes) tag(CW / 2, 128, S.res === 'goal' ? 'GOAL - ' + nm[S.att] : S.res === 'save' ? 'SAVE - ' + nm[1 - S.att] : S.res.toUpperCase(), S.res === 'save' ? 1 - S.att : S.att);
    lastFly = !!S.fly; lastRes = S.res;
  }
  if (!ready) { init(); }
  if (!g) return;
  const fly = S && S.fly ? Math.min(1, S.u || 0) : 0;
  const z = 1 + .05 * fly;                       /* gentle push toward the goal as the ball travels */
  const ax = CW / 2, ay = 220;                   /* anchor: goal mouth */
  const hw = CW / (2 * z), hh = CH / (2 * z);
  const cx = cl(ax, hw, CW - hw), cy = cl(ay, hh, CH - hh);
  g.setTransform(K * z, 0, 0, K * z, K * (CW / 2 - cx * z), K * (CH / 2 - cy * z));
}

export function shootBG() {
  if (!ready) { init(); if (!ready) return null }
  return shoot;
}
