/* ===== تحدي المطبخ: غرفة أونلاين (ترحيل بسيط) =====
   الكائن ده مش بيحكم في اللعبة: هو بس بيوصّل جهازين ببعض.
   اللي عمل الغرفة (المضيف) هو اللي بيدير الأسئلة والمكوّنات، واللاعب التاني بيبعت إجاباته،
   والكائن بيوصّل الرسائل بينهم ويقول مين متصل.
   مستقل تمامًا عن غرفة كرة القدم: مفيش أي حالة لعب متخزنة هنا، ومفيش أي تعديل على لعبة الكورة. */

const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;
const KEEP_MS = 10 * 60 * 1000;        /* غرفة فاضية بتتشال بعد ١٠ دقايق */

const json = (o, s) => new Response(JSON.stringify(o), {
  status: s || 200,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

export class KitchenRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.meta = null;
    this.socks = [null, null];
    this.state.blockConcurrencyWhile(async () => {
      this.meta = (await this.state.storage.get('meta')) || null;
    });
  }

  async load() {
    if (!this.meta) this.meta = (await this.state.storage.get('meta')) || null;
  }

  online() {
    let n = 0;
    for (const s of this.socks) if (s) n++;
    return n;
  }

  send(seat, o) {
    const s = this.socks[seat];
    if (!s) return;
    try { s.ws.send(JSON.stringify(o)); } catch (e) {}
  }

  async drop() {
    this.meta = null;
    this.socks = [null, null];
    try { await this.state.storage.deleteAll(); } catch (e) {}
  }

  async fetch(req) {
    const url = new URL(req.url);
    await this.load();

    /* إنشاء غرفة: الكود بيتحط مرة واحدة بس */
    if (url.pathname === '/init') {
      let b = {};
      try { b = await req.json(); } catch (e) {}
      const code = String(b.code || '').toUpperCase();
      if (!CODE_RE.test(code)) return json({ ok: false, e: 'code' }, 400);
      if (this.meta && this.meta.code) return json({ ok: false, e: 'taken' }, 409);
      this.meta = { code, created: Date.now() };
      await this.state.storage.put('meta', this.meta);
      return json({ ok: true, code });
    }

    /* الغرفة موجودة؟ (بتتنادى قبل ما الجهاز يفتح الغرفة على الشاشة) */
    if (url.pathname === '/peek') {
      if (!this.meta || !this.meta.code) return json({ ok: false, e: 'noroom' }, 404);
      const n = this.online();
      return json({ ok: true, code: this.meta.code, created: this.meta.created, online: n, full: n >= 2 });
    }

    /* سوكيت اللعبة: مقعدين بس */
    /* the worker forwards the original request, so the path arrives as /q/k/ws */
    if (url.pathname === '/ws' || /\/ws$/.test(url.pathname)) {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, e: 'ws' }, 426);
      if (!this.meta || !this.meta.code) return json({ ok: false, e: 'noroom' }, 404);
      /* المقعد بيتحدد بالدور مش بترتيب الاتصال: المضيف مقعد ٠ واللاعب التاني مقعد ١.
         كده لو المضيف عمل تحديث للصفحة بيرجع لمقعده، واللاعب ما بياخدش مكانه بالغلط. */
      const role = String(url.searchParams.get('role') || '').toLowerCase();
      const seat = role === 'h' ? 0 : 1;
      if (this.socks[seat]) { try { this.socks[seat].ws.close() } catch (e) {} this.socks[seat] = null; }

      const pair = new WebSocketPair();
      const ws = pair[1];
      ws.accept();
      this.socks[seat] = { ws, seat };

      try { ws.send(JSON.stringify({ t: 'seat', seat, other: !!this.socks[1 - seat] })) } catch (e) {}
      this.send(1 - seat, { t: 'peer', connected: true });

      ws.addEventListener('message', (ev) => {
        let m = null;
        try { m = JSON.parse(ev.data) } catch (e) { return }
        if (!m || typeof m !== 'object') return;
        /* كل حاجة بتتبعت للتاني بس، والسيرفر مش بيقرا محتواها */
        this.send(1 - seat, { t: 'm', seat, d: m });
      });

      const gone = async () => {
        if (this.socks[seat] && this.socks[seat].ws === ws) this.socks[seat] = null;
        this.send(1 - seat, { t: 'peer', connected: false });
        if (this.online() === 0) {
          try { await this.state.storage.setAlarm(Date.now() + KEEP_MS) } catch (e) {}
        }
      };
      ws.addEventListener('close', gone);
      ws.addEventListener('error', gone);

      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    return json({ ok: false, e: 'notfound' }, 404);
  }

  async alarm() {
    if (this.online() > 0) return;
    await this.drop();
  }
}
