/**
 * Render a human-readable tree preview of a message, for console logging.
 */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function truncate(value: string, max = 60): string {
  const single = value.replace(/\s+/g, ' ');
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

function describeAction(action: unknown): string {
  if (!isObject(action)) return '';
  const label = typeof action.label === 'string' ? ` "${truncate(action.label, 30)}"` : '';
  switch (action.type) {
    case 'uri':
      return `[uri${label}] → ${String(action.uri)}`;
    case 'message':
      return `[message${label}] → "${truncate(String(action.text), 40)}"`;
    case 'postback':
      return `[postback${label}] data=${String(action.data)}`;
    case 'datetimepicker':
      return `[datetimepicker${label}] mode=${String(action.mode)}`;
    default:
      return `[${String(action.type)}${label}]`;
  }
}

function renderNode(node: unknown, indent: string, lines: string[], label = ''): void {
  const prefix = `${indent}${label ? `${label}: ` : ''}`;
  if (!isObject(node)) {
    lines.push(`${prefix}<invalid ${node === null ? 'null' : typeof node}>`);
    return;
  }
  const child = `${indent}  `;
  switch (node.type) {
    case 'bubble': {
      lines.push(`${prefix}bubble${node.size ? ` (${String(node.size)})` : ''}`);
      for (const block of ['header', 'hero', 'body', 'footer']) {
        if (node[block] !== undefined) renderNode(node[block], child, lines, block);
      }
      if (node.action) lines.push(`${child}action: ${describeAction(node.action)}`);
      break;
    }
    case 'carousel': {
      const contents = Array.isArray(node.contents) ? node.contents : [];
      lines.push(`${prefix}carousel (${contents.length} bubble${contents.length === 1 ? '' : 's'})`);
      contents.forEach((b, i) => renderNode(b, child, lines, `[${i}]`));
      break;
    }
    case 'box': {
      const contents = Array.isArray(node.contents) ? node.contents : [];
      const action = node.action ? ` ${describeAction(node.action)}` : '';
      lines.push(`${prefix}box ${String(node.layout)}${action}`);
      contents.forEach((c) => renderNode(c, child, lines));
      break;
    }
    case 'text': {
      const value = Array.isArray(node.contents) && node.contents.length > 0
        ? node.contents.map((s) => (isObject(s) ? String(s.text ?? '') : '')).join('')
        : String(node.text ?? '');
      const style = [node.weight === 'bold' ? 'bold' : '', node.size ? String(node.size) : ''].filter(Boolean).join(', ');
      lines.push(`${prefix}text "${truncate(value)}"${style ? ` (${style})` : ''}`);
      break;
    }
    case 'button':
      lines.push(`${prefix}button${node.style ? ` (${String(node.style)})` : ''} ${describeAction(node.action)}`);
      break;
    case 'image':
      lines.push(`${prefix}image ${String(node.url)}`);
      break;
    case 'icon':
      lines.push(`${prefix}icon ${String(node.url)}`);
      break;
    case 'video':
      lines.push(`${prefix}video ${String(node.url)}`);
      break;
    case 'separator':
      lines.push(`${prefix}────────`);
      break;
    case 'filler':
      lines.push(`${prefix}filler`);
      break;
    default:
      lines.push(`${prefix}${String(node.type)}`);
  }
}

/** Render one message (flex, text, image, sticker) as a multi-line preview string. */
export function renderMessagePreview(message: unknown, indent = ''): string {
  const lines: string[] = [];
  if (!isObject(message)) {
    lines.push(`${indent}<invalid message>`);
  } else if (message.type === 'flex') {
    lines.push(`${indent}flex  altText="${truncate(String(message.altText ?? ''))}"`);
    renderNode(message.contents, `${indent}  `, lines);
  } else if (message.type === 'text') {
    lines.push(`${indent}text  "${truncate(String(message.text ?? ''), 80)}"`);
  } else if (message.type === 'image') {
    lines.push(`${indent}image ${String(message.originalContentUrl)}`);
  } else if (message.type === 'sticker') {
    lines.push(`${indent}sticker package=${String(message.packageId)} sticker=${String(message.stickerId)}`);
  } else if (message.type === 'bubble' || message.type === 'carousel') {
    renderNode(message, indent, lines);
  } else {
    lines.push(`${indent}${String(message.type)}`);
  }
  return lines.join('\n');
}
