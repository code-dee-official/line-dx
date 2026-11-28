import { validateFlexPayload, validateMessages, renderChatHtml, bindFlexActions, describeAction, FLEX_PREVIEW_CSS, FLEX_LIMITS, indexJsonPaths, locateJsonPath, formatBytes, createPlaygroundUrl, readPlaygroundHash } from './lib/index.js';
import { getStudioFields, setStudioField, prepareFlexSend } from './lib/studio/index.js';
import { mountLiveSend } from './live-send.js';

const $ = (id) => document.getElementById(id);
const input = $('input'), preview = $('preview'), gutter = $('gutter');
const STORAGE_KEY = 'line-dx-playground:json', DRAFTS_KEY = 'line-dx-studio:drafts';
let currentIssues = [], errorLines = new Set(), fields = [], currentData, live, toastTimer, timer, historyTimer;
let undoStack = [], redoStack = [], committed = '';
const style = document.createElement('style');
style.textContent = FLEX_PREVIEW_CSS;
document.head.appendChild(style);
export function escape(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false; $('toast').onclick = null;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
function readStorage(key, fallback = null) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); $('save-state').textContent = 'บันทึกบนเครื่องแล้ว'; return true; }
  catch { $('save-state').textContent = 'พื้นที่เต็ม · ดาวน์โหลดเพื่อเก็บงาน'; return false; }
}
function setTab(name) {
  for (const tab of ['form', 'json']) {
    const active = name === tab;
    $('tab-' + tab).classList.toggle('active', active); $('tab-' + tab).setAttribute('aria-selected', String(active));
    $('tab-' + tab).tabIndex = active ? 0 : -1; $(tab + '-panel').hidden = !active;
  }
}
for (const tab of ['form', 'json']) $('tab-' + tab).addEventListener('click', () => setTab(tab));
for (const tab of ['form', 'json']) $('tab-' + tab).addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault(); const next = event.key === 'Home' ? 'form' : event.key === 'End' ? 'json' : tab === 'form' ? 'json' : 'form';
    setTab(next); $('tab-' + next).focus();
  }
});
function remember() {
  if (input.value !== committed) {
    undoStack.push(committed); if (undoStack.length > 40) undoStack.shift();
    committed = input.value; redoStack = [];
  }
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
}
function replaceSource(source, history = true) {
  clearTimeout(timer); clearTimeout(historyTimer);
  if (history) remember();
  input.value = source; if (history) remember(); else committed = source;
  analyze();
}
$('undo').addEventListener('click', () => {
  clearTimeout(historyTimer); remember();
  const value = undoStack.pop(); if (value === undefined) return;
  redoStack.push(input.value); input.value = value; committed = value;
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; analyze();
});
$('redo').addEventListener('click', () => {
  clearTimeout(historyTimer); remember();
  const value = redoStack.pop(); if (value === undefined) return;
  undoStack.push(input.value); input.value = value; committed = value;
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length; analyze();
});
function renderGutter() {
  gutter.innerHTML = input.value.split('\n').map((_, i) => errorLines.has(i + 1) ? '<span class="err">' + (i + 1) + '</span>' : String(i + 1)).join('\n');
  gutter.scrollTop = input.scrollTop;
}
input.addEventListener('scroll', () => { gutter.scrollTop = input.scrollTop; });
function renderFields() {
  if (!currentData) {
    $('fields').innerHTML = '<div class="form-placeholder">แก้ JSON ให้ถูกต้องก่อน แล้วกลับมาแก้ผ่านฟอร์มได้เลย</div>'; return;
  }
  fields = getStudioFields(currentData);
  if (!fields.length) { $('fields').innerHTML = '<div class="form-placeholder">ยังไม่มีข้อความให้แก้ ลองเลือกตัวอย่างหรือเปิดแท็บ JSON</div>'; return; }
  let html = '', section;
  fields.forEach((field, index) => {
    if (field.section !== section) { html += (section === undefined ? '' : '</fieldset>') + '<fieldset class="field-group"><legend>' + escape(field.section) + '</legend>'; section = field.section; }
    const id = 'field-' + index;
    html += '<div class="field"><label class="field-label" for="' + id + '">' + escape(field.label) + '</label>' +
      (field.multiline ? '<textarea class="field-input" id="' + id + '" data-field="' + index + '" rows="2">' + escape(field.value) + '</textarea>' :
        '<input class="field-input" id="' + id + '" data-field="' + index + '" value="' + escape(field.value) + '"' + (/url|uri|ลิงก์/i.test(field.label + field.jsonPath) ? ' inputmode="url" spellcheck="false"' : '') + '>') + '</div>';
  });
  $('fields').innerHTML = html + '</fieldset>';
}
$('fields').addEventListener('input', (event) => {
  const element = event.target.closest('[data-field]'); if (!element) return;
  const field = fields[Number(element.dataset.field)]; if (!field || !currentData) return;
  try {
    const changed = setStudioField(currentData, field.path, element.value);
    input.value = JSON.stringify(changed, null, 2); analyze(false);
    clearTimeout(historyTimer); historyTimer = setTimeout(remember, 450);
  } catch { toast('แก้ช่องนี้ไม่ได้ กรุณาเปิดดู JSON'); }
});
function setStatus(text, kind = '') { $('status').textContent = text; $('status').className = 'pill ' + kind; }
function setMeter(bytes) {
  const pct = Math.min(100, bytes / FLEX_LIMITS.maxBytes * 100);
  $('meter-fill').style.width = pct + '%'; $('meter-fill').className = pct >= 100 ? 'bad' : pct >= 80 ? 'warn' : '';
  $('meter-label').textContent = formatBytes(bytes) + ' / ' + formatBytes(FLEX_LIMITS.maxBytes);
}
function setIssues(issues, empty = false) {
  currentIssues = issues; const errors = issues.filter((i) => i.severity === 'error').length;
  $('issue-count').textContent = String(issues.length); $('issue-count').className = 'pill ' + (errors ? 'bad' : issues.length ? 'warn' : '');
  if (!issues.length) {
    $('issues').innerHTML = '<li class="ok"><span>✓</span><div>' + (empty ? 'เริ่มจากตัวอย่างหรือวาง JSON ได้เลย' : 'ผ่านการตรวจของ line-dx') + '<small>' + (empty ? 'ข้อความของคุณจะแสดงด้านขวาทันที' : 'ก่อนส่งจริง ระบบจะตรวจซ้ำกับ LINE อีกครั้ง') + '</small></div></li>'; return;
  }
  $('issues').innerHTML = issues.map((issue, n) => '<li class="' + issue.severity + '" data-n="' + n + '" tabindex="0" role="button"><span class="sev">' + (issue.severity === 'error' ? '✕' : '!') +
    '</span><code>' + escape(issue.path) + '</code><span class="loc">' + (issue.line ? 'L' + issue.line + ':' + issue.column : '') +
    '</span><span class="msg">' + escape(issue.message) + '</span></li>').join('');
}
function analyze(rebuildFields = true) {
  const source = input.value; currentData = undefined; errorLines = new Set(); writeStorage(STORAGE_KEY, source);
  const notify = () => { renderGutter(); if (rebuildFields) renderFields(); live?.invalidate(); };
  if (!source.trim()) {
    preview.innerHTML = '<div class="placeholder">เลือกตัวอย่างหรือวาง Flex JSON<br>แล้วดูการ์ดของคุณที่นี่</div>';
    setStatus('ยังไม่มีข้อความ'); setIssues([], true); setMeter(0); notify(); return;
  }
  let data;
  try { data = JSON.parse(source); }
  catch (error) {
    const m = /position (\d+)/i.exec(error.message), lc = /line (\d+) column (\d+)/i.exec(error.message);
    const offset = m ? Number(m[1]) : undefined;
    const line = lc ? Number(lc[1]) : offset === undefined ? undefined : source.slice(0, offset).split('\n').length;
    const column = lc ? Number(lc[2]) : offset === undefined ? undefined : offset - source.slice(0, offset).lastIndexOf('\n');
    if (line) errorLines.add(line);
    preview.innerHTML = '<div class="placeholder">JSON ยังไม่ถูกต้อง<br>ดูตำแหน่งที่ต้องแก้ด้านล่าง</div>';
    setStatus('JSON ไม่ถูกต้อง', 'bad'); setMeter(new TextEncoder().encode(source).length);
    setIssues([{ severity: 'error', path: 'JSON syntax', message: error.message, line, column, start: offset }]); notify(); return;
  }
  currentData = data;
  let result, messages;
  if (Array.isArray(data)) { result = validateMessages(data); messages = data; }
  else if (data && Array.isArray(data.messages)) {
    const checked = validateMessages(data.messages), rebase = (i) => ({ ...i, path: '$.messages' + i.path.slice(1) });
    result = { ...checked, errors: checked.errors.map(rebase), warnings: checked.warnings.map(rebase) }; messages = data.messages;
  } else { result = validateFlexPayload(data); messages = [data]; }
  setMeter(new TextEncoder().encode(JSON.stringify(Array.isArray(data) || data?.messages ? messages : data?.type === 'flex' ? data.contents : data)).length);
  const index = indexJsonPaths(source);
  const issues = [...result.errors, ...result.warnings].map((issue) => {
    const loc = locateJsonPath(source, issue.path, index); if (loc && issue.severity === 'error') errorLines.add(loc.line);
    return { ...issue, line: loc?.line, column: loc?.column, start: loc?.start, end: loc?.end };
  }).sort((a, b) => a.severity === b.severity ? (a.line ?? 0) - (b.line ?? 0) : a.severity === 'error' ? -1 : 1);
  preview.innerHTML = renderChatHtml(messages);
  setStatus(result.errors.length ? result.errors.length + ' จุดที่ต้องแก้' : result.warnings.length ? 'ผ่าน · ' + result.warnings.length + ' คำแนะนำ' : 'พร้อมทดสอบ ✓', result.errors.length ? 'bad' : result.warnings.length ? 'warn' : '');
  setIssues(issues); notify();
}
function jumpTo(element) {
  const issue = currentIssues[Number(element?.dataset.n)]; if (!issue || issue.start === undefined) return;
  setTab('json'); input.focus(); input.setSelectionRange(issue.start, issue.end ?? issue.start + 1);
  const lineHeight = parseFloat(getComputedStyle(input).lineHeight) || 22;
  input.scrollTop = Math.max(0, (issue.line - 4) * lineHeight);
}
$('issues').addEventListener('click', (e) => jumpTo(e.target.closest('li[data-n]')));
$('issues').addEventListener('keydown', (e) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); jumpTo(e.target.closest('li[data-n]')); } });
input.addEventListener('input', () => {
  renderGutter(); clearTimeout(timer); clearTimeout(historyTimer);
  timer = setTimeout(analyze, 120); historyTimer = setTimeout(remember, 500);
});
input.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault(); input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end'); input.dispatchEvent(new Event('input'));
  }
});
function format() { try { replaceSource(JSON.stringify(JSON.parse(input.value), null, 2)); toast('จัดรูปแบบแล้ว'); } catch { toast('แก้รูปแบบ JSON ก่อนครับ'); } }
$('format').addEventListener('click', format);
async function copyText(text, message) { try { await navigator.clipboard.writeText(text); toast(message); } catch { toast('คัดลอกไม่ได้ กรุณาคัดลอกด้วยตัวเอง'); } }
$('copy').addEventListener('click', () => copyText(input.value, 'คัดลอก JSON แล้ว'));
$('share').addEventListener('click', () => {
  try {
    const url = createPlaygroundUrl(JSON.parse(input.value), location.origin + location.pathname);
    copyText(url, 'คัดลอกลิงก์พรีวิวแล้ว');
  } catch { toast('แก้ JSON ก่อนสร้างลิงก์'); }
});
$('export').addEventListener('click', () => {
  try {
    const content = JSON.stringify(JSON.parse(input.value), null, 2), url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'flex-message.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('ดาวน์โหลด JSON แล้ว');
  } catch { toast('แก้ JSON ก่อนดาวน์โหลด'); }
});
async function loadExample(name) {
  try {
    const res = await fetch('./examples/' + name + '.json'); if (!res.ok) throw new Error();
    replaceSource(await res.text());
    document.querySelectorAll('[data-example]').forEach((el) => el.classList.toggle('active', el.dataset.example === name));
    input.scrollTop = 0;
  } catch { toast('โหลดตัวอย่างไม่สำเร็จ ลองใหม่อีกครั้ง'); }
}
document.querySelectorAll('[data-example]').forEach((el) => el.addEventListener('click', () => loadExample(el.dataset.example)));
$('chatbg').addEventListener('change', (event) => preview.classList.toggle('plain', !event.target.checked));
document.querySelectorAll('[data-width]').forEach((button) => button.addEventListener('click', () => {
  $('device').style.setProperty('--device-width', button.dataset.width + 'px'); $('device-label').textContent = button.dataset.width + ' px';
  document.querySelectorAll('[data-width]').forEach((el) => { const active = el === button; el.classList.toggle('active', active); el.setAttribute('aria-pressed', String(active)); });
}));
bindFlexActions(preview, (action) => {
  $('action-inspector').textContent = action.type + ' · ' + describeAction(action);
  toast('ดูรายละเอียดปุ่มใต้พรีวิว');
});
function drafts() {
  try {
    const value = JSON.parse(readStorage(DRAFTS_KEY, '[]'));
    return Array.isArray(value) ? value.filter((item) => typeof item.id === 'string' && typeof item.name === 'string' && typeof item.source === 'string').slice(0, 12) : [];
  } catch { return []; }
}
function renderDrafts() {
  const list = drafts();
  $('drafts').innerHTML = list.length ? list.map((draft) => '<div class="draft-row"><button class="draft-open" data-draft="' + escape(draft.id) + '">' + escape(draft.name) + '</button><button class="icon-btn" data-delete-draft="' + escape(draft.id) + '" aria-label="ลบแบบร่าง ' + escape(draft.name) + '">×</button></div>').join('') : '<div class="empty-drafts">งานที่อยากเก็บไว้<br>กด ＋ เพื่อสร้างแบบร่าง</div>';
}
$('save-draft').addEventListener('click', () => { $('draft-dialog').showModal(); $('draft-name').focus(); });
$('draft-form').addEventListener('submit', (event) => {
  event.preventDefault(); const name = $('draft-name').value.trim(); if (!name) return;
  const list = drafts(); if (list.length >= 12) return toast('เก็บได้ 12 แบบร่าง ดาวน์โหลดหรือลบงานเก่าก่อน');
  list.unshift({ id: crypto.randomUUID(), name, source: input.value });
  if (writeStorage(DRAFTS_KEY, JSON.stringify(list))) { renderDrafts(); $('draft-dialog').close(); $('draft-name').value = ''; toast('เก็บแบบร่างแล้ว'); }
  else toast('เบราว์เซอร์ไม่ให้บันทึก กรุณาดาวน์โหลด JSON เก็บไว้แทน');
});
$('drafts').addEventListener('click', (event) => {
  const open = event.target.closest('[data-draft]'), remove = event.target.closest('[data-delete-draft]');
  if (open) { const draft = drafts().find((item) => item.id === open.dataset.draft); if (draft) replaceSource(draft.source); }
  if (remove) {
    const list = drafts(), removed = list.find((item) => item.id === remove.dataset.deleteDraft);
    if (writeStorage(DRAFTS_KEY, JSON.stringify(list.filter((item) => item !== removed)))) {
      renderDrafts(); toast('ลบแบบร่างแล้ว · กดที่นี่เพื่อกู้คืน'); $('toast').onclick = () => { if (removed) { writeStorage(DRAFTS_KEY, JSON.stringify(list)); renderDrafts(); toast('กู้คืนแล้ว'); } $('toast').onclick = null; };
    }
  }
});
document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', () => $(el.dataset.close).close()));
async function importFile(file) {
  if (!file) return; if (file.size > 300_000) return toast('ไฟล์ใหญ่เกินไป รับได้สูงสุด 300 KB');
  try { const source = await file.text(); JSON.parse(source); replaceSource(source); toast('เปิด ' + file.name + ' แล้ว'); }
  catch { toast('เปิดไฟล์ไม่ได้ กรุณาใช้ไฟล์ JSON ที่ถูกต้อง'); }
}
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (event) => { importFile(event.target.files[0]); event.target.value = ''; });
let dragDepth = 0;
document.addEventListener('dragenter', (event) => { if (event.dataTransfer?.types.includes('Files')) { event.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; } });
document.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').hidden = true; } });
document.addEventListener('drop', (event) => { if (event.dataTransfer?.files.length) { event.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true; importFile(event.dataTransfer.files[0]); } });
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 's') { event.preventDefault(); format(); }
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); live?.open(); }
});
function readShared() {
  const shared = readPlaygroundHash(location.hash);
  if (location.hash.startsWith('#json=')) history.replaceState(null, '', location.pathname + location.search);
  if (!shared) { if (location.hash.startsWith('#json=')) toast('ลิงก์พรีวิวไม่ถูกต้อง'); return null; }
  try { return JSON.stringify(JSON.parse(shared), null, 2); } catch { toast('ลิงก์พรีวิวไม่ถูกต้อง'); return null; }
}
/** Opening a shared link must never silently discard the visitor's own autosaved work. */
function keepCurrentWork(source, next) {
  if (!source?.trim() || source === next) return;
  const list = drafts(); if (list.some((item) => item.source === source)) return;
  if (list.length >= 12) { toast('เปิดลิงก์แล้ว · แบบร่างเต็ม งานก่อนหน้าย้อนกลับได้ด้วยปุ่ม ↶'); return; }
  list.unshift({ id: crypto.randomUUID(), name: 'งานก่อนเปิดลิงก์ ' + new Date().toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }), source });
  if (writeStorage(DRAFTS_KEY, JSON.stringify(list))) { renderDrafts(); toast('เปิดลิงก์แล้ว · เก็บงานเดิมไว้ในแบบร่าง'); }
}
window.addEventListener('hashchange', () => { const shared = readShared(); if (shared) { keepCurrentWork(input.value, shared); replaceSource(shared); } });
(async () => {
  renderDrafts(); const shared = readShared(), restored = readStorage(STORAGE_KEY);
  if (shared) keepCurrentWork(restored, shared);
  if (shared || restored) replaceSource(shared || restored, false); else await loadExample('receipt');
  committed = input.value; undoStack = []; redoStack = []; $('undo').disabled = true;
  live = mountLiveSend({
    getMessages: () => { try { return prepareFlexSend(JSON.parse(input.value)); } catch { return { valid: false, messages: [], errors: [{ message: 'แก้ JSON ให้ถูกต้องก่อนส่ง' }], warnings: [] }; } },
    render: renderChatHtml, toast, escape,
  });
})();
