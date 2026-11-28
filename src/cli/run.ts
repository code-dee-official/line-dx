import { validateFlexPayload, formatBytes, FLEX_LIMITS, type FlexValidationIssue } from '../flex/validator';
import { indexJsonPaths, locateJsonPath } from '../flex/locate';
import { validateMessages } from '../liff/messages';
import { renderFlexDocument, escapeHtml } from '../render/flex-html';

declare const __LINE_DX_VERSION__: string | undefined;
export const CLI_VERSION = typeof __LINE_DX_VERSION__ === 'string' ? __LINE_DX_VERSION__ : 'dev';

export interface CliIO {
  stdout(text: string): void;
  stderr(text: string): void;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  readStdin(): Promise<string>;
  open?(path: string): void;
  color: boolean;
}

interface FileReport {
  file: string;
  valid: boolean;
  byteSize: number;
  parseError?: string;
  errors: Array<FlexValidationIssue & { line?: number; column?: number }>;
  warnings: Array<FlexValidationIssue & { line?: number; column?: number }>;
}

const HELP = `line-dx — LINE Flex Message tools

Usage
  line-dx validate <file...>     Validate Flex JSON files (use "-" for stdin)
  line-dx preview <file...>      Render files to an HTML preview

Validate options
  --json                Machine-readable output
  --quiet               Only print files with problems
  --max-bytes <n>       Override the 50 KB size limit
  --no-warnings         Hide warnings

Preview options
  -o, --out <file>      Output HTML file (default: line-dx-preview.html)
  --open                Open the preview in your browser

Accepted inputs
  • a Flex Message   { "type": "flex", "altText": ..., "contents": ... }
  • a bare container { "type": "bubble" | "carousel", ... }
  • an array of messages, or a Messaging API body { "messages": [...] }

Examples
  npx line-dx validate messages/*.json
  cat card.json | npx line-dx validate -
  npx line-dx preview card.json --open
`;

function paint(enabled: boolean) {
  const wrap = (code: number, close = 39) => (s: string) => (enabled ? `\u001b[${code}m${s}\u001b[${close}m` : s);
  return {
    red: wrap(31),
    green: wrap(32),
    yellow: wrap(33),
    cyan: wrap(36),
    gray: wrap(90),
    bold: wrap(1, 22),
    dim: wrap(2, 22),
  };
}

interface ParsedArgs {
  command?: string;
  files: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const result: ParsedArgs = { files: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-o' || arg === '--out' || arg === '--max-bytes') {
      result.flags[arg === '-o' ? '--out' : arg] = argv[++i] ?? '';
    } else if (arg.startsWith('--') && arg.includes('=')) {
      const [k, v] = arg.split(/=(.*)/s);
      result.flags[k!] = v ?? '';
    } else if (arg.startsWith('-') && arg !== '-') {
      result.flags[arg] = true;
    } else if (!result.command) {
      result.command = arg;
    } else {
      result.files.push(arg);
    }
  }
  return result;
}

function analyze(file: string, source: string, maxBytes?: number): FileReport {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (error) {
    return { file, valid: false, byteSize: 0, parseError: (error as Error).message, errors: [], warnings: [] };
  }

  const options = maxBytes ? { maxBytes } : undefined;
  let errors: FlexValidationIssue[];
  let warnings: FlexValidationIssue[];
  let byteSize: number;

  const isBody = typeof data === 'object' && data !== null && !Array.isArray(data) && Array.isArray((data as { messages?: unknown }).messages);
  if (Array.isArray(data) || isBody) {
    const list = Array.isArray(data) ? data : (data as { messages: unknown[] }).messages;
    const prefix = Array.isArray(data) ? '$' : '$.messages';
    const result = validateMessages(list, options);
    const rebase = (i: FlexValidationIssue) => ({ ...i, path: prefix + i.path.slice(1) });
    errors = result.errors.map(rebase);
    warnings = result.warnings.map(rebase);
    byteSize = new TextEncoder().encode(JSON.stringify(list)).length;
  } else {
    const result = validateFlexPayload(data, options);
    errors = result.errors;
    warnings = result.warnings;
    byteSize = result.byteSize;
  }

  const index = indexJsonPaths(source);
  type Located = FlexValidationIssue & { line?: number; column?: number };
  const withPos = (issue: FlexValidationIssue): Located => {
    const loc = index ? locateJsonPath(source, issue.path, index) : null;
    return loc ? { ...issue, line: loc.line, column: loc.column } : issue;
  };
  const byPosition = (a: Located, b: Located) =>
    (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0);
  return {
    file,
    valid: errors.length === 0,
    byteSize,
    errors: errors.map(withPos).sort(byPosition),
    warnings: warnings.map(withPos).sort(byPosition),
  };
}

async function readInput(io: CliIO, file: string): Promise<string> {
  return file === '-' ? io.readStdin() : io.readFile(file);
}

async function validateCommand(args: ParsedArgs, io: CliIO): Promise<number> {
  const c = paint(io.color);
  if (args.files.length === 0) {
    io.stderr(`${c.red('error')} no input files. Try ${c.cyan('line-dx validate card.json')}\n`);
    return 2;
  }
  const maxBytesFlag = args.flags['--max-bytes'];
  const maxBytes = typeof maxBytesFlag === 'string' ? Number(maxBytesFlag) : undefined;
  if (maxBytes !== undefined && !(maxBytes > 0)) {
    io.stderr(`${c.red('error')} --max-bytes must be a positive number\n`);
    return 2;
  }
  const showWarnings = !args.flags['--no-warnings'];
  const limit = maxBytes ?? FLEX_LIMITS.maxBytes;

  const reports: FileReport[] = [];
  for (const file of args.files) {
    try {
      reports.push(analyze(file === '-' ? '<stdin>' : file, await readInput(io, file), maxBytes));
    } catch (error) {
      reports.push({ file, valid: false, byteSize: 0, parseError: `cannot read file: ${(error as Error).message}`, errors: [], warnings: [] });
    }
  }

  if (args.flags['--json']) {
    io.stdout(`${JSON.stringify({ valid: reports.every((r) => r.valid), files: reports }, null, 2)}\n`);
    return reports.every((r) => r.valid) ? 0 : 1;
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const r of reports) {
    errorCount += r.errors.length + (r.parseError ? 1 : 0);
    warningCount += r.warnings.length;
    const hasWarnings = showWarnings && r.warnings.length > 0;
    if (args.flags['--quiet'] && r.valid && !hasWarnings) continue;

    const size = r.parseError ? '' : c.gray(`  ${formatBytes(r.byteSize)} / ${formatBytes(limit)}`);
    if (r.parseError) {
      io.stdout(`${c.red('✖')} ${c.bold(r.file)}\n    ${c.red('Invalid JSON:')} ${r.parseError}\n\n`);
      continue;
    }
    io.stdout(`${r.valid ? c.green('✔') : c.red('✖')} ${c.bold(r.file)}${size}\n`);
    const print = (issue: FileReport['errors'][number], warn: boolean) => {
      const loc = issue.line ? c.gray(`${r.file}:${issue.line}:${issue.column}`) : '';
      const mark = warn ? c.yellow('warning') : c.red('error  ');
      io.stdout(`    ${mark} ${c.cyan(issue.path)}  ${loc}\n            ${issue.message} ${c.dim(`(${issue.code})`)}\n`);
    };
    r.errors.forEach((e) => print(e, false));
    if (showWarnings) r.warnings.forEach((w) => print(w, true));
    if (!r.valid || hasWarnings) io.stdout('\n');
  }

  const invalid = reports.filter((r) => !r.valid).length;
  const summary = [
    `${reports.length} file${reports.length === 1 ? '' : 's'}`,
    invalid ? c.red(`${invalid} invalid`) : c.green('all valid'),
    `${errorCount} error${errorCount === 1 ? '' : 's'}`,
    `${warningCount} warning${warningCount === 1 ? '' : 's'}`,
  ];
  io.stdout(`${summary.join(c.gray(' · '))}\n`);
  return invalid ? 1 : 0;
}

async function previewCommand(args: ParsedArgs, io: CliIO): Promise<number> {
  const c = paint(io.color);
  if (args.files.length === 0) {
    io.stderr(`${c.red('error')} no input files. Try ${c.cyan('line-dx preview card.json --open')}\n`);
    return 2;
  }
  const messages: unknown[] = [];
  const problems: string[] = [];
  for (const file of args.files) {
    let source: string;
    try {
      source = await readInput(io, file);
    } catch (error) {
      io.stderr(`${c.red('error')} cannot read ${file}: ${(error as Error).message}\n`);
      return 2;
    }
    let data: unknown;
    try {
      data = JSON.parse(source);
    } catch (error) {
      io.stderr(`${c.red('error')} ${file} is not valid JSON: ${(error as Error).message}\n`);
      return 2;
    }
    const report = analyze(file, source);
    if (!report.valid) problems.push(...report.errors.map((e) => `${file} ${e.path}: ${e.message}`));
    if (Array.isArray(data)) messages.push(...data);
    else if (data && typeof data === 'object' && Array.isArray((data as { messages?: unknown }).messages)) {
      messages.push(...(data as { messages: unknown[] }).messages);
    } else messages.push(data);
  }

  const out = typeof args.flags['--out'] === 'string' && args.flags['--out'] ? args.flags['--out'] : 'line-dx-preview.html';
  const header = problems.length
    ? ` · <span style="color:#FF9EA1">${problems.length} validation error${problems.length === 1 ? '' : 's'}</span><ul style="margin:8px 0 0;padding-left:18px;color:#FFB4B6;font:12px ui-monospace,Menlo,monospace">${problems
        .map((p) => `<li>${escapeHtml(p)}</li>`)
        .join('')}</ul>`
    : ' · <span style="color:#6EE7B7">valid</span>';
  await io.writeFile(out, renderFlexDocument(messages, { title: args.files.join(', '), header }));
  io.stdout(`${c.green('✔')} Preview written to ${c.bold(out)}${problems.length ? c.yellow(`  (${problems.length} validation error${problems.length === 1 ? '' : 's'})`) : ''}\n`);
  if (args.flags['--open']) io.open?.(out);
  return 0;
}

/** Run the CLI. Returns the process exit code. */
export async function runCli(argv: string[], io: CliIO): Promise<number> {
  const args = parseArgs(argv);
  if (args.flags['--version'] || args.flags['-v']) {
    io.stdout(`${CLI_VERSION}\n`);
    return 0;
  }
  if (!args.command || args.flags['--help'] || args.flags['-h'] || args.command === 'help') {
    io.stdout(HELP);
    return args.command || args.flags['--help'] || args.flags['-h'] ? 0 : 1;
  }
  switch (args.command) {
    case 'validate':
      return validateCommand(args, io);
    case 'preview':
      return previewCommand(args, io);
    default:
      io.stderr(`Unknown command "${args.command}".\n\n${HELP}`);
      return 2;
  }
}
