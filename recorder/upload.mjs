/* Drive delivery through the existing Apps Script (apps-script/registry.gs).
 *
 * Same protocol the page already uses for browser recordings:
 *   {a:'start'}  -> {s: sessionId}          (Drive resumable upload session)
 *   {a:'chunk'}  -> {ok, done, id}          (1.5 MB base64 pieces)
 * Auth is hOk_(room, h): either the room's own fingerprint or the director
 * fingerprint (script property dir_h = sha256('itqan-dir|' + director password)).
 * A recorder has no room fingerprint, so it uses the director one. That is the
 * same value the supervisor login uses, so the recorder needs one secret only.
 */
import fs from 'node:fs';

const CHUNK = 1572864; /* 6 x 256 KiB, same piece size the page uses */

/* 1 Jan: the recording itself can go to a different Apps Script than the registry.
   The registry stays where it is (rooms, codes, homework, PDFs, mail); only the bytes
   of the recording move, so the Drive file is created by the account that owns the
   uploader - that is what moves the storage quota. Unset = everything on the registry. */
let UP_URL = '';
export function setUploadUrl(u) { UP_URL = String(u || '').trim(); }

async function post(url, body, timeoutMs = 120000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      signal: ac.signal,
      redirect: 'follow'
    });
    const txt = await r.text();
    let j = null;
    try { j = JSON.parse(txt); } catch (e) { throw new Error('bad json ' + r.status + ' ' + txt.slice(0, 120)); }
    return j;
  } catch (e) {
    throw new Error(ac.signal.aborted ? 'timeout' : String((e && e.message) || e));
  } finally {
    clearTimeout(t);
  }
}

export async function freeSpace(reg) {
  try {
    const j = await post(reg, { a: 'sp' }, 30000);
    return j && typeof j.free === 'number' ? j.free : -1;
  } catch (e) { return -1; }
}

export async function uploadFile({ reg, room, hash, folder, name, mime, file, log = () => {} }) {
  reg = UP_URL || reg;
  const size = fs.statSync(file).size;
  if (!size) throw new Error('empty file');
  let session = null;
  for (let attempt = 0; attempt < 3 && !session; attempt++) {
    const j = await post(reg, { a: 'start', c: room, h: hash, f: folder, name, m: mime });
    if (j && j.ok && j.s) session = j.s;
    else {
      const err = String((j && j.e) || 'start');
      if (/auth/i.test(err)) throw new Error('upload rejected (auth): the director fingerprint in ITQAN_DIR_PW/ITQAN_DIR_H does not match dir_h on the Apps Script');
      log('start failed: ' + err + ' (attempt ' + (attempt + 1) + ')');
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  if (!session) throw new Error('could not open a Drive upload session');

  const fd = fs.openSync(file, 'r');
  try {
    let off = 0, lastOk = Date.now();
    while (off < size) {
      const len = Math.min(CHUNK, size - off);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, off);
      const st = off, en = off + len - 1, last = en >= size - 1;
      const body = {
        a: 'chunk', c: room, h: hash, s: session, st, en,
        tot: last ? String(size) : '*',
        d: buf.toString('base64'),
        m: mime
      };
      let done = false, id = '';
      for (let attempt = 0; attempt < 6 && !done; attempt++) {
        try {
          const j = await post(reg, body);
          if (j && j.ok) { done = !!j.done; id = j.id || ''; break; }
          const err = String((j && j.e) || 'chunk');
          if (/session/i.test(err)) throw new Error('session lost');
          if (/auth/i.test(err)) throw new Error('auth');
          throw new Error(err);
        } catch (e) {
          const msg = String((e && e.message) || e);
          if (msg === 'auth') throw new Error('upload rejected (auth)');
          if (msg === 'session lost' || /^(chunk|drive) (4\d\d|5\d\d)/.test(msg)) {
            /* ask Drive how many bytes it really has, then continue from there */
            try {
              const st2 = await post(reg, { a: 'status', c: room, h: hash, s: session });
              if (st2 && st2.ok && st2.done) return { id: st2.id || '', size, restarted: false };
              if (st2 && st2.ok && typeof st2.r === 'number' && st2.r > off) { off = st2.r; lastOk = Date.now(); break; }
            } catch (x) {}
            throw new Error('upload session lost at ' + off + ' of ' + size);
          }
          log('chunk ' + off + ' failed: ' + msg + ' (attempt ' + (attempt + 1) + ')');
          await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        }
      }
      if (!done) { off += len; lastOk = Date.now(); log('uploaded ' + Math.round(off / 1048576) + ' / ' + Math.round(size / 1048576) + ' MB'); }
      else return { id, size, restarted: false };
      if (Date.now() - lastOk > 30 * 60000) throw new Error('upload stalled');
    }
    return { id: '', size, restarted: false };
  } finally {
    fs.closeSync(fd);
  }
}

/* ---------- live streaming upload ----------
 * The lesson goes to Drive while it is still being recorded, in the same 1.5 MB pieces the
 * browser recorder uses. If the runner dies mid-lesson the pieces already accepted by Drive
 * stay on Google's side, and the Apps Script's upSweep closes the session on whatever
 * arrived. One file, no second copy to conflict with the final one.
 */
export class StreamUploader {
  constructor({ reg, room, hash, folder, name, mime, log = () => {}, piece = CHUNK }) {
    reg = UP_URL || reg;
    this.reg = reg; this.room = room; this.hash = hash; this.folder = folder;
    this.name = name; this.mime = mime; this.log = log; this.piece = piece;
    this.session = null; this.off = 0; this.buf = [];
    this.bufLen = 0; this.busy = 0; this.error = ''; this.done = false;
    this.id = ''; this.pieces = 0; this.t0 = Date.now();
  }

  async _session() {
    if (this.session) return this.session;
    const j = await post(this.reg, { a: 'start', c: this.room, h: this.hash, f: this.folder, name: this.name, m: this.mime });
    if (!j || !j.ok || !j.s) throw new Error('start ' + String((j && j.e) || ''));
    this.session = j.s;
    this.log('drive session open for ' + this.name);
    return this.session;
  }

  async _send(buf, last) {
    const s = await this._session();
    const st = this.off, en = st + buf.length - 1;
    for (let i = 0; i < 6; i++) {
      try {
        const j = await post(this.reg, { a: 'chunk', c: this.room, h: this.hash, s, st, en, tot: last ? String(en + 1) : '*', d: buf.toString('base64'), m: this.mime });
        if (j && j.ok) {
          this.off = en + 1; this.pieces++;
          if (j.done) { this.done = true; this.id = j.id || ''; }
          if (last) { this.done = true; this.id = j.id || this.id; }
          return true;
        }
        const e = String((j && j.e) || 'chunk');
        if (/session/i.test(e)) throw new Error('session lost');
        if (/auth/i.test(e)) throw new Error('auth');
        throw new Error(e);
      } catch (e) {
        const m = String((e && e.message) || e);
        if (m === 'auth') { this.error = 'upload rejected (auth)'; return false; }
        if (m === 'session lost') { this.error = 'drive session lost at ' + this.off + ' bytes'; return false; }
        this.log('live piece ' + st + ' failed: ' + m + ' (try ' + (i + 1) + ')');
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
    this.error = 'piece ' + st + ' gave up';
    return false;
  }

  /* called with every 2 second chunk as it is written to disk */
  push(buf) {
    if (this.error || this.done) return;
    this.buf.push(buf); this.bufLen += buf.length;
    this._pump();
  }

  async _pump() {
    if (this.busy || this.error || this.done) return;
    if (this.bufLen < this.piece) return;
    this.busy = 1;
    try {
      const all = Buffer.concat(this.buf);
      const head = all.subarray(0, this.piece);
      const rest = all.subarray(this.piece);
      this.buf = rest.length ? [rest] : []; this.bufLen = rest.length;
      await this._send(head, false);
      if (this.pieces % 10 === 0) this.log('live upload: ' + Math.round(this.off / 1048576) + ' MB on Drive (' + this.pieces + ' pieces)');
    } finally { this.busy = 0; }
    if (this.bufLen >= this.piece) this._pump();
  }

  async finish() {
    /* drain whatever the pump was doing, then send the tail as the last piece */
    for (let i = 0; i < 600 && this.busy; i++) await new Promise((r) => setTimeout(r, 200));
    if (this.error) return { ok: false, error: this.error, bytes: this.off };
    if (!this.off && !this.bufLen) return { ok: false, error: 'nothing recorded', bytes: 0 };
    const all = Buffer.concat(this.buf); this.buf = []; this.bufLen = 0;
    if (all.length) {
      const ok = await this._send(all, true);
      if (!ok) return { ok: false, error: this.error, bytes: this.off };
    } else if (this.session) {
      /* everything was already sent in full pieces: close the file with an empty tail */
      const ok = await this._send(Buffer.alloc(0), true);
      if (!ok) return { ok: false, error: this.error, bytes: this.off };
    }
    return { ok: true, id: this.id, bytes: this.off, pieces: this.pieces, seconds: Math.round((Date.now() - this.t0) / 1000) };
  }
}
