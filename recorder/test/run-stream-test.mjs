/* Verifies the live (during-lesson) upload pipeline without touching Drive:
 *   recorded chunks -> ffmpeg pipe -> fragmented MP4 file
 * then checks (a) the whole file plays, (b) a truncated prefix still plays, which is what a
 * killed runner would leave behind.
 *   node recorder/test/run-stream-test.mjs [seconds]
 */
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';

const ROOT = '/tmp/rec/src', SEC = +(process.argv[2] || 40), ROOM = 'rct2';
const OUT = '/tmp/itqan-stream-test';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
const mp4 = OUT + '/live.mp4';
const webm = OUT + '/raw.webm';

let ff = null, bytes = 0, pieces = 0;
const srv = await startServer({ root: ROOT, outFile: webm, port: 8765,
  extras: { '/__test/mock-teacher.html': '/workspace/itqan-recorder/recorder/test/mock-teacher.html' },
  onChunk: (b) => { try { if (ff && ff.stdin.writable) ff.stdin.write(b); } catch (e) {} } });

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
let ok = false;
try {
  const t = await b.newPage();
  await t.goto('http://localhost:8765/__test/mock-teacher.html?room=' + ROOM, { waitUntil: 'domcontentloaded' });
  let key = null; for (let i = 0; i < 30 && !key; i++) { await sleep(500); key = await t.evaluate(() => window.__MT && window.__MT.ready && window.__MT.key); }
  const p = await b.newPage();
  await p.evaluateOnNewDocument(fs.readFileSync(new URL('../hook.js', import.meta.url), 'utf8'));
  await p.goto('http://localhost:8765/index.html?s=' + ROOM + '&k=' + key + '&r=s&n=T', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await p.evaluate(() => join('s')).catch(() => {});
  let admitted = false; for (let i = 0; i < 25 && !admitted; i++) { await sleep(1000); admitted = await p.evaluate(() => (typeof admitted !== 'undefined') && !!admitted); }
  if (!admitted) throw new Error('not admitted');

  /* the live pipeline: same ffmpeg arguments record.mjs uses */
  ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'webm', '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-crf', '27', '-pix_fmt', 'yuv420p',
    '-g', '48', '-keyint_min', '48', '-sc_threshold', '0', '-c:a', 'aac', '-b:a', '64k', '-ac', '1',
    '-movflags', '+frag_keyframe+empty_moov+default_base_moof', '-flush_packets', '1', '-f', 'mp4', 'pipe:1'],
    { stdio: ['pipe', 'pipe', 'pipe'] });
  const out = fs.createWriteStream(mp4);
  ff.stdout.pipe(out);
  ff.stderr.on('data', (d) => log('[ff] ' + String(d).slice(0, 160)));
  ff.on('error', (e) => log('ffmpeg failed: ' + e.message));

  await p.evaluate(() => window.__REC.start({ vb: 180000, ab: 24000, fps: 8 }));
  for (let i = 0; i < SEC; i += 5) {
    await sleep(5000);
    const sz = fs.existsSync(mp4) ? fs.statSync(mp4).size : 0;
    log('t+' + (i + 5) + 's  live mp4 on disk: ' + Math.round(sz / 1024) + ' KB');
  }
  await p.evaluate(() => window.__REC.stop());
  await new Promise((r) => { ff.on('close', r); ff.stdin.end(); setTimeout(r, 20000); });
  await sleep(800);

  const size = fs.statSync(mp4).size;
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', mp4]).toString());
  const v = probe.streams.find((s) => s.codec_type === 'video'), a = probe.streams.find((s) => s.codec_type === 'audio');
  const vol = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -i "' + mp4 + '" -af volumedetect -f null - 2>&1 || true']).toString();
  const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(vol);

  /* what a killed runner leaves: cut the file in the middle of a fragment */
  const cut = Math.floor(size * 0.6);
  fs.writeFileSync(OUT + '/truncated.mp4', fs.readFileSync(mp4).subarray(0, cut));
  const tprobe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', OUT + '/truncated.mp4']).toString());
  const tv = tprobe.streams.find((s) => s.codec_type === 'video'), ta = tprobe.streams.find((s) => s.codec_type === 'audio');

  const res = { full: { bytes: size, video: v && v.codec_name + ' ' + v.width + 'x' + v.height, audio: a && a.codec_name, meanDb: mean ? +mean[1] : null },
    truncated: { bytes: cut, video: tv ? tv.codec_name : null, audio: ta ? ta.codec_name : null } };
  ok = !!(v && a && mean && +mean[1] > -60 && tv && ta);
  log('RESULT ' + JSON.stringify(res));
  fs.writeFileSync(OUT + '/result.json', JSON.stringify({ ok, res }, null, 2));
  log(ok ? 'PASS' : 'FAIL');
} catch (e) { log('TEST ERROR ' + String(e && e.stack || e)); }
finally { try { await b.close(); } catch (e) {} srv.server.close(); }
process.exit(ok ? 0 : 1);
