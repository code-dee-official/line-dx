import { LineDxError } from '../errors';
import { getByteSize, formatBytes } from '../flex/validator';
import type { LineMessage } from '../flex/types';
import { PERSONAS } from './personas';
import { TAG, formatMessagesPreview, resolveLogger } from './messages';
import type {
  LiffContext,
  LiffDecodedIdToken,
  LiffFriendship,
  LiffInitOptions,
  LiffLoginOptions,
  LiffOpenWindowOptions,
  LiffOS,
  LiffPersona,
  LiffProfile,
  LiffSdk,
  LineDxLogger,
  MockOptions,
  SentMessageRecord,
  ShareTargetPickerOptions,
  ShareTargetPickerResult,
} from './types';

function base64url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

/**
 * An in-memory implementation of the LIFF SDK for local development and tests.
 * Every call resolves instantly (unless `latency` is set) and nothing leaves the machine.
 */
export class MockLiffEngine implements LiffSdk {
  private readonly personas = new Map<string, LiffPersona>();
  private persona: LiffPersona;
  private loggedIn: boolean;
  private tokenExpired: boolean;
  private initialized = false;
  private liffId: string | null = null;
  private readonly sent: SentMessageRecord[] = [];
  private readonly logger: LineDxLogger;
  private readonly options: MockOptions;
  private resolveReady!: () => void;
  private readonly stateListeners = new Set<(reason: 'persona' | 'login' | 'logout') => void>();

  /** Resolves after `init()` completes, mirroring `liff.ready`. */
  readonly ready: Promise<void> = new Promise((r) => (this.resolveReady = r));

  constructor(options: MockOptions = {}, logger?: LineDxLogger | false) {
    this.options = options;
    this.logger = resolveLogger(logger);
    for (const p of Object.values(PERSONAS)) this.personas.set(p.id, p);
    for (const [id, p] of Object.entries(options.personas ?? {})) this.personas.set(id, { ...p, id });
    this.persona = this.resolvePersona(options.persona ?? 'admin');
    this.loggedIn = this.persona.loggedIn;
    this.tokenExpired = this.persona.tokenExpired;
  }

  /** Called whenever the persona or the login state changes. Returns an unsubscribe function. */
  onStateChange(listener: (reason: 'persona' | 'login' | 'logout') => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  private emitState(reason: 'persona' | 'login' | 'logout'): void {
    for (const l of this.stateListeners) l(reason);
  }

  // -------------------------------------------------------------------------
  // Persona management
  // -------------------------------------------------------------------------

  private resolvePersona(input: string | LiffPersona): LiffPersona {
    if (typeof input !== 'string') {
      this.personas.set(input.id, input);
      return input;
    }
    const found = this.personas.get(input);
    if (!found) {
      throw new LineDxError('UNKNOWN_PERSONA', `Unknown persona "${input}". Available: ${[...this.personas.keys()].join(', ')}.`);
    }
    return found;
  }

  switchPersona(input: string | LiffPersona): LiffPersona {
    this.persona = this.resolvePersona(input);
    this.loggedIn = this.persona.loggedIn;
    this.tokenExpired = this.persona.tokenExpired;
    this.logger.log(`${TAG} 🎭 Switched persona → ${this.describePersona()}`);
    this.emitState('persona');
    return this.persona;
  }

  getPersona(): LiffPersona {
    return this.persona;
  }

  listPersonas(): LiffPersona[] {
    return [...this.personas.values()];
  }

  getSentMessages(): SentMessageRecord[] {
    return [...this.sent];
  }

  clearSentMessages(): void {
    this.sent.length = 0;
  }

  private describePersona(): string {
    const p = this.persona;
    const flags = [
      p.inClient ? 'in LINE app' : 'external browser',
      this.loggedIn ? 'logged in' : 'logged out',
      this.tokenExpired ? 'token EXPIRED' : '',
      p.os,
    ].filter(Boolean);
    return `${p.label} "${p.profile.displayName}" (${flags.join(', ')})`;
  }

  // -------------------------------------------------------------------------
  // Guards
  // -------------------------------------------------------------------------

  private requireInit(api: string): void {
    if (!this.initialized) throw new LineDxError('NOT_INITIALIZED', `liff.${api}() was called before init() resolved.`);
  }

  private requireAuth(api: string): void {
    this.requireInit(api);
    if (!this.loggedIn) {
      throw new LineDxError('UNAUTHORIZED', `liff.${api}(): need access_token for api call, please login first (persona "${this.persona.label}" is logged out).`);
    }
    if (this.tokenExpired) {
      throw new LineDxError('401', `liff.${api}(): the access token expired (persona "${this.persona.label}"). Call login() to refresh it.`);
    }
  }

  // -------------------------------------------------------------------------
  // LIFF API
  // -------------------------------------------------------------------------

  async init(config: LiffInitOptions): Promise<void> {
    if (!config?.liffId) throw new LineDxError('INVALID_CONFIG', 'liffId is required.');
    await sleep(this.options.latency ?? 0);
    this.liffId = config.liffId;
    this.initialized = true;
    this.logger.log(`${TAG} 🧪 LIFF mock engine active for ${config.liffId} — persona: ${this.describePersona()}`);
    if (config.withLoginOnExternalBrowser && !this.persona.inClient && !this.loggedIn) this.login();
    this.resolveReady();
  }

  isInClient(): boolean {
    return this.persona.inClient;
  }

  isLoggedIn(): boolean {
    return this.loggedIn;
  }

  login(options?: LiffLoginOptions): void {
    this.loggedIn = true;
    this.tokenExpired = false;
    const redirect = options?.redirectUri ? ` (redirectUri: ${options.redirectUri})` : '';
    this.logger.log(`${TAG} 🔑 Mock login as "${this.persona.profile.displayName}"${redirect}`);
    this.emitState('login');
  }

  logout(): void {
    this.loggedIn = false;
    this.logger.log(`${TAG} 🚪 Mock logout`);
    this.emitState('logout');
  }

  getOS(): LiffOS | undefined {
    return this.persona.os;
  }

  getLanguage(): string {
    return this.persona.language;
  }

  getContext(): LiffContext | null {
    if (!this.initialized) return null;
    const endpointUrl =
      this.options.endpointUrl ??
      (typeof globalThis.location !== 'undefined' ? globalThis.location.origin : 'http://localhost');
    const p = this.persona;
    const context: LiffContext = {
      type: p.inClient ? 'utou' : 'external',
      liffId: this.liffId,
      viewType: 'full',
      endpointUrl,
      scope: ['profile', 'chat_message.write', 'openid', 'email'],
      accessTokenHash: this.loggedIn ? base64url(p.accessToken).slice(0, 22) : undefined,
      miniDomainAllowed: false,
      permanentLinkPattern: 'concat',
      ...(this.loggedIn ? { userId: p.profile.userId } : {}),
      ...(p.inClient ? { utouId: `UU${p.profile.userId.slice(1)}` } : {}),
      ...p.context,
    };
    return context;
  }

  async getProfile(): Promise<LiffProfile> {
    this.requireAuth('getProfile');
    await sleep(this.options.latency ?? 0);
    return { ...this.persona.profile };
  }

  getAccessToken(): string | null {
    return this.loggedIn ? this.persona.accessToken : null;
  }

  getDecodedIDToken(): LiffDecodedIdToken | null {
    if (!this.loggedIn || !this.liffId) return null;
    const now = Math.floor(Date.now() / 1000);
    const p = this.persona;
    const token: LiffDecodedIdToken = {
      iss: 'https://access.line.me',
      sub: p.profile.userId,
      aud: this.liffId.split('-')[0] ?? this.liffId,
      exp: this.tokenExpired ? now - 60 : now + 3600,
      iat: this.tokenExpired ? now - 3660 : now,
      amr: ['linesso'],
      name: p.profile.displayName,
    };
    if (p.profile.pictureUrl) token.picture = p.profile.pictureUrl;
    if (p.email) token.email = p.email;
    return token;
  }

  getIDToken(): string | null {
    const decoded = this.getDecodedIDToken();
    if (!decoded) return null;
    return `${base64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${base64url(JSON.stringify(decoded))}.mock-signature`;
  }

  async getFriendship(): Promise<LiffFriendship> {
    this.requireAuth('getFriendship');
    await sleep(this.options.latency ?? 0);
    return { friendFlag: this.persona.friend };
  }

  isApiAvailable(apiName: string): boolean {
    if (apiName === 'shareTargetPicker') return this.loggedIn;
    if (apiName === 'multipleLiffTransition' || apiName === 'subwindowOpen') return this.persona.inClient;
    return true;
  }

  async sendMessages(messages: unknown[]): Promise<void> {
    this.requireAuth('sendMessages');
    if (!this.persona.inClient) {
      throw new LineDxError(
        'FORBIDDEN',
        `liff.sendMessages() only works inside the LINE app, but persona "${this.persona.label}" is in an external browser. Use shareTargetPicker() or switch persona.`,
      );
    }
    await sleep(this.options.latency ?? 0);
    this.record('sendMessages', messages);
  }

  async shareTargetPicker(messages: unknown[], options?: ShareTargetPickerOptions): Promise<ShareTargetPickerResult> {
    this.requireAuth('shareTargetPicker');
    await sleep(this.options.latency ?? 0);
    if (this.options.shareTargetPickerResult === 'cancel') {
      this.logger.log(`${TAG} 🙅 shareTargetPicker() — user closed the picker (simulated cancel)`);
      return undefined;
    }
    this.record('shareTargetPicker', messages, options?.isMultiple === false ? 'single target' : 'multiple targets');
    return { status: 'success' };
  }

  openWindow(params: LiffOpenWindowOptions): void {
    this.logger.log(`${TAG} 🪟 openWindow(${params.url}${params.external ? ', external' : ''})`);
  }

  closeWindow(): void {
    this.logger.log(`${TAG} ❎ closeWindow()`);
  }

  private record(via: SentMessageRecord['via'], messages: unknown[], note?: string): void {
    this.sent.push({ via, personaId: this.persona.id, messages: messages as LineMessage[], timestamp: Date.now() });
    const count = `${messages.length} message${messages.length === 1 ? '' : 's'}`;
    const size = formatBytes(getByteSize(messages));
    const extra = note ? `, ${note}` : '';
    this.logger.log(
      `${TAG} 📤 ${via}() — ${count} (${size}${extra}) as "${this.persona.profile.displayName}"\n` +
        `${formatMessagesPreview(messages)}\n` +
        `  ↳ Paste the JSON into https://developers.line.biz/flex-simulator/ for a pixel preview.`,
    );
  }
}
