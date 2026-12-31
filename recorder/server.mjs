/* Local origin for the recorder.
 *
 * The Itqan Worker only accepts requests from two origins: the GitHub Pages site
 * and http://localhost:8765 (see ORIGINS in cf-worker/src/index.js). Serving the
 * checked-out page here keeps the recorder same-origin with the chunk sink, so no
 * CORS and no mixed-content problem, and the branch's page is what gets recorded.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8'
};

export function startServer({ root, outFile, port = 8765, extras = {}, onChunk = null }) {
  const chunks = [];
  let bytes = 0;
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, Buffer.alloc(0));

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__rec/chunk' && req.method === 'POST') {
      const parts = [];
      req.on('data', (d) => parts.push(d));
      req.on('end', () => {
        const buf = Buffer.concat(parts);
        fs.appendFileSync(outFile, buf);
        if (onChunk) { try { onChunk(buf); } catch (e) {} }
        chunks.push(buf.length);
        bytes += buf.length;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, bytes }));
      });
      return;
    }
    if (url.pathname === '/__rec/status') {      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, chunks: chunks.length, bytes }));
      return;
    }
    let p = decodeURIComponent(url.pathname);
    if (extras[p]) {
      const f = extras[p];
      fs.readFile(f, (err, data) => {
        if (err) { res.writeHead(404); return res.end('404'); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(data);
      });
      return;
    }
    if (p === '/' || p === '') p = '/index.html';
    const file = path.join(root, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end('no'); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, stats: () => ({ chunks: chunks.length, bytes }) }));
  });
}
