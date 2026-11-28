import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { validateMessages } from '../liff/messages';
import { createLiveStore, type LiveStore } from './store';

export { createLiveStore } from './store';
export { createNodeHandler, sendFetchResponse, toFetchRequest } from './node';
export type { FetchHandler } from './node';
export type { LiveStore } from './store';

export interface LiveConfig {
  origin: string;
  loginChannelId?: string;
  loginChannelSecret?: string;
  channelAccessToken?: string;
  oaBasicId?: string;
  dailyLimit?: number;
}
export interface LiveOptions {
  store?: LiveStore;
  fetch?: typeof fetch;
  now?: () => number;
}
interface Session {
  userId: string;
  name: string;
  friend: boolean;
  accessToken: string;
  csrf: string;
  expiresAt: number;
}
interface Challenge {
  browser: string;
  verifier: string;
  nonce: string;
  invite: string;
  expiresAt: number;
}
class LiveError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const token = () => randomBytes(32).toString('hex');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const equal = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const inviteToken = /^[0-9a-f]{64}$/;

/** Fetch-style HTTP handler. Mount only on the same origin as the Playground. */
export function createLiveApp(config: LiveConfig, options: LiveOptions = {}) {
  const origin = new URL(config.origin).origin;
  if (config.origin !== origin) throw new Error('LINE_DX_ORIGIN must be an origin without a path or trailing slash.');
  const secure = origin.startsWith('https://');
  if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)) {
    throw new Error('Live send requires HTTPS outside localhost.');
  }
  const dailyLimit = config.dailyLimit ?? 100;
  if (!Number.isSafeInteger(dailyLimit) || dailyLimit < 1) throw new Error('dailyLimit must be a positive integer.');
  const enabled = Boolean(config.loginChannelId && config.loginChannelSecret && config.channelAccessToken && config.oaBasicId);
  if (config.oaBasicId && !/^@?[a-zA-Z0-9._-]{1,64}$/.test(config.oaBasicId)) throw new Error('Invalid OA basic ID.');
  const store = options.store ?? createLiveStore();
  const request = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const sessions = new Map<string, Session>();
  const challenges = new Map<string, Challenge>();
  const inFlight = new Set<string>();
  const sessionCookie = secure ? '__Host-line_dx_session' : 'line_dx_session';
  const loginCookie = secure ? '__Host-line_dx_login' : 'line_dx_login';
  const callback = origin + '/auth/line/callback';
  const addFriendUrl = 'https://line.me/R/ti/p/' + encodeURIComponent(config.oaBasicId?.startsWith('@') ? config.oaBasicId : '@' + (config.oaBasicId ?? ''));
  const cookie = (name: string, value: string, seconds: number) =>
    name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds + (secure ? '; Secure' : '');
  const cookies = (req: Request) => Object.fromEntries((req.headers.get('cookie') ?? '').split(';').map((part) => {
    const i = part.indexOf('=');
    return [part.slice(0, i).trim(), part.slice(i + 1)];
  }));
  const responseHeaders = (headers?: HeadersInit) => {
    const result = new Headers(headers);
    result.set('cache-control', 'no-store');
    return result;
  };
  const json = (data: unknown, status = 200, headers?: HeadersInit) => {
    const result = responseHeaders(headers);
    result.set('content-type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(data), { status, headers: result });
  };
  const redirect = (path: string, headers?: HeadersInit) => {
    const result = responseHeaders(headers);
    result.set('location', path);
    return new Response(null, { status: 302, headers: result });
  };
  const requireEnabled = () => {
    if (!enabled) throw new LiveError(503, 'NOT_CONFIGURED', 'เจ้าของเว็บยังไม่ได้เปิดระบบส่งจริง ดูขั้นตอนตั้งค่าได้จากปุ่มด้านล่าง');
  };
  const sessionFor = (req: Request, required = true): Session | undefined => {
    const key = hash(cookies(req)[sessionCookie] ?? '');
    const session = sessions.get(key);
    if (session && session.expiresAt > now()) return session;
    sessions.delete(key);
    if (required) throw new LiveError(401, 'LOGIN_REQUIRED', 'กรุณาเชื่อมต่อ LINE อีกครั้ง');
    return undefined;
  };
  const mutation = (req: Request): Session => {
    requireEnabled();
    const session = sessionFor(req)!;
    if (req.headers.get('origin') !== origin || !equal(req.headers.get('x-csrf-token') ?? '', session.csrf)) {
      throw new LiveError(403, 'INVALID_ORIGIN', 'คำขอนี้ไม่ได้เริ่มจากหน้า Playground ของคุณ กรุณาโหลดหน้าใหม่');
    }
    return session;
  };
  const body = async (req: Request) => {
    if (!req.headers.get('content-type')?.startsWith('application/json')) throw new LiveError(415, 'INVALID_CONTENT_TYPE', 'ใช้ application/json');
    const text = await req.text();
    if (Buffer.byteLength(text) > 300_000) throw new LiveError(413, 'PAYLOAD_TOO_LARGE', 'ข้อความมีขนาดใหญ่เกินไป');
    try {
      const data: unknown = JSON.parse(text);
      if (!object(data)) throw new Error();
      return data;
    } catch {
      throw new LiveError(400, 'INVALID_JSON', 'อ่าน JSON ไม่ได้');
    }
  };
  const line = async (path: string, init: RequestInit = {}) => {
    try {
      return await request('https://api.line.me' + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new LiveError(502, 'LINE_UNAVAILABLE', 'ติดต่อ LINE ไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
  };
  const form = (values: Record<string, string>): RequestInit => ({
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values),
  });
  const refreshFriend = async (session: Session) => {
    const response = await line('/friendship/v1/status', { headers: { authorization: 'Bearer ' + session.accessToken } });
    if (response.status === 401) throw new LiveError(401, 'LOGIN_REQUIRED', 'การเชื่อมต่อ LINE หมดอายุ กรุณาเชื่อมต่ออีกครั้ง');
    if (!response.ok) throw new LiveError(502, 'FRIENDSHIP_UNAVAILABLE', 'ตรวจการเพิ่มเพื่อนไม่สำเร็จ ให้เจ้าของเว็บตรวจว่า LINE Login เชื่อมกับ OA แล้ว');
    const data = await response.json() as { friendFlag?: boolean };
    session.friend = data.friendFlag === true;
    return session.friend;
  };
  const findInvite = (value: unknown) => {
    if (typeof value !== 'string' || !inviteToken.test(value)) throw new LiveError(404, 'INVITE_EXPIRED', 'ลิงก์เชิญไม่ถูกต้องหรือหมดอายุแล้ว');
    const invite = store.read().invites.find((item) => item.hash === hash(value) && item.expiresAt > now());
    if (!invite) throw new LiveError(404, 'INVITE_EXPIRED', 'ลิงก์เชิญหมดอายุหรือมีผู้ใช้แล้ว ขอให้ผู้ส่งสร้างลิงก์ใหม่');
    return invite;
  };
  const markReceipt = (id: string, owner: string, status: 'accepted' | 'failed') => store.update((data) => {
    const receipt = data.receipts.find((item) => item.id === id && item.owner === owner);
    if (receipt) receipt.status = status;
  });
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const dailyUsage = () => store.read().receipts.filter((receipt) => new Date(receipt.createdAt).toISOString().slice(0, 10) === today()).length;

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === '/api/live/config' && req.method === 'GET') {
      return json({ enabled, addFriendUrl: enabled ? addFriendUrl : null, dailyLimit });
    }
    if (path === '/auth/line' && req.method === 'GET') {
      requireEnabled();
      for (const [key, value] of challenges) if (value.expiresAt <= now()) challenges.delete(key);
      for (const [key, value] of sessions) if (value.expiresAt <= now()) sessions.delete(key);
      if (challenges.size >= 1000 || sessions.size >= 1000) throw new LiveError(429, 'BUSY', 'มีผู้เชื่อมต่อจำนวนมาก กรุณาลองอีกครั้ง');
      const invite = url.searchParams.get('invite') ?? '';
      if (invite) {
        try { findInvite(invite); } catch { return redirect('/?auth_error=invite'); }
      }
      const state = token(), browser = token(), verifier = token(), nonce = token();
      challenges.set(hash(state), { browser: hash(browser), verifier, nonce, invite, expiresAt: now() + 10 * 60_000 });
      const auth = new URL('https://access.line.me/oauth2/v2.1/authorize');
      auth.search = new URLSearchParams({
        response_type: 'code', client_id: config.loginChannelId!, redirect_uri: callback,
        scope: 'openid profile', state, nonce, bot_prompt: 'aggressive',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      }).toString();
      return redirect(auth.href, { 'set-cookie': cookie(loginCookie, browser, 600) });
    }
    if (path === '/auth/line/callback' && req.method === 'GET') {
      requireEnabled();
      const state = url.searchParams.get('state') ?? '';
      const challenge = challenges.get(hash(state));
      challenges.delete(hash(state));
      const clear = { 'set-cookie': cookie(loginCookie, '', 0) };
      if (!challenge || challenge.expiresAt <= now() || !equal(challenge.browser, hash(cookies(req)[loginCookie] ?? ''))) {
        return redirect('/?auth_error=state', clear);
      }
      if (url.searchParams.has('error')) return redirect('/?auth_error=cancelled', clear);
      const code = url.searchParams.get('code');
      if (!code) return redirect('/?auth_error=failed', clear);
      try {
        const tokenResponse = await line('/oauth2/v2.1/token', form({
          grant_type: 'authorization_code', code, redirect_uri: callback, client_id: config.loginChannelId!,
          client_secret: config.loginChannelSecret!, code_verifier: challenge.verifier,
        }));
        if (!tokenResponse.ok) throw new Error('Token exchange failed');
        const tokens = await tokenResponse.json() as { access_token?: string; id_token?: string; expires_in?: number };
        if (!tokens.access_token || !tokens.id_token || !tokens.expires_in || tokens.expires_in <= 0) throw new Error('Missing tokens');
        const verification = await line('/oauth2/v2.1/verify', form({
          id_token: tokens.id_token, client_id: config.loginChannelId!, nonce: challenge.nonce,
        }));
        if (!verification.ok) throw new Error('Invalid identity');
        const profile = await verification.json() as { sub?: string; name?: string; aud?: string; nonce?: string; iss?: string; exp?: number };
        if (!profile.sub || !/^U[0-9a-f]{32}$/.test(profile.sub) || profile.aud !== config.loginChannelId ||
          profile.nonce !== challenge.nonce || profile.iss !== 'https://access.line.me' || !profile.exp || profile.exp * 1000 <= now()) {
          throw new Error('Identity mismatch');
        }
        const session: Session = {
          userId: profile.sub, name: (profile.name ?? 'LINE user').slice(0, 100), friend: false,
          accessToken: tokens.access_token, csrf: token(), expiresAt: now() + Math.min(tokens.expires_in * 1000, 8 * HOUR),
        };
        await refreshFriend(session);
        const value = token();
        sessions.delete(hash(cookies(req)[sessionCookie] ?? ''));
        sessions.set(hash(value), session);
        const headers = new Headers();
        headers.append('set-cookie', cookie(sessionCookie, value, Math.floor((session.expiresAt - now()) / 1000)));
        headers.append('set-cookie', cookie(loginCookie, '', 0));
        return redirect(challenge.invite ? '/?invite=' + challenge.invite : '/?connected=1', headers);
      } catch {
        return redirect('/?auth_error=failed' + (challenge.invite ? '&invite=' + challenge.invite : ''), clear);
      }
    }
    if (path === '/api/live/session' && req.method === 'GET') {
      const session = sessionFor(req, false);
      if (!session) return json({ user: null });
      const data = store.read();
      return json({
        user: { name: session.name, friend: session.friend }, csrf: session.csrf,
        recipients: [
          { id: 'self', name: session.name, self: true },
          ...data.recipients.filter((item) => item.owner === session.userId).map((item) => ({ id: item.id, name: item.name, self: false })),
        ],
        grants: data.recipients.filter((item) => item.userId === session.userId).map((item) => ({ id: item.id, name: item.ownerName })),
        usage: { used: dailyUsage(), limit: dailyLimit },
      });
    }
    if (path === '/api/live/friendship' && req.method === 'POST') {
      const session = mutation(req);
      return json({ friend: await refreshFriend(session) });
    }
    if (path === '/api/live/logout' && req.method === 'POST') {
      mutation(req);
      sessions.delete(hash(cookies(req)[sessionCookie] ?? ''));
      return json({ ok: true }, 200, { 'set-cookie': cookie(sessionCookie, '', 0) });
    }
    if (path === '/api/live/invites' && req.method === 'POST') {
      const session = mutation(req);
      if (!await refreshFriend(session)) throw new LiveError(403, 'ADD_FRIEND', 'เพิ่มเพื่อน OA ก่อนสร้างคำเชิญ');
      const value = token(), expiresAt = now() + 15 * 60_000;
      store.update((data) => {
        data.invites = data.invites.filter((item) => item.expiresAt > now());
        if (data.invites.filter((item) => item.owner === session.userId).length >= 5) throw new LiveError(429, 'INVITE_LIMIT', 'มีลิงก์เชิญที่ยังใช้ได้ 5 ลิงก์แล้ว กรุณารอให้หมดอายุ');
        if (data.recipients.filter((item) => item.owner === session.userId).length >= 10) throw new LiveError(409, 'RECIPIENT_LIMIT', 'เพิ่มผู้รับทดสอบได้สูงสุด 10 คน');
        data.invites.push({ hash: hash(value), owner: session.userId, ownerName: session.name, expiresAt });
      });
      return json({ url: origin + '/?invite=' + value, expiresAt });
    }
    if (path === '/api/live/invite' && req.method === 'GET') {
      requireEnabled();
      const invite = findInvite(url.searchParams.get('token'));
      return json({ ownerName: invite.ownerName, expiresAt: invite.expiresAt, own: sessionFor(req, false)?.userId === invite.owner });
    }
    if (path === '/api/live/invite/accept' && req.method === 'POST') {
      const session = mutation(req), input = await body(req), invite = findInvite(input.token);
      if (invite.owner === session.userId) throw new LiveError(409, 'OWN_INVITE', 'บัญชีนี้คือเจ้าของลิงก์อยู่แล้ว ส่งลิงก์ให้เพื่อนเปิดบน LINE ของเขา');
      if (input.consent !== true) throw new LiveError(400, 'CONSENT_REQUIRED', 'กรุณายืนยันการรับข้อความทดสอบ');
      if (!await refreshFriend(session)) throw new LiveError(403, 'ADD_FRIEND', 'เพิ่มเพื่อน OA ก่อนยืนยัน');
      store.update((data) => {
        if (!data.invites.some((item) => item.hash === invite.hash && item.expiresAt > now())) throw new LiveError(409, 'INVITE_USED', 'ลิงก์นี้ถูกใช้แล้ว');
        data.invites = data.invites.filter((item) => item.hash !== invite.hash);
        const existing = data.recipients.find((item) => item.owner === invite.owner && item.userId === session.userId);
        if (existing) existing.name = session.name;
        else {
          if (data.recipients.filter((item) => item.owner === invite.owner).length >= 10) throw new LiveError(409, 'RECIPIENT_LIMIT', 'รายชื่อผู้รับของผู้ส่งเต็มแล้ว');
          data.recipients.push({ id: randomUUID(), owner: invite.owner, ownerName: invite.ownerName, userId: session.userId, name: session.name, createdAt: now() });
        }
      });
      return json({ accepted: true, ownerName: invite.ownerName });
    }
    if (path.startsWith('/api/live/recipients/') && req.method === 'DELETE') {
      const session = mutation(req), id = path.slice('/api/live/recipients/'.length);
      store.update((data) => {
        const recipient = data.recipients.find((item) => item.id === id && (item.owner === session.userId || item.userId === session.userId));
        if (!recipient) throw new LiveError(404, 'NOT_FOUND', 'ไม่พบผู้รับ');
        data.recipients = data.recipients.filter((item) => item !== recipient);
      });
      return json({ ok: true });
    }
    if (path === '/api/live/send' && req.method === 'POST') {
      const session = mutation(req), input = await body(req);
      if (typeof input.requestId !== 'string' || !uuid.test(input.requestId)) throw new LiveError(400, 'INVALID_REQUEST_ID', 'คำขอส่งไม่ถูกต้อง กรุณาเปิดหน้าส่งใหม่');
      const result = validateMessages(input.messages);
      if (!result.valid || !Array.isArray(input.messages) || input.messages.some((message: unknown) => !object(message) || message.type !== 'flex')) {
        throw new LiveError(422, 'INVALID_FLEX', 'แก้ไข Flex Message ก่อนส่ง', result.errors);
      }
      if (typeof input.recipientId !== 'string') throw new LiveError(400, 'INVALID_RECIPIENT', 'กรุณาเลือกผู้รับ');
      const recipient = input.recipientId === 'self' ? { userId: session.userId } :
        store.read().recipients.find((item) => item.id === input.recipientId && item.owner === session.userId);
      if (!recipient) throw new LiveError(403, 'RECIPIENT_NOT_ALLOWED', 'ผู้รับนี้ยังไม่ได้ยืนยัน หรือถอนสิทธิ์ไปแล้ว');
      const id = input.requestId, key = session.userId + ':' + id;
      const digest = hash(JSON.stringify({ to: recipient.userId, messages: input.messages }));
      const previous = store.read().receipts.find((item) => item.id === id && item.owner === session.userId);
      if (previous && previous.digest !== digest) throw new LiveError(409, 'REQUEST_CHANGED', 'คำขอนี้เคยใช้กับข้อความอื่นแล้ว กรุณาเริ่มการส่งใหม่');
      if (previous?.status === 'accepted') return json({ accepted: true, duplicate: true });
      if (previous && now() - previous.createdAt > 23 * HOUR) throw new LiveError(409, 'RETRY_EXPIRED', 'คำขอเก่าเกินกว่าจะลองซ้ำอย่างปลอดภัย กรุณาตรวจใน LINE ก่อนเริ่มส่งใหม่');
      if (previous?.status === 'failed') throw new LiveError(409, 'REQUEST_FAILED', 'คำขอก่อนหน้าถูกปฏิเสธแล้ว กรุณาเริ่มส่งใหม่');
      if (inFlight.has(key)) throw new LiveError(409, 'SEND_PENDING', 'กำลังส่งคำขอนี้อยู่ กรุณารอสักครู่');
      inFlight.add(key);
      try {
        if (input.recipientId === 'self' && !await refreshFriend(session)) throw new LiveError(403, 'ADD_FRIEND', 'เพิ่มเพื่อนหรือเลิกบล็อก OA ก่อนส่ง');
        // Fresh server-side LINE validation also catches rules not yet known by line-dx.
        const headers = { authorization: 'Bearer ' + config.channelAccessToken, 'content-type': 'application/json' };
        const validation = await line('/v2/bot/message/validate/push', {
          method: 'POST', headers, body: JSON.stringify({ messages: input.messages }),
        });
        if (!validation.ok) {
          const raw = validation.status === 400 ? await validation.json().catch(() => undefined) as { details?: Array<{ message?: unknown; property?: unknown }> } | undefined : undefined;
          const details = Array.isArray(raw?.details) ? raw.details.slice(0, 20).map((item) => ({ path: String(item.property ?? ''), message: String(item.message ?? '') })) : undefined;
          throw new LiveError(validation.status === 400 ? 422 : 502, 'LINE_VALIDATION', validation.status === 400 ? 'LINE ตรวจพบปัญหาในข้อความ ดูรายละเอียดแล้วแก้ไขก่อนส่ง' : 'LINE ตรวจข้อความไม่สำเร็จ ให้เจ้าของเว็บตรวจ token และลองใหม่', details);
        }
        const receipt = previous ?? store.update((data) => {
          data.receipts = data.receipts.filter((item) => now() - item.createdAt < 7 * DAY);
          const used = data.receipts.filter((item) => new Date(item.createdAt).toISOString().slice(0, 10) === today()).length;
          const hourly = data.receipts.filter((item) => item.owner === session.userId && now() - item.createdAt < HOUR).length;
          if (used >= dailyLimit || hourly >= 10) throw new LiveError(429, 'SEND_LIMIT', hourly >= 10 ? 'ส่งครบ 10 ครั้งในชั่วโมงนี้แล้ว กรุณาลองภายหลัง' : 'โควตาทดสอบวันนี้เต็มแล้ว กรุณาลองวันถัดไป');
          const receipt = { id, owner: session.userId, digest, retryKey: randomUUID(), createdAt: now(), status: 'pending' as const };
          data.receipts.push(receipt);
          return receipt;
        });
        // Recheck consent immediately before push, after asynchronous validation.
        if (input.recipientId !== 'self' && !store.read().recipients.some((item) => item.id === input.recipientId && item.owner === session.userId && item.userId === recipient.userId)) {
          markReceipt(id, session.userId, 'failed');
          throw new LiveError(403, 'RECIPIENT_NOT_ALLOWED', 'ผู้รับถอนสิทธิ์ไปแล้ว ข้อความนี้จึงไม่ถูกส่ง');
        }
        const response = await line('/v2/bot/message/push', {
          method: 'POST', headers: { ...headers, 'X-Line-Retry-Key': receipt.retryKey },
          body: JSON.stringify({ to: recipient.userId, messages: input.messages }),
        });
        const accepted = response.ok || (response.status === 409 && Boolean(response.headers.get('x-line-accepted-request-id')));
        if (accepted) {
          markReceipt(id, session.userId, 'accepted');
          return json({ accepted: true });
        }
        if (response.status < 500 && response.status !== 429) {
          markReceipt(id, session.userId, 'failed');
          throw new LiveError(502, 'LINE_REJECTED', 'LINE ปฏิเสธการส่ง ให้เจ้าของเว็บตรวจ Channel, ผู้รับ และโควตา');
        }
        throw new LiveError(502, 'SEND_UNCERTAIN', 'ยังยืนยันผลไม่ได้ ตรวจใน LINE หรือลองซ้ำด้วยคำขอเดิมเพื่อป้องกันข้อความซ้ำ');
      } catch (error) {
        if (error instanceof LiveError && error.code === 'LINE_UNAVAILABLE' && store.read().receipts.some((item) => item.id === id && item.owner === session.userId)) {
          throw new LiveError(502, 'SEND_UNCERTAIN', 'ยังยืนยันผลไม่ได้ ตรวจใน LINE หรือลองซ้ำด้วยคำขอเดิมเพื่อป้องกันข้อความซ้ำ');
        }
        throw error;
      } finally {
        inFlight.delete(key);
      }
    }
    return json({ code: 'NOT_FOUND', message: 'Not found' }, 404);
  }

  return {
    async handle(req: Request): Promise<Response> {
      try {
        return await handle(req);
      } catch (error) {
        if (error instanceof LiveError) return json({ code: error.code, message: error.message, details: error.details }, error.status);
        return json({ code: 'SERVER_ERROR', message: 'บันทึกข้อมูลหรือประมวลผลไม่สำเร็จ กรุณาลองใหม่' }, 500);
      }
    },
  };
}
