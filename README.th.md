<p align="center">
  <img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/logo.svg" width="112" height="112" alt="line-dx logo">
</p>

<h1 align="center">line-dx</h1>

<p align="center">
  <b>ชุดเครื่องมือสำหรับนักพัฒนา LINE Flex Message และ LIFF</b><br>
  เห็นหน้าตา Flex Message ก่อนส่ง จับทุก error พร้อม path ใน JSON แบบเป๊ะ ๆ<br>
  และพัฒนา LIFF บน localhost ได้โดยไม่ต้องหยิบมือถือ
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/line-dx"><img src="https://img.shields.io/npm/v/line-dx.svg?color=10B981" alt="npm version"></a>
  <a href="https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml"><img src="https://github.com/code-dee-official/line-dx/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/dependencies-0-10B981.svg" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/types-TypeScript-3178C6.svg?logo=typescript&logoColor=white" alt="TypeScript">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
</p>

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/"><b>▶ ลองใช้ Playground</b></a> ·
  <a href="https://code-dee-official.github.io/line-dx/demo.html"><b>เดโม LIFF devtools</b></a> ·
  <a href="#เริ่มต้นใช้งาน">เริ่มต้นใช้งาน</a> ·
  <a href="./README.md">English</a>
</p>

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/"><img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/playground.jpg" alt="line-dx playground: วาง Flex JSON ด้านซ้าย เห็น preview และ path ของ error ด้านขวา" width="900"></a>
</p>

---

## ทำไมต้อง line-dx?

ส่ง Flex Message ผิดรูปแบบไปที่ LINE จะได้กลับมาแค่ `400 Bad Request` ที่แทบไม่บอกอะไร และหลายครั้งรู้ตัวก็ตอน deploy ไปแล้ว หรือตอนลูกค้าเห็น ส่วนการทดสอบ LIFF ก็ต้อง deploy ขึ้น URL จริงแล้วเปิดดูในมือถือทุกครั้ง

**line-dx ย้ายทั้งหมดนี้มาไว้ใน editor, terminal และ localhost ของคุณ:**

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

| | ฟีเจอร์ | สิ่งที่ได้ |
| --- | --- | --- |
| 👀 | **Preview Flex แบบเห็นภาพ** | `renderFlexHtml()` แปลง Flex JSON เป็น HTML หน้าตาเหมือนในแชท LINE ใช้ได้ทั้งในเบราว์เซอร์และใน Node |
| 🛡️ | **Validator บอก path เป๊ะ ๆ** | ขนาด 50 KB, carousel ไม่เกิน 12 bubble, scheme ของ URL, ข้อความว่าง, ปุ่มไม่มี label ฯลฯ พร้อม `file:line:column` |
| 🧪 | **LIFF mock engine** | `createLiffClient()` ใช้ `@line/liff` ตัวจริงบน production และ mock ที่ทำงานทันทีแบบออฟไลน์บน localhost |
| 🧰 | **Devtools ในหน้าแอป** | แผงลอยที่แสดงทุกข้อความที่ส่งแบบเห็นภาพ อธิบายว่า payload ไหนถูกบล็อกเพราะอะไร และสลับ persona ได้ในคลิกเดียว |
| 🎭 | **Personas** | Admin, Guest (เบราว์เซอร์ภายนอก) และ Expired Token ทดสอบได้ครบทุกเงื่อนไขการล็อกอิน |
| ⌨️ | **CLI** | `npx line-dx validate` สำหรับ CI และ `npx line-dx preview --open` สำหรับดูหน้าตาเร็ว ๆ |
| 🧱 | **Builder มี type ครบ** | Type ของ Flex แบบ strict, `FlexBuilder` แบบ chain และฟังก์ชันช่วยสร้างขนาดเล็ก |
| 📦 | **ไม่มี dependency** | ESM + CJS, tree-shake ได้, Node ≥ 18 และเบราว์เซอร์สมัยใหม่ทุกตัว |

---

## เริ่มต้นใช้งาน

```bash
npm install line-dx
```

### 1. ฝั่งบอท / เซิร์ฟเวอร์: ตรวจก่อน push

```ts
import { messagingApi } from '@line/bot-sdk';
import { FlexBuilder, text, button, uriAction } from 'line-dx';

const client = new messagingApi.MessagingApiClient({ channelAccessToken: process.env.CHANNEL_ACCESS_TOKEN! });

const message = FlexBuilder.bubble()
  .body([text('ยืนยันคำสั่งซื้อแล้ว ✅', { weight: 'bold', size: 'xl' })])
  .footer([button(uriAction('ดูคำสั่งซื้อ', 'https://example.com/o/42'), { style: 'primary' })])
  .toMessage('ยืนยันคำสั่งซื้อแล้ว');

const checked = FlexBuilder.message(message.altText, message.contents).buildOrThrow(); // ถ้าผิดจะ throw พร้อม path
await client.pushMessage({ to: userId, messages: [checked] });
```

### 2. แอป LIFF: พัฒนาบน localhost

```ts
import { createLiffClient } from 'line-dx';

const liff = createLiffClient({ liffId: import.meta.env.VITE_LIFF_ID });
if (liff.mode === 'mock') {
  // โหลดเฉพาะบน localhost และแยกเป็น chunk ต่างหาก
  import('line-dx/devtools').then(({ mountDevtools }) => mountDevtools(liff));
}

await liff.init();                         // บน localhost เสร็จทันที บน production ใช้ LIFF จริง
const profile = await liff.getProfile();
await liff.sendMessages([message]);        // ตรวจก่อนส่ง แล้วแสดงใน devtools
```

### 3. CLI และ CI

```bash
npx line-dx validate messages/*.json        # exit code 1 เมื่อเจอ error เหมาะกับ CI
npx line-dx preview card.json --open        # render เป็น HTML แล้วเปิดในเบราว์เซอร์
cat card.json | npx line-dx validate -      # อ่านจาก stdin
```

---

## Devtools สำหรับแอป LIFF

<p align="center">
  <a href="https://code-dee-official.github.io/line-dx/demo.html"><img src="https://raw.githubusercontent.com/code-dee-official/line-dx/main/.github/assets/devtools.jpg" alt="แผง line-dx devtools แสดง sendMessages ที่ถูกบล็อกพร้อม path ของ error" width="900"></a>
</p>

```ts
import { mountDevtools } from 'line-dx/devtools';
const devtools = mountDevtools(liff, { position: 'bottom-right', open: false });
```

- **Messages:** ทุกครั้งที่เรียก `sendMessages()` / `shareTargetPicker()` จะแสดงหน้าตาเหมือนในแชท LINE ถ้า payload ถูกบล็อกจะบอก error ทีละข้อพร้อม path คลิกเดียวคัดลอก JSON หรือเปิดใน Playground ได้
- **Persona:** สลับเป็น Admin, Guest หรือ Expired Token หรือล็อกอิน/ล็อกเอาต์ แล้วดูว่าแอปตอบสนองอย่างไร
- **Context:** ดู `getContext()`, OS, ภาษา และ ID token ที่ถอดรหัสแล้วได้ในที่เดียว
- เปิด/ปิดด้วย **Alt + Shift + D** ทำงานใน Shadow DOM จึงไม่ชนกับ CSS ของแอป

[**เปิดเดโมจริง →**](https://code-dee-official.github.io/line-dx/demo.html)

---

## Preview Flex แบบเห็นภาพ

```ts
import { renderFlexHtml, renderChatHtml, FLEX_PREVIEW_CSS } from 'line-dx/render';

element.innerHTML = `<style>${FLEX_PREVIEW_CSS}</style>${renderFlexHtml(message)}`;
// หรือแสดงหลายข้อความแบบแชท:
element.innerHTML = renderChatHtml([textMessage('สวัสดี!'), message]);
```

- ใช้ใน Node ได้ (คืนค่าเป็นสตริง) จึงใช้ทำ preview ใน Storybook, อีเมล, หน้า admin หรือ snapshot test ได้
- **ปลอดภัยกับ JSON ที่ไม่น่าเชื่อถือ:** ข้อความถูก escape ทั้งหมด และจะใส่เฉพาะสี ขนาด และรูป `https://` ที่ถูกต้องเท่านั้น
- ใช้ `bindFlexActions(element, (action) => …)` เพื่อจัดการเมื่อมีการคลิกปุ่ม
- การแสดงผลเป็นค่าประมาณของแอป LINE ถ้าต้องการเช็กระดับพิกเซลให้ใช้ [Flex Message Simulator](https://developers.line.biz/flex-simulator/) ของ LINE

---

## Flex Studio: แก้ ดูพรีวิว แล้วส่งเข้า LINE ตัวเอง

[Playground](https://code-dee-official.github.io/line-dx/) เป็นพื้นที่ทำงาน Flex ครบในหน้าเดียว

- เริ่มจากตัวอย่าง วาง JSON หรือลากไฟล์มาวาง แก้ข้อความ ชื่อปุ่ม และลิงก์ผ่าน**ฟอร์ม**ได้โดยไม่ต้องรู้ JSON path หรือสลับไปแก้ JSON ก็ได้ ทั้งสองฝั่งอัปเดตตามกัน และมี undo/redo
- พรีวิวบนกรอบมือถือ (S/M/L) แถบวัดขนาด 50 KB และรายการปัญหาที่คลิกแล้วกระโดดไปบรรทัดที่ผิดทันที
- บันทึกอัตโนมัติและเก็บแบบร่างบนเบราว์เซอร์ ดาวน์โหลด JSON และแชร์ลิงก์พรีวิว เปิดลิงก์ที่คนอื่นแชร์มาแล้วงานเดิมไม่หาย เพราะระบบเก็บเป็นแบบร่างให้ก่อน

**ส่งจริง (โฮสต์เอง)** รัน Studio คู่กับ Node server ตัวเล็ก ผู้ใช้จะล็อกอินด้วย LINE แล้ว push Flex เข้า **LINE ของตัวเอง** หรือเชิญเพื่อนผ่าน QR/ลิงก์มาเป็นผู้รับทดสอบได้ ผู้ใช้ไม่ต้องสร้าง channel หรือกรอก token เจ้าของเว็บตั้งค่าครั้งเดียว: LINE Login channel + Messaging API channel ใน provider เดียวกัน และเชื่อม OA กับ Login channel

```bash
cp .env.example .env        # ใส่ค่า LINE 4 ค่า
npm run playground:live     # http://localhost:5173 · คู่มืออยู่ที่ /setup.html
```

สิ่งที่เซิร์ฟเวอร์ทำให้:
- ล็อกอินด้วย LINE Login (authorization code + PKCE + state + nonce) และตรวจ ID token กับ LINE
- ใช้ session cookie แบบ `HttpOnly` พร้อม CSRF token และตรวจ `Origin`
- ตรวจว่าผู้ใช้เป็นเพื่อนกับ OA แล้ว
- ตรวจข้อความทั้งด้วย line-dx **และ** validate endpoint ของ LINE ก่อนส่ง
- ใช้ `X-Line-Retry-Key` ลองซ้ำกี่ครั้งก็ไม่ส่งซ้ำ
- จำกัด 10 ครั้งต่อชั่วโมงต่อคน และมีโควตารวมรายวันของทั้งเว็บ
- ลิงก์เชิญหมดอายุใน 15 นาที ใช้ได้ครั้งเดียว และผู้รับต้องกดยินยอมเอง ผู้รับถอนสิทธิ์ได้ทุกเมื่อ
- ข้อความ "LINE รับคำขอแล้ว" ขึ้นหลังได้ HTTP 200 เท่านั้น ซึ่ง LINE ระบุว่ายังไม่รับประกันว่าข้อความถึงผู้รับ

ข้อจำกัด:
- Session เก็บในหน่วยความจำ
- ไฟล์ข้อมูล JSON ออกแบบสำหรับ**เซิร์ฟเวอร์ process เดียว** และควรเก็บบน persistent volume ในไฟล์นี้ไม่มี access token และไม่มีเนื้อหา Flex
- เวอร์ชันบน GitHub Pages พรีวิวได้อย่างเดียว ส่งจริงไม่ได้

คู่มือฉบับเต็มสำหรับเจ้าของเว็บ: [`playground/setup.html`](./playground/setup.html)

> line-dx เป็นโปรเจกต์โอเพนซอร์สอิสระ ไม่ได้เป็นส่วนหนึ่งของ LINE Corporation

---

## การสร้างข้อความ

### ฟังก์ชันช่วยสร้าง

```ts
import { bubble, carousel, vbox, hbox, text, span, image, button, separator,
         postbackAction, flexMessage } from 'line-dx';

const product = (name: string, price: number, id: string) =>
  bubble({
    size: 'kilo',
    hero: image(`https://cdn.example.com/${id}.jpg`, { size: 'full', aspectRatio: '20:13', aspectMode: 'cover' }),
    body: vbox([
      text(name, { weight: 'bold', size: 'lg', wrap: true }),
      hbox([text('ราคา', { color: '#888888', flex: 1 }), text(`฿${price}`, { align: 'end' })], { margin: 'md' }),
      separator({ margin: 'md' }),
      text([span('ส่งฟรี ', { weight: 'bold' }), span('เมื่อสั่งครบ ฿500')], { size: 'xs', wrap: true }),
    ]),
    footer: vbox([button(postbackAction('ใส่ตะกร้า', `action=add&id=${id}`), { style: 'primary' })]),
  });

const message = flexMessage('สินค้ามาใหม่', carousel([product('มัทฉะลาเต้', 95, 'p1'), product('ชาไทย', 75, 'p2')]));
```

ฟังก์ชันทุกตัวมี type ครบ พิมพ์ผิดอย่าง `size: 'big'` หรือ `layout: 'row'` จะ error ตั้งแต่ตอน compile

### FlexBuilder แบบ chain

```ts
const receipt = FlexBuilder.bubble()
  .size('mega')
  .hero(image('https://cdn.example.com/hero.png', { size: 'full', aspectMode: 'cover' }))
  .body(FlexBuilder.box('vertical').spacing('md').add(text('ใบเสร็จ', { color: '#06C755' }), text('#1042', { size: 'xl' })))
  .footer([button(uriAction('ดูคำสั่งซื้อ', 'https://example.com/orders/1042'))])
  .styles({ footer: { separator: true } });

const message = receipt.toMessage('ใบเสร็จของคุณ');                      // JSON ธรรมดา
const safe = FlexBuilder.message('ใบเสร็จของคุณ', receipt).buildOrThrow(); // ตรวจแล้ว
```

`build()` คืนค่าเป็นสำเนาใหม่ทุกครั้ง จึงใช้ builder เป็นเทมเพลตซ้ำได้

---

## กฎการตรวจสอบ

```ts
import { validateFlexPayload } from 'line-dx';

const { valid, errors, warnings, byteSize } = validateFlexPayload(message);
```

| กฎ | Code | ระดับ |
| --- | --- | --- |
| JSON ของ container เกิน **50 KB** (นับไบต์ UTF-8 ข้อความภาษาไทยจึงวัดได้ถูกต้อง) | `PAYLOAD_TOO_LARGE` | error |
| bubble เดี่ยวเกิน 30 KB | `BUBBLE_TOO_LARGE` | warning |
| carousel มีเกิน **12** bubble หรือไม่มีเลย | `CAROUSEL_TOO_MANY_BUBBLES` / `CAROUSEL_EMPTY` | error |
| `uri` action ไม่ได้ขึ้นต้นด้วย `https://`, `line://` หรือ `tel:` | `INVALID_URL_SCHEME` | error |
| URL ของรูป / icon / วิดีโอ ไม่ใช่ `https://` | `INVALID_URL_SCHEME` | error |
| `text` หรือ span เป็น `""` | `EMPTY_TEXT` | error |
| ข้อความมีแต่ช่องว่าง | `WHITESPACE_TEXT` | warning |
| ไม่มี `altText` หรือยาวเกิน 1500 ตัวอักษร | `MISSING_FIELD` / `ALT_TEXT_TOO_LONG` | error |
| `data` ของ postback ยาวเกิน 300 ตัวอักษร | `VALUE_TOO_LONG` | error |
| type ที่ไม่รู้จัก, span อยู่นอก text, video อยู่นอก hero | `INVALID_TYPE` | error |
| `layout`, `size` ของ bubble หรือ `mode` ของ datetime picker ไม่ถูกต้อง | `INVALID_VALUE` | error |
| ขาด `action` / label ของปุ่ม, `uri`, `data` ฯลฯ | `MISSING_FIELD` | error |

ปรับค่าจำกัดได้ทั้งหมด: `validateFlexPayload(msg, { maxBytes, maxCarouselBubbles, allowedUriSchemes, allowedMediaSchemes })`

ถ้าจะทำปลั๊กอิน editor ใช้ `locateJsonPath(source, path)` แปลง path ของ error กลับเป็น `{ line, column, start, end }` ในข้อความ JSON ต้นฉบับได้

---

## LIFF mock engine

| ตัวเลือก `mock` | การทำงาน |
| --- | --- |
| `'auto'` (ค่าเริ่มต้น) | ใช้ mock บน `localhost`, `127.0.0.1`, `[::1]` นอกนั้นใช้ `@line/liff` ตัวจริง |
| `true` | ใช้ mock เสมอ (Storybook, unit test, เดโม) |
| `false` | ใช้ตัวจริงเสมอ |

`@line/liff` เป็น optional peer dependency ที่จะโหลดแบบ lazy เฉพาะในโหมดจริง หรือจะส่งเข้ามาเองก็ได้: `createLiffClient({ liffId, sdk: liff })`

### Personas

| Persona | อยู่ในแอป LINE | ล็อกอิน | OS | การทำงาน |
| --- | --- | --- | --- | --- |
| `admin` (ค่าเริ่มต้น) | ✅ | ✅ | ios | ใช้ได้ทุกอย่าง เป็นเพื่อนกับ OA มีอีเมลใน ID token |
| `guest` | ❌ | ❌ | web | `getProfile()` → `UNAUTHORIZED` จนกว่าจะ `login()`; `sendMessages()` → `FORBIDDEN` |
| `expired` | ✅ | ✅ | android | API ที่ต้องล็อกอิน → `401` จนกว่า `login()` จะรีเฟรช token |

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

### เขียนเทสต์

```ts
import { createLiffClient } from 'line-dx';

it('ส่งการ์ดต้อนรับ', async () => {
  const liff = createLiffClient({ liffId: 'test', mock: true, logger: false });
  await liff.init();
  await sendWelcome(liff);
  expect(liff.getSentMessages()[0].messages[0]).toMatchObject({ type: 'flex', altText: 'ยินดีต้อนรับ!' });
});

it('ขอให้ guest ล็อกอินก่อน', async () => {
  const liff = createLiffClient({ liffId: 'test', mock: true, logger: false, mockOptions: { persona: 'guest' } });
  await liff.init();
  await expect(sendWelcome(liff)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
});
```

---

## API reference

<details>
<summary><b>Flex: ฟังก์ชันช่วยสร้าง, builder, การตรวจสอบ</b></summary>

| API | คำอธิบาย |
| --- | --- |
| `bubble(opts)` · `carousel(bubbles)` · `flexMessage(altText, contents, quickReply?)` · `textMessage(text)` | Container และข้อความ |
| `box(layout, contents, opts)` · `vbox` · `hbox` · `baseline` | Box |
| `text(value \| spans, opts)` · `span` · `button(action, opts)` · `image(url, opts)` · `icon` · `separator` · `video` | Component |
| `uriAction` · `messageAction` · `postbackAction` · `datetimePickerAction` · `clipboardAction` · `cameraAction` · `cameraRollAction` · `locationAction` | Action |
| `FlexBuilder.bubble()` · `.carousel()` · `.box(layout)` · `.message(altText, container)` | Builder แบบ chain (`.build()`, `.toMessage()`, `.validate()`, `.buildOrThrow()`) |
| `validateFlexPayload(payload, opts?)` | คืน `{ valid, errors, warnings, byteSize }` |
| `validateMessages(messages, opts?)` | ตรวจ array ข้อความของ LIFF / Messaging API (1–5 ข้อความ) |
| `locateJsonPath(source, path)` · `indexJsonPaths(source)` | แปลง path ของ error เป็นบรรทัด/คอลัมน์ |
| `getByteSize` · `formatBytes` · `isFlexMessage` · `renderMessagePreview` · `FLEX_LIMITS` | เครื่องมืออื่น ๆ |

</details>

<details>
<summary><b>Render: <code>line-dx/render</code></b></summary>

| API | คำอธิบาย |
| --- | --- |
| `renderFlexHtml(messageOrContainer)` | สตริง HTML ของ bubble/carousel |
| `renderChatHtml(messages, { avatar? })` | แสดงหลายข้อความแบบแชท (flex, text, image, sticker) |
| `renderFlexDocument(messages, { title? })` | หน้า HTML สมบูรณ์ในไฟล์เดียว |
| `FLEX_PREVIEW_CSS` | Stylesheet ของผลลัพธ์ (จำกัดขอบเขตที่ `.ldx-root`) |
| `bindFlexActions(element, handler)` | ฝั่งเบราว์เซอร์: จัดการการคลิก action |
| `createPlaygroundUrl(payload, base?)` · `readPlaygroundHash(hash)` | ลิงก์แชร์ Playground |
| `describeAction(action)` · `escapeHtml(value)` · `FLEX_SCALES` | เครื่องมืออื่น ๆ |

</details>

<details>
<summary><b>LIFF: <code>createLiffClient(config)</code></b></summary>

| ตัวเลือก | ค่าเริ่มต้น | คำอธิบาย |
| --- | --- | --- |
| `liffId` | จำเป็น | LIFF ID ของคุณ |
| `mock` | `'auto'` | `true` / `false` / `'auto'` |
| `mockOptions.persona` | `'admin'` | `'admin' \| 'guest' \| 'expired' \| string \| LiffPersona` |
| `mockOptions.personas` | | persona เพิ่มเติม |
| `mockOptions.latency` | `0` | หน่วงเวลาจำลอง (ms) |
| `mockOptions.shareTargetPickerResult` | `'success'` | หรือ `'cancel'` |
| `mockOptions.endpointUrl` | `location.origin` | ค่าที่ `getContext()` คืนให้ |
| `withLoginOnExternalBrowser` | | ส่งต่อให้ `liff.init()` |
| `sdk` | `import('@line/liff')` แบบ lazy | ส่ง SDK เข้ามาเอง |
| `hostname` | `location.hostname` | กำหนดเองแทนการตรวจอัตโนมัติ |
| `validateMessages` | `true` | ตรวจก่อนส่ง |
| `validationOptions` | | ส่งต่อให้ validator |
| `logger` | `console` | `{ log, warn, error }` หรือ `false` |

**เมธอด:** `init` · `isInClient` · `isLoggedIn` · `login` · `logout` · `getOS` · `getLanguage` · `getContext` · `getProfile` · `getAccessToken` · `getIDToken` · `getDecodedIDToken` · `getFriendship` · `isApiAvailable` · `sendMessages` · `shareTargetPicker` · `openWindow` · `closeWindow` · `subscribe`<br>
**เฉพาะโหมด mock:** `switchPersona` · `getPersona` · `listPersonas` · `getSentMessages` · `clearSentMessages`<br>
**Property:** `mode` · `liffId` · `initialized` · `sdk`

</details>

<details>
<summary><b>Devtools: <code>line-dx/devtools</code></b></summary>

`mountDevtools(client, options?)` → `{ open(), close(), toggle(), unmount(), element }`

| ตัวเลือก | ค่าเริ่มต้น | คำอธิบาย |
| --- | --- | --- |
| `position` | `'bottom-right'` | หรือ `'bottom-left'` |
| `open` | `false` | เปิดทันที |
| `container` | `document.body` | ตำแหน่งที่จะ mount |
| `hotkey` | `true` | Alt+Shift+D เพื่อเปิด/ปิด |
| `playgroundUrl` | Playground ที่ host ไว้ | URL ฐานของปุ่ม "Open in Playground" |
| `maxEntries` | `50` | จำนวน log สูงสุด |

</details>

<details>
<summary><b>CLI: <code>npx line-dx</code></b></summary>

| คำสั่ง | ตัวเลือก |
| --- | --- |
| `line-dx validate <file...>` | `--json`, `--quiet`, `--no-warnings`, `--max-bytes <n>`; ใช้ `-` เพื่ออ่านจาก stdin |
| `line-dx preview <file...>` | `-o, --out <file>` (ค่าเริ่มต้น `line-dx-preview.html`), `--open` |

รับได้ทั้ง Flex Message, bubble/carousel เปล่า ๆ, array ของข้อความ หรือ body ของ Messaging API (`{ "messages": [...] }`) Exit code: `0` ผ่าน · `1` ไม่ผ่าน · `2` ใช้คำสั่งผิด

</details>

<details>
<summary><b>Errors</b></summary>

| คลาส | `code` |
| --- | --- |
| `LineDxError` | `INVALID_CONFIG`, `NOT_INITIALIZED`, `UNAUTHORIZED`, `401`, `FORBIDDEN`, `UNKNOWN_PERSONA`, `MOCK_ONLY`, `SDK_NOT_FOUND` |
| `FlexValidationError` | `FLEX_VALIDATION_FAILED` พร้อม `.errors: FlexValidationIssue[]` |

</details>

### Subpath imports

| Import | สิ่งที่มี |
| --- | --- |
| `line-dx` | ทุกอย่าง |
| `line-dx/flex` | Type, builder, validator (เหมาะกับฝั่งเซิร์ฟเวอร์) |
| `line-dx/render` | ตัว render HTML |
| `line-dx/liff` | LIFF client และ mock engine |
| `line-dx/devtools` | แผง devtools |
| `line-dx/studio` | `getStudioFields`, `setStudioField`, `prepareFlexSend` (แก้ผ่านฟอร์มและเตรียมข้อความก่อนส่ง) |
| `line-dx/live` | เซิร์ฟเวอร์ส่งจริงสำหรับ Node เท่านั้น: `createLiveApp`, `createLiveStore`, `createNodeHandler` (ESM) |

---

## คำถามที่พบบ่อย

**Preview ตรงเป๊ะทุกพิกเซลไหม?** ใกล้เคียงกับแอป LINE มาก (flex, ระยะห่าง, ขนาด, ปุ่ม, carousel) แต่ถ้าต้องการเช็กระดับพิกเซลให้ใช้ [Flex Message Simulator](https://developers.line.biz/flex-simulator/) ของ LINE

**mock engine ส่ง request ออกเน็ตไหม?** ไม่ ไม่แตะเน็ตเวิร์กเลยและไม่โหลด `@line/liff`

**Devtools จะติดไปกับ production ไหม?** ไม่ ถ้าโหลดด้วย `import('line-dx/devtools')` แบบ dynamic ภายใน `if (liff.mode === 'mock')` (เหมือนในหัวข้อเริ่มต้นใช้งาน) bundler จะแยกเป็น chunk ต่างหากที่ดาวน์โหลดเฉพาะบน localhost

**เว็บ production ของฉันรันบน `localhost` หลัง proxy** ตั้ง `mock: false` หรือกำหนด `hostname` เอง

---

## ร่วมพัฒนา

ยินดีรับ PR ดูรายละเอียดที่ [CONTRIBUTING.md](./CONTRIBUTING.md)

```bash
npm install
npm test            # vitest
npm run playground  # http://localhost:5173 (static พรีวิวอย่างเดียว)
npm run playground:live  # พร้อมเซิร์ฟเวอร์ส่งจริง (ต้องมี .env)
```

## License

[MIT](./LICENSE) © line-dx contributors

> line-dx เป็นโปรเจกต์ของชุมชน ไม่มีส่วนเกี่ยวข้องหรือได้รับการรับรองจาก LY Corporation ชื่อ LINE และ LIFF เป็นเครื่องหมายการค้าของ LY Corporation
