import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createLiveApp, createLiveStore, type LiveStore } from '../src/live/server';

const ORIGIN = 'http://localhost:5173';
const CHANNEL = '1234567890';
const ALICE = 'U' + 'a'.repeat(32);
const BOB = 'U' + 'b'.repeat(32);
const flex = { type: 'flex', altText: 'Test', contents: { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'Secret menu' }] } } };
const config = { origin: ORIGIN, loginChannelId: CHANNEL, loginChannelSecret: 'secret', channelAccessToken: 'bot-token', oaBasicId: '@linedx', dailyLimit: 100 };

interface Call { url: string; init: RequestInit; body: string }
/** Minimal stand-in for api.line.me with hooks for failure scenarios. */
function fakeLine() {
  const state = {
    calls: [] as Call[],
    friends: new Set([ALICE, BOB]),
    nextUser: ALICE,
    nonceOverride: undefined as string | undefined,
    audOverride: undefined as string | undefined,
    tokenStatus: 200,
    validateStatus: 200,
    onValidate: undefined as (() => Promise<void>) | undefined,
    push: [] as Array<() => Response | Promise<Response>>,
    acceptedKeys: new Set<string>(),
  };
  const codes = new Map<string, string>();
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const body = init.body instanceof URLSearchParams ? init.body.toString() : String(init.body ?? '');
    state.calls.push({ url, init, body });
    const path = new URL(url).pathname;
    const form = new URLSearchParams(body);
    const headers = new Headers(init.headers);
    if (path === '/oauth2/v2.1/token') {
      if (state.tokenStatus !== 200) return new Response('{}', { status: state.tokenStatus });
      const user = codes.get(form.get('code')!) ?? state.nextUser;
      return Response.json({ access_token: 'at-' + user, id_token: 'id-' + user, expires_in: 2_592_000 });
    }
    if (path === '/oauth2/v2.1/verify') {
      const user = form.get('id_token')!.slice(3);
      return Response.json({
        iss: 'https://access.line.me', sub: user, aud: state.audOverride ?? form.get('client_id'),
        exp: Math.floor(Date.now() / 1000) + 3600, nonce: state.nonceOverride ?? form.get('nonce'), name: user === ALICE ? 'Alice' : 'Bob',
      });
    }
    if (path === '/friendship/v1/status') {
      const user = headers.get('authorization')!.slice('Bearer at-'.length);
      return Response.json({ friendFlag: state.friends.has(user) });
    }
    if (path === '/v2/bot/message/validate/push') {
      await state.onValidate?.();
      if (state.validateStatus === 400) return Response.json({ message: 'bad', details: [{ message: 'must be specified', property: 'messages[0].altText' }] }, { status: 400 });
      return new Response('{}', { status: state.validateStatus });
    }
    if (path === '/v2/bot/message/push') {
      const key = headers.get('x-line-retry-key')!;
      const next = state.push.shift();
      if (next) return next();
      if (state.acceptedKeys.has(key)) return Response.json({ message: 'The retry key is already accepted' }, { status: 409, headers: { 'x-line-accepted-request-id': 'req-1' } });
      state.acceptedKeys.add(key);
      return Response.json({ sentMessages: [{ id: '1' }] });
    }
    return new Response('not found', { status: 404 });
  }) as typeof globalThis.fetch;
  return { state, fetch, codes };
}

function cookiesFrom(response: Response): Record<string, string> {
  return Object.fromEntries(response.headers.getSetCookie().map((line) => {
    const [pair] = line.split(';');
    const i = pair!.indexOf('=');
    return [pair!.slice(0, i), pair!.slice(i + 1)];
  }));
}

let line: ReturnType<typeof fakeLine>;
let now: number;
let store: LiveStore;
let app: ReturnType<typeof createLiveApp>;

beforeEach(() => {
  line = fakeLine();
  now = Date.UTC(2026, 10, 28, 3);
  store = createLiveStore();
  app = createLiveApp(config, { store, fetch: line.fetch, now: () => now });
});

const get = (path: string, cookie = '') => app.handle(new Request(ORIGIN + path, { headers: cookie ? { cookie } : {} }));

async function startLogin(query = '') {
  const res = await get('/auth/line' + query);
  expect(res.status).toBe(302);
  const auth = new URL(res.headers.get('location')!);
  return { auth, browser: cookiesFrom(res).line_dx_login!, state: auth.searchParams.get('state')! };
}

async function login(user = ALICE, query = '') {
  line.state.nextUser = user;
  const { browser, state } = await startLogin(query);
  const res = await get('/auth/line/callback?code=c&state=' + state, 'line_dx_login=' + browser);
  const cookie = 'line_dx_session=' + cookiesFrom(res).line_dx_session;
  const session = await (await get('/api/live/session', cookie)).json() as { csrf: string; recipients: Array<{ id: string; name: string }>; grants: Array<{ id: string }> };
  return { res, cookie, session };
}

function post(path: string, who: { cookie: string; session: { csrf: string } }, body?: unknown, extra: Record<string, string> = {}, method = 'POST') {
  return app.handle(new Request(ORIGIN + path, {
    method,
    headers: { cookie: who.cookie, origin: ORIGIN, 'x-csrf-token': who.session.csrf, 'content-type': 'application/json', ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
}
const send = (who: Awaited<ReturnType<typeof login>>, body: Record<string, unknown>) =>
  post('/api/live/send', who, { requestId: crypto.randomUUID(), recipientId: 'self', messages: [flex], ...body });
const pushes = () => line.state.calls.filter((call) => call.url.endsWith('/v2/bot/message/push'));

describe('live config', () => {
  it('reports disabled without credentials and refuses login and mutations', async () => {
    const off = createLiveApp({ origin: ORIGIN });
    expect(await (await off.handle(new Request(ORIGIN + '/api/live/config'))).json()).toMatchObject({ enabled: false, addFriendUrl: null });
    expect((await off.handle(new Request(ORIGIN + '/auth/line'))).status).toBe(503);
  });

  it('requires HTTPS outside localhost and an origin without a path', () => {
    expect(() => createLiveApp({ origin: 'http://example.com' })).toThrow(/HTTPS/);
    expect(() => createLiveApp({ origin: 'https://example.com/studio' })).toThrow();
    expect(() => createLiveApp({ origin: 'https://example.com' })).not.toThrow();
  });

  it('uses __Host- Secure cookies on HTTPS', async () => {
    const secure = createLiveApp({ ...config, origin: 'https://studio.example' }, { fetch: line.fetch });
    const res = await secure.handle(new Request('https://studio.example/auth/line'));
    const [cookie] = res.headers.getSetCookie();
    expect(cookie).toMatch(/^__Host-line_dx_login=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
  });
});

describe('LINE Login', () => {
  it('starts an authorization code flow with PKCE, state, nonce and bot_prompt', async () => {
    const { auth } = await startLogin();
    expect(auth.origin + auth.pathname).toBe('https://access.line.me/oauth2/v2.1/authorize');
    const p = auth.searchParams;
    expect(p.get('response_type')).toBe('code');
    expect(p.get('client_id')).toBe(CHANNEL);
    expect(p.get('redirect_uri')).toBe(ORIGIN + '/auth/line/callback');
    expect(p.get('scope')).toBe('openid profile');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(p.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get('nonce')).toMatch(/^[0-9a-f]{64}$/);
    expect(p.get('bot_prompt')).toBe('aggressive');
  });

  it('logs in, sends verifier and nonce to LINE, and sets two cookies', async () => {
    const { res, session } = await login();
    expect(res.headers.get('location')).toBe('/?connected=1');
    const set = res.headers.getSetCookie();
    expect(set).toHaveLength(2);
    expect(set[0]).toMatch(/^line_dx_session=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax/);
    expect(set[1]).toMatch(/^line_dx_login=; .*Max-Age=0/);
    const token = new URLSearchParams(line.state.calls.find((c) => c.url.endsWith('/token'))!.body);
    expect(token.get('code_verifier')).toMatch(/^[0-9a-f]{64}$/);
    const verify = new URLSearchParams(line.state.calls.find((c) => c.url.endsWith('/verify'))!.body);
    expect(verify.get('nonce')).toMatch(/^[0-9a-f]{64}$/);
    expect(session).toMatchObject({ user: { name: 'Alice', friend: true }, recipients: [{ id: 'self', name: 'Alice' }] });
  });

  it('rejects a callback from another browser (state cookie mismatch)', async () => {
    const { state } = await startLogin();
    const res = await get('/auth/line/callback?code=c&state=' + state, 'line_dx_login=' + 'f'.repeat(64));
    expect(res.headers.get('location')).toBe('/?auth_error=state');
    expect(line.state.calls.some((c) => c.url.endsWith('/token'))).toBe(false);
  });

  it('rejects state replay and expired state', async () => {
    const { browser, state } = await startLogin();
    await get('/auth/line/callback?code=c&state=' + state, 'line_dx_login=' + browser);
    const replay = await get('/auth/line/callback?code=c&state=' + state, 'line_dx_login=' + browser);
    expect(replay.headers.get('location')).toBe('/?auth_error=state');
    const second = await startLogin();
    now += 11 * 60_000;
    const expired = await get('/auth/line/callback?code=c&state=' + second.state, 'line_dx_login=' + second.browser);
    expect(expired.headers.get('location')).toBe('/?auth_error=state');
  });

  it('reports a cancelled login without exchanging a code', async () => {
    const { browser, state } = await startLogin();
    const res = await get('/auth/line/callback?error=access_denied&state=' + state, 'line_dx_login=' + browser);
    expect(res.headers.get('location')).toBe('/?auth_error=cancelled');
    expect(line.state.calls).toHaveLength(0);
  });

  it('rejects nonce and audience mismatches and failed token exchange', async () => {
    for (const tweak of [() => { line.state.nonceOverride = 'x'; }, () => { line.state.audOverride = '999'; }, () => { line.state.tokenStatus = 400; }]) {
      line.state.nonceOverride = undefined; line.state.audOverride = undefined; line.state.tokenStatus = 200;
      tweak();
      const { res } = await login();
      expect(res.headers.get('location')).toBe('/?auth_error=failed');
      expect(res.headers.getSetCookie().some((c) => c.startsWith('line_dx_session='))).toBe(false);
    }
  });

  it('logs out and invalidates the session', async () => {
    const alice = await login();
    expect((await post('/api/live/logout', alice)).status).toBe(200);
    expect(await (await get('/api/live/session', alice.cookie)).json()).toEqual({ user: null });
  });

  it('expires sessions', async () => {
    const alice = await login();
    now += 8 * 3_600_000 + 1;
    expect((await send(alice, {})).status).toBe(401);
  });
});

describe('CSRF and origin', () => {
  it('rejects mutations without matching Origin or CSRF token', async () => {
    const alice = await login();
    expect((await post('/api/live/send', alice, {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('/api/live/send', alice, {}, { 'x-csrf-token': 'nope' })).status).toBe(403);
    expect((await post('/api/live/send', { cookie: '', session: alice.session }, {})).status).toBe(401);
    expect(pushes()).toHaveLength(0);
  });
});

describe('send', () => {
  it('pushes to the signed-in user only, ignoring any "to" in the body', async () => {
    const alice = await login();
    const res = await send(alice, { to: BOB });
    expect(await res.json()).toEqual({ accepted: true });
    const [push] = pushes();
    expect(JSON.parse(push!.body).to).toBe(ALICE);
    expect(new Headers(push!.init.headers).get('x-line-retry-key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Headers(push!.init.headers).get('authorization')).toBe('Bearer bot-token');
  });

  it('validates locally and with LINE before pushing', async () => {
    const alice = await login();
    const local = await send(alice, { messages: [{ type: 'text', text: 'hi' }] });
    expect(local.status).toBe(422);
    line.state.validateStatus = 400;
    const remote = await send(alice, {});
    expect(remote.status).toBe(422);
    expect(await remote.json()).toMatchObject({ code: 'LINE_VALIDATION', details: [{ path: 'messages[0].altText', message: 'must be specified' }] });
    expect(pushes()).toHaveLength(0);
  });

  it('requires friendship with the OA for self-sends', async () => {
    line.state.friends.delete(ALICE);
    const alice = await login();
    expect(await (await send(alice, {})).json()).toMatchObject({ code: 'ADD_FRIEND' });
  });

  it('is idempotent per requestId and refuses a changed payload', async () => {
    const alice = await login();
    const requestId = crypto.randomUUID();
    expect(await (await send(alice, { requestId })).json()).toEqual({ accepted: true });
    expect(await (await send(alice, { requestId })).json()).toEqual({ accepted: true, duplicate: true });
    expect(pushes()).toHaveLength(1);
    const changed = await send(alice, { requestId, messages: [{ ...flex, altText: 'Other' }] });
    expect(await changed.json()).toMatchObject({ code: 'REQUEST_CHANGED' });
  });

  it('turns a timeout into an uncertain result and retries with the same retry key', async () => {
    const alice = await login();
    const requestId = crypto.randomUUID();
    line.state.push.push(() => { line.state.acceptedKeys.add(new Headers(pushes().at(-1)!.init.headers).get('x-line-retry-key')!); throw new Error('timeout'); });
    const first = await send(alice, { requestId });
    expect(first.status).toBe(502);
    expect(await first.json()).toMatchObject({ code: 'SEND_UNCERTAIN' });
    const retry = await send(alice, { requestId });
    expect(await retry.json()).toEqual({ accepted: true });
    const keys = pushes().map((call) => new Headers(call.init.headers).get('x-line-retry-key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('marks a 4xx push as failed and refuses to retry it', async () => {
    const alice = await login();
    const requestId = crypto.randomUUID();
    line.state.push.push(() => Response.json({ message: 'bad' }, { status: 400 }));
    expect(await (await send(alice, { requestId })).json()).toMatchObject({ code: 'LINE_REJECTED' });
    expect(await (await send(alice, { requestId })).json()).toMatchObject({ code: 'REQUEST_FAILED' });
    expect(pushes()).toHaveLength(1);
  });

  it('rejects concurrent duplicate clicks of the same request', async () => {
    const alice = await login();
    const requestId = crypto.randomUUID();
    let release!: () => void;
    line.state.onValidate = () => new Promise((resolve) => { release = resolve; });
    const first = send(alice, { requestId });
    await new Promise((r) => setTimeout(r, 0));
    line.state.onValidate = undefined;
    const second = await send(alice, { requestId });
    expect(await second.json()).toMatchObject({ code: 'SEND_PENDING' });
    release();
    expect(await (await first).json()).toEqual({ accepted: true });
    expect(pushes()).toHaveLength(1);
  });

  it('limits each sender to 10 requests per hour and enforces the daily quota', async () => {
    const alice = await login();
    for (let i = 0; i < 10; i++) expect((await send(alice, {})).status).toBe(200);
    expect(await (await send(alice, {})).json()).toMatchObject({ code: 'SEND_LIMIT' });
    const small = createLiveApp({ ...config, dailyLimit: 1 }, { fetch: line.fetch, now: () => now });
    app = small;
    const bob = await login(BOB);
    expect((await send(bob, {})).status).toBe(200);
    expect((await send(bob, {})).status).toBe(429);
  });
});

describe('invitations and recipients', () => {
  async function invite(owner: Awaited<ReturnType<typeof login>>) {
    const res = await post('/api/live/invites', owner);
    const data = await res.json() as { url: string; expiresAt: number };
    return { ...data, token: new URL(data.url).searchParams.get('invite')! };
  }

  it('lets a friend opt in with explicit consent, once', async () => {
    const alice = await login();
    const link = await invite(alice);
    expect(link.url.startsWith(ORIGIN + '/?invite=')).toBe(true);
    expect(link.expiresAt).toBe(now + 15 * 60_000);
    expect(await (await get('/api/live/invite?token=' + link.token)).json()).toMatchObject({ ownerName: 'Alice', own: false });

    const bob = await login(BOB, '?invite=' + link.token);
    expect(bob.res.headers.get('location')).toBe('/?invite=' + link.token);
    expect(await (await post('/api/live/invite/accept', bob, { token: link.token })).json()).toMatchObject({ code: 'CONSENT_REQUIRED' });
    expect(await (await post('/api/live/invite/accept', bob, { token: link.token, consent: true })).json()).toEqual({ accepted: true, ownerName: 'Alice' });
    expect((await post('/api/live/invite/accept', bob, { token: link.token, consent: true })).status).toBe(404);

    const owner = await (await get('/api/live/session', alice.cookie)).json() as { recipients: Array<{ id: string; name: string }> };
    expect(owner.recipients.map((r) => r.name)).toEqual(['Alice', 'Bob']);
    const grants = await (await get('/api/live/session', bob.cookie)).json() as { grants: Array<{ name: string }> };
    expect(grants.grants).toEqual([expect.objectContaining({ name: 'Alice' })]);
  });

  it('rejects expired invites, own invites and invites to non-friends', async () => {
    const alice = await login();
    const own = await invite(alice);
    expect(await (await post('/api/live/invite/accept', alice, { token: own.token, consent: true })).json()).toMatchObject({ code: 'OWN_INVITE' });
    line.state.friends.delete(BOB);
    const bob = await login(BOB);
    expect(await (await post('/api/live/invite/accept', bob, { token: own.token, consent: true })).json()).toMatchObject({ code: 'ADD_FRIEND' });
    now += 15 * 60_000 + 1;
    expect((await get('/api/live/invite?token=' + own.token)).status).toBe(404);
    const start = await get('/auth/line?invite=' + own.token);
    expect(start.headers.get('location')).toBe('/?auth_error=invite');
  });

  it('only lets the owner send to a recipient, and stops after revocation', async () => {
    const alice = await login();
    const link = await invite(alice);
    const bob = await login(BOB);
    await post('/api/live/invite/accept', bob, { token: link.token, consent: true });
    const recipientId = ((await (await get('/api/live/session', alice.cookie)).json()) as { recipients: Array<{ id: string }> }).recipients[1]!.id;

    expect(await (await send(bob, { recipientId })).json()).toMatchObject({ code: 'RECIPIENT_NOT_ALLOWED' });
    expect(await (await send(alice, { recipientId })).json()).toEqual({ accepted: true });
    expect(JSON.parse(pushes().at(-1)!.body).to).toBe(BOB);

    expect((await post('/api/live/recipients/' + recipientId, bob, undefined, {}, 'DELETE')).status).toBe(200);
    expect(await (await send(alice, { recipientId })).json()).toMatchObject({ code: 'RECIPIENT_NOT_ALLOWED' });
    expect(pushes()).toHaveLength(1);
  });

  it('does not push if consent is withdrawn while LINE validates', async () => {
    const alice = await login();
    const link = await invite(alice);
    const bob = await login(BOB);
    await post('/api/live/invite/accept', bob, { token: link.token, consent: true });
    const recipientId = ((await (await get('/api/live/session', alice.cookie)).json()) as { recipients: Array<{ id: string }> }).recipients[1]!.id;
    line.state.onValidate = async () => { await post('/api/live/recipients/' + recipientId, bob, undefined, {}, 'DELETE'); };
    expect(await (await send(alice, { recipientId })).json()).toMatchObject({ code: 'RECIPIENT_NOT_ALLOWED' });
    expect(pushes()).toHaveLength(0);
  });

  it('caps additional recipients at 10 without replacing earlier ones', async () => {
    const alice = await login();
    store.update((data) => {
      for (let i = 0; i < 10; i++) data.recipients.push({ id: crypto.randomUUID(), owner: ALICE, ownerName: 'Alice', userId: 'U' + String(i).repeat(32), name: 'R' + i, createdAt: now });
    });
    expect(await (await post('/api/live/invites', alice)).json()).toMatchObject({ code: 'RECIPIENT_LIMIT' });
    expect(store.read().recipients).toHaveLength(10);
  });

  it('prevents another sender from deleting someone else\'s recipient', async () => {
    const alice = await login();
    const link = await invite(alice);
    const bob = await login(BOB);
    await post('/api/live/invite/accept', bob, { token: link.token, consent: true });
    const recipientId = store.read().recipients[0]!.id;
    store.update((data) => { data.recipients[0]!.userId = 'U' + 'c'.repeat(32); }); // Bob is no longer the recipient
    expect((await post('/api/live/recipients/' + recipientId, bob, undefined, {}, 'DELETE')).status).toBe(404);
  });
});

describe('JSON store', () => {
  it('persists atomically without tokens or Flex content', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'line-dx-'));
    const file = join(dir, 'live.json');
    app = createLiveApp(config, { store: createLiveStore(file), fetch: line.fetch, now: () => now });
    const alice = await login();
    await send(alice, {});
    const saved = readFileSync(file, 'utf8');
    expect(saved).not.toContain('at-' + ALICE);
    expect(saved).not.toContain('bot-token');
    expect(saved).not.toContain('Secret menu');
    expect(JSON.parse(saved).receipts[0].status).toBe('accepted');
    expect(readdirSync(dir)).toEqual(['live.json']);
    expect(createLiveStore(file).read().receipts).toHaveLength(1);
  });

  it('refuses an unknown file format instead of overwriting it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'line-dx-'));
    const file = join(dir, 'live.json');
    createLiveStore(file).update(() => undefined);
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    raw.version = 2;
    writeFileSync(file, JSON.stringify(raw));
    expect(() => createLiveStore(file)).toThrow(/format/);
  });
});
