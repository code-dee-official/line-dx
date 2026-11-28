<p align="center">
  <img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/logo.svg" width="112" height="112" alt="line-dx logo">
</p>

<h1 align="center">line-dx</h1>

<p align="center">
  <b>The developer toolkit for LINE Flex Messages &amp; LIFF.</b><br>
  See your Flex Message before you send it, catch every error with its exact JSON path,<br>
  and build LIFF apps on localhost without a phone.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/line-dx"><img src="https://img.shields.io/npm/v/line-dx.svg?color=10B981" alt="npm version"></a>
  <a href="https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml"><img src="https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/dependencies-0-10B981.svg" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/types-TypeScript-3178C6.svg?logo=typescript&logoColor=white" alt="TypeScript">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
</p>

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/"><b>▶ Try the Playground</b></a> ·
  <a href="https://code-dee-official.github.io/line-dx/demo.html"><b>LIFF devtools demo</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="./README.th.md">ภาษาไทย</a>
</p>

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/"><img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/playground.jpg" alt="line-dx playground: Flex JSON on the left, live preview and exact error paths on the right" width="900"></a>
</p>

---

## Why line-dx?

Sending an invalid Flex Message to LINE gets you a generic `400 Bad Request`, often after a deploy, sometimes in front of a customer. Testing a LIFF app means pushing to a public URL and opening it on your phone.

**line-dx moves all of that to your editor, your terminal and localhost:**

```text
$ npx line-dx validate examples/broken.json

✖ examples/broken.json  525 B / 50.00 KB
    error   $.contents.hero.url  examples/broken.json:6:32
            URL "http://example.com/banner.png" must start with one of: https://. (INVALID_URL_SCHEME)
    error   $.contents.body.contents[1].text  examples/broken.json:12:27
            "text" must not be an empty string (LINE rejects it with 400 Bad Request). (EMPTY_TEXT)
    error   $.contents.body.contents[2].action.uri  examples/broken.json:13:97
            URL "www.example.com/register" must start with one of: https://, line://, tel:. (INVALID_URL_SCHEME)
    error   $.contents.footer.contents[0].action.label  examples/broken.json:20:29
            "label" is required and must be a non-empty string. (MISSING_FIELD)

1 file · 1 invalid · 4 errors · 0 warnings
```

| | Feature | What you get |
| --- | --- | --- |
| 👀 | **Visual Flex preview** | `renderFlexHtml()` turns Flex JSON into HTML that looks like the LINE chat, in the browser *and* in Node |
| 🛡️ | **Validator with exact paths** | 50 KB limit, 12-bubble carousels, URL schemes, empty text, missing labels… with `file:line:column` |
| 🧪 | **LIFF mock engine** | `createLiffClient()` uses real `@line/liff` in production and an instant offline mock on localhost |
| 🧰 | **In-app devtools** | A floating panel: every sent message rendered, blocked payloads explained, one-click persona switching |
| 🎭 | **Personas** | Admin, Guest (external browser) and Expired Token, so you can test every auth branch |
| ⌨️ | **CLI** | `npx line-dx validate` for CI, `npx line-dx preview --open` for a quick look |
| 🧱 | **Typed builders** | Strict Flex types, a chainable `FlexBuilder` and tiny functional helpers |
| 📦 | **Zero dependencies** | ESM + CJS, tree-shakeable, Node ≥ 18 and every modern browser |

---

## Quick start

```bash
npm install line-dx
```

### 1. Bot / server: validate before you push

```ts
import { messagingApi } from '@line/bot-sdk';
import { FlexBuilder, text, button, uriAction } from 'line-dx';

const client = new messagingApi.MessagingApiClient({ channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN! });

const message = FlexBuilder.bubble()
  .body([text('Order confirmed ✅', { weight: 'bold', size: 'xl' })])
  .footer([button(uriAction('View order', 'https://example.com/o/42'), { style: 'primary' })])
  .toMessage('Order confirmed');

const checked = FlexBuilder.message(message.altText, message.contents).buildOrThrow(); // throws with exact paths
await client.pushMessage({ to: userId, messages: [checked] });
```

### 2. LIFF app: develop on localhost

```ts
import { createLiffClient } from 'line-dx';

const liff = createLiffClient({ liffId: import.meta.env.VITE_LIFF_ID });
if (liff.mode === 'mock') {
  // only on localhost, and loaded as a separate chunk
  import('line-dx/devtools').then(({ mountDevtools }) => mountDevtools(liff));
}

await liff.init();                         // instant on localhost, real LIFF in production
const profile = await liff.getProfile();
await liff.sendMessages([message]);        // validated first, then shown in the devtools
```

### 3. CLI and CI

```bash
npx line-dx validate messages/*.json        # exit code 1 on errors → perfect for CI
npx line-dx preview card.json --open        # render to HTML and open in your browser
cat card.json | npx line-dx validate -      # read from stdin
```

---

## Devtools for LIFF apps

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/demo.html"><img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/devtools.jpg" alt="line-dx devtools panel showing a blocked sendMessages call with exact JSON paths" width="900"></a>
</p>

```ts
import { mountDevtools } from 'line-dx/devtools';
const devtools = mountDevtools(liff, { position: 'bottom-right', open: false });
```

- **Messages**: every `sendMessages()` / `shareTargetPicker()` call, rendered like the LINE chat. Blocked payloads list each error with its path. One click copies the JSON or opens it in the Playground.
- **Persona**: switch between Admin, Guest and Expired Token, or log in and out, then watch your app react.
- **Context**: `getContext()`, OS, language and the decoded ID token at a glance.
- Toggle with **Alt + Shift + D**. Runs inside a Shadow DOM, so it never clashes with your CSS.

[**Open the live demo →**](https://code-dee-official.github.io/line-dx/demo.html)

---

## Visual Flex preview

```ts
import { renderFlexHtml, renderChatHtml, FLEX_PREVIEW_CSS } from 'line-dx/render';

element.innerHTML = `<style>${FLEX_PREVIEW_CSS}</style>${renderFlexHtml(message)}`;
// or a chat-style transcript of several messages:
element.innerHTML = renderChatHtml([textMessage('Hi!'), message]);
```

- Works in Node (returns a string), so you can render previews in Storybook, emails, admin dashboards or snapshot tests.
- **Safe for untrusted JSON**: text is escaped and only valid colors, lengths and `https://` images are emitted.
- Use `bindFlexActions(element, (action) => …)` to react when buttons are clicked.
- Rendering approximates the LINE app. Confirm pixel-level details in the official [Flex Message Simulator](https://developers.line.biz/flex-simulator/).

---

## Flex Studio: edit, preview, send to your own LINE

The [Playground](https://code-dee-official.github.io/line-dx/) is a Flex workspace:

- Start from a template, paste JSON or drop a file. Edit texts, button labels and links in a **form**, no JSON paths needed, or switch to the JSON editor. Both sides stay in sync, with undo/redo.
- Live phone preview (S/M/L), a 50 KB size meter and clickable errors that jump to the exact line.
- Autosave and named drafts in your browser, JSON download and shareable preview links. Opening a shared link never discards your own work: it is saved as a draft first.

**Send for real (self-hosted).** Run Studio with a small Node server and your users can sign in with LINE and push the Flex Message to **their own** LINE account, or invite a friend by QR/link to receive tests. Users never create a channel or paste a token. The owner sets up one LINE Login channel and one Messaging API channel (same provider, OA linked) once:

```bash
cp .env.example .env        # fill in 4 LINE values
npm run playground:live     # http://localhost:5173 · guide at /setup.html
```

What the server does: LINE Login (authorization code + PKCE + state + nonce, ID token verified with LINE), `HttpOnly` session cookies, CSRF token + `Origin` checks, OA friendship check, server-side validation with line-dx **and** LINE's validate endpoint, `X-Line-Retry-Key` so retries never double-send, 10 sends/hour per user plus a daily site quota, and invitations that expire after 15 minutes, work once and need explicit consent. Recipients can withdraw at any time. "LINE accepted the request" is shown only after HTTP 200, which LINE says does not guarantee delivery.

Limits: sessions live in memory, and the JSON data file is for **one server process** on a persistent volume (no access tokens or Flex content are written to it). The hosted GitHub Pages version is preview-only. Full owner guide: [`playground/setup.html`](./playground/setup.html).

> line-dx is an independent open-source project and is not affiliated with LINE Corporation.

---

## Building messages

### Functional helpers

```ts
import { bubble, carousel, vbox, hbox, text, span, image, button, separator,
         postbackAction, flexMessage } from 'line-dx';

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

const message = flexMessage('New arrivals', carousel([product('Matcha Latte', 95, 'p1'), product('Thai Tea', 75, 'p2')]));
```

Every helper is fully typed. Typos like `size: 'big'` or `layout: 'row'` are compile-time errors.

### Chainable FlexBuilder

```ts
const receipt = FlexBuilder.bubble()
  .size('mega')
  .hero(image('https://cdn.example.com/hero.png', { size: 'full', aspectMode: 'cover' }))
  .body(FlexBuilder.box('vertical').spacing('md').add(text('RECEIPT', { color: '#06C755' }), text('#1042', { size: 'xl' })))
  .footer([button(uriAction('View order', 'https://example.com/orders/1042'))])
  .styles({ footer: { separator: true } });

const message = receipt.toMessage('Your receipt');                    // plain JSON
const safe = FlexBuilder.message('Your receipt', receipt).buildOrThrow(); // validated
```

`build()` returns a deep copy, so builders double as templates.

---

## Validation rules

```ts
import { validateFlexPayload } from 'line-dx';

const { valid, errors, warnings, byteSize } = validateFlexPayload(message);
```

| Rule | Code | Severity |
| --- | --- | --- |
| Container JSON exceeds **50 KB** (UTF-8 bytes, so Thai text is measured correctly) | `PAYLOAD_TOO_LARGE` | error |
| A single bubble exceeds 30 KB | `BUBBLE_TOO_LARGE` | warning |
| Carousel has more than **12** bubbles, or none | `CAROUSEL_TOO_MANY_BUBBLES` / `CAROUSEL_EMPTY` | error |
| `uri` action not `https://`, `line://` or `tel:` | `INVALID_URL_SCHEME` | error |
| Image / icon / video URL not `https://` | `INVALID_URL_SCHEME` | error |
| `text` or span is `""` | `EMPTY_TEXT` | error |
| Text is only whitespace | `WHITESPACE_TEXT` | warning |
| Missing or overly long `altText` (> 1500) | `MISSING_FIELD` / `ALT_TEXT_TOO_LONG` | error |
| Postback `data` longer than 300 characters | `VALUE_TOO_LONG` | error |
| Unknown types, span outside text, video outside hero | `INVALID_TYPE` | error |
| Invalid `layout`, bubble `size`, datetime picker `mode` | `INVALID_VALUE` | error |
| Missing button `action` / label, `uri`, `data`… | `MISSING_FIELD` | error |

All limits are configurable: `validateFlexPayload(msg, { maxBytes, maxCarouselBubbles, allowedUriSchemes, allowedMediaSchemes })`.

Need editor integration? `locateJsonPath(source, path)` maps any error path back to `{ line, column, start, end }` in the original JSON text.

---

## LIFF mock engine

| `mock` option | Behavior |
| --- | --- |
| `'auto'` (default) | Mock on `localhost`, `127.0.0.1`, `[::1]`; real `@line/liff` everywhere else |
| `true` | Always mock (Storybook, unit tests, demos) |
| `false` | Always real |

`@line/liff` is an optional peer dependency, loaded lazily only in real mode. You can also inject it: `createLiffClient({ liffId, sdk: liff })`.

### Personas

| Persona | In LINE app | Logged in | OS | Behavior |
| --- | --- | --- | --- | --- |
| `admin` (default) | ✅ | ✅ | ios | Everything works; friend of the OA; email in the ID token |
| `guest` | ❌ | ❌ | web | `getProfile()` → `UNAUTHORIZED` until `login()`; `sendMessages()` → `FORBIDDEN` |
| `expired` | ✅ | ✅ | android | Authenticated calls → `401` until `login()` refreshes the token |

```ts
const liff = createLiffClient({ liffId, mockOptions: { persona: 'guest', latency: 300 } });
liff.switchPersona('expired');
liff.switchPersona(definePersona({ id: 'somchai', language: 'th', profile: { userId: 'U1', displayName: 'สมชาย' } }));
```

### Events

```ts
const off = liff.subscribe((event) => {
  // event.type: 'init' | 'send' | 'blocked' | 'warning' | 'error' | 'state'
  if (event.type === 'blocked') analytics.track('flex_blocked', { errors: event.errors.length });
});
```

### Testing

```ts
import { createLiffClient } from 'line-dx';

it('sends a welcome card', async () => {
  const liff = createLiffClient({ liffId: 'test', mock: true, logger: false });
  await liff.init();
  await sendWelcome(liff);
  expect(liff.getSentMessages()[0].messages[0]).toMatchObject({ type: 'flex', altText: 'Welcome!' });
});

it('asks guests to log in', async () => {
  const liff = createLiffClient({ liffId: 'test', mock: true, logger: false, mockOptions: { persona: 'guest' } });
  await liff.init();
  await expect(sendWelcome(liff)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
});
```

---

## API reference

<details>
<summary><b>Flex: helpers, builder, validation</b></summary>

| API | Description |
| --- | --- |
| `bubble(opts)` · `carousel(bubbles)` · `flexMessage(altText, contents, quickReply?)` · `textMessage(text)` | Containers and messages |
| `box(layout, contents, opts)` · `vbox` · `hbox` · `baseline` | Boxes |
| `text(value \| spans, opts)` · `span` · `button(action, opts)` · `image(url, opts)` · `icon` · `separator` · `video` | Components |
| `uriAction` · `messageAction` · `postbackAction` · `datetimePickerAction` · `clipboardAction` · `cameraAction` · `cameraRollAction` · `locationAction` | Actions |
| `FlexBuilder.bubble()` · `.carousel()` · `.box(layout)` · `.message(altText, container)` | Chainable builders (`.build()`, `.toMessage()`, `.validate()`, `.buildOrThrow()`) |
| `validateFlexPayload(payload, opts?)` | `{ valid, errors, warnings, byteSize }` |
| `validateMessages(messages, opts?)` | Validate a LIFF / Messaging API message array (1–5 messages) |
| `locateJsonPath(source, path)` · `indexJsonPaths(source)` | Map error paths to line/column |
| `getByteSize` · `formatBytes` · `isFlexMessage` · `renderMessagePreview` · `FLEX_LIMITS` | Utilities |

</details>

<details>
<summary><b>Render: <code>line-dx/render</code></b></summary>

| API | Description |
| --- | --- |
| `renderFlexHtml(messageOrContainer)` | HTML string of a bubble/carousel |
| `renderChatHtml(messages, { avatar? })` | Chat-style transcript (flex, text, image, sticker) |
| `renderFlexDocument(messages, { title? })` | Complete standalone HTML page |
| `FLEX_PREVIEW_CSS` | Stylesheet for rendered output (scoped to `.ldx-root`) |
| `bindFlexActions(element, handler)` | Browser: handle clicks on rendered actions |
| `createPlaygroundUrl(payload, base?)` · `readPlaygroundHash(hash)` | Shareable Playground links |
| `describeAction(action)` · `escapeHtml(value)` · `FLEX_SCALES` | Utilities |

</details>

<details>
<summary><b>LIFF: <code>createLiffClient(config)</code></b></summary>

| Option | Default | Description |
| --- | --- | --- |
| `liffId` | required | Your LIFF ID |
| `mock` | `'auto'` | `true` / `false` / `'auto'` |
| `mockOptions.persona` | `'admin'` | `'admin' \| 'guest' \| 'expired' \| string \| LiffPersona` |
| `mockOptions.personas` | | Extra personas |
| `mockOptions.latency` | `0` | Artificial delay (ms) |
| `mockOptions.shareTargetPickerResult` | `'success'` | or `'cancel'` |
| `mockOptions.endpointUrl` | `location.origin` | Reported by `getContext()` |
| `withLoginOnExternalBrowser` | | Passed to `liff.init()` |
| `sdk` | lazy `import('@line/liff')` | Inject the SDK |
| `hostname` | `location.hostname` | Override auto-detection |
| `validateMessages` | `true` | Validate before sending |
| `validationOptions` | | Forwarded to the validator |
| `logger` | `console` | `{ log, warn, error }` or `false` |

**Client methods:** `init` · `isInClient` · `isLoggedIn` · `login` · `logout` · `getOS` · `getLanguage` · `getContext` · `getProfile` · `getAccessToken` · `getIDToken` · `getDecodedIDToken` · `getFriendship` · `isApiAvailable` · `sendMessages` · `shareTargetPicker` · `openWindow` · `closeWindow` · `subscribe`<br>
**Mock only:** `switchPersona` · `getPersona` · `listPersonas` · `getSentMessages` · `clearSentMessages`<br>
**Properties:** `mode` · `liffId` · `initialized` · `sdk`

</details>

<details>
<summary><b>Devtools: <code>line-dx/devtools</code></b></summary>

`mountDevtools(client, options?)` → `{ open(), close(), toggle(), unmount(), element }`

| Option | Default | Description |
| --- | --- | --- |
| `position` | `'bottom-right'` | or `'bottom-left'` |
| `open` | `false` | Open immediately |
| `container` | `document.body` | Where to mount |
| `hotkey` | `true` | Alt+Shift+D toggles |
| `playgroundUrl` | hosted Playground | Base for "Open in Playground" |
| `maxEntries` | `50` | Log size |

</details>

<details>
<summary><b>CLI: <code>npx line-dx</code></b></summary>

| Command | Options |
| --- | --- |
| `line-dx validate <file...>` | `--json`, `--quiet`, `--no-warnings`, `--max-bytes <n>`; `-` reads stdin |
| `line-dx preview <file...>` | `-o, --out <file>` (default `line-dx-preview.html`), `--open` |

Accepts a Flex Message, a bare bubble/carousel, an array of messages, or a Messaging API body (`{ "messages": [...] }`). Exit codes: `0` valid · `1` invalid · `2` usage error.

</details>

<details>
<summary><b>Errors</b></summary>

| Class | `code` |
| --- | --- |
| `LineDxError` | `INVALID_CONFIG`, `NOT_INITIALIZED`, `UNAUTHORIZED`, `401`, `FORBIDDEN`, `UNKNOWN_PERSONA`, `MOCK_ONLY`, `SDK_NOT_FOUND` |
| `FlexValidationError` | `FLEX_VALIDATION_FAILED`, with `.errors: FlexValidationIssue[]` |

</details>

### Subpath imports

| Import | Contents |
| --- | --- |
| `line-dx` | Everything |
| `line-dx/flex` | Types, builders, validator (server-friendly) |
| `line-dx/render` | HTML renderer |
| `line-dx/liff` | LIFF client and mock engine |
| `line-dx/devtools` | Devtools panel |
| `line-dx/studio` | `getStudioFields`, `setStudioField`, `prepareFlexSend` (form editing and send preparation) |
| `line-dx/live` | Node-only live-send server: `createLiveApp`, `createLiveStore`, `createNodeHandler` (ESM) |

---

## FAQ

**Is the preview pixel-perfect?** It's a close approximation of the LINE app's layout (flex, spacing, sizes, buttons, carousels). For pixel-level checks, use the official [Flex Message Simulator](https://developers.line.biz/flex-simulator/).

**Does the mock engine make network requests?** No. It never touches the network and never loads `@line/liff`.

**Will the devtools ship to production?** Not if you load them with a dynamic `import('line-dx/devtools')` inside `if (liff.mode === 'mock')` (as in the Quick start). Bundlers put them in a separate chunk that is only downloaded on localhost.

**My production site runs on `localhost` behind a proxy.** Pass `mock: false` or set `hostname`.

---

## Contributing

PRs welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md).

```bash
npm install
npm test            # vitest
npm run playground  # http://localhost:5173 (static, preview only)
npm run playground:live  # with the live-send server (needs .env)
```

## License

[MIT](./LICENSE) © line-dx contributors

> line-dx is a community project and is not affiliated with or endorsed by LY Corporation. LINE and LIFF are trademarks of LY Corporation.
