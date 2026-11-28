import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getStudioFields, prepareFlexSend, setStudioField } from '../src/studio/index';

const receipt = JSON.parse(readFileSync(new URL('../examples/receipt.json', import.meta.url), 'utf8'));
const products = JSON.parse(readFileSync(new URL('../examples/products.json', import.meta.url), 'utf8'));
const bubble = { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'Hi' }] } };

describe('getStudioFields', () => {
  it('extracts editable text with human-readable sections', () => {
    const fields = getStudioFields(receipt);
    expect(fields[0]).toMatchObject({ label: 'ข้อความแจ้งเตือน', jsonPath: '$.altText', value: 'Your receipt from Brown Cafe' });
    const cafe = fields.find((f) => f.value === 'Brown Cafe')!;
    expect(cafe.label).toBe('ข้อความ');
    expect(cafe.section).toBe('เนื้อหา');
    expect(cafe.multiline).toBe(true);
  });

  it('names carousel cards and button fields', () => {
    const fields = getStudioFields(products);
    expect(fields.some((f) => f.section.startsWith('การ์ด 2'))).toBe(true);
    const button = fields.find((f) => f.label === 'ชื่อปุ่ม');
    expect(button?.section).toContain('ปุ่ม');
  });

  it('skips prototype-polluting keys from untrusted JSON', () => {
    const evil = JSON.parse('{"type":"bubble","__proto__":{"type":"text","text":"x"},"body":{"type":"box","layout":"vertical","contents":[]}}');
    expect(getStudioFields(evil).some((f) => f.path.includes('__proto__'))).toBe(false);
    expect(({} as Record<string, unknown>).text).toBeUndefined();
  });

  it('caps the number of fields for huge payloads', () => {
    const big = { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: Array.from({ length: 200 }, (_, i) => ({ type: 'text', text: 't' + i })) } };
    expect(getStudioFields(big)).toHaveLength(80);
  });
});

describe('setStudioField', () => {
  it('updates one existing string immutably', () => {
    const [field] = getStudioFields(bubble);
    const next = setStudioField(bubble, field!.path, 'Hello') as typeof bubble;
    expect(next.body.contents[0]!.text).toBe('Hello');
    expect(bubble.body.contents[0]!.text).toBe('Hi');
  });

  it('rejects new keys, non-strings and prototype paths', () => {
    expect(() => setStudioField(bubble, ['body', 'nope'], 'x')).toThrow();
    expect(() => setStudioField(bubble, ['body', 'contents'], 'x')).toThrow();
    expect(() => setStudioField(bubble, ['__proto__', 'polluted'], 'x')).toThrow();
    expect(() => setStudioField(bubble, ['constructor', 'prototype', 'x'], 'x')).toThrow();
    expect(() => setStudioField(bubble, [], 'x')).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('prepareFlexSend', () => {
  it('wraps a bare bubble or carousel as a Flex Message', () => {
    const result = prepareFlexSend(bubble, 'Alt');
    expect(result.valid).toBe(true);
    expect(result.messages).toEqual([{ type: 'flex', altText: 'Alt', contents: bubble }]);
    expect(prepareFlexSend(products.contents ?? products).valid).toBe(true);
  });

  it('accepts a Flex Message, an array and a messages envelope', () => {
    expect(prepareFlexSend(receipt).messages).toHaveLength(1);
    expect(prepareFlexSend([receipt, receipt]).messages).toHaveLength(2);
    expect(prepareFlexSend({ messages: [receipt] }).messages).toHaveLength(1);
  });

  it('never carries recipient or other API body fields from user JSON', () => {
    const result = prepareFlexSend({ to: 'Uattacker', notificationDisabled: true, messages: [receipt] });
    expect(result.messages).toEqual([receipt]);
    expect(JSON.stringify(result)).not.toContain('Uattacker');
  });

  it('rejects non-Flex messages, invalid Flex and too many messages', () => {
    expect(prepareFlexSend([{ type: 'text', text: 'hi' }]).valid).toBe(false);
    const broken = prepareFlexSend({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: '' }] } });
    expect(broken.valid).toBe(false);
    expect(broken.messages).toEqual([]);
    expect(prepareFlexSend(Array(6).fill(receipt)).valid).toBe(false);
    expect(prepareFlexSend(null).valid).toBe(false);
  });
});
