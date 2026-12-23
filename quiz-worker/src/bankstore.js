/* ===== مخزن بنوك الأسئلة (Durable Object) =====
   مكان واحد بس فيه البنوك: مفيش نسخة منها في المستودع ولا في الصفحة.
   القراءة للسيرفر وللصفحة اللي عليها كود معلّم صحيح، والكتابة بكود الرفع بس. */

import { SEED_HASH } from './licenses.js';

const CHUNK = 30000;              /* بالحروف، والصف الواحد بيبقى أقل من حد التخزين بمساحة */

const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s || '')));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class BankStore {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === '/get') {
      const meta = await this.state.storage.get('meta');
      if (!meta || !meta.n) return json({ ok: false, e: 'empty' }, 404);
      let s = '';
      for (let i = 0; i < meta.n; i++) s += (await this.state.storage.get('c' + i)) || '';
      return new Response('{"ok":true,"v":' + (+meta.v || 0) + ',"banks":' + s + '}',
        { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    if (url.pathname === '/put') {
      if (req.method !== 'POST') return json({ ok: false, e: 'method' }, 405);
      const seed = req.headers.get('x-seed') || '';
      const want = (this.env && this.env.BANK_SEED_HASH) || SEED_HASH;
      if (!want || (await sha(seed)) !== want) return json({ ok: false, e: 'auth' }, 403);
      let body = null;
      try { body = await req.json(); } catch (e) { return json({ ok: false, e: 'json' }, 400); }
      const banks = body && body.banks;
      if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return json({ ok: false, e: 'banks' }, 400);
      let str = '';
      try { str = JSON.stringify(banks); } catch (e) { return json({ ok: false, e: 'banks' }, 400); }
      if (str.length < 2 || str.length > 4000000) return json({ ok: false, e: 'size' }, 413);
      const n = Math.ceil(str.length / CHUNK);
      const prev = (await this.state.storage.get('meta')) || { n: 0 };
      const v = Date.now();
      await this.state.storage.put('meta', { v, n, bytes: str.length, at: new Date().toISOString() });
      for (let i = 0; i < n; i++) await this.state.storage.put('c' + i, str.slice(i * CHUNK, (i + 1) * CHUNK));
      for (let i = n; i < (prev.n || 0); i++) await this.state.storage.delete('c' + i);
      return json({ ok: true, v, n, bytes: str.length });
    }

    return json({ ok: false, e: 'notfound' }, 404);
  }
}
