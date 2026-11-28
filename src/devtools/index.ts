/**
 * line-dx devtools: a floating in-page panel for LIFF apps.
 *
 * - See every message your app sends, rendered like the LINE chat
 * - Blocked payloads show the exact JSON path of each error
 * - Switch personas and log in / out with one click (mock mode)
 * - Inspect context, OS, language and ID token
 *
 * @example
 * import { createLiffClient } from 'line-dx';
 * import { mountDevtools } from 'line-dx/devtools';
 *
 * const liff = createLiffClient({ liffId });
 * if (liff.mode === 'mock') mountDevtools(liff);
 */
import { escapeHtml, renderChatHtml, FLEX_PREVIEW_CSS } from '../render/flex-html';
import { createPlaygroundUrl, PLAYGROUND_URL } from '../render/share';
import type { LiffClient, LiffClientEvent, LiffPersona } from '../liff/types';

export interface DevtoolsOptions {
  /** Corner for the launcher button. Default: `'bottom-right'`. */
  position?: 'bottom-right' | 'bottom-left';
  /** Open the panel immediately. Default: `false`. */
  open?: boolean;
  /** Element to attach to. Default: `document.body`. */
  container?: HTMLElement;
  /** Base URL used by "Open in Playground". */
  playgroundUrl?: string;
  /** Toggle with Alt+Shift+D. Default: `true`. */
  hotkey?: boolean;
  /** Max number of events kept in the log. Default: `50`. */
  maxEntries?: number;
}

export interface DevtoolsHandle {
  open(): void;
  close(): void;
  toggle(): void;
  unmount(): void;
  /** The host element (contains a shadow root). */
  readonly element: HTMLElement;
}

type Tab = 'messages' | 'persona' | 'context';

interface Entry {
  id: number;
  event: LiffClientEvent;
}

const LOGO = `<svg viewBox="0 0 128 128" width="30" height="30" aria-hidden="true"><defs><linearGradient id="ldxg" gradientUnits="userSpaceOnUse" x1="24" y1="30" x2="108" y2="96"><stop offset="0" stop-color="#6EE7B7"/><stop offset="1" stop-color="#10B981"/></linearGradient></defs><g fill="none" stroke="url(#ldxg)" stroke-width="12" stroke-linecap="round"><circle cx="42" cy="73" r="16"/><path d="M58 33 V89"/><path d="M77 57 L102 89 M102 57 L77 89"/></g></svg>`;

const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.wrap{position:fixed;bottom:20px;z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans Thai",Roboto,sans-serif;font-size:13px;color:#E6F4EE}
.wrap.right{right:20px}.wrap.left{left:20px}
.fab{width:56px;height:56px;border-radius:18px;border:1px solid #1E4D3A;background:#0B1F17;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35);position:relative;transition:transform .15s}
.fab:hover{transform:translateY(-2px)}
.badge{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 6px;border-radius:10px;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;background:#10B981;color:#04140D;border:2px solid #0B1F17}
.badge.err{background:#F2555A;color:#fff}
.panel{position:absolute;bottom:68px;width:min(420px,calc(100vw - 40px));height:min(620px,calc(100vh - 110px));background:#0E1714;border:1px solid #1F3A2F;border-radius:16px;box-shadow:0 18px 48px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden}
.right .panel{right:0}.left .panel{left:0}
.head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #1F3A2F;background:#0B1F17}
.title{font-weight:700;font-size:14px;flex:1}
.title small{font-weight:500;color:#7FA393;margin-left:4px}
.chip{font-size:10px;font-weight:700;letter-spacing:.04em;padding:3px 7px;border-radius:999px;background:#183528;color:#6EE7B7;text-transform:uppercase}
.chip.real{background:#3A2A12;color:#F7C873}
.chip.muted{background:#1B2723;color:#9DB5AA;text-transform:none;letter-spacing:0;font-weight:600}
.chip.bad{background:#3B1517;color:#FF9EA1}
.icon-btn{background:none;border:0;color:#9DB5AA;cursor:pointer;font-size:18px;line-height:1;padding:4px 6px;border-radius:6px}
.icon-btn:hover{background:#183528;color:#fff}
.tabs{display:flex;gap:4px;padding:8px 10px;border-bottom:1px solid #1F3A2F}
.tab{flex:1;background:none;border:0;color:#9DB5AA;padding:7px 0;border-radius:8px;cursor:pointer;font:inherit;font-weight:600}
.tab.on{background:#183528;color:#E6F4EE}
.body{flex:1;overflow:auto;padding:12px}
.empty{color:#7FA393;text-align:center;padding:48px 16px;line-height:1.6}
.entry{border:1px solid #1F3A2F;border-radius:12px;margin-bottom:12px;overflow:hidden;background:#101D19}
.entry.blocked{border-color:#5A2528}
.ehead{display:flex;align-items:center;gap:8px;padding:8px 10px;font-weight:600}
.ehead .time{margin-left:auto;color:#7FA393;font-weight:500;font-variant-numeric:tabular-nums}
.ok{color:#6EE7B7}.bad{color:#FF9EA1}.warn{color:#F7C873}
.issues{margin:0;padding:8px 10px;list-style:none;border-top:1px solid #1F3A2F;background:#170F10}
.issues li{padding:4px 0;line-height:1.45}
.issues code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:#FFB4B6;word-break:break-all}
.issues .w code{color:#F7C873}
.issues .code{color:#8C6A6B;font-size:11px}
.preview{max-height:380px;overflow:auto}
.preview .ldx-chat{padding:12px 10px}
.actions{display:flex;gap:6px;padding:8px 10px;border-top:1px solid #1F3A2F}
.btn{background:#183528;border:1px solid #23503D;color:#D7F5E8;border-radius:8px;padding:6px 10px;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.btn:hover{background:#1F4734}
.btn.primary{background:#10B981;border-color:#10B981;color:#04140D}
.line{padding:6px 10px;border-radius:8px;background:#101D19;margin-bottom:6px;color:#B9D3C7;display:flex;gap:8px}
.line .time{margin-left:auto;color:#7FA393}
.me{display:flex;gap:12px;align-items:center;padding:12px;border-radius:12px;background:#101D19;border:1px solid #1F3A2F;margin-bottom:14px}
.avatar{width:48px;height:48px;border-radius:50%;background:#183528;flex:0 0 auto;object-fit:cover;display:flex;align-items:center;justify-content:center;font-weight:700;color:#6EE7B7;font-size:18px}
.me .name{font-weight:700;font-size:15px;margin-bottom:4px}
.flags{display:flex;flex-wrap:wrap;gap:4px}
.section{font-size:11px;font-weight:700;letter-spacing:.06em;color:#7FA393;text-transform:uppercase;margin:4px 0 8px}
.persona{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:#101D19;border:1px solid #1F3A2F;color:inherit;border-radius:10px;padding:10px 12px;margin-bottom:8px;cursor:pointer;font:inherit}
.persona:hover{border-color:#2F6B52}
.persona.on{border-color:#10B981;background:#123024}
.persona .pname{font-weight:700}
.persona .pdesc{color:#9DB5AA;font-size:12px;margin-top:2px}
.dot{width:10px;height:10px;border-radius:50%;border:2px solid #2F6B52;flex:0 0 auto}
.persona.on .dot{background:#10B981;border-color:#10B981}
.row{display:flex;gap:8px;margin:12px 0}
table{width:100%;border-collapse:collapse;margin-bottom:12px}
td{padding:6px 4px;border-bottom:1px solid #1B2B25;vertical-align:top}
td:first-child{color:#7FA393;width:38%}
pre{margin:0 0 12px;padding:10px;border-radius:10px;background:#0A110F;border:1px solid #1B2B25;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.5;color:#CDE7DB;white-space:pre-wrap;word-break:break-all}
.toast{position:absolute;bottom:72px;left:50%;transform:translateX(-50%);background:#10B981;color:#04140D;font-weight:700;padding:8px 14px;border-radius:999px;font-size:12px;pointer-events:none;white-space:nowrap}
.foot{padding:8px 12px;border-top:1px solid #1F3A2F;color:#5F8273;font-size:11px;display:flex;justify-content:space-between}
`;

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function personaFlags(p: LiffPersona, loggedIn: boolean): string {
  const flags = [
    `<span class="chip muted">${p.inClient ? 'In LINE app' : 'External browser'}</span>`,
    `<span class="chip ${loggedIn ? 'muted' : 'bad'}">${loggedIn ? 'Logged in' : 'Logged out'}</span>`,
    `<span class="chip muted">${escapeHtml(p.os)}</span>`,
    `<span class="chip muted">${escapeHtml(p.language)}</span>`,
  ];
  if (p.tokenExpired) flags.push('<span class="chip bad">Token expired</span>');
  if (p.friend) flags.push('<span class="chip muted">Friend</span>');
  return flags.join('');
}

function avatarHtml(name: string, url?: string): string {
  if (url && /^https:\/\//i.test(url)) return `<img class="avatar" src="${escapeHtml(url)}" alt="" referrerpolicy="no-referrer">`;
  return `<div class="avatar">${escapeHtml((name.trim()[0] ?? '?').toUpperCase())}</div>`;
}

/** Mount the devtools panel. Browser only. */
export function mountDevtools(client: LiffClient, options: DevtoolsOptions = {}): DevtoolsHandle {
  if (typeof document === 'undefined') {
    throw new Error('mountDevtools() needs a browser environment (document is undefined).');
  }
  const maxEntries = options.maxEntries ?? 50;
  const playgroundBase = options.playgroundUrl ?? PLAYGROUND_URL;
  const isMock = client.mode === 'mock';

  const host = document.createElement('line-dx-devtools');
  const root = host.attachShadow({ mode: 'open' });
  (options.container ?? document.body).appendChild(host);

  let isOpen = options.open ?? false;
  let tab: Tab = 'messages';
  let unread = 0;
  let unreadErrors = 0;
  let seq = 0;
  let toast = '';
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const entries: Entry[] = [];

  const showToast = (text: string) => {
    toast = text;
    render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = '';
      render();
    }, 1600);
  };

  // ---------------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------------

  const issuesHtml = (event: Extract<LiffClientEvent, { type: 'blocked' | 'warning' }>) => {
    const errors = event.type === 'blocked' ? event.errors : [];
    const items = [
      ...errors.map((i) => `<li><code>${escapeHtml(i.path)}</code><br>${escapeHtml(i.message)} <span class="code">${escapeHtml(i.code)}</span></li>`),
      ...event.warnings.map((i) => `<li class="w"><code>${escapeHtml(i.path)}</code><br>${escapeHtml(i.message)} <span class="code">${escapeHtml(i.code)}</span></li>`),
    ];
    return items.length ? `<ul class="issues">${items.join('')}</ul>` : '';
  };

  const entryHtml = ({ id, event }: Entry): string => {
    switch (event.type) {
      case 'send':
      case 'blocked': {
        const blocked = event.type === 'blocked';
        const status = blocked
          ? `<span class="bad">⛔ Blocked</span>`
          : `<span class="ok">✓ Sent</span>`;
        const persona = event.type === 'send' && event.personaId ? `<span class="chip muted">${escapeHtml(event.personaId)}</span>` : '';
        const count = `${event.messages.length} message${event.messages.length === 1 ? '' : 's'}`;
        return `<div class="entry${blocked ? ' blocked' : ''}">
          <div class="ehead">${status}<span>${escapeHtml(event.via)}()</span>${persona}<span class="chip muted">${count}</span><span class="time">${time(event.timestamp)}</span></div>
          ${blocked ? issuesHtml(event) : ''}
          <div class="preview">${renderChatHtml(event.messages)}</div>
          <div class="actions">
            <button class="btn" data-cmd="copy" data-id="${id}">Copy JSON</button>
            <button class="btn primary" data-cmd="playground" data-id="${id}">Open in Playground ↗</button>
          </div>
        </div>`;
      }
      case 'warning':
        return `<div class="entry"><div class="ehead"><span class="warn">⚠ Warnings</span><span>${escapeHtml(event.via)}()</span><span class="time">${time(event.timestamp)}</span></div>${issuesHtml(event)}</div>`;
      case 'error':
        return `<div class="line"><span class="bad">✖</span><span>${escapeHtml(event.api)}() → <b>${escapeHtml(event.code)}</b> ${escapeHtml(event.message)}</span><span class="time">${time(event.timestamp)}</span></div>`;
      case 'state': {
        const label = event.reason === 'persona' ? `Persona → ${escapeHtml(event.persona?.label ?? '')}` : event.reason === 'login' ? 'Logged in' : 'Logged out';
        return `<div class="line"><span class="ok">●</span><span>${label}</span><span class="time">${time(event.timestamp)}</span></div>`;
      }
      case 'init':
        return `<div class="line"><span class="ok">●</span><span>init() — ${escapeHtml(event.mode)} mode</span><span class="time">${time(event.timestamp)}</span></div>`;
    }
  };

  const messagesView = () =>
    entries.length
      ? `${[...entries].reverse().map(entryHtml).join('')}<div class="row"><button class="btn" data-cmd="clear">Clear log</button></div>`
      : `<div class="empty"><b>No messages yet</b><br>Call <code>sendMessages()</code> or <code>shareTargetPicker()</code> and they will appear here, rendered like the LINE chat.</div>`;

  const personaView = () => {
    if (!isMock) return `<div class="empty">Personas are available in <b>mock</b> mode.<br>Run on localhost or pass <code>mock: true</code>.</div>`;
    const current = client.getPersona();
    const loggedIn = client.isLoggedIn();
    const list = client
      .listPersonas()
      .map((p) => {
        const desc = [p.inClient ? 'LINE app' : 'external browser', p.loggedIn ? 'logged in' : 'logged out', p.tokenExpired ? 'expired token' : '', p.os]
          .filter(Boolean)
          .join(' · ');
        return `<button class="persona${p.id === current.id ? ' on' : ''}" data-cmd="persona" data-id="${escapeHtml(p.id)}"><span class="dot"></span><span><div class="pname">${escapeHtml(p.label)}</div><div class="pdesc">${escapeHtml(desc)}</div></span></button>`;
      })
      .join('');
    return `<div class="me">${avatarHtml(current.profile.displayName, current.profile.pictureUrl)}<div><div class="name">${escapeHtml(current.profile.displayName)}</div><div class="flags">${personaFlags(current, loggedIn)}</div></div></div>
      <div class="row">${loggedIn ? '<button class="btn" data-cmd="logout">Log out</button>' : '<button class="btn primary" data-cmd="login">Log in</button>'}</div>
      <div class="section">Switch persona</div>${list}`;
  };

  const contextView = () => {
    const safe = <T>(fn: () => T): T | string => {
      try {
        return fn();
      } catch (e) {
        return `⚠ ${(e as Error).message}`;
      }
    };
    const rows: Array<[string, unknown]> = [
      ['mode', client.mode],
      ['liffId', client.liffId],
      ['initialized', client.initialized],
      ['isInClient()', safe(() => client.isInClient())],
      ['isLoggedIn()', safe(() => client.isLoggedIn())],
      ['getOS()', safe(() => client.getOS())],
      ['getLanguage()', safe(() => client.getLanguage())],
    ];
    const json = (v: unknown) => escapeHtml(JSON.stringify(v, null, 2) ?? 'null');
    return `<table>${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(String(v))}</td></tr>`).join('')}</table>
      <div class="section">getContext()</div><pre>${json(safe(() => client.getContext()))}</pre>
      <div class="section">getDecodedIDToken()</div><pre>${json(safe(() => client.getDecodedIDToken()))}</pre>`;
  };

  function render(): void {
    const side = options.position === 'bottom-left' ? 'left' : 'right';
    const badge = unreadErrors
      ? `<span class="badge err">${unreadErrors}</span>`
      : unread
        ? `<span class="badge">${unread}</span>`
        : '';
    const tabBtn = (t: Tab, label: string) => `<button class="tab${tab === t ? ' on' : ''}" data-cmd="tab" data-id="${t}">${label}</button>`;
    const view = tab === 'messages' ? messagesView() : tab === 'persona' ? personaView() : contextView();
    const panel = isOpen
      ? `<div class="panel" role="dialog" aria-label="line-dx devtools">
          <div class="head">${LOGO}<div class="title">line-dx<small>devtools</small></div><span class="chip ${isMock ? '' : 'real'}">${isMock ? 'mock' : 'real'}</span><button class="icon-btn" data-cmd="close" aria-label="Close">×</button></div>
          <div class="tabs">${tabBtn('messages', 'Messages')}${tabBtn('persona', 'Persona')}${tabBtn('context', 'Context')}</div>
          <div class="body">${view}</div>
          <div class="foot"><span>Alt+Shift+D to toggle</span><span>Preview is approximate</span></div>
          ${toast ? `<div class="toast">${escapeHtml(toast)}</div>` : ''}
        </div>`
      : '';
    const body = root.querySelector('.body');
    const scroll = body ? body.scrollTop : 0;
    root.innerHTML = `<style>${CSS}\n${FLEX_PREVIEW_CSS}</style><div class="wrap ${side}">${panel}<button class="fab" data-cmd="toggle" aria-label="Toggle line-dx devtools">${LOGO}${badge}</button></div>`;
    const nextBody = root.querySelector('.body');
    if (nextBody) nextBody.scrollTop = scroll;
  }

  // ---------------------------------------------------------------------------
  // Interaction
  // ---------------------------------------------------------------------------

  const findEntry = (id: string | undefined) => entries.find((e) => String(e.id) === id);
  const payloadOf = (entry: Entry | undefined) => {
    const event = entry?.event;
    if (!event || (event.type !== 'send' && event.type !== 'blocked')) return undefined;
    return event.messages.length === 1 ? event.messages[0] : event.messages;
  };

  const onClick = (e: Event) => {
    const target = (e.target as Element | null)?.closest?.('[data-cmd]');
    if (!target) return;
    const cmd = target.getAttribute('data-cmd');
    const id = target.getAttribute('data-id') ?? undefined;
    switch (cmd) {
      case 'toggle':
        return handle.toggle();
      case 'close':
        return handle.close();
      case 'tab':
        tab = id as Tab;
        if (tab === 'messages') unread = unreadErrors = 0;
        return render();
      case 'persona':
        if (id) client.switchPersona(id);
        return showToast(`Switched to ${client.getPersona().label}`);
      case 'login':
        client.login();
        return render();
      case 'logout':
        client.logout();
        return render();
      case 'clear':
        entries.length = 0;
        return render();
      case 'copy': {
        const payload = payloadOf(findEntry(id));
        if (payload === undefined) return;
        const text = JSON.stringify(payload, null, 2);
        const done = () => showToast('JSON copied');
        try {
          void navigator.clipboard?.writeText(text).then(done, () => showToast('Copy failed'));
        } catch {
          showToast('Copy failed');
        }
        return;
      }
      case 'playground': {
        const payload = payloadOf(findEntry(id));
        if (payload !== undefined) window.open(createPlaygroundUrl(payload, playgroundBase), '_blank', 'noopener');
        return;
      }
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey && e.shiftKey && (e.key === 'D' || e.key === 'd' || e.code === 'KeyD')) {
      e.preventDefault();
      handle.toggle();
    }
  };

  const unsubscribe = client.subscribe((event) => {
    entries.push({ id: ++seq, event });
    if (entries.length > maxEntries) entries.splice(0, entries.length - maxEntries);
    if (!isOpen || tab !== 'messages') {
      if (event.type === 'blocked' || event.type === 'error') unreadErrors++;
      else if (event.type === 'send') unread++;
    }
    render();
  });

  root.addEventListener('click', onClick);
  if (options.hotkey !== false) window.addEventListener('keydown', onKey);

  const handle: DevtoolsHandle = {
    element: host,
    open() {
      isOpen = true;
      if (tab === 'messages') unread = unreadErrors = 0;
      render();
    },
    close() {
      isOpen = false;
      render();
    },
    toggle() {
      if (isOpen) handle.close();
      else handle.open();
    },
    unmount() {
      unsubscribe();
      clearTimeout(toastTimer);
      root.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
      host.remove();
    },
  };

  render();
  return handle;
}
