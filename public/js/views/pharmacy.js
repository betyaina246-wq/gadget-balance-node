import { api } from '../api.js';
import {
  escapeHtml,
  fmtDate,
  fmtBytes,
  statusBadge,
  toast,
  openForm,
  confirmDialog,
} from '../ui.js';
import { loadingHtml, errorHtml, pageHead, statCard } from './shared.js';

const CATEGORIES = ['Screen Time', 'Tidur', 'Perilaku', 'Aktivitas', 'Nutrisi', 'Umum'];
const AUDIENCES = ['Orang Tua', 'Perawat', 'Farmasi', 'Umum'];
const STATUSES = ['Draft', 'Terbit'];

/* -------------------------------- dashboard ------------------------------- */

export async function dashboard(root) {
  root.innerHTML = loadingHtml();
  try {
    const list = await api.get('/api/materials');
    const published = list.filter((m) => m.status === 'Terbit');
    const drafts = list.filter((m) => m.status === 'Draft');
    const downloads = list.reduce((sum, m) => sum + Number(m.downloads || 0), 0);

    root.innerHTML =
      pageHead(
        'Dashboard Farmasi',
        'Kelola materi edukasi yang dibagikan kepada orang tua dan tim.',
        `<a class="btn primary" href="#/pharmacy/materials">📚 Kelola Materi</a>`
      ) +
      `<div class="stat-grid">
        ${statCard({ icon: '📚', label: 'Total materi', value: list.length, hint: 'Seluruh kategori' })}
        ${statCard({ icon: '✅', label: 'Terbit', value: published.length, hint: 'Dapat dibaca orang tua', tone: 'sky' })}
        ${statCard({ icon: '📝', label: 'Draft', value: drafts.length, hint: 'Belum dipublikasikan', tone: 'amber' })}
        ${statCard({ icon: '⬇️', label: 'Unduhan', value: downloads, hint: 'Total berkas diunduh', tone: 'violet' })}
      </div>
      <div class="grid-2-1">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Materi terbaru</div><div class="card-sub">5 materi terakhir diunggah</div></div><a class="btn sm" href="#/pharmacy/materials">Lihat semua</a></div>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Judul</th><th>Kategori</th><th>Status</th><th>Unduhan</th></tr></thead>
            <tbody>${
              list.length
                ? list
                    .slice(0, 5)
                    .map(
                      (m) => `<tr>
                        <td><div class="cell-title">${escapeHtml(m.title)}</div><div class="cell-sub">${escapeHtml(m.audience || '')}</div></td>
                        <td><span class="badge blue">${escapeHtml(m.category || 'Umum')}</span></td>
                        <td>${statusBadge(m.status)}</td>
                        <td>${m.downloads || 0}×</td>
                      </tr>`
                    )
                    .join('')
                : `<tr><td colspan="4"><div class="empty">Belum ada materi.</div></td></tr>`
            }</tbody>
          </table></div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Materi per kategori</div></div></div>
            <div class="stack" style="gap:12px">
              ${CATEGORIES.map((category) => {
                const count = list.filter((m) => m.category === category).length;
                return `<div>
                  <div class="spread small" style="margin-bottom:4px"><span>${category}</span><strong>${count}</strong></div>
                  <div class="progress"><span style="width:${list.length ? (count / list.length) * 100 : 0}%"></span></div>
                </div>`;
              }).join('')}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div><div class="card-title">Catatan farmasi</div></div></div>
            <p class="small" style="color:var(--ink-500);line-height:1.7">
              Edukasi orang tua ditekankan pada perbaikan rutinitas tidur dan pembatasan gadget, bukan pemberian obat penenang.
              Suplementasi hanya diberikan bila ada indikasi dan resep dokter.
            </p>
          </div>
        </div>
      </div>`;
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* -------------------------------- materials ------------------------------- */

async function drawMaterials(root) {
  const list = await api.get('/api/materials');
  let filterStatus = 'Semua';
  let term = '';

  root.innerHTML =
    pageHead(
      'Manajemen Materi Edukasi',
      'Tambah, unggah, edit, unduh, dan hapus materi edukasi.',
      `<button class="btn primary" data-add>+ Tambah Materi</button>`
    ) +
    `<div class="card">
      <div class="toolbar">
        <div class="search grow"><input class="input" data-search placeholder="Cari judul atau kategori…" /></div>
        <div class="tabs" style="margin:0">
          ${['Semua', 'Terbit', 'Draft']
            .map((s) => `<button class="tab ${s === 'Semua' ? 'active' : ''}" data-filter="${s}">${s}</button>`)
            .join('')}
        </div>
      </div>
      <div data-table></div>
    </div>`;

  function materialTable() {
    const filtered = list.filter((m) => {
      const matchStatus = filterStatus === 'Semua' || m.status === filterStatus;
      const matchTerm = `${m.title} ${m.category} ${m.summary}`.toLowerCase().includes(term.toLowerCase());
      return matchStatus && matchTerm;
    });

    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>Judul</th><th>Kategori</th><th>Sasaran</th><th>Status</th><th>Berkas</th><th>Unduhan</th><th>Aksi</th></tr></thead>
      <tbody>${
        filtered.length
          ? filtered
              .map(
                (m) => `<tr>
                  <td style="max-width:320px"><div class="cell-title">${escapeHtml(m.title)}</div><div class="cell-sub">${escapeHtml((m.summary || '').slice(0, 90))}</div></td>
                  <td><span class="badge blue">${escapeHtml(m.category || 'Umum')}</span></td>
                  <td>${escapeHtml(m.audience || '—')}</td>
                  <td>${statusBadge(m.status)}</td>
                  <td>${
                    m.stored_name
                      ? `<div class="cell-title small">📎 ${escapeHtml(m.file_name || 'berkas')}</div><div class="cell-sub">${fmtBytes(m.file_size)}</div>`
                      : '<span class="muted small">Belum ada</span>'
                  }</td>
                  <td>${m.downloads || 0}×</td>
                  <td class="actions">
                    <button class="btn sm" data-edit="${m.id}">Edit</button>
                    ${m.stored_name ? `<a class="btn sm" href="/api/files/material/${m.id}">⬇</a>` : ''}
                    <button class="btn sm danger" data-del="${m.id}">Hapus</button>
                  </td>
                </tr>`
              )
              .join('')
          : `<tr><td colspan="7"><div class="empty"><div class="empty-ico">📚</div>Belum ada materi sesuai filter.</div></td></tr>`
      }</tbody>
    </table></div>`;
  }

  function renderTable() {
    root.querySelector('[data-table]').innerHTML = materialTable();
    bindRows();
  }

  async function saveMaterial(values, existing = null) {
    const formData = new FormData();
    for (const key of ['title', 'category', 'audience', 'summary', 'content', 'status']) {
      formData.append(key, values[key] ?? '');
    }
    if (values.file) formData.append('file', values.file);

    if (existing) await api.form('PUT', `/api/materials/${existing.id}`, formData);
    else await api.form('POST', '/api/materials', formData);
    toast(existing ? 'Materi berhasil diperbarui.' : 'Materi berhasil ditambahkan.');
    await drawMaterials(root);
  }

  function formFor(m = null) {
    openForm({
      title: m ? 'Edit Materi Edukasi' : 'Tambah Materi Edukasi',
      subtitle: 'Materi terbit akan muncul di dashboard orang tua.',
      wide: true,
      fields: [
        { name: 'title', label: 'Judul materi', required: true, placeholder: 'Contoh: Screen time sehat untuk anak 4 tahun' },
        { name: 'category', label: 'Kategori', type: 'select', options: CATEGORIES },
        { name: 'audience', label: 'Sasaran pembaca', type: 'select', options: AUDIENCES },
        { name: 'status', label: 'Status', type: 'select', options: STATUSES },
        { name: 'summary', label: 'Ringkasan singkat', type: 'textarea', rows: 2, placeholder: 'Tampil pada kartu materi.' },
        { name: 'content', label: 'Isi materi', type: 'textarea', rows: 7, placeholder: 'Tulis isi edukasi di sini…' },
        {
          name: 'file',
          label: 'Berkas materi',
          type: 'file',
          currentName: m?.file_name || null,
          help2: m?.file_name ? 'Biarkan kosong jika tidak ingin mengganti berkas.' : 'Opsional, tetapi disarankan agar orang tua dapat mengunduh.',
        },
      ],
      values: m || { category: 'Screen Time', audience: 'Orang Tua', status: 'Draft' },
      submitLabel: m ? 'Simpan Perubahan' : 'Tambah Materi',
      onSubmit: async (values) => saveMaterial(values, m),
    });
  }

  function bindRows() {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const material = list.find((m) => m.id === Number(btn.dataset.edit));
        if (material) formFor(material);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const material = list.find((m) => m.id === Number(btn.dataset.del));
        if (!material) return;
        const ok = await confirmDialog({
          title: 'Hapus materi',
          message: `Hapus materi <strong>${escapeHtml(material.title)}</strong>? Berkas yang diunggah juga akan dihapus.`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/materials/${material.id}`);
          toast('Materi berhasil dihapus.');
          await drawMaterials(root);
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  root.querySelector('[data-search]').addEventListener('input', (event) => {
    term = event.target.value;
    renderTable();
  });
  root.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterStatus = btn.dataset.filter;
      root.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTable();
    });
  });

  renderTable();
}

export async function materials(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawMaterials(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
