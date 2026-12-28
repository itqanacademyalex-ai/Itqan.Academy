/* ===== منطق غرفة المباراة (خادم أونلاين لكرة القدم) =====
   الملف ده مفيش فيه أي حاجة خاصة بـ Cloudflare: نفس الكود بيشتغل جوه Durable Object
   وبيشتغل في اختبار محلي على Node. الخادم هو الحكم: هو اللي بيختار السؤال، بيسجل
   مين جاوب الأول صح، بيحسب التسديدة، وبيحسب النتيجة. الأجهزة بتعرض بس. */

import { BANKS, pickQuestion, ROUND_SECONDS } from './quiz-data.js';

export const ROUND_MS = ROUND_SECONDS * 1000;   /* وقت السؤال: دقيقة واحدة، من نفس الثابت المشترك */
export const LOCK_MS = 1800;          /* قفل اللي جاوب غلط */
export const NEXT_ROUND_MS = 1100;    /* بين السؤال واللي بعده */
export const REVEAL_MS = 1700;        /* الإجابة بتظهر قد إيه قبل السؤال اللي بعده */
export const SHOT_WAIT_MS = 9000;     /* لو المهاجم ماسحّبش التسديدة */
export const SAVE_MS = 5000;          /* سؤال الحارس: ٥ ثواني عشان ينقذ التسديدة */
export const SAVE_GRACE_MS = 900;     /* سماحية للشبكة: إجابة اتلمست في الوقت ومحتاجة جزء من الثانية توصل */
export const SHOT_HOLD_MS = 2700;     /* عرض نتيجة التسديدة */
export const HALF_BREAK_MS = 3400;    /* راحة بين الشوطين */
export const ABANDON_MS = 90000;      /* لو الخصم مارجعش */
export const IDLE_MS = 45 * 60 * 1000;/* غرفة فاضية تتشال */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;
export const MAX_NAME = 16;
export const MAX_QS = 300;          /* سقف عدد الأسئلة اللي بتتحمّل من ملف */
export const MAX_QB_BYTES = 65536;   /* سقف حجم البنك كله */

const cl = (v, a, b) => Math.max(a, Math.min(b, v));

export function randomCode(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
  return s;
}
export function cleanName(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}
export function randomToken(rnd = Math.random) {
  let s = '';
  for (let i = 0; i < 24; i++) s += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
  return s;
}
function cleanTopic(t) { return (BANKS[t] || ['mul', 'add', 'div', 'frac', 'gcf', 'lcm', 'pct', 'mix'].includes(t)) ? t : 'prep1'; }

export function newRoom(code, now, cfg) {
  cfg = cfg || {};
  return {
    code,
    v: 1,
    created: now,
    updated: now,
    status: 'lobby',                       /* lobby | playing | ended */
    cfg: {
      topic: cleanTopic(cfg.topic),
      goalsTo: [2, 3, 5].includes(+cfg.goalsTo) ? +cfg.goalsTo : 3,
      timeLeft: [120, 240, 360].includes(+cfg.timeLeft) ? +cfg.timeLeft : 240
    },
    seats: [null, null],                   /* {token,name,connected} */
    score: [0, 0],
    poss: -1,
    bx: .5,
    round: null,
    shot: null,
    streak: [0, 0],
    freeQueue: [],
    used: [],
    custom: null,                          /* أسئلة صاحب الغرفة من ملف: [{q,o,ans}] */
    timeLeft: 0,
    last: now,
    nextAt: 0,
    rocket: null,          /* المقعد اللي جاهز له تسديدة صاروخ (إجابة سريعة في نص ملعب الخصم) */
    pausedSince: 0,
    pausedAt: 0,          /* إيقاف يدوي من الزرار: بيوقف الساعة والسؤال عند الاتنين */
    pendingFree: null,     /* ضربة حرة مستنية تتنفذ بعد ما الإجابة تظهر */
    reason: '',
    n: 0
  };
}

const occupied = (room, s) => !!(room.seats[s] && room.seats[s].name);
const connected = (room, s) => !!(room.seats[s] && room.seats[s].connected);
const bothConnected = room => connected(room, 0) && connected(room, 1);

export function seatForToken(room, token) {
  if (!token) return -1;
  for (let s = 0; s < 2; s++) if (room.seats[s] && room.seats[s].token === token) return s;
  return -1;
}

/* الدخول: توكن قديم يرجّع نفس المقعد، وإلا أول مقعد فاضي */
export function join(room, name, token, now) {
  const back = seatForToken(room, token);
  if (back >= 0) { room.seats[back].connected = true; room.seats[back].seen = now; if (name) room.seats[back].name = name; room.updated = now; return { seat: back, token: room.seats[back].token, resumed: true }; }
  if (room.status === 'playing') return { err: 'started' };
  let s = occupied(room, 0) ? (occupied(room, 1) ? -1 : 1) : 0;
  if (s < 0 && room.status === 'ended') {
    /* ماتش خلص وصاحبه مش موجود: المقعد بيتفتح من تاني */
    for (let i = 0; i < 2; i++) if (room.seats[i] && !room.seats[i].connected) { s = i; break; }
  }
  if (s < 0) return { err: 'full' };
  const tk = randomToken();
  room.seats[s] = { token: tk, name: cleanName(name) || (s ? 'Player 2' : 'Player 1'), connected: true, ready: false, seen: now };
  room.updated = now;
  return { seat: s, token: tk, resumed: false };
}

export function leave(room, seat, now) {
  if (seat < 0) return;
  if (room.seats[seat]) { room.seats[seat].connected = false; room.seats[seat].seen = now; }
  room.updated = now;
}

export function setConnected(room, seat, on, now, ev) {
  if (seat < 0 || !room.seats[seat]) return;
  const was = room.seats[seat].connected;
  room.seats[seat].connected = on;
  room.seats[seat].seen = now;
  room.updated = now;
  if (was !== on) ev.push({ e: 'presence', seat, connected: on });
  if (!on && room.status === 'playing' && !room.pausedSince) room.pausedSince = now;
  if (on && room.pausedSince) { pause(room, now); }
}

/* إيقاف الساعة والمهل وقت انقطاع أحد اللاعبين، وبعدها بنزحزحها بنفس المدة */
function pause(room, now) {
  if (!room.pausedSince) return;
  if (!bothConnected(room)) return;
  const d = now - room.pausedSince;
  room.pausedSince = 0;
  if (room.round && room.round.deadline) room.round.deadline += d;
  if (room.nextAt) room.nextAt += d;
  if (room.shot && room.shot.at) room.shot.at += d;
  room.last = now;
}

/* زر الإيقاف: أي لاعب بيوقف الماتش، والساعة ومهلة السؤال بيتزحزحوا بنفس المدة عند الرجوع */
export function setPaused(room, seat, on, now, ev) {
  if (room.status !== 'playing') return 'noplay';
  if (on) {
    if (room.pausedAt) return null;
    room.pausedAt = now;
    ev.push({ e: 'paused', by: seat });
  } else {
    if (!room.pausedAt) return null;
    const d = now - room.pausedAt;
    room.pausedAt = 0;
    if (room.round && room.round.deadline) room.round.deadline += d;
    if (room.nextAt) room.nextAt += d;
    if (room.shot && room.shot.at) room.shot.at += d;
    ev.push({ e: 'resumed', by: seat });
  }
  room.last = now;
  return null;
}

/* زر «جاهز» لكل مقعد: الماتش مايبدأش غير لما الاتنين جاهزين */
export function setReady(room, seat, on, now, ev) {
  if (seat < 0 || !room.seats[seat]) return 'noseat';
  if (room.status === 'playing') return 'playing';
  room.seats[seat].ready = !!on;
  room.updated = now;
  ev.push({ e: 'ready', seat, ready: !!on });
  return null;
}

/* بنك أسئلة من ملف: بنفحصه قبل ما نخزنه، وبنرفضه بشكل واضح بدل ما نعلّق الغرفة */
export function setQuestions(room, list, now, ev) {
  if (room.status === 'playing') return 'playing';
  if (!Array.isArray(list) || !list.length) return 'empty';
  if (list.length > MAX_QS) return 'toomany';
  let bytes = 0;
  try { bytes = JSON.stringify(list).length; } catch (e) { return 'badq'; }
  if (bytes > MAX_QB_BYTES) return 'toobig';
  const clean = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') return 'badq';
    const q = String(it.q == null ? '' : it.q).slice(0, 600).trim();
    if (!q) return 'badq';
    const o = (Array.isArray(it.o) ? it.o : []).map(z => String(z == null ? '' : z).slice(0, 200)).filter(z => z !== '');
    if (o.length < 2 || o.length > 4) return 'badq';
    const ans = String(it.ans == null ? '' : it.ans).slice(0, 200);
    if (o.indexOf(ans) < 0) return 'badq';
    if (new Set(o).size !== o.length) return 'badq';
    clean.push({ q, o, ans });
  }
  room.custom = clean;
  room.updated = now;
  ev.push({ e: 'questions', n: clean.length });
  return null;
}

export function startMatch(room, now, ev) {
  if (!occupied(room, 0) || !occupied(room, 1)) return 'waiting';
  if (!connected(room, 0) || !connected(room, 1)) return 'waiting';
  if (!room.seats[0].ready || !room.seats[1].ready) return 'notready';
  room.status = 'playing';
  room.score = [0, 0]; room.poss = -1; room.bx = .5; room.round = null; room.shot = null; room.streak = [0, 0];
  room.used = []; room.timeLeft = room.cfg.timeLeft * 1000; room.last = now; room.n = 0;
  room.half = 1; room.halfLen = Math.round(room.timeLeft / 2); room.breakUntil = 0; room.kickTeam = 0;
  room.pausedSince = bothConnected(room) ? 0 : now;
  room.pausedAt = 0;
  room.pendingFree = null;
  room.rocket = null;
  room.reason = '';
  openRound(room, now, ev);
  return null;
}

/* سؤال من بنك صاحب الغرفة، من غير تكرار لحد ما الأسئلة تخلص */
function pickCustom(room) {
  const list = room.custom || [];
  if (!list.length) return null;
  const free = [];
  for (let i = 0; i < list.length; i++) if (room.used.indexOf(i) < 0) free.push(i);
  if (!free.length) return null;
  const i = free[Math.floor(Math.random() * free.length)];
  const it = list[i];
  return { idx: i, q: it.q, o: it.o.slice(), ans: it.ans };
}

function openRound(room, now, ev) {
  const item = room.custom ? pickCustom(room) : pickQuestion(room.cfg.topic, room.used);
  if (!item) { endMatch(room, now, ev, 'done'); return; }
  if (item.idx != null) room.used.push(item.idx);
  room.n++;
  room.round = {
    n: room.n,
    q: item.q,
    o: item.o.slice(),
    ans: String(item.ans),
    correctIdx: item.o.indexOf(String(item.ans)),
    order: shuffle([0, 1, 2, 3]),
    deadline: now + ROUND_MS,
    answers: [null, null],      /* آخر إجابة لكل مقعد (للتوافق) */
    picks: [[], []],            /* كل محاولات كل مقعد، ٢ كحد أقصى */
    done: [false, false],       /* خلص: جاوب صح أو استهلك المحاولتين */
    lockedUntil: [0, 0],
    winner: null,
    foulFor: null,
    closed: false,
    startedAt: now
  };
  if (room.round.correctIdx < 0) room.round.correctIdx = 0;   /* حماية: إجابة مش موجودة */
  room.nextAt = room.round.deadline;
  ev.push({ e: 'q', n: room.round.n });
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const ready = (room, w) => w === 0 ? room.bx >= .88 : room.bx <= .12;

function applyWin(room, w, now, ev) {
  /* الصاروخ: الكورة بتتشاط فورًا على المرمى، والخصم بيدافع بسؤال في ٥ ثواني */
  if (room.rocket === w) {
    /* الكورة عند مرمى الخصم: المقعد ٠ بيهاجم ناحية ‎.88 والمقعد ١ ناحية ‎.12 */
    room.bx = w ? .12 : .88;
    startShot(room, w, now, ev);
    const side = Math.random() < .5 ? -1 : 1;
    launchShot(room, Math.round(side * (.34 + Math.random() * .10) * 100) / 100, .93, 1, 1, now, ev);
    return;
  }
  if (room.poss === -1) { room.poss = w; ev.push({ e: 'got', seat: w }); }
  else if (room.poss === w) {
    if (ready(room, w)) { startShot(room, w, now, ev); return; }
    room.bx = cl(room.bx + (w ? -.13 : .13), .05, .95);
    ev.push({ e: 'advance', seat: w, bx: room.bx });
  } else { room.poss = w; ev.push({ e: 'steal', seat: w }); }
  room.nextAt = now + NEXT_ROUND_MS;
}

function startShot(room, w, now, ev) {
  const rocket = room.rocket === w;
  room.rocket = null;
  room.shot = { att: w, at: now, launched: false, tx: 0, ty: 0, dur: 1, res: null, kx: 0, kdir: 0, sx: 0, rocket };
  room.nextAt = now + SHOT_WAIT_MS;
  ev.push({ e: 'shoot', att: w });
}

/* فاول: إجابتين غلط متتاليين من نفس اللاعب = ضربة حرة للمنافس قدّام حائط */
export function startFree(room, w, now, ev) {
  startShot(room, w, now, ev);
  room.shot.free = true;
  room.shot.wallX = Math.round((Math.random() * 2 - 1) * .22 * 100) / 100;
  room.round = null;
  ev.push({ e: 'free', att: w, wallX: room.shot.wallX });
}

/* الشكل الهندسي للتسديدة بس: عارضة/برّه/فوق/حائط. لو الكورة على المرمى، الحارس بيجاوب. */
function geometry(room, tx, ty) {
  const sh = room.shot;
  if ((Math.abs(Math.abs(tx) - .5) < .03 && ty < 1.02) || (Math.abs(ty - 1) < .04 && Math.abs(tx) < .5)) return 'post';
  if (Math.abs(tx) > .58) return 'wide';
  if (ty > 1) return 'over';
  if (sh.free && Math.abs(tx - sh.wallX) < .115 && ty < .62) return 'wall';
  return null;   /* على المرمى: القرار لسؤال الحارس */
}

/* سؤال الحارس: سؤال جديد من نفس البنك، ٥ ثواني، والقرار واحد للاتنين */
function openSave(room, now, ev) {
  const used = (room.used || []).concat(room.saveUsed || []);
  const item = room.custom ? pickCustom(room) : pickQuestion(room.cfg.topic, used);
  /* مفيش سؤال للحارس (بنك الأسئلة خلص): الماتش بيخلص، مش الغرفة تعلّق */
  if (!item) { room.save = null; return endMatch(room, now, ev, 'done'); }
  if (item.idx != null) { room.saveUsed = (room.saveUsed || []); room.saveUsed.push(item.idx); }
  room.save = {
    n: (room.shot && room.shot.at) || now,
    seat: 1 - room.shot.att,
    q: item.q,
    o: item.o.slice(),
    ans: String(item.ans),
    correctIdx: Math.max(0, item.o.indexOf(String(item.ans))),
    order: shuffle([0, 1, 2, 3]),
    deadline: now + SAVE_MS,
    ackAt: 0,          /* وقت ما السؤال ظهر على جهاز الحارس: منه بتبدأ الخمس ثواني */
    res: null
  };
  ev.push({ e: 'save', seat: room.save.seat });
}

function finishSave(room, res, now, ev) {
  const s = room.save;
  if (!s || s.res) return;
  s.res = res;
  s.doneAt = now;
  if (room.shot) resolveShot(room, res, now, ev);
}

/* الخمس ثواني بتبدأ من لحظة ظهور السؤال على جهاز الحارس، مش من لحظة الخادم:
   كده العدّاد اللي الطالب شايفه هو نفسه اللي الخادم بيحكم بيه. بتتنادى مرة واحدة لكل تسديدة. */
export function saveAck(room, seat, n, now) {
  const s = room.save;
  if (!s || s.res) return 'closed';
  if (seat !== s.seat) return 'notkeeper';
  if (n != null && +n !== s.n) return 'stale';
  if (s.ackAt) return null;          /* أول تأكيد بس هو اللي بيحرّك الميعاد */
  s.ackAt = now;
  s.deadline = now + SAVE_MS;
  return null;
}

export function saveAnswer(room, seat, idx, now, ev, n) {
  const s = room.save;
  if (!s || s.res) return 'closed';
  if (seat !== s.seat) return 'notkeeper';
  if (n != null && +n !== s.n) return 'stale';
  /* إجابة اتلمست قبل آخر الخمس ثواني ووصلت متأخرة بمقدار الشبكة بتتحسب في وقتها */
  if (now >= s.deadline + SAVE_GRACE_MS) { finishSave(room, 'goal', now, ev); return 'late'; }
  idx = Math.floor(+idx);
  if (!(idx >= 0 && idx <= 3)) return 'bad';
  finishSave(room, idx === s.correctIdx ? 'save' : 'goal', now, ev);
  return null;
}

/* نتيجة التسديدة: بتتحسب مرة واحدة على الخادم وبتوصل للاتنين */
function resolveShot(room, res, now, ev) {
  const sh = room.shot;
  if (!sh || sh.res) return;
  sh.res = res;
  const k = 1 - sh.att;
  if (res === 'goal') {
    room.score[sh.att]++;
    room.poss = -1; room.bx = .5;
    ev.push({ e: 'goal', seat: sh.att, score: room.score.slice() });
  } else {
    room.poss = k; room.bx = k ? .7 : .3;
    ev.push({ e: 'miss', res, keeper: k });
  }
  room.nextAt = now + Math.round((sh.dur || 1) * 1000) + SHOT_HOLD_MS;
}

export function launchShot(room, tx, ty, dur, pw, now, ev, cb) {
  const sh = room.shot;
  if (!sh || sh.launched) return 'launched';
  sh.launched = true;
  /* انحناءة التسديدة: رقم من -1 لـ 1 جاي من شكل سحبة اللاعب. null = مفيش سحبة (أزرار/كيبورد) */
  sh.cb = (cb == null || !isFinite(+cb)) ? null : cl(+cb, -1, 1);
  sh.tx = cl(+tx || 0, -1, 1); sh.ty = cl(+ty || .4, .03, 1.6); sh.dur = cl(+dur || 1, .55, 1.25);
  sh.pw = sh.rocket ? 1 : cl(+pw || 0, 0, 1);
  if (sh.rocket) sh.dur = Math.round(sh.dur * .62 * 100) / 100;
  sh.sx = sh.kx;
  const geo = geometry(room, sh.tx, sh.ty);
  sh.res = null;
  room.nextAt = 0;
  ev.push({ e: 'shot', att: sh.att, tx: sh.tx, ty: sh.ty, dur: sh.dur, pw: sh.pw, res: null, kx: sh.sx, free: !!sh.free, wallX: sh.wallX || 0, cb: sh.cb == null ? null : sh.cb });
  if (geo) resolveShot(room, geo, now, ev);   /* برّه أو في القائم: مفيش سؤال حارس */
  else openSave(room, now, ev);               /* على المرمى: الحارس بيجاوب */
}

function afterShot(room, now, ev) {
  room.save = null;
  if (room.score[0] >= room.cfg.goalsTo || room.score[1] >= room.cfg.goalsTo) return endMatch(room, now, ev, 'goals');
  if (room.timeLeft <= 0) return endMatch(room, now, ev, 'time');
  room.shot = null;
  /* فاول تاني مستني: بيتنفذ على طول ورا الأول */
  if (room.freeQueue && room.freeQueue.length) startFree(room, room.freeQueue.shift(), now, ev);
  else openRound(room, now, ev);
}

function endMatch(room, now, ev, reason) {
  room.status = 'ended';
  room.round = null; room.shot = null; room.save = null; room.nextAt = 0;
  room.reason = reason || 'end';
  ev.push({ e: 'end', score: room.score.slice(), reason: room.reason });
}

/* تقدّم الوقت: بيتنادى على أي رسالة، وعلى مؤقت الخادم */
export function tick(room, now, ev) {
  if (room.status !== 'playing') { room.last = now; return; }
  if (room.pausedAt) { room.last = now; return; }
  const dt = Math.max(0, now - room.last);
  room.last = now;
  /* راحة بين الشوطين: الساعة والسؤال واقفين، والضربة التانية بتبدأ بعد الراحة */
  if (room.breakUntil) {
    if (now < room.breakUntil) { room.last = now; return; }
    room.breakUntil = 0; room.nextAt = now;
    ev.push({ e: 'kickoff', team: room.kickTeam || 1 });
  }
  if (bothConnected(room) && !room.pausedSince && dt > 0) {
    room.timeLeft = Math.max(0, room.timeLeft - dt);
    if (room.timeLeft <= 0 && !room.shot) { endMatch(room, now, ev, 'time'); return; }
    if (room.half === 1 && room.timeLeft <= room.halfLen) {
      room.half = 2; room.kickTeam = 1;
      room.round = null; room.shot = null; room.save = null; room.poss = -1; room.bx = .5;
      if (room.freeQueue) room.freeQueue.length = 0;
      room.breakUntil = now + HALF_BREAK_MS; room.nextAt = room.breakUntil;
      ev.push({ e: 'halftime', score: room.score.slice() });
      return;
    }
  } else if (!bothConnected(room)) {
    if (!room.pausedSince) room.pausedSince = now;
    if (now - room.pausedSince > ABANDON_MS) { endMatch(room, now, ev, 'drop'); return; }
  }
  for (let guard = 0; guard < 8; guard++) {
    if (room.status !== 'playing') return;
    let acted = false;
    if (room.shot) {
      const sh = room.shot;
      /* مفيش تسديد أوتوماتيك: الكورة بتستنى اللاعب اللي بيشوط.
         بس لو عدّت مدة الانتظار من غير تسديدة، الكورة بتتشال والخصم بياخدها
         والسؤال اللي بعده بيبدأ — عشان الغرفة مايفضلش واقفة للأبد. */
      if (!sh.launched) {
        if (now >= sh.at + SHOT_WAIT_MS) {
          const k = 1 - sh.att;
          room.poss = k; room.bx = k ? .7 : .3;
          room.shot = null;
          ev.push({ e: 'noshot', att: sh.att, keeper: k });
          if (room.timeLeft <= 0) endMatch(room, now, ev, 'time');
          else openRound(room, now, ev);
          acted = true;
        }
      }
      else if (!sh.res) {
        /* الكورة في الهوا أو واقفة على خط المرمى لحد ما الحارس يجاوب أو الخمس ثواني تخلص */
        if (room.save && !room.save.res && now >= room.save.deadline + SAVE_GRACE_MS) { finishSave(room, 'goal', now, ev); acted = true; }
      } else if (now >= room.nextAt) { afterShot(room, now, ev); acted = true; }
    } else if (room.round) {
      const r = room.round;
      if (!r.closed) {
        if (now >= r.deadline) { closeRound(room, now, ev, 'timeout'); acted = true; }
      } else if (now >= room.nextAt) {
        room.round = null;
        const f = (room.freeQueue && room.freeQueue.length) ? room.freeQueue.shift() : null;
        if (f != null) startFree(room, f, now, ev); else openRound(room, now, ev);
        acted = true;
      }
    } else { if (room.breakUntil && now < room.breakUntil) break; openRound(room, now, ev); acted = true; }
    if (!acted) break;
  }
}

export function answer(room, seat, idx, now, ev, n) {
  const r = room.round;
  if (room.status !== 'playing' || !r || r.closed) return 'closed';
  if (n != null && +n !== r.n) return 'stale';
  if (now >= r.deadline) return 'late';
  if (r.done[seat]) return 'done';
  if (r.picks[seat].length >= 2) return 'twice';
  if (now < r.lockedUntil[seat]) return 'locked';
  idx = Math.floor(+idx);
  if (!(idx >= 0 && idx <= 3)) return 'bad';
  r.picks[seat].push(idx);
  r.answers[seat] = idx;
  if (idx === r.correctIdx) {
    room.streak[seat] = 0;
    r.done[seat] = true;
    r.winner = seat;
    r.foulFor = null;
    /* سرعة: إجابة صح في أقل من ٥ ثواني والكورة في نص ملعب الخصم = التسديدة الجاية صاروخ */
    room.rocket = (now - (r.startedAt || now) < 5000 && (seat === 0 ? room.bx > .52 : room.bx < .48)) ? seat : null;
    ev.push({ e: 'win', seat });
    closeRound(room, now, ev, 'win');
    return null;
  } else {
    r.lockedUntil[seat] = now + LOCK_MS;
    room.streak[seat] = (room.streak[seat] || 0) + 1;
    ev.push({ e: 'wrong', seat, streak: room.streak[seat], left: 2 - r.picks[seat].length });
    if (r.picks[seat].length >= 2) r.done[seat] = true;
    /* الفاول: اللاعب اللي خلّص محاولاته الاتنين في نفس السؤال من غير إجابة صح.
       مش بيتحسب عبر أسئلة مختلفة، عشان السؤال مايتقفلش قبل ما الاتنين يخلصوا. */
    /* غلطتين متتاليتين من نفس اللاعب = فاول واحد عليه، بينفذ في السؤال اللي بعده */
    if ((room.streak[seat] || 0) >= 2) {
      room.streak[seat] = 0;
      room.freeQueue = room.freeQueue || [];
      if (room.freeQueue.length < 2) room.freeQueue.push(1 - seat);
      /* الفاول بيتنفذ على طول بعد الغلطتين، مش مستني السؤال اللي بعده */
      if (r && !r.closed) { r.foulFor = null; closeRound(room, now, ev, 'foul'); }
    }
  }
  if (r.done[0] && r.done[1]) closeRound(room, now, ev, 'miss');
  return null;
}

/* السؤال بيتقفل لما الاتنين يخلصوا بس، وبعدها بيتنفذ اللي اتحسم */
function closeRound(room, now, ev, why) {
  const r = room.round;
  if (!r || r.closed) return;
  r.closed = true;
  /* الوقت خلص: السؤال بيتقفل ويمشي، من غير ما تظهر الإجابة */
  if (why === 'timeout') {
    room.nextAt = now + NEXT_ROUND_MS;
    ev.push({ e: 'closed', why: 'time' });
    return;
  }
  if (r.winner != null) {
    /* الإجابة الصح الأولى بتقفل السؤال والكورة بتروح لصاحبها، قبل أي فاول */
    applyWin(room, r.winner, now, ev);
    if (room.shot) { room.round = null; return; }
    r.reveal = true;
    room.nextAt = now + NEXT_ROUND_MS;
    ev.push({ e: 'reveal', correct: r.correctIdx });
    return;
  }
  /* الإجابة بتظهر بس لما اللاعب يخسر محاولاته الاتنين */
  r.reveal = true;
  room.nextAt = now + REVEAL_MS;
  ev.push({ e: 'reveal', correct: r.correctIdx });
  /* والفاول (لو فيه) بيتنفذ بعد ما الإجابة تظهر، مش بدل ما تظهر */
  if (r.foulFor != null) { room.freeQueue = room.freeQueue || []; if (room.freeQueue.length < 2) room.freeQueue.push(r.foulFor); }
}

export function keeper(room, seat, x, dir, now) {
  const sh = room.shot;
  if (!sh || sh.launched || seat === sh.att) return 'no';
  sh.kx = cl(+x || 0, -.42, .42);
  sh.kdir = Math.sign(+dir || 0);
  return null;
}

/* الشكل اللي بيوصل للجهاز: السؤال من غير الإجابة الصح لحد ما الجولة تتحسم */
export function snapshot(room, seat, now) {
  const r = room.round, sh = room.shot;
  const view = {
    t: 'state',
    code: room.code,
    status: room.status,
    me: seat,
    cfg: room.cfg,
    players: room.seats.map(s => s ? { name: s.name, connected: !!s.connected, ready: !!s.ready } : null),
    custom: room.custom ? room.custom.length : 0,
    score: room.score.slice(),
    poss: room.poss,
    bx: room.bx,
    timeLeft: Math.round(room.timeLeft / 100) / 10,
    paused: !!room.pausedSince,
    pause: !!room.pausedAt,
    reason: room.reason,
    phase: sh ? 'shoot' : 'play',
    round: r ? {
      n: r.n,
      q: r.q,
      o: r.order.map(i => r.o[i]),
      order: r.order.slice(),
      left: Math.max(0, Math.round((r.deadline - now) / 100) / 10),
      answered: [r.answers[0] != null, r.answers[1] != null],
      tries: [r.picks[0].length, r.picks[1].length],
      done: [!!r.done[0], !!r.done[1]],
      closed: !!r.closed,
      winner: r.winner,
      locked: [Math.max(0, Math.round((r.lockedUntil[0] - now) / 100) / 10), Math.max(0, Math.round((r.lockedUntil[1] - now) / 100) / 10)],
      correct: r.reveal ? r.correctIdx : null
    } : null,
    save: room.save ? { n: room.save.n, seat: room.save.seat, q: room.save.q, o: room.save.order.map(i => room.save.o[i]), order: room.save.order.slice(), left: Math.max(0, Math.round((room.save.deadline - now) / 100) / 10), acked: !!room.save.ackAt, done: !!room.save.res, correct: room.save.res ? room.save.correctIdx : null } : null,
    shot: sh ? { att: sh.att, rocket: !!sh.rocket, launched: !!sh.launched, tx: sh.tx, ty: sh.ty, dur: sh.dur, pw: sh.pw || 0, cb: sh.cb == null ? null : sh.cb, free: !!sh.free, wallX: sh.wallX || 0, res: sh.res, kx: sh.kx, left: Math.max(0, Math.round((sh.at + SHOT_WAIT_MS - now) / 100) / 10) } : null
  };
  return view;
}

/* ===== عرض المباراة للمعلّم (قراءة بس) =====
   نفس اللي اللاعبين شايفينه، بزيادة الإجابة الصحيحة عشان المستر يقدر يتابع.
   الدالة دي مش بتغيّر أي حاجة في الغرفة ومش بتبعت ولا رسالة لأي لاعب. */
export function watchView(room, now) {
  const r = room.round, sh = room.shot, sv = room.save;
  return {
    ok: true,
    code: room.code,
    status: room.status,
    created: room.created,
    updated: room.updated,
    players: room.seats.map(x => x ? { name: x.name, connected: !!x.connected, ready: !!x.ready } : null),
    score: room.score.slice(),
    half: room.half || 1,
    timeLeft: Math.round(room.timeLeft / 100) / 10,
    paused: !!room.pausedSince,
    pause: !!room.pausedAt,
    poss: room.poss,
    phase: sh ? 'shoot' : 'play',
    round: r ? {
      n: r.n,
      q: r.q,
      o: r.order.map(i => r.o[i]),
      ans: String(r.ans),
      left: Math.max(0, Math.round((r.deadline - now) / 100) / 10),
      answered: [r.answers[0] != null, r.answers[1] != null],
      tries: [r.picks[0].length, r.picks[1].length],
      done: [!!r.done[0], !!r.done[1]],
      locked: [Math.max(0, Math.round((r.lockedUntil[0] - now) / 100) / 10), Math.max(0, Math.round((r.lockedUntil[1] - now) / 100) / 10)],
      winner: r.winner,
      closed: !!r.closed
    } : null,
    save: sv ? {
      n: sv.n, seat: sv.seat, q: sv.q, o: sv.order.map(i => sv.o[i]), ans: String(sv.ans),
      left: Math.max(0, Math.round((sv.deadline - now) / 100) / 10), acked: !!sv.ackAt, done: !!sv.res
    } : null,
    shot: sh ? { att: sh.att, launched: !!sh.launched, res: sh.res, left: Math.max(0, Math.round((sh.at + SHOT_WAIT_MS - now) / 100) / 10) } : null,
    reason: room.reason || ''
  };
}

export function dueAt(room) {
  if (room.status !== 'playing') return room.status === 'ended' ? 0 : (room.updated + IDLE_MS);
  if (room.pausedAt) return 0;
  if (room.save && !room.save.res) return room.save.deadline + SAVE_GRACE_MS;
  if (room.shot) {
    const sh = room.shot;
    if (!sh.launched) return sh.at + SHOT_WAIT_MS;   /* مؤقت الانتظار: بعده الكورة بتتشال */
    return sh.res ? room.nextAt : room.updated + 1000;
  }
  /* جولة مقفولة (فاول/الوقت خلص/الاتنين خلصوا): الميعاد هو ميعاد اللي بعده،
     مش ميعاد السؤال اللي فات — وإلا الغرفة بتقعد ساكتة لحد آخر الوقت. */
  if (room.round) return room.round.closed ? room.nextAt : room.round.deadline;
  return room.updated + 1000;
}

export function idle(room, now) {
  const anyOn = connected(room, 0) || connected(room, 1);
  if (anyOn) return false;
  return now - room.updated > IDLE_MS;
}
