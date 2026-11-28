import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runCli, type CliIO } from '../src/cli/run';

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8');

function fakeIO(files: Record<string, string> = {}, stdin = '') {
  const out: string[] = [];
  const err: string[] = [];
  const written: Record<string, string> = {};
  const opened: string[] = [];
  const io: CliIO = {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    readFile: async (p) => {
      if (!(p in files)) throw new Error(`ENOENT: ${p}`);
      return files[p]!;
    },
    writeFile: async (p, c) => {
      written[p] = c;
    },
    readStdin: async () => stdin,
    open: (p) => opened.push(p),
    color: false,
  };
  return { io, out: () => out.join(''), err: () => err.join(''), written, opened };
}

describe('line-dx validate', () => {
  it('passes valid files with exit code 0', async () => {
    const t = fakeIO({ 'receipt.json': example('receipt'), 'products.json': example('products') });
    expect(await runCli(['validate', 'receipt.json', 'products.json'], t.io)).toBe(0);
    expect(t.out()).toContain('✔ receipt.json');
    expect(t.out()).toContain('2 files · all valid · 0 errors · 0 warnings');
  });

  it('reports errors with file:line:column and exit code 1', async () => {
    const t = fakeIO({ 'broken.json': example('broken') });
    expect(await runCli(['validate', 'broken.json'], t.io)).toBe(1);
    const out = t.out();
    expect(out).toContain('✖ broken.json');
    expect(out).toContain('$.contents.body.contents[1].text  broken.json:12:27');
    expect(out).toContain('(EMPTY_TEXT)');
    expect(out).toContain('1 invalid · 4 errors');
    // sorted by position: hero (line 6) before body (line 12)
    expect(out.indexOf('$.contents.hero.url')).toBeLessThan(out.indexOf('$.contents.body.contents[1].text'));
  });

  it('supports --json output', async () => {
    const t = fakeIO({ 'broken.json': example('broken') });
    expect(await runCli(['validate', '--json', 'broken.json'], t.io)).toBe(1);
    const json = JSON.parse(t.out());
    expect(json.valid).toBe(false);
    expect(json.files[0].errors[0]).toMatchObject({ path: '$.contents.hero.url', line: 6, code: 'INVALID_URL_SCHEME' });
  });

  it('reads stdin with "-"', async () => {
    const t = fakeIO({}, JSON.stringify({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'hi' }] } }));
    expect(await runCli(['validate', '-'], t.io)).toBe(0);
    expect(t.out()).toContain('✔ <stdin>');
  });

  it('validates message arrays and Messaging API bodies', async () => {
    const body = JSON.stringify({ to: 'U123', messages: [{ type: 'text', text: '' }] });
    const t = fakeIO({ 'body.json': body, 'list.json': JSON.stringify([{ type: 'text', text: 'ok' }]) });
    expect(await runCli(['validate', 'body.json', 'list.json'], t.io)).toBe(1);
    expect(t.out()).toContain('$.messages[0].text');
    expect(t.out()).toContain('✔ list.json');
  });

  it('honours --max-bytes, --quiet and --no-warnings', async () => {
    const t = fakeIO({ 'r.json': example('receipt'), 'p.json': example('products') });
    expect(await runCli(['validate', '--max-bytes', '1000', 'r.json'], t.io)).toBe(1);
    expect(t.out()).toContain('PAYLOAD_TOO_LARGE');

    const q = fakeIO({ 'r.json': example('receipt'), 'w.json': JSON.stringify({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: ' ' }] } }) });
    expect(await runCli(['validate', '--quiet', 'r.json', 'w.json'], q.io)).toBe(0);
    expect(q.out()).not.toContain('r.json');
    expect(q.out()).toContain('WHITESPACE_TEXT');

    const n = fakeIO({ 'w.json': JSON.stringify({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: ' ' }] } }) });
    await runCli(['validate', '--no-warnings', 'w.json'], n.io);
    expect(n.out()).not.toContain('WHITESPACE_TEXT');

    const bad = fakeIO();
    expect(await runCli(['validate', '--max-bytes=0', 'x.json'], bad.io)).toBe(2);
  });

  it('reports invalid JSON and missing files', async () => {
    const t = fakeIO({ 'bad.json': '{"type": ' });
    expect(await runCli(['validate', 'bad.json', 'missing.json'], t.io)).toBe(1);
    expect(t.out()).toContain('Invalid JSON');
    expect(t.out()).toContain('cannot read file');
  });

  it('requires input files', async () => {
    const t = fakeIO();
    expect(await runCli(['validate'], t.io)).toBe(2);
    expect(t.err()).toContain('no input files');
  });

  it('uses ANSI colors only when enabled', async () => {
    const t = fakeIO({ 'r.json': example('receipt') });
    t.io.color = true;
    await runCli(['validate', 'r.json'], t.io);
    expect(t.out()).toContain('\u001b[32m✔');
  });
});

describe('line-dx preview', () => {
  it('writes an HTML preview and opens it', async () => {
    const t = fakeIO({ 'p.json': example('products'), 'b.json': example('broken') });
    expect(await runCli(['preview', 'p.json', 'b.json', '-o', 'out.html', '--open'], t.io)).toBe(0);
    expect(t.written['out.html']).toContain('<!doctype html>');
    expect(t.written['out.html']).toContain('Thai Tea Frappe');
    expect(t.written['out.html']).toContain('4 validation errors');
    expect(t.opened).toEqual(['out.html']);
    expect(t.out()).toContain('Preview written to out.html');
  });

  it('defaults the output name and flattens message bodies', async () => {
    const t = fakeIO({ 'body.json': JSON.stringify({ messages: [{ type: 'text', text: 'hello' }] }) });
    expect(await runCli(['preview', 'body.json'], t.io)).toBe(0);
    expect(t.written['line-dx-preview.html']).toContain('hello');
    expect(t.written['line-dx-preview.html']).toContain('valid');
  });

  it('fails on unreadable or invalid input', async () => {
    expect(await runCli(['preview'], fakeIO().io)).toBe(2);
    expect(await runCli(['preview', 'nope.json'], fakeIO().io)).toBe(2);
    expect(await runCli(['preview', 'bad.json'], fakeIO({ 'bad.json': '{' }).io)).toBe(2);
  });
});

describe('general', () => {
  it('prints help and version', async () => {
    const h = fakeIO();
    expect(await runCli(['--help'], h.io)).toBe(0);
    expect(h.out()).toContain('line-dx validate <file...>');
    expect(await runCli([], fakeIO().io)).toBe(1);
    const v = fakeIO();
    expect(await runCli(['--version'], v.io)).toBe(0);
    expect(v.out().trim()).toBe('dev');
  });

  it('rejects unknown commands', async () => {
    const t = fakeIO();
    expect(await runCli(['frobnicate'], t.io)).toBe(2);
    expect(t.err()).toContain('Unknown command "frobnicate"');
  });
});
