/* ===== شاشة البداية: المرحلة ← المادة ← الفصل الدراسي ← الدرس =====
   كل حاجة هنا مبنية على اللي في بنك الأسئلة الحقيقي. البنك اللي اسمه متقسّم
   بصيغة «مادة — مرحلة — ترم» بيتفكّ لثلاث خطوات، وأي بنك مالوش التقسيم ده
   بيروح تحت «بنوك تانية» باسمه زي ما هو. الدروس بتتقرأ من حقل lesson في
   السؤال لو موجود؛ ولو مش موجود (زي النهارده) الخطوة بتعرض «كل الأسئلة».
   الشاشة مش بتغيّر اللعبة: بتظبط قيمة #tp بس، واللعبة بتقراها زي ما كانت. */
import { BANKS, loadBanks } from './quiz-data.js';
import { L, applyStatic } from './i18n.js';

const $ = id => document.getElementById(id);
const OTHER = '__other', NO_TERM = '__none', MATH = '__math';
const KEY = 'qf_pick_v1';

const MATH_TOPICS = [
  ['mix', 'Mixed', 'مختلط'],
  ['mul', 'Multiplication', 'ضرب'],
  ['add', 'Add & Subtract', 'جمع وطرح'],
  ['div', 'Division', 'قسمة'],
  ['frac', 'Fractions', 'كسور'],
  ['gcf', 'GCF', 'ق.م.أ'],
  ['lcm', 'LCM', 'م.م.أ'],
  ['pct', 'Percentages', 'نِسب مئوية']
];

let model = [];
let S = { stage: '', subject: '', term: '', lesson: '' };

/* ---------- قراءة البنك ---------- */
function labelOf(k) { return String((BANKS[k] && BANKS[k].label) || k) }
function itemsOf(k) { return ((BANKS[k] && BANKS[k].items) || []) }

/* «لغة عربية — خامسة ابتدائي — ترم ١» ← مادة / مرحلة / ترم.
   أي بنك مش بالشكل ده بيرجع stage فاضي ويروح تحت «بنوك تانية». */
function splitLabel(label) {
  const parts = String(label).split('—').map(s => s.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  let term = '', stage = '', rest = [];
  for (const p of parts) {
    if (!term && /^(ترم|term)/i.test(p)) term = p;
    else if (!stage && /(ابتدائي|إعدادي|ثانوي|primary|prep|secondary)/i.test(p)) stage = p;
    else rest.push(p);
  }
  if (!term || !stage || !rest.length) return null;
  return { subject: rest.join(' — '), stage, term };
}

/* درس السؤال: أي حقل درس في البنك بيتقرا، ولو مفيش تبقى مجموعة واحدة. */
function lessonGroups(k) {
  const items = itemsOf(k), g = new Map();
  for (const z of items) {
    const n = String(z.lesson || z.unit || z.u || '').trim();
    const key = n || '__all';
    g.set(key, (g.get(key) || 0) + 1);
  }
  const out = [];
  for (const [n, c] of g) out.push({ name: n === '__all' ? '' : n, count: c });
  return out.length ? out : [{ name: '', count: 0 }];
}

function build() {
  const stages = new Map();
  const keys = Object.keys(BANKS);
  for (const k of keys) {
    const m = splitLabel(labelOf(k));
    const sid = m ? m.stage : OTHER;
    if (!stages.has(sid)) stages.set(sid, { id: sid, label: m ? m.stage : L('Other banks', 'بنوك تانية'), subjects: new Map() });
    const st = stages.get(sid);
    const subj = m ? m.subject : labelOf(k);
    if (!st.subjects.has(subj)) st.subjects.set(subj, { id: subj, label: subj, terms: new Map() });
    const su = st.subjects.get(subj);
    const tid = m ? m.term : NO_TERM;
    if (!su.terms.has(tid)) su.terms.set(tid, { id: tid, label: m ? m.term : L('No term', 'بدون ترم'), banks: [] });
    su.terms.get(tid).banks.push(k);
  }
  /* الأسئلة الحسابية المولّدة: كانت في القايمة القديمة، مكانها هنا عشان تفضل متاحة */
  if (keys.length) {
    const st = stages.get(OTHER);
    if (st && !st.subjects.has(MATH)) {
      const su = { id: MATH, label: L('Math questions (generated)', 'أسئلة حسابية (مولّدة)'), terms: new Map() };
      su.terms.set(NO_TERM, { id: NO_TERM, label: L('No term', 'بدون ترم'), banks: [], math: true });
      st.subjects.set(MATH, su);
    }
  }
  const out = [];
  for (const st of stages.values()) {
    const subs = [];
    for (const su of st.subjects.values()) {
      const terms = [];
      for (const t of su.terms.values()) terms.push(t);
      subs.push({ id: su.id, label: su.label, terms });
    }
    out.push({ id: st.id, label: st.label, subjects: subs });
  }
  /* مرحلة «خامسة ابتدائي» قبل «بنوك تانية» */
  out.sort((a, b) => (a.id === OTHER ? 1 : 0) - (b.id === OTHER ? 1 : 0));
  return out;
}

function findStage(id) { return model.find(s => s.id === id) }
function findSubject(st, id) { return st && st.subjects.find(s => s.id === id) }
function findTerm(st, su, id) { return su && su.terms.find(t => t.id === id) }

/* الدروس المتاحة للترم: إما مواضيع حسابية أو بنك/بنوك بمجموعات دروسهم */
function lessonsFor(term) {
  if (!term) return [];
  if (term.math) return MATH_TOPICS.map(([k, en, ar]) => ({ key: k, label: L(en, ar), count: 0, math: true }));
  const out = [];
  const many = term.banks.length > 1;
  for (const k of term.banks) {
    const groups = lessonGroups(k);
    const hasNames = groups.some(g => g.name);
    for (const g of groups) {
      const name = g.name || (hasNames ? L('Whole bank', 'البنك كامل') : L('All questions', 'كل الأسئلة'));
      out.push({ key: k + '::' + (g.name || ''), label: name, count: g.count, bank: k, lesson: g.name, many: many || hasNames });
    }
  }
  return out;
}

/* ---------- الاختيار ---------- */
function choose(step, id) {
  if (step === 'stage') { S = { stage: id, subject: '', term: '', lesson: '' } }
  else if (step === 'subject') { S.subject = id; S.term = ''; S.lesson = '' }
  else if (step === 'term') { S.term = id; S.lesson = '' }
  else if (step === 'lesson') { S.lesson = id }
  settle();
  render();
}

/* أي خطوة ليها اختيار واحد بس بتتحدد لوحدها، عشان المعلم مايدوسش عالفاضي */
function settle() {
  for (let i = 0; i < 4; i++) {
    const st = findStage(S.stage);
    if (!st) { S = { stage: S.stage, subject: '', term: '', lesson: '' }; return }
    if (!S.subject) {
      if (st.subjects.length === 1) { S.subject = st.subjects[0].id; continue }
      return;
    }
    const su = findSubject(st, S.subject);
    if (!su) { S.subject = ''; continue }
    if (!S.term) {
      if (su.terms.length === 1) { S.term = su.terms[0].id; continue }
      return;
    }
    const tm = findTerm(st, su, S.term);
    if (!tm) { S.term = ''; continue }
    if (!S.lesson) {
      const ls = lessonsFor(tm);
      if (ls.length === 1) { S.lesson = ls[0].key; continue }
      return;
    }
    return;
  }
}

/* البنك اللي اللعبة هتلعبه فعلاً */
function selected() {
  const st = findStage(S.stage); if (!st) return null;
  const su = findSubject(st, S.subject); if (!su) return null;
  const tm = findTerm(st, su, S.term); if (!tm) return null;
  const ls = lessonsFor(tm);
  const pick = ls.find(l => l.key === S.lesson) || null;
  return { stage: st, subject: su, term: tm, lesson: pick, lessons: ls };
}

function syncTp() {
  const sel = selected();
  const qf = $('qf'), qfn = $('qfname');
  if (qf && qfn) qf.addEventListener('change', () => { qfn.textContent = (qf.files && qf.files[0]) ? qf.files[0].name : ''; });
  const tp = $('tp'); if (!tp) return;
  let v = 'mix';
  if (sel && sel.lesson) v = sel.lesson.math ? sel.lesson.key : sel.lesson.bank;
  if (tp.value !== v) { tp.value = v; tp.dispatchEvent(new Event('change')); }
  else tp.dispatchEvent(new Event('change'));
}

/* ---------- الرسم ---------- */
/* كل خطوة قايمة منسدلة (select) حقيقية: بتفتح ليستة، بتفضل مبينة الاختيار
   الحالي، وبتتسلسل مرحلة ← مادة ← ترم ← درس. الاختيار اللي لسه فاضي
   بيبان كنص إرشاد رمادي، والخطوة اللي مش جاهزة بتتعطّل بنفس النص. */
const PH = {
  stage:   () => L('Pick the stage', 'اختار المرحلة'),
  subject: () => L('Pick the subject', 'اختار المادة'),
  term:    () => L('Pick the term', 'اختار الفصل الدراسي'),
  lesson:  () => L('Pick the lesson', 'اختار الدرس')
};

function fillSelect(boxId, step, list, current, hint) {
  const box = $(boxId), row = box.closest('.step');
  const on = list.length > 0;
  row.classList.toggle('off', !on);
  const sel = document.createElement('select');
  sel.className = 'picksel';
  sel.id = 'sel-' + boxId;
  const lab = row.querySelector('.sl');
  if (lab) sel.setAttribute('aria-label', lab.textContent.trim());
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o };
  if (!on) {
    sel.appendChild(opt('', hint || PH[step]()));
    sel.disabled = true;
  } else {
    if (!current) sel.appendChild(opt('', PH[step]()));
    for (const it of list) {
      const o = opt(it.id, it.label + (it.sub ? ' ' + it.sub : ''));
      if (it.id === current) o.selected = true;
      sel.appendChild(o);
    }
    sel.classList.toggle('has', !!current);
    sel.onchange = () => { if (sel.value) choose(step, sel.value) };
  }
  box.textContent = '';
  box.appendChild(sel);
}

function render() {
  if (!model.length) {
    $('chStage').textContent = '';
    $('pfSum').textContent = L('Loading the question banks…', 'بنجهّز بنوك الأسئلة…');
    return;
  }
  const st = findStage(S.stage);
  const su = findSubject(st, S.subject);
  const tm = findTerm(st, su, S.term);
  const ls = lessonsFor(tm);

  fillSelect('chStage', 'stage', model.map(s => ({ id: s.id, label: s.label })), S.stage);
  fillSelect('chSubject', 'subject', st ? st.subjects.map(s => ({ id: s.id, label: s.label })) : [], S.subject,
    L('Pick the stage first', 'اختار المرحلة الأول'));
  fillSelect('chTerm', 'term', su ? su.terms.map(t => ({ id: t.id, label: t.label })) : [], S.term,
    L('Pick the subject first', 'اختار المادة الأول'));
  fillSelect('chLesson', 'lesson', ls.map(l => ({
    id: l.key,
    label: l.label,
    sub: l.count ? '· ' + nfmt(l.count) + ' ' + L('questions', 'سؤال') : ''
  })), S.lesson, L('Pick the term first', 'اختار الفصل الدراسي الأول'));

  /* عدّاد حقيقي من البنك: كام بنك وكام سؤال */
  const st2 = $('pfStats');
  if (st2) {
    const nb = Object.keys(BANKS).length;
    let nq = 0; for (const k in BANKS) nq += ((BANKS[k] && BANKS[k].items) || []).length;
    st2.textContent = nfmt(nb) + ' ' + L('banks', 'بنوك') + ' · ' + nfmt(nq) + ' ' + L('questions', 'سؤال');
  }

  /* ملخص المسار */
  const sel = selected();
  const sum = $('pfSum');
  if (sel && sel.lesson) {
    const parts = [sel.stage.label, sel.subject.label, sel.term.label, sel.lesson.label].filter(Boolean);
    const n = sel.lesson.count;
    sum.innerHTML = '<span class="ok">✓</span> <span>' + parts.join(' · ') + '</span>' +
      (n ? ' <b>' + nfmt(n) + ' ' + L('questions', 'سؤال') + '</b>' : '');
  } else {
    sum.innerHTML = '<span class="dim">' + L('No bank picked yet — the match will use the general math questions.', 'لسه ماختارتش بنك — الماتش هيبدأ بالأسئلة الحسابية العامة.') + '</span>';
  }
  syncTp();
  try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (e) {}
}

function nfmt(n) { try { return Number(n).toLocaleString('ar-EG') } catch (e) { return String(n) } }

/* ---------- التشغيل ---------- */
function boot() {
  model = build();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.stage && findStage(saved.stage)) S = Object.assign({ stage: '', subject: '', term: '', lesson: '' }, saved);
  } catch (e) {}
  settle();
  render();
}

if ($('pickflow')) {
  applyStatic();
  render();
  loadBanks().then(() => { boot(); });
  addEventListener('qf-banks', () => { model = build(); settle(); render(); });
  addEventListener('qf-tp', () => {
    /* لو اللعبة غيّرت الموضوع (ملف الطالب) الشاشة تعرض كده بدل ما تفضل على البنك */
    const v = $('tp') && $('tp').value;
    const badge = $('pfPdf');
    if (badge) badge.style.display = (v === 'pdf') ? 'inline-flex' : 'none';
  });
  addEventListener('qf-lang', () => { model = build(); render(); });
  addEventListener('storage', e => { if (e.key === 'qf_lang') { model = build(); render(); } });
  const tp = $('tp');
  if (tp) tp.addEventListener('change', () => {
    const badge = $('pfPdf');
    if (badge) badge.style.display = (tp.value === 'pdf') ? 'inline-flex' : 'none';
  });
}
