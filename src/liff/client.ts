import { FlexValidationError, LineDxError } from '../errors';
import type { LineMessage } from '../flex/types';
import { MockLiffEngine } from './mock';
import { TAG, formatIssues, resolveLogger, validateMessages } from './messages';
import type { LiffClient, LiffClientConfig, LiffClientEvent, LiffMode, LiffSdk, SentMessageRecord } from './types';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Is this hostname a local development host? */
export function isLocalHostname(hostname: string | undefined | null): boolean {
  return !!hostname && LOCAL_HOSTNAMES.has(hostname.toLowerCase());
}

/** Decide whether a config resolves to the mock engine or the real SDK. */
export function resolveLiffMode(config: Pick<LiffClientConfig, 'mock' | 'hostname'>): LiffMode {
  if (config.mock === true) return 'mock';
  if (config.mock === false) return 'real';
  const hostname = config.hostname ?? (typeof globalThis.location !== 'undefined' ? globalThis.location.hostname : undefined);
  return isLocalHostname(hostname) ? 'mock' : 'real';
}

async function loadLiffSdk(): Promise<LiffSdk> {
  try {
    const mod = (await import('@line/liff')) as unknown as { default?: unknown };
    let sdk: unknown = mod.default ?? mod;
    // Some bundlers double-wrap the CJS default export.
    if (sdk && typeof sdk === 'object' && 'default' in sdk && typeof (sdk as { init?: unknown }).init !== 'function') {
      sdk = (sdk as { default: unknown }).default;
    }
    return sdk as LiffSdk;
  } catch (cause) {
    const error = new LineDxError(
      'SDK_NOT_FOUND',
      'Could not load "@line/liff". Install it (`npm i @line/liff`), pass it as `config.sdk`, or use `mock: true`.',
    );
    (error as Error & { cause?: unknown }).cause = cause;
    throw error;
  }
}

/**
 * Create a LIFF client that uses the real `@line/liff` SDK in production and a
 * zero-config mock engine on localhost (or when `mock: true`).
 *
 * @example
 * const liff = createLiffClient({ liffId: '1234567890-AbCdEfGh' });
 * await liff.init();
 * const profile = await liff.getProfile();
 */
export function createLiffClient(config: LiffClientConfig): LiffClient {
  if (!config || typeof config.liffId !== 'string' || config.liffId.length === 0) {
    throw new LineDxError('INVALID_CONFIG', 'createLiffClient(): "liffId" is required.');
  }

  const mode = resolveLiffMode(config);
  const logger = resolveLogger(config.logger);
  const shouldValidate = config.validateMessages !== false;
  const mock = mode === 'mock' ? new MockLiffEngine(config.mockOptions, config.logger) : null;

  let sdk: LiffSdk | null = mock ?? config.sdk ?? null;
  let initialized = false;
  let initPromise: Promise<void> | null = null;

  const getSdk = (api: string): LiffSdk => {
    if (!sdk) throw new LineDxError('NOT_INITIALIZED', `${api}() was called before init(). Await client.init() first.`);
    return sdk;
  };

  const requireMock = (api: string): MockLiffEngine => {
    if (!mock) throw new LineDxError('MOCK_ONLY', `${api}() is only available in mock mode.`);
    return mock;
  };

  const listeners = new Set<(event: LiffClientEvent) => void>();
  const emit = (event: LiffClientEvent): void => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        logger.error(`${TAG} subscriber threw:`, error);
      }
    }
  };
  mock?.onStateChange((reason) =>
    emit({ type: 'state', reason, persona: mock.getPersona(), loggedIn: mock.isLoggedIn(), timestamp: Date.now() }),
  );

  const assertValid = (api: SentMessageRecord['via'], messages: LineMessage[]): void => {
    if (!shouldValidate) return;
    const result = validateMessages(messages, config.validationOptions);
    if (result.warnings.length > 0) {
      logger.warn(`${TAG} ⚠️  ${api}() payload warnings:\n${formatIssues(result.warnings)}`);
      if (result.valid) emit({ type: 'warning', via: api, warnings: result.warnings, timestamp: Date.now() });
    }
    if (!result.valid) {
      logger.error(`${TAG} ❌ ${api}() blocked — invalid payload:\n${formatIssues(result.errors)}`);
      emit({ type: 'blocked', via: api, messages, errors: result.errors, warnings: result.warnings, timestamp: Date.now() });
      throw new FlexValidationError(result.errors);
    }
  };

  const reportError = (api: string, error: unknown): never => {
    const e = error as { code?: unknown; message?: unknown };
    emit({ type: 'error', api, code: String(e?.code ?? 'UNKNOWN'), message: String(e?.message ?? error), timestamp: Date.now() });
    throw error;
  };

  const send = async <T>(via: SentMessageRecord['via'], messages: LineMessage[], call: (sdk: LiffSdk) => Promise<T>): Promise<T> => {
    const target = getSdk(via);
    assertValid(via, messages);
    let result: T;
    try {
      result = await call(target);
    } catch (error) {
      return reportError(via, error);
    }
    const cancelled = via === 'shareTargetPicker' && !result;
    if (!cancelled) {
      emit({ type: 'send', via, messages, ...(mock ? { personaId: mock.getPersona().id } : {}), timestamp: Date.now() });
    }
    return result;
  };

  const client: LiffClient = {
    mode,
    liffId: config.liffId,

    get initialized() {
      return initialized;
    },

    get sdk() {
      return sdk;
    },

    init() {
      if (!initPromise) {
        initPromise = (async () => {
          if (!sdk) sdk = await loadLiffSdk();
          const options: Parameters<LiffSdk['init']>[0] = { liffId: config.liffId };
          if (config.withLoginOnExternalBrowser !== undefined) {
            options.withLoginOnExternalBrowser = config.withLoginOnExternalBrowser;
          }
          await sdk.init(options);
          initialized = true;
          emit({ type: 'init', mode, timestamp: Date.now() });
        })();
        // Allow retrying after a failed init.
        initPromise.catch(() => {
          initPromise = null;
        });
      }
      return initPromise;
    },

    isInClient: () => getSdk('isInClient').isInClient(),
    isLoggedIn: () => getSdk('isLoggedIn').isLoggedIn(),
    login: (options) => getSdk('login').login(options),
    logout: () => getSdk('logout').logout(),
    getOS: () => getSdk('getOS').getOS(),
    getLanguage: () => getSdk('getLanguage').getLanguage(),
    getContext: () => getSdk('getContext').getContext(),
    getProfile: async () => {
      const sdk = getSdk('getProfile');
      try {
        return await sdk.getProfile();
      } catch (error) {
        return reportError('getProfile', error);
      }
    },
    getAccessToken: () => getSdk('getAccessToken').getAccessToken(),
    getIDToken: () => getSdk('getIDToken').getIDToken(),
    getDecodedIDToken: () => getSdk('getDecodedIDToken').getDecodedIDToken(),
    getFriendship: async () => getSdk('getFriendship').getFriendship(),
    isApiAvailable: (apiName) => getSdk('isApiAvailable').isApiAvailable(apiName),
    openWindow: (params) => getSdk('openWindow').openWindow(params),
    closeWindow: () => getSdk('closeWindow').closeWindow(),

    async sendMessages(messages) {
      await send('sendMessages', messages, (sdk) => sdk.sendMessages(messages));
    },

    shareTargetPicker(messages, options) {
      return send('shareTargetPicker', messages, (sdk) => sdk.shareTargetPicker(messages, options));
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    switchPersona: (persona) => requireMock('switchPersona').switchPersona(persona),
    getPersona: () => requireMock('getPersona').getPersona(),
    listPersonas: () => requireMock('listPersonas').listPersonas(),
    getSentMessages: () => requireMock('getSentMessages').getSentMessages(),
    clearSentMessages: () => requireMock('clearSentMessages').clearSentMessages(),
  };

  return client;
}
