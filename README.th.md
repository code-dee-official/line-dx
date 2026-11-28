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

[English](./README.md) | **ภาษาไทย**

**ชุดเครื่องมือช่วยให้นักพัฒนาทำงานกับ LINE Messaging API (Flex Message) และ LINE LIFF ได้ง่ายขึ้น**

- 🧱 **Type ของ Flex Message แบบ strict** พร้อม `FlexBuilder` แบบ chain ได้ และฟังก์ชันช่วยสร้างขนาดเล็ก
- 🛡️ **`validateFlexPayload()`** จับข้อผิดพลาดที่ปกติจะได้กลับมาเป็นแค่ `400 Bad Request` แบบไม่บอกอะไร และบอก **path ใน JSON ที่ผิดแบบเป๊ะ ๆ**
- 🧪 **LIFF mock engine** `createLiffClient()` ใช้ `@line/liff` ตัวจริงบน production และสลับเป็น mock ที่ทำงานทันทีแบบออฟไลน์เมื่อรันบน `localhost`
- 🎭 **Personas** สลับเป็นผู้ใช้ Admin, Guest หรือ Expired Token เพื่อทดสอบทุกเงื่อนไขการล็อกอินได้โดยไม่ต้องใช้มือถือ
- 📤 **จำลอง `sendMessages()` / `shareTargetPicker()`** ตรวจ payload ให้ และแสดง preview ที่อ่านง่ายใน console
- 📦 ไม่มี runtime dependency, รองรับทั้ง ESM/CJS, tree-shake ได้, ใช้ได้กับ Node ≥ 18 และเบราว์เซอร์สมัยใหม่ทุกตัว

```bash
npm install line-dx
# ต้องติดตั้งเฉพาะเมื่อใช้ LIFF โหมดจริง (ไม่ใช่ mock):
npm install @line/liff
```

---

## สารบัญ

- [เริ่มต้นใช้งาน](#เริ่มต้นใช้งาน)
- [Flex Message](#flex-message)
  - [ฟังก์ชันช่วยสร้าง](#ฟังก์ชันช่วยสร้าง)
  - [FlexBuilder แบบ chain](#flexbuilder-แบบ-chain)
  - [การตรวจสอบ payload](#การตรวจสอบ-payload)
- [LIFF](#liff)
  - [โหมด mock กับโหมดจริง](#โหมด-mock-กับโหมดจริง)
  - [Personas](#personas)
  - [sendMessages และ shareTargetPicker](#sendmessages-และ-sharetargetpicker)
  - [เขียนเทสต์ด้วย mock engine](#เขียนเทสต์ด้วย-mock-engine)
- [API reference](#api-reference)
- [Subpath imports](#subpath-imports)
- [คำถามที่พบบ่อย](#คำถามที่พบบ่อย)
- [ร่วมพัฒนา](#ร่วมพัฒนา)
- [License](#license)

---

## เริ่มต้นใช้งาน

```ts
import { createLiffClient, FlexBuilder, text, button, uriAction } from 'line-dx';

const liff = createLiffClient({ liffId: import.meta.env.VITE_LIFF_ID });
await liff.init(); // บน localhost เสร็จทันที, บน production ใช้ LIFF จริง

const profile = await liff.getProfile();

const message = FlexBuilder.bubble()
  .body([text(`สวัสดี ${profile.displayName} 👋`, { weight: 'bold', size: 'xl' })])
  .footer([button(uriAction('เปิดร้านค้า', 'https://example.com'), { style: 'primary' })])
  .toMessage('ยินดีต้อนรับ!');

await liff.sendMessages([message]); // ตรวจสอบก่อนส่งทุกครั้ง
```

เมื่อรันบน `http://localhost:5173` จะเห็นใน console แบบนี้:

```
[line-dx] 🧪 LIFF mock engine active for 1234567890-AbCdEfGh — persona: Admin "Admin (mock)" (in LINE app, logged in, ios)
[line-dx] 📤 sendMessages() — 1 message (430 B) as "Admin (mock)"
  #0 flex  altText="ยินดีต้อนรับ!"
       bubble
         body: box vertical
           text "สวัสดี Admin (mock) 👋" (bold, xl)
         footer: box vertical
           button (primary) [uri "เปิดร้านค้า"] → https://example.com
  ↳ Paste the JSON into https://developers.line.biz/flex-simulator/ for a pixel preview.
```

---

## Flex Message

builder ทุกตัวคืนค่าเป็น **JSON object ธรรมดา** ที่ตรงกับ[สเปกของ Messaging API](https://developers.line.biz/en/reference/messaging-api/#flex-message) จึงส่งต่อให้ `@line/bot-sdk`, `fetch` หรือ LIFF ได้ทันที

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

const message = flexMessage('สินค้ามาใหม่', carousel([
  product('มัทฉะลาเต้', 95, 'p1'),
  product('ชาไทย', 75, 'p2'),
]));
```

ฟังก์ชันทุกตัวมี type ครบ พิมพ์ผิดอย่าง `size: 'big'` หรือ `layout: 'row'` จะ error ตั้งแต่ตอน compile

### FlexBuilder แบบ chain

```ts
import { FlexBuilder, text, button, image, uriAction } from 'line-dx';

const receipt = FlexBuilder.bubble()
  .size('mega')
  .hero(image('https://cdn.example.com/hero.png', { size: 'full', aspectMode: 'cover' }))
  .body(
    FlexBuilder.box('vertical')
      .spacing('md')
      .padding('20px')
      .add(text('ใบเสร็จ', { weight: 'bold', color: '#06C755' }))
      .add(text('คำสั่งซื้อ #1042', { size: 'xl', weight: 'bold' })),
  )
  .footer([button(uriAction('ดูคำสั่งซื้อ', 'https://example.com/orders/1042'))])
  .styles({ footer: { separator: true } });

const message = receipt.toMessage('ใบเสร็จคำสั่งซื้อ #1042');

// carousel รับได้ทั้ง builder และ bubble ธรรมดา
const deck = FlexBuilder.carousel().add(receipt, receipt).toMessage('คำสั่งซื้อ');

// ตรวจสอบตั้งแต่ตอน build
const safe = FlexBuilder.message('คำสั่งซื้อ', deck.contents).buildOrThrow();
```

`build()` คืนค่าเป็นสำเนาใหม่ (deep copy) ทุกครั้ง จึงใช้ builder ตัวเดิมเป็นเทมเพลตซ้ำได้

### การตรวจสอบ payload

```ts
import { validateFlexPayload } from 'line-dx';

const result = validateFlexPayload(message);

if (!result.valid) {
  console.table(result.errors);
  // path:    '$.contents.contents[3].body.contents[0].text'
  // code:    'EMPTY_TEXT'
  // message: '"text" must not be an empty string ...'
}
```

รับได้ทั้ง Flex Message เต็ม (`{ type: 'flex', altText, contents }`) หรือ `bubble` / `carousel` เปล่า ๆ

| กฎ | Code | ระดับ |
| --- | --- | --- |
| JSON ของ container ใหญ่เกิน **50 KB** (นับไบต์ UTF-8) | `PAYLOAD_TOO_LARGE` | error |
| bubble เดี่ยวใหญ่เกิน 30 KB | `BUBBLE_TOO_LARGE` | warning |
| carousel มีมากกว่า **12** bubble | `CAROUSEL_TOO_MANY_BUBBLES` | error |
| carousel ไม่มี bubble เลย | `CAROUSEL_EMPTY` | error |
| `uri` action ไม่ได้ขึ้นต้นด้วย `https://`, `line://` หรือ `tel:` | `INVALID_URL_SCHEME` | error |
| URL ของรูป / icon / วิดีโอ ไม่ใช่ `https://` | `INVALID_URL_SCHEME` | error |
| `text` component หรือ span เป็น `""` | `EMPTY_TEXT` | error |
| ข้อความที่มีแต่ช่องว่าง | `WHITESPACE_TEXT` | warning |
| ไม่มี `altText` หรือยาวเกิน 1500 ตัวอักษร | `MISSING_FIELD` / `ALT_TEXT_TOO_LONG` | error |
| `data` ของ postback ยาวเกิน 300 ตัวอักษร | `VALUE_TOO_LONG` | error |
| component/action type ที่ไม่รู้จัก, span อยู่นอก text, video อยู่นอก hero | `INVALID_TYPE` | error |
| `layout` ของ box, `size` ของ bubble หรือ `mode` ของ datetime picker ไม่ถูกต้อง | `INVALID_VALUE` | error |
| ขาดฟิลด์ที่จำเป็น (`action` ของปุ่ม, label ของปุ่ม, `uri`, `data` ฯลฯ) | `MISSING_FIELD` | error |
| ไม่ใช่ object หรือแปลงเป็น JSON ไม่ได้ | `INVALID_PAYLOAD` | error |

ปรับค่าจำกัดได้ในแต่ละการเรียก:

```ts
validateFlexPayload(message, {
  maxBytes: 30 * 1024,
  maxCarouselBubbles: 10,
  allowedUriSchemes: ['https://', 'line://', 'tel:', 'http://'],
});
```

---

## LIFF

### โหมด mock กับโหมดจริง

```ts
import { createLiffClient } from 'line-dx';

const liff = createLiffClient({
  liffId: '1234567890-AbCdEfGh',
  mock: 'auto', // ค่าเริ่มต้น
});
```

| `mock` | การทำงาน |
| --- | --- |
| `'auto'` (ค่าเริ่มต้น) | ใช้ mock engine บน `localhost`, `127.0.0.1`, `[::1]` นอกนั้นใช้ `@line/liff` ตัวจริง |
| `true` | ใช้ mock engine เสมอ (Storybook, unit test, เดโม) |
| `false` | ใช้ SDK จริงเสมอ |

ในโหมดจริง `@line/liff` จะถูกโหลดด้วย `import()` แบบ lazy ตอนเรียก `init()` จึงไม่ถูกรวมเข้า bundle ถ้าไม่ได้ใช้ หรือจะส่ง SDK เข้ามาเองก็ได้:

```ts
import liffSdk from '@line/liff';
const liff = createLiffClient({ liffId, mock: false, sdk: liffSdk });
```

### Personas

mock engine มีผู้ใช้สำเร็จรูป 3 แบบที่ครอบคลุมเงื่อนไขการล็อกอินที่เจอบ่อย:

| Persona | `isInClient()` | `isLoggedIn()` | `getOS()` | การทำงาน |
| --- | --- | --- | --- | --- |
| `admin` (ค่าเริ่มต้น) | `true` | `true` | `ios` | ใช้ได้ทุกอย่าง เป็นเพื่อนกับ OA และมีอีเมลใน ID token |
| `guest` | `false` | `false` | `web` | เบราว์เซอร์ภายนอก `getProfile()` จะ throw `UNAUTHORIZED` จนกว่าจะ `login()` และ `sendMessages()` จะ throw `FORBIDDEN` |
| `expired` | `true` | `true` | `android` | API ที่ต้องล็อกอินจะ reject ด้วยโค้ด `401` จนกว่า `login()` จะรีเฟรช token |

```ts
const liff = createLiffClient({ liffId, mockOptions: { persona: 'guest' } });
await liff.init();

liff.isLoggedIn();          // false
liff.login();               // ล็อกอินจำลอง ไม่มีการ redirect
await liff.getProfile();    // { userId: 'U…guest', displayName: 'Guest (mock)' }

liff.switchPersona('expired');
await liff.getProfile();    // ❌ LineDxError { code: '401' }
```

สร้าง persona เอง:

```ts
import { definePersona } from 'line-dx';

const somchai = definePersona(
  { id: 'somchai', label: 'Somchai', language: 'th', os: 'android',
    profile: { userId: 'U123', displayName: 'สมชาย' } },
  'admin', // persona ต้นแบบที่จะสืบทอดค่า
);

const liff = createLiffClient({
  liffId,
  mockOptions: { personas: { somchai }, persona: 'somchai' },
});
```

ตัวสลับ persona สำหรับตอนพัฒนา:

```ts
if (liff.mode === 'mock') {
  (window as any).persona = (id: string) => liff.switchPersona(id);
  // ใน DevTools: persona('guest')
}
```

### sendMessages และ shareTargetPicker

ทั้งโหมด mock และโหมดจริง ข้อความจะถูกตรวจสอบก่อนส่งเสมอ (ปิดได้ด้วย `validateMessages: false`) ถ้า payload ไม่ถูกต้องจะ throw `FlexValidationError` ซึ่งใน `errors` จะมี path ที่ขึ้นต้นด้วยลำดับของข้อความ:

```ts
try {
  await liff.sendMessages([greeting, brokenCard]);
} catch (e) {
  if (e instanceof FlexValidationError) {
    e.errors[0].path; // '$[1].contents.body.contents[2].action.uri'
  }
}
```

ในโหมด **mock** ข้อความจะถูกบันทึกไว้และแสดง preview แบบต้นไม้ใน console โดยไม่มีอะไรออกจากเครื่องของคุณ:

```ts
await liff.shareTargetPicker([message]);   // → { status: 'success' }
liff.getSentMessages();                     // [{ via: 'shareTargetPicker', personaId: 'admin', messages: [...], timestamp }]
```

จำลองกรณีผู้ใช้ปิดหน้าต่างเลือกเพื่อนได้ด้วย `mockOptions: { shareTargetPickerResult: 'cancel' }` (จะ resolve เป็น `undefined` เหมือน SDK จริง)

### เขียนเทสต์ด้วย mock engine

```ts
import { describe, it, expect } from 'vitest';
import { createLiffClient } from 'line-dx';
import { sendWelcome } from '../src/welcome';

describe('sendWelcome', () => {
  it('ส่งการ์ดต้อนรับที่ถูกต้อง', async () => {
    const liff = createLiffClient({ liffId: 'test', mock: true, logger: false });
    await liff.init();

    await sendWelcome(liff);

    const [sent] = liff.getSentMessages();
    expect(sent.messages[0]).toMatchObject({ type: 'flex', altText: 'ยินดีต้อนรับ!' });
  });

  it('ขอให้ guest ล็อกอินก่อน', async () => {
    const liff = createLiffClient({ liffId: 'test', mock: true, logger: false, mockOptions: { persona: 'guest' } });
    await liff.init();
    await expect(sendWelcome(liff)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
```

---

## API reference

### Flex: ฟังก์ชันช่วยสร้าง

| ฟังก์ชัน | คืนค่า | หมายเหตุ |
| --- | --- | --- |
| `bubble(options?)` | `FlexBubble` | `header`, `hero`, `body`, `footer`, `size`, `styles`, `action` ฯลฯ |
| `carousel(bubbles)` | `FlexCarousel` | สูงสุด 12 bubble |
| `flexMessage(altText, contents, quickReply?)` | `FlexMessage` | พร้อมส่ง |
| `textMessage(text)` | `TextMessage` | ข้อความธรรมดา |
| `box(layout, contents?, options?)` | `FlexBox` | `layout`: `vertical` \| `horizontal` \| `baseline` |
| `vbox` / `hbox` / `baseline(contents?, options?)` | `FlexBox` | ทางลัดของแต่ละ layout |
| `text(value \| spans, options?)` | `FlexText` | ส่ง `span[]` สำหรับ rich text |
| `span(text, options?)` | `FlexSpan` | ใช้ได้เฉพาะใน `text()` |
| `button(action, options?)` | `FlexButton` | |
| `image(url, options?)` | `FlexImage` | HTTPS เท่านั้น |
| `icon(url, options?)` | `FlexIcon` | ใช้ได้เฉพาะใน baseline box |
| `separator(options?)` | `FlexSeparator` | |
| `video(url, previewUrl, altContent, options?)` | `FlexVideo` | ใช้ได้เฉพาะใน hero |
| `uriAction(label, uri, desktopUri?)` | `UriAction` | |
| `messageAction(label, text)` | `MessageAction` | |
| `postbackAction(label, data, options?)` | `PostbackAction` | `displayText`, `inputOption`, `fillInText` |
| `datetimePickerAction(label, data, mode, options?)` | `DatetimePickerAction` | |
| `clipboardAction(label, text)` | `ClipboardAction` | |
| `cameraAction` / `cameraRollAction` / `locationAction(label)` | Action | ใช้ได้เฉพาะ quick reply |

### Flex: builder

| API | คำอธิบาย |
| --- | --- |
| `FlexBuilder.bubble()` | `BubbleBuilder`: `.size()` `.direction()` `.header()` `.hero()` `.body()` `.footer()` `.styles()` `.action()` `.build()` `.toMessage(altText)` |
| `FlexBuilder.carousel()` | `CarouselBuilder`: `.add(...bubbles)` `.length` `.build()` `.toMessage(altText)` |
| `FlexBuilder.box(layout?)` | `BoxBuilder`: `.add(...)` `.spacing()` `.margin()` `.padding()` `.background()` `.cornerRadius()` `.flex()` `.action()` `.set(props)` `.build()` |
| `FlexBuilder.message(altText, container)` | `MessageBuilder`: `.quickReply()` `.build()` `.validate(opts?)` `.buildOrThrow(opts?)` |

เมธอดของแต่ละส่วน (`header`, `body`, `footer`) รับได้ทั้ง `FlexBox`, `BoxBuilder` หรือ array ของ component (จะถูกห่อด้วย vertical box ให้)

### Flex: การตรวจสอบและเครื่องมืออื่น ๆ

| API | คำอธิบาย |
| --- | --- |
| `validateFlexPayload(payload, options?)` | คืนค่า `{ valid, errors, warnings, byteSize }` |
| `validateMessages(messages, options?)` | ตรวจ array ข้อความของ LIFF (1–5 ข้อความ; flex, text, image, sticker) |
| `getByteSize(value)` | จำนวนไบต์ UTF-8 ของ `JSON.stringify(value)` |
| `formatBytes(bytes)` | `"1.23 KB"` |
| `renderMessagePreview(message)` | สตริง preview แบบต้นไม้หลายบรรทัด |
| `isFlexMessage(value)` | Type guard |
| `FLEX_LIMITS` | ค่าจำกัดเริ่มต้นที่ validator ใช้ |

`FlexValidationOptions`:

| ตัวเลือก | ค่าเริ่มต้น |
| --- | --- |
| `maxBytes` | `51200` (50 KB) |
| `maxBubbleBytes` | `30720` (30 KB, แค่เตือน) |
| `maxCarouselBubbles` | `12` |
| `allowedUriSchemes` | `['https://', 'line://', 'tel:']` |
| `allowedMediaSchemes` | `['https://']` |

### LIFF: `createLiffClient(config)`

| ตัวเลือก | Type | ค่าเริ่มต้น | คำอธิบาย |
| --- | --- | --- | --- |
| `liffId` | `string` | จำเป็น | LIFF app ID ของคุณ |
| `mock` | `boolean \| 'auto'` | `'auto'` | ดู[ตารางโหมด](#โหมด-mock-กับโหมดจริง) |
| `mockOptions.persona` | `'admin' \| 'guest' \| 'expired' \| string \| LiffPersona` | `'admin'` | persona เริ่มต้น |
| `mockOptions.personas` | `Record<string, LiffPersona>` | | persona เพิ่มเติม |
| `mockOptions.latency` | `number` (ms) | `0` | หน่วงเวลาจำลองสำหรับการเรียกแบบ async |
| `mockOptions.shareTargetPickerResult` | `'success' \| 'cancel'` | `'success'` | |
| `mockOptions.endpointUrl` | `string` | `location.origin` | ค่าที่ `getContext()` คืนให้ |
| `withLoginOnExternalBrowser` | `boolean` | | ส่งต่อให้ `liff.init()` |
| `sdk` | `LiffSdk` | `import('@line/liff')` แบบ lazy | ส่ง SDK เข้ามาเอง |
| `hostname` | `string` | `location.hostname` | กำหนดเองแทนการตรวจอัตโนมัติ |
| `validateMessages` | `boolean` | `true` | ตรวจก่อน `sendMessages` / `shareTargetPicker` |
| `validationOptions` | `FlexValidationOptions` | | ส่งต่อให้ validator |
| `logger` | `{ log, warn, error } \| false` | `console` | `false` เพื่อปิดการแสดงผล |

### LIFF: เมธอดของ client

| เมธอด | การทำงานในโหมด mock |
| --- | --- |
| `init()` | เสร็จทันที (หรือตาม `latency`), เรียกซ้ำได้, ลองใหม่ได้ถ้าล้มเหลว |
| `isInClient()` / `isLoggedIn()` | ตาม persona |
| `login(options?)` / `logout()` | สลับสถานะล็อกอิน `login()` จะรีเฟรช token ที่หมดอายุด้วย |
| `getProfile()` | โปรไฟล์ของ persona; throw `UNAUTHORIZED` / `401` |
| `getContext()` | `utou` เมื่ออยู่ในแอป LINE, `external` เมื่ออยู่นอกแอป; `null` ก่อน init |
| `getOS()` / `getLanguage()` | ตาม persona |
| `getAccessToken()` / `getIDToken()` / `getDecodedIDToken()` | token จำลองและ JWT จำลองที่ไม่ได้ลงลายเซ็น (`exp` เป็นเวลาในอดีตสำหรับ `expired`) |
| `getFriendship()` | `{ friendFlag }` ตาม persona |
| `isApiAvailable(name)` | `shareTargetPicker` ต้องล็อกอิน; API ของ sub-window ต้องอยู่ในแอป LINE |
| `sendMessages(messages)` | ตรวจสอบ บันทึก และแสดง preview; `FORBIDDEN` เมื่ออยู่นอกแอป LINE |
| `shareTargetPicker(messages, options?)` | ตรวจสอบ บันทึก และแสดงผล; คืน `{ status: 'success' }` หรือ `undefined` |
| `openWindow(params)` / `closeWindow()` | แสดงใน log |
| `switchPersona(p)` / `getPersona()` / `listPersonas()` | **เฉพาะโหมด mock** |
| `getSentMessages()` / `clearSentMessages()` | **เฉพาะโหมด mock** |
| `mode` / `liffId` / `initialized` / `sdk` | property แบบอ่านอย่างเดียว |

### Errors

| คลาส | `code` | เกิดเมื่อ |
| --- | --- | --- |
| `LineDxError` | `INVALID_CONFIG`, `NOT_INITIALIZED`, `UNAUTHORIZED`, `401`, `FORBIDDEN`, `UNKNOWN_PERSONA`, `MOCK_ONLY`, `SDK_NOT_FOUND` | คลาสแม่ของ error ทั้งหมด |
| `FlexValidationError` | `FLEX_VALIDATION_FAILED` | payload ไม่ถูกต้อง; `.errors: FlexValidationIssue[]` |

---

## Subpath imports

ทุกอย่าง export จาก `line-dx` และยังมี subpath ที่เบากว่าอีก 2 ทาง:

```ts
import { validateFlexPayload, FlexBuilder } from 'line-dx/flex'; // ฝั่งเซิร์ฟเวอร์ / โค้ดบอท
import { createLiffClient } from 'line-dx/liff';                 // ฝั่ง front-end
```

แพ็กเกจไม่มี side effect ดังนั้น bundler จะตัดส่วนที่ไม่ได้ใช้ออกให้

---

## คำถามที่พบบ่อย

**ใช้เครื่องมือ Flex ฝั่งเซิร์ฟเวอร์ร่วมกับ `@line/bot-sdk` ได้ไหม?**
ได้ ทุกอย่างใน `line-dx/flex` เป็น JSON ธรรมดาที่ไม่ใช้ API ของเบราว์เซอร์ เรียก `validateFlexPayload()` ก่อน `client.pushMessage()` เพื่อให้ได้ error ที่อ่านเข้าใจแทนที่จะเป็น `400`

**mock engine ส่ง request ออกเน็ตไหม?**
ไม่ ไม่แตะเน็ตเวิร์กเลยและไม่โหลด `@line/liff`

**จะดูหน้าตาจริงของ Flex Message ได้อย่างไร?**
preview ใน console แสดงแค่โครงสร้าง ถ้าอยากเห็นหน้าตาจริง ให้วาง JSON ลงใน [Flex Message Simulator](https://developers.line.biz/flex-simulator/) ของ LINE

**เว็บ production ของฉันรันบน `localhost` หลัง proxy**
ตั้ง `mock: false` ตรง ๆ หรือกำหนด `hostname` เอง

---

## ร่วมพัฒนา

ยินดีรับ PR ดูรายละเอียดได้ที่ [CONTRIBUTING.md](./CONTRIBUTING.md)

```bash
npm install
npm test
npm run build
```

## License

[MIT](./LICENSE)

> line-dx เป็นโปรเจกต์ของชุมชน ไม่มีส่วนเกี่ยวข้องหรือได้รับการรับรองจาก LY Corporation ชื่อ LINE และ LIFF เป็นเครื่องหมายการค้าของ LY Corporation
