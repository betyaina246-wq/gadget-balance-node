import { api } from '../api.js';
import {
  ROLE_META,
  escapeHtml,
  fmtDate,
  fmtDateTime,
  relativeTime,
  roleBadge,
  statusBadge,
  toast,
  openForm,
  confirmDialog,
} from '../ui.js';
import { loadingHtml, errorHtml, pageHead, statCard, scoreCard, alertsCard, patientBanner } from './shared.js';

const ROLE_ORDER = ['parent', 'nurse', 'pharmacy', 'ars', 'admin'];
const ROLE_ACTIVITY = {
  parent: 'Catatan harian',
  nurse: 'Asesmen & rencana',
  pharmacy: 'Materi edukasi',
  ars: 'Dokumen',
  admin: 'Akun pengguna',
};

export async function team(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const [team, score] = await Promise.all([api.get('/api/team'), api.get('/api/score?days=14')]);
    const maxContribution = Math.max(1, ...Object.values(team.contributions));

    root.innerHTML =
      pageHead(
        'Ringkasan Tim Interprofesional',
        'Kolaborasi Perawat, Farmasi, ARS, Admin, dan Orang Tua dalam satu pandangan.',
        `<button class="btn primary" data-add-note>+ Tambah Catatan</button>`
      ) +
      patientBanner(
        team.child,
        `<span class="badge gray">${team.counts.notes} catatan interprofesi</span>`
      ) +
      `<div class="stat-grid" style="margin-top:18px">
        ${ROLE_ORDER.map((role) => {
          const meta = ROLE_META[role];
          return statCard({
            icon: meta.icon,
            label: meta.label,
            value: team.contributions[role] ?? 0,
            hint: ROLE_ACTIVITY[role],
            tone: role === 'parent' ? 'amber' : role === 'nurse' ? '' : role === 'pharmacy' ? 'sky' : role === 'ars' ? 'rose' : 'violet',
          });
        }).join('')}
      </div>
      <div class="grid-2">
        ${scoreCard(score, { subtitle: 'Dihitung dari data yang diisi seluruh tim' })}
        ${alertsCard(score.alerts)}
      </div>
      <div class="grid-2-1" style="margin-top:18px">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Linimasa kolaborasi</div><div class="card-sub">Aktivitas terbaru seluruh role</div></div></div>
          ${
            team.timeline.length
              ? `<ul class="timeline">${team.timeline
                  .map(
                    (item) => `<li class="tl-item">
                      <div class="tl-meta">${roleBadge(item.role)} <span>${escapeHtml(relativeTime(item.ts))}</span></div>
                      <strong>${escapeHtml(item.type)} · ${escapeHtml(item.title)}</strong>
                      ${item.detail ? `<p>${escapeHtml(item.detail)}</p>` : ''}
                    </li>`
                  )
                  .join('')}</ul>`
              : `<div class="empty">Belum ada aktivitas tim.</div>`
          }
        </div>
        <div class="stack">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Kontribusi tim</div><div class="card-sub">Jumlah data yang diisi</div></div></div>
            <div class="stack" style="gap:12px">
              ${ROLE_ORDER.map((role) => {
                const count = team.contributions[role] ?? 0;
                return `<div>
                  <div class="spread small" style="margin-bottom:4px">
                    <span>${ROLE_META[role].icon} ${escapeHtml(ROLE_META[role].label)}</span>
                    <strong>${count}</strong>
                  </div>
                  <div class="progress"><span style="width:${(count / maxContribution) * 100}%"></span></div>
                </div>`;
              }).join('')}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div><div class="card-title">Rencana asuhan</div><div class="card-sub">${team.carePlans.filter((p) => p.status === 'Berjalan').length} berjalan</div></div></div>
            <div class="stack" style="gap:10px">
              ${
                team.carePlans.length
                  ? team.carePlans
                      .slice(0, 4)
                      .map(
                        (p) => `<div class="spread">
                          <div><div class="cell-title small">${escapeHtml(p.title)}</div><div class="cell-sub">${escapeHtml(p.pic || '')}</div></div>
                          ${statusBadge(p.status)}
                        </div>`
                      )
                      .join('')
                  : `<div class="empty">Belum ada rencana.</div>`
              }
            </div>
          </div>
        </div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card-head">
          <div><div class="card-title">Catatan interprofesi</div><div class="card-sub">Komunikasi SBAR ringkas antar profesi</div></div>
          <button class="btn sm primary" data-add-note>+ Tambah Catatan</button>
        </div>
        <div class="stack" style="gap:10px">
          ${
            team.notes.length
              ? team.notes
                  .map(
                    (note) => `<div class="note-item">
                      <div class="note-head">
                        <div class="row" style="gap:8px">${roleBadge(note.role)}<strong class="small">${escapeHtml(note.author || ROLE_META[note.role]?.label || '')}</strong></div>
                        <div class="row" style="gap:10px">
                          <span class="note-time">${fmtDateTime(note.created_at)}</span>
                          <button class="btn sm ghost" data-del-note="${note.id}" title="Hapus catatan">✕</button>
                        </div>
                      </div>
                      <div class="note-text">${escapeHtml(note.content)}</div>
                    </div>`
                  )
                  .join('')
              : `<div class="empty"><div class="empty-ico">🤝</div>Belum ada catatan interprofesi.</div>`
          }
        </div>
      </div>`;

    const openNoteForm = () => {
      const meta = ROLE_META[ctx.role];
      openForm({
        title: 'Tambah Catatan Interprofesi',
        subtitle: 'Tuliskan kondisi, analisis, dan rencana secara ringkas (SBAR).',
        fields: [
          { name: 'author', label: 'Nama penulis', required: true },
          { name: 'content', label: 'Isi catatan', type: 'textarea', rows: 6, required: true, placeholder: 'S: …\nB: …\nA: …\nP: …' },
        ],
        values: { author: meta?.full || meta?.label || '', content: '' },
        submitLabel: 'Kirim Catatan',
        onSubmit: async (values) => {
          await api.post('/api/notes', { ...values, role: ctx.role });
          toast('Catatan interprofesi dikirim.');
          await team(root, ctx);
        },
      });
    };

    root.querySelectorAll('[data-add-note]').forEach((btn) => btn.addEventListener('click', openNoteForm));

    root.querySelectorAll('[data-del-note]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Hapus catatan',
          message: 'Hapus catatan interprofesi ini?',
        });
        if (!ok) return;
        try {
          await api.del(`/api/notes/${btn.dataset.delNote}`);
          toast('Catatan dihapus.');
          await team(root, ctx);
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
