/* ===== Question bank cascade, same steps and same source as the football game =====
   Study type -> Stage -> Subject -> Lesson. Pure logic, no DOM, English labels.
   Bank data comes from the shared quiz-data.js BANKS object, exactly like picker.js
   does on the game page, so a bank uploaded once shows up in both places. */
const OTHER = '__other', MATH = '__math';

const MATH_TOPICS = [
  ['mix', 'Mixed'], ['mul', 'Multiplication'], ['add', 'Add & Subtract'],
  ['div', 'Division'], ['frac', 'Fractions'], ['gcf', 'GCF'], ['lcm', 'LCM'], ['pct', 'Percentages']
];

const MAP = [
  ['lang', 'Junior 2', ['j2']],
  ['lang', 'Junior 3', ['prim3']],
  ['lang', 'Junior 4', []],
  ['lang', 'Junior 5', ['g5']],
  ['lang', 'Junior 6', ['j6']],
  ['lang', 'Middle 1', ['prep1']],
  ['ar', 'Grade 5', ['ar5t1', 'soc5t1']]
];

const BRANCH = { lang: 'Languages', ar: 'Arabic', [OTHER]: 'Other banks' };

export function createCascade(BANKS) {
  const labelOf = k => String((BANKS[k] && BANKS[k].label) || k);
  const itemsOf = k => ((BANKS[k] && BANKS[k].items) || []);

  function splitLabel(label) {
    const parts = String(label).split('—').map(x => x.trim()).filter(Boolean);
    if (parts.length < 3) return null;
    let term = '', stage = '', rest = [];
    for (const p of parts) {
      if (!term && /^(term|ترم)/i.test(p)) term = p;
      else if (!stage && /(primary|prep|secondary|ابتدائي|إعدادي|ثانوي)/i.test(p)) stage = p;
      else rest.push(p);
    }
    if (!term || !stage || !rest.length) return null;
    return { subject: rest.join(' — '), stage, term };
  }

  function lessonGroups(k) {
    const g = new Map();
    for (const z of itemsOf(k)) {
      const n = String(z.lesson || z.unit || z.u || '').trim();
      g.set(n || '__all', (g.get(n || '__all') || 0) + 1);
    }
    const out = [];
    for (const [n, c] of g) out.push({ name: n === '__all' ? '' : n, count: c });
    return out.length ? out : [{ name: '', count: 0 }];
  }

  const subjectOf = (k, branch) => branch === 'lang' ? 'Math' : ((splitLabel(labelOf(k)) || {}).subject || labelOf(k));
  const termOf = (k, branch) => branch === 'lang' ? '' : ((splitLabel(labelOf(k)) || {}).term || '');

  let model = [];
  function build() {
    const used = new Set(), branches = new Map();
    const branch = id => { if (!branches.has(id)) branches.set(id, { id, label: BRANCH[id] || id, stages: new Map() }); return branches.get(id) };
    const stage = (br, sid, label) => { if (!br.stages.has(sid)) br.stages.set(sid, { id: sid, label, subjects: new Map() }); return br.stages.get(sid) };
    const slots = new Map();
    for (const [bid, stName, keys] of MAP) {
      const br = branch(bid), sid = bid + '::' + stName, st = stage(br, sid, stName);
      for (const k of keys) {
        if (!BANKS[k]) continue;
        used.add(k);
        const su = subjectOf(k, bid), tm = termOf(k, bid), sk = sid + '|' + su;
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
    const other = branch(OTHER), ost = stage(other, OTHER, 'Other banks');
    for (const k of Object.keys(BANKS)) if (!used.has(k)) ost.subjects.set(k, { id: k, label: labelOf(k), term: '', banks: [k] });
    if (!ost.subjects.has(MATH)) ost.subjects.set(MATH, { id: MATH, label: 'Math questions (generated)', term: '', banks: [], math: true });
    const out = [];
    for (const br of branches.values()) {
      const stages = [];
      for (const st of br.stages.values()) stages.push({ id: st.id, label: st.label, subjects: [...st.subjects.values()] });
      out.push({ id: br.id, label: br.label, stages });
    }
    out.sort((a, b) => (a.id === OTHER ? 1 : 0) - (b.id === OTHER ? 1 : 0));
    model = out;
    return model;
  }

  const findBranch = id => model.find(b => b.id === id);
  const findStage = (bid, id) => { const b = findBranch(bid); return (b && b.stages.find(x => x.id === id)) || null };
  const findSubject = (st, id) => st && st.subjects.find(s => s.id === id);

  function lessonsFor(su) {
    if (!su) return [];
    if (su.math) return MATH_TOPICS.map(([k, en]) => ({ key: k, label: en, count: 0, math: true }));
    const out = [], many = su.banks.length > 1;
    for (const k of su.banks) {
      const groups = lessonGroups(k), hasNames = groups.some(g => g.name);
      for (const g of groups) {
        const name = g.name || (hasNames ? 'Whole bank' : 'All questions');
        out.push({ key: k + '::' + (g.name || ''), label: name, count: g.count, bank: k, lesson: g.name, many: many || hasNames });
      }
    }
    return out;
  }

  let S = { branch: '', stage: '', subject: '', lesson: '' };
  function choose(step, id) {
    if (step === 'branch') S = { branch: id, stage: '', subject: '', lesson: '' };
    else if (step === 'stage') { S.stage = id; S.subject = ''; S.lesson = '' }
    else if (step === 'subject') { S.subject = id; S.lesson = '' }
    else if (step === 'lesson') { S.lesson = id }
    settle();
  }
  function settle() {
    for (let i = 0; i < 4; i++) {
      const br = findBranch(S.branch);
      if (!br) return;
      if (!S.stage) { if (br.stages.length === 1) { S.stage = br.stages[0].id; continue } return }
      const st = findStage(S.branch, S.stage);
      if (!st) { S.stage = ''; continue }
      if (!S.subject) { if (st.subjects.length === 1) { S.subject = st.subjects[0].id; continue } return }
      const su = findSubject(st, S.subject);
      if (!su) { S.subject = ''; continue }
      if (!S.lesson) { const ls = lessonsFor(su); if (ls.length === 1) { S.lesson = ls[0].key; continue } return }
      return;
    }
  }
  function selected() {
    const br = findBranch(S.branch); if (!br) return null;
    const st = findStage(S.branch, S.stage); if (!st) return null;
    const su = findSubject(st, S.subject); if (!su) return null;
    const ls = lessonsFor(su);
    return { branch: br, stage: st, subject: su, lesson: ls.find(l => l.key === S.lesson) || null, lessons: ls };
  }
  /* pick a bank key straight from the URL (?bank=prep1) */
  function pickBank(k) {
    for (const br of model) for (const st of br.stages) for (const su of st.subjects) {
      if (su.math && su.id === MATH) continue;
      const ls = lessonsFor(su);
      if (ls.some(l => l.bank === k)) { S = { branch: br.id, stage: st.id, subject: su.id, lesson: (ls.find(l => l.bank === k) || {}).key || '' }; settle(); return true }
    }
    return false;
  }
  return { build, lessonsFor, choose, settle, selected, pickBank, get state() { return S }, get model() { return model } };
}
