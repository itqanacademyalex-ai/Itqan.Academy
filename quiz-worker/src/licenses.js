/* ===== أكواد المعلّمين (ترخيص + علامة مخفية) =====
   المستودع ده عام، فمفيش فيه ولا كود ولا اسم مشتري: بس بصمة SHA-256 للكود ومعرّف قصير.
   الكود نفسه بيتبعت للمعلّم اللي اشترى، وهو اللي بيدخل في اللينك اللي بيوزّعه على طلابه.
   المعرّف هو اللي بيتحوّل لعلامة مخفية في الصفحة، فنسخة مسرّبة بترجّع للمعلّم صاحبها
   من غير ما نكتب أسماء حد في مكان عام. */

export const LICENSES = [
  /* id = المعرّف اللي بيظهر لما نقرا العلامة · h = sha256(KODE) */
  { id: 'T01', h: 'e3b5ea3bacf5c990c587953c6606031499ecb72228172c047e39df3b96fb0048' }
];

export async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s || '')));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* الكود الصح بيرجّع المعرّف، وأي حاجة تانية بترجّع '' */
export async function codeId(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6,16}$/.test(c)) return '';
  const h = await sha256(c);
  for (const l of LICENSES) if (l.h === h) return l.id;
  return '';
}

/* بصمة كود رفع البنوك. الكود نفسه مش في المستودع: بيتحفظ للمالك في الـvault. */
export const SEED_HASH = '8d8296c8fa159ad7510e15e9faeecc294a31d4f29776058af1ce03178aebce3e';

/* معرّف من غير ترخيص: الصفحة العادية اللي من غير كود */
export const ANON = 'T00';
