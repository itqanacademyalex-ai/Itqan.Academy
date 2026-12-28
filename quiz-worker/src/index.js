/* ===== خادم مباريات كرة القدم الأونلاين (Cloudflare Worker + Durable Object) =====
   خدمة منفصلة تمامًا عن خادم الحصص (itqan-hub): مسار /q/* وكائن QuizRoom بس.
   مفيش أي وصول للسبورة أو الصوت أو التسجيلات أو سجل الحصص أو الواجبات. */

import {
  newRoom, join, leave, setConnected, startMatch, tick, answer, keeper, launchShot, setReady, setQuestions, setPaused, saveAnswer, saveAck,
  snapshot, watchView, dueAt, idle, seatForToken, randomCode, IDLE_MS
} from './room.js';
import { ensureBanks, BANKS, banksVersion } from './quiz-data.js';
import { BankStore } from './bankstore.js';
import { KitchenRoom } from './kroom.js';
import { Registry } from './registry.js';
import { ADMIN_PATH, handleAdmin, adminShell } from './admin.js';
import { wmMark } from './wm.js';
import { codeId, ANON, SEED_HASH, sha256 } from './licenses.js';

export { BankStore, Registry, KitchenRoom };

/* ===== حماية البنوك =====
   بنوك الأسئلة مفيش منها نسخة في المستودع ولا في الصفحة. الخادم بيقراها من مخزن واحد
   (BankStore) وبيبعتها لجهاز عليه كود معلّم صحيح. الكود ده بصمته في licenses.js. */
/* لما يبقى true، مفيش بنوك ولا لعب من غير كود معلّم صحيح. سايبه false دلوقتي
   عشان اللينك القديم اللي الطلبة معاهم يفضل شغال زي ما هو. */
const REQUIRE_CODE = false;

const ORIGINS = ['https://itqanacademyalex-ai.github.io',
  'https://itqan-quiz.itqanacademy-alex.workers.dev',
  'http://localhost:8765', 'http://127.0.0.1:8765',
  'http://localhost:8788', 'http://127.0.0.1:8788',
  'http://localhost:8787', 'http://127.0.0.1:8787'];
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

/* ===== صفحات أولياء الأمور =====
   مسار باسم المدرسة بيقدّم نفس الملفات، والمسار القديم /slides/… بيعمل تحويل دائم عليه
   عشان أي لينك قديم اتبعت ما يبوظش. الملفات نفسها بتتقدّم من الأصول زي ما هي. */
const PAGE_ROUTES = {
  '/braem-taibbah': '/slides/j4/m1',
  '/braem-taibbah/j4/m1': '/slides/j4/m1',
  '/braem-taibbah/j4/m1-solutions': '/slides/j4/m1-solutions',
  '/braem-taibbah/j4/m1-video': '/slides/j4/m1-video',
  '/braem-taibbah/j5/m1-solutions': '/slides/j5/m1-solutions',
  '/braem-taibbah/j5/m1-video': '/slides/j5/m1-video'
};
const PAGE_REDIRECTS = {
  '/slides/j4/m1': '/braem-taibbah/j4/m1',
  '/slides/j4/m1-solutions': '/braem-taibbah/j4/m1-solutions'
};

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

/* كل تواصل مع سجل اللوحة من مكان واحد: لو السجل وقع، اللعبة ما تتأثرش */
async function regCall(env, path, body) {
  try {
    const id = env.REGISTRY.idFromName('v1');
    const r = await env.REGISTRY.get(id).fetch('https://reg' + path, { method: 'POST', body: JSON.stringify(body || {}) });
    return await r.json().catch(() => ({}));
  } catch (e) { return {} }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    if (url.pathname === '/q/health') {
      /* ?diag=1: بيقول هل سجل اللوحة شغال وكام غرفة شغالة دلوقتي — أرقام مجمّعة بس، مفيش أسماء */
      if (url.searchParams.get('diag')) {
        const j = await regCall(env, '/diag', {});
        return json({ ok: true, v: 1, dash: 1, reg: !!j.ok, rooms: j.rooms || 0, since: j.since || 0 }, 200, origin);
      }
      return json({ ok: true, v: 1, dash: 1 }, 200, origin);
    }

    /* ===== عدّادات اللوحة =====
       الزيارة واللعبة المحلية بتيجي من الصفحة كحدث واحد لكل فتحة/ماتش، والخادم هو اللي بيعد.
       مفيش أرقام بتتحسب في المتصفح، ومفيش أي حاجة بترجع للصفحة غير ok. */
    if (url.pathname === '/q/hit' && req.method === 'POST') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('hit:' + ipOf(req), Date.now(), 60, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      let b = {}; try { b = await req.json() } catch (e) {}
      await regCall(env, '/hit', { v: String(b.v || '').slice(0, 64), p: String(b.p || '').slice(0, 20) });
      return json({ ok: true }, 200, origin);
    }

    if (url.pathname === '/q/play' && req.method === 'POST') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('play:' + ipOf(req), Date.now(), 40, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      if (+(req.headers.get('content-length') || 0) > 512) return json({ ok: false, e: 'big' }, 413, origin);
      let b = {}; try { b = await req.json() } catch (e) {}
      await regCall(env, '/play', { bank: String(b.bank || '').slice(0, 40), mode: String(b.mode || '').slice(0, 10) });
      return json({ ok: true }, 200, origin);
    }

    /* ===== نبض الجلسات =====
       كل صفحة لعب (كورة/مطبخ) بتبعت وضعها كل ٥ ثواني: الوضع، الأسماء، البنك، التقدّم،
       النتيجة، ووقت البدء. اللي بيوصل هنا هو اللي اللوحة بتعرضه. */
    if (url.pathname === '/q/sess' && req.method === 'POST') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('sess:' + ipOf(req), Date.now(), 240, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      if (+(req.headers.get('content-length') || 0) > 1024) return json({ ok: false, e: 'big' }, 413, origin);
      let b = {}; try { b = await req.json() } catch (e) {}
      await regCall(env, '/sess', b);
      return json({ ok: true }, 200, origin);
    }

    /* ===== بنوك الأسئلة: بتتبعت للجهاز بس، ومفيش ليها ملف في الصفحة ===== */
    if (url.pathname === '/q/banks' && req.method === 'POST') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('banks:' + ipOf(req), Date.now(), 60, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      if (+(req.headers.get('content-length') || 0) > 2048) return json({ ok: false, e: 'big' }, 413, origin);
      let b = {};
      try { b = await req.json(); } catch (e) {}
      const lid = await codeId(b && b.k);
      if (REQUIRE_CODE && !lid) return json({ ok: false, e: 'code' }, 403, origin);
      const okBanks = await ensureBanks(env);
      if (!okBanks) return json({ ok: false, e: 'nobanks' }, 503, origin);
      const v = banksVersion();
      const wm = wmMark(lid || ANON);
      if (b && +b.have && +b.have === v) return json({ ok: true, same: true, v, wm }, 200, origin);
      return json({ ok: true, v, wm, banks: BANKS }, 200, origin);
    }

    /* ===== رفع بنوك جديدة: بكود الرفع بس (بصمته فوق) ===== */
    if (url.pathname === '/q/bank/seed' && req.method === 'POST') {
      if (!rateOk('seed:' + ipOf(req), Date.now(), 10, 600000)) return json({ ok: false, e: 'slow' }, 429, origin);
      if (+(req.headers.get('content-length') || 0) > 4000000) return json({ ok: false, e: 'big' }, 413, origin);
      const seed = req.headers.get('x-seed') || '';
      if (!seed || (await sha256(seed)) !== SEED_HASH) return json({ ok: false, e: 'auth' }, 403, origin);
      const body = await req.text();
      const r = await env.BANKS.get(env.BANKS.idFromName('v1')).fetch('https://banks/put',
        { method: 'POST', headers: { 'x-seed': seed, 'content-type': 'application/json' }, body });
      const j = await r.json().catch(() => ({}));
      return json(j, r.status, origin);
    }

    /* ===== كود الغرفة: الخادم هو اللي بيقول الغرفة موجودة ولا لأ ===== */
    if (url.pathname === '/q/room') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('room:' + ipOf(req), Date.now(), 180, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      const code = String(url.searchParams.get('code') || '').toUpperCase();
      if (!CODE_RE.test(code)) return json({ ok: false, e: 'code' }, 400, origin);
      const r = await env.QUIZ.get(env.QUIZ.idFromName(code)).fetch('https://room/peek');
      const j = await r.json().catch(() => ({ ok: false, e: 'noroom' }));
      return json(j, 200, origin);
    }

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

    /* ===== تحدي المطبخ: لعبة موازية للعبة الكورة ومستقلة عنها تمامًا =====
       نفس بنوك الأسئلة ونفس محرك الأسئلة، وغرفة أونلاين لوحدها (ترحيل بس: مفيش حالة لعب على السيرفر).
       مفيش أي مسار هنا بيلمس أي حاجة في لعبة الكورة. */
    if ((url.pathname === '/kitchen' || url.pathname === '/kitchen/') && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!env.ASSETS) return json({ ok: false, e: 'notfound' }, 404, origin);
      const r = await env.ASSETS.fetch(new Request(new URL('/kitchen.html', url).toString(), { method: 'GET', headers: req.headers }));
      if (!r.ok) return json({ ok: false, e: 'notfound' }, 404, origin);
      const h = new Headers(r.headers);
      h.set('Content-Type', 'text/html; charset=utf-8');
      h.set('Cache-Control', 'no-store');
      h.set('X-Robots-Tag', 'noindex');
      return new Response(r.body, { status: 200, headers: h });
    }

    if (url.pathname === '/q/k/new' && req.method === 'POST') {
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('knew:' + ipOf(req), Date.now(), 60, 600000)) return json({ ok: false, e: 'slow' }, 429, origin);
      for (let i = 0; i < 6; i++) {
        const code = randomCode();
        const r = await env.KROOM.get(env.KROOM.idFromName('k' + code)).fetch('https://kroom/init', { method: 'POST', body: JSON.stringify({ code }) });
        const j = await r.json().catch(() => ({}));
        if (j && j.ok) return json({ ok: true, code }, 200, origin);
      }
      return json({ ok: false, e: 'busy' }, 503, origin);
    }

    if (url.pathname === '/q/k/room') {
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('kroom:' + ipOf(req), Date.now(), 180, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      const code = String(url.searchParams.get('code') || '').toUpperCase();
      if (!CODE_RE.test(code)) return json({ ok: false, e: 'code' }, 400, origin);
      const r = await env.KROOM.get(env.KROOM.idFromName('k' + code)).fetch('https://kroom/peek');
      const j = await r.json().catch(() => ({ ok: false, e: 'noroom' }));
      return json(j, 200, origin);
    }

    if (url.pathname === '/q/k/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, e: 'ws' }, 426);
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!rateOk('kws:' + ipOf(req), Date.now(), 120, 60000)) return json({ ok: false, e: 'slow' }, 429, origin);
      const code = String(url.searchParams.get('code') || '').toUpperCase();
      if (!CODE_RE.test(code)) return json({ ok: false, e: 'code' }, 400, origin);
      return env.KROOM.get(env.KROOM.idFromName('k' + code)).fetch(req);
    }
    /* الصفحة بكود معلّم: العلامة المخفية بتتحقن في المصدر اللي بيتقدّم للجهاز ده بس */
    if ((url.pathname === '/' || url.pathname === '/index.html') && req.method === 'GET') {
      const k = String(url.searchParams.get('k') || '').trim().toUpperCase();
      const lid = k ? await codeId(k) : '';
      if (lid) {
        const r = await env.ASSETS.fetch(new Request(new URL('/index.html', url).toString(), { method: 'GET', headers: req.headers }));
        if (r.ok) {
          let html = await r.text();
          html = html.replace('<head>', '<head><meta name="qf-wm" content="' + wmMark(lid) + '">');
          const h = new Headers(r.headers);
          h.set('Content-Type', 'text/html; charset=utf-8');
          h.set('Cache-Control', 'no-store');
          return new Response(html, { status: 200, headers: h });
        }
      }
    }

    /* ===== صفحات أولياء الأمور ===== */
    const clean = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
    if (PAGE_REDIRECTS[clean]) return Response.redirect(new URL(PAGE_REDIRECTS[clean], url).toString(), 301);
    if (PAGE_ROUTES[clean] && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!env.ASSETS) return json({ ok: false, e: 'notfound' }, 404, origin);
      const r = await env.ASSETS.fetch(new Request(new URL(PAGE_ROUTES[clean], url).toString(), { method: 'GET', headers: req.headers }));
      if (!r.ok) return json({ ok: false, e: 'notfound' }, 404, origin);
      const h = new Headers(r.headers);
      h.set('Content-Type', 'text/html; charset=utf-8');
      h.set('Cache-Control', 'public, max-age=300');
      h.set('X-Robots-Tag', 'noindex');
      return new Response(r.body, { status: 200, headers: h });
    }

    /* ===== ملفات صوت الفيديو =====
       مقاطع الشرح بتتقدّم من نفس الأصول تحت /slides/j4/m1-video/audio/ لكن بمسار باسم المدرسة.
       لازم ندعم Range هنا عشان المشغّل يقدر يتنقّل جوه المقطع (بدون كده المتصفح بيعتبر الملف مش قابل للتنقّل). */
    if (url.pathname.indexOf('/braem-taibbah/') === 0 && /\.(mp3|wav|m4a|ogg)$/.test(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!env.ASSETS) return json({ ok: false, e: 'notfound' }, 404, origin);
      const asset = '/slides/' + url.pathname.slice('/braem-taibbah/'.length);
      const r = await env.ASSETS.fetch(new Request(new URL(asset, url).toString(), { method: 'GET' }));
      if (!r.ok) return json({ ok: false, e: 'notfound' }, 404, origin);
      const buf = await r.arrayBuffer();
      const total = buf.byteLength;
      const h = new Headers();
      h.set('Content-Type', r.headers.get('Content-Type') || 'audio/mpeg');
      h.set('Accept-Ranges', 'bytes');
      h.set('Cache-Control', 'public, max-age=86400');
      h.set('X-Robots-Tag', 'noindex');
      const range = req.headers.get('Range');
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        let a = m && m[1] ? parseInt(m[1], 10) : 0;
        let z = m && m[2] ? parseInt(m[2], 10) : total - 1;
        if (!(a >= 0)) a = 0;
        if (!(z >= 0) || z >= total) z = total - 1;
        if (a > z) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
        const slice = buf.slice(a, z + 1);
        h.set('Content-Range', 'bytes ' + a + '-' + z + '/' + total);
        h.set('Content-Length', String(slice.byteLength));
        return new Response(req.method === 'HEAD' ? null : slice, { status: 206, headers: h });
      }
      h.set('Content-Length', String(total));
      return new Response(req.method === 'HEAD' ? null : buf, { status: 200, headers: h });
    }

    /* ===== لوحة المعلم: لينك لوحده + كلمة سر ===== */
    if (url.pathname === ADMIN_PATH && req.method === 'GET') return adminShell(env, req);
    if (url.pathname.indexOf('/q/admin/') === 0) return handleAdmin(req, env, url, origin);
    /* ملف اللوحة نفسه مش بيتقدّم على أي مسار تاني: اللينك اللي فوق بس */
    if (url.pathname === '/adm.html') return json({ ok: false, e: 'notfound' }, 404, origin);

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
    this.lastPush = 0;
    this.lastSig = '';
    this.state.blockConcurrencyWhile(async () => {
      this.room = (await this.state.storage.get('room')) || null;
      /* البنوك لازم تكون موجودة قبل أي سؤال: قراءة واحدة من المخزن عند فتح الغرفة، مش جوه اللعب */
      await ensureBanks(this.env);
    });
  }

  async load() {
    if (!this.room) this.room = (await this.state.storage.get('room')) || null;
    if (this.room) await ensureBanks(this.env);
    return this.room;
  }

  async save() {
    if (!this.room) return;
    this.room.updated = Date.now();
    await this.state.storage.put('room', this.room);
    await this.presence();
    const at = dueAt(this.room);
    if (at && at > 0) { try { await this.state.storage.setAlarm(Math.max(Date.now() + 100, at)); } catch (e) {} }
  }

  /* نبض الغرفة للسجل: اللوحة بتشوف الغرف الشغالة من غير ما تفتحها واحدة واحدة.
     النبض بيتلمّع كل ١٥ ثانية، وأي تغيير في حالة الماتش بيتبعت على طول. */
  async presence() {
    if (!this.room) return;
    const now = Date.now();
    const r = this.room;
    /* أي تغيير في الحالة أو اللاعبين أو النتيجة بيتبعت على طول؛ النبض العادي كل ١٥ ثانية */
    const sig = r.status + '|' + r.score.join('-') + '|' +
      r.seats.map(x => x ? (x.name + (x.connected ? '1' : '0')) : '-').join(',');
    if (sig === this.lastSig && now - this.lastPush < 15000) return;
    this.lastPush = now; this.lastSig = sig;
    await regCall(this.env, '/room', {
      code: r.code, status: r.status, created: r.created, updated: r.updated, score: r.score,
      bank: (r.cfg && r.cfg.topic) || '', goalsTo: (r.cfg && r.cfg.goalsTo) || 0, timeLeft: (r.cfg && r.cfg.timeLeft) || 0,
      players: r.seats.map(x => x ? { name: x.name, connected: !!x.connected } : null)
    });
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

    /* المشاهدة للمعلّم: قراءة حالة الغرفة زي ما هي، من غير أي تعديل ولا بث */
    if (url.pathname === '/watch') {
      if (!this.room) return json({ ok: false, e: 'noroom' }, 404);
      return json(watchView(this.room, Date.now()));
    }

    if (url.pathname === '/peek') {
      if (!this.room) return json({ ok: false, e: 'noroom' }, 404);
      return json({ ok: true, status: this.room.status, cfg: this.room.cfg,
        players: this.room.seats.map(s => s ? { name: s.name, connected: !!s.connected } : null) });
    }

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
    let err = null, started = false;

    /* نبض الحياة: بيرجّع الحالة الحالية للمقعد من غير ما يقدّم الوقت أو يحفظ.
       كده أي جهاز ضايع في الحالة بيتظبط خلال ٤ ثواني، والغرفة مش بتستنى حد يبعت. */
    if (m.t === 'ping') {
      this.send(sock.ws, { t: 'pong', now });
      if (sock.seat >= 0) this.send(sock.ws, { t: 's', s: snapshot(this.room, sock.seat, now), ev: [] });
      await this.presence();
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
      else { err = startMatch(this.room, now, ev); if (!err) { ev.push({ e: 'start' }); started = true } }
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
        if (!err) { err = startMatch(this.room, now, ev); if (!err) { ev.push({ e: 'start' }); started = true } }
      }
    } else if (m.t === 'ans') {
      err = answer(this.room, me, m.i, now, ev, m.n);
    } else if (m.t === 'shot') {
      if (!this.room.shot || this.room.shot.att !== me) err = 'notyours';
      else err = launchShot(this.room, m.tx, m.ty, m.dur, m.pw, now, ev, m.cb);
    } else if (m.t === 'save') {
      err = saveAnswer(this.room, me, m.i, now, ev, m.n);
    } else if (m.t === 'saveack') {
      /* الحارس بيقول إن سؤال الصد ظهر على شاشته: من هنا بتبدأ الخمس ثواني */
      err = saveAck(this.room, me, m.n, now);
    } else if (m.t === 'pause') {
      err = setPaused(this.room, me, !!m.on, now, ev);
    } else if (m.t === 'keeper') {
      err = keeper(this.room, me, m.x, m.dir, now);
    } else if (m.t === 'leave') {
      leave(this.room, me, now); ev.push({ e: 'presence', seat: me, connected: false });
    } else err = 'unknown';

    /* الماتش بدأ فعلاً على الخادم: ده اللي بيتحسب في «مرات اللعب» وإقبال المواد */
    if (started) await regCall(this.env, '/play', { bank: this.room.cfg.topic, mode: 'online' });
    if (err && !['closed', 'late', 'once', 'locked', 'no', 'stale', 'noplay', 'notkeeper'].includes(err)) this.send(sock.ws, { t: 'err', e: err });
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
      const goneCode = this.room.code;
      for (const s of this.socks) { try { s.ws.close(); } catch (e) {} }
      this.socks.clear();
      await regCall(this.env, '/gone', { code: goneCode });
      await this.state.storage.deleteAll(); this.room = null; return;
    }
    const ev = [];
    tick(this.room, now, ev);
    this.broadcast(ev);
    await this.save();
    this.schedule();
  }
}
