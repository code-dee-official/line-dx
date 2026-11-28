import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FLEX_PREVIEW_CSS,
  bubble,
  button,
  carousel,
  createPlaygroundUrl,
  describeAction,
  escapeHtml,
  flexMessage,
  hbox,
  image,
  indexJsonPaths,
  locateJsonPath,
  messageAction,
  readPlaygroundHash,
  renderChatHtml,
  renderFlexDocument,
  renderFlexHtml,
  separator,
  span,
  text,
  uriAction,
  vbox,
} from '../src';

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8');

describe('renderFlexHtml', () => {
  it('renders the receipt example', () => {
    const html = renderFlexHtml(JSON.parse(example('receipt')));
    expect(html.startsWith('<div class="ldx-root">')).toBe(true);
    expect(html).toContain('Brown Cafe');
    expect(html).toContain('ldx-btn ldx-btn-primary');
    expect(html).toContain('View order');
    expect(html).toContain('width:300px'); // mega
    expect(html).toContain('border-top:1px solid #D4D6DA'); // footer separator style
  });

  it('renders carousels, spans, images and sizes', () => {
    const html = renderFlexHtml(
      carousel([
        bubble({
          size: 'kilo',
          hero: image('https://cdn.test/a.png', { size: 'full', aspectRatio: '20:13', aspectMode: 'cover' }),
          body: vbox([text([span('฿95 ', { weight: 'bold' }), span('฿120', { decoration: 'line-through' })]), separator()]),
        }),
        bubble({ size: 'giga', body: hbox([text('a', { flex: 2 }), text('b', { flex: 0 })], { spacing: 'md' }) }),
      ]),
    );
    expect(html).toContain('ldx-carousel');
    expect(html).toContain('width:260px');
    expect(html).toContain('width:500px');
    expect(html).toContain('src="https://cdn.test/a.png"');
    expect(html).toContain('aspect-ratio:20 / 13');
    expect(html).toContain('object-fit:cover');
    expect(html).toContain('text-decoration:line-through');
    expect(html).toContain('flex:2 1 0px');
    expect(html).toContain('flex:0 0 auto;margin-inline-start:8px');
  });

  it('marks empty text and invalid components', () => {
    const html = renderFlexHtml(bubble({ body: vbox([text(''), { type: 'nope' } as never]) }));
    expect(html).toContain('ldx-empty');
    expect(html).toContain('unknown component &quot;nope&quot;');
    expect(renderFlexHtml(null)).toContain('invalid bubble');
  });

  it('escapes text and drops unsafe values (XSS / CSS injection)', () => {
    const html = renderFlexHtml({
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: 'red;background:url(https://evil.test)',
        paddingAll: '10px;position:fixed',
        contents: [
          { type: 'text', text: '<img src=x onerror=alert(1)>', color: '#fff" onclick="alert(1)' },
          { type: 'image', url: 'javascript:alert(1)' },
          { type: 'image', url: 'https://ok.test/a.png" onerror="alert(1)' },
          { type: 'button', action: { type: 'uri', label: '"><script>alert(1)</script>', uri: 'javascript:alert(1)' } },
        ],
      },
    });
    const escapedText = '&lt;img src=x onerror=alert(1)&gt;';
    expect(html).toContain(escapedText);
    // Outside the (inert, escaped) text node there must be no live markup or injected CSS.
    expect(html.replace(escapedText, '')).not.toMatch(/<script|<img src=x|onerror=|onclick=|evil\.test|position:fixed|href=/);
    expect(html).toContain('ldx-img-missing');
  });

  it('adds action attributes', () => {
    const html = renderFlexHtml(bubble({ body: vbox([button(uriAction('Go', 'https://a.test'))]) }));
    expect(html).toContain('data-ldx-action="{&quot;type&quot;:&quot;uri&quot;');
    expect(html).toContain('title="Open https://a.test"');
    expect(html).toContain('role="button"');
  });

  it('describes actions', () => {
    expect(describeAction(messageAction('x', 'hi'))).toBe('Send message "hi"');
    expect(describeAction({ type: 'postback', data: 'a=1' })).toBe('Postback a=1');
    expect(describeAction({ type: 'clipboard', clipboardText: 'C' })).toBe('Copy "C"');
    expect(describeAction(null)).toBe('');
  });
});

describe('renderChatHtml / renderFlexDocument', () => {
  it('renders a chat transcript', () => {
    const html = renderChatHtml([
      { type: 'text', text: 'Hi <b>' },
      flexMessage('alt', bubble({ body: vbox([text('Card')]) })),
      { type: 'sticker', packageId: '446', stickerId: '1988' },
      { type: 'image', originalContentUrl: 'https://a.test/o.png', previewImageUrl: 'https://a.test/p.png' },
      { type: 'video' },
    ]);
    expect(html).toContain('ldx-chat');
    expect(html).toContain('Hi &lt;b&gt;');
    expect(html).toContain('Card');
    expect(html).toContain('446/1988');
    expect(html).toContain('https://a.test/p.png');
    expect(html).toContain('unsupported message');
    expect(html.match(/ldx-row/g)).toHaveLength(5);
  });

  it('produces a standalone document', () => {
    const doc = renderFlexDocument(JSON.parse(example('products')), { title: 'Products <x>' });
    expect(doc.startsWith('<!doctype html>')).toBe(true);
    expect(doc).toContain('Products &lt;x&gt;');
    expect(doc).toContain(FLEX_PREVIEW_CSS.slice(0, 40));
    expect(doc).toContain('Iced Matcha Latte');
  });

  it('escapeHtml escapes all special characters', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
});

describe('locateJsonPath', () => {
  const source = example('broken');

  it('finds exact paths with line and column', () => {
    const loc = locateJsonPath(source, '$.contents.body.contents[1].text');
    expect(loc).toMatchObject({ exact: true, line: 12, column: 27 });
    expect(source.slice(loc!.start, loc!.end)).toBe('"text": ""');
  });

  it('falls back to the nearest ancestor', () => {
    const loc = locateJsonPath(source, '$.contents.footer.contents[0].action.label');
    expect(loc).toMatchObject({ exact: false, path: '$.contents.footer.contents[0].action' });
  });

  it('handles root, arrays and invalid JSON', () => {
    expect(locateJsonPath('[1, {"a": [true]}]', '$[1].a[0]')).toMatchObject({ line: 1, column: 12, exact: true });
    expect(locateJsonPath('{"a":1}', '$')).toMatchObject({ start: 0, line: 1, column: 1 });
    expect(locateJsonPath('{"a":', '$.a')).toBeNull();
    expect(indexJsonPaths('{} trailing')).toBeNull();
    expect(indexJsonPaths('{"s":"q\\"uote","n":-1.5e3,"z":null}')?.has('$.n')).toBe(true);
  });
});

describe('playground links', () => {
  it('round-trips unicode payloads', () => {
    const payload = flexMessage('สวัสดี 👋', bubble({ body: vbox([text('ชาไทย ☕')]) }));
    const url = createPlaygroundUrl(payload, 'https://example.test/play/#old');
    expect(url.startsWith('https://example.test/play/#json=')).toBe(true);
    expect(url).not.toMatch(/[+/=]$/);
    const decoded = readPlaygroundHash(new URL(url).hash);
    expect(JSON.parse(decoded!)).toEqual(payload);
  });

  it('returns null for missing or malformed hashes', () => {
    expect(readPlaygroundHash('')).toBeNull();
    expect(readPlaygroundHash('#other=1')).toBeNull();
    expect(readPlaygroundHash('#json=%%%')).toBeNull();
  });
});
