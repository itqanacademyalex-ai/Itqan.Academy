/* Itqan lesson recorder — GitHub Actions job body.
 *
 * 1. find an open room (Apps Script "lvl" live list, or the Worker's /rep/live)
 * 2. serve the checked-out page on http://localhost:8765 (an origin the Worker allows)
 * 3. open it in headless Chrome as the supervisor participant (auto-admitted by the
 * teacher page, no click, and it is not counted as a student in the lesson report)
 * 4. record what the room sends (teacher audio mix + screen/camera) to WebM
 * 5. ffmpeg -> MP4, verify it with ffprobe, upload to Drive via the Apps Script
 * 6. clean the temp files and print a summary
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { startServer } from './server.mjs';
import { uploadFile, freeSpace, StreamUploader, setUploadUrl } from './upload.mjs';
import { sendEndedEmail, endedMessage } from './mail.mjs';

const DEFAULT_REG = 'https://script.google.com/macros/s/AKfycbxhgZRvumyMQNCnM-ILPktMdO9sPkB5F28XFxg1dwIavRN6oGnPQFsSCYLRI0rENZdoaQ/exec';
const DEFAULT_HUB = 'https://itqan-hub.itqanacademy-alex.workers.dev';

/* 1 Jan: recordings are delivered by the 2015 uploader when ITQAN_UP_URL is set.
   The registry keeps doing everything else. Unset = upload through the registry as before. */
const UP_URL = String(process.env.ITQAN_UP_URL || '').trim();
setUploadUrl(UP_URL);

const CFG = {
 root: path.resolve(process.env.REPO_ROOT || '.'),
 reg: process.env.ITQAN_REG_URL || DEFAULT_REG,
 hub: (process.env.ITQAN_HUB || DEFAULT_HUB).replace(/\/$/, ''),
 pw: process.env.ITQAN_DIR_PW || '',
 hash: (process.env.ITQAN_DIR_H || '').trim(),
 repKey: process.env.REP_READ_KEY || '',
 room: String(process.env.ROOM || '').trim().toLowerCase(),
 watchSec: +(process.env.WATCH_SECONDS || 1200),
 pollSec: +(process.env.POLL_SECONDS || 20),
 maxMin: +(process.env.MAX_MINUTES || 180),
 /* minutes kept free at the end of a runner for the convert + verify + upload */
 reserve: +(process.env.STOP_RESERVE_MIN || 10),
 /* seconds of no new bytes before the feed is called dead. A real lesson adds bytes on
  * every 20 s poll (measured: 238 KB -> 810 KB in 40 s), so 180 s is nine silent polls. */
 stallSec: +(process.env.MEDIA_STALL_SEC || 180),
 vb: +(process.env.REC_VBPS || 180000),
 ab: +(process.env.REC_ABPS || 24000),
 fps: +(process.env.REC_FPS || 8),
 work: process.env.WORK_DIR || '/tmp/itqan-rec',
 chrome: process.env.CHROME_PATH || '/usr/bin/google-chrome',
 keep: process.env.KEEP_ARTIFACT === '1',
 recKey: process.env.ITQAN_REC_KEY || '',
 /* how long this runner may live, and how much of a lesson must still fit before it
 will pick a new room. The workflow's hard timeout is 350 min, so the budget stops
 the work 20 min before that, which leaves time for the final convert + upload. */
 budget: +(process.env.RUN_BUDGET_MIN || 330),
 minLesson: +(process.env.MIN_LESSON_MIN || 20),
 mail: process.env.SEND_MAIL !== '0',
 /* TEST_MODE keeps every call away from production: no registry, no Drive, no email */
 test: process.env.TEST_MODE === '1',
 /* DRY_RUN=1: only detect and log which rooms would be entered. Never joins, never records. */
 dry: process.env.DRY_RUN === '1',
 /* DIRECTOR: do not record anything itself. List the live rooms and dispatch one
  * recorder run per room, so three rooms open at the same time produce three files
  * instead of one. The workflow's concurrency group is per room, so two runs can
  * never record the same room at once. */
 mode: String(process.env.MODE || 'record').toLowerCase(),
 ghToken: process.env.GH_TOKEN || '',
 ghRepo: process.env.GITHUB_REPO || '',
 fanMax: +(process.env.FAN_MAX || 6)
};

const T0 = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Apps Script helpers ---------- */
async function regPost(body, timeoutMs = 45000) {
 const ac = new AbortController();
 const t = setTimeout(() => ac.abort(), timeoutMs);
 try {
 const r = await fetch(CFG.reg, {
 method: 'POST',
 headers: { 'Content-Type': 'text/plain;charset=utf-8' },
 body: JSON.stringify(body),
 signal: ac.signal,
 redirect: 'follow'
 });
 const txt = await r.text();
 try { return JSON.parse(txt); } catch (e) { throw new Error('reg ' + r.status + ' ' + txt.slice(0, 100)); }
 } finally { clearTimeout(t); }
}

function dirHash() {
 if (CFG.hash) return CFG.hash;
 if (!CFG.pw) return '';
 return crypto.createHash('sha256').update('itqan-dir|' + CFG.pw).digest('hex');
}

/* 31 Dec: the registry's dir_h was already set and it did not match the secret we hold, so
 every upload died with 'start auth' AFTER the lesson was recorded. The page posts the same
 hash with a='lvl' on every load, so this is the page's own check, not a new power: it tells
 us at startup whether the registry accepts our password, and whether the secret arrived
 with stray whitespace (the usual reason a pasted secret hashes differently). */
async function resolveDirHash() {
 if (CFG.hash) return CFG.hash;
 const cands = [];
 const add = (v, tag) => {
 if (!v) return;
 const h = crypto.createHash('sha256').update('itqan-dir|' + v).digest('hex');
 if (!cands.some((x) => x.h === h)) cands.push({ h, tag, len: v.length });
 };
 add(CFG.pw, 'raw');
 add(String(CFG.pw || '').trim(), 'trimmed');
 if (!cands.length) return '';
 if (CFG.test) return cands[0].h;
 for (const c of cands) {
 let j = null;
 try { j = await regPost({ a: 'lvl', h: c.h }); } catch (e) { log('dir auth probe failed: ' + String((e && e.message) || e).slice(0, 90)); continue; }
 if (j && j.ok) { log('dir password: accepted by the registry (' + c.tag + ', ' + c.len + ' chars)'); return c.h; }
 }
 log('WARNING: the registry rejected the director password (raw ' + cands[0].len + ' chars' + (cands[1] ? ', trimmed ' + cands[1].len + ' chars' : '') + ') — uploads will fail with start auth');
 return cands[0].h;
}

/* live rooms: the registry knows (teacher reports every minute), the Worker also has /rep/live */
async function liveRooms() {
 if (CFG.test) return { src: 'test', rooms: CFG.room ? [{ room: CFG.room, group: '', teacher: '' }] : [] };
 /* 1 Jan: neither list is allowed to say "no live rooms" on its own. The registry marker
  * expires 150 s after the page's last heartbeat and its cache can be rewritten under us,
  * while the page also posts a snapshot to the Worker every 45 s. Both are read and the
  * rooms are merged, so one source going quiet can no longer hide a live lesson. */
 const rooms = [];
 let regOk = false, hubOk = false;
 const h = dirHash();
 if (h) {
 try {
 const j = await regPost({ a: 'lvl', h, all: 1 });
 if (j && j.ok && Array.isArray(j.live)) {
 regOk = true;
 j.live.forEach((x) => rooms.push({ room: String(x.c || '').toLowerCase(), group: x.n || '', teacher: x.t || '', at: +x.at || 0, rc: !!x.rc }));
 } else if (j && j.e) log('lvl said: ' + j.e);
 } catch (e) { log('lvl failed: ' + e.message); }
 }
 if (CFG.repKey) {
 try {
 const r = await fetch(CFG.hub + '/rep/live', { headers: { 'x-rep-key': CFG.repKey } });
 const j = await r.json();
 if (j && j.ok) {
 hubOk = true;
 (j.live || []).filter((x) => !x.closed).forEach((x) => {
 const c = String(x.room || '').toLowerCase(), nm = (x.teacher && x.teacher.name) || '';
 const have = rooms.find((y) => y.room === c);
 if (!have) rooms.push({ room: c, group: nm, teacher: nm, at: +x.at || 0, rc: false });
 else { if (!have.at) have.at = +x.at || 0; if (!have.group && nm) { have.group = nm; have.teacher = nm; } }
 });
 }
 } catch (e) { log('rep/live failed: ' + e.message); }
 }
 const src = [regOk ? 'registry' : null, hubOk ? 'rep/live' : null].filter(Boolean).join('+') || 'none';
 return { src: src, rooms: rooms };
}

/* Is a recorder already inside this room? The teacher's page reports the participants
 * to the Worker, and a recorder joins under the name "Academic Supervisor", so its
 * presence there is the signal. null = could not tell (no key, or the request failed). */
async function roomHasRecorder(room) {
 if (!CFG.repKey) return null;
 try {
  const r = await fetch(CFG.hub + '/rep/live', { headers: { 'x-rep-key': CFG.repKey } });
  const j = await r.json();
  const x = (j.live || []).find((v) => String(v.room || '').toLowerCase() === room);
  if (!x) return false;
  return (x.students || []).some((s) => String(s.name || '').trim().toLowerCase() === 'academic supervisor');
 } catch (e) { return null; }
}

/* tell the registry a recorder is inside this room, so the director stops sending more */
async function recMark(room, dh, off) {
 if (!dh || CFG.test) return;
 try { await regPost({ a: 'rec', c: room, h: dh, off: off ? 1 : 0 }, 15000); } catch (e) { /* presence is best effort */ }
}

async function dispatchRun(inputs, why) {
 if (!CFG.ghToken || !CFG.ghRepo) { log('cannot dispatch (' + why + '): no GH token in this runner'); return false; }
 const url = 'https://api.github.com/repos/' + CFG.ghRepo + '/actions/workflows/lesson-recorder.yml/dispatches';
 try {
  const r = await fetch(url, {
   method: 'POST',
   headers: { Authorization: 'Bearer ' + CFG.ghToken, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
   body: JSON.stringify({ ref: 'main', inputs: inputs })
  });
  if (r.status !== 204) { log('dispatch (' + why + ') failed: HTTP ' + r.status + ' ' + String(await r.text()).slice(0, 140)); return false; }
  return true;
 } catch (e) { log('dispatch (' + why + ') error: ' + String((e && e.message) || e).slice(0, 120)); return false; }
}

function dispatchRoom(room, maxMin) {
 return dispatchRun({ room: room, max_minutes: String(maxMin || 300), dry: '0', gen: '0', fails: '0', mode: 'record' }, 'room ' + room);
}

/* ---------- director: one long-lived run that covers every live room ---------- */
async function director() {
 const sent = {};
 log('director: watching for live rooms (fan-out max ' + CFG.fanMax + ', poll ' + CFG.pollSec + 's)');
 while (budgetLeft() > 120000) {
  let d = { src: 'none', rooms: [] };
  try { d = await liveRooms(); } catch (e) { log('director: list failed: ' + String((e && e.message) || e).slice(0, 120)); }
  const out = [];
  let dispatched = 0;
  for (const r of d.rooms) {
   if (dispatched >= CFG.fanMax) { out.push(r.room + ':over-fanout-cap'); continue; }
   if (Date.now() - (sent[r.room] || 0) < 8 * 60000) { out.push(r.room + ':sent'); continue; }
   /* the recorder writes rec_<room> into the registry while it is inside; that is the
    * authoritative answer, the page's participant list is only a fallback */
   if (r.rc) { out.push(r.room + ':rec'); continue; }
   const has = await roomHasRecorder(r.room);
   if (has) { out.push(r.room + ':in-room'); continue; }
   if (await dispatchRoom(r.room, 300)) { sent[r.room] = Date.now(); dispatched++; out.push(r.room + ':dispatched'); }
   else out.push(r.room + ':failed');
  }
  log('director (' + d.src + '): ' + (out.join(', ') || 'no live rooms') + ' · budget left ' + Math.round(budgetLeft() / 60000) + ' min');
  await sleep(CFG.pollSec * 1000);
 }
 const ok = await dispatchRun({ room: '', max_minutes: '300', dry: '0', gen: '0', fails: '0', mode: 'director' }, 'director handover');
 log('director: budget spent - handover ' + (ok ? 'dispatched' : 'failed'));
}

async function roomLive(room) {
 const L = await liveList();
 if (L) return L.rooms.some((x) => x.room === room);
 try {
 const j = await regPost({ a: 'chk', c: room }, 30000);
 if (j && j.ok) return !!j.live;
 } catch (e) {}
 return null;
}

/* live rooms with the moment the teacher last reported in (null = unknown) */
async function liveList() {
 if (CFG.test) return null;
 /* same two sources as liveRooms(): the registry on its own is not allowed to say a room is gone */
 const d = await liveRooms();
 if (!d || d.src === 'none') return null;
 return { src: d.src, rooms: d.rooms.map((x) => ({ room: String(x.room || '').toLowerCase(), at: +x.at || 0 })) };
}

/* did the teacher page report an explicit end (red button)? null = cannot tell */
async function explicitEnd(room) {
 if (CFG.test || !CFG.repKey) return null;
 try {
 const r = await fetch(CFG.hub + '/rep/live', { headers: { 'x-rep-key': CFG.repKey } });
 const j = await r.json();
 if (j && j.ok) {
 const x = (j.live || []).find((y) => String(y.room).toLowerCase() === room);
 return !!(x && x.closed);
 }
 } catch (e) {}
 return null;
}

/* ---------- recording ---------- */
async function recordRoom(pick) {
 const room = pick.room;
 const stamp = cairoStamp();
 const outDir = path.join(CFG.work, room + '-' + Date.now());
 fs.mkdirSync(outDir, { recursive: true });
 const webm = path.join(outDir, 'lesson.webm');
 const mp4 = path.join(outDir, 'lesson.mp4');
 const result = { room, group: pick.group || '', teacher: pick.teacher || '', startedAt: new Date().toISOString(), ok: false, notes: [] };
 result.lessonStart = pick.firstSeen || new Date().toISOString();

 log('opening room ' + room + ' (group: ' + (pick.group || '?') + ')');
 const hardStop = T0 + CFG.budget * 60000 - CFG.reserve * 60000;
 let feed = null; /* where every 2s chunk goes: into the live ffmpeg pipe */
 let up = null, ff = null; /* function scope: the live pipe is closed AFTER the try/finally */
 const srv = await startServer({
 root: CFG.root, outFile: webm, port: 8765, onChunk: (b) => { if (feed) feed(b); },
 extras: CFG.test ? { '/__test/mock-teacher.html': new URL('./test/mock-teacher.html', import.meta.url).pathname } : {}
 });
 const base = 'http://localhost:8765/index.html';
 let browser = null, page = null;

 try {
 browser = await puppeteer.launch({
 executablePath: CFG.chrome,
 headless: true,
 protocolTimeout: 180000,
 args: [
 '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
 '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
 '--autoplay-policy=no-user-gesture-required',
 '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
 '--disable-renderer-backgrounding', '--window-size=1280,800',
 '--disable-features=CalculateNativeWinOcclusion'
 ]
 });
 page = await browser.newPage();
 await page.setViewport({ width: 1280, height: 800 });
 const hook = fs.readFileSync(new URL('./hook.js', import.meta.url), 'utf8');
 await page.evaluateOnNewDocument("try{localStorage.setItem('itqan_nm','المسجل')}catch(e){}");
 await page.evaluateOnNewDocument(hook);
 page.on('console', (m) => { const t = m.text(); if (/error|Error|fail/.test(t)) log('[page] ' + t.slice(0, 200)); });
 page.on('dialog', (d) => { log('[page dialog] ' + d.type() + ': ' + String(d.message()).slice(0, 120)); d.dismiss().catch(() => {}); });
 page.on('pageerror', (e) => log('[page error] ' + String(e.message || e).slice(0, 200)));

 /* 1. resolve the room's public key through the page's own code */
 let key = null;
 if (CFG.test) {
 /* TEST_MODE: a mock teacher publishes a canvas + tone over the real hub, so the
 whole path (join, record, stop, convert) runs without a real lesson */
 const t = await browser.newPage();
 await t.goto(base.replace('index.html', '__test/mock-teacher.html') + '?room=' + room + '&leave=' + (process.env.TEACHER_LEAVE || '60'), { waitUntil: 'domcontentloaded' });
 for (let i = 0; i < 30 && !key; i++) { await sleep(500); key = await t.evaluate(() => (window.__MT && window.__MT.ready && window.__MT.key) || null); }
 if (!key) throw new Error('mock teacher never opened the room');
 key = { room, k: key };
 log('TEST_MODE: mock teacher in room');
 }
 await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
 for (let i = 0; i < 8 && !key; i++) {
 try {
 key = await page.evaluate(async (code) => {
 if (typeof resolveCode !== 'function') return null;
 const x = await resolveCode(code);
 return x && x.k ? { room: x.room, k: x.k } : null;
 }, room);
 } catch (e) { log('resolveCode: ' + String(e.message || e).slice(0, 120)); }
 if (!key) await sleep(5000);
 }
 if (!key) {
 /* 1 Jan: a run that was dispatched for a room can start after that room has closed -
  * the queue is not instant. That is not a fault: the lesson ended before we got there,
  * so say so and exit clean instead of turning the run red. A red run for something that
  * is not broken trains everyone to ignore red runs. */
 let stillLive = null;
 try { const L2 = await liveList(); if (L2) stillLive = L2.rooms.some((x) => x.room === room); } catch (e) {}
 if (stillLive === null) { try { const j = await regPost({ a: 'chk', c: room }, 20000); if (j && j.ok) stillLive = !!j.live; } catch (e) {} }
 if (stillLive === false) {
  log('room ' + room + ' is not live any more - closed before I got there, nothing to record');
  result.notes.push('room closed before the recorder arrived');
  return result;
 }
 throw new Error('could not resolve the room key — the teacher page is not answering the room code');
 }
 log('room key resolved');

 /* 2. open the room as the supervisor participant */
 const link = base + '?s=' + encodeURIComponent(key.room) + '&k=' + encodeURIComponent(key.k) + '&r=s&dir=1' + (pick.group ? '&n=' + encodeURIComponent(pick.group) : '');
 log('opening the room link');
 /* 31 Dec: the password has to exist BEFORE any page script runs. The page decides
 DIRM at boot from the stored password, and only DIRM builds the dv signature in
 vProof(); setting the password after load left dv null, so the teacher got a plain
 join request instead of a signed supervisor hello. evaluateOnNewDocument runs
 before the first script on every navigation. */
 if (CFG.pw) {
 await page.evaluateOnNewDocument((pw) => {
 try { localStorage.setItem('itqan_dpw', pw); sessionStorage.setItem('itqan_dpw', pw); } catch (e) {}
 }, CFG.pw);
 }
 await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 45000 });
 log('link loaded');
 await sleep(1200);
 /* belt and braces: unlock the director key explicitly, then report what the page
 actually holds. key=true means the dv signature can be built for the hello. */
 const dvProbe = await page.evaluate(async (pw) => {
 const out = { unlocked: false, key: false, dirm: null, err: '' };
 try { out.dirm = (typeof DIRM !== 'undefined') ? !!DIRM : null; } catch (e) {}
 try { await dirUnlock(pw); out.unlocked = true; } catch (e) { out.err = String((e && e.message) || e).slice(0, 80); }
 try { const k = await dirKey(); out.key = !!k; } catch (e) {}
 try { const m = document.getElementById('dirm'); if (m) m.hidden = true; } catch (e) {}
 return out;
 }, CFG.pw);
 log('supervisor sign-in: password-unlock=' + dvProbe.unlocked + ' dir-key=' + dvProbe.key + ' DIRM=' + dvProbe.dirm + (dvProbe.err ? ' err=' + dvProbe.err : ''));
 if (!dvProbe.unlocked || !dvProbe.key) log('WARNING: no director key, so the hello will carry no dv signature and the teacher will have to admit manually');
 log('calling join');
 await page.evaluate(() => { try { join('s'); } catch (e) { return String(e && e.message); } });
 log('join called');
 log('waiting for admission');

 /* 3. wait until the teacher page admits us */
 let admitted = false;
 const admitT0 = Date.now();
 const admitWait = +(process.env.ADMIT_WAIT || 90);
 for (let i = 0; i < admitWait / 2 && !admitted; i++) {
 await sleep(2000);
 try { admitted = await page.evaluate(() => (typeof admitted !== 'undefined') && !!admitted); } catch (e) {}
 }
 if (!admitted) {
 const gate = await page.evaluate(() => { const g = document.querySelector('#gt'); return g ? g.textContent : ''; }).catch(() => '');
 throw new Error('not admitted by the teacher page' + (gate ? ' — page says: ' + gate.slice(0, 120) : ''));
 }
 log('admitted into the room after ' + Math.round((Date.now() - admitT0) / 1000) + 's (' + (dvProbe.key ? 'signed supervisor hello' : 'unsigned join, manual admit') + ')');

 /* 1 Jan: two recorders inside one room made two copies of the same lesson (19:12-19:28 and
  * 19:29-19:38 on 1 Jan). The marker goes in the moment we are inside instead of 60 s later,
  * and a second supervisor already in the room means this run leaves without making a file. */
 try { await recMark(room, dirHash(), 0); } catch (e) {}
 const supCount = async () => {
  try { return await page.evaluate(() => { try { return Object.keys((typeof H !== 'undefined' && H.stu) || {}).filter((n) => /academic supervisor/i.test(n)).length; } catch (e) { return 0; } }); } catch (e) { return 0; }
 };
 let sup = await supCount();
 if (sup < 2) { await sleep(5000); sup = Math.max(sup, await supCount()); }
 /* 1 Jan 22:00 — the admission check only sees a recorder that is already inside. adcn joined
  * 32 s after this recorder and both recorded the same room for 894 of 920 s. The loop re-checks
  * every 2 minutes below; a second supervisor has to be there on two checks in a row before this
  * run gives the room up, so a teacher or supervisor who pops in for a minute does not stop it. */
 let dupStrikes = 0, lastDupCheck = Date.now();
 if (sup > 1) {
  log('another recorder is already inside room ' + room + ' (' + sup + ' supervisors) - leaving without recording');
  return { room: room, recStart: new Date().toISOString(), recStop: new Date().toISOString(), bytes: 0, chunks: 0, seconds: 0, notes: ['another recorder was already inside - no file made'], skipped: 'second recorder' };
 }

 /* 01.54: the notice is lit on the teacher page by this page's hello (rec:1 on the supervisor
 path), and the teacher's own broadcast carries it to every admitted student. Calling recMark here
 only ever set st.rec on this headless page and broadcast to nobody, which is why the old line
 "shown on teacher + students" was false. Say what this page can actually see, and call the rest
 unknown. The proof is rec:1 in the lesson record, not a line in this log. */
 try {
 const notice = await page.evaluate(() => { try {
 const hasMark = (typeof recMark === 'function');
 let dv = null; try { dv = (typeof DIRM !== 'undefined') ? !!DIRM : null } catch (e) {}
 let mine = null; try { mine = (typeof st !== 'undefined' && st && typeof st.rec !== 'undefined') ? (st.rec | 0) : null } catch (e) {}
 return { hasMark, dv, mine };
 } catch (e) { return { err: String((e && e.message) || e).slice(0, 80) } } });
 result.notice = notice;
 log('recording notice: UNKNOWN from here (supervisor page dir=' + notice.dv + ', recMark=' + notice.hasMark +
 ') — the badge renders on the teacher page; the proof is rec:1 in the lesson record');
 } catch (e) { log('recording notice probe failed: ' + String((e && e.message) || e).slice(0, 90)) }

 /* 4. start recording */
 await page.evaluate(() => { try { const b = document.body; b.click(); } catch (e) {} });
 const started = await page.evaluate((o) => window.__REC.start(o), { vb: CFG.vb, ab: CFG.ab, fps: CFG.fps });
 if (!started || !started.ok) throw new Error('recorder did not start: ' + JSON.stringify(started));
 log('recording: ' + started.mime + ' ' + started.w + 'x' + started.h + '@' + started.fps + ' ' + started.vb / 1000 + 'k/' + started.ab / 1000 + 'k');
 result.recStart = new Date().toISOString();

 /* live delivery: the same bytes are piped through ffmpeg into a fragmented MP4 and pushed
 to Drive in 1.5 MB pieces while the lesson is still running, so a killed runner leaves a
 playable file behind instead of nothing. The local WebM stays as the fallback. */
 const LIVE_UPLOAD = false; /* 01.60: the streaming uploader created the Drive row before any bytes existed, so a lesson could end with an empty file on Drive. Convert and verify first, then create the row. */
 const dh = dirHash();
 const grp = (pick.group || '').replace(/[\\:*?"<>|]/g, '_').trim() || 'حصة';
 const folder = grp + ' (' + room.toUpperCase() + ')/' + stamp;
 const fname = grp + '_' + stamp + (result.dup ? '_DUP' : '') + '.mp4';
 if (LIVE_UPLOAD && dh && !CFG.test) {
 up = new StreamUploader({ reg: CFG.reg, room, hash: dh, folder, name: fname, mime: 'video/mp4', log });
 ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error',
 '-f', 'webm', '-i', 'pipe:0',
 '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-crf', '27', '-pix_fmt', 'yuv420p',
 '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
 '-c:a', 'aac', '-b:a', '64k', '-ac', '1',
 '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-flush_packets', '1', '-f', 'mp4', 'pipe:1'],
 { stdio: ['pipe', 'pipe', 'pipe'] });
 ff.stdout.on('data', (d) => up.push(d));
 ff.stderr.on('data', (d) => { const t = String(d); if (/error|invalid|failed/i.test(t)) log('[ffmpeg] ' + t.slice(0, 200)); });
 ff.on('error', (e) => { log('ffmpeg pipe failed: ' + e.message); feed = null; });
 ff.stdin.on('error', () => {});
 feed = (b) => { try { if (ff && ff.stdin.writable) ff.stdin.write(b); } catch (e) {} };
 log('live upload armed: ' + folder + '/' + fname);
 }

 /* 5. watch the room. Closing rules (product rule, 31 Dec 2026):
 * - explicit red button -> stop now, upload now
 * - refresh / tab closed and the teacher is back within 3 min -> same file, nothing stops
 * - teacher gone for 3 min -> stop and upload
 * A dropped connection or a vanished track is never a close signal, so nothing here
 * keys off the media path; only the room's own "closed" report or a 3 minute absence. */
 let lastSeenAt = 0, hadRoom = false, awaySince = 0, lastBytes = 0, lastMark = 0;
 let lastGrowBytes = -1, stallSince = 0;
 const AWAY_STOP_MS = +(process.env.AWAY_MINUTES || 3) * 60000;
 const startDeadlineMax = Date.now() + CFG.maxMin * 60000;
 const deadline = Math.min(startDeadlineMax, hardStop);
 for (;;) {
 await sleep(CFG.pollSec * 1000);
 const st = await page.evaluate(() => ({
 admitted: (typeof admitted !== 'undefined') && !!admitted,
 rec: window.__REC.status()
 })).catch(() => null);
 const L = await liveList();
 const rec = L ? L.rooms.find((x) => x.room === room) : null;
 if (rec) { hadRoom = true; lastSeenAt = rec.at || Date.now(); }
 const end = await explicitEnd(room);
 if (st && st.rec && st.rec.bytes !== lastBytes) lastBytes = st.rec.bytes;

 /* the page itself reported the red button */
 if (end === true) { result.notes.push('explicit end (page reported closed)'); break; }
 /* 1 Jan: "the room vanished from the list" is not a stop signal any more. It ended five
  * sessions of one live lesson on 1 Jan (18:51, 19:28, 19:38) because the registry marker
  * expires 150 s after the page's last heartbeat while the room itself is still up, and the
  * old window here was 120 s. A recording now ends only on the hub's closed flag (the page
  * sets it on the red button - explicitEnd() above) or on 3 minutes with no teacher inside.
  * A vanished listing is still printed in the t+ line below, it just no longer ends a lesson. */

 /* 1 Jan 22:00: a second recorder that joined after us is invisible to the admission check.
  * Re-check every 2 minutes; two strikes = give the room up, keep what we have and name it _DUP
  * so the uploader keeps the longer file instead of passing two copies off as one lesson. */
 if (Date.now() - lastDupCheck > 120000) {
  lastDupCheck = Date.now();
  const nowSup = await supCount();
  /* 1 Jan 22:12: log who the other supervisor is, by name and peer id, so a real lesson tells
   * us how to tell a second recorder from a human supervisor instead of guessing by the name. */
  if (nowSup > 1) {
   dupStrikes++;
   let who = '';
   try { who = await page.evaluate(() => JSON.stringify(Object.values((typeof conns !== 'undefined' && conns) || {}).filter((o) => o && /academic supervisor|المسجل/i.test(String(o.name || ''))).map((o) => ({ n: String(o.name || '').slice(0, 24), id: String((o.c && o.c.peer) || o.peer || '').slice(0, 24), sid: String(o.sid || '').slice(0, 8) })))); } catch (e) {}
   log('second recorder check: ' + nowSup + ' supervisors in the room (strike ' + dupStrikes + '/2) ' + who);
  }
  else dupStrikes = 0;
  if (dupStrikes >= 2) {
   result.dup = true;
   result.notes.push('left the room: a second recorder is inside (' + nowSup + ' supervisors)');
   log('a second recorder is inside room ' + room + ' - stopping, the file will be marked DUP');
   break;
  }
 }

 /* presence = the room connection itself. The registry listing is only used for the
 explicit-end fast path above, so a registry hiccup can never end a recording. */
 const present = !!(st && st.admitted);
 if (present) result.wasAdmitted = true;
 if (present) awaySince = 0;
 else if (!awaySince) awaySince = Date.now();

 const mins = Math.round((Date.now() - Date.parse(result.recStart)) / 60000);
 if (Date.now() - lastMark > 60000) { lastMark = Date.now(); recMark(room, dh, 0); }
 log('t+' + mins + 'm · ' + Math.round(lastBytes / 1024) + ' KB · in-room=' + (st && st.admitted) + ' · listed=' + !!rec + (awaySince ? ' · away ' + Math.round((Date.now() - awaySince) / 1000) + 's' : '') + ' · tracks=' + (st && st.rec ? st.rec.videoLive + 'v/' + st.rec.audioLive + 'a' : '?') + (st && st.rec && st.rec.detail && st.rec.detail.length ? ' · ' + st.rec.detail.join(' ') : ''));

 /* 1 Jan: a dead feed looks exactly like a quiet lesson until you look at the bytes.
  * The room can stop sending while its page stays alive and keeps heartbeating, which is
  * what happened in shk7 at 11:53: two recorders lost every track at the same second and
  * recorded a blank placeholder for 15 more minutes. If the file has not grown for
  * MEDIA_STALL_SEC, stop and mark it partial so a half lesson is never passed off as one. */
 if (lastBytes > lastGrowBytes) { lastGrowBytes = lastBytes; stallSince = 0; }
 else if (!stallSince) stallSince = Date.now();
 if (stallSince && Date.now() - stallSince >= CFG.stallSec * 1000) {
  result.partial = true;
  result.notes.push('media stalled ' + Math.round(CFG.stallSec / 60) + ' min - partial');
  log('media stalled: no new bytes for ' + CFG.stallSec + 's - stopping, the file will be marked PARTIAL');
  break;
 }

 if (awaySince && Date.now() - awaySince >= AWAY_STOP_MS) { result.notes.push('teacher away ' + Math.round(AWAY_STOP_MS / 60000) + ' min'); break; }
 if (Date.now() > deadline) {
  /* say which limit stopped it: a lesson cut by the runner budget is a coverage bug,
   * a lesson cut by MAX_MINUTES is the runaway guard doing its job */
  const byMax = (deadline === startDeadlineMax);
  result.notes.push(byMax ? 'hit MAX_MINUTES' : 'hit runner budget (' + CFG.budget + ' min - ' + CFG.reserve + ' reserve)');
  break;
 }
 }

 /* 01.54: no recMark(0) from here either — the teacher page clears the badge by itself once
 this supervisor connection is gone (10-second safety timer). */
 let stopped = {};
 try { stopped = await page.evaluate(() => window.__REC.stop()); }
 catch (e) { log('stop: the page did not answer (' + String((e && e.message) || e).slice(0, 90) + ') — converting what we already have'); }
 result.recStop = new Date().toISOString();
 recMark(room, dh, 1);
 result.bytes = stopped.bytes;
 result.chunks = stopped.chunks;
 result.seconds = Math.round((Date.parse(result.recStop) - Date.parse(result.recStart)) / 1000);
 log('stopped: ' + Math.round(stopped.bytes / 1048576) + ' MB in ' + result.seconds + 's, ' + stopped.chunks + ' chunks, sent ' + stopped.sent);
 } finally {
 try { if (browser) await browser.close(); } catch (e) {}
 try { srv.server.close(); } catch (e) {}
 }

 /* close the pipe and let the last pieces land */
 let live = null;
 if (ff) {
 try { await new Promise((res) => { const t = setTimeout(res, 60000); ff.on('close', () => { clearTimeout(t); res(); }); try { ff.stdin.end(); } catch (e) { res(); } }); } catch (e) {}
 }
 /* the name is sent to Drive when the first chunk opens the session, so this only takes
  * effect when a second recorder showed up before anything was streamed */
 if (up && result.dup && !up.session) up.name = up.name.replace(/\.mp4$/, '_DUP.mp4');
 if (up) { live = await up.finish(); log('live upload: ' + JSON.stringify(live).slice(0, 160)); }

 const sink = srv.stats();
 result.bytes = Math.max(result.bytes || 0, sink.bytes);
 result.seconds = result.seconds || Math.round((Date.now() - Date.parse(result.recStart || result.startedAt)) / 1000);
 if (!fs.existsSync(webm) || fs.statSync(webm).size < 20000) {
 result.error = 'no usable recording (' + (fs.existsSync(webm) ? fs.statSync(webm).size : 0) + ' bytes)';
 log(result.error);
 return result;
 }

 if (live && live.ok && (live.bytes || 0) >= 20000 && !live.id) {
 log('FAILED: the uploader accepted ' + live.bytes + ' bytes but returned no file id - the recording is NOT on Drive');
 result.error = 'upload finished without a file id';
 return result;
 }
 if (live && live.ok && (live.bytes || 0) >= 20000) {
 /* the file is already on Drive: verify the local copy for the record, then stop */
 result.drive = { folder: up.folder, name: up.name, fileId: live.id || '', url: live.id ? 'https://drive.google.com/file/d/' + live.id + '/view' : '' };
 result.ok = true;
 result.mp4 = { bytes: live.bytes, pieces: live.pieces };
 try {
 const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', webm]).toString());
 const v = (probe.streams || []).find((x) => x.codec_type === 'video');
 const a = (probe.streams || []).find((x) => x.codec_type === 'audio');
 result.mp4.durationSec = Math.round(+probe.format.duration || 0);
 result.mp4.video = v ? v.codec_name + ' ' + v.width + 'x' + v.height : null;
 result.mp4.audio = a ? a.codec_name + ' ' + a.channels + 'ch' : null;
 } catch (e) {}
 log('delivered live: ' + Math.round(live.bytes / 1048576 * 10) / 10 + ' MB in ' + live.pieces + ' pieces');
 return result;
 }

 /* 6. fallback: MP4 + verification, then a normal upload */
 log('converting to MP4');
 execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm,
 '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p',
 '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
 const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', mp4]).toString());
 const v = (probe.streams || []).find((s) => s.codec_type === 'video');
 const a = (probe.streams || []).find((s) => s.codec_type === 'audio');
 result.mp4 = { bytes: fs.statSync(mp4).size, durationSec: Math.round(+probe.format.duration || 0), video: v ? v.codec_name + ' ' + v.width + 'x' + v.height : null, audio: a ? a.codec_name + ' ' + a.channels + 'ch' : null };
 log('mp4: ' + Math.round(result.mp4.bytes / 1048576 * 10) / 10 + ' MB, ' + result.mp4.durationSec + 's, ' + result.mp4.video + ', ' + result.mp4.audio);
 /* 01.60: nothing reaches Drive unless there is a real, decodable file behind it */
 if (!result.mp4.bytes || result.mp4.bytes < 20000 || !result.mp4.durationSec || !result.mp4.video) {
 result.error = 'conversion produced no usable mp4 (' + result.mp4.bytes + ' bytes, ' + result.mp4.durationSec + 's, ' + result.mp4.video + ') — nothing uploaded, no Drive row';
 log(result.error);
 return result;
 }

 /* audio must not be silent: measure the mean volume of the actual file */
 try {
 const vol = execFileSync('ffmpeg', ['-hide_banner', '-i', mp4, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }).toString();
 } catch (e) { /* ffmpeg writes the report to stderr and exits 0; execFileSync throws only on failure */ }
 const volTxt = (() => {
 try {
 const r = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -i "' + mp4 + '" -af volumedetect -f null - 2>&1 || true']).toString();
 const m = /mean_volume:\s*(-?[\d.]+) dB/.exec(r);
 const mx = /max_volume:\s*(-?[\d.]+) dB/.exec(r);
 return { mean: m ? +m[1] : null, max: mx ? +mx[1] : null };
 } catch (e) { return { mean: null, max: null }; }
 })();
 result.audioLevel = volTxt;
 log('audio level: mean ' + volTxt.mean + ' dB, max ' + volTxt.max + ' dB');

 /* 7. deliver to Drive through the existing Apps Script */
 const h = dirHash();
 if (CFG.test) { result.notes.push('TEST_MODE: skipped upload'); return result; }
 if (!h) { result.error = 'no ITQAN_DIR_PW / ITQAN_DIR_H secret — recorded but not uploaded'; return result; }
 const free = await freeSpace(CFG.reg);
 if (free >= 0) log('Drive free space: ' + Math.round(free / 1073741824 * 10) / 10 + ' GB');
 const group = (pick.group || '').replace(/[\\:*?"<>|]/g, '_').trim() || 'حصة';
 const folder = group + ' (' + room.toUpperCase() + ')/' + stamp;
 const name = group + '_' + stamp + (result.dup ? '_DUP' : '') + (result.partial ? '_PARTIAL' : '') + '.mp4';
 try {
 const up = await uploadFile({ reg: CFG.reg, room, hash: h, folder, name, mime: 'video/mp4', file: mp4, log });
 result.drive = { folder, name, fileId: up.id || '', url: up.id ? 'https://drive.google.com/file/d/' + up.id + '/view' : '' };
 result.ok = !!(up.id || up.size === result.mp4.bytes);
 log('uploaded to Drive: ' + (result.drive.url || '(no id returned)'));
 } catch (e) {
 result.error = 'upload failed: ' + String(e.message || e);
 log(result.error);
 }

 /* state 3 only: the teacher left and never came back, so no page is left to say so */
 const abandoned = result.wasAdmitted && result.notes.some((n) => /teacher away/i.test(n)) && (result.seconds || 0) >= 60;
 if (abandoned && CFG.mail && !CFG.test) {
 const endIso = result.recStop || new Date().toISOString();
 const minutes = Math.max(1, Math.round((Date.parse(endIso) - Date.parse(result.lessonStart)) / 60000));
 const msg = endedMessage({
 room: room.toUpperCase(), teacher: result.teacher, group: group,
 startIso: result.lessonStart, endIso, minutes,
 uploaded: !!(result.drive && (result.drive.fileId || result.ok)),
 driveUrl: (result.drive && result.drive.url) || '',
 fileNote: result.error || ''
 });
 const m = await sendEndedEmail({ reg: CFG.reg, recKey: CFG.recKey, subject: '⚠️ الحصة انتهت من غير إغلاق — ' + room.toUpperCase() + ' — ' + minutes + ' دقيقة', message: msg, log });
 result.endedEmail = m;
 }
 return result;
}

function cairoStamp(d = new Date()) {
 const p = (n) => String(n).padStart(2, '0');
 const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
 const g = (t) => (s.find((x) => x.type === t) || {}).value;
 return g('year') + '-' + g('month') + '-' + g('day') + '_' + p(+g('hour')) + '-' + g('minute');
}

/* ---------- main ---------- */
/* One runner keeps working: it watches, records a lesson, then goes back to watching
 * until its time budget is nearly gone. The workflow keeps a replacement queued, so the
 * handover is the only moment without a recorder. */
function budgetLeft() { return T0 + CFG.budget * 60000 - Date.now(); }

async function waitForRoom(maxWaitMs, lastEnd) {
 const until = Date.now() + Math.max(0, maxWaitMs);
 while (Date.now() < until) {
 const d = await liveRooms();
 const rooms = d.rooms.filter((x) => {
 const ended = lastEnd[x.room];
 /* just finished this room in this run: skip until its heartbeat is newer than our stop */
 if (ended && (Date.now() - ended < 180000 || (x.at || 0) <= ended)) return false;
 return true;
 });
 log('live rooms (' + d.src + '): ' + (rooms.map((x) => x.room + '/' + (x.group || '?')).join(', ') || 'none') + ' · budget left ' + Math.round(budgetLeft() / 60000) + ' min');
 const pick = rooms[0];
 if (pick) { pick.firstSeen = new Date(pick.at || Date.now()).toISOString(); return pick; }
 await sleep(CFG.pollSec * 1000);
 }
 return null;
}

async function main() {
 const summary = { at: new Date().toISOString(), budgetMinutes: CFG.budget, watchSeconds: CFG.watchSec, jobs: [], error: '' };

 if (!CFG.test && (CFG.pw || CFG.hash)) { try { CFG.hash = await resolveDirHash(); } catch (e) { log('dir auth probe error: ' + String((e && e.message) || e).slice(0, 90)); } }

 /* the director only needs the registry list and the dispatch token */
 if (CFG.mode === 'director') { await director(); return; }

 if (!CFG.pw && !CFG.hash && !CFG.test) {
 log('ITQAN_DIR_PW is not set: the recorder cannot sign in as the supervisor participant, so it cannot join a room.');
 summary.error = 'missing ITQAN_DIR_PW';
 }

 /* ---------- dry run: detect only ---------- */
 if (CFG.dry) {
  const seen = [];
  const until = Date.now() + CFG.watchSec * 1000;
  const srcTally = {};
  const srcDetail = [];
  let cycles = 0;
  const firstAt = new Date().toISOString();
  while (Date.now() < until) {
   cycles++;
   let d = { src: 'none', rooms: [] };
   try { d = await liveRooms(); } catch (e) { log('DRY detect error: ' + String((e && e.message) || e).slice(0, 120)); }
   srcTally[d.src] = (srcTally[d.src] || 0) + 1;
   srcDetail.push({ at: new Date().toISOString(), src: d.src, rooms: d.rooms.map((r) => r.room) });
   log('DRY ' + d.src + ': ' + (d.rooms.map((r) => r.room + '/' + (r.group || '?')).join(', ') || 'none'));
   for (const r of d.rooms) {
    const k = r.room + '|' + (r.at || 0);
    if (!seen.some((x) => x.k === k)) {
     seen.push({ k, room: r.room, group: r.group || '', teacher: r.teacher || '', at: r.at || 0, atISO: new Date(r.at || Date.now()).toISOString(), firstSeen: new Date().toISOString(), src: d.src });
    }
   }
   if (Date.now() + CFG.pollSec * 1000 >= until) break;
   await sleep(CFG.pollSec * 1000);
  }
  const out = { dry: 1, firstAt, lastAt: new Date().toISOString(), watchSeconds: CFG.watchSec, cycles, srcTally, srcDetail, src: (seen[0] && seen[0].src) || Object.keys(srcTally).join('+') || 'none', roomsSeen: seen.length, rooms: seen };
  fs.mkdirSync(CFG.work, { recursive: true });
  fs.writeFileSync(path.join(CFG.work, 'dryrun.json'), JSON.stringify(out, null, 2));
  log('DRY summary: ' + JSON.stringify(out));
  return;
 }

 const lastEnd = {};
 if (CFG.room) {
  /* never send a second recorder into a room that already has one */
  const has = await roomHasRecorder(CFG.room);
  if (has) { log('room ' + CFG.room + ' already has a recorder in it - not joining'); return; }
  log('ROOM=' + CFG.room + ' given, skipping detection');
 summary.jobs.push(await recordRoom({ room: CFG.room, group: '', teacher: '' }, lastEnd));
 } else if (summary.error) {
 /* nothing to do without the credential */
 } else {
 for (;;) {
 const left = budgetLeft();
 if (left < CFG.minLesson * 60000) { log('run budget spent (' + Math.round(left / 60000) + ' min left) — handing over to the next run'); break; }
 const pick = await waitForRoom(Math.min(CFG.watchSec * 1000, left - CFG.minLesson * 60000), lastEnd);
 /* no room in this slice: go straight back to watching. The budget check at the top of
 the loop is the only thing that ends the run, so WATCH_SECONDS never makes it leave. */
 if (!pick) continue;
 const res = await recordRoom(pick, lastEnd);
 summary.jobs.push(res);
 if (res.recStop) lastEnd[pick.room] = Date.parse(res.recStop);
 log('lesson done (' + (res.notes || []).join(', ') + ') — back to watching, ' + Math.round(budgetLeft() / 60000) + ' min left');
 }
 }

 const last = summary.jobs[summary.jobs.length - 1] || null;
 summary.result = last;
 fs.mkdirSync(CFG.work, { recursive: true });
 fs.writeFileSync(path.join(CFG.work, 'summary.json'), JSON.stringify(summary, null, 2));

 const rows = summary.jobs.map((r) => '| ' + r.room + ' | ' + (r.group || '?') + ' | ' + Math.round((r.bytes || 0) / 1048576) + ' MB | ' + (r.seconds || 0) + 's | ' + (r.mp4 ? r.mp4.durationSec + 's ' + r.mp4.video + ' / ' + r.mp4.audio : '-') + ' | ' + (r.drive ? (r.drive.url || 'uploaded') : (r.error || '-')) + ' | ' + ((r.notes || []).join(', ') || '-') + ' |');
 if (process.env.GITHUB_STEP_SUMMARY) {
 fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n### Itqan lesson recorder\n\nbudget ' + CFG.budget + ' min, ' + summary.jobs.length + ' lesson(s) this run\n\n| room | group | recorded | length | file | Drive | notes |\n|---|---|---|---|---|---|---|\n' + (rows.join('\n') || '| - | - | - | - | - | no room opened | - |') + '\n');
 }
 log('summary: ' + JSON.stringify(last || summary.error || 'idle'));

 if (!CFG.keep) {
 try {
 for (const d of fs.readdirSync(CFG.work)) {
 const p = path.join(CFG.work, d);
 if (fs.statSync(p).isDirectory()) {
 for (const f of fs.readdirSync(p)) { try { fs.unlinkSync(path.join(p, f)); } catch (e) {} }
 try { fs.rmdirSync(p); } catch (e) {}
 }
 }
 } catch (e) {}
 }
 process.exitCode = 0;
}

main().catch((e) => { log('FATAL ' + String((e && e.stack) || e)); process.exitCode = 1; });

