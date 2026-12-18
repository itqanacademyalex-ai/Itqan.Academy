/* ===== اللغة / Language layer =====
   One switch for the whole interface. Static text in index.html carries data-i18n keys,
   dynamic text in game.js calls L(en, ar). Nothing here touches questions or answers:
   the banks stay in their own language.
   The document keeps direction:ltr so the pitch and the panels do not mirror; Arabic
   text is ordered by unicode-bidi:plaintext on the text elements themselves. */

const KEY = 'qf_lang';
let lang = 'en';
try { const v = localStorage.getItem(KEY); if (v === 'ar') lang = 'ar'; } catch (e) {}

export const LANGS = ['en', 'ar'];
export function getLang() { return lang; }
/* L(en, ar): the one helper every dynamic string goes through. */
export function L(en, ar) { return lang === 'ar' ? ar : en; }
/* pickL([[en, ar], ...]) for commentary pools. */
export function pickL(list) { const p = list[Math.floor(Math.random() * list.length)]; return L(p[0], p[1]); }

const DICT = {
  /* menu */
  menu_desc: {
    en: 'One player against the computer, two students on one screen, or <b>online</b>: each student on their own device with a room code. Answer first to win the ball. Keep answering correctly to pass up the pitch, then <b>swipe fast</b> toward the goal to shoot! The other player (or the computer) is the goalkeeper. You can also load your own questions from a PDF.<br>Keyboard: Blue A S D F · Red J K L ; &nbsp;|&nbsp; Shoot: swipe in your half (or press your keys) &nbsp;|&nbsp; Keeper: hold ◀ ▶ (or your 1st / 3rd key)',
    ar: 'لاعب ضد الكمبيوتر، أو طالبين على شاشة واحدة، أو <b>أونلاين</b>: كل طالب على جهازه بكود غرفة. أول واحد يجاوب ياخد الكورة. كمّل إجابات صح تطلع بالكورة لحد ما توصل، وبعدين <b>اسحب بسرعة</b> ناحية المرمى عشان تسدد! اللاعب التاني (أو الكمبيوتر) هو الحارس. وتقدر كمان تحمّل أسئلتك من ملف PDF.<br>الكيبورد: الأزرق A S D F · الأحمر J K L ; &nbsp;|&nbsp; التسديد: اسحب في نصك (أو دوس مفاتيحك) &nbsp;|&nbsp; الحارس: امسك ◀ ▶ (أو أول وتالت مفتاح)'
  },
  mode: { en: 'Mode', ar: 'الوضع' },
  m2: { en: '2 Players', ar: 'لاعبين' },
  m1: { en: '1 Player (vs computer)', ar: 'لاعب ضد الكمبيوتر' },
  monline: { en: 'Online — 2 devices', ar: 'أونلاين — جهازين' },
  comp: { en: 'Computer', ar: 'الكمبيوتر' },
  easy: { en: 'Easy', ar: 'سهل' },
  medium: { en: 'Medium', ar: 'متوسط' },
  hard: { en: 'Hard', ar: 'صعب' },
  blue: { en: 'Blue', ar: 'الأزرق' },
  red: { en: 'Red', ar: 'الأحمر' },
  questions: { en: 'Questions', ar: 'الأسئلة' },
  firstto: { en: 'First to', ar: 'الأول لـ' },
  g2: { en: '2 goals', ar: 'هدفين' },
  g3: { en: '3 goals', ar: '٣ أهداف' },
  g5: { en: '5 goals', ar: '٥ أهداف' },
  time: { en: 'Time', ar: 'الوقت' },
  t2: { en: '2 min', ar: 'دقيقتين' },
  t4: { en: '4 min', ar: '٤ دقايق' },
  t6: { en: '6 min', ar: '٦ دقايق' },
  voice: { en: 'Voice commentary', ar: 'تعليق صوتي' },
  quality: { en: 'Quality', ar: 'الجودة' },
  qauto: { en: 'Auto', ar: 'تلقائي' },
  qlow: { en: 'Low', ar: 'منخفض' },
  qmed: { en: 'Medium', ar: 'متوسط' },
  qhigh: { en: 'High', ar: 'عالي' },
  topic_mix: { en: 'Mixed', ar: 'منوّع' },
  topic_mul: { en: 'Multiplication', ar: 'ضرب' },
  topic_add: { en: 'Add & Subtract', ar: 'جمع وطرح' },
  topic_div: { en: 'Division', ar: 'قسمة' },
  topic_frac: { en: 'Fractions', ar: 'كسور' },
  topic_gcf: { en: 'GCF', ar: 'عامل مشترك' },
  topic_lcm: { en: 'LCM', ar: 'مضاعف مشترك' },
  topic_pct: { en: 'Percentages', ar: 'نسبة مئوية' },
  topic_pdf: { en: 'My questions (PDF)', ar: 'أسئلتي (PDF)' },
  yourqs: { en: '📄 Your questions', ar: '📄 أسئلتك' },
  sample: { en: 'Sample format', ar: 'شكل الملف' },
  start: { en: 'Start match', ar: 'ابدأ الماتش' },
  /* sample modal */
  smptitle: { en: 'Questions file format', ar: 'شكل ملف الأسئلة' },
  smpmc: { en: 'Multiple choice — one option per line, then the answer letter', ar: 'اختيار من متعدد — كل اختيار في سطر، وبعده حرف الإجابة' },
  smpoa: { en: 'Open answer — the game builds the four choices itself', ar: 'إجابة مفتوحة — اللعبة بتعمل الاختيارات الأربعة لوحدها' },
  smpp: {
    en: 'Every question starts with its number and a dot. Options are always A) B) C) D), one per line, never on the same line as the question. A .txt or .csv with this layout works too.',
    ar: 'كل سؤال يبدأ برقم ونقطة. الاختيارات دايماً A) B) C) D)، كل واحد في سطر، ومش على نفس سطر السؤال. ملف .txt أو .csv بنفس الشكل شغال برضه.'
  },
  close: { en: 'Close', ar: 'قفل' },
  /* pause */
  paused: { en: 'Paused', ar: 'متوقف' },
  resume: { en: 'Resume', ar: 'كمّل' },
  restart: { en: 'Restart', ar: 'من الأول' },
  exit: { en: 'Exit', ar: 'خروج' },
  /* lobby strings */
  yourname: { en: 'Your name', ar: 'اسمك' },
  creat: { en: 'Create room', ar: 'اعمل غرفة' },
  or: { en: 'or', ar: 'أو' },
  code: { en: 'CODE', ar: 'الكود' },
  sharelink: { en: 'Room link', ar: 'لينك الغرفة' },
  ready: { en: 'Ready', ar: 'جاهز' },
  notready: { en: 'not ready', ar: 'مش جاهز' },
  qtoobig: { en: 'Too many questions for an online room: 300 max.', ar: 'الأسئلة كتير على غرفة أونلاين: ٣٠٠ كحد أقصى.' },
  pf_title: { en: 'Your questions', ar: 'أسئلتك' },
  pf_review: { en: 'Review', ar: 'مراجعة' },
  pf_shuffle: { en: 'Shuffle', ar: 'اخلط' },
  pf_clear: { en: 'Clear all', ar: 'امسح الكل' },
  pf_done: { en: 'Done', ar: 'تم' },
  pf_edit: { en: 'Edit', ar: 'تعديل' },
  pf_delete: { en: 'Delete', ar: 'مسح' },
  pf_save: { en: 'Save', ar: 'حفظ' },
  pf_cancel: { en: 'Cancel', ar: 'إلغاء' },
  pf_correct: { en: 'correct', ar: 'الصح' },
  copy: { en: 'Copy', ar: 'انسخ' },
  copied: { en: 'Copied', ar: 'اتنسخ' },
  setbyhost: { en: 'Set by the host', ar: 'محددة من صاحب الغرفة' },
  min: { en: 'min', ar: 'دقيقة' },
  join: { en: 'Join', ar: 'دخول' },
  roomcode: { en: 'Room code', ar: 'كود الغرفة' },
  leave: { en: 'Leave room', ar: 'اخرج من الغرفة' },
  /* HUD */
  hud_pause: { en: 'Pause', ar: 'إيقاف' },
  hud_snd: { en: 'Commentary on/off', ar: 'التعليق شغال/مقفول' },
  /* language switch */
  lang: { en: 'Language', ar: 'اللغة' },
  lang_en: { en: 'English', ar: 'English' },
  lang_ar: { en: 'العربية', ar: 'العربية' }
};

export function t(key) {
  const e = DICT[key];
  return e ? (lang === 'ar' ? e.ar : e.en) : key;
}

/* Fill every tagged element. Safe to call as often as needed. */
export function applyStatic(root) {
  const r = root || document;
  r.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.getAttribute('data-i18n')); });
  r.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
  r.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
  r.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.getAttribute('data-i18n-title')); });
}

export function setLang(v) {
  lang = v === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem(KEY, lang); } catch (e) {}
  document.documentElement.lang = lang;
  applyStatic();
  try { dispatchEvent(new CustomEvent('qf-lang', { detail: lang })); } catch (e) {}
}
