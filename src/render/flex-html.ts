/**
 * Visual HTML renderer for Flex Messages, in the spirit of the official
 * Flex Message Simulator. Zero dependencies; works in Node (string output)
 * and the browser.
 *
 * The output is an approximation of what the LINE app renders. It is safe to
 * use with untrusted JSON: all text is escaped, and only validated colors,
 * lengths and `https://` image URLs are emitted.
 */

type Json = Record<string, unknown>;
type Layout = 'vertical' | 'horizontal' | 'baseline';

interface ItemContext {
  parent: Layout;
  index: number;
  spacing: unknown;
}

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------
// Scales (approximations of LINE's rendering)
// ---------------------------------------------------------------------------

export const FLEX_SCALES = {
  text: { xxs: 11, xs: 13, sm: 14, md: 16, lg: 19, xl: 22, xxl: 29, '3xl': 35, '4xl': 48, '5xl': 74 } as Record<string, number>,
  spacing: { none: 0, xs: 2, sm: 4, md: 8, lg: 12, xl: 16, xxl: 20 } as Record<string, number>,
  radius: { none: 0, xs: 2, sm: 4, md: 8, lg: 12, xl: 16, xxl: 20 } as Record<string, number>,
  border: { none: 0, light: 0.5, normal: 1, medium: 2, 'semi-bold': 3, bold: 4 } as Record<string, number>,
  image: { xxs: 40, xs: 60, sm: 80, md: 100, lg: 120, xl: 140, xxl: 160, '3xl': 180, '4xl': 200, '5xl': 240 } as Record<string, number>,
  bubble: { nano: 120, micro: 160, deca: 220, hecto: 241, kilo: 260, mega: 300, giga: 500 } as Record<string, number>,
} as const;

const DEFAULT_TEXT_COLOR = '#111111';
const DEFAULT_SEPARATOR_COLOR = '#D4D6DA';
const PRIMARY_BUTTON = '#06C755';
const SECONDARY_BUTTON = '#DCDFE5';
const LINK_BUTTON = '#42659A';

// ---------------------------------------------------------------------------
// Safe value helpers
// ---------------------------------------------------------------------------

const PX = /^-?\d+(\.\d+)?px$/;
const PCT = /^-?\d+(\.\d+)?%$/;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function color(v: unknown): string | undefined {
  return typeof v === 'string' && HEX.test(v) ? v : undefined;
}

function length(v: unknown, scale?: Record<string, number>, allowPercent = true): string | undefined {
  if (typeof v !== 'string') return undefined;
  if (scale && Object.prototype.hasOwnProperty.call(scale, v)) return `${scale[v]}px`;
  if (PX.test(v)) return v;
  if (allowPercent && PCT.test(v)) return v;
  return undefined;
}

function httpsUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || !/^https:\/\/[^\s"'<>]+$/i.test(v)) return undefined;
  return v;
}

function ratio(v: unknown): [number, number] {
  if (typeof v === 'string') {
    const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(v);
    if (m && Number(m[1]) > 0 && Number(m[2]) > 0) return [Number(m[1]), Number(m[2])];
  }
  return [1, 1];
}

function styleAttr(styles: Array<string | false | undefined | null>): string {
  const css = styles.filter(Boolean).join(';');
  return css ? ` style="${escapeHtml(css)}"` : '';
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function describeAction(action: unknown): string {
  if (!isObject(action)) return '';
  switch (action.type) {
    case 'uri':
      return `Open ${String(action.uri)}`;
    case 'message':
      return `Send message "${String(action.text)}"`;
    case 'postback':
      return `Postback ${String(action.data)}`;
    case 'datetimepicker':
      return `Pick ${String(action.mode)} → postback ${String(action.data)}`;
    case 'clipboard':
      return `Copy "${String(action.clipboardText)}"`;
    default:
      return `${String(action.type)} action`;
  }
}

function actionAttrs(action: unknown): { cls: string; attrs: string } {
  if (!isObject(action)) return { cls: '', attrs: '' };
  return {
    cls: ' ldx-action',
    attrs: ` data-ldx-action="${escapeHtml(JSON.stringify(action))}" title="${escapeHtml(describeAction(action))}" tabindex="0" role="button"`,
  };
}

// ---------------------------------------------------------------------------
// Item (child-of-box) styles: flex, margin/spacing, position, gravity
// ---------------------------------------------------------------------------

function itemStyles(node: Json, ctx: ItemContext | null, options: { defaultFlexInRow?: number; gravity?: boolean } = {}): string[] {
  if (!ctx) return [];
  const styles: string[] = [];
  const row = ctx.parent !== 'vertical';
  const absolute = node.position === 'absolute';

  if (!absolute) {
    const f = typeof node.flex === 'number' && node.flex >= 0 ? node.flex : row ? (options.defaultFlexInRow ?? 1) : 0;
    styles.push(f > 0 ? `flex:${f} 1 0px` : 'flex:0 0 auto');
    const margin = node.margin !== undefined ? node.margin : ctx.index > 0 ? ctx.spacing : undefined;
    const m = length(margin, FLEX_SCALES.spacing, false);
    if (m && m !== '0px') styles.push(row ? `margin-inline-start:${m}` : `margin-top:${m}`);
  }

  if (absolute || node.position === 'relative' || node.offsetTop || node.offsetStart) {
    styles.push(`position:${absolute ? 'absolute' : 'relative'}`);
    const map: Array<[string, string]> = [
      ['offsetTop', 'top'],
      ['offsetBottom', 'bottom'],
      ['offsetStart', 'inset-inline-start'],
      ['offsetEnd', 'inset-inline-end'],
    ];
    for (const [key, css] of map) {
      const v = length(node[key], FLEX_SCALES.spacing);
      if (v) styles.push(`${css}:${v}`);
    }
  }

  if (options.gravity && row && ctx.parent !== 'baseline') {
    const g = node.gravity === 'center' ? 'center' : node.gravity === 'bottom' ? 'flex-end' : node.gravity === 'top' ? 'flex-start' : undefined;
    if (g) styles.push(`align-self:${g}`);
  }
  return styles;
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

function invalid(label: string): string {
  return `<div class="ldx-invalid">${escapeHtml(label)}</div>`;
}

function renderComponent(node: unknown, ctx: ItemContext): string {
  if (!isObject(node)) return invalid('invalid component');
  switch (node.type) {
    case 'box':
      return renderBox(node, ctx);
    case 'text':
      return renderText(node, ctx);
    case 'button':
      return renderButton(node, ctx);
    case 'image':
      return renderImage(node, ctx);
    case 'icon':
      return renderIcon(node, ctx);
    case 'separator':
      return renderSeparator(node, ctx);
    case 'filler':
      return `<div class="ldx-filler"${styleAttr([`flex:${typeof node.flex === 'number' ? node.flex : 1} 1 0px`])}></div>`;
    case 'video':
      return renderVideo(node, ctx);
    default:
      return invalid(`unknown component "${String(node.type)}"`);
  }
}

function renderBox(node: Json, ctx: ItemContext | null, blockPadding?: string): string {
  const layout: Layout = node.layout === 'horizontal' || node.layout === 'baseline' ? node.layout : 'vertical';
  const styles = itemStyles(node, ctx);
  styles.push(`flex-direction:${layout === 'vertical' ? 'column' : 'row'}`);
  if (layout === 'baseline') styles.push('align-items:baseline');

  const bg = color(node.backgroundColor);
  if (bg) styles.push(`background-color:${bg}`);
  const gradient = isObject(node.background) && node.background.type === 'linearGradient' ? node.background : undefined;
  if (gradient) {
    const angle = typeof gradient.angle === 'string' && /^-?\d+(\.\d+)?deg$/.test(gradient.angle) ? gradient.angle : '0deg';
    const start = color(gradient.startColor) ?? '#FFFFFF';
    const end = color(gradient.endColor) ?? '#FFFFFF';
    const center = color(gradient.centerColor);
    const centerPos = typeof gradient.centerPosition === 'string' && PCT.test(gradient.centerPosition) ? gradient.centerPosition : '50%';
    styles.push(`background-image:linear-gradient(${angle},${start}${center ? `,${center} ${centerPos}` : ''},${end})`);
  }
  const bw = length(node.borderWidth, FLEX_SCALES.border, false);
  if (bw) styles.push(`border:${bw} solid ${color(node.borderColor) ?? '#000000'}`);
  const radius = length(node.cornerRadius, FLEX_SCALES.radius, false);
  if (radius) styles.push(`border-radius:${radius}`, 'overflow:hidden');

  for (const [key, css] of [
    ['width', 'width'],
    ['maxWidth', 'max-width'],
    ['height', 'height'],
    ['maxHeight', 'max-height'],
  ] as const) {
    const v = length(node[key], undefined);
    if (v) styles.push(`${css}:${v}`);
  }

  const padAll = length(node.paddingAll, FLEX_SCALES.spacing) ?? blockPadding;
  if (padAll) styles.push(`padding:${padAll}`);
  for (const [key, css] of [
    ['paddingTop', 'padding-top'],
    ['paddingBottom', 'padding-bottom'],
    ['paddingStart', 'padding-inline-start'],
    ['paddingEnd', 'padding-inline-end'],
  ] as const) {
    const v = length(node[key], FLEX_SCALES.spacing);
    if (v) styles.push(`${css}:${v}`);
  }

  const justify = ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'];
  if (typeof node.justifyContent === 'string' && justify.includes(node.justifyContent)) styles.push(`justify-content:${node.justifyContent}`);
  if (typeof node.alignItems === 'string' && ['flex-start', 'center', 'flex-end'].includes(node.alignItems)) styles.push(`align-items:${node.alignItems}`);
  if (blockPadding !== undefined) styles.push('flex:1 1 auto');

  const contents = Array.isArray(node.contents) ? node.contents : [];
  const children = contents.map((child, index) => renderComponent(child, { parent: layout, index, spacing: node.spacing })).join('');
  const { cls, attrs } = actionAttrs(node.action);
  return `<div class="ldx-box ldx-${layout}${cls}"${attrs}${styleAttr(styles)}>${children}</div>`;
}

function textStyles(node: Json, defaultSize = 'md'): string[] {
  const styles: string[] = [];
  const size = length(node.size ?? defaultSize, FLEX_SCALES.text, false) ?? '16px';
  styles.push(`font-size:${size}`);
  const c = color(node.color);
  if (c) styles.push(`color:${c}`);
  if (node.weight === 'bold') styles.push('font-weight:700');
  if (node.style === 'italic') styles.push('font-style:italic');
  if (node.decoration === 'underline' || node.decoration === 'line-through') styles.push(`text-decoration:${node.decoration}`);
  return styles;
}

function renderText(node: Json, ctx: ItemContext): string {
  const styles = itemStyles(node, ctx, { gravity: true });
  styles.push(...textStyles(node));
  if (!color(node.color)) styles.push(`color:${DEFAULT_TEXT_COLOR}`);
  const align = node.align === 'center' ? 'center' : node.align === 'end' ? 'end' : node.align === 'start' ? 'start' : undefined;
  if (align) styles.push(`text-align:${align}`);
  const lineSpacing = length(node.lineSpacing, undefined, false);
  if (lineSpacing) styles.push(`line-height:calc(1.4em + ${lineSpacing})`);

  if (node.wrap === true) {
    styles.push('white-space:pre-wrap');
    if (typeof node.maxLines === 'number' && node.maxLines > 0) {
      styles.push('display:-webkit-box', '-webkit-box-orient:vertical', `-webkit-line-clamp:${Math.floor(node.maxLines)}`, 'overflow:hidden');
    }
  } else {
    styles.push('white-space:nowrap', 'overflow:hidden', 'text-overflow:ellipsis');
  }

  const spans = Array.isArray(node.contents) && node.contents.length > 0 ? node.contents : null;
  const inner = spans
    ? spans
        .map((s) => (isObject(s) ? `<span${styleAttr(textStyles(s, typeof node.size === 'string' ? node.size : 'md'))}>${escapeHtml(s.text ?? '')}</span>` : ''))
        .join('')
    : escapeHtml(node.text ?? '');
  const { cls, attrs } = actionAttrs(node.action);
  const empty = !spans && (typeof node.text !== 'string' || node.text.length === 0) ? ' ldx-empty' : '';
  return `<div class="ldx-text${cls}${empty}"${attrs}${styleAttr(styles)}>${inner}</div>`;
}

function renderButton(node: Json, ctx: ItemContext): string {
  const styles = itemStyles(node, ctx, { gravity: true });
  const style = node.style === 'primary' || node.style === 'secondary' ? node.style : 'link';
  const custom = color(node.color);
  styles.push(`height:${node.height === 'sm' ? 40 : 52}px`);
  if (style === 'primary') styles.push(`background-color:${custom ?? PRIMARY_BUTTON}`, 'color:#FFFFFF');
  else if (style === 'secondary') styles.push(`background-color:${custom ?? SECONDARY_BUTTON}`, 'color:#111111');
  else styles.push(`color:${custom ?? LINK_BUTTON}`);
  const label = isObject(node.action) && typeof node.action.label === 'string' ? node.action.label : '';
  const { cls, attrs } = actionAttrs(node.action);
  return `<div class="ldx-btn ldx-btn-${style}${cls}"${attrs}${styleAttr(styles)}><span>${escapeHtml(label)}</span></div>`;
}

function imageWidth(size: unknown): string {
  if (size === 'full') return '100%';
  return length(size ?? 'md', FLEX_SCALES.image) ?? '100px';
}

function renderImage(node: Json, ctx: ItemContext, hero = false): string {
  const outer = itemStyles(node, ctx, { gravity: true });
  const row = ctx.parent !== 'vertical';
  const align = node.align === 'start' ? 'flex-start' : node.align === 'end' ? 'flex-end' : 'center';
  outer.push('display:flex', `justify-content:${align}`);
  if (row) {
    const g = node.gravity === 'center' ? 'center' : node.gravity === 'bottom' ? 'flex-end' : 'flex-start';
    outer.push(`align-items:${g}`);
  }
  const [w, h] = ratio(node.aspectRatio);
  const inner = [`width:${hero && node.size === undefined ? '100%' : imageWidth(node.size)}`, `aspect-ratio:${w} / ${h}`];
  const bg = color(node.backgroundColor);
  if (bg) inner.push(`background-color:${bg}`);
  const src = httpsUrl(node.url);
  const fit = node.aspectMode === 'cover' ? 'cover' : 'contain';
  const img = src
    ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer"${styleAttr([`object-fit:${fit}`])}>`
    : '<div class="ldx-img-missing">image</div>';
  const { cls, attrs } = actionAttrs(node.action);
  return `<div class="ldx-item"${styleAttr(outer)}><div class="ldx-img${cls}"${attrs}${styleAttr(inner)}>${img}</div></div>`;
}

function renderIcon(node: Json, ctx: ItemContext): string {
  const styles = itemStyles({ ...node, flex: 0 }, ctx);
  const size = Number.parseFloat(length(node.size ?? 'md', FLEX_SCALES.text, false) ?? '16px');
  const [w, h] = ratio(node.aspectRatio);
  const src = httpsUrl(node.url);
  const dims = [`height:${size}px`, `width:${Math.round((size * w) / h)}px`];
  return src
    ? `<img class="ldx-icon" src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer"${styleAttr([...styles, ...dims])}>`
    : `<span class="ldx-icon ldx-img-missing"${styleAttr([...styles, ...dims])}></span>`;
}

function renderSeparator(node: Json, ctx: ItemContext): string {
  const styles = itemStyles({ ...node, flex: 0 }, ctx);
  const c = color(node.color) ?? DEFAULT_SEPARATOR_COLOR;
  styles.push('align-self:stretch', ctx.parent === 'vertical' ? `border-top:1px solid ${c}` : `border-inline-start:1px solid ${c}`);
  return `<div class="ldx-sep"${styleAttr(styles)}></div>`;
}

function renderVideo(node: Json, ctx: ItemContext): string {
  const [w, h] = ratio(node.aspectRatio);
  const src = httpsUrl(node.previewUrl);
  const { cls, attrs } = actionAttrs(node.action);
  const styles = [...itemStyles(node, ctx), `aspect-ratio:${w} / ${h}`];
  const img = src ? `<img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">` : '';
  return `<div class="ldx-video${cls}"${attrs}${styleAttr(styles)}>${img}<span class="ldx-play"></span></div>`;
}

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

const BLOCK_PADDING: Record<string, string> = { header: '20px', body: '20px', footer: '10px' };

function renderBubble(node: unknown): string {
  if (!isObject(node) || node.type !== 'bubble') return invalid('invalid bubble');
  const width = FLEX_SCALES.bubble[String(node.size ?? 'mega')] ?? FLEX_SCALES.bubble.mega;
  const blockStyles = isObject(node.styles) ? node.styles : {};
  const blocks: string[] = [];

  for (const name of ['header', 'hero', 'body', 'footer'] as const) {
    const block = node[name];
    if (!isObject(block)) continue;
    const style = isObject(blockStyles[name]) ? (blockStyles[name] as Json) : {};
    const styles: string[] = [];
    const bg = color(style.backgroundColor);
    if (bg) styles.push(`background-color:${bg}`);
    if (style.separator === true && blocks.length > 0) {
      styles.push(`border-top:1px solid ${color(style.separatorColor) ?? DEFAULT_SEPARATOR_COLOR}`);
    }
    const ctx: ItemContext = { parent: 'vertical', index: 0, spacing: undefined };
    let inner: string;
    if (name === 'hero') {
      inner = block.type === 'image' ? renderImage(block, ctx, true) : block.type === 'video' ? renderVideo(block, ctx) : block.type === 'box' ? renderBox(block, null, '0px') : invalid('invalid hero');
    } else {
      inner = block.type === 'box' ? renderBox(block, null, BLOCK_PADDING[name]) : invalid(`invalid ${name}`);
    }
    blocks.push(`<div class="ldx-block ldx-${name}"${styleAttr(styles)}>${inner}</div>`);
  }

  const { cls, attrs } = actionAttrs(node.action);
  const dir = node.direction === 'rtl' ? ' dir="rtl"' : '';
  return `<div class="ldx-bubble${cls}"${dir}${attrs}${styleAttr([`width:${width}px`])}>${blocks.join('')}</div>`;
}

function renderContainer(node: unknown): string {
  if (isObject(node) && node.type === 'carousel') {
    const bubbles = Array.isArray(node.contents) ? node.contents : [];
    return `<div class="ldx-carousel">${bubbles.map(renderBubble).join('')}</div>`;
  }
  return renderBubble(node);
}

/**
 * Render a Flex Message, bubble or carousel to an HTML string.
 * Include `FLEX_PREVIEW_CSS` once on the page (or use `renderFlexDocument`).
 */
export function renderFlexHtml(input: unknown): string {
  const container = isObject(input) && input.type === 'flex' ? input.contents : input;
  return `<div class="ldx-root">${renderContainer(container)}</div>`;
}

/** Render a list of messages (flex, text, image, sticker) as a chat-like transcript. */
export function renderChatHtml(messages: unknown[], options: { avatar?: string } = {}): string {
  const avatar = escapeHtml(options.avatar ?? 'OA');
  const rows = messages.map((m) => {
    let content: string;
    if (!isObject(m)) content = invalid('invalid message');
    else if (m.type === 'flex') content = renderContainer(m.contents);
    else if (m.type === 'bubble' || m.type === 'carousel') content = renderContainer(m);
    else if (m.type === 'text') content = `<div class="ldx-textmsg">${escapeHtml(m.text ?? '')}</div>`;
    else if (m.type === 'image') {
      const src = httpsUrl(m.previewImageUrl) ?? httpsUrl(m.originalContentUrl);
      content = src ? `<img class="ldx-imagemsg" src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">` : invalid('image');
    } else if (m.type === 'sticker') {
      content = `<div class="ldx-sticker">Sticker<br><small>${escapeHtml(m.packageId)}/${escapeHtml(m.stickerId)}</small></div>`;
    } else content = invalid(`unsupported message "${String(m.type)}"`);
    return `<div class="ldx-row"><div class="ldx-avatar">${avatar}</div><div class="ldx-msg">${content}</div></div>`;
  });
  return `<div class="ldx-root ldx-chat">${rows.join('')}</div>`;
}

/** Base stylesheet for rendered previews. Scoped to `.ldx-root`. */
export const FLEX_PREVIEW_CSS = `
.ldx-root{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI","Noto Sans Thai","Hiragino Sans","Noto Sans JP",Roboto,sans-serif;color:#111;line-height:1.4;-webkit-font-smoothing:antialiased;text-align:start}
.ldx-root *,.ldx-root *::before,.ldx-root *::after{box-sizing:border-box}
.ldx-bubble{background:#fff;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;max-width:100%;flex:0 0 auto;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.ldx-block{display:flex;flex-direction:column;min-width:0}
.ldx-body{flex:1 1 auto}
.ldx-box{display:flex;min-width:0;min-height:0;position:relative}
.ldx-text{min-width:0;overflow-wrap:anywhere}
.ldx-empty{outline:1px dashed #E5484D;min-height:1.4em}
.ldx-btn{display:flex;align-items:center;justify-content:center;border-radius:8px;padding:0 12px;font-size:16px;min-width:0;text-align:center}
.ldx-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ldx-item{min-width:0}
.ldx-img{display:block;max-width:100%;overflow:hidden;position:relative}
.ldx-img img{display:block;width:100%;height:100%}
.ldx-img-missing{display:flex;align-items:center;justify-content:center;width:100%;height:100%;background:repeating-linear-gradient(45deg,#eceef1,#eceef1 6px,#e2e5e9 6px,#e2e5e9 12px);color:#8a9099;font-size:11px}
.ldx-icon{display:inline-block;flex:0 0 auto;object-fit:contain}
.ldx-video{position:relative;width:100%;background:#000;overflow:hidden}
.ldx-video img{width:100%;height:100%;object-fit:cover;display:block;opacity:.85}
.ldx-play{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(0,0,0,.55)}
.ldx-play::after{content:"";position:absolute;left:19px;top:14px;border-style:solid;border-width:10px 0 10px 16px;border-color:transparent transparent transparent #fff}
.ldx-carousel{display:flex;gap:8px;align-items:stretch;overflow-x:auto;padding:2px 2px 8px;scroll-snap-type:x mandatory}
.ldx-carousel>.ldx-bubble{scroll-snap-align:start}
.ldx-action{cursor:pointer}
.ldx-action:hover{filter:brightness(.96)}
.ldx-action:focus-visible{outline:2px solid #06C755;outline-offset:1px}
.ldx-invalid{border:1px dashed #E5484D;color:#E5484D;font-size:11px;padding:4px 6px;border-radius:4px;background:#fff5f5}
.ldx-chat{background:#8CABD9;padding:16px 12px;display:flex;flex-direction:column;gap:14px}
.ldx-row{display:flex;gap:8px;align-items:flex-start;min-width:0}
.ldx-avatar{width:36px;height:36px;border-radius:50%;background:#0B1F17;color:#6EE7B7;flex:0 0 auto;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
.ldx-msg{min-width:0;flex:1 1 auto;display:flex}
.ldx-textmsg{background:#fff;border-radius:18px;padding:8px 13px;font-size:15px;white-space:pre-wrap;max-width:260px;overflow-wrap:anywhere}
.ldx-imagemsg{max-width:220px;border-radius:12px;display:block}
.ldx-sticker{width:120px;height:120px;border-radius:12px;background:rgba(255,255,255,.6);display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:13px;color:#555;text-align:center}
`.trim();

/** A complete, standalone HTML document previewing a message (used by the CLI). */
export function renderFlexDocument(input: unknown, options: { title?: string; header?: string } = {}): string {
  const messages = Array.isArray(input) ? input : [input];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(options.title ?? 'Flex preview')} · line-dx</title>
<style>
body{margin:0;background:#E9EEF5;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.page{max-width:560px;margin:0 auto;min-height:100vh;display:flex;flex-direction:column}
.bar{background:#0B1F17;color:#E7FFF4;padding:12px 16px;font-size:14px}
.bar b{color:#6EE7B7}
.ldx-chat{flex:1}
${FLEX_PREVIEW_CSS}
</style>
</head>
<body>
<div class="page">
<div class="bar"><b>line-dx</b> · ${escapeHtml(options.title ?? 'Flex preview')}${options.header ?? ''}</div>
${renderChatHtml(messages)}
</div>
<script>
document.addEventListener('click',function(e){var el=e.target.closest&&e.target.closest('[data-ldx-action]');if(el){alert(el.getAttribute('title'));}});
</script>
</body>
</html>
`;
}

/**
 * Browser helper: call `handler` when a rendered element with an action is
 * clicked (or activated with Enter / Space). Returns an unsubscribe function.
 */
export function bindFlexActions(root: Element, handler: (action: Json, element: Element) => void): () => void {
  const find = (target: EventTarget | null): Element | null =>
    target && typeof (target as Element).closest === 'function' ? (target as Element).closest('[data-ldx-action]') : null;
  const fire = (el: Element | null) => {
    if (!el) return;
    try {
      handler(JSON.parse(el.getAttribute('data-ldx-action') ?? '{}') as Json, el);
    } catch {
      /* ignore malformed */
    }
  };
  const onClick = (e: Event) => fire(find(e.target));
  const onKey = (e: Event) => {
    const key = (e as KeyboardEvent).key;
    if (key === 'Enter' || key === ' ') {
      const el = find(e.target);
      if (el) {
        e.preventDefault();
        fire(el);
      }
    }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
  };
}
