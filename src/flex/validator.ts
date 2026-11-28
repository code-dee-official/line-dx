/**
 * Runtime validator for LINE Flex Message payloads.
 *
 * Catches the mistakes that otherwise only surface as an opaque
 * `400 Bad Request` from the Messaging API, and reports the exact JSON path.
 */

export type FlexIssueCode =
  | 'INVALID_PAYLOAD'
  | 'INVALID_TYPE'
  | 'MISSING_FIELD'
  | 'INVALID_VALUE'
  | 'EMPTY_TEXT'
  | 'WHITESPACE_TEXT'
  | 'INVALID_URL_SCHEME'
  | 'PAYLOAD_TOO_LARGE'
  | 'BUBBLE_TOO_LARGE'
  | 'CAROUSEL_EMPTY'
  | 'CAROUSEL_TOO_MANY_BUBBLES'
  | 'ALT_TEXT_TOO_LONG'
  | 'VALUE_TOO_LONG';

export interface FlexValidationIssue {
  /** JSONPath-style location, e.g. `$.contents.contents[3].body.contents[0].text`. */
  path: string;
  code: FlexIssueCode;
  message: string;
  severity: 'error' | 'warning';
}

export interface FlexValidationResult {
  valid: boolean;
  errors: FlexValidationIssue[];
  warnings: FlexValidationIssue[];
  /** UTF-8 byte size of the Flex container JSON. */
  byteSize: number;
}

export interface FlexValidationOptions {
  /** Max UTF-8 bytes of the container JSON. Default: 51200 (50 KB). */
  maxBytes?: number;
  /** Per-bubble size that triggers a warning. Default: 30720 (30 KB). Set to `Infinity` to disable. */
  maxBubbleBytes?: number;
  /** Max bubbles in a carousel. Default: 12. */
  maxCarouselBubbles?: number;
  /** URL prefixes accepted for `uri` actions. Default: `['https://', 'line://', 'tel:']`. */
  allowedUriSchemes?: readonly string[];
  /** URL prefixes accepted for image, icon and video sources. Default: `['https://']`. */
  allowedMediaSchemes?: readonly string[];
}

export const FLEX_LIMITS = {
  maxBytes: 50 * 1024,
  maxBubbleBytes: 30 * 1024,
  maxCarouselBubbles: 12,
  maxAltTextLength: 1500,
  maxPostbackDataLength: 300,
  allowedUriSchemes: ['https://', 'line://', 'tel:'] as readonly string[],
  allowedMediaSchemes: ['https://'] as readonly string[],
} as const;

const BOX_LAYOUTS = new Set(['horizontal', 'vertical', 'baseline']);
const BUBBLE_SIZES = new Set(['nano', 'micro', 'deca', 'hecto', 'kilo', 'mega', 'giga']);
const ACTION_TYPES = new Set([
  'postback',
  'message',
  'uri',
  'datetimepicker',
  'camera',
  'cameraRoll',
  'location',
  'richmenuswitch',
  'clipboard',
]);
const COMPONENT_TYPES = new Set(['box', 'text', 'button', 'image', 'icon', 'separator', 'filler', 'video']);

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

const describe = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** UTF-8 byte length of a value's JSON representation. */
export function getByteSize(value: unknown): number {
  const json = JSON.stringify(value) ?? '';
  return new TextEncoder().encode(json).length;
}

class Context {
  readonly issues: FlexValidationIssue[] = [];

  constructor(readonly opts: Required<FlexValidationOptions>) {}

  error(path: string, code: FlexIssueCode, message: string): void {
    this.issues.push({ path, code, message, severity: 'error' });
  }

  warn(path: string, code: FlexIssueCode, message: string): void {
    this.issues.push({ path, code, message, severity: 'warning' });
  }
}

function checkUrl(ctx: Context, path: string, value: unknown, schemes: readonly string[]): void {
  if (typeof value !== 'string' || value.length === 0) {
    ctx.error(path, 'MISSING_FIELD', 'URL is required and must be a non-empty string.');
    return;
  }
  const lower = value.toLowerCase();
  if (!schemes.some((s) => lower.startsWith(s))) {
    ctx.error(path, 'INVALID_URL_SCHEME', `URL "${value}" must start with one of: ${schemes.join(', ')}.`);
  }
}

function requireString(ctx: Context, path: string, value: unknown, field: string): value is string {
  if (typeof value !== 'string' || value.length === 0) {
    ctx.error(path, 'MISSING_FIELD', `"${field}" is required and must be a non-empty string.`);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function validateAction(ctx: Context, path: string, action: unknown, requireLabel = false): void {
  if (!isObject(action)) {
    ctx.error(path, 'INVALID_TYPE', `Action must be an object, got ${describe(action)}.`);
    return;
  }
  const type = action.type;
  if (typeof type !== 'string' || !ACTION_TYPES.has(type)) {
    ctx.error(`${path}.type`, 'INVALID_TYPE', `Unknown action type "${String(type)}".`);
    return;
  }

  const needsLabel = requireLabel || ['camera', 'cameraRoll', 'location', 'clipboard'].includes(type);
  if (needsLabel) requireString(ctx, `${path}.label`, action.label, 'label');

  switch (type) {
    case 'uri':
      checkUrl(ctx, `${path}.uri`, action.uri, ctx.opts.allowedUriSchemes);
      if (action.altUri !== undefined) {
        if (!isObject(action.altUri)) ctx.error(`${path}.altUri`, 'INVALID_TYPE', '"altUri" must be an object.');
        else checkUrl(ctx, `${path}.altUri.desktop`, action.altUri.desktop, ctx.opts.allowedUriSchemes);
      }
      break;
    case 'message':
      requireString(ctx, `${path}.text`, action.text, 'text');
      break;
    case 'postback':
    case 'datetimepicker':
    case 'richmenuswitch':
      if (requireString(ctx, `${path}.data`, action.data, 'data') && action.data.length > FLEX_LIMITS.maxPostbackDataLength) {
        ctx.error(`${path}.data`, 'VALUE_TOO_LONG', `"data" must be at most ${FLEX_LIMITS.maxPostbackDataLength} characters (got ${action.data.length}).`);
      }
      if (type === 'datetimepicker' && !['date', 'time', 'datetime'].includes(String(action.mode))) {
        ctx.error(`${path}.mode`, 'INVALID_VALUE', '"mode" must be "date", "time" or "datetime".');
      }
      if (type === 'richmenuswitch') requireString(ctx, `${path}.richMenuAliasId`, action.richMenuAliasId, 'richMenuAliasId');
      break;
    case 'clipboard':
      requireString(ctx, `${path}.clipboardText`, action.clipboardText, 'clipboardText');
      break;
  }
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

function validateTextValue(ctx: Context, path: string, value: unknown): void {
  if (typeof value !== 'string') {
    ctx.error(path, 'MISSING_FIELD', `"text" must be a string, got ${describe(value)}.`);
  } else if (value.length === 0) {
    ctx.error(path, 'EMPTY_TEXT', '"text" must not be an empty string (LINE rejects it with 400 Bad Request).');
  } else if (value.trim().length === 0) {
    ctx.warn(path, 'WHITESPACE_TEXT', '"text" contains only whitespace and will render as blank.');
  }
}

function validateComponent(ctx: Context, path: string, node: unknown, where: 'box' | 'hero' = 'box'): void {
  if (!isObject(node)) {
    ctx.error(path, 'INVALID_TYPE', `Component must be an object, got ${describe(node)}.`);
    return;
  }
  const type = node.type;
  if (typeof type !== 'string' || !COMPONENT_TYPES.has(type)) {
    const hint = type === 'span' ? ' Spans are only allowed inside a text component\'s "contents".' : '';
    ctx.error(`${path}.type`, 'INVALID_TYPE', `Unknown component type "${String(type)}".${hint}`);
    return;
  }

  switch (type) {
    case 'box':
      validateBox(ctx, path, node);
      break;
    case 'text': {
      const contents = node.contents;
      if (Array.isArray(contents) && contents.length > 0) {
        contents.forEach((s, i) => validateSpan(ctx, `${path}.contents[${i}]`, s));
      } else {
        validateTextValue(ctx, `${path}.text`, node.text);
      }
      if (node.action !== undefined) validateAction(ctx, `${path}.action`, node.action);
      break;
    }
    case 'button':
      if (node.action === undefined) ctx.error(`${path}.action`, 'MISSING_FIELD', 'Buttons require an "action".');
      else validateAction(ctx, `${path}.action`, node.action, true);
      break;
    case 'image':
      checkUrl(ctx, `${path}.url`, node.url, ctx.opts.allowedMediaSchemes);
      if (node.action !== undefined) validateAction(ctx, `${path}.action`, node.action);
      break;
    case 'icon':
      checkUrl(ctx, `${path}.url`, node.url, ctx.opts.allowedMediaSchemes);
      break;
    case 'video':
      if (where !== 'hero') ctx.error(`${path}.type`, 'INVALID_TYPE', 'Video components are only allowed as a bubble "hero".');
      checkUrl(ctx, `${path}.url`, node.url, ctx.opts.allowedMediaSchemes);
      checkUrl(ctx, `${path}.previewUrl`, node.previewUrl, ctx.opts.allowedMediaSchemes);
      if (node.altContent === undefined) ctx.error(`${path}.altContent`, 'MISSING_FIELD', 'Videos require "altContent".');
      else validateComponent(ctx, `${path}.altContent`, node.altContent);
      if (node.action !== undefined) validateAction(ctx, `${path}.action`, node.action);
      break;
  }
}

function validateSpan(ctx: Context, path: string, node: unknown): void {
  if (!isObject(node) || node.type !== 'span') {
    ctx.error(`${path}.type`, 'INVALID_TYPE', 'Text "contents" may only contain span components.');
    return;
  }
  validateTextValue(ctx, `${path}.text`, node.text);
}

function validateBox(ctx: Context, path: string, node: Json): void {
  if (typeof node.layout !== 'string' || !BOX_LAYOUTS.has(node.layout)) {
    ctx.error(`${path}.layout`, 'INVALID_VALUE', `Box "layout" must be "horizontal", "vertical" or "baseline", got ${JSON.stringify(node.layout)}.`);
  }
  if (!Array.isArray(node.contents)) {
    ctx.error(`${path}.contents`, 'MISSING_FIELD', 'Box "contents" must be an array.');
  } else {
    node.contents.forEach((child, i) => validateComponent(ctx, `${path}.contents[${i}]`, child));
  }
  if (node.action !== undefined) validateAction(ctx, `${path}.action`, node.action);
}

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

function validateBubble(ctx: Context, path: string, node: unknown): void {
  if (!isObject(node) || node.type !== 'bubble') {
    ctx.error(`${path}.type`, 'INVALID_TYPE', `Expected a bubble, got ${isObject(node) ? `"${String(node.type)}"` : describe(node)}.`);
    return;
  }
  if (node.size !== undefined && !BUBBLE_SIZES.has(String(node.size))) {
    ctx.error(`${path}.size`, 'INVALID_VALUE', `Invalid bubble size "${String(node.size)}".`);
  }
  for (const block of ['header', 'body', 'footer'] as const) {
    const value = node[block];
    if (value === undefined) continue;
    if (!isObject(value) || value.type !== 'box') {
      ctx.error(`${path}.${block}`, 'INVALID_TYPE', `Bubble "${block}" must be a box component.`);
    } else {
      validateBox(ctx, `${path}.${block}`, value);
    }
  }
  if (node.hero !== undefined) {
    const t = isObject(node.hero) ? node.hero.type : undefined;
    if (t !== 'box' && t !== 'image' && t !== 'video') {
      ctx.error(`${path}.hero`, 'INVALID_TYPE', 'Bubble "hero" must be a box, image or video component.');
    } else {
      validateComponent(ctx, `${path}.hero`, node.hero, 'hero');
    }
  }
  if (node.action !== undefined) validateAction(ctx, `${path}.action`, node.action);

  const size = getByteSize(node);
  if (size > ctx.opts.maxBubbleBytes) {
    ctx.warn(path, 'BUBBLE_TOO_LARGE', `Bubble is ${formatBytes(size)}, above the recommended ${formatBytes(ctx.opts.maxBubbleBytes)} per bubble.`);
  }
}

function validateContainer(ctx: Context, path: string, node: unknown): void {
  if (!isObject(node)) {
    ctx.error(path, 'INVALID_TYPE', `Flex container must be an object, got ${describe(node)}.`);
    return;
  }
  if (node.type === 'bubble') {
    validateBubble(ctx, path, node);
  } else if (node.type === 'carousel') {
    const contents = node.contents;
    if (!Array.isArray(contents)) {
      ctx.error(`${path}.contents`, 'MISSING_FIELD', 'Carousel "contents" must be an array of bubbles.');
      return;
    }
    if (contents.length === 0) ctx.error(`${path}.contents`, 'CAROUSEL_EMPTY', 'Carousel must contain at least 1 bubble.');
    if (contents.length > ctx.opts.maxCarouselBubbles) {
      ctx.error(
        `${path}.contents`,
        'CAROUSEL_TOO_MANY_BUBBLES',
        `Carousel has ${contents.length} bubbles; the maximum is ${ctx.opts.maxCarouselBubbles}.`,
      );
    }
    contents.forEach((b, i) => validateBubble(ctx, `${path}.contents[${i}]`, b));
  } else {
    ctx.error(`${path}.type`, 'INVALID_TYPE', `Flex container type must be "bubble" or "carousel", got "${String(node.type)}".`);
  }
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(2)} KB`;
}

/**
 * Validate a Flex Message (`{ type: 'flex', altText, contents }`) or a bare
 * Flex container (`bubble` / `carousel`).
 *
 * @example
 * const result = validateFlexPayload(message);
 * if (!result.valid) console.table(result.errors);
 */
export function validateFlexPayload(payload: unknown, options: FlexValidationOptions = {}): FlexValidationResult {
  const ctx = new Context({
    maxBytes: options.maxBytes ?? FLEX_LIMITS.maxBytes,
    maxBubbleBytes: options.maxBubbleBytes ?? FLEX_LIMITS.maxBubbleBytes,
    maxCarouselBubbles: options.maxCarouselBubbles ?? FLEX_LIMITS.maxCarouselBubbles,
    allowedUriSchemes: options.allowedUriSchemes ?? FLEX_LIMITS.allowedUriSchemes,
    allowedMediaSchemes: options.allowedMediaSchemes ?? FLEX_LIMITS.allowedMediaSchemes,
  });

  let byteSize = 0;

  if (!isObject(payload)) {
    ctx.error('$', 'INVALID_PAYLOAD', `Payload must be an object, got ${describe(payload)}.`);
    return finalize(ctx, byteSize);
  }

  let containerPath = '$';
  let container: unknown = payload;

  if (payload.type === 'flex') {
    containerPath = '$.contents';
    container = payload.contents;
    const alt = payload.altText;
    if (typeof alt !== 'string' || alt.trim().length === 0) {
      ctx.error('$.altText', 'MISSING_FIELD', '"altText" is required and must be a non-empty string.');
    } else if ([...alt].length > FLEX_LIMITS.maxAltTextLength) {
      ctx.error('$.altText', 'ALT_TEXT_TOO_LONG', `"altText" must be at most ${FLEX_LIMITS.maxAltTextLength} characters (got ${[...alt].length}).`);
    }
    if (isObject(payload.quickReply) && Array.isArray(payload.quickReply.items)) {
      payload.quickReply.items.forEach((item, i) => {
        const p = `$.quickReply.items[${i}]`;
        if (!isObject(item)) return ctx.error(p, 'INVALID_TYPE', 'Quick reply item must be an object.');
        if (item.imageUrl !== undefined) checkUrl(ctx, `${p}.imageUrl`, item.imageUrl, ctx.opts.allowedMediaSchemes);
        validateAction(ctx, `${p}.action`, item.action, true);
      });
    }
  }

  try {
    byteSize = getByteSize(container);
  } catch {
    ctx.error(containerPath, 'INVALID_PAYLOAD', 'Payload is not JSON-serializable (circular reference or BigInt?).');
    return finalize(ctx, byteSize);
  }

  if (byteSize > ctx.opts.maxBytes) {
    ctx.error(containerPath, 'PAYLOAD_TOO_LARGE', `Flex container is ${formatBytes(byteSize)}; the maximum is ${formatBytes(ctx.opts.maxBytes)}.`);
  }

  validateContainer(ctx, containerPath, container);
  return finalize(ctx, byteSize);
}

function finalize(ctx: Context, byteSize: number): FlexValidationResult {
  const errors = ctx.issues.filter((i) => i.severity === 'error');
  const warnings = ctx.issues.filter((i) => i.severity === 'warning');
  return { valid: errors.length === 0, errors, warnings, byteSize };
}

/** Type guard: does this value look like a Flex Message? */
export function isFlexMessage(value: unknown): value is { type: 'flex'; altText: string; contents: unknown } {
  return isObject(value) && value.type === 'flex';
}
