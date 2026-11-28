import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveApp, createLiveStore, createNodeHandler } from '../dist/live/server.js';

const root = fileURLToPath(new URL('..', import.meta.url));
// Deliberately no shell evaluation/interpolation. Environment variables override .env.
try {
  for (const line of (await readFile(join(root, '.env'), 'utf8')).split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    process.env[match[1]] = value;
  }
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const port = Number(process.env.PORT ?? 5173);
const host = process.env.HOST ?? '127.0.0.1';
const origin = process.env.LINE_DX_ORIGIN ?? 'http://localhost:' + port;
const app = createLiveApp({
  origin,
  loginChannelId: process.env.LINE_LOGIN_CHANNEL_ID,
  loginChannelSecret: process.env.LINE_LOGIN_CHANNEL_SECRET,
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  oaBasicId: process.env.LINE_OA_BASIC_ID,
  dailyLimit: Number(process.env.LINE_DX_DAILY_LIMIT ?? 100),
}, { store: createLiveStore(resolve(root, process.env.LINE_DX_DATA_FILE ?? '.line-dx/live.json')) });
const handleLive = createNodeHandler(app, origin);
const dir = join(root, 'site');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url ?? '/', origin);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) { await handleLive(req, res); return; }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
    let path = resolve(dir, '.' + decodeURIComponent(url.pathname));
    const rel = relative(dir, path);
    if (rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')) { res.writeHead(403); res.end(); return; }
    if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
    const data = await readFile(path);
    res.writeHead(200, { 'content-type': (types[extname(path)] ?? 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found');
  }
});
server.listen(port, host, () => {
  console.log('line-dx Studio → ' + origin);
  console.log('LINE callback → ' + origin + '/auth/line/callback');
  console.log('Owner setup → ' + origin + '/setup.html');
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(); });
