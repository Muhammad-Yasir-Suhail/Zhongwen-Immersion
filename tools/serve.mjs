// Tiny dependency-free static server. Usage: node tools/serve.mjs [port]
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = +process.argv[2] || 8652;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.gz': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };

import { aiProxy, ttsProxy, ytProxy, ytHasCC, ytCaptions } from './handlers.mjs';

http.createServer((req, res) => {
  if (new URL(req.url, 'http://x').pathname === '/yt-hascc') { ytHasCC(req, res).catch(() => { try { res.writeHead(502).end('{}'); } catch { /* already closed */ } }); return; }
  if (new URL(req.url, 'http://x').pathname === '/yt-captions') { ytCaptions(req, res).catch(e => { try { res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message })); } catch { /* already closed */ } }); return; }
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/ai-proxy') { aiProxy(req, res).catch(() => { try { res.end(); } catch { /* already closed */ } }); return; }
  if (p === '/yt-proxy') { ytProxy(req, res).catch(() => { try { res.writeHead(502).end(); } catch { /* already closed */ } }); return; }
  if (p === '/tts') { ttsProxy(req, res).catch(() => { try { res.writeHead(502).end(); } catch { /* already closed */ } }); return; }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  if (!file.startsWith(root) || file.includes(`${path.sep}tools${path.sep}`)) { res.writeHead(403).end(); return; }
  let st; try { st = statSync(file); } catch { res.writeHead(404).end('not found'); return; }
  if (st.isDirectory()) { res.writeHead(302, { Location: p + '/' }).end(); return; }
  const lm = st.mtime.toUTCString();
  if (req.headers['if-modified-since'] === lm) { res.writeHead(304).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Last-Modified': lm, 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Port ${port} is already in use: Zhongwen Immersion is probably already running. Open http://localhost:${port} or close the other window first.`);
}).listen(port, '127.0.0.1', () => console.log(`Zhongwen Immersion running at http://localhost:${port}`));
