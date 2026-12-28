/* ===== سجل اللوحة (Registry) =====
   كائن Durable Object واحد بيجمع حاجتين:
   1) نبض الغرف: كل غرفة مباراة بتبعت حالتها هنا كل شوية، فاللوحة بتعرف مين شغال دلوقتي
      من غير ما تسأل غرفة غرفة (الغرف مش ليها قايمة في أي مكان تاني).
   2) العدّادات: زوار، مرات لعب، وإقبال كل مادة. كل رقم هنا بيتحسب من حدث حقيقي
      وصل الخادم (فتحة صفحة، بداية ماتش) — مفيش أي تقدير ولا حساب في المتصفح.
   كل ده متخزن في تخزين الكائن نفسه، فالأرقام بتفضل موجودة بعد أي إعادة نشر. */

export const ROOM_TTL = 6 * 60 * 1000;        /* غرفة من غير نبض ٦ دقايق = مش شغالة */
export const SESS_TTL = 30 * 1000;            /* جلسة لعب من غير نبض ٣٠ ثانية = مش شغالة */
const SEEN_TTL = 45 * 24 * 3600e3;            /* الزائر يفضل معروف ٤٥ يوم (مايتحسبش جديد) */
const SEEN_MAX = 20000;
const DAYS_MAX = 60;
const ONLINE_MS = 5 * 60 * 1000;              /* «دلوقتي» = زائر نشط في آخر ٥ دقايق */

/* مواد جونيور ٥: ماث / عربي / دراسات. البنوك الحسابية كلها ماث،
   وأي بنك جديد مش معروف بيتحسب «مواد تانية» لحد ما يتضاف هنا. */
const MATH = ['prep1', 'j2', 'prim3', 'g5', 'j6', 'mul', 'add', 'div', 'frac', 'gcf', 'lcm', 'pct', 'mix'];
const BANK_SUBJ = { ar5t1: 'ar', soc5t1: 'soc', sci5t1: 'sci' };
const SUBJ_LABEL = { math: 'ماث', ar: 'لغة عربية', soc: 'دراسات اجتماعية', sci: 'علوم', other: 'مواد تانية' };
const SUBJ_ORDER = ['math', 'ar', 'soc', 'sci', 'other'];
const AR_TOPIC = { mul: 'ضرب', add: 'جمع وطرح', div: 'قسمة', frac: 'كسور', gcf: 'ق.م.أ', lcm: 'م.م.أ', pct: 'نسبة مئوية', mix: 'منوّع' };

export function subjectOf(bank) {
  const b = String(bank || '');
  if (BANK_SUBJ[b]) return BANK_SUBJ[b];
  if (MATH.indexOf(b) >= 0) return 'math';
  return 'other';
}
export const subjectLabel = k => SUBJ_LABEL[k] || SUBJ_LABEL.other;
export const subjectOrder = () => SUBJ_ORDER.slice();
export function bankLabel(bank, banks) {
  const b = String(bank || '');
  const m = banks && banks[b];
  if (m && m.label) return String(m.label);
  return AR_TOPIC[b] || b || '—';
}

/* يوم القاهرة: اللوحة بتتكلم بتوقيت المستر، مش UTC */
export function dayKey(now) {
  try { return new Date(now).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) } catch (e) {}
  const d = new Date(now + 2 * 3600e3);
  return d.toISOString().slice(0, 10);
}

const blankDay = () => ({ visits: 0, visitors: 0, plays: 0, subj: { math: 0, ar: 0, soc: 0, sci: 0, other: 0 } });

export function blankStats() {
  return { v: 1, first: 0, visits: 0, visitors: 0, plays: 0, subj: blankDay().subj, banks: {}, days: {}, seen: {} };
}

/* فتحة صفحة: بيتحسب لكل فتحة (visits)، والزائر الجديد لوحده بيزود عدّاد الزوار (visitors) */
export function applyHit(s, vid, now) {
  const d = dayKey(now);
  const day = s.days[d] || (s.days[d] = blankDay());
  s.visits++; day.visits++;
  let fresh = false;
  const v = String(vid || '').slice(0, 64);
  if (v) { fresh = !s.seen[v]; s.seen[v] = now }
  if (fresh) { s.visitors++; day.visitors++ }
  if (!s.first) s.first = now;
  return fresh;
}

/* بداية ماتش (أونلاين أو محلي): بيتحسب للمادة اللي اتلعبت */
export function applyPlay(s, bank, mode, now) {
  const d = dayKey(now), k = subjectOf(bank);
  const day = s.days[d] || (s.days[d] = blankDay());
  s.plays++; day.plays++;
  s.subj[k] = (s.subj[k] || 0) + 1;
  day.subj[k] = (day.subj[k] || 0) + 1;
  const b = String(bank || '');
  if (b) s.banks[b] = (s.banks[b] || 0) + 1;
  if (!s.first) s.first = now;
  return k;
}

export function pruneStats(s, now) {
  const seen = s.seen || (s.seen = {});
  for (const v in seen) if (!seen[v] || now - seen[v] > SEEN_TTL) delete seen[v];
  const keys = Object.keys(seen);
  if (keys.length > SEEN_MAX) {
    keys.sort((a, b) => seen[a] - seen[b]);
    for (let i = 0; i < keys.length - SEEN_MAX; i++) delete seen[keys[i]];
  }
  const days = Object.keys(s.days || {}).sort();
  while (days.length > DAYS_MAX) delete s.days[days.shift()];
  return s;
}

export function onlineNow(s, now) {
  let n = 0;
  for (const v in s.seen) if (now - s.seen[v] < ONLINE_MS) n++;
  return n;
}

/* ===== نبض الجلسات: أي صفحة لعب (كورة أو مطبخ) بتبعت حالتها كل ٥ ثواني =====
   الجلسة بتموت لوحدها بعد ٣٠ ثانية من غير نبض، فمفيش أي حاجة قديمة بتفضل معروضة. */
export function sessEntry(body, now) {
  const names = Array.isArray(body.names) ? body.names : [];
  const score = Array.isArray(body.score) ? body.score : [];
  return {
    sid: String(body.sid || '').slice(0, 40),
    page: String(body.page || 'football').slice(0, 12),
    mode: String(body.mode || 'solo').slice(0, 10),
    names: [0, 1].map(i => String(names[i] || '').slice(0, 18)),
    bank: String(body.bank || '').slice(0, 40),
    q: String(body.q || '').slice(0, 80),
    score: [0, 1].map(i => +score[i] || 0),
    started: +body.started || now,
    seenAt: now
  };
}

/* الجلسات الشغالة: اللي اتبعتلها نبض في آخر ٣٠ ثانية بس */
export function liveSessions(sess, now) {
  const out = [];
  for (const k in sess) {
    const x = sess[k];
    if (!x || now - (x.seenAt || 0) > SESS_TTL) continue;
    out.push(x);
  }
  out.sort((a, b) => b.seenAt - a.seenAt);
  return out;
}

export function roomEntry(body, now) {
  const players = Array.isArray(body.players) ? body.players : [null, null];
  return {
    code: String(body.code || '').toUpperCase().slice(0, 8),
    status: String(body.status || ''),
    created: +body.created || now,
    updated: +body.updated || now,
    seenAt: now,
    score: Array.isArray(body.score) ? [+body.score[0] || 0, +body.score[1] || 0] : [0, 0],
    players: [0, 1].map(i => {
      const p = players[i];
      return p ? { name: String(p.name || '').slice(0, 16), connected: !!p.connected } : null;
    }),
    bank: String(body.bank || '').slice(0, 40),
    goalsTo: +body.goalsTo || 0,
    timeLeft: +body.timeLeft || 0
  };
}

/* الغرف اللي بتظهر على اللوحة: شغالة، أو فيها لاعب متصل مستني */
export function liveRooms(rooms, now) {
  const out = [];
  for (const c in rooms) {
    const r = rooms[c];
    if (!r || now - (r.seenAt || 0) > ROOM_TTL) continue;
    const someone = (r.players || []).some(p => p && p.connected);
    if (!someone) continue;
    out.push(r);
  }
  out.sort((a, b) => b.seenAt - a.seenAt);
  return out;
}

/* اللي بيتبعت للوحة: من غير خريطة الزوار (بيانات مش محتاجة تخرج من هنا) */
export function publicStats(s, now) {
  const d = dayKey(now);
  const day = s.days[d] || blankDay();
  const days = Object.keys(s.days || {}).sort().slice(-7).map(k => ({
    day: k, visits: s.days[k].visits || 0, visitors: s.days[k].visitors || 0, plays: s.days[k].plays || 0
  }));
  return {
    today: { day: d, visits: day.visits, visitors: day.visitors, plays: day.plays, subj: day.subj },
    total: { visits: s.visits || 0, visitors: s.visitors || 0, plays: s.plays || 0, subj: s.subj || {} },
    banks: s.banks || {},
    /* آخر تصفير: وقته، والأرقام اللي كانت قبل التصفير (من غير أي بيانات زوار) */
    reset: { at: s.resetAt || 0, prev: s.prevTotals || null },
    days, online: onlineNow(s, now), first: s.first || 0
  };
}

function hex(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class Registry {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.s = null;
    this.rooms = null;
    this.state.blockConcurrencyWhile(async () => {
      this.s = (await this.state.storage.get('stats')) || blankStats();
      this.rooms = (await this.state.storage.get('rooms')) || {};
      this.sess = (await this.state.storage.get('sess')) || {};
    });
  }

  async load() {
    if (!this.s) this.s = (await this.state.storage.get('stats')) || blankStats();
    if (!this.rooms) this.rooms = (await this.state.storage.get('rooms')) || {};
    if (!this.sess) this.sess = (await this.state.storage.get('sess')) || {};
  }

  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    await this.load();
    const now = Date.now();
    const out = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json' } });

    let body = {};
    if (req.method === 'POST') { try { body = await req.json() } catch (e) {} }

    if (p === '/room') {
      const r = roomEntry(body, now);
      if (!r.code) return out({ ok: false, e: 'code' }, 400);
      this.rooms[r.code] = r;
      /* تنضيف الغرف الميتة مع كل نبض: مفيش حد بيسأل عنها خلاص */
      for (const c in this.rooms) if (now - (this.rooms[c].seenAt || 0) > ROOM_TTL) delete this.rooms[c];
      await this.state.storage.put('rooms', this.rooms);
      return out({ ok: true });
    }

    if (p === '/sess') {
      const e = sessEntry(body, now);
      if (!e.sid) return out({ ok: false, e: 'sid' }, 400);
      this.sess[e.sid] = e;
      for (const k in this.sess) if (now - (this.sess[k].seenAt || 0) > SESS_TTL) delete this.sess[k];
      await this.state.storage.put('sess', this.sess);
      return out({ ok: true });
    }

    if (p === '/gone') {
      const c = String(body.code || '').toUpperCase();
      if (c && this.rooms[c]) { delete this.rooms[c]; await this.state.storage.put('rooms', this.rooms) }
      return out({ ok: true });
    }

    if (p === '/hit') {
      const fresh = applyHit(this.s, body.v, now);
      pruneStats(this.s, now);
      await this.state.storage.put('stats', this.s);
      return out({ ok: true, fresh });
    }

    if (p === '/play') {
      const k = applyPlay(this.s, body.bank, body.mode, now);
      pruneStats(this.s, now);
      await this.state.storage.put('stats', this.s);
      return out({ ok: true, subj: k });
    }

    /* تصفير العدادات: بناخد نسخة كاملة من الأرقام القديمة الأول في مفتاح لوحده
       (آخر ٣ تصفيرات)، وبعدين نصفّر عدادات الزوار واللعب والمواد والبنوك وسجل الأيام.
       مفيش أي سجل ماتشات هنا أصلاً: الغرف نفسها بتتمسح لوحدها بعد ٦ دقايق من غير نبض،
       فالتصفير مش بيمسح أي تاريخ ماتشات — بيمسح أرقام عدّ بس، والقديم محفوظ في النسخة. */
    if (p === '/reset') {
      const prev = {
        visits: this.s.visits || 0,
        visitors: this.s.visitors || 0,
        plays: this.s.plays || 0,
        subj: this.s.subj || {},
        banks: this.s.banks || {},
        days: this.s.days || {},
        first: this.s.first || 0
      };
      let arch = (await this.state.storage.get('archive')) || [];
      if (!Array.isArray(arch)) arch = [];
      arch.unshift({ at: now, visits: prev.visits, visitors: prev.visitors, plays: prev.plays, subj: prev.subj, banks: prev.banks, days: prev.days, first: prev.first });
      await this.state.storage.put('archive', arch.slice(0, 3));
      this.s.visits = 0;
      this.s.visitors = 0;
      this.s.plays = 0;
      this.s.subj = blankDay().subj;
      this.s.banks = {};
      this.s.days = {};
      this.s.seen = {};
      this.s.resetAt = now;
      this.s.prevTotals = { visits: prev.visits, visitors: prev.visitors, plays: prev.plays };
      this.s.first = now;
      await this.state.storage.put('stats', this.s);
      return out({ ok: true, reset: { at: now, prev: this.s.prevTotals } });
    }

    if (p === '/diag') {
      /* since = وقت أول حدث اتسجل في العدّادات (مش عدد ولا أسماء): بيأكد إن العدّ شغال */
      return out({ ok: true, rooms: liveRooms(this.rooms, now).length, sessions: liveSessions(this.sess, now).length, since: this.s.first || 0 });
    }

    if (p === '/live') {
      const rooms = liveRooms(this.rooms, now);
      const sessions = liveSessions(this.sess, now);
      return out({ ok: true, rooms, sessions, stats: publicStats(this.s, now), now });
    }

    /* مفتاح توقيع جلسة اللوحة: بيتولد هنا مرة واحدة ويفضل في التخزين.
       مش في الكود عشان المستودع عام، ومحدش يقدر يزوّر كوكي لوحده. */
    if (p === '/secret') {
      let k = await this.state.storage.get('seskey');
      if (!k) { k = hex(32); await this.state.storage.put('seskey', k) }
      return out({ ok: true, k });
    }

    /* بصمة كلمة سر اللوحة: بتتحط أول مرة بس، وبعدها مفيش طريقة تغييرها من غير الكلمة القديمة */
    if (p === '/admin') {
      if (req.method === 'GET') return out({ ok: true, h: (await this.state.storage.get('admin')) || '' });
      const h = String(body.h || '');
      if (!h) return out({ ok: false, e: 'empty' }, 400);
      const cur = await this.state.storage.get('admin');
      if (cur) return out({ ok: false, e: 'taken' }, 409);
      await this.state.storage.put('admin', h);
      return out({ ok: true });
    }

    if (p === '/admin/set') {
      const cur = await this.state.storage.get('admin');
      if (cur !== String(body.old || '')) return out({ ok: false, e: 'auth' }, 403);
      const h = String(body.h || '');
      if (!h) return out({ ok: false, e: 'empty' }, 400);
      await this.state.storage.put('admin', h);
      return out({ ok: true });
    }

    return out({ ok: false, e: 'notfound' }, 404);
  }
}
