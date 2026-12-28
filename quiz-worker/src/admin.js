/* ===== لوحة المعلم: الحماية + البيانات =====
   اللوحة على لينك لوحدها (/adm/…) ومحمية بكلمة سر. مفيش أي بيانات طلبة من غير جلسة
   صحيحة، والكلمة نفسها متخزنة كبصمة SHA-256 في تخزين السجل — مش في الكود ولا في المستودع.
   أول مرة: اللوحة بتطلب من المستر يختار كلمة السر بنفسه، وبعد كده مفيش حد يقدر يغيرها
   من غير الكلمة القديمة. */

import { sha256 } from './licenses.js';
import { BANKS, ensureBanks } from './quiz-data.js';
import { subjectOf, subjectLabel, subjectOrder, bankLabel, publicStats } from './registry.js';

export const ADMIN_PATH = '/adm/k7q2m9xz';
const COOKIE = 'qfadm';
const SES_MS = 7 * 24 * 3600e3;
const MIN_PASS = 6;

let SES_KEY = '';

/* حد بسيط لمحاولات الدخول: ١٥ محاولة كل ١٠ دقايق من نفس الآي بي */
const TRIES = new Map();
function slow(key, now, max, win) {
  const a = (TRIES.get(key) || []).filter(t => now - t < win);
  if (a.length >= max) { TRIES.set(key, a); return true }
  a.push(now); TRIES.set(key, a);
  if (TRIES.size > 2000) TRIES.clear();
  return false;
}
const ipOf = req => req.headers.get('CF-Connecting-IP') || 'x';

function json(o, s) {
  return new Response(JSON.stringify(o), {
    status: s || 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  });
}

async function reg(env, path, body) {
  try {
    const id = env.REGISTRY.idFromName('v1');
    const r = await env.REGISTRY.get(id).fetch('https://reg' + path,
      body === undefined ? { method: 'GET' } : { method: 'POST', body: JSON.stringify(body) });
    return await r.json();
  } catch (e) { return {} }
}

async function secret(env) {
  if (SES_KEY) return SES_KEY;
  const j = await reg(env, '/secret');
  SES_KEY = String(j.k || '');
  return SES_KEY;
}

function bytes(h) {
  const a = new Uint8Array(h.length / 2);
  for (let i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16) || 0;
  return a;
}

async function hmac(keyHex, msg) {
  const k = await crypto.subtle.importKey('raw', bytes(keyHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const passHash = p => sha256('qf|' + String(p || '') + '|' + ADMIN_PATH);

/* كلمة التأكيد اللي لازم تتكتب قبل التصفير. بنقبل «تأكيد» بأي شكل للهمزة، وبالإنجليزي كمان */
function normWord(t) {
  return String(t || '').trim().toLowerCase()
    .replace(/[\u0640\u064B-\u0652]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627');
}
const RESET_WORDS = ['\u062a\u0627\u0643\u064a\u062f', 'confirm'];

function cookieOf(req, name) {
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

async function authed(req, env) {
  const v = cookieOf(req, COOKIE);
  const dot = v.indexOf('.');
  if (dot < 1) return false;
  const exp = +v.slice(0, dot);
  if (!exp || exp < Date.now()) return false;
  const sig = await hmac(await secret(env), 'adm|' + exp);
  return sig === v.slice(dot + 1);
}

async function cookie(env, req) {
  const exp = Date.now() + SES_MS;
  const sig = await hmac(await secret(env), 'adm|' + exp);
  return COOKIE + '=' + encodeURIComponent(exp + '.' + sig) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(SES_MS / 1000) + '; Secure';
}

const MODE_LABEL = { solo: 'فردي', same: 'على نفس الشاشة', online: 'أونلاين' };
const PAGE_LABEL = { football: 'كورة', kitchen: 'مطبخ' };

/* جلسة لعب واحدة (من نبض الصفحة): الوضع، الأسماء، البنك، التقدّم، النتيجة، ووقت البدء */
function sessionView(x, now) {
  const mode = String(x.mode || 'solo');
  return {
    sid: x.sid,
    page: x.page || 'football',
    pageLabel: PAGE_LABEL[x.page] || PAGE_LABEL.football,
    mode,
    modeLabel: MODE_LABEL[mode] || MODE_LABEL.solo,
    names: x.names || ['', ''],
    bank: x.bank || '',
    bankLabel: bankLabel(x.bank, BANKS),
    q: x.q || '',
    score: x.score || [0, 0],
    started: x.started || now,
    seenAt: x.seenAt || now,
    elapsedMs: Math.max(0, now - (x.started || now)),
    lastBeatMs: Math.max(0, now - (x.seenAt || now))
  };
}

function roomView(r, now) {
  const subj = subjectOf(r.bank);
  return {
    code: r.code,
    status: r.status,
    players: r.players,
    score: r.score,
    bank: r.bank,
    bankLabel: bankLabel(r.bank, BANKS),
    subject: subj,
    subjectLabel: subjectLabel(subj),
    goalsTo: r.goalsTo,
    timeLeft: r.timeLeft,
    created: r.created,
    seenAt: r.seenAt,
    elapsedMs: Math.max(0, now - (r.created || now))
  };
}

/* كل الأرقام اللي اللوحة بتعرضها بتتقرا من السجل: مفيش أي حاجة بتتحسب في المتصفح */
async function stats(env) {
  const now = Date.now();
  const j = await reg(env, '/live');
  await ensureBanks(env);
  const rooms = (j.rooms || []).map(r => roomView(r, now));
  const s = j.stats || publicStats({ days: {} }, now);
  /* ترتيب المواد: ماث / عربي / دراسات / تانية، وبعدهم النسبة */
  const subj = subjectOrder().map(k => ({
    key: k, label: subjectLabel(k),
    today: (s.today && s.today.subj && s.today.subj[k]) || 0,
    total: (s.total && s.total.subj && s.total.subj[k]) || 0
  }));
  const banks = Object.keys(s.banks || {}).map(k => ({
    bank: k, label: bankLabel(k, BANKS), subject: subjectOf(k), plays: s.banks[k]
  })).sort((a, b) => b.plays - a.plays);
  const sessions = (j.sessions || []).map(x => sessionView(x, now));
  const playing = rooms.filter(r => r.status === 'playing' || r.status === 'paused').length + sessions.length;
  return { ok: true, now, rooms, sessions, playing, waiting: rooms.length - playing, subj, banks, stats: s };
}

export async function handleAdmin(req, env, url, origin) {
  const p = url.pathname;
  if (p.indexOf('/q/admin/') !== 0) return null;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });

  if (p === '/q/admin/state' && req.method === 'GET') {
    const a = await authed(req, env);
    const st = await reg(env, '/admin');
    return json({ ok: true, setup: !st.h, authed: a });
  }

  if (p === '/q/admin/setup' && req.method === 'POST') {
    if (slow('s:' + ipOf(req), Date.now(), 15, 600000)) return json({ ok: false, e: 'slow' }, 429);
    let b = {}; try { b = await req.json() } catch (e) {}
    const pass = String(b.p || '');
    if (pass.length < MIN_PASS) return json({ ok: false, e: 'short' }, 400);
    const st = await reg(env, '/admin');
    if (st.h) return json({ ok: false, e: 'taken' }, 409);
    const r = await reg(env, '/admin', { h: await passHash(pass) });
    if (!r.ok) return json({ ok: false, e: r.e || 'fail' }, 409);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': await cookie(env, req) }
    });
  }

  if (p === '/q/admin/login' && req.method === 'POST') {
    if (slow('l:' + ipOf(req), Date.now(), 15, 600000)) return json({ ok: false, e: 'slow' }, 429);
    let b = {}; try { b = await req.json() } catch (e) {}
    const st = await reg(env, '/admin');
    if (!st.h) return json({ ok: false, e: 'setup' }, 409);
    if ((await passHash(b.p)) !== st.h) return json({ ok: false, e: 'auth' }, 403);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': await cookie(env, req) }
    });
  }

  if (p === '/q/admin/logout' && req.method === 'POST') {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure' }
    });
  }

  if (p === '/q/admin/pass' && req.method === 'POST') {
    if (!(await authed(req, env))) return json({ ok: false, e: 'auth' }, 401);
    let b = {}; try { b = await req.json() } catch (e) {}
    const np = String(b.p1 || '');
    if (np.length < MIN_PASS) return json({ ok: false, e: 'short' }, 400);
    const st = await reg(env, '/admin');
    if ((await passHash(b.p0)) !== st.h) return json({ ok: false, e: 'auth' }, 403);
    const r = await reg(env, '/admin/set', { old: st.h, h: await passHash(np) });
    if (!r.ok) return json({ ok: false, e: r.e || 'fail' }, 409);
    return json({ ok: true });
  }

  /* تصفير العدادات: محمي بجلسة اللوحة + كلمة تأكيد مكتوبة. الأرقام القديمة بتتحفظ على الخادم */
  if (p === '/q/admin/reset' && req.method === 'POST') {
    if (!(await authed(req, env))) return json({ ok: false, e: 'auth' }, 401);
    if (slow('r:' + ipOf(req), Date.now(), 10, 600000)) return json({ ok: false, e: 'slow' }, 429);
    let b = {}; try { b = await req.json() } catch (e) {}
    if (RESET_WORDS.indexOf(normWord(b.c)) < 0) return json({ ok: false, e: 'confirm' }, 400);
    const r = await reg(env, '/reset', {});
    if (!r.ok) return json({ ok: false, e: r.e || 'fail' }, 409);
    return json({ ok: true, reset: r.reset });
  }

  /* مشاهدة ماتش شغال: قراءة بس، ومحمية بجلسة اللوحة */
  if (p === '/q/admin/watch' && req.method === 'GET') {
    if (!(await authed(req, env))) return json({ ok: false, e: 'auth' }, 401);
    const code = String(url.searchParams.get('code') || '').toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{5}$/.test(code)) return json({ ok: false, e: 'code' }, 400);
    try {
      const r = await env.QUIZ.get(env.QUIZ.idFromName(code)).fetch('https://room/watch');
      const j = await r.json().catch(() => ({ ok: false, e: 'noroom' }));
      return json(j, r.status);
    } catch (e) { return json({ ok: false, e: 'noroom' }, 404) }
  }

  if (p === '/q/admin/stats' && req.method === 'GET') {
    if (!(await authed(req, env))) return json({ ok: false, e: 'auth' }, 401);
    return json(await stats(env));
  }

  return json({ ok: false, e: 'notfound' }, 404);
}

/* الصفحة نفسها بتتقدّم من ملف ثابت، ومفيش لينك ليها من أي مكان في اللعبة */
export async function adminShell(env, req) {
  const r = await env.ASSETS.fetch(new Request(new URL('/adm.html', req.url).toString(), { method: 'GET', headers: req.headers }));
  if (!r.ok) return new Response('Not found', { status: 404 });
  const h = new Headers(r.headers);
  h.set('Content-Type', 'text/html; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
  return new Response(r.body, { status: 200, headers: h });
}
