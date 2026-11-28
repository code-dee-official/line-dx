import { describe, expect, it } from 'vitest';
import {
  FlexBuilder,
  FlexValidationError,
  box,
  bubble,
  button,
  carousel,
  clipboardAction,
  datetimePickerAction,
  flexMessage,
  getByteSize,
  hbox,
  image,
  messageAction,
  postbackAction,
  renderMessagePreview,
  separator,
  span,
  text,
  uriAction,
  validateFlexPayload,
  vbox,
  type FlexBubble,
} from '../src';

const simpleBubble = (): FlexBubble =>
  bubble({
    body: vbox([text('Hello', { weight: 'bold', size: 'xl' }), text('World')]),
    footer: vbox([button(uriAction('Open', 'https://example.com'), { style: 'primary' })]),
  });

describe('functional helpers', () => {
  it('build plain Flex objects', () => {
    expect(text('Hi', { color: '#111111' })).toEqual({ type: 'text', text: 'Hi', color: '#111111' });
    expect(text([span('a'), span('b', { weight: 'bold' })])).toEqual({
      type: 'text',
      contents: [
        { type: 'span', text: 'a' },
        { type: 'span', text: 'b', weight: 'bold' },
      ],
    });
    expect(box('baseline', [], { spacing: 'sm' })).toEqual({ type: 'box', layout: 'baseline', contents: [], spacing: 'sm' });
    expect(hbox().layout).toBe('horizontal');
    expect(separator({ margin: 'md' })).toEqual({ type: 'separator', margin: 'md' });
    expect(image('https://x.test/a.png', { aspectRatio: '16:9' })).toEqual({
      type: 'image',
      url: 'https://x.test/a.png',
      aspectRatio: '16:9',
    });
  });

  it('build actions', () => {
    expect(uriAction('Go', 'https://a.test', 'https://desktop.test')).toEqual({
      type: 'uri',
      label: 'Go',
      uri: 'https://a.test',
      altUri: { desktop: 'https://desktop.test' },
    });
    expect(messageAction(undefined, 'hi')).toEqual({ type: 'message', text: 'hi' });
    expect(postbackAction('Buy', 'id=1', { displayText: 'Buy' })).toEqual({
      type: 'postback',
      label: 'Buy',
      data: 'id=1',
      displayText: 'Buy',
    });
    expect(datetimePickerAction('Pick', 'd', 'date').mode).toBe('date');
    expect(clipboardAction('Copy', 'CODE')).toEqual({ type: 'clipboard', label: 'Copy', clipboardText: 'CODE' });
  });

  it('wraps containers into messages', () => {
    const msg = flexMessage('Alt', simpleBubble());
    expect(msg.type).toBe('flex');
    expect(msg.altText).toBe('Alt');
    expect(msg.contents.type).toBe('bubble');
    expect('quickReply' in msg).toBe(false);
  });
});

describe('FlexBuilder (chainable)', () => {
  it('builds a bubble message', () => {
    const msg = FlexBuilder.bubble()
      .size('mega')
      .hero(image('https://example.com/hero.png', { size: 'full', aspectMode: 'cover' }))
      .body(FlexBuilder.box('vertical').spacing('md').add(text('Title', { weight: 'bold' }), text('Subtitle')))
      .footer([button(uriAction('Visit', 'https://example.com'))])
      .styles({ footer: { separator: true } })
      .toMessage('Title');

    expect(msg).toEqual({
      type: 'flex',
      altText: 'Title',
      contents: {
        type: 'bubble',
        size: 'mega',
        hero: { type: 'image', url: 'https://example.com/hero.png', size: 'full', aspectMode: 'cover' },
        body: {
          type: 'box',
          layout: 'vertical',
          spacing: 'md',
          contents: [
            { type: 'text', text: 'Title', weight: 'bold' },
            { type: 'text', text: 'Subtitle' },
          ],
        },
        footer: {
          type: 'box',
          layout: 'vertical',
          contents: [{ type: 'button', action: { type: 'uri', label: 'Visit', uri: 'https://example.com' } }],
        },
        styles: { footer: { separator: true } },
      },
    });
    expect(validateFlexPayload(msg).valid).toBe(true);
  });

  it('builds a carousel and accepts builders or objects', () => {
    const c = FlexBuilder.carousel()
      .add(FlexBuilder.bubble().body([text('one')]))
      .add(simpleBubble());
    expect(c.length).toBe(2);
    const built = c.build();
    expect(built.type).toBe('carousel');
    expect(built.contents).toHaveLength(2);
    expect(c.toMessage('Two').contents).toEqual(built);
  });

  it('returns independent copies from build()', () => {
    const b = FlexBuilder.box('horizontal').add(text('a'));
    const first = b.build();
    first.contents.push(text('mutated'));
    expect(b.build().contents).toHaveLength(1);
  });

  it('supports box helpers and set()', () => {
    const built = FlexBuilder.box()
      .margin('lg')
      .padding('20px')
      .background('#FFFFFF')
      .cornerRadius('md')
      .flex(1)
      .action(messageAction('x', 'y'))
      .set({ justifyContent: 'center', alignItems: 'center' })
      .build();
    expect(built).toMatchObject({
      margin: 'lg',
      paddingAll: '20px',
      backgroundColor: '#FFFFFF',
      cornerRadius: 'md',
      flex: 1,
      justifyContent: 'center',
    });
  });

  it('MessageBuilder.validate() and buildOrThrow()', () => {
    const good = FlexBuilder.message('ok', FlexBuilder.bubble().body([text('hi')]));
    expect(good.validate().valid).toBe(true);
    expect(good.quickReply({ items: [{ type: 'action', action: messageAction('Yes', 'yes') }] }).build().quickReply?.items).toHaveLength(1);

    const bad = FlexBuilder.message('bad', FlexBuilder.bubble().body([text('')]));
    expect(() => bad.buildOrThrow()).toThrow(FlexValidationError);
    try {
      bad.buildOrThrow();
    } catch (e) {
      expect((e as FlexValidationError).errors[0]?.path).toBe('$.contents.body.contents[0].text');
      expect((e as FlexValidationError).code).toBe('FLEX_VALIDATION_FAILED');
    }
  });
});

describe('validateFlexPayload', () => {
  it('accepts a valid message and reports byte size', () => {
    const msg = flexMessage('alt', simpleBubble());
    const result = validateFlexPayload(msg);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.byteSize).toBe(getByteSize(msg.contents));
  });

  it('accepts a bare container (paths start at $)', () => {
    const result = validateFlexPayload(bubble({ body: vbox([text('')]) }));
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.path).toBe('$.body.contents[0].text');
  });

  it('rejects non-objects', () => {
    for (const bad of [null, undefined, 42, 'x', []]) {
      const r = validateFlexPayload(bad);
      expect(r.valid).toBe(false);
      expect(r.errors[0]?.code).toBe('INVALID_PAYLOAD');
    }
  });

  it('requires a non-empty altText', () => {
    const r = validateFlexPayload({ type: 'flex', altText: '  ', contents: simpleBubble() });
    expect(r.errors).toContainEqual(expect.objectContaining({ path: '$.altText', code: 'MISSING_FIELD' }));
    const long = validateFlexPayload(flexMessage('a'.repeat(1501), simpleBubble()));
    expect(long.errors[0]?.code).toBe('ALT_TEXT_TOO_LONG');
  });

  it('detects empty text with the exact path inside a carousel', () => {
    const bubbles = [simpleBubble(), simpleBubble(), simpleBubble(), bubble({ body: vbox([text('ok'), hbox([text('')])]) })];
    const r = validateFlexPayload(flexMessage('alt', carousel(bubbles)));
    expect(r.valid).toBe(false);
    expect(r.errors).toEqual([
      expect.objectContaining({
        path: '$.contents.contents[3].body.contents[1].contents[0].text',
        code: 'EMPTY_TEXT',
        severity: 'error',
      }),
    ]);
  });

  it('detects empty spans and warns on whitespace-only text', () => {
    const r = validateFlexPayload(bubble({ body: vbox([text([span('ok'), span('')]), text('   ')]) }));
    expect(r.errors).toEqual([expect.objectContaining({ path: '$.body.contents[0].contents[1].text', code: 'EMPTY_TEXT' })]);
    expect(r.warnings).toEqual([expect.objectContaining({ path: '$.body.contents[1].text', code: 'WHITESPACE_TEXT' })]);
  });

  it('flags missing text entirely', () => {
    const r = validateFlexPayload({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text' }] } });
    expect(r.errors[0]).toMatchObject({ path: '$.body.contents[0].text', code: 'MISSING_FIELD' });
  });

  it('enforces max 12 carousel bubbles', () => {
    const twelve = validateFlexPayload(carousel(Array.from({ length: 12 }, simpleBubble)));
    expect(twelve.valid).toBe(true);
    const thirteen = validateFlexPayload(flexMessage('alt', carousel(Array.from({ length: 13 }, simpleBubble))));
    expect(thirteen.errors).toEqual([
      expect.objectContaining({ path: '$.contents.contents', code: 'CAROUSEL_TOO_MANY_BUBBLES' }),
    ]);
  });

  it('rejects an empty carousel', () => {
    const r = validateFlexPayload(carousel([]));
    expect(r.errors[0]?.code).toBe('CAROUSEL_EMPTY');
  });

  it('enforces the 50KB byte limit (UTF-8 aware)', () => {
    // Thai characters are 3 bytes each in UTF-8.
    const big = 'ก'.repeat(18_000);
    const r = validateFlexPayload(flexMessage('alt', bubble({ body: vbox([text(big)]) })));
    expect(r.byteSize).toBeGreaterThan(50 * 1024);
    expect(r.errors).toContainEqual(expect.objectContaining({ path: '$.contents', code: 'PAYLOAD_TOO_LARGE' }));
    expect(r.warnings).toContainEqual(expect.objectContaining({ code: 'BUBBLE_TOO_LARGE' }));
    expect(validateFlexPayload(bubble({ body: vbox([text('a'.repeat(100))]) }), { maxBytes: 50 }).errors[0]?.code).toBe(
      'PAYLOAD_TOO_LARGE',
    );
  });

  it('validates URI schemes on actions', () => {
    const allowed = ['https://example.com', 'line://ti/p/@abc', 'tel:+66812345678', 'HTTPS://EXAMPLE.COM'];
    for (const uri of allowed) {
      expect(validateFlexPayload(bubble({ body: vbox([button(uriAction('x', uri))]) })).valid, uri).toBe(true);
    }
    const rejected = ['http://example.com', 'javascript:alert(1)', 'ftp://x', 'mailto:a@b.c', ''];
    for (const uri of rejected) {
      const r = validateFlexPayload(bubble({ body: vbox([button(uriAction('x', uri))]) }));
      expect(r.valid, uri).toBe(false);
      expect(r.errors[0]?.path).toBe('$.body.contents[0].action.uri');
    }
  });

  it('validates altUri.desktop and custom scheme lists', () => {
    const r = validateFlexPayload(bubble({ action: uriAction('x', 'https://a.test', 'http://desk.test') }));
    expect(r.errors[0]).toMatchObject({ path: '$.action.altUri.desktop', code: 'INVALID_URL_SCHEME' });
    const custom = validateFlexPayload(bubble({ action: uriAction('x', 'http://a.test') }), {
      allowedUriSchemes: ['http://', 'https://'],
    });
    expect(custom.valid).toBe(true);
  });

  it('requires HTTPS for images and icons', () => {
    const r = validateFlexPayload(
      bubble({
        hero: image('http://insecure.test/a.png'),
        body: { type: 'box', layout: 'baseline', contents: [{ type: 'icon', url: 'line://x' }] },
      }),
    );
    expect(r.errors.map((e) => e.path)).toEqual(['$.body.contents[0].url', '$.hero.url']);
    expect(r.errors.every((e) => e.code === 'INVALID_URL_SCHEME')).toBe(true);
  });

  it('validates structure: unknown types, layouts, missing actions, spans outside text', () => {
    const r = validateFlexPayload({
      type: 'bubble',
      size: 'huge',
      header: { type: 'text', text: 'not a box' },
      body: {
        type: 'box',
        layout: 'diagonal',
        contents: [{ type: 'button' }, { type: 'span', text: 'x' }, { type: 'nope' }, 'str'],
      },
    });
    const byPath = Object.fromEntries(r.errors.map((e) => [e.path, e.code]));
    expect(byPath).toMatchObject({
      '$.size': 'INVALID_VALUE',
      '$.header': 'INVALID_TYPE',
      '$.body.layout': 'INVALID_VALUE',
      '$.body.contents[0].action': 'MISSING_FIELD',
      '$.body.contents[1].type': 'INVALID_TYPE',
      '$.body.contents[2].type': 'INVALID_TYPE',
      '$.body.contents[3]': 'INVALID_TYPE',
    });
    expect(r.errors.find((e) => e.path === '$.body.contents[1].type')?.message).toMatch(/Spans are only allowed/);
  });

  it('validates action payloads', () => {
    const r = validateFlexPayload(
      bubble({
        body: vbox([
          button({ type: 'message', label: 'm', text: '' }),
          button(postbackAction('p', 'x'.repeat(301))),
          button({ type: 'uri', uri: 'https://a.test' }),
          text('t', { action: { type: 'bogus' } as never }),
          button({ type: 'datetimepicker', label: 'd', data: 'd', mode: 'week' as never }),
        ]),
      }),
    );
    const byPath = Object.fromEntries(r.errors.map((e) => [e.path, e.code]));
    expect(byPath).toEqual({
      '$.body.contents[0].action.text': 'MISSING_FIELD',
      '$.body.contents[1].action.data': 'VALUE_TOO_LONG',
      '$.body.contents[2].action.label': 'MISSING_FIELD',
      '$.body.contents[3].action.type': 'INVALID_TYPE',
      '$.body.contents[4].action.mode': 'INVALID_VALUE',
    });
  });

  it('only allows video as hero', () => {
    const vid = {
      type: 'video' as const,
      url: 'https://a.test/v.mp4',
      previewUrl: 'https://a.test/p.png',
      altContent: image('https://a.test/p.png'),
    };
    expect(validateFlexPayload(bubble({ hero: vid })).valid).toBe(true);
    const r = validateFlexPayload(bubble({ body: vbox([vid as never]) }));
    expect(r.errors[0]).toMatchObject({ path: '$.body.contents[0].type', code: 'INVALID_TYPE' });
  });

  it('validates quick reply items', () => {
    const r = validateFlexPayload({
      ...flexMessage('alt', simpleBubble()),
      quickReply: { items: [{ type: 'action', imageUrl: 'http://x.test/i.png', action: { type: 'message', text: 'hi' } }] },
    });
    expect(r.errors.map((e) => e.path)).toEqual(['$.quickReply.items[0].imageUrl', '$.quickReply.items[0].action.label']);
  });

  it('reports unserializable payloads', () => {
    const circular: Record<string, unknown> = { type: 'bubble' };
    circular.self = circular;
    const r = validateFlexPayload(circular);
    expect(r.errors[0]?.code).toBe('INVALID_PAYLOAD');
  });

  it('rejects unknown container types', () => {
    const r = validateFlexPayload({ type: 'flex', altText: 'a', contents: { type: 'box' } });
    expect(r.errors[0]).toMatchObject({ path: '$.contents.type', code: 'INVALID_TYPE' });
  });
});

describe('renderMessagePreview', () => {
  it('renders a readable tree', () => {
    const out = renderMessagePreview(
      flexMessage('Order', carousel([simpleBubble(), bubble({ body: vbox([separator(), text([span('A'), span('B')])]) })])),
    );
    expect(out).toContain('flex  altText="Order"');
    expect(out).toContain('carousel (2 bubbles)');
    expect(out).toContain('text "Hello" (bold, xl)');
    expect(out).toContain('button (primary) [uri "Open"] → https://example.com');
    expect(out).toContain('text "AB"');
  });

  it('renders non-flex messages', () => {
    expect(renderMessagePreview({ type: 'text', text: 'hi' })).toBe('text  "hi"');
    expect(renderMessagePreview({ type: 'sticker', packageId: '1', stickerId: '2' })).toContain('sticker package=1');
    expect(renderMessagePreview(null)).toBe('<invalid message>');
  });
});
