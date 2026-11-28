// Shows real server status and fills in this site's origin. Reads only the public config endpoint.
const box = document.getElementById('live-check');
const origin = location.origin;
if (location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  for (const el of document.querySelectorAll('[data-origin-template]')) el.textContent = el.dataset.originTemplate.replace('{origin}', origin);
}
function show(kind, text) { box.className = 'live-check ' + kind; box.textContent = text; }
fetch(new URL('api/live/config', new URL('./', location.href)), { cache: 'no-store', credentials: 'same-origin' })
  .then(async (response) => {
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || typeof data.enabled !== 'boolean') return show('off', 'ยังไม่พบเซิร์ฟเวอร์ส่งจริงบนเว็บนี้ · หน้านี้น่าจะเปิดจาก static hosting เช่น GitHub Pages ทำตามขั้นตอนด้านล่างบนเซิร์ฟเวอร์ของคุณ');
    if (data.enabled) return show('on', '✓ ระบบส่งจริงพร้อมใช้งาน · โควตาทั้งเว็บ ' + data.dailyLimit + ' ครั้งต่อวัน');
    show('warn', 'พบเซิร์ฟเวอร์แล้ว แต่ยังขาดค่า LINE ใน .env · ใส่ให้ครบ 4 ค่า แล้วรีสตาร์ต');
  })
  .catch(() => show('off', 'ตรวจสถานะเซิร์ฟเวอร์ไม่ได้ · ตรวจอินเทอร์เน็ตหรือรันด้วย npm run playground:live'));
