import { api } from './api.js';
import {
  ROLE_META,
  MODULE_LABELS,
  MODULE_ICONS,
  escapeHtml,
  calcAge,
  fmtDateLong,
  initials,
  toast,
  openForm,
} from './ui.js';
import * as adminViews from './views/admin.js';
import * as parentViews from './views/parent.js';
import * as nurseViews from './views/nurse.js';
import * as pharmacyViews from './views/pharmacy.js';
import * as arsViews from './views/ars.js';
import * as teamViews from './views/team.js';

const app = document.getElementById('app');

let demoAccounts = null;

async function loadDemoAccounts() {
  if (demoAccounts) return demoAccounts;
  try {
    const data = await api.get('/api/demo-accounts');
    demoAccounts = Array.isArray(data.accounts) ? data.accounts : [];
  } catch {
    demoAccounts = [];
  }
  return demoAccounts;
}

const VIEWS = {
  admin: {
    dashboard: adminViews.dashboard,
    users: adminViews.users,
    children: adminViews.children,
    team: teamViews.team,
  },
  parent: {
    dashboard: parentViews.dashboard,
    gadget: parentViews.gadget,
    sleep: parentViews.sleep,
    mood: parentViews.mood,
    materials: parentViews.materials,
  },
  nurse: {
    dashboard: nurseViews.dashboard,
    assessment: nurseViews.assessment,
    careplans: nurseViews.careplans,
    monitoring: nurseViews.monitoring,
    team: teamViews.team,
  },
  pharmacy: {
    dashboard: pharmacyViews.dashboard,
    materials: pharmacyViews.materials,
    team: teamViews.team,
  },
  ars: {
    dashboard: arsViews.dashboard,
    documents: arsViews.documents,
    team: teamViews.team,
  },
};

let boot = null;
let currentUser = null;
let lastRenderedKey = '';
let shellListeners = null;

async function getBoot(force = false) {
  if (!boot || force) boot = await api.get('/api/bootstrap');
  return boot;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [role, module] = raw.split('/');
  if (!role || !ROLE_META[role]) return null;
  return { role, module: module || 'dashboard' };
}

function splash(text = 'Menyiapkan sistem…') {
  app.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;background:var(--bg)">
    <div class="loading"><div class="spinner"></div><span>${escapeHtml(text)}</span></div>
  </div>`;
}

/* ---------------------------------- login --------------------------------- */

function goLogin() {
  boot = null;
  currentUser = null;
  lastRenderedKey = '';
  if (document.getElementById('login-form')) return;
  if (location.hash) history.replaceState(null, '', `${location.pathname}${location.search}`);
  renderLogin();
}

function renderLogin() {
  lastRenderedKey = 'login';
  const lastUsername = localStorage.getItem('gb-last-username') || '';

  app.innerHTML = `<div class="auth-page">
    <div class="auth-shell">
      <section class="auth-brand">
        <span class="eyebrow"><img src="/assets/logo.png" alt="" class="eyebrow-logo" /> Interprofessional Education</span>
        <h1>Sistem <span>Gadget Balance</span></h1>
        <p class="lead">Satu sistem, lima peran. Setiap anggota tim masuk dengan akunnya sendiri agar data pasien dan dokumen hanya diubah oleh peran yang berwenang.</p>
        <ul class="auth-points">
          <li><span class="auth-point-ico">🔐</span><div><strong>Akses sesuai peran</strong><small>Admin, Orang Tua, Perawat, Farmasi, dan ARS memiliki menu serta hak akses masing-masing.</small></div></li>
          <li><span class="auth-point-ico">🗄️</span><div><strong>Jejak aktivitas</strong><small>Setiap perubahan tercatat dengan nama pengguna yang sedang masuk.</small></div></li>
          <li><span class="auth-point-ico">🔒</span><div><strong>Koneksi terenkripsi</strong><small>Kata sandi dikirim melalui HTTPS dan disimpan sebagai hash scrypt di server.</small></div></li>
        </ul>
        <div class="auth-roles">
          ${Object.entries(ROLE_META)
            .map(
              ([role, meta]) =>
                `<span class="auth-role"><span>${meta.icon}</span>${escapeHtml(meta.label)}</span>`
            )
            .join('')}
        </div>
        <p class="auth-who">WHO 2019 · anak 2–4 tahun: screen time ≤ 60 menit, aktivitas fisik ≥ 180 menit, tidur 10–13 jam.</p>
      </section>

      <section class="auth-panel">
        <form id="login-form" class="auth-card" autocomplete="on">
          <div class="auth-card-head">
            <div class="brand-mark"><img src="/assets/logo.png" alt="Logo Gadget Balance" /></div>
            <div>
              <h2>Masuk ke sistem</h2>
              <p>Gunakan akun yang diberikan Admin.</p>
            </div>
          </div>

          <div class="auth-error" data-error hidden></div>

          <label class="auth-label" for="login-username">Username</label>
          <input class="input" id="login-username" name="username" autocomplete="username" spellcheck="false"
            placeholder="contoh: perawat" value="${escapeHtml(lastUsername)}" required />

          <label class="auth-label" for="login-password">Kata sandi</label>
          <div class="password-wrap">
            <input class="input" id="login-password" name="password" type="password" autocomplete="current-password"
              placeholder="Masukkan kata sandi" required />
            <button type="button" class="password-toggle" data-toggle-password>Lihat</button>
          </div>

          <label class="auth-remember">
            <input type="checkbox" name="remember" checked />
            <span>Ingat saya di perangkat ini (30 hari)</span>
          </label>

          <button class="btn primary auth-submit" type="submit" data-submit>Masuk ke dashboard →</button>

          <div class="auth-secure">🔒 Sesi menggunakan cookie HttpOnly · HTTPS aktif</div>
        </form>

        <details class="auth-demo">
          <summary>Akun demo — klik untuk mengisi formulir</summary>
          <div class="demo-list" data-demo-list>
            <p class="hint">Memuat akun demo…</p>
          </div>
          <p class="hint">Ini akun yang masih memakai kata sandi awal. Akun hilang dari daftar bila kata sandinya sudah diganti.</p>
        </details>

        <p class="auth-footer">Butuh bantuan? Hubungi Admin — Informatika Medis.</p>
      </section>
    </div>
  </div>`;

  const form = app.querySelector('#login-form');
  const errorBox = app.querySelector('[data-error]');
  const submit = app.querySelector('[data-submit]');
  const usernameInput = app.querySelector('[name="username"]');
  const passwordInput = app.querySelector('[name="password"]');

  app.querySelector('[data-toggle-password]').addEventListener('click', (event) => {
    const button = event.currentTarget;
    const showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    button.textContent = showing ? 'Lihat' : 'Sembunyikan';
  });

  const demoList = app.querySelector('[data-demo-list]');
  loadDemoAccounts().then((accounts) => {
    if (!demoList.isConnected) return;
    if (!accounts.length) {
      demoList.innerHTML =
        '<p class="hint">Akun demo tidak tersedia karena kata sandi awal sudah diganti. Masuk dengan akun yang diberikan Admin.</p>';
      return;
    }
    demoList.innerHTML = accounts
      .map((acc) => {
        const meta = ROLE_META[acc.role] || { icon: '•', label: acc.role };
        return `<button type="button" class="demo-item" data-username="${escapeHtml(acc.username)}" data-password="${escapeHtml(acc.password)}">
          <span class="demo-role">${meta.icon} ${escapeHtml(meta.label)}</span>
          <span class="demo-user">@${escapeHtml(acc.username)}</span>
          <span class="demo-pass">${escapeHtml(acc.password)}</span>
        </button>`;
      })
      .join('');
    demoList.querySelectorAll('[data-username]').forEach((button) => {
      button.addEventListener('click', () => {
        usernameInput.value = button.dataset.username;
        passwordInput.value = button.dataset.password;
        errorBox.hidden = true;
        submit.focus();
      });
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    submit.disabled = true;
    const original = submit.textContent;
    submit.textContent = 'Memeriksa akun…';

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameInput.value.trim(),
          password: passwordInput.value,
          remember: Boolean(form.querySelector('[name="remember"]').checked),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Gagal masuk (${response.status}).`);

      localStorage.setItem('gb-last-username', payload.user.username);
      boot = null;
      currentUser = payload.user;
      const target = `#/${payload.user.role}/dashboard`;
      if (location.hash === target) await route();
      else location.hash = target;
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      passwordInput.select();
      submit.disabled = false;
      submit.textContent = original;
    }
  });

  if (usernameInput.value) passwordInput.focus();
  else usernameInput.focus();
}

/* ---------------------------------- shell --------------------------------- */

function renderShell(role, module, data) {
  const meta = ROLE_META[role];
  const user = data.user || currentUser;
  const permissions = data.permissions[role] || {};
  const navModules = (data.roleModules[role] || []).filter((m) => permissions[m] !== false);
  const child = data.child;

  app.innerHTML = `<div class="shell">
    <header class="appbar">
      <div class="appbar-left">
        <div class="brand">
          <div class="brand-mark"><img src="/assets/logo.png" alt="Logo Gadget Balance" /></div>
          <div class="brand-text"><strong>Gadget Balance</strong><span>Interprofessional Education</span></div>
        </div>
        <button class="icon-btn" data-menu-toggle aria-label="Buka menu" aria-expanded="false" aria-controls="app-menu">
          <span class="burger" aria-hidden="true"></span>
        </button>
      </div>
      <div class="profile">
        <button class="profile-btn" data-profile-toggle aria-haspopup="menu" aria-expanded="false" aria-label="Menu profil">
          <span class="avatar ${meta.color === 'teal' ? '' : meta.color}" style="width:32px;height:32px;font-size:12px">${escapeHtml(initials(user?.name || meta.label))}</span>
          <span class="profile-name">${escapeHtml(user?.name || meta.label)}</span>
          <span class="caret" aria-hidden="true">▾</span>
        </button>
        <div class="dropdown" data-profile-menu role="menu" hidden>
          <div class="dd-head">
            <strong>${escapeHtml(user?.name || meta.label)}</strong>
            <small>${escapeHtml(meta.full)} · @${escapeHtml(user?.username || role)}</small>
          </div>
          <button class="dd-item" data-password role="menuitem">🔑 Ubah kata sandi</button>
          <button class="dd-item danger" data-logout role="menuitem">⏻ Keluar</button>
        </div>
      </div>
    </header>

    <div class="nav-backdrop" data-menu-close hidden></div>

    <aside class="sidebar" id="app-menu" data-sidebar>
      <div class="sidebar-head">
        <span class="nav-label">Menu ${escapeHtml(meta.label)}</span>
        <button class="icon-btn sm" data-menu-close aria-label="Tutup menu">✕</button>
      </div>
      ${
        child
          ? `<div class="patient-mini">
              <div class="pm-top">
                <div class="avatar">${escapeHtml(initials(child.name))}</div>
                <div><strong>${escapeHtml(child.name)}</strong><small>${escapeHtml(calcAge(child.birth_date))} · ${escapeHtml(child.sex || '—')}</small></div>
              </div>
              <div class="pm-foot"><span>🎯 Target layar</span><strong>${child.target_screen_min} menit</strong></div>
            </div>`
          : `<div class="patient-mini"><div class="small">Belum ada data anak. Tambahkan lewat role Admin.</div></div>`
      }
      <nav class="nav">
        ${navModules
          .map(
            (m) => `<a href="#/${role}/${m}" class="${m === module ? 'active' : ''}">
              <span class="ni">${MODULE_ICONS[m] || '•'}</span>${escapeHtml(MODULE_LABELS[m] || m)}
            </a>`
          )
          .join('')}
      </nav>
    </aside>
    <div class="main">
      <header class="topbar">
        <div>
          <div class="tb-title">${escapeHtml(MODULE_LABELS[module] || module)}</div>
          <div class="tb-sub">${escapeHtml(meta.full)} · ${escapeHtml(fmtDateLong(new Date()))}</div>
        </div>
        <div class="topbar-actions">
          <span class="badge gray">🧒 ${escapeHtml(child?.name || 'Belum ada pasien')}</span>
        </div>
      </header>
      <div class="content" id="view"></div>
    </div>
  </div>`;

  const sidebar = app.querySelector('[data-sidebar]');
  const backdrop = app.querySelector('.nav-backdrop');
  const menuToggle = app.querySelector('[data-menu-toggle]');
  const profileBtn = app.querySelector('[data-profile-toggle]');
  const profileMenu = app.querySelector('[data-profile-menu]');

  const setMenu = (open) => {
    sidebar.classList.toggle('open', open);
    backdrop.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
  };

  const setProfile = (open) => {
    profileMenu.hidden = !open;
    profileBtn.setAttribute('aria-expanded', String(open));
  };

  if (shellListeners) shellListeners.abort();
  shellListeners = new AbortController();
  const { signal } = shellListeners;

  menuToggle.addEventListener('click', () => setMenu(!sidebar.classList.contains('open')));
  app.querySelectorAll('[data-menu-close]').forEach((el) => el.addEventListener('click', () => setMenu(false)));
  sidebar.querySelectorAll('.nav a').forEach((link) => link.addEventListener('click', () => setMenu(false)));

  profileBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setProfile(profileMenu.hidden);
  });

  document.addEventListener('click', () => setProfile(false), { signal });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        setMenu(false);
        setProfile(false);
      }
    },
    { signal }
  );

  app.querySelectorAll('[data-logout]').forEach((btn) => btn.addEventListener('click', logout));
  app.querySelectorAll('[data-password]').forEach((btn) => btn.addEventListener('click', changePassword));

  const view = app.querySelector('#view');
  const viewFn = VIEWS[role]?.[module];

  if (!viewFn) {
    view.innerHTML = `<div class="card"><div class="empty"><div class="empty-ico">🔐</div>
      <strong style="display:block;margin-bottom:4px">Halaman tidak tersedia</strong>
      Modul ini tidak aktif untuk role ${escapeHtml(meta.label)}.
    </div></div>`;
    return;
  }

  const ctx = {
    boot: data,
    role,
    module,
    user,
    navigate: (target) => {
      location.hash = `#/${role}/${target}`;
    },
    refreshBoot: async () => {
      boot = await api.get('/api/bootstrap');
      return boot;
    },
  };

  viewFn(view, ctx);
}

async function logout() {
  try {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    /* tetap keluar di sisi klien */
  }
  toast('Anda telah keluar dari sistem.', 'info');
  goLogin();
}

function changePassword() {
  openForm({
    title: 'Ubah kata sandi',
    subtitle: currentUser ? `Akun @${currentUser.username} · ${ROLE_META[currentUser.role]?.full || currentUser.role}` : '',
    submitLabel: 'Simpan kata sandi',
    fields: [
      { name: 'current_password', label: 'Kata sandi saat ini', type: 'password', required: true },
      {
        name: 'new_password',
        label: 'Kata sandi baru',
        type: 'password',
        required: true,
        hint: 'Minimal 8 karakter. Gunakan kombinasi huruf dan angka.',
      },
      { name: 'confirm_password', label: 'Ulangi kata sandi baru', type: 'password', required: true },
    ],
    onSubmit: async (values) => {
      if (values.new_password !== values.confirm_password) {
        throw new Error('Konfirmasi kata sandi baru tidak sama.');
      }
      await api.put('/api/password', {
        current_password: values.current_password,
        new_password: values.new_password,
      });
      toast('Kata sandi berhasil diubah.');
    },
  });
}

/* --------------------------------- router --------------------------------- */

function renderFatal(error) {
  app.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;padding:24px">
    <div class="card" style="max-width:480px"><div class="empty">
      <div class="empty-ico">⚠️</div>
      <strong style="display:block;margin-bottom:6px">Gagal memuat sistem</strong>
      <span>${escapeHtml(error.message || 'Terjadi kesalahan.')}</span>
      <div style="margin-top:14px;display:flex;gap:8px;justify-content:center">
        <button class="btn" data-login>Halaman masuk</button>
        <button class="btn primary" onclick="location.reload()">Muat ulang</button>
      </div>
    </div></div>
  </div>`;
  app.querySelector('[data-login]').addEventListener('click', goLogin);
}

async function route() {
  const target = parseHash();
  lastRenderedKey = '';
  splash('Memuat dashboard…');

  try {
    const data = await getBoot(!boot);
    currentUser = data.user;
    if (!currentUser) {
      goLogin();
      return;
    }

    if (!target) {
      location.replace(`#/${currentUser.role}/dashboard`);
      return;
    }

    if (target.role !== currentUser.role) {
      location.replace(`#/${currentUser.role}/dashboard`);
      return;
    }

    const { role } = target;
    let { module } = target;
    const permissions = data.permissions[role] || {};
    const modules = (data.roleModules[role] || []).filter((m) => permissions[m] !== false);

    if (!modules.length) {
      lastRenderedKey = `${role}:none`;
      app.innerHTML = `<div class="landing"><div class="landing-inner">
        <div class="card"><div class="empty">
          <div class="empty-ico">🔐</div>
          <strong style="display:block;margin-bottom:4px">Akses role ${escapeHtml(ROLE_META[role].label)} sedang dinonaktifkan</strong>
          <span>Seluruh menu role ini dimatikan oleh Admin.</span>
          <div style="margin-top:14px;display:flex;gap:8px;justify-content:center">
            <button class="btn" data-login>Halaman masuk</button>
            <button class="btn primary" data-logout>Keluar</button>
          </div>
        </div></div>
      </div></div>`;
      app.querySelector('[data-login]').addEventListener('click', goLogin);
      app.querySelector('[data-logout]').addEventListener('click', logout);
      return;
    }

    if (!modules.includes(module)) {
      module = modules[0];
      location.replace(`#/${role}/${module}`);
      return;
    }

    lastRenderedKey = `${role}:${module}`;
    renderShell(role, module, data);
  } catch (error) {
    boot = null;
    if (error.status === 401 || error.status === 403) {
      goLogin();
      return;
    }
    renderFatal(error);
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', route);
window.addEventListener('gb:unauthorized', () => {
  if (currentUser) {
    toast('Sesi berakhir. Silakan masuk kembali.', 'info');
    goLogin();
  }
});
route();
