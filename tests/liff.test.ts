import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FlexBuilder,
  FlexValidationError,
  LineDxError,
  MockLiffEngine,
  PERSONAS,
  createLiffClient,
  definePersona,
  flexMessage,
  isLocalHostname,
  resolveLiffMode,
  text,
  textMessage,
  validateMessages,
  bubble,
  vbox,
  type LiffSdk,
  type LineDxLogger,
} from '../src';

function captureLogger() {
  const lines: string[] = [];
  const logger: LineDxLogger = {
    log: (...a) => lines.push(a.join(' ')),
    warn: (...a) => lines.push(`WARN ${a.join(' ')}`),
    error: (...a) => lines.push(`ERROR ${a.join(' ')}`),
  };
  return { lines, logger, output: () => lines.join('\n') };
}

const LIFF_ID = '1234567890-AbCdEfGh';
const goodMessage = () => FlexBuilder.bubble().body([text('Hello from line-dx')]).toMessage('Hello');
const badMessage = () => flexMessage('Bad', bubble({ body: vbox([text('')]) }));

function fakeSdk(overrides: Partial<LiffSdk> = {}): LiffSdk {
  return {
    init: vi.fn(async () => {}),
    isInClient: vi.fn(() => true),
    isLoggedIn: vi.fn(() => true),
    login: vi.fn(),
    logout: vi.fn(),
    getOS: vi.fn(() => 'android' as const),
    getLanguage: vi.fn(() => 'th'),
    getContext: vi.fn(() => ({ type: 'group' as const, liffId: LIFF_ID })),
    getProfile: vi.fn(async () => ({ userId: 'Ureal', displayName: 'Real User' })),
    getAccessToken: vi.fn(() => 'real-token'),
    getIDToken: vi.fn(() => 'real-id-token'),
    getDecodedIDToken: vi.fn(() => null),
    getFriendship: vi.fn(async () => ({ friendFlag: false })),
    isApiAvailable: vi.fn(() => true),
    sendMessages: vi.fn(async () => {}),
    shareTargetPicker: vi.fn(async () => ({ status: 'success' as const })),
    openWindow: vi.fn(),
    closeWindow: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mode detection', () => {
  it('recognises local hostnames', () => {
    expect(isLocalHostname('localhost')).toBe(true);
    expect(isLocalHostname('127.0.0.1')).toBe(true);
    expect(isLocalHostname('[::1]')).toBe(true);
    expect(isLocalHostname('LOCALHOST')).toBe(true);
    expect(isLocalHostname('example.com')).toBe(false);
    expect(isLocalHostname('localhost.example.com')).toBe(false);
    expect(isLocalHostname(undefined)).toBe(false);
  });

  it('resolves mode from config and hostname', () => {
    expect(resolveLiffMode({ mock: true, hostname: 'example.com' })).toBe('mock');
    expect(resolveLiffMode({ mock: false, hostname: 'localhost' })).toBe('real');
    expect(resolveLiffMode({ hostname: 'localhost' })).toBe('mock');
    expect(resolveLiffMode({ mock: 'auto', hostname: '127.0.0.1' })).toBe('mock');
    expect(resolveLiffMode({ hostname: 'app.example.com' })).toBe('real');
    expect(resolveLiffMode({})).toBe('real'); // no window.location in Node
  });

  it('reads globalThis.location when no hostname is given', () => {
    vi.stubGlobal('location', { hostname: 'localhost', origin: 'http://localhost:5173' });
    expect(resolveLiffMode({})).toBe('mock');
    const liff = createLiffClient({ liffId: LIFF_ID, logger: false });
    expect(liff.mode).toBe('mock');
  });

  it('requires a liffId', () => {
    expect(() => createLiffClient({ liffId: '' })).toThrow(LineDxError);
  });
});

describe('mock engine — basics', () => {
  it('initialises instantly and logs a banner', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    expect(liff.mode).toBe('mock');
    expect(liff.initialized).toBe(false);
    expect(liff.getContext()).toBeNull();
    await liff.init();
    expect(liff.initialized).toBe(true);
    expect(output()).toContain('LIFF mock engine active');
    expect(output()).toContain('Admin');
  });

  it('init() is idempotent', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    const a = liff.init();
    const b = liff.init();
    expect(a).toBe(b);
    await a;
  });

  it('returns the admin profile, context and OS', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { endpointUrl: 'http://localhost:3000' } });
    await liff.init();
    expect(await liff.getProfile()).toEqual(PERSONAS.admin.profile);
    expect(liff.getOS()).toBe('ios');
    expect(liff.getLanguage()).toBe('en');
    expect(liff.isInClient()).toBe(true);
    expect(liff.isLoggedIn()).toBe(true);
    expect(liff.getAccessToken()).toBe('mock-access-token-admin');
    expect(liff.getContext()).toMatchObject({
      type: 'utou',
      liffId: LIFF_ID,
      viewType: 'full',
      userId: PERSONAS.admin.profile.userId,
      endpointUrl: 'http://localhost:3000',
    });
    expect(await liff.getFriendship()).toEqual({ friendFlag: true });
    expect(liff.isApiAvailable('shareTargetPicker')).toBe(true);
  });

  it('issues a decodable mock ID token', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    await liff.init();
    const decoded = liff.getDecodedIDToken();
    expect(decoded).toMatchObject({ iss: 'https://access.line.me', sub: PERSONAS.admin.profile.userId, aud: '1234567890', email: 'admin@example.com' });
    expect(decoded!.exp).toBeGreaterThan(Date.now() / 1000);
    const [, payload] = liff.getIDToken()!.split('.');
    const json = JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8'));
    expect(json.sub).toBe(PERSONAS.admin.profile.userId);
  });

  it('throws before init()', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    await expect(liff.getProfile()).rejects.toMatchObject({ code: 'NOT_INITIALIZED' });
    await expect(liff.sendMessages([goodMessage()])).rejects.toMatchObject({ code: 'NOT_INITIALIZED' });
  });

  it('honours latency', async () => {
    vi.useFakeTimers();
    try {
      const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { latency: 500 } });
      let done = false;
      const p = liff.init().then(() => (done = true));
      await vi.advanceTimersByTimeAsync(499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await p;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('exposes the mock engine as sdk', () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    expect(liff.sdk).toBeInstanceOf(MockLiffEngine);
  });
});

describe('mock engine — personas', () => {
  it('lists built-in personas', () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    expect(liff.listPersonas().map((p) => p.id)).toEqual(['admin', 'guest', 'expired']);
    expect(liff.getPersona().id).toBe('admin');
  });

  it('guest is logged out in an external browser until login()', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger, mockOptions: { persona: 'guest' } });
    await liff.init();
    expect(liff.isInClient()).toBe(false);
    expect(liff.isLoggedIn()).toBe(false);
    expect(liff.getOS()).toBe('web');
    expect(liff.getAccessToken()).toBeNull();
    expect(liff.getIDToken()).toBeNull();
    expect(liff.getContext()?.type).toBe('external');
    expect(liff.getContext()?.userId).toBeUndefined();
    await expect(liff.getProfile()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    liff.login({ redirectUri: 'http://localhost:5173/after' });
    expect(liff.isLoggedIn()).toBe(true);
    expect((await liff.getProfile()).displayName).toBe('Guest (mock)');
    expect(output()).toContain('redirectUri: http://localhost:5173/after');

    liff.logout();
    expect(liff.isLoggedIn()).toBe(false);
  });

  it('withLoginOnExternalBrowser logs the guest in on init', async () => {
    const liff = createLiffClient({
      liffId: LIFF_ID,
      mock: true,
      logger: false,
      withLoginOnExternalBrowser: true,
      mockOptions: { persona: 'guest' },
    });
    await liff.init();
    expect(liff.isLoggedIn()).toBe(true);
  });

  it('expired persona rejects authenticated calls with 401 until login()', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { persona: 'expired' } });
    await liff.init();
    expect(liff.isLoggedIn()).toBe(true);
    expect(liff.getAccessToken()).toBe('mock-access-token-expired');
    expect(liff.getDecodedIDToken()!.exp).toBeLessThan(Date.now() / 1000);
    await expect(liff.getProfile()).rejects.toMatchObject({ code: '401' });
    await expect(liff.getFriendship()).rejects.toMatchObject({ code: '401' });
    await expect(liff.sendMessages([goodMessage()])).rejects.toMatchObject({ code: '401' });
    liff.login();
    await expect(liff.getProfile()).resolves.toMatchObject({ displayName: 'Expired (mock)' });
  });

  it('switches personas at runtime', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    expect((await liff.getProfile()).displayName).toBe('Admin (mock)');
    liff.switchPersona('expired');
    expect(liff.getOS()).toBe('android');
    await expect(liff.getProfile()).rejects.toBeInstanceOf(LineDxError);
    liff.switchPersona('admin');
    await expect(liff.getProfile()).resolves.toBeTruthy();
    expect(output()).toContain('Switched persona → Expired Token');
    expect(() => liff.switchPersona('nobody')).toThrow(/Unknown persona "nobody"/);
  });

  it('supports custom personas', async () => {
    const vip = definePersona({ id: 'vip', label: 'VIP', profile: { userId: 'Uvip', displayName: 'VIP User' }, language: 'th' });
    expect(vip.os).toBe('ios'); // inherited from admin
    expect(vip.accessToken).toBe('mock-access-token-vip');
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { personas: { vip }, persona: 'vip' } });
    await liff.init();
    expect(liff.getLanguage()).toBe('th');
    expect((await liff.getProfile()).displayName).toBe('VIP User');
    expect(liff.listPersonas().map((p) => p.id)).toContain('vip');

    const inline = liff.switchPersona(definePersona({ id: 'android-guest', os: 'android' }, 'guest'));
    expect(inline.inClient).toBe(false);
    expect(liff.getOS()).toBe('android');
  });

  it('does not mutate built-in personas', () => {
    expect(Object.isFrozen(PERSONAS)).toBe(true);
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    liff.login();
    liff.logout();
    expect(PERSONAS.admin.loggedIn).toBe(true);
  });
});

describe('mock engine — sendMessages / shareTargetPicker', () => {
  it('validates, records and logs a formatted preview', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    await liff.sendMessages([goodMessage(), textMessage('plain text')]);

    const sent = liff.getSentMessages();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ via: 'sendMessages', personaId: 'admin' });
    expect(sent[0]!.messages).toHaveLength(2);

    const out = output();
    expect(out).toContain('📤 sendMessages() — 2 messages');
    expect(out).toContain('#0 flex  altText="Hello"');
    expect(out).toContain('text "Hello from line-dx"');
    expect(out).toContain('#1 text  "plain text"');
    expect(out).toContain('flex-simulator');

    liff.clearSentMessages();
    expect(liff.getSentMessages()).toEqual([]);
  });

  it('blocks invalid Flex payloads with exact paths', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    const err = await liff.sendMessages([goodMessage(), badMessage()]).catch((e) => e);
    expect(err).toBeInstanceOf(FlexValidationError);
    expect((err as FlexValidationError).errors[0]).toMatchObject({ path: '$[1].contents.body.contents[0].text', code: 'EMPTY_TEXT' });
    expect(output()).toContain('ERROR [line-dx] ❌ sendMessages() blocked');
    expect(liff.getSentMessages()).toHaveLength(0);
  });

  it('can skip validation', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, validateMessages: false });
    await liff.init();
    await liff.sendMessages([badMessage()]);
    expect(liff.getSentMessages()).toHaveLength(1);
  });

  it('logs warnings without blocking', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    await liff.sendMessages([flexMessage('ws', bubble({ body: vbox([text('  ')]) }))]);
    expect(output()).toContain('WARN [line-dx] ⚠️  sendMessages() payload warnings');
    expect(liff.getSentMessages()).toHaveLength(1);
  });

  it('sendMessages() is forbidden outside the LINE app', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { persona: 'guest' } });
    await liff.init();
    liff.login();
    await expect(liff.sendMessages([goodMessage()])).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // shareTargetPicker works in external browsers once logged in
    await expect(liff.shareTargetPicker([goodMessage()])).resolves.toEqual({ status: 'success' });
  });

  it('shareTargetPicker validates and records', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    const result = await liff.shareTargetPicker([goodMessage()], { isMultiple: false });
    expect(result).toEqual({ status: 'success' });
    expect(liff.getSentMessages()[0]?.via).toBe('shareTargetPicker');
    expect(output()).toContain('📤 shareTargetPicker() — 1 message');
    expect(output()).toContain('single target');
    await expect(liff.shareTargetPicker([badMessage()])).rejects.toBeInstanceOf(FlexValidationError);
  });

  it('simulates a cancelled share target picker', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false, mockOptions: { shareTargetPickerResult: 'cancel' } });
    await liff.init();
    await expect(liff.shareTargetPicker([goodMessage()])).resolves.toBeUndefined();
    expect(liff.getSentMessages()).toHaveLength(0);
  });

  it('logs openWindow / closeWindow', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger });
    await liff.init();
    liff.openWindow({ url: 'https://example.com', external: true });
    liff.closeWindow();
    expect(output()).toContain('openWindow(https://example.com, external)');
    expect(output()).toContain('closeWindow()');
  });

  it('is silent with logger: false', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    await liff.init();
    await liff.sendMessages([goodMessage()]);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('defaults to console logging', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true });
    await liff.init();
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('LIFF mock engine active'));
    spy.mockRestore();
  });
});

describe('real mode', () => {
  it('delegates to the provided SDK', async () => {
    const sdk = fakeSdk();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk, logger: false, withLoginOnExternalBrowser: true });
    expect(liff.mode).toBe('real');
    await liff.init();
    expect(sdk.init).toHaveBeenCalledWith({ liffId: LIFF_ID, withLoginOnExternalBrowser: true });
    expect(await liff.getProfile()).toEqual({ userId: 'Ureal', displayName: 'Real User' });
    expect(liff.getOS()).toBe('android');
    expect(liff.getLanguage()).toBe('th');
    expect(liff.getContext()?.type).toBe('group');
    expect(liff.getAccessToken()).toBe('real-token');
    expect(liff.isInClient()).toBe(true);
    liff.login();
    expect(sdk.login).toHaveBeenCalled();
    expect(liff.sdk).toBe(sdk);
  });

  it('validates before calling the real sendMessages', async () => {
    const sdk = fakeSdk();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk, logger: false });
    await liff.init();
    await liff.sendMessages([goodMessage()]);
    expect(sdk.sendMessages).toHaveBeenCalledTimes(1);
    await expect(liff.sendMessages([badMessage()])).rejects.toBeInstanceOf(FlexValidationError);
    expect(sdk.sendMessages).toHaveBeenCalledTimes(1);
    await expect(liff.shareTargetPicker([goodMessage()])).resolves.toEqual({ status: 'success' });
  });

  it('mock-only helpers throw in real mode', () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk: fakeSdk(), logger: false });
    expect(() => liff.switchPersona('guest')).toThrow(expect.objectContaining({ code: 'MOCK_ONLY' }));
    expect(() => liff.getSentMessages()).toThrow(/only available in mock mode/);
  });

  it('allows retrying after a failed init', async () => {
    let calls = 0;
    const sdk = fakeSdk({
      init: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('network');
      }),
    });
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk, logger: false });
    await expect(liff.init()).rejects.toThrow('network');
    expect(liff.initialized).toBe(false);
    await liff.init();
    expect(liff.initialized).toBe(true);
  });

  it('lazily loads @line/liff when no sdk is given', async () => {
    vi.resetModules();
    const sdk = fakeSdk();
    vi.doMock('@line/liff', () => ({ default: sdk }));
    const mod = await import('../src');
    const liff = mod.createLiffClient({ liffId: LIFF_ID, mock: false, logger: false });
    expect(() => liff.getOS()).toThrow(expect.objectContaining({ code: 'NOT_INITIALIZED' }));
    await liff.init();
    expect(sdk.init).toHaveBeenCalled();
    expect(liff.getOS()).toBe('android');
    vi.doUnmock('@line/liff');
  });
});

describe('validateMessages', () => {
  it('checks count, types and contents', () => {
    expect(validateMessages([]).errors[0]?.message).toMatch(/At least 1/);
    expect(validateMessages(Array.from({ length: 6 }, () => textMessage('x'))).errors[0]?.message).toMatch(/At most 5/);
    expect(validateMessages('nope' as never).errors[0]?.code).toBe('INVALID_PAYLOAD');
    const r = validateMessages([
      { type: 'text', text: '' },
      { type: 'image', originalContentUrl: 'http://a.test/x.png', previewImageUrl: 'https://a.test/p.png' },
      { type: 'sticker', packageId: '446', stickerId: '1988' },
      { type: 'bubble' },
      { type: 'video' },
      null,
    ]);
    expect(r.errors.map((e) => e.path)).toEqual(['$', '$[0].text', '$[1].originalContentUrl', '$[3].type', '$[4].type', '$[5]']);
  });
});

describe('client events (subscribe)', () => {
  it('emits init, send, blocked, warning, state and error events', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    const events: string[] = [];
    const off = liff.subscribe((e) => events.push(e.type === 'state' ? `state:${e.reason}` : e.type));
    await liff.init();
    await liff.sendMessages([goodMessage()]);
    await liff.sendMessages([badMessage()]).catch(() => {});
    await liff.sendMessages([flexMessage('ws', bubble({ body: vbox([text('  ')]) }))]);
    liff.switchPersona('expired');
    await liff.getProfile().catch(() => {});
    liff.login();
    liff.logout();
    off();
    liff.login();
    expect(events).toEqual(['init', 'send', 'blocked', 'warning', 'send', 'state:persona', 'error', 'state:login', 'state:logout']);
  });

  it('carries payload details', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    const seen: unknown[] = [];
    liff.subscribe((e) => seen.push(e));
    await liff.init();
    await liff.shareTargetPicker([goodMessage()]);
    await liff.sendMessages([badMessage()]).catch(() => {});
    expect(seen[1]).toMatchObject({ type: 'send', via: 'shareTargetPicker', personaId: 'admin', messages: [goodMessage()] });
    expect(seen[2]).toMatchObject({ type: 'blocked', via: 'sendMessages', errors: [expect.objectContaining({ code: 'EMPTY_TEXT' })] });
  });

  it('does not emit send for a cancelled share target picker, and survives throwing listeners', async () => {
    const { logger, output } = captureLogger();
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger, mockOptions: { shareTargetPickerResult: 'cancel' } });
    const types: string[] = [];
    liff.subscribe(() => {
      throw new Error('boom');
    });
    liff.subscribe((e) => types.push(e.type));
    await liff.init();
    await liff.shareTargetPicker([goodMessage()]);
    expect(types).toEqual(['init']);
    expect(output()).toContain('subscriber threw');
  });

  it('emits send in real mode after the SDK resolves, and error when it rejects', async () => {
    const sdk = fakeSdk({ sendMessages: vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error('nope'), { code: '403' })) });
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk, logger: false });
    const seen: Array<{ type: string; code?: string }> = [];
    liff.subscribe((e) => seen.push(e as never));
    await liff.init();
    await liff.sendMessages([goodMessage()]);
    await expect(liff.sendMessages([goodMessage()])).rejects.toThrow('nope');
    expect(seen.map((e) => e.type)).toEqual(['init', 'send', 'error']);
    expect(seen[2]).toMatchObject({ code: '403' });
    expect('personaId' in seen[1]!).toBe(false);
  });
});
