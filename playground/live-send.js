export function mountLiveSend({ getMessages, render, toast, escape: esc }) {
  const $ = (id) => document.getElementById(id), dialog = $('send-dialog'), content = $('live-content');
  const base = new URL('./', location.href), inviteToken = new URLSearchParams(location.search).get('invite');
  let config, session = { user: null }, invite, inviteError = '', activeInvite = null, acceptedInvite = '';
  let selected = 'self', prepared, pending, error = '', sending = false, busy = false, polling;
  let statusMessage = '', version = 0;
  const UNCERTAIN = ['SEND_UNCERTAIN', 'SEND_PENDING', 'LINE_UNAVAILABLE', 'UNAVAILABLE', 'SERVER_ERROR'];
  const describe = (e) => {
    const list = Array.isArray(e.details) ? e.details.slice(0, 8).filter((item) => item && (item.message || item.path)) : [];
    return { text: e.message, details: list.map((item) => ({ path: String(item.path ?? ''), message: String(item.message ?? '') })) };
  };
  let errorDetails = [];
  const endpoint = (path) => new URL(path.replace(/^\//, ''), base);
  const date = (value) => new Date(value).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  async function api(path, options = {}) {
    const headers = new Headers(options.headers);
    if (options.method && options.method !== 'GET') { headers.set('content-type', 'application/json'); headers.set('x-csrf-token', session.csrf ?? ''); }
    let response;
    try { response = await fetch(endpoint(path), { ...options, headers, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) }); }
    catch { const e = new Error('ติดต่อเซิร์ฟเวอร์ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'); e.code = 'NETWORK'; throw e; }
    let data;
    try { data = await response.json(); } catch { const e = new Error('ระบบส่งยังไม่พร้อมใช้งาน'); e.code = 'UNAVAILABLE'; throw e; }
    if (!response.ok) { const e = new Error(data.message ?? 'เกิดข้อผิดพลาด'); e.code = data.code; e.details = data.details; throw e; }
    return data;
  }
  const authLink = () => endpoint('auth/line' + (inviteToken ? '?invite=' + encodeURIComponent(inviteToken) : '')).href;
  function account() {
    return '<div class="account-row"><span class="avatar" aria-hidden="true">' + esc(Array.from(session.user.name)[0] ?? '?') + '</span><div><b>' + esc(session.user.name) + '</b><small>' +
      (session.user.friend ? 'เชื่อมต่อแล้ว · เพิ่มเพื่อน OA แล้ว' : 'เชื่อมต่อแล้ว · รอเพิ่มเพื่อน OA') +
      '</small></div><button class="text-btn" data-action="logout">ออกจากระบบ</button></div>';
  }
  function friendStep() {
    return '<div class="live-notice"><b>อีกขั้นเดียว เพิ่มเพื่อนเพื่อรับข้อความ</b><small>เปิด LINE เพิ่มเพื่อนหรือเลิกบล็อก OA แล้วกลับมากดตรวจอีกครั้ง</small></div>' +
      '<a class="btn primary full" href="' + esc(config.addFriendUrl) + '" target="_blank" rel="noopener noreferrer">เพิ่มเพื่อนใน LINE</a><button class="btn full" data-action="friend">เพิ่มแล้ว ตรวจอีกครั้ง</button>';
  }
  function permissions() {
    return session.grants?.length ? '<div class="permissions-title">คนที่คุณอนุญาตให้ส่งทดสอบ</div>' +
      session.grants.map((item) => '<div class="permission-row"><span>' + esc(item.name) + '</span><button class="text-btn" data-revoke="' + esc(item.id) + '">ถอนสิทธิ์</button></div>').join('') : '';
  }
  function renderContent() {
    if (!dialog.open) return;
    const detailList = errorDetails.length ? '<ul class="live-details">' + errorDetails.map((item) => '<li>' + (item.path ? '<code>' + esc(item.path) + '</code> ' : '') + esc(item.message) + '</li>').join('') + '</ul>' : '';
    const notice = error ? '<div class="live-notice error" role="alert">' + esc(error) + detailList + '</div>' : statusMessage ? '<div class="live-notice success" role="status">' + esc(statusMessage) + '</div>' : '';
    if (!config) { content.innerHTML = '<p role="status">กำลังตรวจการเชื่อมต่อ…</p>'; return; }
    if (!config.enabled) {
      content.innerHTML = '<div class="connect-hero"><span class="line-mark">L</span><div><h3>พรีวิวได้ พร้อมต่อยอดสู่แชตจริง</h3><p>' +
        (config.backend === false ? 'เว็บนี้เป็นเวอร์ชันพรีวิวอย่างเดียว ยังไม่มีเซิร์ฟเวอร์สำหรับส่งจริง' : 'เซิร์ฟเวอร์พร้อมแล้ว แต่เจ้าของเว็บยังไม่ได้ใส่ค่าการเชื่อมต่อ LINE') + '</p></div></div>' +
        '<p>เจ้าของเว็บตั้งค่าการเชื่อมต่อ LINE ครั้งเดียว จากนั้นทุกคนจะล็อกอินและส่งทดสอบได้ โดยไม่ต้องกรอก token เอง</p>' +
        '<div class="steps"><div class="step"><b>เชื่อมต่อ LINE</b>ใช้บัญชีของคุณ</div><div class="step"><b>เพิ่มเพื่อน OA</b>รับข้อความทดสอบ</div><div class="step"><b>กดส่ง</b>ดูผลบนแอปจริง</div></div>' +
        '<a class="btn primary full" href="./setup.html" target="_blank" rel="noopener noreferrer">วิธีเปิดระบบส่งจริงสำหรับเจ้าของเว็บ</a><button class="btn full" data-action="refresh">ตรวจการเชื่อมต่ออีกครั้ง</button>' + notice;
      return;
    }
    if (!session.user) {
      content.innerHTML = '<div class="connect-hero"><span class="line-mark">L</span><div><h3>' + (invite ? 'คุณได้รับคำเชิญจาก ' + esc(invite.ownerName) : 'ให้การ์ดนี้ไปอยู่ใน LINE ของคุณ') +
        '</h3><p>เชื่อมต่อครั้งแรก แล้วส่งทดสอบได้จากที่นี่</p></div></div>' +
        (inviteError ? '<div class="live-notice error">' + esc(inviteError) + '</div>' : '') +
        '<div class="steps"><div class="step"><b>ล็อกอิน</b>ผ่านหน้า LINE</div><div class="step"><b>เพิ่มเพื่อน</b>รับข้อความจาก OA</div><div class="step"><b>พร้อมแล้ว</b>กลับมาที่งานเดิม</div></div>' +
        '<a class="btn primary full" href="' + esc(authLink()) + '">เชื่อมต่อด้วย LINE</a><p>ใช้ข้อมูลชื่อและบัญชี LINE เพื่อระบุผู้รับ แบบร่างของคุณยังอยู่บนเบราว์เซอร์นี้</p>' + notice;
      return;
    }
    $('connect-label').textContent = session.user.name;
    if (inviteToken && !acceptedInvite) {
      content.innerHTML = account() + (inviteError ? '<div class="live-notice error">' + esc(inviteError) + '</div>' :
        invite?.own ? '<div class="live-notice">บัญชีนี้เป็นผู้สร้างคำเชิญ ส่งลิงก์ให้เพื่อนเปิดบน LINE ของเขาเพื่อเพิ่มเป็นผู้รับ</div>' :
        !invite ? '<p>กำลังอ่านคำเชิญ…</p>' : '<h3>รับข้อความทดสอบจาก ' + esc(invite.ownerName) + '</h3><p>เมื่อยืนยัน ผู้ส่งคนนี้จะส่ง Flex ทดสอบจาก OA เข้าบัญชีของคุณได้ คุณถอนสิทธิ์ได้จากหน้านี้ทุกเมื่อ</p>' +
          (session.user.friend ? '<label class="consent-label"><input id="invite-consent" type="checkbox"><span>ฉันยินยอมรับข้อความทดสอบจาก ' + esc(invite.ownerName) + '</span></label><button class="btn primary full" data-action="accept" disabled>ยืนยันเป็นผู้รับทดสอบ</button>' : friendStep())) + notice + permissions();
      return;
    }
    if (acceptedInvite) {
      content.innerHTML = account() + '<div class="live-notice success"><b>เชื่อมต่อผู้รับเรียบร้อย</b><small>' + esc(acceptedInvite) + ' เลือกส่งข้อความทดสอบให้คุณได้แล้ว</small></div>' + permissions() +
        '<button class="btn full" data-action="start-own">สร้าง Flex ของฉันบ้าง</button>' + notice;
      return;
    }
    if (!session.user.friend) { content.innerHTML = account() + friendStep() + notice + permissions(); return; }
    const messages = pending?.messages ?? prepared?.messages ?? [], valid = messages.length > 0;
    const recipients = session.recipients ?? [];
    if (!recipients.some((item) => item.id === selected)) selected = 'self';
    content.innerHTML = account() +
      '<label class="field-label" for="recipient">ส่งข้อความนี้ให้</label><div class="recipient-controls"><select id="recipient" class="field-input"' + (pending ? ' disabled' : '') + '>' +
      recipients.map((item) => '<option value="' + esc(item.id) + '"' + (item.id === selected ? ' selected' : '') + '>' + esc(item.self ? 'ฉันเอง · ' + item.name : item.name) + '</option>').join('') + '</select>' +
      (selected !== 'self' && !pending ? '<button class="text-btn" data-revoke="' + esc(selected) + '">นำออก</button>' : '') + '</div>' +
      (valid ? '<div class="send-preview">' + render(messages) + '</div><div class="send-summary"><span>' + messages.length + ' Flex Message · ผู้รับ 1 คน</span><span>ผ่านการตรวจเบื้องต้น</span></div>' :
        '<div class="live-notice error">ยังส่งไม่ได้ กรุณาแก้ JSON หรือปัญหาที่แสดงในพื้นที่ทำงานก่อน</div>') +
      notice + '<button class="btn primary full" data-action="send"' + (!valid || sending ? ' disabled' : '') + '>' +
      (sending ? 'กำลังส่งให้ LINE…' : pending ? 'ลองซ้ำด้วยคำขอเดิม' : 'ส่ง Flex จริง') + '</button>' +
      '<p>ส่งจาก OA ที่เชื่อมกับเว็บนี้ LINE จะตรวจข้อความอีกครั้งก่อนส่ง การรับคำขอสำเร็จยังไม่ยืนยันว่าข้อความถึงผู้รับ</p>' +
      (pending ? '<button class="text-btn" data-action="clear-pending">ตรวจใน LINE แล้ว เริ่มคำขอใหม่</button>' : '') +
      '<hr class="sheet-separator"><b>ให้เพื่อนช่วยดูบนเครื่องจริง</b><p>เพื่อนเปิดลิงก์ ล็อกอิน และกดยินยอม รายชื่อจะเข้ามาที่นี่อัตโนมัติ เพิ่มได้สูงสุด 10 คน</p>' +
      '<button class="btn full" data-action="invite">สร้างลิงก์เชิญผู้รับ</button>' +
      (activeInvite ? '<div class="invite-result"><canvas id="invite-qr" aria-label="QR เชิญผู้รับทดสอบ"></canvas><div><input id="invite-url" class="field-input" readonly aria-label="ลิงก์เชิญ" value="' + esc(activeInvite.url) +
        '"><button class="text-btn" data-action="copy-invite">คัดลอกลิงก์เชิญ</button><small>ใช้ได้ถึง ' + date(activeInvite.expiresAt) + ' · ใช้ได้ 1 ครั้ง</small></div></div>' : '') +
      '<p>โควตาทดสอบร่วมของเว็บวันนี้: ' + (session.usage?.used ?? 0) + ' / ' + config.dailyLimit + ' ครั้ง · รอบวัน UTC</p>' + permissions();
    if (activeInvite) import('./qr.js').then(({ drawQr }) => {
      const canvas = $('invite-qr'); if (canvas) return drawQr(canvas, activeInvite.url);
    }).catch(() => { toast('แสดง QR ไม่สำเร็จ ใช้ปุ่มคัดลอกลิงก์ได้ครับ'); });
  }
  async function refresh() {
    const mine = ++version;
    let nextConfig, nextSession;
    try { nextConfig = await api('api/live/config'); }
    catch (e) {
      if (e.code === 'UNAVAILABLE') { if (mine === version) { config = { enabled: false, backend: false }; session = { user: null }; } return; }
      throw e;
    }
    nextSession = nextConfig.enabled ? await api('api/live/session') : { user: null };
    if (mine !== version) return; // a newer refresh or mutation already updated state
    config = nextConfig; session = nextSession;
    $('connect-label').textContent = session.user?.name ?? 'เชื่อมต่อ LINE';
    if (inviteToken && !acceptedInvite && config.enabled) {
      try { invite = await api('api/live/invite?token=' + encodeURIComponent(inviteToken)); inviteError = ''; }
      catch (e) { inviteError = e.message; }
    }
  }
  async function open(initialError = '') {
    if (!dialog.open) dialog.showModal();
    prepared = getMessages(); error = typeof initialError === 'string' ? initialError : ''; errorDetails = []; statusMessage = ''; renderContent();
    try { await refresh(); }
    catch { config ??= { enabled: false }; error = 'ยังเชื่อมต่อระบบส่งไม่ได้ ลองตรวจการเชื่อมต่ออีกครั้ง'; }
    renderContent(); startPolling();
  }
  function startPolling() {
    clearInterval(polling);
    polling = setInterval(async () => {
      if (!dialog.open || document.hidden || !session.user || busy || sending || !activeInvite) return;
      if (activeInvite.expiresAt <= Date.now()) { activeInvite = null; statusMessage = 'ลิงก์เชิญหมดอายุแล้ว สร้างใหม่ได้เมื่อต้องการ'; renderContent(); return; }
      const mine = version, known = new Set((session.recipients ?? []).map((item) => item.id));
      try {
        const next = await api('api/live/session');
        if (mine !== version || busy || sending) return; // stale: an action changed state while polling
        session = next;
        if (!next.user) { activeInvite = null; error = 'การเชื่อมต่อหมดอายุ กรุณาเชื่อมต่อ LINE อีกครั้ง'; renderContent(); return; }
        const added = (next.recipients ?? []).find((item) => !known.has(item.id));
        if (added) {
          activeInvite = null; selected = added.id; error = ''; errorDetails = [];
          statusMessage = added.name + ' ยืนยันเป็นผู้รับแล้ว เลือกไว้ให้แล้ว กดส่งได้เลย';
          toast(added.name + ' พร้อมรับข้อความทดสอบ');
        }
        renderContent();
      } catch { /* polling never claims successful registration */ }
    }, 4000);
  }
  dialog.addEventListener('close', () => clearInterval(polling));
  content.addEventListener('change', (event) => {
    if (event.target.id === 'recipient') { selected = event.target.value; statusMessage = ''; error = ''; renderContent(); }
    if (event.target.id === 'invite-consent') content.querySelector('[data-action="accept"]').disabled = !event.target.checked;
  });
  content.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action], [data-revoke]'); if (!button || busy || sending) return;
    const action = button.dataset.action;
    if (action === 'copy-invite') {
      try { await navigator.clipboard.writeText(activeInvite.url); toast('คัดลอกลิงก์เชิญแล้ว'); } catch { $('invite-url').select(); toast('เลือกลิงก์ไว้ให้แล้ว กดคัดลอกได้เลย'); } return;
    }
    if (action === 'clear-pending') { pending = undefined; error = ''; prepared = getMessages(); renderContent(); return; }
    if (action === 'start-own') {
      acceptedInvite = ''; history.replaceState(null, '', location.pathname + location.hash); location.reload(); return;
    }
    busy = true; version++; button.disabled = true; error = ''; errorDetails = []; statusMessage = '';
    try {
      if (button.dataset.revoke) {
        await api('api/live/recipients/' + encodeURIComponent(button.dataset.revoke), { method: 'DELETE' });
        await refresh(); statusMessage = 'นำออกและยกเลิกสิทธิ์เรียบร้อยแล้ว';
      } else if (action === 'refresh') await refresh();
      else if (action === 'logout') {
        await api('api/live/logout', { method: 'POST' }); session = { user: null }; pending = undefined; activeInvite = null; $('connect-label').textContent = 'เชื่อมต่อ LINE';
      } else if (action === 'friend') {
        const data = await api('api/live/friendship', { method: 'POST' }); session.user.friend = data.friend;
        if (!data.friend) error = 'ยังไม่พบการเพิ่มเพื่อน ลองตรวจว่าเพิ่ม OA ถูกบัญชีและไม่ได้บล็อกอยู่';
      } else if (action === 'invite') {
        activeInvite = await api('api/live/invites', { method: 'POST' });
      } else if (action === 'accept') {
        if (!$('invite-consent')?.checked) return;
        const data = await api('api/live/invite/accept', { method: 'POST', body: JSON.stringify({ token: inviteToken, consent: true }) });
        acceptedInvite = data.ownerName;
        history.replaceState(null, '', location.pathname + location.hash);
        await refresh();
      } else if (action === 'send') {
        if (!pending) {
          if (!prepared?.valid) return;
          pending = { requestId: crypto.randomUUID(), recipientId: selected, messages: structuredClone(prepared.messages) };
        }
        sending = true; renderContent();
        try {
          await api('api/live/send', { method: 'POST', body: JSON.stringify(pending) });
          pending = undefined; statusMessage = 'LINE รับคำขอแล้ว เปิดแอป LINE เพื่อตรวจข้อความได้เลย';
          toast('LINE รับคำขอส่งแล้ว');
          try { await refresh(); } catch { /* preserve confirmed acceptance */ }
        } catch (e) {
          const uncertain = UNCERTAIN.includes(e.code) || e.code === 'NETWORK' || !e.code;
          if (!uncertain) pending = undefined;
          ({ text: error, details: errorDetails } = describe(e));
          if (uncertain) error += ' ระบบจะใช้คำขอเดิมเมื่อกดลองซ้ำ จึงไม่ส่งซ้ำ';
          if (e.code === 'LOGIN_REQUIRED') { session = { user: null }; $('connect-label').textContent = 'เชื่อมต่อ LINE'; }
        } finally { sending = false; }
      }
    } catch (e) {
      ({ text: error, details: errorDetails } = describe(e));
      if (e.code === 'LOGIN_REQUIRED') { session = { user: null }; $('connect-label').textContent = 'เชื่อมต่อ LINE'; }
    } finally { busy = false; renderContent(); startPolling(); }
  });
  $('connect').addEventListener('click', open); $('open-send').addEventListener('click', open);
  const query = new URLSearchParams(location.search);
  const authError = query.get('auth_error');
  let authMessage = '';
  if (authError) {
    authMessage = authError === 'cancelled' ? 'ยกเลิกการเชื่อมต่อ LINE แล้ว กดเชื่อมต่ออีกครั้งได้ทุกเมื่อ' :
      authError === 'invite' ? 'ลิงก์เชิญหมดอายุหรือถูกใช้แล้ว ขอให้ผู้ส่งสร้างลิงก์ใหม่' :
      authError === 'state' ? 'หน้าเชื่อมต่อหมดเวลาหรือเปิดจากแท็บอื่น กรุณากดเชื่อมต่อใหม่จากหน้านี้' :
      'เชื่อมต่อ LINE ไม่สำเร็จ กรุณาลองใหม่ หรือให้เจ้าของเว็บตรวจการตั้งค่า';
    query.delete('auth_error'); history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + location.hash);
  }
  refresh().then(() => {
    if (inviteToken || authMessage || query.has('connected')) {
      open(authMessage);
      if (query.has('connected')) toast('เชื่อมต่อ LINE แล้ว');
      query.delete('connected'); if (!inviteToken) history.replaceState(null, '', location.pathname + location.hash);
    }
  }).catch(() => { config ??= { enabled: false }; if (inviteToken || authMessage) open(authMessage); });
  return { open, invalidate() { prepared = undefined; } };
}
