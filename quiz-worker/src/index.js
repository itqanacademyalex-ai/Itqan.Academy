/* ===== خادم مباريات كرة القدم الأونلاين (Cloudflare Worker + Durable Object) =====
   خدمة منفصلة تمامًا عن خادم الحصص (itqan-hub): مسار /q/* وكائن QuizRoom بس.
   مفيش أي وصول للسبورة أو الصوت أو التسجيلات أو سجل الحصص أو الواجبات. */

import {
  newRoom, join, leave, setConnected, startMatch, tick, answer, keeper, launchShot, setReady, setQuestions, setPaused, saveAnswer,
  snapshot, dueAt, idle, seatForToken, randomCode, IDLE_MS
} from './room.js';

const ORIGINS = ['https://itqanacademyalex-ai.github.io',
  'https://itqan-quiz.itqanacademy-alex.workers.dev',
  'http://localhost:8765', 'http://127.0.0.1:8765',
  'http://localhost:8788', 'http://127.0.0.1:8788'];
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

function cors(origin) {
  const h = { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (ORIGINS.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const HITS = new Map();
/* حد بسيط لكل آي بي جوه نفس الـ isolate: بيمنع غرف بالجملة من سكربت واحد.
   مش دقيق عبر كل الداتا سنترز، لكنه بيكفي كصمام أمان من غير أي تخزين أو تكلفة. */
function rateOk(key, now, max, winMs) {
  const a = (HITS.get(key) || []).filter(t => now - t < winMs);
  if (a.length >= max) { HITS.set(key, a); return false; }
  a.push(now); HITS.set(key, a);
  if (HITS.size > 5000) HITS.clear();
  return true;
}
const ipOf = req => req.headers.get('CF-Connecting-IP') || 'unknown';
const json = (o, s, origin) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origin) } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    if (url.pathname === '/q/health') return json({ ok: true, v: 1 }, 200, origin);

    if (url.pathname === '/q/new' && req.method === 'POST') {
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (+(req.headers.get('content-length') || 0) > 512) return json({ ok: false, e: 'big' }, 413, origin);
      if (!rateOk('new:' + ipOf(req), Date.now(), 60, 600000)) return json({ ok: false, e: 'slow' }, 429, origin);
      let cfg = {};
      try { cfg = await req.json(); } catch (e) {}
      for (let i = 0; i < 6; i++) {
        const code = randomCode();
        const r = await env.QUIZ.get(env.QUIZ.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, cfg }) });
        const j = await r.json().catch(() => ({}));
        if (j && j.ok) return json({ ok: true, code }, 200, origin);
      }
      return json({ ok: false, e: 'busy' }, 503, origin);
    }

    if (url.pathname === '/q/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, e: 'ws' }, 426, origin);
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('ws:' + ipOf(req), Date.now(), 120, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      const code = String(url.searchParams.get('code') || '').toUpperCase();
      if (!CODE_RE.test(code)) return json({ ok: false, e: 'code' }, 400, origin);
      return env.QUIZ.get(env.QUIZ.idFromName(code)).fetch(req);
    }
    /* أي مسار تاني: الصفحة والملفات الثابتة من نفس الخدمة */
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return json({ ok: false, e: 'notfound' }, 404, origin);
  }
};

export class QuizRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.room = null;
    this.socks = new Set();
    this.timer = null;
    this.state.blockConcurrencyWhile(async () => {
      this.room = (await this.state.storage.get('room')) || null;
    });
  }

  async load() { if (!this.room) this.room = (await this.state.storage.get('room')) || null; return this.room; }

  async save() {
    if (!this.room) return;
    this.room.updated = Date.now();
    await this.state.storage.put('room', this.room);
    const at = dueAt(this.room);
    if (at && at > 0) { try { await this.state.storage.setAlarm(Math.max(Date.now() + 100, at)); } catch (e) {} }
  }

  schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.room || this.room.status === 'ended') return;
    const at = dueAt(this.room);
    if (!at) return;
    const ms = Math.max(50, Math.min(60000, at - Date.now()));
    this.timer = setTimeout(() => { this.run().catch(() => {}); }, ms);
  }

  /* أي تغيير: نقدّم الوقت، نلعب أي حاجة مستحقة، نحفظ، ونبعت الحالة لكل الأجهزة */
  async run() {
    const ev = [];
    tick(this.room, Date.now(), ev);
    this.broadcast(ev);
    await this.save();
    this.schedule();
  }

  broadcast(ev) {
    if (!this.room) return;
    const now = Date.now();
    for (const s of Array.from(this.socks)) {
      if (s.ws.readyState !== 1) { this.socks.delete(s); continue; }
      const seat = s.seat;
      const view = snapshot(this.room, seat, now);
      const msg = { t: 's', s: view, ev: ev.filter(e => e.e !== 'presence' || true) };
      try { s.ws.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch (e) {} }

  async fetch(req) {
    const url = new URL(req.url);
    await this.load();

    if (url.pathname === '/init') {
      let body = {};
      try { body = await req.json(); } catch (e) {}
      if (this.room) {
        /* الغرفة موجودة: نسمح بالحجز لو فاضية، وإلا نرفض الكود */
        const live = this.room.seats.some(s => s && s.connected);
        if (live || this.room.status !== 'lobby') return json({ ok: false, e: 'taken' });
        return json({ ok: true, code: this.room.code });
      }
      this.room = newRoom(String(body.code || ''), Date.now(), body.cfg || {});
      await this.save();
      this.schedule();
      return json({ ok: true, code: this.room.code });
    }

    if (url.pathname === '/ws' || url.pathname === '/q/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, e: 'ws' }, 426);
      if (!this.room) return json({ ok: false, e: 'noroom' }, 404);
      const pair = new WebSocketPair();
      const ws = pair[1];
      ws.accept();
      const sock = { ws, seat: -1, token: '' };
      this.socks.add(sock);
      ws.addEventListener('message', e => { this.onMessage(sock, e.data).catch(() => {}); });
      const close = () => { this.onClose(sock).catch(() => {}); };
      ws.addEventListener('close', close);
      ws.addEventListener('error', close);
      this.send(ws, { t: 'hello', code: this.room.code, status: this.room.status, cfg: this.room.cfg });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return json({ ok: false, e: 'notfound' }, 404);
  }

  async onClose(sock) {
    this.socks.delete(sock);
    if (sock.seat >= 0 && this.room) {
      const ev = [];
      setConnected(this.room, sock.seat, false, Date.now(), ev);
      await this.run();
    }
  }

  async onMessage(sock, raw) {
    const t = Date.now();
    sock.hits = (sock.hits || []).filter(x => t - x < 1000);
    if (sock.hits.length > 40) return;   /* حد الرسايل: ٤٠ في الثانية للمقعد الواحد */
    sock.hits.push(t);
    /* رسالة بنك الأسئلة أكبر من غيرها: سقف أعلى لها وحدها، والباقي زي ما هو */
    const rawStr = String(raw);
    if (rawStr.length > 82000) return;
    const cut = (rawStr.length > 4096 && rawStr.indexOf('"setq"') >= 0) ? 82000 : 4096;
    let m = null;
    try { m = JSON.parse(rawStr.slice(0, cut)); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!this.room) return;
    const now = Date.now();
    const ev = [];
    let err = null;

    /* نبض الحياة: بيرجّع الحالة الحالية للمقعد من غير ما يقدّم الوقت أو يحفظ.
       كده أي جهاز ضايع في الحالة بيتظبط خلال ٤ ثواني، والغرفة مش بتستنى حد يبعت. */
    if (m.t === 'ping') {
      this.send(sock.ws, { t: 'pong', now });
      if (sock.seat >= 0) this.send(sock.ws, { t: 's', s: snapshot(this.room, sock.seat, now), ev: [] });
      return;
    }

    if (m.t === 'join') {
      if (sock.seat >= 0) { /* already seated */ }
      else {
        const r = join(this.room, m.name, String(m.token || ''), now);
        if (r.err) { this.send(sock.ws, { t: 'err', e: r.err }); return; }
        sock.seat = r.seat; sock.token = r.token;
        setConnected(this.room, r.seat, true, now, ev);
        this.send(sock.ws, { t: 'seat', seat: r.seat, token: r.token, code: this.room.code });
        ev.push({ e: 'join', seat: r.seat });
      }
      tick(this.room, now, ev);
      this.broadcast(ev);
      await this.save(); this.schedule();
      return;
    }

    if (sock.seat < 0) { this.send(sock.ws, { t: 'err', e: 'noseat' }); return; }
    const me = sock.seat;

    if (m.t === 'start' || m.t === 'again') {
      if (me !== 0) err = 'host';
      else if (this.room.status === 'playing') err = 'playing';
      else { err = startMatch(this.room, now, ev); if (!err) ev.push({ e: 'start' }); }
    } else if (m.t === 'ready') {
      err = setReady(this.room, me, !!m.on, now, ev);
    } else if (m.t === 'setq') {
      if (me !== 0) err = 'host';
      else err = setQuestions(this.room, m.list, now, ev);
    } else if (m.t === 'startq') {
      /* بنك الأسئلة والبداية في رسالة واحدة: لو البنك مرفوض الماتش مايبدأش */
      if (me !== 0) err = 'host';
      else {
        err = setQuestions(this.room, m.list, now, ev);
        if (!err) { err = startMatch(this.room, now, ev); if (!err) ev.push({ e: 'start' }); }
      }
    } else if (m.t === 'ans') {
      err = answer(this.room, me, m.i, now, ev, m.n);
    } else if (m.t === 'shot') {
      if (!this.room.shot || this.room.shot.att !== me) err = 'notyours';
      else err = launchShot(this.room, m.tx, m.ty, m.dur, m.pw, now, ev, m.cb);
    } else if (m.t === 'save') {
      err = saveAnswer(this.room, me, m.i, now, ev, m.n);
    } else if (m.t === 'pause') {
      err = setPaused(this.room, me, !!m.on, now, ev);
    } else if (m.t === 'keeper') {
      err = keeper(this.room, me, m.x, m.dir, now);
    } else if (m.t === 'leave') {
      leave(this.room, me, now); ev.push({ e: 'presence', seat: me, connected: false });
    } else err = 'unknown';

    if (err && !['closed', 'late', 'once', 'locked', 'no', 'stale', 'noplay'].includes(err)) this.send(sock.ws, { t: 'err', e: err });
    tick(this.room, now, ev);
    this.broadcast(ev);
    await this.save(); this.schedule();
  }

  async alarm() {
    await this.load();
    if (!this.room) return;
    const now = Date.now();
    /* سقف عمر الغرفة: ٣ ساعات، حتى لو حد سايب التاب مفتوح */
    if (idle(this.room, now) || now - this.room.created > 3 * 3600e3) {
      for (const s of this.socks) { try { s.ws.close(); } catch (e) {} }
      this.socks.clear();
      await this.state.storage.deleteAll(); this.room = null; return;
    }
    const ev = [];
    tick(this.room, now, ev);
    this.broadcast(ev);
    await this.save();
    this.schedule();
  }
}
