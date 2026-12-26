/* ==========================================================
   EL FANNAN — المرحلة 1: النواة الشغالة
   واجهة عربية RTL + Supabase (قاعدة بيانات حقيقية + RLS)
   ========================================================== */
const SB_URL = 'https://usiqukvkevmlzcvvhxpa.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVzaXF1a3ZrZXZtbHpjdnZoeHBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyOTkyNzIsImV4cCI6MjExMzg3NTI3Mn0.PWwmK1N04NglXysIpZIpbxrxkD4ORbg26NJN3Wd1S2c';
const sb = window.supabase.createClient(SB_URL, SB_KEY);

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');

const S = {
  user: null, profile: null, shop: null, role: 'staff',
  branches: [], devices: [], items: [], sessions: [], invoices: [], cash: [],
  tab: 'home'
};

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => (Number(n) || 0);
const money = (n) => num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ts) => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dstr = (ts) => { const d = new Date(ts); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const isManager = () => S.role === 'owner' || S.role === 'manager';
const isOwner = () => S.role === 'owner';
const roleAr = (r) => ({ owner: 'مالك', manager: 'مدير', staff: 'موظف' }[r] || r);

function elapsed(sinceTs) {
  const ms = Date.now() - new Date(sinceTs).getTime();
  const s = Math.max(0, Math.floor(ms / 1000));
  return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
}
let toastTimer = null;
function toast(msg, kind = 'ok') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast ' + kind; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}
function showErr(e) { console.error(e); toast((e && (e.message || e.error_description || e.details)) || 'حصل خطأ', 'bad'); }

function openModal(html) {
  modalRoot.innerHTML = '<div class="overlay"><div class="sheet" data-stop="1">' + html + '</div></div>';
  modalRoot.querySelector('.overlay').addEventListener('click', (ev) => { if (ev.target.classList.contains('overlay')) closeModal(); });
  document.body.style.overflow = 'hidden';
}
function closeModal() { modalRoot.innerHTML = ''; document.body.style.overflow = ''; }

/* ---------- auth ---------- */
async function boot() {
  const { data } = await sb.auth.getSession();
  if (data && data.session) { S.user = data.session.user; await afterLogin(); }
  else renderLogin();
}

async function afterLogin() {
  const { data, error } = await sb.from('profiles').select('*, shops(name)').eq('id', S.user.id).maybeSingle();
  if (error) { showErr(error); }
  S.profile = data || null;
  if (!data || !data.shop_id) { renderOnboard(); return; }
  S.shop = data.shops || { name: 'محلي' };
  S.role = data.role || 'staff';
  await refreshAll();
  S.tab = 'home';
  renderShell();
}

async function refreshAll() {
  const [b, d, i, s, inv, c] = await Promise.all([
    sb.from('branches').select('*').order('created_at'),
    sb.from('devices').select('*, branches(name)').order('name'),
    sb.from('cafeteria_items').select('*').order('name'),
    sb.from('sessions').select('*, devices(name)').eq('status', 'open').order('started_at'),
    sb.from('invoices').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('cash_movements').select('*').order('created_at', { ascending: false }).limit(300)
  ]);
  const err = b.error || d.error || i.error || s.error || inv.error || c.error;
  if (err) showErr(err);
  S.branches = b.data || []; S.devices = d.data || []; S.items = i.data || [];
  S.sessions = s.data || []; S.invoices = inv.data || []; S.cash = c.data || [];
}

function renderLogin(mode = 'login') {
  app.innerHTML = `
  <div class="auth">
    <div class="brand center" style="justify-content:center;margin-bottom:14px">
      <div class="logo">ف</div>
      <div style="text-align:right"><b>الفنان</b><span>إدارة محل ألعاب وكافيتريا</span></div>
    </div>
    <div class="card">
      <div class="tabs">
        <button class="${mode === 'login' ? 'on' : ''}" data-act="auth-mode" data-id="login">تسجيل الدخول</button>
        <button class="${mode === 'signup' ? 'on' : ''}" data-act="auth-mode" data-id="signup">حساب جديد</button>
      </div>
      <form id="auth-form" data-mode="${mode}">
        ${mode === 'signup' ? '<div class="field"><label>اسمك</label><input name="name" required placeholder="مثال: عبدالرحمن"></div>' : ''}
        <div class="field"><label>الإيميل</label><input name="email" type="email" required dir="ltr" placeholder="you@example.com"></div>
        <div class="field"><label>الباسورد</label><input name="password" type="password" required minlength="6" dir="ltr" placeholder="6 حروف على الأقل"></div>
        <button class="btn-primary btn-block" type="submit">${mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
        <p class="small muted center" style="margin-top:12px">${mode === 'login' ? 'أول مرة؟ اضغط «حساب جديد».' : 'بعد إنشاء الحساب هتعمل محل باسمك وتختار البيانات التجريبية.'}</p>
      </form>
    </div>
  </div>`;
  document.getElementById('auth-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const btn = ev.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'لحظة...';
    try {
      if (ev.target.dataset.mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
        if (error) throw error;
        const { data } = await sb.auth.getUser();
        S.user = data.user; await afterLogin();
      } else {
        const { data, error } = await sb.auth.signUp({
          email: f.get('email'), password: f.get('password'),
          options: { data: { full_name: f.get('name') } }
        });
        if (error) throw error;
        if (!data.session) { toast('الحساب اتعمل — سجّل دخول بنفس البيانات', 'ok'); renderLogin('login'); return; }
        S.user = data.user; await afterLogin();
      }
    } catch (e) { showErr(e); btn.disabled = false; btn.textContent = mode === 'login' ? 'دخول' : 'إنشاء الحساب'; }
  };
}

function renderOnboard() {
  app.innerHTML = `
  <div class="auth">
    <div class="row between" style="margin-bottom:8px">
      <span class="small muted">${esc(S.user ? S.user.email : '')}</span>
      <button class="btn-sm btn-ghost" data-act="logout">خروج</button>
    </div>
    <div class="card">
      <h2>خطوة أخيرة: اعمل محلك</h2>
      <p class="muted small">المحل بيعزل بياناتك لوحده في قاعدة البيانات — مفيش محل تاني هيشوف حاجة.</p>
      <form id="shop-form">
        <div class="field"><label>اسم المحل</label><input name="name" required placeholder="مثال: الفنان جيمنج"></div>
        <div class="field"><label>اسم الفرع الأول</label><input name="branch" value="الفرع الرئيسي"></div>
        <button class="btn-primary btn-block" type="submit">إنشاء المحل</button>
      </form>
      <p class="small muted center" style="margin-top:10px">لو انت موظف عند محل موجود، اطلب من المالك يضيف إيميلك من شاشة «الفريق».</p>
    </div>
  </div>`;
  document.getElementById('shop-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const btn = ev.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'بينشئ...';
    const { error } = await sb.rpc('create_shop', { p_name: f.get('name'), p_branch: f.get('branch') || 'الفرع الرئيسي' });
    if (error) { showErr(error); btn.disabled = false; btn.textContent = 'إنشاء المحل'; return; }
    toast('المحل اتعمل');
    await afterLogin();
  };
}

/* ---------- shell ---------- */
const TABS = [
  ['home', 'الرئيسية', '🏠'], ['devices', 'الأجهزة', '🎮'], ['sessions', 'الجلسات', '⏱'],
  ['cafe', 'الكافيتريا', '🥤'], ['cash', 'الخزينة', '💰'], ['invoices', 'الفواتير', '🧾'], ['team', 'الفريق', '👥']
];

function renderShell() {
  const tabs = TABS.filter(t => t[0] !== 'cash' || isManager());
  app.innerHTML = `
    <div class="top">
      <div class="brand">
        <div class="logo">ف</div>
        <div><b>${esc(S.shop.name)}</b><span>${esc(S.profile.full_name || S.user.email)} · ${roleAr(S.role)}</span></div>
      </div>
      <button class="btn-sm btn-ghost" data-act="logout">خروج</button>
    </div>
    <div id="view"></div>
    <nav class="nav">
      ${tabs.map(t => `<button class="${S.tab === t[0] ? 'on' : ''}" data-act="tab" data-id="${t[0]}">
        <span class="ic">${t[2]}</span>${t[1]}</button>`).join('')}
    </nav>`;
  renderView();
  startTimer();
}

async function renderView() {
  const v = document.getElementById('view');
  if (S.tab === 'team') { v.innerHTML = await viewTeam(); bindStaffForm(); document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.id === S.tab)); return; }
  if (S.tab === 'home') v.innerHTML = viewHome();
  else if (S.tab === 'devices') v.innerHTML = viewDevices();
  else if (S.tab === 'sessions') v.innerHTML = viewSessions();
  else if (S.tab === 'cafe') v.innerHTML = viewCafe();
  else if (S.tab === 'cash') v.innerHTML = viewCash();
  else if (S.tab === 'invoices') v.innerHTML = viewInvoices();
  else if (S.tab === 'team') v.innerHTML = viewTeam();
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.id === S.tab));
}

function startTimer() {
  clearInterval(window.__t);
  window.__t = setInterval(() => {
    document.querySelectorAll('[data-since]').forEach(e => { e.textContent = elapsed(e.dataset.since); });
  }, 1000);
}

/* ---------- home ---------- */
function viewHome() {
  const todayInv = S.invoices.filter(i => i.created_at >= todayStart());
  const rev = todayInv.reduce((a, i) => a + num(i.total), 0);
  const cashIn = S.cash.filter(c => c.kind === 'in').reduce((a, c) => a + num(c.amount), 0);
  const cashOut = S.cash.filter(c => c.kind === 'out').reduce((a, c) => a + num(c.amount), 0);
  const busy = S.sessions.length;
  const free = S.devices.filter(d => d.status === 'free').length;
  const open = S.sessions.map(s => {
    const it = '';
    return `<div class="card" style="padding:12px">
      <div class="row between">
        <div><b>${esc(s.devices ? s.devices.name : 'جهاز')}</b>
          <div class="small muted">بدأ ${hhmm(s.started_at)} · ${money(s.hourly_price)}/ساعة</div></div>
        <div style="text-align:left"><div class="timer" data-since="${s.started_at}">${elapsed(s.started_at)}</div>
          <button class="btn-sm btn-primary" data-act="session" data-id="${s.id}">إدارة</button></div>
      </div></div>`;
  }).join('');

  return `
    <div class="grid three" style="margin-bottom:12px">
      <div class="stat brand"><div class="k">إيراد اليوم</div><div class="v">${money(rev)}</div></div>
      <div class="stat"><div class="k">جلسات مفتوحة</div><div class="v">${busy}</div></div>
      <div class="stat ok"><div class="k">أجهزة فاضية</div><div class="v">${free} / ${S.devices.length}</div></div>
    </div>
    ${isManager() ? `<div class="grid two" style="margin-bottom:12px">
      <div class="stat"><div class="k">رصيد الخزينة</div><div class="v">${money(cashIn - cashOut)}</div></div>
      <div class="stat"><div class="k">فواتير اليوم</div><div class="v">${todayInv.length}</div></div>
    </div>` : ''}
    <div class="card">
      <div class="row between" style="margin-bottom:8px"><h3 style="margin:0">شغال دلوقتي</h3>
        <button class="btn-sm" data-act="tab" data-id="devices">كل الأجهزة</button></div>
      ${open || '<p class="muted small">مفيش جلسات مفتوحة. افتح جلسة من شاشة الأجهزة.</p>'}
    </div>
    ${S.devices.length === 0 && isManager() ? `<div class="card center">
      <h3>مفيش أجهزة لسه</h3>
      <p class="muted small">تقدر تضيف أجهزة بإيدك من شاشة الأجهزة، أو تبدأ ببيانات تجريبية جاهزة (6 أجهزة + كافيتريا + فرع تاني).</p>
      <button class="btn-primary" data-act="seed">املأ بيانات تجريبية</button></div>` : ''}`;
}

boot();

/* ---------- devices ---------- */
function viewDevices() {
  const byBranch = {};
  S.devices.forEach(d => { const b = (d.branches && d.branches.name) || 'الفرع'; (byBranch[b] = byBranch[b] || []).push(d); });
  const sessionOf = (id) => S.sessions.find(s => s.device_id === id);
  let html = `<div class="row between" style="margin-bottom:10px"><h2 style="margin:0">الأجهزة</h2>
    ${isManager() ? '<button class="btn-sm btn-primary" data-act="new-device">+ جهاز</button>' : ''}</div>`;
  if (!S.devices.length) html += `<div class="card center muted">مفيش أجهزة. ${isManager() ? 'اضغط «+ جهاز».' : 'كلّم المدير.'}</div>`;
  for (const b of Object.keys(byBranch)) {
    html += `<div class="small muted" style="margin:10px 4px 6px">${esc(b)}</div><div class="grid two">`;
    html += byBranch[b].map(d => {
      const s = sessionOf(d.id);
      const st = s ? 'busy' : d.status;
      const label = s ? 'شغال' : d.status === 'free' ? 'فاضي' : d.status === 'busy' ? 'مشغول' : 'صيانة';
      return `<div class="dev ${st === 'busy' ? 'busy' : ''}">
        <div class="row between"><div class="nm">${esc(d.name)}</div>
          <span class="st ${st}">${label}</span></div>
        <div class="small muted">${esc(d.kind)} · ${money(d.hourly_price)}/ساعة</div>
        ${s ? `<div class="timer" data-since="${s.started_at}">${elapsed(s.started_at)}</div>
               <button class="btn-sm btn-primary" data-act="session" data-id="${s.id}">إدارة الجلسة</button>`
            : d.status === 'free'
              ? `<button class="btn-sm btn-primary" data-act="open-session" data-id="${d.id}">افتح جلسة</button>`
              : `<button class="btn-sm" data-act="toggle-device" data-id="${d.id}">${d.status === 'maintenance' ? 'رجّعه للخدمة' : 'وقفه للصيانة'}</button>`}
      </div>`;
    }).join('');
    html += `</div>`;
  }
  return html;
}

/* ---------- sessions ---------- */
function viewSessions() {
  const open = S.sessions.map(s => `<div class="card" style="padding:12px">
    <div class="row between">
      <div><b>${esc(s.devices ? s.devices.name : '')}</b>
        <div class="small muted">بدأ ${hhmm(s.started_at)} · ${money(s.hourly_price)}/ساعة</div></div>
      <div style="text-align:left"><div class="timer" data-since="${s.started_at}">${elapsed(s.started_at)}</div>
        <button class="btn-sm btn-primary" data-act="session" data-id="${s.id}">إدارة</button></div>
    </div></div>`).join('');
  const last = S.invoices.slice(0, 6).map(i => `<div class="item">
      <div><div class="t">${esc(i.number)} · ${esc(i.device_name || '')}</div>
        <div class="small muted">${dstr(i.created_at)} ${hhmm(i.created_at)} · ${num(i.minutes)} دقيقة</div></div>
      <div><b>${money(i.total)}</b></div></div>`).join('');
  return `<h2>الجلسات</h2>
    <div class="card"><h3 style="margin-top:0">مفتوحة الآن (${S.sessions.length})</h3>
      ${open || '<p class="muted small">مفيش جلسات مفتوحة.</p>'}</div>
    <div class="card"><h3 style="margin-top:0">آخر الفواتير</h3>
      ${last || '<p class="muted small">لسه مفيش فواتير.</p>'}</div>`;
}

/* ---------- cafeteria ---------- */
function viewCafe() {
  const rows = S.items.map(i => `<div class="item">
    <div><div class="t">${esc(i.name)}</div><div class="small muted">المخزون: ${i.stock}</div></div>
    <div class="row" style="gap:6px"><b>${money(i.price)}</b>
      ${isManager() ? `<button class="btn-sm" data-act="edit-item" data-id="${i.id}">تعديل</button>` : ''}</div></div>`).join('');
  return `<div class="row between" style="margin-bottom:10px"><h2 style="margin:0">الكافيتريا</h2>
    ${isManager() ? '<button class="btn-sm btn-primary" data-act="new-item">+ صنف</button>' : ''}</div>
    <div class="card">${rows || '<p class="muted small">مفيش أصناف لسه.</p>'}</div>`;
}

/* ---------- cash ---------- */
function viewCash() {
  if (!isManager()) return `<div class="card center"><h3>الخزينة</h3><p class="muted">الخزينة للمدير والمالك بس.</p></div>`;
  const cashIn = S.cash.filter(c => c.kind === 'in').reduce((a, c) => a + num(c.amount), 0);
  const cashOut = S.cash.filter(c => c.kind === 'out').reduce((a, c) => a + num(c.amount), 0);
  const rows = S.cash.map(c => `<div class="item">
      <div><div class="t">${esc(c.reason || (c.kind === 'in' ? 'قبض' : 'صرف'))}</div>
        <div class="small muted">${dstr(c.created_at)} ${hhmm(c.created_at)}</div></div>
      <div class="row" style="gap:8px"><span class="badge ${c.kind}">${c.kind === 'in' ? 'داخل' : 'خارج'}</span>
        <b>${money(c.amount)}</b></div></div>`).join('');
  return `<h2>الخزينة</h2>
    <div class="grid three" style="margin-bottom:12px">
      <div class="stat ok"><div class="k">الرصيد</div><div class="v">${money(cashIn - cashOut)}</div></div>
      <div class="stat"><div class="k">إجمالي القبض</div><div class="v">${money(cashIn)}</div></div>
      <div class="stat"><div class="k">إجمالي الصرف</div><div class="v">${money(cashOut)}</div></div>
    </div>
    <div class="row" style="margin-bottom:12px">
      <button class="btn-primary grow" data-act="cash" data-id="in">+ قبض</button>
      <button class="grow" data-act="cash" data-id="out">- صرف</button>
    </div>
    <div class="card"><h3 style="margin-top:0">الحركة</h3>${rows || '<p class="muted small">مفيش حركة لسه.</p>'}</div>`;
}

/* ---------- invoices ---------- */
function viewInvoices() {
  const rows = S.invoices.map(i => `<div class="item">
    <div><div class="t">${esc(i.number)} · ${esc(i.device_name || '')}</div>
      <div class="small muted">${dstr(i.created_at)} ${hhmm(i.created_at)} · ${num(i.minutes)} دقيقة</div></div>
    <div class="row" style="gap:8px"><b>${money(i.total)}</b>
      <button class="btn-sm" data-act="invoice" data-id="${i.id}">عرض</button></div></div>`).join('');
  return `<h2>الفواتير</h2><div class="card">${rows || '<p class="muted small">لسه مفيش فواتير.</p>'}</div>`;
}

/* ---------- team ---------- */
async function viewTeam() {
  const { data } = await sb.from('profiles').select('*').order('created_at');
  const people = data || [];
  const rows = people.map(p => `<div class="item">
    <div><div class="t">${esc(p.full_name || 'بدون اسم')} ${p.id === S.user.id ? '(انت)' : ''}</div>
      <div class="small muted">${roleAr(p.role)}</div></div>
    ${isOwner() && p.id !== S.user.id ? `<select class="btn-sm" data-act="set-role" data-id="${p.id}" style="width:auto">
        ${['owner', 'manager', 'staff'].map(r => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${roleAr(r)}</option>`).join('')}
      </select>` : `<span class="badge">${roleAr(p.role)}</span>`}</div>`).join('');
  return `<h2>الفريق</h2>
    <div class="card">${rows}</div>
    ${isOwner() ? `<div class="card">
      <h3 style="margin-top:0">إضافة موظف</h3>
      <p class="muted small">الموظف يعمل حساب الأول من شاشة «حساب جديد» في تطبيق المحل، وبعدها تحط إيميله هنا وتختار صلاحيته.</p>
      <form id="staff-form">
        <div class="field"><label>إيميل الموظف</label><input name="email" type="email" required dir="ltr" placeholder="staff@example.com"></div>
        <div class="field"><label>الصلاحية</label><select name="role">
          <option value="staff">موظف (جلسات وكافيتريا وفواتير)</option>
          <option value="manager">مدير (كل حاجة ما عدا تغيير المالك)</option></select></div>
        <button class="btn-primary btn-block" type="submit">إضافة</button>
      </form></div>` : ''}`;
}

/* ---------- actions ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  try {
    if (act === 'tab') { S.tab = id; await renderView(); return; }
    if (act === 'logout') { await sb.auth.signOut(); location.reload(); return; }
    if (act === 'auth-mode') { renderLogin(id); return; }
    if (act === 'close-modal') { closeModal(); return; }
    if (act === 'seed') {
      el.disabled = true; el.textContent = 'بيجهز...';
      const { error } = await sb.rpc('seed_demo');
      if (error) throw error;
      await refreshAll(); renderView(); toast('البيانات التجريبية جاهزة'); return;
    }
    if (act === 'open-session') {
      const { error } = await sb.rpc('open_session', { p_device: id });
      if (error) throw error;
      await refreshAll(); renderView(); toast('الجلسة بدأت'); return;
    }
    if (act === 'toggle-device') {
      const d = S.devices.find(x => x.id === id);
      const { error } = await sb.from('devices').update({ status: d.status === 'maintenance' ? 'free' : 'maintenance' }).eq('id', id);
      if (error) throw error;
      await refreshAll(); renderView(); return;
    }
    if (act === 'session') { await openSessionModal(id); return; }
    if (act === 'add-item') {
      const { error } = await sb.rpc('add_item', { p_session: el.dataset.sid, p_item: id, p_qty: 1 });
      if (error) throw error;
      await refreshAll(); await openSessionModal(el.dataset.sid); toast('اتضاف'); return;
    }
    if (act === 'close-form') { closeForm(el.dataset.sid); return; }
    if (act === 'invoice') { openInvoiceModal(S.invoices.find(i => i.id === id)); return; }
    if (act === 'print') { window.print(); return; }
    if (act === 'new-device') { deviceForm(); return; }
    if (act === 'new-item') { itemForm(); return; }
    if (act === 'edit-item') { itemForm(S.items.find(i => i.id === id)); return; }
    if (act === 'cash') { cashForm(id); return; }
  } catch (err) { showErr(err); }
});

document.addEventListener('change', async (e) => {
  const el = e.target.closest('[data-act="set-role"]');
  if (!el) return;
  const { error } = await sb.from('profiles').update({ role: el.value }).eq('id', el.dataset.id);
  if (error) { showErr(error); return; }
  toast('الصلاحية اتغيرت');
});

function bindStaffForm() {
  const f = document.getElementById('staff-form');
  if (!f) return;
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(f);
    const { error } = await sb.rpc('add_staff', { p_email: fd.get('email'), p_role: fd.get('role') });
    if (error) { showErr(error); return; }
    toast('الموظف اتضاف');
    const v = document.getElementById('view'); v.innerHTML = await viewTeam(); bindStaffForm();
  };
}

/* ---------- session modal ---------- */
async function openSessionModal(sid) {
  const s = S.sessions.find(x => x.id === sid);
  if (!s) { toast('الجلسة مش موجودة', 'bad'); return; }
  const { data: lines } = await sb.from('session_items').select('*').eq('session_id', sid).order('created_at');
  const items = lines || [];
  const itemsTotal = items.reduce((a, l) => a + num(l.unit_price) * l.qty, 0);
  const mins = Math.max(1, Math.ceil((Date.now() - new Date(s.started_at).getTime()) / 60000));
  const timeTotal = Math.round((mins / 60) * num(s.hourly_price) * 100) / 100;
  const total = Math.round((timeTotal + itemsTotal) * 100) / 100;

  openModal(`
    <div class="sheet-head"><h3 style="margin:0">جلسة ${esc(s.devices ? s.devices.name : '')}</h3>
      <button class="x" data-act="close-modal">✕</button></div>
    <div class="grid two" style="margin-bottom:10px">
      <div class="stat"><div class="k">الوقت</div><div class="v timer" data-since="${s.started_at}">${elapsed(s.started_at)}</div></div>
      <div class="stat"><div class="k">الحساب الحالي</div><div class="v">${money(total)}</div></div>
    </div>
    <div class="card" style="padding:10px">
      <div class="small muted" style="margin-bottom:6px">الوقت ${num(mins)} دقيقة × ${money(s.hourly_price)}/ساعة = ${money(timeTotal)}</div>
      ${items.map(l => `<div class="item"><div>${esc(l.item_name)} × ${l.qty}</div><b>${money(num(l.unit_price) * l.qty)}</b></div>`).join('') || '<p class="muted small">مفيش طلبات كافيتريا على الجلسة.</p>'}
    </div>
    <h3 style="margin:12px 0 6px">أضف من الكافيتريا</h3>
    <div class="grid two">${S.items.filter(i => i.stock > 0).map(i => `
      <button class="btn-sm" data-act="add-item" data-id="${i.id}" data-sid="${s.id}">${esc(i.name)} · ${money(i.price)}</button>`).join('') || '<p class="muted small">مفيش أصناف متاحة.</p>'}
    </div>
    <button class="btn-primary btn-block" style="margin-top:14px" data-act="close-form" data-sid="${s.id}">اقفل الجلسة وطلّع الفاتورة</button>
  `);
}

function closeForm(sid) {
  const s = S.sessions.find(x => x.id === sid);
  const mins = Math.max(1, Math.ceil((Date.now() - new Date(s.started_at).getTime()) / 60000));
  const timeTotal = Math.round((mins / 60) * num(s.hourly_price) * 100) / 100;
  openModal(`
    <div class="sheet-head"><h3 style="margin:0">قفل الجلسة</h3><button class="x" data-act="close-modal">✕</button></div>
    <p class="muted small">الوقت: ${num(mins)} دقيقة = ${money(timeTotal)} (الكافيتريا بتتحسب تلقائي)</p>
    <form id="close-form">
      <div class="field"><label>طريقة الدفع</label><select name="method">
        <option value="cash">كاش</option><option value="wallet">محفظة إلكترونية</option><option value="visa">فيزا</option></select></div>
      <div class="field"><label>المدفوع (سيبه فاضي لو اتدفع كامل)</label><input name="paid" type="number" step="0.5" min="0" placeholder="اتركه فاضي = المبلغ كامل"></div>
      <button class="btn-primary btn-block" type="submit">تأكيد القفل</button>
    </form>`);
  document.getElementById('close-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const btn = ev.target.querySelector('button'); btn.disabled = true; btn.textContent = 'بيقفل...';
    const paid = f.get('paid') === '' ? null : Number(f.get('paid'));
    const { data, error } = await sb.rpc('close_session', { p_session: sid, p_method: f.get('method'), p_paid: paid });
    if (error) { showErr(error); btn.disabled = false; btn.textContent = 'تأكيد القفل'; return; }
    await refreshAll();
    renderView();
    openInvoiceModal(Array.isArray(data) ? data[0] : data);
  };
}

function openInvoiceModal(inv) {
  if (!inv) return;
  const lines = []; // الفاتورة بتحفظ الإجماليات
  openModal(`
    <div class="sheet-head"><h3 style="margin:0">فاتورة</h3><button class="x" data-act="close-modal">✕</button></div>
    <div class="inv">
      <div class="center"><b>${esc(S.shop.name)}</b><div class="small muted">${dstr(inv.created_at)} · ${hhmm(inv.created_at)}</div></div>
      <div class="hr"></div>
      <div class="row between"><span>رقم الفاتورة</span><b>${esc(inv.number)}</b></div>
      <div class="row between"><span>الجهاز</span><b>${esc(inv.device_name || '')}</b></div>
      <div class="row between"><span>الوقت</span><b>${num(inv.minutes)} دقيقة · ${money(inv.time_total)}</b></div>
      <div class="row between"><span>كافيتريا</span><b>${money(inv.items_total)}</b></div>
      <div class="hr"></div>
      <div class="row between"><b>الإجمالي</b><b style="font-size:20px">${money(inv.total)}</b></div>
      <div class="row between"><span>المدفوع</span><b>${money(inv.paid)}</b></div>
      <div class="row between"><span>طريقة الدفع</span><b>${({ cash: 'كاش', visa: 'فيزا', wallet: 'محفظة' })[inv.payment_method] || inv.payment_method}</b></div>
    </div>
    <div class="row no-print" style="margin-top:14px">
      <button class="btn-primary grow" data-act="print">طباعة / PDF</button>
      <button class="grow" data-act="close-modal">تم</button>
    </div>`);
}

/* ---------- forms ---------- */
function deviceForm() {
  openModal(`
    <div class="sheet-head"><h3 style="margin:0">جهاز جديد</h3><button class="x" data-act="close-modal">✕</button></div>
    <form id="dev-form">
      <div class="field"><label>اسم الجهاز</label><input name="name" required placeholder="PS5-6"></div>
      <div class="field"><label>النوع</label><select name="kind">
        <option>PS5</option><option>PS4</option><option>PC</option><option>Xbox</option></select></div>
      <div class="field"><label>سعر الساعة (ج.م)</label><input name="price" type="number" step="0.5" min="0" value="40" required></div>
      <div class="field"><label>الفرع</label><select name="branch">${S.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></div>
      <button class="btn-primary btn-block" type="submit">حفظ</button>
    </form>`);
  document.getElementById('dev-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const { error } = await sb.from('devices').insert({
      name: f.get('name'), kind: f.get('kind'), hourly_price: Number(f.get('price')),
      branch_id: f.get('branch'), status: 'free'
    });
    if (error) { showErr(error); return; }
    closeModal(); await refreshAll(); renderView(); toast('الجهاز اتضاف');
  };
}

function itemForm(it) {
  openModal(`
    <div class="sheet-head"><h3 style="margin:0">${it ? 'تعديل صنف' : 'صنف جديد'}</h3><button class="x" data-act="close-modal">✕</button></div>
    <form id="item-form">
      <div class="field"><label>الاسم</label><input name="name" required value="${it ? esc(it.name) : ''}"></div>
      <div class="field"><label>السعر (ج.م)</label><input name="price" type="number" step="0.5" min="0" required value="${it ? it.price : ''}"></div>
      <div class="field"><label>المخزون</label><input name="stock" type="number" step="1" min="0" required value="${it ? it.stock : 0}"></div>
      <button class="btn-primary btn-block" type="submit">حفظ</button>
    </form>`);
  document.getElementById('item-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const row = { name: f.get('name'), price: Number(f.get('price')), stock: Number(f.get('stock')) };
    const q = it ? sb.from('cafeteria_items').update(row).eq('id', it.id) : sb.from('cafeteria_items').insert(row);
    const { error } = await q;
    if (error) { showErr(error); return; }
    closeModal(); await refreshAll(); renderView(); toast('اتحفظ');
  };
}

function cashForm(kind) {
  openModal(`
    <div class="sheet-head"><h3 style="margin:0">${kind === 'in' ? 'قبض' : 'صرف'}</h3><button class="x" data-act="close-modal">✕</button></div>
    <form id="cash-form">
      <div class="field"><label>المبلغ (ج.م)</label><input name="amount" type="number" step="0.5" min="0.5" required></div>
      <div class="field"><label>السبب</label><input name="reason" placeholder="${kind === 'in' ? 'مثال: دفعة مقدمة' : 'مثال: شراء بيبسي'}" required></div>
      <button class="btn-primary btn-block" type="submit">حفظ</button>
    </form>`);
  document.getElementById('cash-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const { error } = await sb.rpc('add_cash', { p_kind: kind, p_amount: Number(f.get('amount')), p_reason: f.get('reason') });
    if (error) { showErr(error); return; }
    closeModal(); await refreshAll(); renderView(); toast('اتسجلت');
  };
}
