import type { FlexMessage } from '../flex/types';
import { validateMessages, type MessagesValidationResult } from '../liff/messages';

export type StudioPath = Array<string | number>;
export interface StudioField {
  path: StudioPath;
  jsonPath: string;
  label: string;
  /** Human-readable location, e.g. "การ์ด 2 · เนื้อหา". */
  section: string;
  value: string;
  multiline: boolean;
}
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const BLOCKS: Record<string, string> = { header: 'ส่วนหัว', hero: 'รูปหลัก', body: 'เนื้อหา', footer: 'ส่วนท้าย' };

function sectionOf(root: unknown, path: StudioPath): string {
  const parts: string[] = [];
  let node: unknown = root;
  for (let i = 0; i < path.length; i++) {
    const key = path[i]!;
    if (Array.isArray(node) && typeof key === 'number' && i === 0) parts.push('ข้อความ ' + (key + 1));
    if (object(node) && node.type === 'carousel' && key === 'contents' && typeof path[i + 1] === 'number') parts.push('การ์ด ' + (Number(path[i + 1]) + 1));
    if (object(node) && node.type === 'bubble' && typeof key === 'string' && BLOCKS[key]) parts.push(BLOCKS[key]!);
    if (object(node) && key === 'action') parts.push('ปุ่ม');
    node = (node as Record<string | number, unknown> | undefined)?.[key];
  }
  return parts.join(' · ') || 'ภาพรวม';
}

/** Extract editable content without treating arbitrary JSON keys as HTML or code. */
export function getStudioFields(payload: unknown): StudioField[] {
  const fields: StudioField[] = [];
  function visit(value: unknown, path: StudioPath, depth: number): void {
    if (depth > 40 || fields.length >= 80) return;
    if (Array.isArray(value)) {
      value.forEach((child, i) => visit(child, [...path, i], depth + 1));
    } else if (object(value)) {
      for (const [key, child] of Object.entries(value)) {
        if (UNSAFE_KEYS.has(key)) continue;
        const next = [...path, key];
        let label = '';
        if (key === 'altText') label = 'ข้อความแจ้งเตือน';
        if (key === 'text' && (value.type === 'text' || value.type === 'span')) label = 'ข้อความ';
        if (key === 'text' && value.type === 'message') label = 'ข้อความที่ส่งเมื่อกดปุ่ม';
        if (key === 'label' && typeof value.type === 'string') label = 'ชื่อปุ่ม';
        if (key === 'uri' && value.type === 'uri') label = 'ลิงก์ปุ่ม';
        if (key === 'url' && ['image', 'icon', 'video'].includes(String(value.type))) label = 'URL รูปหรือวิดีโอ (HTTPS)';
        if (key === 'previewUrl' && value.type === 'video') label = 'รูปตัวอย่างวิดีโอ (HTTPS)';
        if (label && typeof child === 'string' && fields.length < 80) {
          fields.push({
            path: next, jsonPath: '$' + next.map((part) => typeof part === 'number' ? '[' + part + ']' : '.' + part).join(''),
            label, section: sectionOf(payload, next), value: child, multiline: key === 'text' && value.type !== 'message',
          });
        } else visit(child, next, depth + 1);
      }
    }
  }
  visit(payload, [], 0);
  return fields;
}

/** Only update an existing string property; preserve all other payload properties. */
export function setStudioField(payload: unknown, path: StudioPath, value: string): unknown {
  if (!path.length || path.length > 40 || path.some((key) => (typeof key !== 'string' && typeof key !== 'number') || UNSAFE_KEYS.has(String(key)))) {
    throw new Error('Invalid field path');
  }
  const result: unknown = structuredClone(payload);
  let target = result;
  for (const key of path.slice(0, -1)) {
    if ((!object(target) && !Array.isArray(target)) || !Object.hasOwn(target, key)) throw new Error('Missing field');
    target = (target as Record<string | number, unknown>)[key];
  }
  const key = path[path.length - 1]!;
  if ((!object(target) && !Array.isArray(target)) || !Object.hasOwn(target, key) || typeof (target as Record<string | number, unknown>)[key] !== 'string') {
    throw new Error('Field must be an existing string');
  }
  (target as Record<string | number, unknown>)[key] = value;
  return result;
}

/** Wrap bare containers for real delivery; never send arbitrary API body fields. */
export function prepareFlexSend(payload: unknown, altText = 'ข้อความทดสอบจาก line-dx'): MessagesValidationResult & { messages: FlexMessage[] } {
  const input: unknown = object(payload) && 'messages' in payload ? payload.messages : Array.isArray(payload) ? payload : [payload];
  const normalized = Array.isArray(input) ? input.map((item: unknown) =>
    object(item) && ['bubble', 'carousel'].includes(String(item.type)) ? { type: 'flex', altText, contents: item } : item,
  ) : input;
  const result = validateMessages(normalized);
  if (Array.isArray(normalized)) {
    normalized.forEach((item: unknown, i) => {
      if (object(item) && item.type !== 'flex') result.errors.push({
        path: '$[' + i + '].type', code: 'INVALID_TYPE', severity: 'error', message: 'Studio ส่งทดสอบได้เฉพาะ Flex Message',
      });
    });
  }
  return {
    ...result, valid: result.errors.length === 0,
    messages: result.errors.length === 0 ? normalized as FlexMessage[] : [],
  };
}
