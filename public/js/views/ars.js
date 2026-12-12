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

const TYPES = ['Surat Persetujuan Pasien', 'SAP', 'POA', 'Dokumentasi'];
const STATUSES = ['Draft', 'Final', 'Diarsipkan'];

const typeTone = {
  'Surat Persetujuan Pasien': 'green',
  SAP: 'blue',
  POA: 'amber',
  Dokumentasi: 'violet',
};

function typeBadge(type) {
  return `<span class="badge ${typeTone[type] || 'gray'}">${escapeHtml(type)}</span>`;
}

/* -------------------------------- dashboard ------------------------------- */

export async function dashboard(root) {
  root.innerHTML = loadingHtml();
  try {
    const docs = await api.get('/api/ars-documents');
    const final = docs.filter((d) => d.status === 'Final').length;
    const drafts = docs.filter((d) => d.status === 'Draft').length;
    const downloads = docs.reduce((sum, d) => sum + Number(d.downloads || 0), 0);

    root.innerHTML =
      pageHead(
        'Dashboard ARS',
        'Administrasi dokumen pasien: surat persetujuan, SAP, POA, dan dokumentasi.',
        `<a class="btn primary" href="#/ars/documents">🗂️ Kelola Dokumen</a>`
      ) +
      `<div class="stat-grid">
        ${statCard({ icon: '🗂️', label: 'Total dokumen', value: docs.length, hint: '4 jenis dokumen' })}
        ${statCard({ icon: '✅', label: 'Final', value: final, hint: 'Lengkap & sah', tone: 'sky' })}
        ${statCard({ icon: '📝', label: 'Draft', value: drafts, hint: 'Perlu dilengkapi', tone: 'amber' })}
        ${statCard({ icon: '⬇️', label: 'Unduhan', value: downloads, hint: 'Total berkas diunduh', tone: 'violet' })}
      </div>
      <div class="grid-2-1">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Dokumen terbaru</div><div class="card-sub">Berdasarkan tanggal dokumen</div></div><a class="btn sm" href="#/ars/documents">Lihat semua</a></div>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Judul</th><th>Jenis</th><th>Tanggal</th><th>Status</th><th>Berkas</th></tr></thead>
            <tbody>${
              docs.length
                ? docs
                    .slice(0, 5)
                    .map(
                      (d) => `<tr>
                        <td class="cell-title">${escapeHtml(d.title)}</td>
                        <td>${typeBadge(d.type)}</td>
                        <td class="nowrap small">${fmtDate(d.doc_date)}</td>
                        <td>${statusBadge(d.status)}</td>
                        <td>${d.stored_name ? `<a class="link-btn" href="/api/files/document/${d.id}">⬇ Unduh</a>` : '<span class="muted small">—</span>'}</td>
                      </tr>`
                    )
                    .join('')
                : `<tr><td colspan="5"><div class="empty">Belum ada dokumen.</div></td></tr>`
            }</tbody>
          </table></div>
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Kelengkapan per jenis</div><div class="card-sub">Target minimal 1 dokumen final</div></div></div>
            <div class="stack" style="gap:12px">
              ${TYPES.map((type) => {
                const items = docs.filter((d) => d.type === type);
                const finals = items.filter((d) => d.status === 'Final').length;
                const pct = items.length ? (finals / items.length) * 100 : 0;
                return `<div>
                  <div class="spread small" style="margin-bottom:4px">
                    <span>${type}</span>
                    <strong>${finals}/${items.length || 0} final</strong>
                  </div>
                  <div class="progress"><span style="width:${pct}%"></span></div>
                </div>`;
              }).join('')}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div><div class="card-title">Alur dokumen</div></div></div>
            <p class="small" style="color:var(--ink-500);line-height:1.7">
              Draft → Final → Diarsipkan. Pastikan surat persetujuan pasien bertanda tangan sebelum tindakan,
              dan POA diperbarui bila wali pasien berubah.
            </p>
          </div>
        </div>
      </div>`;
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* -------------------------------- documents ------------------------------- */

async function drawDocuments(root) {
  const docs = await api.get('/api/ars-documents');
  let filterType = 'Semua';
  let filterStatus = 'Semua';
  let term = '';

  root.innerHTML =
    pageHead(
      'Dokumen Administrasi',
      'Surat persetujuan pasien, SAP, POA, dan dokumentasi kegiatan.',
      `<button class="btn primary" data-add>+ Tambah Dokumen</button>`
    ) +
    `<div class="card">
      <div class="toolbar">
        <div class="search grow"><input class="input" data-search placeholder="Cari judul atau keterangan…" /></div>
        <select class="select" data-status style="max-width:170px">
          <option value="Semua">Semua status</option>
          ${STATUSES.map((s) => `<option value="${s}">${s}</option>`).join('')}
        </select>
        <span class="badge gray" data-count>${docs.length} dokumen</span>
      </div>
      <div class="tabs">
        ${['Semua', ...TYPES]
          .map((t) => `<button class="tab ${t === 'Semua' ? 'active' : ''}" data-type="${t}">${t}</button>`)
          .join('')}
      </div>
      <div data-table></div>
    </div>`;

  function documentTable() {
    const filtered = docs.filter((d) => {
      const byType = filterType === 'Semua' || d.type === filterType;
      const byStatus = filterStatus === 'Semua' || d.status === filterStatus;
      const byTerm = `${d.title} ${d.notes || ''}`.toLowerCase().includes(term.toLowerCase());
      return byType && byStatus && byTerm;
    });
    root.querySelector('[data-count]').textContent = `${filtered.length} dokumen`;

    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>Judul</th><th>Jenis</th><th>Tanggal</th><th>Status</th><th>Berkas</th><th>Aksi</th></tr></thead>
      <tbody>${
        filtered.length
          ? filtered
              .map(
                (d) => `<tr>
                  <td style="max-width:340px"><div class="cell-title">${escapeHtml(d.title)}</div><div class="cell-sub">${escapeHtml((d.notes || '').slice(0, 100))}</div></td>
                  <td>${typeBadge(d.type)}</td>
                  <td class="nowrap small">${fmtDate(d.doc_date)}</td>
                  <td>${statusBadge(d.status)}</td>
                  <td>${
                    d.stored_name
                      ? `<div class="cell-title small">📎 ${escapeHtml(d.file_name || 'berkas')}</div><div class="cell-sub">${fmtBytes(d.file_size)}</div>`
                      : '<span class="muted small">Belum ada</span>'
                  }</td>
                  <td class="actions">
                    <button class="btn sm" data-edit="${d.id}">Edit</button>
                    ${d.stored_name ? `<a class="btn sm" href="/api/files/document/${d.id}">⬇</a>` : ''}
                    <button class="btn sm danger" data-del="${d.id}">Hapus</button>
                  </td>
                </tr>`
              )
              .join('')
          : `<tr><td colspan="6"><div class="empty"><div class="empty-ico">🗂️</div>Belum ada dokumen sesuai filter.</div></td></tr>`
      }</tbody>
    </table></div>`;
  }

  function renderTable() {
    root.querySelector('[data-table]').innerHTML = documentTable();
    bindRows();
  }

  async function saveDocument(values, existing = null) {
    const formData = new FormData();
    for (const key of ['type', 'title', 'doc_date', 'status', 'notes']) {
      formData.append(key, values[key] ?? '');
    }
    if (values.file) formData.append('file', values.file);

    if (existing) await api.form('PUT', `/api/ars-documents/${existing.id}`, formData);
    else await api.form('POST', '/api/ars-documents', formData);
    toast(existing ? 'Dokumen berhasil diperbarui.' : 'Dokumen berhasil ditambahkan.');
    await drawDocuments(root);
  }

  function formFor(doc = null) {
    openForm({
      title: doc ? 'Edit Dokumen' : 'Tambah Dokumen',
      subtitle: 'Satu formulir untuk surat persetujuan, SAP, POA, dan dokumentasi.',
      wide: true,
      fields: [
        { name: 'type', label: 'Jenis dokumen', type: 'select', required: true, options: TYPES },
        { name: 'title', label: 'Judul dokumen', required: true, placeholder: 'Contoh: Persetujuan Konseling Gadget' },
        { name: 'doc_date', label: 'Tanggal dokumen', type: 'date' },
        { name: 'status', label: 'Status', type: 'select', options: STATUSES },
        { name: 'notes', label: 'Keterangan', type: 'textarea', rows: 4, placeholder: 'Catatan kelengkapan, penandatangan, atau tujuan dokumen.' },
        {
          name: 'file',
          label: 'Berkas dokumen',
          type: 'file',
          currentName: doc?.file_name || null,
          help2: doc?.file_name ? 'Biarkan kosong jika tidak ingin mengganti berkas.' : 'Opsional. PDF, DOC/DOCX, PPT/PPTX, JPG, atau PNG.',
        },
      ],
      values: doc || { type: 'Surat Persetujuan Pasien', status: 'Draft', doc_date: new Date().toISOString().slice(0, 10) },
      submitLabel: doc ? 'Simpan Perubahan' : 'Tambah Dokumen',
      onSubmit: async (values) => saveDocument(values, doc),
    });
  }

  function bindRows() {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const doc = docs.find((d) => d.id === Number(btn.dataset.edit));
        if (doc) formFor(doc);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const doc = docs.find((d) => d.id === Number(btn.dataset.del));
        if (!doc) return;
        const ok = await confirmDialog({
          title: 'Hapus dokumen',
          message: `Hapus dokumen <strong>${escapeHtml(doc.title)}</strong>? Berkas yang diunggah juga akan dihapus.`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/ars-documents/${doc.id}`);
          toast('Dokumen berhasil dihapus.');
          await drawDocuments(root);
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
  root.querySelector('[data-status]').addEventListener('change', (event) => {
    filterStatus = event.target.value;
    renderTable();
  });
  root.querySelectorAll('[data-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filterType = btn.dataset.type;
      root.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTable();
    });
  });

  renderTable();
}

export async function documents(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawDocuments(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
