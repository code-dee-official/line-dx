import { validateFlexPayload, type FlexValidationIssue, type FlexValidationOptions } from '../flex/validator';
import { renderMessagePreview } from '../flex/preview';
import type { LineDxLogger } from './types';

export const MAX_MESSAGES_PER_CALL = 5;
export const MAX_TEXT_MESSAGE_LENGTH = 5000;

export interface MessagesValidationResult {
  valid: boolean;
  errors: FlexValidationIssue[];
  warnings: FlexValidationIssue[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validate an array of messages as accepted by `liff.sendMessages()` /
 * `liff.shareTargetPicker()`. Paths are prefixed with the message index,
 * e.g. `$[1].contents.body.contents[0].text`.
 */
export function validateMessages(messages: unknown, options?: FlexValidationOptions): MessagesValidationResult {
  const errors: FlexValidationIssue[] = [];
  const warnings: FlexValidationIssue[] = [];
  const err = (path: string, code: FlexValidationIssue['code'], message: string) =>
    errors.push({ path, code, message, severity: 'error' });

  if (!Array.isArray(messages)) {
    err('$', 'INVALID_PAYLOAD', 'Messages must be an array.');
    return { valid: false, errors, warnings };
  }
  if (messages.length === 0) err('$', 'INVALID_VALUE', 'At least 1 message is required.');
  if (messages.length > MAX_MESSAGES_PER_CALL) {
    err('$', 'INVALID_VALUE', `At most ${MAX_MESSAGES_PER_CALL} messages can be sent at once (got ${messages.length}).`);
  }

  messages.forEach((message, i) => {
    const base = `$[${i}]`;
    if (!isObject(message)) {
      err(base, 'INVALID_TYPE', 'Message must be an object.');
      return;
    }
    switch (message.type) {
      case 'flex': {
        const result = validateFlexPayload(message, options);
        const rebase = (issue: FlexValidationIssue): FlexValidationIssue => ({ ...issue, path: base + issue.path.slice(1) });
        errors.push(...result.errors.map(rebase));
        warnings.push(...result.warnings.map(rebase));
        break;
      }
      case 'text':
        if (typeof message.text !== 'string' || message.text.length === 0) {
          err(`${base}.text`, 'EMPTY_TEXT', 'Text message "text" must be a non-empty string.');
        } else if (message.text.length > MAX_TEXT_MESSAGE_LENGTH) {
          err(`${base}.text`, 'VALUE_TOO_LONG', `Text message must be at most ${MAX_TEXT_MESSAGE_LENGTH} characters.`);
        }
        break;
      case 'image':
        for (const key of ['originalContentUrl', 'previewImageUrl']) {
          const url = message[key];
          if (typeof url !== 'string' || !url.toLowerCase().startsWith('https://')) {
            err(`${base}.${key}`, 'INVALID_URL_SCHEME', `"${key}" must be an https:// URL.`);
          }
        }
        break;
      case 'sticker':
        if (typeof message.packageId !== 'string' || typeof message.stickerId !== 'string') {
          err(base, 'MISSING_FIELD', 'Sticker messages require string "packageId" and "stickerId".');
        }
        break;
      case 'bubble':
      case 'carousel':
        err(`${base}.type`, 'INVALID_TYPE', `Got a bare "${message.type}" container. Wrap it with flexMessage(altText, container) first.`);
        break;
      default:
        err(`${base}.type`, 'INVALID_TYPE', `Unsupported message type "${String(message.type)}".`);
    }
  });

  return { valid: errors.length === 0, errors, warnings };
}

const noop = () => {};

/** Resolve the configured logger (`false` → silent). */
export function resolveLogger(logger: LineDxLogger | false | undefined): LineDxLogger {
  if (logger === false) return { log: noop, warn: noop, error: noop };
  return logger ?? console;
}

export const TAG = '[line-dx]';

/** Format a list of validation issues as a readable block. */
export function formatIssues(issues: FlexValidationIssue[]): string {
  return issues.map((i) => `  ✖ ${i.path}  ${i.message}  (${i.code})`).join('\n');
}

/** Format a list of messages as a readable preview block. */
export function formatMessagesPreview(messages: unknown[]): string {
  return messages
    .map((m, i) => {
      const body = renderMessagePreview(m, '     ');
      return `  #${i} ${body.trimStart()}`;
    })
    .join('\n');
}
