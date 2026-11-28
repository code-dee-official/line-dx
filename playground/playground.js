import {
  validateFlexPayload,
  validateMessages,
  renderChatHtml,
  bindFlexActions,
  describeAction,
  FLEX_PREVIEW_CSS,
  FLEX_LIMITS,
  indexJsonPaths,
  locateJsonPath,
  formatBytes,
  createPlaygroundUrl,
  readPlaygroundHash,
} from './lib/index.js';

const $ = (id) => document.getElementById(id);
const input = $('input');
const gutter = $('gutter');
const preview = $('preview');
const issuesEl = $('issues');
const statusEl = $('status');
const countEl = $('issue-count');
const meterFill = $('meter-fill');
const meterLabel = $('meter-label');
const toastEl = $('toast');
const STORAGE_KEY = 'line-dx-playground:json';

const style = document.createElement('style');
style.textContent = FLEX_PREVIEW_CSS;
document.head.appendChild(style);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2200);
}

function store(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* storage unavailable */
  }
}

function restore() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

async function loadExample(name) {
  const res = await fetch(`./examples/${name}.json`);
  return res.text();
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Turn JSON.parse's error into a line/column when the engine gives a position. */
function parsePosition(source, error) {
  const m = /position (\d+)/i.exec(error.message) || /column (\d+)/i.exec(error.message);
  const lineMatch = /line (\d+) column (\d+)/i.exec(error.message);
  if (lineMatch) return { line: Number(lineMatch[1]), column: Number(lineMatch[2]) };
  if (!m) return null;
  const offset = Number(m[1]);
  const before = source.slice(0, offset);
  const line = before.split('\n').length;
  return { line, column: offset - before.lastIndexOf('\n'), offset };
}

// ---------------------------------------------------------------------------
// Editor gutter
// ---------------------------------------------------------------------------

let errorLines = new Set();
function renderGutter() {
  const lines = input.value.split('\n').length;
  let html = '';
  for (let i = 1; i <= lines; i++) html += errorLines.has(i) ? `<span class="err">${i}</span>\n` : `${i}\n`;
  gutter.innerHTML = html;
  gutter.scrollTop = input.scrollTop;
}
input.addEventListener('scroll', () => (gutter.scrollTop = input.scrollTop));

function selectRange(start, end) {
  input.focus();
  input.setSelectionRange(start, end);
  const line = input.value.slice(0, start).split('\n').length;
  const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 20;
  input.scrollTop = Math.max(0, (line - 4) * lineHeight);
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

let currentIssues = [];

function analyze() {
  const source = input.value;
  store(source);
  let data;
  errorLines = new Set();

  if (!source.trim()) {
    preview.innerHTML = '<div class="placeholder">Paste a Flex Message JSON, or pick an example.</div>';
    setStatus('Empty', '');
    setIssues([]);
    setMeter(0);
    renderGutter();
    return;
  }

  try {
    data = JSON.parse(source);
  } catch (error) {
    const pos = parsePosition(source, error);
    if (pos) errorLines.add(pos.line);
    setStatus('Invalid JSON', 'bad');
    setIssues([{ severity: 'error', path: 'JSON syntax', code: 'INVALID_JSON', message: error.message, line: pos?.line, column: pos?.column, start: pos?.offset }]);
    renderGutter();
    return;
  }

  let result;
  let messages;
  if (Array.isArray(data)) {
    result = validateMessages(data);
    messages = data;
  } else if (data && Array.isArray(data.messages)) {
    const r = validateMessages(data.messages);
    const rebase = (i) => ({ ...i, path: '$.messages' + i.path.slice(1) });
    result = { valid: r.valid, errors: r.errors.map(rebase), warnings: r.warnings.map(rebase) };
    messages = data.messages;
  } else {
    result = validateFlexPayload(data);
    messages = [data];
  }

  const bytes = new TextEncoder().encode(JSON.stringify(Array.isArray(data) || data?.messages ? messages : data?.type === 'flex' ? data.contents : data)).length;
  setMeter(bytes);

  const index = indexJsonPaths(source);
  const issues = [...result.errors, ...result.warnings].map((issue) => {
    const loc = locateJsonPath(source, issue.path, index);
    if (loc && issue.severity === 'error') errorLines.add(loc.line);
    return { ...issue, line: loc?.line, column: loc?.column, start: loc?.start, end: loc?.end };
  });
  issues.sort((a, b) => (a.severity === b.severity ? (a.line ?? 0) - (b.line ?? 0) : a.severity === 'error' ? -1 : 1));

  preview.innerHTML = renderChatHtml(messages);
  if (result.errors.length) setStatus(`${result.errors.length} error${result.errors.length === 1 ? '' : 's'}`, 'bad');
  else if (result.warnings.length) setStatus(`Valid · ${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'}`, 'warn');
  else setStatus('Valid ✓', '');
  setIssues(issues);
  renderGutter();
}

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = `pill ${kind}`;
}

function setMeter(bytes) {
  const pct = Math.min(100, (bytes / FLEX_LIMITS.maxBytes) * 100);
  meterFill.style.width = `${pct}%`;
  meterFill.className = pct >= 100 ? 'bad' : pct >= 80 ? 'warn' : '';
  meterLabel.textContent = `${formatBytes(bytes)} / ${formatBytes(FLEX_LIMITS.maxBytes)}`;
}

function setIssues(issues) {
  currentIssues = issues;
  const errors = issues.filter((i) => i.severity === 'error').length;
  countEl.textContent = String(issues.length);
  countEl.className = `pill ${errors ? 'bad' : issues.length ? 'warn' : ''}`;
  if (!issues.length) {
    issuesEl.innerHTML = '<li class="ok">✓ No issues. This payload passes every check line-dx knows about.</li>';
    return;
  }
  issuesEl.innerHTML = issues
    .map(
      (i, n) => `<li class="${i.severity}" data-n="${n}" tabindex="0">
        <span class="sev">${i.severity === 'error' ? '✖' : '⚠'}</span>
        <code>${escape(i.path)}</code>
        <span class="loc">${i.line ? `L${i.line}:${i.column}` : ''}</span>
        <span class="msg">${escape(i.message)} <span class="loc">${escape(i.code)}</span></span>
      </li>`,
    )
    .join('');
}

function jumpTo(li) {
  const issue = currentIssues[Number(li?.dataset.n)];
  if (!issue || issue.start === undefined) return;
  selectRange(issue.start, issue.end ?? issue.start + 1);
}
issuesEl.addEventListener('click', (e) => jumpTo(e.target.closest('li[data-n]')));
issuesEl.addEventListener('keydown', (e) => e.key === 'Enter' && jumpTo(e.target.closest('li[data-n]')));

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

let timer;
input.addEventListener('input', () => {
  renderGutter();
  clearTimeout(timer);
  timer = setTimeout(analyze, 120);
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: en } = input;
    input.setRangeText('  ', s, en, 'end');
    input.dispatchEvent(new Event('input'));
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    format();
  }
});

function format() {
  try {
    input.value = JSON.stringify(JSON.parse(input.value), null, 2);
    analyze();
  } catch {
    toast('Fix the JSON syntax error first');
  }
}
$('format').addEventListener('click', format);

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(input.value);
    toast('JSON copied');
  } catch {
    toast('Copy failed');
  }
});

$('share').addEventListener('click', async () => {
  let payload;
  try {
    payload = JSON.parse(input.value);
  } catch {
    return toast('Fix the JSON syntax error first');
  }
  const url = createPlaygroundUrl(payload, location.href);
  history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
    toast('Share link copied');
  } catch {
    toast('Link is in the address bar');
  }
});

$('example').addEventListener('change', async (e) => {
  if (!e.target.value) return;
  input.value = await loadExample(e.target.value);
  e.target.value = '';
  history.replaceState(null, '', location.pathname);
  analyze();
  input.scrollTop = 0;
});

$('chatbg').addEventListener('change', (e) => preview.classList.toggle('plain', !e.target.checked));

bindFlexActions(preview, (action) => toast(`${action.type} action → ${describeAction(action)}`));

window.addEventListener('hashchange', () => {
  const shared = readPlaygroundHash(location.hash);
  if (shared) {
    input.value = JSON.stringify(JSON.parse(shared), null, 2);
    analyze();
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

(async () => {
  const shared = readPlaygroundHash(location.hash);
  if (shared) {
    try {
      input.value = JSON.stringify(JSON.parse(shared), null, 2);
    } catch {
      input.value = shared;
    }
  } else {
    input.value = restore() || (await loadExample('receipt'));
  }
  analyze();
})();
