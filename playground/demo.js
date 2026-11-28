import { createLiffClient, mountDevtools } from './lib/index.js';

const liff = createLiffClient({ liffId: '2000000000-demo', mock: true });
const devtools = mountDevtools(liff, { open: window.innerWidth > 900 });
window.liff = liff;
window.devtools = devtools;

const $ = (id) => document.getElementById(id);
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const examples = {};
const load = async (name) => (examples[name] ??= await (await fetch(`./examples/${name}.json`)).json());

function setResult(text, error = false) {
  const el = $('result');
  el.textContent = text;
  el.className = `result${error ? ' err' : ''}`;
}

async function renderProfile() {
  const el = $('profile');
  if (!liff.isLoggedIn()) {
    el.innerHTML = `<div class="ph">?</div><div><div class="name">Not logged in</div><div class="sub">${liff.isInClient() ? 'In LINE app' : 'External browser'} · <a href="#" id="login">Log in</a></div></div>`;
    $('login').addEventListener('click', (e) => {
      e.preventDefault();
      liff.login();
    });
    return;
  }
  try {
    const p = await liff.getProfile();
    const avatar = `<div class="ph">${escape((p.displayName.trim()[0] ?? '?').toUpperCase())}</div>`;
    el.innerHTML = `${avatar}<div><div class="name">${escape(p.displayName)}</div><div class="sub">${escape(liff.getOS())} · ${liff.isInClient() ? 'In LINE app' : 'External browser'}</div></div>`;
  } catch (error) {
    el.innerHTML = `<div class="ph">!</div><div><div class="name">Profile unavailable</div><div class="sub">${escape(error.code)} — ${escape(error.message)}</div></div>`;
  }
}

document.querySelectorAll('[data-act]').forEach((btn) =>
  btn.addEventListener('click', async () => {
    const act = btn.dataset.act;
    try {
      if (act === 'receipt') {
        await liff.sendMessages([await load('receipt')]);
        setResult('✓ Receipt sent. Check the devtools panel.');
      } else if (act === 'share') {
        const result = await liff.shareTargetPicker([await load('products')]);
        setResult(result ? '✓ Shared with friends.' : 'Share cancelled.');
      } else {
        await liff.sendMessages([await load('broken')]);
      }
    } catch (error) {
      if (error.code === 'FLEX_VALIDATION_FAILED') {
        setResult(`⛔ Blocked before sending: ${error.errors.length} errors. Open the dx panel to see exactly where.`, true);
      } else {
        setResult(`✖ ${error.code}: ${error.message}`, true);
      }
    }
  }),
);

liff.subscribe((event) => {
  if (event.type === 'state') {
    setResult('');
    renderProfile();
  }
});

await liff.init();
renderProfile();

// ?autoplay → send a receipt and a broken card on load (used for screenshots and quick demos).
if (new URLSearchParams(location.search).has('autoplay')) {
  devtools.open();
  document.querySelector('[data-act=receipt]').click();
  setTimeout(() => document.querySelector('[data-act=broken]').click(), 150);
}
