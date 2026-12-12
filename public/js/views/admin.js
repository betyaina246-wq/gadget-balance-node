import { api } from '../api.js';
import {
  ROLE_META,
  MODULE_ICONS,
  escapeHtml,
  fmtDate,
  calcAge,
  relativeTime,
  roleBadge,
  statusBadge,
  toast,
  openForm,
  confirmDialog,
} from '../ui.js';
import { loadingHtml, errorHtml, pageHead, statCard } from './shared.js';

const ROLE_ORDER = ['admin', 'parent', 'nurse', 'pharmacy', 'ars'];

function table(headers, rows) {
  return `<div class="table-wrap"><table class="data">
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function emptyRow(cols, message) {
  return `<tr><td colspan="${cols}"><div class="empty"><div class="empty-ico">🌱</div>${escapeHtml(message)}</div></td></tr>`;
}

/* -------------------------------- dashboard ------------------------------- */

export async function dashboard(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const summary = await api.get('/api/summary');
    const maxUsers = Math.max(1, ...Object.values(summary.usersByRole));

    root.innerHTML =
      pageHead(
        'Dashboard Admin',
        'Pusat pengelolaan sistem, akun, dan data anak.',
        `<a class="btn" href="#/admin/users">${MODULE_ICONS.users} Kelola Pengguna</a>
         <a class="btn primary" href="#/admin/children">${MODULE_ICONS.children} Data Anak</a>`
      ) +
      `<div class="stat-grid">
        ${statCard({ icon: '👥', label: 'Total akun', value: summary.usersTotal, hint: '5 role pengguna' })}
        ${statCard({ icon: '🧒', label: 'Data anak', value: summary.children, hint: 'Pasien aktif', tone: 'amber' })}
        ${statCard({ icon: '📚', label: 'Materi edukasi', value: summary.materials, hint: `${summary.published} terbit`, tone: 'sky' })}
        ${statCard({ icon: '🗂️', label: 'Dokumen ARS', value: summary.documents, hint: 'Surat & dokumentasi', tone: 'violet' })}
        ${statCard({ icon: '📝', label: 'Catatan 7 hari', value: summary.logs7, hint: 'Dari orang tua', tone: 'rose' })}
      </div>
      <div class="grid-2-1">
        <div class="card">
          <div class="card-head">
            <div><div class="card-title">Aktivitas terbaru</div><div class="card-sub">Jejak audit perubahan data</div></div>
            <a class="btn sm" href="#/admin/users">Lihat akun</a>
          </div>
          ${
            summary.audit.length
              ? `<ul class="timeline">${summary.audit
                  .map(
                    (row) => `<li class="tl-item">
                      <div class="tl-meta">${roleBadge(row.role)} <span>${escapeHtml(relativeTime(row.created_at))}</span></div>
                      <strong>${escapeHtml(row.action)} · ${escapeHtml(row.detail || row.entity || '')}</strong>
                      <p>${escapeHtml(row.actor || 'Sistem')}</p>
                    </li>`
                  )
                  .join('')}</ul>`
              : `<div class="empty">Belum ada aktivitas.</div>`
          }
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Pengguna per role</div><div class="card-sub">Total ${summary.usersTotal} akun</div></div></div>
            <div class="stack" style="gap:12px">
              ${ROLE_ORDER.map((role) => {
                const count = summary.usersByRole[role] || 0;
                return `<div>
                  <div class="spread small" style="margin-bottom:4px">
                    <span>${ROLE_META[role].icon} ${escapeHtml(ROLE_META[role].label)}</span>
                    <strong>${count}</strong>
                  </div>
                  <div class="progress"><span style="width:${(count / maxUsers) * 100}%"></span></div>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>`;
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* ---------------------------------- users --------------------------------- */

async function drawUsers(root, ctx) {
  const [users, children] = await Promise.all([api.get('/api/users'), api.get('/api/children')]);
  const childMap = new Map(children.map((c) => [c.id, c.name]));

  root.innerHTML =
    pageHead('Manajemen Pengguna', 'Tambah, lihat, edit, dan hapus akun pengguna sistem.', 
      `<button class="btn primary" data-add>+ Tambah Akun</button>`) +
    `<div class="card">
      <div class="toolbar">
        <div class="search grow"><input class="input" data-search placeholder="Cari nama, username, atau role…" /></div>
        <span class="badge gray">${users.length} akun</span>
      </div>
      <div data-table>${usersTable(users, childMap)}</div>
      <p class="small muted" style="margin-top:10px">Setiap akun masuk dengan username dan kata sandi. Admin dapat mengatur ulang kata sandi lewat tombol Edit.</p>
    </div>`;

  const rerender = async () => {
    const fresh = await api.get('/api/users');
    const box = root.querySelector('[data-table]');
    const term = root.querySelector('[data-search]').value.toLowerCase();
    box.innerHTML = usersTable(
      fresh.filter((u) => `${u.name} ${u.username} ${u.role}`.toLowerCase().includes(term)),
      childMap
    );
    bindRows(fresh);
  };

  function usersTable(list, map) {
    return table(
      ['Nama', 'Username', 'Role', 'Anak terkait', 'Status', 'Aksi'],
      list.length
        ? list
            .map(
              (u) => `<tr>
                <td><div class="cell-title">${escapeHtml(u.name)}</div><div class="cell-sub">Bergabung ${fmtDate(u.created_at)}</div></td>
                <td><span class="badge gray">@${escapeHtml(u.username)}</span></td>
                <td>${roleBadge(u.role)}</td>
                <td>${u.child_id ? escapeHtml(map.get(u.child_id) || `#${u.child_id}`) : '<span class="muted">—</span>'}</td>
                <td>${statusBadge(u.status)}</td>
                <td class="actions">
                  <button class="btn sm" data-edit="${u.id}">Edit</button>
                  <button class="btn sm danger" data-del="${u.id}" ${u.role === 'admin' ? 'disabled title="Akun admin utama tidak dapat dihapus"' : ''}>Hapus</button>
                </td>
              </tr>`
            )
            .join('')
        : emptyRow(6, 'Belum ada akun pengguna.')
    );
  }

  function formFor(user = null) {
    openForm({
      title: user ? 'Edit Akun' : 'Tambah Akun',
      subtitle: user ? `Perbarui data akun @${user.username}` : 'Buat akun baru untuk salah satu role.',
      fields: [
        { name: 'name', label: 'Nama lengkap', required: true, placeholder: 'Contoh: Ns. Dina Kartika' },
        { name: 'username', label: 'Username', required: true, placeholder: 'contoh: dina' },
        {
          name: 'role',
          label: 'Role',
          type: 'select',
          required: true,
          options: ROLE_ORDER.map((r) => ({ value: r, label: ROLE_META[r].label })),
        },
        {
          name: 'child_id',
          label: 'Anak terkait',
          type: 'select',
          placeholder: 'Tidak terhubung',
          options: children.map((c) => ({ value: String(c.id), label: c.name })),
          hint: 'Hanya dipakai untuk akun Orang Tua.',
        },
        {
          name: 'password',
          label: user ? 'Kata sandi baru (opsional)' : 'Kata sandi',
          type: 'password',
          required: !user,
          placeholder: user ? 'Biarkan kosong jika tidak diubah' : 'Minimal 8 karakter',
          hint: user
            ? 'Isi hanya jika ingin mengatur ulang kata sandi. Sesi pengguna tersebut akan berakhir.'
            : 'Minimal 8 karakter. Berikan kata sandi ini kepada pemilik akun.',
        },
        {
          name: 'status',
          label: 'Status akun',
          type: 'select',
          options: ['Aktif', 'Nonaktif'],
        },
      ],
      values: user
        ? { ...user, password: '', child_id: user.child_id ? String(user.child_id) : '' }
        : { role: 'parent', status: 'Aktif', child_id: children[0] ? String(children[0].id) : '' },
      onSubmit: async (values) => {
        const payload = { ...values, child_id: values.child_id ? Number(values.child_id) : null };
        if (!payload.password) delete payload.password;
        if (user) await api.put(`/api/users/${user.id}`, payload);
        else await api.post('/api/users', payload);
        toast(user ? 'Akun berhasil diperbarui.' : 'Akun berhasil ditambahkan.');
        await rerender();
      },
    });
  }

  function bindRows(list) {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const user = list.find((u) => u.id === Number(btn.dataset.edit));
        if (user) formFor(user);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const user = list.find((u) => u.id === Number(btn.dataset.del));
        if (!user) return;
        const ok = await confirmDialog({
          title: 'Hapus akun',
          message: `Hapus akun <strong>${escapeHtml(user.name)}</strong> (@${escapeHtml(user.username)})? Tindakan ini tidak dapat dibatalkan.`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/users/${user.id}`);
          toast('Akun berhasil dihapus.');
          await rerender();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  root.querySelector('[data-search]').addEventListener('input', rerender);
  bindRows(users);
}

export async function users(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    await drawUsers(root, ctx);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* --------------------------------- children -------------------------------- */

async function drawChildren(root, ctx) {
  const children = await api.get('/api/children');

  root.innerHTML =
    pageHead(
      'Manajemen Data Anak',
      'Kelola profil anak yang menjadi fokus asuhan interprofesional.',
      `<button class="btn primary" data-add>+ Tambah Data Anak</button>`
    ) +
    `<div class="card">
      ${table(
        ['Nama', 'Usia', 'Orang tua / wali', 'Target screen time', 'Catatan', 'Aksi'],
        children.length
          ? children
              .map(
                (c) => `<tr>
                  <td><div class="cell-title">${escapeHtml(c.name)}</div><div class="cell-sub">${escapeHtml(c.sex || '—')} · lahir ${fmtDate(c.birth_date)}</div></td>
                  <td>${escapeHtml(calcAge(c.birth_date))}</td>
                  <td><div class="cell-title">${escapeHtml(c.parent_name || '—')}</div></td>
                  <td><span class="badge blue">${c.target_screen_min} menit/hari</span></td>
                  <td style="max-width:260px"><span class="small muted">${escapeHtml(c.notes || '—')}</span></td>
                  <td class="actions">
                    <button class="btn sm" data-edit="${c.id}">Edit</button>
                    <button class="btn sm danger" data-del="${c.id}" ${children.length <= 1 ? 'disabled title="Minimal satu data anak harus tersedia"' : ''}>Hapus</button>
                  </td>
                </tr>`
              )
              .join('')
          : emptyRow(6, 'Belum ada data anak. Tambahkan data terlebih dahulu.')
      )}
      <p class="small muted" style="margin-top:10px">Sistem difokuskan pada satu anak. Penghapusan data terakhir dinonaktifkan agar dashboard tetap berjalan.</p>
    </div>`;

  function formFor(child = null) {
    openForm({
      title: child ? 'Edit Data Anak' : 'Tambah Data Anak',
      subtitle: 'Data ini dipakai seluruh dashboard role.',
      fields: [
        { name: 'name', label: 'Nama lengkap anak', required: true, placeholder: 'Contoh: Anak G' },
        { name: 'birth_date', label: 'Tanggal lahir', type: 'date', required: true },
        { name: 'sex', label: 'Jenis kelamin', type: 'select', options: ['Laki-laki', 'Perempuan'] },
        { name: 'parent_name', label: 'Nama orang tua / wali', required: true },
        { name: 'target_screen_min', label: 'Target screen time (menit/hari)', type: 'number', min: 0, max: 600, required: true, hint: 'WHO: maksimal 60 menit untuk usia 2–4 tahun.' },
        { name: 'address', label: 'Alamat', type: 'textarea', rows: 2 },
        { name: 'notes', label: 'Catatan medis / keluhan', type: 'textarea', rows: 3 },
      ],
      values: child || { target_screen_min: 60, sex: 'Laki-laki' },
      onSubmit: async (values) => {
        if (child) await api.put(`/api/children/${child.id}`, values);
        else await api.post('/api/children', values);
        toast(child ? 'Data anak diperbarui.' : 'Data anak ditambahkan.');
        await ctx.refreshBoot();
        await drawChildren(root, ctx);
      },
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  root.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const child = children.find((c) => c.id === Number(btn.dataset.edit));
      if (child) formFor(child);
    });
  });
  root.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const child = children.find((c) => c.id === Number(btn.dataset.del));
      if (!child) return;
      const ok = await confirmDialog({
        title: 'Hapus data anak',
        message: `Hapus data <strong>${escapeHtml(child.name)}</strong>? Seluruh catatan terkait tidak ikut terhapus otomatis.`,
      });
      if (!ok) return;
      try {
        await api.del(`/api/children/${child.id}`);
        toast('Data anak dihapus.');
        await ctx.refreshBoot();
        await drawChildren(root, ctx);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

export async function children(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    await drawChildren(root, ctx);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}


