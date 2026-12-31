/* Local end-to-end test (no lesson needed):
 *   - a mock teacher page publishes a canvas + a 440 Hz tone over the real Cloudflare
 *     hub/SFU (libs/hub.js, the same transport the app uses)
 *   - the real index.html joins that room in headless Chrome as a participant
 *   - the recorder hook captures what the room sends, ffmpeg makes the MP4
 *   - ffprobe + volumedetect verify duration, streams and that audio is not silent
 *
 *   node recorder/test/run-local-test.mjs [seconds]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';

const ROOT = path.resolve(process.env.REPO_ROOT || '/tmp/rec/repo');
const SEC = +(process.argv[2] || 35);
const ROOM = 'rct1';
const OUT = '/tmp/itqan-rec-test';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUT, { recursive: true });
const webm = path.join(OUT, 'test.webm');
const mp4 = path.join(OUT, 'test.mp4');
const srv = await startServer({ root: ROOT, outFile: webm, port: 8765, extras: { '/__test/mock-teacher.html': new URL('./mock-teacher.html', import.meta.url).pathname } });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  protocolTimeout: 180000,
  args: [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--window-size=1280,800'
  ]
});

let ok = false;
try {
  /* --- mock teacher --- */
  const t = await browser.newPage();
  t.on('console', (m) => { const x = m.text(); if (/mock|hub|error/i.test(x)) log('[teacher] ' + x.slice(0, 160)); });
  await t.goto('http://localhost:8765/__test/mock-teacher.html?room=' + ROOM, { waitUntil: 'domcontentloaded' });
  let key = null;
  for (let i = 0; i < 30 && !key; i++) { await sleep(500); key = await t.evaluate(() => (window.__MT && window.__MT.ready && window.__MT.key) || null); }
  if (!key) throw new Error('mock teacher never opened the room');
  log('mock teacher ready, room key ' + key.slice(0, 12) + '…');

  /* --- the real page as a participant --- */
  const p = await browser.newPage();
  await p.setViewport({ width: 1280, height: 800 });
  p.on('pageerror', (e) => log('[page error] ' + String(e.message || e).slice(0, 200)));
  await p.evaluateOnNewDocument(fs.readFileSync(new URL('../hook.js', import.meta.url), 'utf8'));
  await p.evaluateOnNewDocument("try{localStorage.setItem('itqan_nm','Test Student')}catch(e){}");
  const link = 'http://localhost:8765/index.html?s=' + ROOM + '&k=' + key + '&r=s&n=Test';
  await p.goto(link, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(2000);
  await p.evaluate(() => join('s')).catch(() => {});
  await p.click('#jgo').catch(() => {});
  let admitted = false;
  for (let i = 0; i < 30 && !admitted; i++) { await sleep(1000); admitted = await p.evaluate(() => (typeof admitted !== 'undefined') && !!admitted); }
  log('admitted=' + admitted);
  if (!admitted) throw new Error('page never got admitted: ' + (await p.evaluate(() => (document.querySelector('#gt') || {}).textContent || '')));

  const started = await p.evaluate(() => window.__REC.start({ vb: 180000, ab: 32000, fps: 8 }));
  log('recorder: ' + JSON.stringify(started));
  for (let i = 0; i < SEC; i += 5) {
    await sleep(5000);
    const st = await p.evaluate(() => window.__REC.status());
    log('t+' + (i + 5) + 's  ' + Math.round(st.bytes / 1024) + ' KB  tracks ' + st.videoLive + 'v/' + st.audioLive + 'a  ac=' + st.ac + '  err=' + (st.error || '-'));
  }
  const st = await p.evaluate(() => window.__REC.stop());
  log('stopped: ' + st.chunks + ' chunks, ' + st.bytes + ' bytes, sent ' + st.sent);
  const teacher = await t.evaluate(() => window.__MT);
  log('teacher: calls=' + teacher.calls + '  log=' + teacher.log.slice(-4).join(' | '));

  const size = fs.statSync(webm).size;
  log('webm ' + Math.round(size / 1024) + ' KB');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', mp4]).toString());
  const vol = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -i "' + mp4 + '" -af volumedetect -f null - 2>&1 || true']).toString();
  const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(vol);
  const max = /max_volume:\s*(-?[\d.]+) dB/.exec(vol);
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  const out = {
    mp4Bytes: fs.statSync(mp4).size,
    durationSec: Math.round(+probe.format.duration || 0),
    video: v && v.codec_name + ' ' + v.width + 'x' + v.height,
    audio: a && a.codec_name + ' ' + a.channels + 'ch',
    meanVolumeDb: mean ? +mean[1] : null,
    maxVolumeDb: max ? +max[1] : null,
    audioNotSilent: !!(mean && +mean[1] > -60)
  };
  ok = !!v && !!a && out.audioNotSilent && out.durationSec >= SEC - 10;
  log('RESULT ' + JSON.stringify(out));
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ ok, out, teacherLog: teacher.log }, null, 2));
  log(ok ? 'PASS' : 'FAIL');
} catch (e) {
  log('TEST ERROR ' + String((e && e.stack) || e));
} finally {
  try { await browser.close(); } catch (e) {}
  srv.server.close();
}
process.exit(ok ? 0 : 1);
