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
