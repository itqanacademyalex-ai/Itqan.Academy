/* ===== العلامة المخفية لكل معلّم (watermark) =====
   العلامة سلسلة حروف صفرية العرض: مش باينة في الشاشة ولا في العرض العادي للنص،
   لكنها موجودة في مصدر الصفحة وفي نسخة البنوك المحفوظة على الجهاز. اللي ينسخ نسخة
   ويبيعها، العلامة بتروح معاه، وإحنا نقراها ونعرف مين صاحب النسخة.
   الرمز = معرّف المعلّم بالنظام الست عشري + ٤ حروف تحقّق، وكل خانة ست عشرية بتتحوّل
   لحرفين من أربعة حروف صفرية العرض. مفيش أي أثر بصري ومفيش أي شغل على المعالج. */

const Z = ['\u200B', '\u200C', '\u200D', '\u2060'];   /* أربع حروف صفرية العرض = نظام أربعي */
const S = '\u2063';                                    /* فاصل غير مرئي قبل العلامة وبعدها */

function toHex(s) {
  let o = '';
  for (const ch of String(s)) o += ch.codePointAt(0).toString(16).padStart(4, '0');
  return o;
}
function fromHex(h) {
  let o = '';
  for (let i = 0; i + 3 < h.length; i += 4) {
    const c = parseInt(h.slice(i, i + 4), 16);
    if (!isFinite(c) || c <= 0 || c > 0x10ffff) return '';
    o += String.fromCodePoint(c);
  }
  return o;
}
function chk(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h >>> 16).toString(16).padStart(4, '0');
}

export function wmMark(id) {
  const body = toHex(id) + chk('qf|' + id);
  let out = S;
  for (const d of body) { const v = parseInt(d, 16); out += Z[(v >> 2) & 3] + Z[v & 3]; }
  return out + S;
}

export function wmRead(text) {
  const s = String(text || '');
  const a = s.indexOf(S);
  if (a < 0) return null;
  const b = s.indexOf(S, a + 1);
  if (b < 0) return null;
  const body = s.slice(a + 1, b);
  let hex = '';
  for (let i = 0; i + 1 < body.length; i += 2) {
    const h = Z.indexOf(body[i]), l = Z.indexOf(body[i + 1]);
    if (h < 0 || l < 0) return null;
    hex += ((h << 2) | l).toString(16);
  }
  if (hex.length < 8 || (hex.length - 4) % 4 !== 0) return null;
  const id = fromHex(hex.slice(0, hex.length - 4));
  if (!id) return null;
  return { id, ok: chk('qf|' + id) === hex.slice(hex.length - 4) };
}

/* أي علامة في نص: بترجّع أول علامة سليمة */
export function wmFind(text) {
  const s = String(text || '');
  let i = 0;
  while ((i = s.indexOf(S, i)) >= 0) {
    const j = s.indexOf(S, i + 1);
    if (j < 0) break;
    const r = wmRead(s.slice(i, j + 1));
    if (r && r.ok) return r;
    i = j + 1;
  }
  return null;
}
