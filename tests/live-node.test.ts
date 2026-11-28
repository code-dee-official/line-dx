import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeHandler } from '../src/live/node';

let close: (() => void) | undefined;
afterEach(() => close?.());

async function serve(handle: (req: Request) => Promise<Response>, maxBytes?: number) {
  const server = createServer(createNodeHandler({ handle }, 'http://localhost', maxBytes));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => server.close();
  return (server.address() as AddressInfo).port;
}

/** Raw HTTP so we can see repeated headers exactly as a browser would. */
function call(port: number, options: { method?: string; headers?: Record<string, string | string[]>; body?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/api/x?y=1', method: options.method ?? 'GET', headers: options.headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end(options.body);
  });
}

describe('Node HTTP bridge', () => {
  it('keeps multiple Set-Cookie headers separate', async () => {
    const port = await serve(async () => {
      const headers = new Headers({ location: '/' });
      headers.append('set-cookie', 'a=1; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT');
      headers.append('set-cookie', 'b=; Path=/; Max-Age=0');
      return new Response(null, { status: 302, headers });
    });
    const res = await call(port);
    expect(res.status).toBe(302);
    expect(res.headers['set-cookie']).toEqual(['a=1; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT', 'b=; Path=/; Max-Age=0']);
  });

  it('forwards method, URL, cookies, origin and body', async () => {
    let seen: { method: string; url: string; cookie: string | null; origin: string | null; body: string } | undefined;
    const port = await serve(async (req) => {
      seen = { method: req.method, url: req.url, cookie: req.headers.get('cookie'), origin: req.headers.get('origin'), body: await req.text() };
      return Response.json({ ok: true });
    });
    const res = await call(port, { method: 'POST', headers: { cookie: 'a=1; b=2', origin: 'http://localhost', 'content-type': 'application/json' }, body: '{"x":"ไทย"}' });
    expect(res.body).toBe('{"ok":true}');
    expect(seen).toEqual({ method: 'POST', url: 'http://localhost/api/x?y=1', cookie: 'a=1; b=2', origin: 'http://localhost', body: '{"x":"ไทย"}' });
  });

  it('rejects oversized bodies before calling the app', async () => {
    let called = false;
    const port = await serve(async () => { called = true; return new Response('ok'); }, 100);
    const res = await call(port, { method: 'POST', body: 'x'.repeat(500) });
    expect(res.status).toBe(413);
    expect(called).toBe(false);
  });
});
