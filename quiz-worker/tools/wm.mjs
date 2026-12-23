#!/usr/bin/env node
/* ===== قراءة العلامة المخفية =====
   الاستخدام:
     node tools/wm.mjs read page.html          اقرا العلامة من ملف (أو من - للـ stdin)
     node tools/wm.mjs scan page.html          نفس الحاجة، وبيقول لو مفيش علامة
     node tools/wm.mjs show T01                اطبع العلامة لمعرّف معلّم
   العلامة حروف صفرية العرض، فمش باينة في المتصفح ولا في أي محرر نصوص عادي. */

import { readFileSync } from 'node:fs';
import { wmMark, wmFind, wmRead } from '../src/wm.js';

const [cmd, arg] = process.argv.slice(2);

function readAll(p) {
  if (!p || p === '-') return readFileSync(0, 'utf8');
  return readFileSync(p, 'utf8');
}

if (cmd === 'show') {
  process.stdout.write(wmMark(arg || 'T01') + '\n');
} else if (cmd === 'read' || cmd === 'scan' || !cmd) {
  const text = readAll(arg);
  const hit = wmFind(text);
  if (!hit) { console.log('no watermark found'); process.exit(cmd === 'scan' ? 0 : 2); }
  console.log('teacher id : ' + hit.id);
  console.log('checksum   : ok');
  const raw = wmRead(text);
  if (raw && raw.id !== hit.id) console.log('(first marker differs from a later one: ' + raw.id + ')');
} else {
  console.log('usage: node tools/wm.mjs read|scan <file|->  |  node tools/wm.mjs show <id>');
  process.exit(1);
}
