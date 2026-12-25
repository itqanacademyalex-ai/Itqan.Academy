/* ===== خادم إتقان على Cloudflare =====
   1) /ws   — خادم ربط بدل خادم PeerJS العام: كل جهاز بيفتح اتصال واحد، والرسايل (الشات، السبورة، الأوامر)
              بتعدّي من هنا للجهاز التاني. اتصال عادي على منفذ 443، فالشبكات مابتقفلوش.
   2) /sfu/ — وسيط لخدمة الوسائط (Cloudflare Realtime SFU): المفتاح السري بيفضل هنا ومايوصلش للمتصفح.
   3) /health — للتأكد إن الخادم شغال. */

const ORIGINS = ['https://itqanacademyalex-ai.github.io', 'http://localhost:8765', 'https://itqan-classroom.itqanacademy-alex.workers.dev'];
const SFU = 'https://rtc.live.cloudflare.com/v1/apps/';
/* سجل جوجل (نفس الرابط اللي في الموقع) — للنسخة السريعة من «حصصي» */
const REG = 'https://script.google.com/macros/s/AKfycbxhgZRvumyMQNCnM-ILPktMdO9sPkB5F28XFxg1dwIavRN6oGnPQFsSCYLRI0rENZdoaQ/exec';
const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
/* نسخة «حصصي» بتتخدم من الكاش طول ما هي أقدم من كده؛ الكتابة من اللوحة بتمسحها فوراً، فالرقم ده بس شبكة أمان
   لتعديلات الشيت اللي مش عدّية على اللوحة. كل ما يبقى أكبر، سجل جوجل بيتضرب أقل. */
const TL_STALE = 60000;
/* مفتاح طلب مسح النسخة (موجود في الصفحة زي أي ثابت تاني) — بيمنع أي حد يمسح الكاش من بره */
const TLP_KEY = 'itqan-tlp-9f4c7b';
/* مفاتيح تقارير الحصص (x-rep-key أو ?k=):
   - مفتاح كتابة REP_WRITE_KEY: موجود جوه صفحة الحصة، بيعمل POST بس — مابيقراش أي تقرير.
   - مفتاح قراءة REP_READ_KEY: مش موجود في أي صفحة ولا أي ملف بيتنشر — القراءة والمسح بس.
   على الـ Worker ممكن تحدد REP_WRITE_KEY / REP_READ_KEY كأسرار وتغلب اللي هنا. */
const REP_WRITE_KEY = 'itqan-w-24c92216ec2253b7b4325f57';
/* مفتاح القراءة نفسه مش في الكود ولا في أي ملف بيتنشر — الكود فيه بصمة SHA-256 بس.
   المفتاح الحقيقي مع الوكيل، أو يتحط كسر على الـ Worker في REP_READ_KEY ويغلب البصمة. */
const REP_READ_SHA = '994f73ac60c50534c1c9dd72873c064a9c38638c483bc332d1b64e01ce658dc4';
/* مدة صلاحية التقرير: ٩٠ يوم، وبعدها بيتحذف لوحده (المسح بيحصل مع أول POST أو GET بعد انتهاء المدة) */
const REP_TTL_MS = 90 * 86400e3;
const sha256hex = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t))))].map(b => b.toString(16).padStart(2, '0')).join('');
/* توحيد كتابة اسم المعلم (نفس اللي في الصفحة والسجل): أ/ا، ى/ي، ة/ه، المسافات، «أ/» */
const nn = s => String(s || '').replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/^\s*(ا|م|د|الاستاذ|الاستاذه|استاذ|استاذه|مس|مستر|Mr|Ms|Mrs|Miss)(\s*[\/.]\s*|\s+)/i, '').replace(/[\/.]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
let TURN_C = null, LASTE = '';
const GRACE = 12000;
/* 📊 عدّاد استهلاك Cloudflare (الصوت والصورة اللي الأجهزة استقبلتها) — لو قرّب من الحد المجاني (1000 جيجا في الشهر) الحصص بترجع للطريقة القديمة لوحدها */
const CAP_GB = 850;
const month = () => new Date().toISOString().slice(0, 7); /* مهلة السماح لجهاز فصل لحظة */

function cors(origin) {
  const h = { 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,x-rep-key,x-ai-key', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (ORIGINS.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const json = (o, s, origin) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', ...cors(origin) } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/health' || url.pathname === '/usage') {
      let gb = 0; try { const r = await env.HUB.get(env.HUB.idFromName('hub')).fetch('https://hub/usage'); gb = (await r.json()).gb || 0; } catch (e) {}
      return json({ ok: true, sfu: !!(env.CF_SFU_APP_ID && env.CF_SFU_TOKEN), turn: !!(env.CF_TURN_KEY_ID && env.CF_TURN_KEY_TOKEN), rb: 1, tl: 1, v: 6, month: month(), gb: Math.round(gb * 100) / 100, capGb: CAP_GB, cap: gb >= CAP_GB }, 200, origin);
    }

    if (url.pathname === '/ai/sum') {
      /* \u0645\u0644\u062e\u0635 \u0627\u0644\u062d\u0635\u0629 \u0628\u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064a: \u0627\u0644\u0645\u0641\u062a\u0627\u062d \u0633\u0631 \u0639\u0644\u0649 \u0627\u0644\u0640 Worker \u0628\u0633\u060c \u0648\u0645\u0627\u064a\u0648\u0635\u0644\u0634 \u0644\u0623\u064a \u062c\u0647\u0627\u0632 */
      if (req.method !== 'POST') return json({ ok: false, e: 'post' }, 405, origin);
      const ak = req.headers.get('x-ai-key') || '';
      if (ak !== (env.REP_WRITE_KEY || REP_WRITE_KEY)) return json({ ok: false, e: 'auth' }, 401, origin);
      const GKEY = env.GEMINI_KEY || '';
      if (!GKEY) return json({ ok: false, e: 'nokey' }, 503, origin);
      let b = {}; try { b = await req.json(); } catch (e) { return json({ ok: false, e: 'json' }, 400, origin); }
      const prompt = String(b.p || '').slice(0, 60000);
      if (!prompt) return json({ ok: false, e: 'empty' }, 400, origin);
      try {
      const tf = (u, o, ms) => { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms || 20000); return fetch(u, Object.assign({}, o, { signal: ac.signal })).finally(() => clearTimeout(t)); };
      const call = async (m) => {
        const r = await tf('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent?key=' + encodeURIComponent(GKEY), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3 } }) });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j) return { ok: false, s: r.status };
        const c = ((j.candidates || [])[0] || {}).content || {};
        const txt = ((c.parts || []).map(x => x.text || '').join('')).trim();
        return txt ? { ok: true, m: m, text: txt } : { ok: false, s: 'empty' };
      };
      let last = '';
      for (const m of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest']) { try { const o = await call(m); if (o.ok) return json(o, 200, origin); last += m + ':' + o.s + ' '; } catch (e) { last += m + ':x '; } }
      /* \u0644\u0648 \u0627\u0644\u0645\u0648\u062f\u064a\u0644\u0627\u062a \u0627\u062a\u063a\u064a\u0631\u062a: \u0646\u062c\u064a\u0628 \u0627\u0644\u0642\u0627\u064a\u0645\u0629 \u0648\u0646\u062c\u0631\u0628 \u0623\u0648\u0644 \u0648\u0627\u062d\u062f \u0641\u064a\u0647\u0627 generateContent */
      try {
        const r = await tf('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(GKEY), {}, 15000);
        const j = await r.json().catch(() => null);
        const gen = ((j && j.models) || []).filter(x => (x.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
          .map(x => String(x.name || '').replace(/^models\//, ''))
          .filter(n => /gemini/i.test(n) && /flash/i.test(n) && !/(tts|image|live|audio|embedding|vision|learnlm)/i.test(n));
        const list = gen.filter(n => !/(preview|exp|experimental)/i.test(n)).concat(gen.filter(n => /(preview|exp|experimental)/i.test(n)));
        for (const nm of list.slice(0, 3)) { try { const o = await call(nm); if (o.ok) return json(o, 200, origin); last += nm + ':' + o.s + ' '; } catch (e) { last += nm + ':x '; } }
      } catch (e) { last += ' | ' + String(e && e.message || e); }
      return json({ ok: false, e: 'gemini', d: last }, 502, origin);
      } catch (e) { return json({ ok: false, e: 'sum', d: String(e && e.message || e).slice(0, 120) }, 500, origin); }
    }

    if (url.pathname === '/rep' || url.pathname === '/rep/one' || url.pathname === '/rep/live' || url.pathname === '/rep/upd') {
      const rk = req.headers.get('x-rep-key') || url.searchParams.get('k') || '';
      /* الكتابة بمفتاح الكتابة بس، والقراءة/المسح بمفتاح القراءة بس — مفتاح الصفحة مابيقراش */
      if (req.method === 'POST') { if (rk !== (env.REP_WRITE_KEY || REP_WRITE_KEY)) return json({ ok: false, e: 'auth' }, 401, origin); }
      else { const okR = env.REP_READ_KEY ? (rk === env.REP_READ_KEY) : !!(rk && await sha256hex(rk) === REP_READ_SHA);
        if (!okR) return json({ ok: false, e: 'auth' }, 401, origin); }
      const r = await env.HUB.get(env.HUB.idFromName('reports')).fetch(req);
      const b = await r.text();
      return new Response(b, { status: r.status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
    }
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, e: 'ws' }, 426, origin);
      if (origin && !ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      const id = url.searchParams.get('id') || '';
      if (!ID_RE.test(id)) return json({ ok: false, e: 'id' }, 400, origin);
      return env.HUB.get(env.HUB.idFromName('hub')).fetch(req);
    }

    /* بيانات TURN مؤقتة (Cloudflare): للأجهزة اللي شبكتها بتقفل الاتصال المباشر — بتعدّي على منفذ 443 زي أي موقع */
    if (url.pathname === '/turn') {
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      if (!env.CF_TURN_KEY_ID || !env.CF_TURN_KEY_TOKEN) return json({ ok: false, e: 'noturn' }, 200, origin);
      if (!TURN_C || Date.now() > TURN_C.exp) {
        const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.CF_TURN_KEY_ID + '/credentials/generate-ice-servers', {
          method: 'POST', headers: { Authorization: 'Bearer ' + env.CF_TURN_KEY_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }) });
        if (!r.ok) return json({ ok: false, e: 'turn ' + r.status }, 200, origin);
        const j = await r.json(); TURN_C = { ice: j.iceServers, exp: Date.now() + 6 * 3600e3 };
      }
      return json({ ok: true, iceServers: TURN_C.ice }, 200, origin);
    }

    if (url.pathname.startsWith('/sfu/')) {
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      const sub = url.pathname.slice(4);
      if (!/^\/sessions\/(new|[A-Za-z0-9_-]{8,80}(\/tracks\/new|\/tracks\/close|\/renegotiate)?)$/.test(sub)) return json({ ok: false, e: 'path' }, 404, origin);
      if (!['GET', 'POST', 'PUT'].includes(req.method)) return json({ ok: false, e: 'method' }, 405, origin);
      const body = req.method === 'GET' ? undefined : await req.text();
      if (body && body.length > 200000) return json({ ok: false, e: 'big' }, 413, origin);
      const r = await fetch(SFU + env.CF_SFU_APP_ID + sub + url.search, {
        method: req.method, body,
        headers: { Authorization: 'Bearer ' + env.CF_SFU_TOKEN, 'Content-Type': 'application/json' }
      });
      return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
    }
    /* 🗓 «حصصي» بسرعة: نسخة محفوظة هنا من رد سجل جوجل (اللي بياخد ثواني) — بترجع على طول، وبتتحدّث من جوجل في الخلفية */
    if (url.pathname === '/tl') {
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      const n = String(url.searchParams.get('n') || '').trim().slice(0, 60), c = String(url.searchParams.get('c') || '').toLowerCase();
      /* a=tr: كود المعلم الموحّد ← كود الغرفة (بالبصمة h بس) */
      const A = url.searchParams.get('a') || 'tl', tr = A === 'tr', hw = A === 'hwlist', h = String(url.searchParams.get('h') || '');
      /* a=hwlist: قايمة الواجبات — محتاجة بصمة كود المعلم h، والنسخة المحفوظة بتترجع بس لنفس البصمة اللي جوجل قبلها */
      if (tr ? !/^[a-f0-9]{64}$/.test(h) : hw ? !(/^[a-z0-9]{4,6}$/.test(c) && /^[A-Za-z0-9_-]{8,128}$/.test(h)) : (!n && !/^[a-z0-9]{4,6}$/.test(c))) return json({ ok: false, e: 'n' }, 400, origin);
      const key = tr ? 'tr:' + h : hw ? 'hw:' + c + '|' + h : 'tl:' + n.toLowerCase() + '|' + (/^[a-z0-9]{4,6}$/.test(c) ? c : '');
      const Q = tr ? { a: 'tr', h } : hw ? { a: 'hwlist', c, h } : { a: 'tl', n, c }, good = j => j && j.ok && (tr ? /^\d{4,6}$/.test(String(j.p || '')) : hw ? Array.isArray(j.items) : !!j.rooms);
      const C = env.HUB.get(env.HUB.idFromName('cache'));
      const pull = async () => {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
        try {
          /* جوجل بيحوّل الطلب لرابط تاني (googleusercontent) — بنمشي ورا التحويل بنفسنا */
          const H = { 'User-Agent': 'Mozilla/5.0 (compatible; ItqanHub/1.0)', Accept: 'application/json,text/plain,*/*' };
          const hop = async r => { for (let i = 0; i < 3 && r.status >= 300 && r.status < 400 && r.headers.get('Location'); i++) r = await fetch(r.headers.get('Location'), { signal: ac.signal, redirect: 'manual', headers: H }); return r; };
          /* POST الأول (جوجل بيرفض الـ GET اللي جاي من Cloudflare بـ 400)، والـ GET احتياطي */
          let r = await hop(await fetch(REG, { method: 'POST', signal: ac.signal, redirect: 'manual', headers: { ...H, 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Q) }));
          if (!r.ok) { const s1 = r.status; r = await hop(await fetch(REG + '?' + new URLSearchParams(Q), { signal: ac.signal, redirect: 'manual', headers: H })); if (!r.ok) LASTE = 'post ' + s1 + ' get ' + r.status; }
          const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (e) { LASTE = 'http ' + r.status + ' ' + tx.slice(0, 120); return null; }
          if (!good(j)) { LASTE = 'reg ' + JSON.stringify(j).slice(0, 120); return null; }
          const body = JSON.stringify({ k: key, v: { at: Date.now(), j, nn: (tr || hw) ? '' : nn(n) } }); if (body.length < 120000) await C.fetch('https://hub/cache', { method: 'PUT', body }); return j;
        } catch (e) { LASTE = 'fetch ' + (e && e.message || e); return null; } finally { clearTimeout(t); }
      };
      let hit = null; try { hit = await (await C.fetch('https://hub/cache?k=' + encodeURIComponent(key))).json(); } catch (e) {}
      /* الواجبات: لو النسخة أقدم من 10 دقايق نستنى الجديدة (ولو جوجل ماردّش نرجّع القديمة) */
      if (hit && hit.j && hw && Date.now() - hit.at > 600000) { const j = await pull(); if (j) return json({ ...j, cached: 0 }, 200, origin); }
      if (hit && hit.j) {
        const age = Date.now() - hit.at;
        if (age > TL_STALE) ctx.waitUntil(pull());
        return json({ ...hit.j, cached: 1, age: Math.round(age / 1000) }, 200, origin);
      }
      const j = await pull();
      return j ? json({ ...j, cached: 0 }, 200, origin) : json({ ok: false, e: 'reg', d: LASTE }, 200, origin);
    }
    /* 🧹 مسح نسخة «حصصي» لمعلمين معيّنين: اللوحة بتناديها بعد أي رفع ناجح، فاللي قاعد على شاشته بيجيب الجديد
       من جوجل في الطلب اللي بعده بدل ما يستنى النسخة المحفوظة تعتّق */
    if (url.pathname === '/tlp') {
      if (req.method !== 'POST') return json({ ok: false, e: 'method' }, 405, origin);
      if (!ORIGINS.includes(origin)) return json({ ok: false, e: 'origin' }, 403, origin);
      const b = await req.json().catch(() => null);
      if (!b || b.k !== TLP_KEY) return json({ ok: false, e: 'auth' }, 403, origin);
      const names = [...new Set((Array.isArray(b.n) ? b.n : [b.n]).map(nn).filter(Boolean))].slice(0, 60);
      if (!names.length) return json({ ok: false, e: 'n' }, 400, origin);
      const C = env.HUB.get(env.HUB.idFromName('cache'));
      let out = { ok: false };
      try { out = await (await C.fetch('https://hub/purge', { method: 'PUT', body: JSON.stringify({ names }) })).json(); } catch (e) {}
      return json(out, 200, origin);
    }
    return json({ ok: false, e: 'notfound' }, 404, origin);
  }
};

/* ===== Hub: كل الأجهزة متوصلة بيه (بنفس أسماء PeerJS: itqan-<room> للمعلم، itqan-reg-<room> للسكرتارية، …)
   بيستخدم «الإسبات» (Hibernation): لما مفيش رسايل بينام ومابيتحسبش وقت، ونبض «أنا لسه هنا» بيرد عليه Cloudflare لوحده من غير ما يصحّيه ===== */
export class Hub {
  constructor(state, env) {
    this.state = state;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"HB"}', '{"type":"HBA"}')); } catch (e) {}
  }
  sockets(id) { return this.state.getWebSockets(id).filter(s => s.readyState === 1); }
  send(ws, o) { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch (e) {} }

  async fetch(req) {
    if (new URL(req.url).pathname === '/cache') {
      if (req.method === 'PUT') { const b = await req.json(); if (b && typeof b.k === 'string' && b.k.length < 120) await this.state.storage.put(b.k, b.v); return new Response('{}'); }
      return new Response(JSON.stringify((await this.state.storage.get(new URL(req.url).searchParams.get('k') || '')) || null));
    }
    if (new URL(req.url).pathname === '/purge') {
      const b = await req.json().catch(() => ({}));
      const names = Array.isArray(b && b.names) ? b.names : [];
      let del = 0;
      if (names.length) {
        const list = await this.state.storage.list({ prefix: 'tl:' });
        for (const [k, v] of list) { if (v && v.nn && names.includes(v.nn)) { await this.state.storage.delete(k); del++; } }
      }
      return new Response(JSON.stringify({ ok: true, del }));
    }
    if (new URL(req.url).pathname === '/usage') { const b = (await this.state.storage.get('use:' + month())) || 0; return new Response(JSON.stringify({ gb: b / 1073741824 })); }
    /* 📊 تقارير الحصص — نفس الـ Durable Object، ومفاتيح منفصلة تماماً (rep:) عن بيانات الغرف واللعبة */
    if (new URL(req.url).pathname === '/rep' || new URL(req.url).pathname === '/rep/one' || new URL(req.url).pathname === '/rep/live' || new URL(req.url).pathname === '/rep/upd') {
      const u = new URL(req.url);
      /* سياسة المسح: أي تقرير أقدم من ٩٠ يوم بيتحذف. بتتنفذ مع أول POST أو GET بعد ما يحين وقت حذفه. */
      /* 📡 نبض الحصة الحية: لقطة كل ٤٥ ثانية لكل غرفة (مين موجود، أرقام الصوت، حالة الرفع).
         الكتابة بمفتاح الكتابة، والقراءة بمفتاح القراءة بس. اللقطة الأقدم من ١٥ دقيقة بتتشال. */
      if (u.pathname === '/rep/live') {
        if (req.method === 'POST') {
          const b = await req.json().catch(() => null);
          if (!b || typeof b.room !== 'string' || !/^[a-z0-9]{3,16}$/i.test(b.room)) return new Response(JSON.stringify({ ok: false, e: 'room' }), { status: 400 });
          const key = 'live:' + b.room.toLowerCase();
          await this.state.storage.put(key, { ...b, at: Date.now() });
          return new Response(JSON.stringify({ ok: true }));
        }
        const now = Date.now(), out = [];
        const map = await this.state.storage.list({ prefix: 'live:' });
        for (const [k, v] of map) { if (!v) continue; if (now - (v.at || 0) > 15 * 60000) { await this.state.storage.delete(k); continue; } out.push(v); }
        out.sort((a, b) => (b.at || 0) - (a.at || 0));
        return new Response(JSON.stringify({ ok: true, count: out.length, live: out }));
      }
      /* 🧾 تصحيح أرقام الرفع في تقرير محفوظ بعد ما الرفع يخلص (عشان التقرير مايفضلش 0/0) */
      if (u.pathname === '/rep/upd') {
        if (req.method !== 'POST') return new Response(JSON.stringify({ ok: false, e: 'method' }), { status: 405 });
        const b = await req.json().catch(() => null);
        if (!b || typeof b.id !== 'string' || !b.id) return new Response(JSON.stringify({ ok: false, e: 'id' }), { status: 400 });
        const key = 'rep:' + b.id.slice(0, 120);
        const rec = await this.state.storage.get(key);
        if (!rec) return new Response(JSON.stringify({ ok: false, e: 'notfound' }), { status: 404 });
        if (Array.isArray(b.uploads)) {
          rec.body = rec.body || {};
          rec.body.uploads = b.uploads;
          rec.updAt = Date.now();
          await this.state.storage.put(key, rec);
        }
        return new Response(JSON.stringify({ ok: true, id: rec.id }));
      }
      const purge = async () => { const cut = Date.now() - REP_TTL_MS; let n = 0;
        const all = await this.state.storage.list({ prefix: 'rep:' });
        for (const [k, v] of all) { if (v && (v.end || v.at || 0) < cut) { await this.state.storage.delete(k); n++; } }
        const pg = await this.state.storage.list({ prefix: 'page:' });
        for (const [k, v] of pg) { if (v && (v.at || 0) < cut) { await this.state.storage.delete(k); n++; } }
        return n; };
      if (u.pathname === '/rep/one') {
        const id = String(u.searchParams.get('id') || '').slice(0, 120);
        if (req.method === 'DELETE') { await this.state.storage.delete('rep:' + id); return new Response(JSON.stringify({ ok: true })); }
        const v = await this.state.storage.get('rep:' + id);
        return new Response(v ? JSON.stringify(v) : JSON.stringify({ ok: false, e: 'notfound' }), { status: v ? 200 : 404 });
      }
      if (req.method === 'POST') {
        const b = await req.json().catch(() => null);
        if (!b || typeof b.room !== 'string' || !/^[a-z0-9]{3,16}$/i.test(b.room)) return new Response(JSON.stringify({ ok: false, e: 'room' }), { status: 400 });
        const end = Date.parse(b.endedAt || b.end || '') || Date.now();
        /* معرّف ثابت لكل حصة (غرفة + وقت البداية): لو نفس الحصة بعتت تقريرها أكتر من مرة
           (إعادة تحميل في النص، أو إرسال مؤجل بعد قفل التاب) بيتحدّث نفس السجل بدل ما يتعمل تقرير تاني. */
        /* 🧮 تقرير واحد لكل حصة — القاعدة على السيرفر قبل التخزين:
           role:'t' صفحة المعلم = حصة. role:'s' صفحة طالب/مشرف = «صفحة اتفتحت» بس.
           من غير علامة (تاب قديم لسه مفتوح) = legacy: مايترماش، ويتحسب حصة لو جه من معلم (طلبة أو مدة ≥ ١٠ دقايق).
           التكرار: sid من الصفحة وإلا دقيقة البداية (الميلي ثانية كانت بتعمل سجلين لنفس الحصة)، والدمج لأي تقرير لنفس الحصة خلال ١٥ دقيقة. */
        const st = Date.parse(b.startedAt || b.start || '') || 0;
        const role = String(b.role || '');
        const roomId = b.room.toLowerCase();
        const stuN = Array.isArray(b.students) ? b.students.length : 0;
        const mins = +b.minutes || 0;
        const sid = String(b.sid || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
        if (role === 's') {
          await this.state.storage.put('page:' + roomId + ':' + Date.now(), { room: roomId, at: Date.now(), body: b });
          return new Response(JSON.stringify({ ok: true, page: true }));
        }
        const legacy = role !== 't';
        if (legacy && stuN === 0 && mins < 10) {
          await this.state.storage.put('page:' + roomId + ':' + Date.now(), { room: roomId, at: Date.now(), legacy: true, body: b });
          return new Response(JSON.stringify({ ok: true, page: true, legacy: true }));
        }
        /* legacy بلا طلبة: مش حصة لو الغرفة عندها حصة قريبة أصلًا — ده تقرير جهاز تاني لنفس الحصة */
        if (legacy && stuN === 0) {
          const recent = await this.state.storage.list({ prefix: 'rep:' + roomId });
          let near = false;
          for (const [, v] of recent) { const t = (v && (v.end || v.at)) || 0; if (Math.abs(t - (st || end)) <= 4 * 3600e3) { near = true; break; } }
          if (near) {
            await this.state.storage.put('page:' + roomId + ':' + Date.now(), { room: roomId, at: Date.now(), legacy: true, body: b });
            return new Response(JSON.stringify({ ok: true, page: true, legacy: true }));
          }
        }
        const PRI = { 'live-close': 4, end: 3, live: 2, reload: 1 };
        const by = String(b.closedBy || '');
        let prevKey = null, prev = null;
        const roomReps = await this.state.storage.list({ prefix: 'rep:' + roomId });
        for (const [k, v] of roomReps) {
          if (!v || !v.body) continue;
          const ps = Date.parse(v.body.startedAt || v.body.start || '') || v.at || 0;
          if (Math.abs(ps - (st || end)) <= 15 * 60000) { prevKey = k; prev = v; break; }
        }
        if (prev) {
          const pb = prev.body || {};
          const prevStu = Array.isArray(pb.students) ? pb.students.length : 0;
          const keepNew = stuN > prevStu || (stuN === prevStu && (PRI[by] || 0) >= (PRI[prev.closedBy] || 0));
          prev.body = keepNew ? b : pb;
          const prevSt = Date.parse(pb.startedAt || pb.start || '') || prev.at || 0;
          prev.start = Math.min(st || prevSt, prevSt);
          prev.end = Math.max(end, prev.end || 0);
          prev.closedBy = (PRI[by] || 0) > (PRI[prev.closedBy] || 0) ? by : prev.closedBy;
          prev.legacy = !!(prev.legacy && legacy);
          prev.merged = (prev.merged || 1) + 1;
          prev.at = Date.now();
          await this.state.storage.put(prevKey, prev);
          return new Response(JSON.stringify({ ok: true, id: prev.id, merged: prev.merged }));
        }
        const id = sid ? roomId + '-s' + sid : roomId + '-m' + Math.floor((st || end) / 60000);
        const rec = { id: id, room: roomId, end: end, closedBy: by, at: Date.now(), legacy: legacy, body: b };
        const str = JSON.stringify(rec);
        if (str.length > 110000) return new Response(JSON.stringify({ ok: false, e: 'big' }), { status: 413 });
        await this.state.storage.put('rep:' + id, rec);
        const purged = await purge();
        return new Response(JSON.stringify({ ok: true, id: id, purged: purged, legacy: legacy }));
      }
      const room = (u.searchParams.get('room') || '').toLowerCase();
      const since = Date.parse(u.searchParams.get('since') || '') || 0;
      const limit = Math.min(200, Math.max(1, +(u.searchParams.get('limit') || 50)));
      await purge();
      const map = await this.state.storage.list({ prefix: 'rep:' });
      const out = [];
      for (const [, v] of map) { if (!v) continue; if (room && v.room !== room) continue; if (since && v.end < since) continue; out.push({ id: v.id, room: v.room, end: v.end, closedBy: v.closedBy }); }
      out.sort((a, b) => b.end - a.end);
      return new Response(JSON.stringify({ ok: true, count: Math.min(out.length, limit), reports: out.slice(0, limit) }));
    }
    const url = new URL(req.url), id = url.searchParams.get('id'), token = String(url.searchParams.get('token') || '').slice(0, 64);
    /* الغرفة (اختياري): الأجهزة اللي في نفس الغرفة تقدر تبعت رسالة لكلهم مرة واحدة (استراحة الطلاب لما المعلم يخرج) */
    const room = /^[a-z0-9]{4,6}$/.test(url.searchParams.get('room') || '') ? url.searchParams.get('room') : '';
    /* نفس الاسم متوصل: لو نفس الجهاز (نفس التوكن) بيرجع بعد انقطاع ← نقفل القديم ونكمّل. جهاز تاني ← «الاسم محجوز» */
    for (const old of this.sockets(id)) {
      const a = old.deserializeAttachment() || {};
      if (a.token && a.token === token) { try { old.close(4000, 'replaced'); } catch (e) {} }
      else {
        const p = new WebSocketPair(); p[1].accept();
        this.send(p[1], { type: 'ID-TAKEN', payload: { msg: 'ID "' + id + '" is taken' } }); try { p[1].close(4001, 'taken'); } catch (e) {}
        return new Response(null, { status: 101, webSocket: p[0] });
      }
    }
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], room ? [id, 'r:' + room] : [id]);
    /* رجع خلال مهلة السماح: نلغي «مشي»، ونسلّمه الرسايل اللي اتبعتت له وهو فاصل */
    const held = this.held && this.held[id];
    if (this.held) delete this.held[id];
    let prev = null; try { prev = await this.state.storage.get('lv:' + id); await this.state.storage.delete('lv:' + id); } catch (e) {}
    pair[1].serializeAttachment({ id, token, room, peers: (prev && prev.peers || []).slice(-200) });
    this.send(pair[1], { type: 'OPEN', id });
    if (held) for (const x of held.q) this.send(pair[1], x);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    if (raw.length > 1048000) return this.send(ws, { type: 'ERROR', payload: { msg: 'too big' } });
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.type === 'HB') return this.send(ws, { type: 'HBA' });
    /* كل جهاز بيبلّغ كل دقيقة بكمية الصوت والصورة اللي استقبلها من Cloudflare */
    if (m.type === 'USE') { const b = Math.max(0, Math.min(2e9, +m.b || 0)); if (b) { const k = 'use:' + month(); this.state.storage.get(k).then(v => this.state.storage.put(k, (v || 0) + b)).catch(() => {}); } return; }
    const a = ws.deserializeAttachment() || {}, to = String(m.dst || '');
    /* رسالة لكل اللي في الغرفة (ماعدا المرسل) */
    if (m.type === 'RB') {
      if (!a.id || !a.room) return;
      const s = JSON.stringify({ type: 'RB', src: a.id, payload: m.payload });
      for (const x of this.state.getWebSockets('r:' + a.room)) if (x !== ws && x.readyState === 1) this.send(x, s);
      return;
    }
    if (!a.id || !ID_RE.test(to)) return;
    const t = this.sockets(to);
    if (!t.length) {
      /* الجهاز فاصل لحظة (في مهلة السماح): بنحتفظ بالرسالة لحد ما يرجع، بدل ما نقول «مش موجود» */
      const h = this.held && this.held[to];
      if (h && Date.now() - h.at < GRACE) { m.src = a.id; delete m.dst; if (h.q.length < 400) h.q.push(JSON.stringify(m)); return; }
      return this.send(ws, { type: 'EXPIRE', src: to, payload: { cid: m.payload && m.payload.cid } });
    }
    /* بنفتكر مين بيكلم مين، عشان لو جهاز فصل نقول للتانيين على طول (بدل ما يستنوا) */
    if (!a.peers.includes(to)) { a.peers.push(to); if (a.peers.length > 200) a.peers.shift(); ws.serializeAttachment(a); }
    m.src = a.id; delete m.dst;
    const s = JSON.stringify(m);
    for (const x of t) {
      const b = x.deserializeAttachment() || {};
      if (b.peers && !b.peers.includes(a.id)) { b.peers.push(a.id); if (b.peers.length > 200) b.peers.shift(); x.serializeAttachment(b); }
      this.send(x, s);
    }
  }

  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    const a = ws.deserializeAttachment() || {};
    if (!a.id) return;
    /* لو نفس الاسم رجع باتصال جديد (أو اتبدل) مانقولش إنه مشي */
    if (this.sockets(a.id).some(s => s !== ws)) return;
    /* مهلة سماح: لو النت فصل لحظة ورجع خلال ثواني، محدش يحس — «مشي» بيتبعت بس لو ماارجعش */
    this.held = this.held || {};
    this.held[a.id] = { at: Date.now(), q: [] };
    try {
      await this.state.storage.put('lv:' + a.id, { peers: a.peers || [], at: Date.now() });
      const al = await this.state.storage.getAlarm(); if (!al) await this.state.storage.setAlarm(Date.now() + GRACE + 500);
    } catch (e) {}
  }
  async alarm() {
    const L = await this.state.storage.list({ prefix: 'lv:' }); let next = 0;
    for (const [k, v] of L) {
      const id = k.slice(3);
      if (this.sockets(id).length) { await this.state.storage.delete(k); continue; }
      if (Date.now() - v.at < GRACE) { next = next ? Math.min(next, v.at + GRACE) : v.at + GRACE; continue; }
      await this.state.storage.delete(k); if (this.held) delete this.held[id];
      for (const p of v.peers || []) for (const x of this.sockets(p)) this.send(x, { type: 'LEAVE', src: id });
    }
    if (next) await this.state.storage.setAlarm(next + 300);
  }
}
