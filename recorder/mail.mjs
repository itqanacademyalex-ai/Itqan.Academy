/* The "lesson ended without closing" email (state 3).
 *
 * State 1 (red button) is the page's own email: "الحصة اتقفلت". The recorder must not
 * duplicate it. State 2 (refresh, back within 3 min) sends nothing. This module is only
 * for state 3: the teacher never came back, so nobody is left to send it and the
 * recorder does.
 *
 * Two channels, the same two the page uses, in the same order:
 *   1. the recording Apps Script  {a:'mail', k, sub, msg}
 *   2. EmailJS directly (public key + template already shipped in index.html)
 */
const EMAILJS = { service: 'service_vy75i8g', template: 'template_aro2n43', key: '-1tdu7CnVQ_bg0uRY', to: 'itqanacademy.alex@gmail.com' };

async function postJson(url, body, timeoutMs = 20000, headers = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ac.signal, redirect: 'follow' });
    const txt = await r.text();
    let j = null;
    try { j = JSON.parse(txt); } catch (e) { j = { ok: r.ok, raw: txt.slice(0, 120) }; }
    return { status: r.status, json: j };
  } finally { clearTimeout(t); }
}

export async function sendEndedEmail({ reg, recKey, subject, message, log = () => {} }) {
  if (reg) {
    try {
      const r = await postJson(reg, { a: 'mail', k: recKey || '', sub: subject, msg: message }, 25000, { 'Content-Type': 'text/plain;charset=utf-8' });
      if (r.json && r.json.ok) { log('ended email sent through the Apps Script'); return { ok: true, via: 'apps-script' }; }
      log('Apps Script mail said: ' + JSON.stringify(r.json).slice(0, 120));
    } catch (e) { log('Apps Script mail failed: ' + e.message); }
  }
  try {
    const r = await postJson('https://api.emailjs.com/api/v1.0/email/send', {
      service_id: EMAILJS.service, template_id: EMAILJS.template, user_id: EMAILJS.key,
      template_params: { to_email: EMAILJS.to, subject, message, room: '' }
    });
    if (r.status >= 200 && r.status < 300) { log('ended email sent through EmailJS'); return { ok: true, via: 'emailjs' }; }
    log('EmailJS said: ' + r.status + ' ' + JSON.stringify(r.json).slice(0, 120));
  } catch (e) { log('EmailJS failed: ' + e.message); }
  return { ok: false, via: '' };
}

export function endedMessage({ room, teacher, group, startIso, endIso, minutes, uploaded, driveUrl, fileNote }) {
  const f = (s) => new Date(s).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' });
  return [
    'الحصة انتهت من غير إغلاق — صفحة المعلم خرجت ومجتش خلف بعد ٣ دقايق، فالتسجيل وقف واترفع لوحده.',
    '',
    'الغرفة: ' + room + (group ? ' — ' + group : ''),
    'المعلم: ' + (teacher || 'غير معروف'),
    'بدأت: ' + f(startIso),
    'انتهت: ' + f(endIso),
    'المدة: ' + minutes + ' دقيقة',
    'الفيديو: ' + (uploaded ? 'اترفع على Drive' + (driveUrl ? ' — ' + driveUrl : '') : 'ما اترفعش (' + (fileNote || 'سبب غير معروف') + ')'),
    '',
    'التسجيل ده اتعمل على السيرفر (GitHub Actions)، مش على جهاز المعلم.'
  ].join('\n');
}
