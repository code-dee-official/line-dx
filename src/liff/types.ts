import type { LineMessage } from '../flex/types';
import type { FlexValidationIssue, FlexValidationOptions } from '../flex/validator';

export type LiffOS = 'ios' | 'android' | 'web';

export type LiffContextType = 'utou' | 'group' | 'room' | 'square_chat' | 'external' | 'none';

export type LiffViewType = 'compact' | 'tall' | 'full' | 'frame' | 'full-flex';

export interface LiffProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  statusMessage?: string;
}

export interface LiffContext {
  type: LiffContextType;
  liffId: string | null;
  viewType?: LiffViewType;
  endpointUrl?: string;
  userId?: string;
  utouId?: string;
  groupId?: string;
  roomId?: string;
  squareChatId?: string;
  accessTokenHash?: string;
  scope?: string[];
  availability?: Record<string, { permission: boolean; minVer?: string; unsupportedFromVer?: string }>;
  menuColorSetting?: { adaptableColorSchemes: string[]; currentColorScheme: string; menuColor: string; menuIcon: string };
  miniDomainAllowed?: boolean;
  permanentLinkPattern?: string;
}

export interface LiffDecodedIdToken {
  iss: string;
  sub: string;
  aud: string;
  exp: number;
  iat: number;
  name?: string;
  picture?: string;
  email?: string;
  amr?: string[];
}

export interface LiffFriendship {
  friendFlag: boolean;
}

export interface ShareTargetPickerOptions {
  isMultiple?: boolean;
}

export type ShareTargetPickerResult = { status: 'success' } | false | undefined;

export interface LiffInitOptions {
  liffId: string;
  withLoginOnExternalBrowser?: boolean;
}

export interface LiffLoginOptions {
  redirectUri?: string;
}

export interface LiffOpenWindowOptions {
  url: string;
  external?: boolean;
}

/**
 * The subset of the `@line/liff` SDK that line-dx wraps.
 * Any object with this shape can be passed as `config.sdk`.
 */
export interface LiffSdk {
  init(config: LiffInitOptions): Promise<void>;
  ready?: Promise<void>;
  isInClient(): boolean;
  isLoggedIn(): boolean;
  login(options?: LiffLoginOptions): void;
  logout(): void;
  getOS(): LiffOS | undefined;
  getLanguage(): string;
  getContext(): LiffContext | null;
  getProfile(): Promise<LiffProfile>;
  getAccessToken(): string | null;
  getIDToken(): string | null;
  getDecodedIDToken(): LiffDecodedIdToken | null;
  getFriendship(): Promise<LiffFriendship>;
  isApiAvailable(apiName: string): boolean;
  sendMessages(messages: unknown[]): Promise<void>;
  shareTargetPicker(messages: unknown[], options?: ShareTargetPickerOptions): Promise<ShareTargetPickerResult>;
  openWindow(params: LiffOpenWindowOptions): void;
  closeWindow(): void;
}

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

export type BuiltInPersonaId = 'admin' | 'guest' | 'expired';

/** A simulated LINE user for the mock engine. */
export interface LiffPersona {
  id: string;
  /** Human-readable label shown in console logs. */
  label: string;
  profile: LiffProfile;
  /** Is the user logged in when the app starts? */
  loggedIn: boolean;
  /** Is the app running inside the LINE app (vs. an external browser)? */
  inClient: boolean;
  os: LiffOS;
  language: string;
  /** Is the user a friend of the linked LINE Official Account? */
  friend: boolean;
  /** When `true`, every authenticated API call rejects with a 401-style error. */
  tokenExpired: boolean;
  accessToken: string;
  email?: string;
  context?: Partial<LiffContext>;
}

// ---------------------------------------------------------------------------
// Client config
// ---------------------------------------------------------------------------

/** Minimal logger interface (defaults to `console`). */
export interface LineDxLogger {
  log(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface MockOptions {
  /** Persona to start with. Default: `'admin'`. */
  persona?: BuiltInPersonaId | string | LiffPersona;
  /** Additional or overriding personas, keyed by id. */
  personas?: Record<string, LiffPersona>;
  /** Artificial latency (ms) for async mock calls. Default: `0` (instant). */
  latency?: number;
  /** What the simulated share target picker returns. Default: `'success'`. */
  shareTargetPickerResult?: 'success' | 'cancel';
  /** Override the endpoint URL reported by `getContext()`. */
  endpointUrl?: string;
}

export interface LiffClientConfig {
  liffId: string;
  /**
   * `true` forces the mock engine, `false` forces the real SDK, and
   * `'auto'` (default) uses the mock on `localhost` / `127.0.0.1` / `[::1]`.
   */
  mock?: boolean | 'auto';
  /** Options for the mock engine. */
  mockOptions?: MockOptions;
  /** Passed through to `liff.init()`. */
  withLoginOnExternalBrowser?: boolean;
  /**
   * Provide the real SDK instance yourself (e.g. `import liff from '@line/liff'`).
   * If omitted, `@line/liff` is loaded with a dynamic `import()`.
   */
  sdk?: LiffSdk;
  /** Hostname used for auto-detection. Defaults to `globalThis.location.hostname`. */
  hostname?: string;
  /** Validate Flex payloads before sending (in both modes). Default: `true`. */
  validateMessages?: boolean;
  /** Options forwarded to `validateFlexPayload()`. */
  validationOptions?: FlexValidationOptions;
  /** Custom logger, or `false` to silence all output. Default: `console`. */
  logger?: LineDxLogger | false;
}

export type LiffMode = 'mock' | 'real';

/** Unified client returned by `createLiffClient()`. */
export interface LiffClient {
  readonly mode: LiffMode;
  readonly liffId: string;
  /** `true` after `init()` resolved. */
  readonly initialized: boolean;
  init(): Promise<void>;
  isInClient(): boolean;
  isLoggedIn(): boolean;
  login(options?: LiffLoginOptions): void;
  logout(): void;
  getOS(): LiffOS | undefined;
  getLanguage(): string;
  getContext(): LiffContext | null;
  getProfile(): Promise<LiffProfile>;
  getAccessToken(): string | null;
  getIDToken(): string | null;
  getDecodedIDToken(): LiffDecodedIdToken | null;
  getFriendship(): Promise<LiffFriendship>;
  isApiAvailable(apiName: string): boolean;
  sendMessages(messages: LineMessage[]): Promise<void>;
  shareTargetPicker(messages: LineMessage[], options?: ShareTargetPickerOptions): Promise<ShareTargetPickerResult>;
  openWindow(params: LiffOpenWindowOptions): void;
  closeWindow(): void;

  // --- Mock-only helpers (throw `MOCK_ONLY` in real mode) -----------------
  /** Switch the simulated user. */
  switchPersona(persona: BuiltInPersonaId | string | LiffPersona): LiffPersona;
  /** Current simulated user. */
  getPersona(): LiffPersona;
  /** All registered personas. */
  listPersonas(): LiffPersona[];
  /** Messages captured by the mock `sendMessages()` / `shareTargetPicker()`. */
  getSentMessages(): SentMessageRecord[];
  clearSentMessages(): void;

  /**
   * Listen to client activity (sends, blocked payloads, warnings, auth and
   * persona changes). Works in both modes. Returns an unsubscribe function.
   */
  subscribe(listener: (event: LiffClientEvent) => void): () => void;

  /**
   * The underlying SDK: the `MockLiffEngine` in mock mode, or `@line/liff`
   * in real mode (available after `init()` unless passed via `config.sdk`).
   */
  readonly sdk: LiffSdk | null;
}

export type LiffClientEvent =
  | { type: 'init'; mode: LiffMode; timestamp: number }
  | { type: 'send'; via: SentMessageRecord['via']; messages: LineMessage[]; personaId?: string; timestamp: number }
  | {
      type: 'blocked';
      via: SentMessageRecord['via'];
      messages: LineMessage[];
      errors: FlexValidationIssue[];
      warnings: FlexValidationIssue[];
      timestamp: number;
    }
  | { type: 'warning'; via: SentMessageRecord['via']; warnings: FlexValidationIssue[]; timestamp: number }
  | { type: 'error'; api: string; code: string; message: string; timestamp: number }
  | { type: 'state'; reason: 'persona' | 'login' | 'logout'; persona?: LiffPersona; loggedIn: boolean; timestamp: number };

export interface SentMessageRecord {
  via: 'sendMessages' | 'shareTargetPicker';
  personaId: string;
  messages: LineMessage[];
  timestamp: number;
}
