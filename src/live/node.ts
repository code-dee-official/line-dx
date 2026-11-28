import type { IncomingMessage, ServerResponse } from 'node:http';

export interface FetchHandler {
  handle(request: Request): Promise<Response>;
}

/** Convert a Node request into a Fetch Request. Rejects bodies over `maxBytes` with `null`. */
export async function toFetchRequest(req: IncomingMessage, origin: string, maxBytes = 300_000): Promise<Request | null> {
  const url = new URL(req.url ?? '/', origin);
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > maxBytes) return null;
    chunks.push(chunk);
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    headers.set(key, Array.isArray(value) ? value.join(key === 'cookie' ? '; ' : ', ') : value);
  }
  const method = req.method ?? 'GET';
  return new Request(url, { method, headers, ...(['GET', 'HEAD'].includes(method) ? {} : { body: Buffer.concat(chunks) }) });
}

/** Write a Fetch Response to Node, keeping every Set-Cookie header separate. */
export async function sendFetchResponse(res: ServerResponse, response: Response): Promise<void> {
  response.headers.forEach((value, key) => { if (key !== 'set-cookie') res.setHeader(key, value); });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.writeHead(response.status);
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Node `http` adapter for a Fetch-style app such as `createLiveApp`. */
export function createNodeHandler(app: FetchHandler, origin: string, maxBytes = 300_000) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const request = await toFetchRequest(req, origin, maxBytes);
    if (!request) {
      res.writeHead(413, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ code: 'PAYLOAD_TOO_LARGE', message: 'ข้อความใหญ่เกิน ' + Math.round(maxBytes / 1000) + ' KB' }));
      return;
    }
    await sendFetchResponse(res, await app.handle(request));
  };
}
