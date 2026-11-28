// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FlexBuilder,
  bindFlexActions,
  bubble,
  button,
  createLiffClient,
  flexMessage,
  mountDevtools,
  renderFlexHtml,
  text,
  uriAction,
  vbox,
  type DevtoolsHandle,
  type LiffSdk,
} from '../src';

const LIFF_ID = '1234567890-AbCdEfGh';
const good = () => FlexBuilder.bubble().body([text('Hello devtools')]).toMessage('Hello');
const bad = () => flexMessage('Bad', bubble({ body: vbox([text('')]) }));

let handle: DevtoolsHandle | undefined;
afterEach(() => {
  handle?.unmount();
  handle = undefined;
});

const shadow = () => document.querySelector('line-dx-devtools')!.shadowRoot!;
const click = (selector: string) => (shadow().querySelector(selector) as HTMLElement).click();

describe('mountDevtools', () => {
  it('mounts a launcher and toggles the panel', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff);
    expect(document.querySelectorAll('line-dx-devtools')).toHaveLength(1);
    expect(shadow().querySelector('.fab')).not.toBeNull();
    expect(shadow().querySelector('.panel')).toBeNull();
    click('[data-cmd=toggle]');
    expect(shadow().querySelector('.panel')).not.toBeNull();
    expect(shadow().querySelector('.chip')?.textContent).toBe('mock');
    expect(shadow().textContent).toContain('No messages yet');
    click('[data-cmd=close]');
    expect(shadow().querySelector('.panel')).toBeNull();
  });

  it('shows sent messages rendered as chat, and blocked payloads with paths', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff, { open: true });
    await liff.init();
    await liff.sendMessages([good()]);
    await expect(liff.sendMessages([bad()])).rejects.toThrow();

    const entries = shadow().querySelectorAll('.entry');
    expect(entries).toHaveLength(2);
    expect(entries[0]!.textContent).toContain('Blocked');
    expect(entries[0]!.textContent).toContain('$[0].contents.body.contents[0].text');
    expect(entries[1]!.textContent).toContain('Sent');
    expect(entries[1]!.querySelector('.ldx-chat')?.textContent).toContain('Hello devtools');
    expect(shadow().textContent).toContain('init() — mock mode');
  });

  it('counts unread events on the badge while closed', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff);
    await liff.init();
    await liff.sendMessages([good()]);
    await liff.sendMessages([good()]);
    expect(shadow().querySelector('.badge')?.textContent).toBe('2');
    await liff.sendMessages([bad()]).catch(() => {});
    expect(shadow().querySelector('.badge.err')?.textContent).toBe('1');
    handle.open();
    expect(shadow().querySelector('.badge')).toBeNull();
  });

  it('switches persona and toggles login from the Persona tab', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff, { open: true });
    await liff.init();
    click('[data-cmd=tab][data-id=persona]');
    expect(shadow().querySelector('.me')?.textContent).toContain('Admin (mock)');
    click('[data-cmd=persona][data-id=guest]');
    expect(liff.getPersona().id).toBe('guest');
    expect(shadow().querySelector('.persona.on')?.textContent).toContain('Guest');
    expect(shadow().textContent).toContain('Logged out');
    click('[data-cmd=login]');
    expect(liff.isLoggedIn()).toBe(true);
    click('[data-cmd=logout]');
    expect(liff.isLoggedIn()).toBe(false);
  });

  it('shows context information', async () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff, { open: true });
    await liff.init();
    click('[data-cmd=tab][data-id=context]');
    const textContent = shadow().textContent ?? '';
    expect(textContent).toContain(LIFF_ID);
    expect(textContent).toContain('"type": "utou"');
    expect(textContent).toContain('https://access.line.me');
  });

  it('copies JSON and opens the playground', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff, { open: true, playgroundUrl: 'https://play.test/' });
    await liff.init();
    await liff.sendMessages([good()]);
    click('[data-cmd=copy]');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('"altText": "Hello"'));
    click('[data-cmd=playground]');
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/play\.test\/#json=/), '_blank', 'noopener');
    open.mockRestore();
    vi.unstubAllGlobals();
  });

  it('toggles with Alt+Shift+D and unmounts cleanly', () => {
    const liff = createLiffClient({ liffId: LIFF_ID, mock: true, logger: false });
    handle = mountDevtools(liff, { position: 'bottom-left' });
    expect(shadow().querySelector('.wrap.left')).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', altKey: true, shiftKey: true }));
    expect(shadow().querySelector('.panel')).not.toBeNull();
    handle.unmount();
    handle = undefined;
    expect(document.querySelector('line-dx-devtools')).toBeNull();
  });

  it('works in real mode without persona controls', async () => {
    const sdk = {
      init: async () => {},
      sendMessages: async () => {},
      isInClient: () => true,
      isLoggedIn: () => true,
      getOS: () => 'android',
      getLanguage: () => 'th',
      getContext: () => ({ type: 'group', liffId: LIFF_ID }),
      getDecodedIDToken: () => null,
    } as unknown as LiffSdk;
    const liff = createLiffClient({ liffId: LIFF_ID, mock: false, sdk, logger: false });
    handle = mountDevtools(liff, { open: true });
    await liff.init();
    await liff.sendMessages([good()]);
    expect(shadow().querySelector('.chip.real')?.textContent).toBe('real');
    expect(shadow().querySelectorAll('.entry')).toHaveLength(1);
    click('[data-cmd=tab][data-id=persona]');
    expect(shadow().textContent).toContain('Personas are available in');
  });
});

describe('bindFlexActions', () => {
  it('fires on click and keyboard activation', () => {
    const root = document.createElement('div');
    root.innerHTML = renderFlexHtml(bubble({ body: vbox([button(uriAction('Go', 'https://a.test'))]) }));
    document.body.appendChild(root);
    const handler = vi.fn();
    const off = bindFlexActions(root, handler);
    const btn = root.querySelector('[data-ldx-action]') as HTMLElement;
    btn.click();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler.mock.calls[0]![0]).toEqual({ type: 'uri', label: 'Go', uri: 'https://a.test' });
    off();
    btn.click();
    expect(handler).toHaveBeenCalledTimes(2);
    root.remove();
  });
});
