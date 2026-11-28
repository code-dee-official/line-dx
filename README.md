<p align="center">
  <img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/logo.svg" width="128" height="128" alt="line-dx logo">
</p>

<h1 align="center">line-dx</h1>

[![npm version](https://img.shields.io/npm/v/line-dx.svg?color=06C755)](https://www.npmjs.com/package/line-dx)
[![CI](https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml/badge.svg)](https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/types-included-3178C6.svg?logo=typescript&logoColor=white)](#)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](./package.json)
[![Bundle size](https://img.shields.io/bundlephobia/minzip/line-dx?label=minzip)](https://bundlephobia.com/package/line-dx)

**English** | [ภาษาไทย](./README.th.md)

**Developer experience toolkit for the LINE Messaging API (Flex Messages) and LINE LIFF.**

- 🧱 **Strict Flex Message types**, plus a chainable `FlexBuilder` and tiny functional helpers
- 🛡️ **`validateFlexPayload()`** catches the mistakes that otherwise come back as an opaque `400 Bad Request`, and reports the **exact JSON path**
- 🧪 **LIFF mock engine.** `createLiffClient()` uses the real `@line/liff` in production and switches to an instant, offline mock on `localhost`
- 🎭 **Personas.** Switch between Admin, Guest and Expired Token users to test every auth branch without a phone
- 📤 **Simulated `sendMessages()` / `shareTargetPicker()`** validate your payload and print a readable preview to the console
- 📦 Zero runtime dependencies, dual ESM/CJS, tree-shakeable, Node ≥ 18 and all modern browsers

```bash
npm install line-dx
# Only needed for real (non-mock) LIFF mode:
npm install @line/liff
```

---

## Table of contents

- [Quick start](#quick-start)
- [Flex Messages](#flex-messages)
  - [Functional helpers](#functional-helpers)
  - [Chainable FlexBuilder](#chainable-flexbuilder)
  - [Validation](#validation)
- [LIFF](#liff)
  - [Mock vs. real mode](#mock-vs-real-mode)
  - [Personas](#personas)
  - [sendMessages and shareTargetPicker](#sendmessages-and-sharetargetpicker)
  - [Testing with the mock engine](#testing-with-the-mock-engine)
- [API reference](#api-reference)
- [Subpath imports](#subpath-imports)
- [FAQ](#faq)
- [Contributing](#contributing)
- [License](#license)

---

## Quick start

```ts
import { createLiffClient, FlexBuilder, text, button, uriAction } from 'line-dx';

const liff = createLiffClient({ liffId: import.meta.env.VITE_LIFF_ID });
await liff.init(); // instant on localhost, real LIFF in production

const profile = await liff.getProfile();

const message = FlexBuilder.bubble()
  .body([text(`Hi ${profile.displayName} 👋`, { weight: 'bold', size: 'xl' })])
  .footer([button(uriAction('Open shop', 'https://example.com'), { style: 'primary' })])
  .toMessage('Welcome!');

await liff.sendMessages([message]); // validated before sending
```

On `http://localhost:5173` the console shows:

```
[line-dx] 🧪 LIFF mock engine active for 1234567890-AbCdEfGh — persona: Admin "Admin (mock)" (in LINE app, logged in, ios)
[line-dx] 📤 sendMessages() — 1 message (361 B) as "Admin (mock)"
  #0 flex  altText="Welcome!"
       bubble
         body: box vertical
           text "Hi Admin (mock) 👋" (bold, xl)
         footer: box vertical
           button (primary) [uri "Open shop"] → https://example.com
  ↳ Paste the JSON into https://developers.line.biz/flex-simulator/ for a pixel preview.
```

---

## Flex Messages

All builders return **plain JSON objects** that match the [Messaging API spec](https://developers.line.biz/en/reference/messaging-api/#flex-message), so you can pass them straight to `@line/bot-sdk`, `fetch`, or LIFF.

### Functional helpers

```ts
import { bubble, carousel, vbox, hbox, text, span, image, button, separator,
         uriAction, postbackAction, flexMessage } from 'line-dx';

const product = (name: string, price: number, id: string) =>
  bubble({
    size: 'kilo',
    hero: image(`https://cdn.example.com/${id}.jpg`, { size: 'full', aspectRatio: '20:13', aspectMode: 'cover' }),
    body: vbox([
      text(name, { weight: 'bold', size: 'lg', wrap: true }),
      hbox([text('Price', { color: '#888888', flex: 1 }), text(`฿${price}`, { align: 'end' })], { margin: 'md' }),
      separator({ margin: 'md' }),
      text([span('Free shipping ', { weight: 'bold' }), span('on orders over ฿500')], { size: 'xs', wrap: true }),
    ]),
    footer: vbox([button(postbackAction('Add to cart', `action=add&id=${id}`), { style: 'primary' })]),
  });

const message = flexMessage('New arrivals', carousel([
  product('Matcha Latte', 95, 'p1'),
  product('Thai Tea', 75, 'p2'),
]));
```

Every helper is fully typed. Typos like `size: 'big'` or `layout: 'row'` are compile-time errors.

### Chainable FlexBuilder

```ts
import { FlexBuilder, text, button, image, uriAction } from 'line-dx';

const receipt = FlexBuilder.bubble()
  .size('mega')
  .hero(image('https://cdn.example.com/hero.png', { size: 'full', aspectMode: 'cover' }))
  .body(
    FlexBuilder.box('vertical')
      .spacing('md')
      .padding('20px')
      .add(text('RECEIPT', { weight: 'bold', color: '#06C755' }))
      .add(text('Order #1042', { size: 'xl', weight: 'bold' })),
  )
  .footer([button(uriAction('View order', 'https://example.com/orders/1042'))])
  .styles({ footer: { separator: true } });

const message = receipt.toMessage('Your receipt for order #1042');

// Carousels accept builders or plain bubbles
const deck = FlexBuilder.carousel().add(receipt, receipt).toMessage('Orders');

// Validate at build time
const safe = FlexBuilder.message('Orders', deck.contents).buildOrThrow();
```

`build()` always returns a deep copy, so a builder can be reused as a template.

### Validation

```ts
import { validateFlexPayload } from 'line-dx';

const result = validateFlexPayload(message);

if (!result.valid) {
  console.table(result.errors);
  // ┌─────────┬────────────────────────────────────────────────────────┬──────────────┬─────────────────────────────────┐
  // │ (index) │ path                                                   │ code         │ message                         │
  // ├─────────┼────────────────────────────────────────────────────────┼──────────────┼─────────────────────────────────┤
  // │ 0       │ '$.contents.contents[3].body.contents[0].text'         │ 'EMPTY_TEXT' │ '"text" must not be an empty…'  │
  // └─────────┴────────────────────────────────────────────────────────┴──────────────┴─────────────────────────────────┘
}
```

It accepts a full Flex Message (`{ type: 'flex', altText, contents }`) or a bare `bubble` / `carousel`.

| Rule | Code | Severity |
| --- | --- | --- |
| Container JSON exceeds **50 KB** (UTF-8 bytes) | `PAYLOAD_TOO_LARGE` | error |
| A single bubble exceeds 30 KB | `BUBBLE_TOO_LARGE` | warning |
| Carousel has more than **12** bubbles | `CAROUSEL_TOO_MANY_BUBBLES` | error |
| Carousel has 0 bubbles | `CAROUSEL_EMPTY` | error |
| `uri` action not `https://`, `line://` or `tel:` | `INVALID_URL_SCHEME` | error |
| Image / icon / video URL not `https://` | `INVALID_URL_SCHEME` | error |
| `text` component or span with `""` | `EMPTY_TEXT` | error |
| Text that is only whitespace | `WHITESPACE_TEXT` | warning |
| Missing `altText`, or longer than 1500 chars | `MISSING_FIELD` / `ALT_TEXT_TOO_LONG` | error |
| Postback `data` longer than 300 chars | `VALUE_TOO_LONG` | error |
| Unknown component/action type, span outside text, video outside hero | `INVALID_TYPE` | error |
| Invalid box `layout`, bubble `size`, datetime picker `mode` | `INVALID_VALUE` | error |
| Missing required field (button `action`, button label, `uri`, `data` …) | `MISSING_FIELD` | error |
| Not an object / not JSON-serializable | `INVALID_PAYLOAD` | error |

Override limits per call:

```ts
validateFlexPayload(message, {
  maxBytes: 30 * 1024,
  maxCarouselBubbles: 10,
  allowedUriSchemes: ['https://', 'line://', 'tel:', 'http://'],
});
```

---

## LIFF

### Mock vs. real mode

```ts
import { createLiffClient } from 'line-dx';

const liff = createLiffClient({
  liffId: '1234567890-AbCdEfGh',
  mock: 'auto', // default
});
```

| `mock` | Behavior |
| --- | --- |
| `'auto'` (default) | Mock engine on `localhost`, `127.0.0.1`, `[::1]`; real `@line/liff` everywhere else |
| `true` | Always use the mock engine (Storybook, unit tests, demos) |
| `false` | Always use the real SDK |

In real mode, `@line/liff` is loaded with a lazy `import()` on `init()`, so it never ends up in your bundle unless you need it. You can also pass it in yourself:

```ts
import liffSdk from '@line/liff';
const liff = createLiffClient({ liffId, mock: false, sdk: liffSdk });
```

### Personas

The mock engine ships with three users that cover the usual auth branches:

| Persona | `isInClient()` | `isLoggedIn()` | `getOS()` | Behavior |
| --- | --- | --- | --- | --- |
| `admin` (default) | `true` | `true` | `ios` | Everything works; friend of the OA; has an email in the ID token |
| `guest` | `false` | `false` | `web` | External browser. `getProfile()` throws `UNAUTHORIZED` until `login()`; `sendMessages()` throws `FORBIDDEN` |
| `expired` | `true` | `true` | `android` | Authenticated calls reject with code `401` until `login()` refreshes the token |

```ts
const liff = createLiffClient({ liffId, mockOptions: { persona: 'guest' } });
await liff.init();

liff.isLoggedIn();          // false
liff.login();               // mock login, no redirect
await liff.getProfile();    // { userId: 'U…guest', displayName: 'Guest (mock)' }

liff.switchPersona('expired');
await liff.getProfile();    // ❌ LineDxError { code: '401' }
```

Custom personas:

```ts
import { definePersona } from 'line-dx';

const thaiAndroidUser = definePersona(
  { id: 'somchai', label: 'Somchai', language: 'th', os: 'android',
    profile: { userId: 'U123', displayName: 'สมชาย' } },
  'admin', // base persona to inherit from
);

const liff = createLiffClient({
  liffId,
  mockOptions: { personas: { somchai: thaiAndroidUser }, persona: 'somchai' },
});
```

A handy dev-only switcher:

```ts
if (liff.mode === 'mock') {
  (window as any).persona = (id: string) => liff.switchPersona(id);
  // In DevTools: persona('guest')
}
```

### sendMessages and shareTargetPicker

In **both** modes, messages are validated before they are sent (disable with `validateMessages: false`). Invalid payloads throw a `FlexValidationError` whose `errors` carry paths prefixed with the message index:

```ts
try {
  await liff.sendMessages([greeting, brokenCard]);
} catch (e) {
  if (e instanceof FlexValidationError) {
    e.errors[0].path; // '$[1].contents.body.contents[2].action.uri'
  }
}
```

In **mock** mode the call is recorded, a tree preview is logged, and nothing leaves your machine:

```ts
await liff.shareTargetPicker([message]);   // → { status: 'success' }
liff.getSentMessages();                     // [{ via: 'shareTargetPicker', personaId: 'admin', messages: [...], timestamp }]
```

Simulate the user closing the picker with `mockOptions: { shareTargetPickerResult: 'cancel' }` (it then resolves to `undefined`, like the real SDK).

### Testing with the mock engine

```ts
import { describe, it, expect } from 'vitest';
import { createLiffClient } from 'line-dx';
import { sendWelcome } from '../src/welcome';

describe('sendWelcome', () => {
  it('sends a valid welcome card', async () => {
    const liff = createLiffClient({ liffId: 'test', mock: true, logger: false });
    await liff.init();

    await sendWelcome(liff);

    const [sent] = liff.getSentMessages();
    expect(sent.messages[0]).toMatchObject({ type: 'flex', altText: 'Welcome!' });
  });

  it('asks guests to log in', async () => {
    const liff = createLiffClient({ liffId: 'test', mock: true, logger: false, mockOptions: { persona: 'guest' } });
    await liff.init();
    await expect(sendWelcome(liff)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
```

---

## API reference

### Flex: helpers

| Function | Returns | Notes |
| --- | --- | --- |
| `bubble(options?)` | `FlexBubble` | `header`, `hero`, `body`, `footer`, `size`, `styles`, `action` … |
| `carousel(bubbles)` | `FlexCarousel` | Max 12 bubbles |
| `flexMessage(altText, contents, quickReply?)` | `FlexMessage` | Ready to send |
| `textMessage(text)` | `TextMessage` | Plain text message |
| `box(layout, contents?, options?)` | `FlexBox` | `layout`: `vertical` \| `horizontal` \| `baseline` |
| `vbox` / `hbox` / `baseline(contents?, options?)` | `FlexBox` | Layout shorthands |
| `text(value \| spans, options?)` | `FlexText` | Pass `span[]` for rich text |
| `span(text, options?)` | `FlexSpan` | Only inside `text()` |
| `button(action, options?)` | `FlexButton` | |
| `image(url, options?)` | `FlexImage` | HTTPS only |
| `icon(url, options?)` | `FlexIcon` | Baseline boxes only |
| `separator(options?)` | `FlexSeparator` | |
| `video(url, previewUrl, altContent, options?)` | `FlexVideo` | Hero only |
| `uriAction(label, uri, desktopUri?)` | `UriAction` | |
| `messageAction(label, text)` | `MessageAction` | |
| `postbackAction(label, data, options?)` | `PostbackAction` | `displayText`, `inputOption`, `fillInText` |
| `datetimePickerAction(label, data, mode, options?)` | `DatetimePickerAction` | |
| `clipboardAction(label, text)` | `ClipboardAction` | |
| `cameraAction` / `cameraRollAction` / `locationAction(label)` | Action | Quick reply only |

### Flex: builder

| API | Description |
| --- | --- |
| `FlexBuilder.bubble()` | `BubbleBuilder`: `.size()` `.direction()` `.header()` `.hero()` `.body()` `.footer()` `.styles()` `.action()` `.build()` `.toMessage(altText)` |
| `FlexBuilder.carousel()` | `CarouselBuilder`: `.add(...bubbles)` `.length` `.build()` `.toMessage(altText)` |
| `FlexBuilder.box(layout?)` | `BoxBuilder`: `.add(...)` `.spacing()` `.margin()` `.padding()` `.background()` `.cornerRadius()` `.flex()` `.action()` `.set(props)` `.build()` |
| `FlexBuilder.message(altText, container)` | `MessageBuilder`: `.quickReply()` `.build()` `.validate(opts?)` `.buildOrThrow(opts?)` |

Section methods (`header`, `body`, `footer`) accept a `FlexBox`, a `BoxBuilder`, or an array of components (wrapped in a vertical box).

### Flex: validation and utilities

| API | Description |
| --- | --- |
| `validateFlexPayload(payload, options?)` | Returns `{ valid, errors, warnings, byteSize }` |
| `validateMessages(messages, options?)` | Validates a LIFF message array (1–5 messages; flex, text, image, sticker) |
| `getByteSize(value)` | UTF-8 byte length of `JSON.stringify(value)` |
| `formatBytes(bytes)` | `"1.23 KB"` |
| `renderMessagePreview(message)` | Multi-line tree preview string |
| `isFlexMessage(value)` | Type guard |
| `FLEX_LIMITS` | Default limits used by the validator |

`FlexValidationOptions`:

| Option | Default |
| --- | --- |
| `maxBytes` | `51200` (50 KB) |
| `maxBubbleBytes` | `30720` (30 KB, warning only) |
| `maxCarouselBubbles` | `12` |
| `allowedUriSchemes` | `['https://', 'line://', 'tel:']` |
| `allowedMediaSchemes` | `['https://']` |

### LIFF: `createLiffClient(config)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `liffId` | `string` | required | Your LIFF app ID |
| `mock` | `boolean \| 'auto'` | `'auto'` | See [mode table](#mock-vs-real-mode) |
| `mockOptions.persona` | `'admin' \| 'guest' \| 'expired' \| string \| LiffPersona` | `'admin'` | Starting persona |
| `mockOptions.personas` | `Record<string, LiffPersona>` | | Extra personas |
| `mockOptions.latency` | `number` (ms) | `0` | Artificial delay for async calls |
| `mockOptions.shareTargetPickerResult` | `'success' \| 'cancel'` | `'success'` | |
| `mockOptions.endpointUrl` | `string` | `location.origin` | Reported by `getContext()` |
| `withLoginOnExternalBrowser` | `boolean` | | Passed to `liff.init()` |
| `sdk` | `LiffSdk` | lazy `import('@line/liff')` | Inject the SDK yourself |
| `hostname` | `string` | `location.hostname` | Override auto-detection |
| `validateMessages` | `boolean` | `true` | Validate before `sendMessages` / `shareTargetPicker` |
| `validationOptions` | `FlexValidationOptions` | | Forwarded to the validator |
| `logger` | `{ log, warn, error } \| false` | `console` | `false` silences output |

### LIFF: client methods

| Method | Mock behavior |
| --- | --- |
| `init()` | Instant (or `latency`), idempotent, retryable after failure |
| `isInClient()` / `isLoggedIn()` | From persona |
| `login(options?)` / `logout()` | Toggle logged-in state; `login()` also refreshes an expired token |
| `getProfile()` | Persona profile; throws `UNAUTHORIZED` / `401` |
| `getContext()` | `utou` in client, `external` otherwise; `null` before init |
| `getOS()` / `getLanguage()` | From persona |
| `getAccessToken()` / `getIDToken()` / `getDecodedIDToken()` | Mock token and unsigned mock JWT (`exp` in the past for `expired`) |
| `getFriendship()` | `{ friendFlag }` from persona |
| `isApiAvailable(name)` | `shareTargetPicker` requires login; sub-window APIs require in-client |
| `sendMessages(messages)` | Validates, records, logs preview; `FORBIDDEN` outside the LINE app |
| `shareTargetPicker(messages, options?)` | Validates, records, logs; returns `{ status: 'success' }` or `undefined` |
| `openWindow(params)` / `closeWindow()` | Logged |
| `switchPersona(p)` / `getPersona()` / `listPersonas()` | **Mock only** |
| `getSentMessages()` / `clearSentMessages()` | **Mock only** |
| `mode` / `liffId` / `initialized` / `sdk` | Read-only properties |

### Errors

| Class | `code` | When |
| --- | --- | --- |
| `LineDxError` | `INVALID_CONFIG`, `NOT_INITIALIZED`, `UNAUTHORIZED`, `401`, `FORBIDDEN`, `UNKNOWN_PERSONA`, `MOCK_ONLY`, `SDK_NOT_FOUND` | Base class for everything |
| `FlexValidationError` | `FLEX_VALIDATION_FAILED` | Invalid payload; `.errors: FlexValidationIssue[]` |

---

## Subpath imports

Everything is exported from `line-dx`, and also from two lighter subpaths:

```ts
import { validateFlexPayload, FlexBuilder } from 'line-dx/flex'; // server-side / bot code
import { createLiffClient } from 'line-dx/liff';                 // front-end
```

The package is side-effect free, so bundlers tree-shake whatever you don't use.

---

## FAQ

**Can I use the Flex tools on the server with `@line/bot-sdk`?**
Yes. Everything under `line-dx/flex` is plain JSON with no browser APIs. Run `validateFlexPayload()` before `client.pushMessage()` to get readable errors instead of a `400`.

**Does the mock engine make network requests?**
No. It never touches the network and never loads `@line/liff`.

**How do I preview the visual layout?**
The console preview shows structure. For pixels, paste the JSON into the official [Flex Message Simulator](https://developers.line.biz/flex-simulator/).

**My production site runs on `localhost` behind a proxy.**
Pass `mock: false` explicitly, or set `hostname`.

---

## Contributing

PRs are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
npm install
npm test
npm run build
```

## License

[MIT](./LICENSE)

> line-dx is a community project and is not affiliated with or endorsed by LY Corporation. LINE and LIFF are trademarks of LY Corporation.
