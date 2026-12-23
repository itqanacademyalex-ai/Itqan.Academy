/* ===== اتصال المباراة الأونلاين =====
   مسؤول عن: إنشاء غرفة / الدخول بكود / إعادة الاتصال / نبض الحياة.
   كل الحكم على الخادم؛ هنا بنبعت طلبات وبنستقبل الحالة بس. */

const DEFAULT_PROD = 'https://itqan-quiz.itqanacademy-alex.workers.dev';
export function serverURL() {
  const h = location.hostname;
  /* صفحة التطوير المحلية (خادم ملفات على 8765) بتكلّم خادم الاختبار على 8787 */
  if (h === 'localhost' || h === '127.0.0.1') {
    return location.port === '8765' ? 'http://' + h + ':8787' : location.origin;
  }
  /* لو الصفحة والخدمة على نفس الأصل (النسخة المستضافة على الخدمة) */
  if (/\.workers\.dev$/.test(h) || h === 'quiz.itqan.academy') return location.origin;
  /* الموقع الرسمي على GitHub Pages: الخدمة المخصّصة للألعاب */
  return 'https://itqan-quiz.itqanacademy-alex.workers.dev';
}

export class Net {
  constructor(o) {
    this.base = o.server || serverURL();
    this.onState = o.onState || function () {};
    this.onSeat = o.onSeat || function () {};
    this.onStatus = o.onStatus || function () {};
    this.onError = o.onError || function () {};
    this.ws = null;
    this.code = '';
    this.name = '';
    this.token = '';
    this.seat = -1;
    this.tries = 0;
    this.closedByUs = false;
    this.hb = 0;
  }

  async create(cfg) {
    const r = await fetch(this.base + '/q/new', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg || {}), cache: 'no-store'
    });
    const j = await r.json().catch(() => ({}));
    if (!j || !j.ok) throw new Error(j && j.e || 'create');
    return j.code;
  }

  /* كود الغرفة بيتأكد من الخادم قبل ما أي غرفة تفتح على الشاشة.
     ده الطلب الوحيد الزيادة في الفتحة: مفيش أي حاجة بتتبعت جوه اللعب. */
  async check(code) {
    const c = String(code || '').toUpperCase();
    /* سقف للانتظار: شبكة بطيئة أو الخدمة واقعة ما تعلّقش الشاشة على "بنتأكد من الكود" */
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(this.base + '/q/room?code=' + encodeURIComponent(c), { cache: 'no-store', signal: ctl.signal });
      const j = await r.json().catch(() => ({}));
      return !!(j && j.ok);
    } finally { clearTimeout(tm) }
  }

  open(code, name) {
    this.code = String(code || '').toUpperCase();
    this.name = name || '';
    this.closedByUs = false;
    this.token = '';
    try { this.token = localStorage.getItem('itqan_qz_' + this.code) || ''; } catch (e) {}
    this.connect();
  }

  connect() {
    this.close(true);
    const url = this.base.replace(/^http/, 'ws') + '/q/ws?code=' + encodeURIComponent(this.code);
    let ws;
    try { ws = new WebSocket(url); } catch (e) { this.onStatus('offline'); return; }
    this.ws = ws;
    let opened = false;
    this.onStatus(this.tries ? 'retry' : 'connect');
    ws.onopen = () => {
      opened = true;
      this.tries = 0;
      this.onStatus('open');
      this.send({ t: 'join', name: this.name, token: this.token });
      clearInterval(this.hb);
      this.hb = setInterval(() => this.send({ t: 'ping' }), 4000);
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === 'seat') {
        this.seat = m.seat; this.token = m.token;
        try { localStorage.setItem('itqan_qz_' + this.code, m.token); localStorage.setItem('itqan_qz_name_' + this.code, this.name || ''); } catch (err) {}
        this.onSeat(m.seat, m.token);
      } else if (m.t === 's') {
        this.onState(m.s, m.ev || []);
      } else if (m.t === 'err') {
        this.onError(m.e);
      }
    };
    ws.onclose = () => {
      clearInterval(this.hb);
      if (this.closedByUs) return;
      /* اتصال ما فتحش خالص: الكود غلط أو الغرفة اتقفلت — مش مشكلة نت */
      if (!opened && this.tries >= 1) { this.closedByUs = true; this.onStatus('lost'); this.onError('noroom'); return; }
      if (this.tries < 6) {
        this.tries++;
        this.onStatus('retry');
        setTimeout(() => { if (!this.closedByUs) this.connect(); }, Math.min(8000, 700 * this.tries));
      } else this.onStatus('lost');
    };
    ws.onerror = () => {};
  }

  send(o) {
    if (this.ws && this.ws.readyState === 1) { try { this.ws.send(JSON.stringify(o)); return true; } catch (e) {} }
    return false;
  }

  close(soft) {
    clearInterval(this.hb);
    if (!soft) this.closedByUs = true;
    if (this.ws) { try { this.ws.onclose = null; this.ws.close(); } catch (e) {} this.ws = null; }
  }

  quit() {
    this.send({ t: 'leave' });
    this.closedByUs = true;
    this.close();
    this.seat = -1;
    this.code = '';
  }
}
