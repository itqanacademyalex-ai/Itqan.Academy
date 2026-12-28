/* ===== شاشة البداية: اللغة (لغات / عربي) ← المرحلة ← المادة ← الدرس =====
   المسميات هنا هي مسميات محمد بالحرف (قرار ٢٧ ديسمبر): مراحل «لغات» وأسماء
   بنوكها، ومراحل «عربي» وبنوكها. أي بنك مش في الجدول بيروح تحت «بنوك تانية»
   باسمه زي ما هو، فمفيش بنك بيختفي من الشاشة لو اترفع بنك جديد.
   الدروس بتتقرأ من حقل lesson في السؤال لو موجود؛ ولو مش موجود (زي النهارده)
   الخطوة بتعرض «كل الأسئلة». الشاشة مش بتغيّر اللعبة: بتظبط قيمة #tp بس،
   واللعبة بتقراها زي ما كانت. */
import { BANKS, loadBanks } from './quiz-data.js';
import { L, applyStatic } from './i18n.js';

const $ = id => document.getElementById(id);
const OTHER = '__other', NO_TERM = '__none', MATH = '__math';
const KEY = 'qf_pick_v2';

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

/* اللغة ← المرحلة ← بنوكها. المرحلة اللي ملهاش بنك بتفضل في القايمة وفاضية. */
const MAP = [
  ['lang', 'Junior 2', ['j2']],
  ['lang', 'Junior 3', ['prim3']],
  ['lang', 'Junior 4', []],
  ['lang', 'Junior 5', ['g5']],
  ['lang', 'Junior 6', ['j6']],
  ['lang', 'Middle 1', ['prep1']],
  ['ar', 'خامسة ابتدائي', ['ar5t1', 'soc5t1']]
];

let model = [];
/* قسم «لغات» بالكامل إنجليزي: أي ليبل جوه القسم ده بيتكتب إنجليزي مهما كانت لغة الواجهة.
   الأقسام العربية (عربي / بنوك تانية) بتفضل زي ما هي. */
const isEN = () => S.branch === 'lang';
const LE = (en, ar) => (isEN() ? en : L(en, ar));
let S = { branch: '', stage: '', subject: '', lesson: '' };

function branchLabel(id) {
  if (id === 'lang') return L('Languages', 'لغات');
  if (id === 'ar') return L('Arabic', 'عربي');
  return L('Other banks', 'بنوك تانية');
}

/* ---------- قراءة البنك ---------- */
function labelOf(k) { return String((BANKS[k] && BANKS[k].label) || k) }
function itemsOf(k) { return ((BANKS[k] && BANKS[k].items) || []) }

/* «لغة عربية — خامسة ابتدائي — ترم ١» ← مادة / مرحلة / ترم */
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

/* اسم المادة: تحت «لغات» المادة اسمها Math (بنوك لغات كلها ماث)، وتحت «عربي»
   الاسم من عنوان البنك نفسه (لغة عربية / دراسات اجتماعية). */
function subjectOf(k, branch) {
  if (branch === 'lang') return L('Math', 'Math');
  const m = splitLabel(labelOf(k));
  return (m && m.subject) || labelOf(k);
}
function termOf(k, branch) {
  if (branch === 'lang') return '';
  const m = splitLabel(labelOf(k));
  return m ? m.term : '';
}

function build() {
  const used = new Set();
  const branches = new Map();
  const branch = id => {
    if (!branches.has(id)) branches.set(id, { id, label: branchLabel(id), stages: new Map() });
    return branches.get(id);
  };
  const stage = (br, sid, label) => {
    if (!br.stages.has(sid)) br.stages.set(sid, { id: sid, label, subjects: new Map() });
    return br.stages.get(sid);
  };

  /* بنوك الجدول: بتتجمع (مادة ← ترم ← بنوك) عشان لو المادة بقت بترمين تتقسم */
  const slots = new Map();
  for (const [bid, stName, keys] of MAP) {
    const br = branch(bid);
    const sid = bid + '::' + stName;
    const st = stage(br, sid, stName);
    for (const k of keys) {
      if (!BANKS[k]) continue;
      used.add(k);
      const su = subjectOf(k, bid), tm = termOf(k, bid);
      const sk = sid + '|' + su;
      if (!slots.has(sk)) slots.set(sk, { st, su, terms: new Map() });
      const slot = slots.get(sk);
      if (!slot.terms.has(tm)) slot.terms.set(tm, []);
      slot.terms.get(tm).push(k);
    }
  }
  for (const slot of slots.values()) {
    const many = slot.terms.size > 1;
    for (const [tm, banks] of slot.terms) {
      const id = many ? slot.su + ' — ' + tm : slot.su;
      slot.st.subjects.set(id, { id, label: id, term: tm, banks });
    }
  }

  /* أي بنك مش في الجدول ← «بنوك تانية» باسمه زي ما هو */
  const other = branch(OTHER);
  const ost = stage(other, OTHER, L('Other banks', 'بنوك تانية'));
  for (const k of Object.keys(BANKS)) {
    if (used.has(k)) continue;
    ost.subjects.set(k, { id: k, label: labelOf(k), term: '', banks: [k] });
  }
  /* الأسئلة الحسابية المولّدة: كانت في القايمة القديمة، مكانها هنا عشان تفضل متاحة */
  if (!ost.subjects.has(MATH)) ost.subjects.set(MATH, { id: MATH, label: LE('Math questions (generated)', 'أسئلة حسابية (مولّدة)'), term: '', banks: [], math: true });

  const out = [];
  for (const br of branches.values()) {
    const stages = [];
    for (const st of br.stages.values()) {
      const subjects = [];
      for (const su of st.subjects.values()) subjects.push(su);
      stages.push({ id: st.id, label: st.label, subjects });
    }
    out.push({ id: br.id, label: br.label, stages });
  }
  /* لغات / عربي الأول، و«بنوك تانية» في الآخر */
  out.sort((a, b) => (a.id === OTHER ? 1 : 0) - (b.id === OTHER ? 1 : 0));
  return out;
}

function findBranch(id) { return model.find(b => b.id === id) }
function findStage(branchId, id) { const b = findBranch(branchId); return (b && b.stages.find(x => x.id === id)) || null }
function findSubject(st, id) { return st && st.subjects.find(s => s.id === id) }

/* الدروس المتاحة للمادة: إما مواضيع حسابية أو بنك/بنوك بمجموعات دروسهم */
function lessonsFor(su) {
  if (!su) return [];
  if (su.math) return MATH_TOPICS.map(([k, en, ar]) => ({ key: k, label: LE(en, ar), count: 0, math: true }));
  const out = [];
  const many = su.banks.length > 1;
  for (const k of su.banks) {
    const groups = lessonGroups(k);
    const hasNames = groups.some(g => g.name);
    for (const g of groups) {
      const name = g.name || (hasNames ? LE('Whole bank', 'البنك كامل') : LE('All questions', 'كل الأسئلة'));
      out.push({ key: k + '::' + (g.name || ''), label: name, count: g.count, bank: k, lesson: g.name, many: many || hasNames });
    }
  }
  return out;
}

/* ---------- الاختيار ---------- */
function choose(step, id) {
  if (step === 'branch') { S = { branch: id, stage: '', subject: '', lesson: '' } }
  else if (step === 'stage') { S.stage = id; S.subject = ''; S.lesson = '' }
  else if (step === 'subject') { S.subject = id; S.lesson = '' }
  else if (step === 'lesson') { S.lesson = id }
  settle();
  render();
}

/* أي خطوة ليها اختيار واحد بس بتتحدد لوحدها، عشان المعلم مايدوسش عالفاضي */
function settle() {
  for (let i = 0; i < 4; i++) {
    const br = findBranch(S.branch);
    if (!br) { S = { branch: S.branch, stage: '', subject: '', lesson: '' }; return }
    if (!S.stage) {
      if (br.stages.length === 1) { S.stage = br.stages[0].id; continue }
      return;
    }
    const st = findStage(S.branch, S.stage);
    if (!st) { S.stage = ''; continue }
    if (!S.subject) {
      if (st.subjects.length === 1) { S.subject = st.subjects[0].id; continue }
      return;
    }
    const su = findSubject(st, S.subject);
    if (!su) { S.subject = ''; continue }
    if (!S.lesson) {
      const ls = lessonsFor(su);
      if (ls.length === 1) { S.lesson = ls[0].key; continue }
      return;
    }
    return;
  }
}

/* البنك اللي اللعبة هتلعبه فعلاً */
function selected() {
  const br = findBranch(S.branch); if (!br) return null;
  const st = findStage(S.branch, S.stage); if (!st) return null;
  const su = findSubject(st, S.subject); if (!su) return null;
  const ls = lessonsFor(su);
  const pick = ls.find(l => l.key === S.lesson) || null;
  return { branch: br, stage: st, subject: su, lesson: pick, lessons: ls };
}

function syncTp() {
  const sel = selected();
  const tp = $('tp'); if (!tp) return;
  let v = 'mix';
  if (sel && sel.lesson) v = sel.lesson.math ? sel.lesson.key : sel.lesson.bank;
  if (tp.value !== v) { tp.value = v; tp.dispatchEvent(new Event('change')); }
  else tp.dispatchEvent(new Event('change'));
}

/* ---------- الرسم ---------- */
const PH = {
  branch:  () => LE('Pick the study type', 'اختار نوع الدراسة'),
  stage:   () => LE('Pick the stage', 'اختار المرحلة'),
  subject: () => LE('Pick the subject', 'اختار المادة'),
  lesson:  () => LE('Pick the lesson', 'اختار الدرس')
};

function fillSelect(boxId, step, list, current, hint) {
  const box = $(boxId); if (!box) return;
  const row = box.closest('.step');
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
    if ($('chStage')) $('chStage').textContent = '';
    if ($('pfSum')) $('pfSum').textContent = LE('Loading the question banks…', 'بنجهّز بنوك الأسئلة…');
    return;
  }
  const br = findBranch(S.branch);
  const st = findStage(S.branch, S.stage);
  const su = findSubject(st, S.subject);
  const ls = lessonsFor(su);

  fillSelect('chBranch', 'branch', model.map(b => ({ id: b.id, label: b.label })), S.branch);
  fillSelect('chStage', 'stage', br ? br.stages.map(s => ({ id: s.id, label: s.label })) : [], S.stage,
    LE('Pick the study type first', 'اختار نوع الدراسة الأول'));
  fillSelect('chSubject', 'subject', st ? st.subjects.map(s => ({ id: s.id, label: s.label })) : [], S.subject,
    !st ? LE('Pick the stage first', 'اختار المرحلة الأول') : LE('No banks for this stage yet', 'مفيش بنوك للمرحلة دي لسه'));
  fillSelect('chLesson', 'lesson', ls.map(l => ({
    id: l.key,
    label: l.label,
    sub: l.count ? '· ' + nfmt(l.count) + ' ' + LE('questions', 'سؤال') : ''
  })), S.lesson, LE('Pick the subject first', 'اختار المادة الأول'));

  /* عدّاد حقيقي من البنك: كام بنك وكام سؤال */
  const st2 = $('pfStats');
  if (st2) {
    const nb = Object.keys(BANKS).length;
    let nq = 0; for (const k in BANKS) nq += ((BANKS[k] && BANKS[k].items) || []).length;
    st2.textContent = nfmt(nb) + ' ' + LE('banks', 'بنوك') + ' · ' + nfmt(nq) + ' ' + LE('questions', 'سؤال');
  }

  /* ملخص المسار */
  const sel = selected();
  const sum = $('pfSum');
  if (sel && sel.lesson) {
    /* المقاطع كل واحد لوحده عشان ما يتقسّمش في نصه، والدرس (كل الأسئلة) بيتشال
       على الموبايل من CSS عشان السطر يفضل سطر واحد. */
    const segs = [sel.branch.label, sel.stage.label, sel.subject.label, sel.subject.term].filter(Boolean);
    const n = sel.lesson.count;
    sum.innerHTML = '<span class="ok">✓</span> ' +
      segs.map(x => '<span class="sg">' + x + '</span>').join(' <span class="sp">·</span> ') +
      ' <span class="sg les">· ' + sel.lesson.label + '</span>' +
      (n ? ' <b>' + nfmt(n) + ' ' + LE('questions', 'سؤال') + '</b>' : '');
  } else {
    sum.innerHTML = '<span class="dim">' + LE('No bank picked yet — the match will use the general math questions.', 'لسه ماختارتش بنك — الماتش هيبدأ بالأسئلة الحسابية العامة.') + '</span>';
  }
  syncTp();
  try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (e) {}
}

function nfmt(n) { try { return Number(n).toLocaleString('ar-EG') } catch (e) { return String(n) } }

/* ---------- التشغيل ---------- */
function boot() {
  const qf = $('qf'), qfn = $('qfname');
  if (qf && qfn) qf.addEventListener('change', () => { qfn.textContent = (qf.files && qf.files[0]) ? qf.files[0].name : '' });
  model = build();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && saved.branch && findBranch(saved.branch)) S = Object.assign({ branch: '', stage: '', subject: '', lesson: '' }, saved);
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
