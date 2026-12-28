import { api } from '../api.js';
import {
  escapeHtml,
  fmtDate,
  fmtDuration,
  fmtHours,
  todayISO,
  moodLabel,
  behaviorLabels,
  statusBadge,
  toast,
  openForm,
  confirmDialog,
  relativeTime,
} from '../ui.js';
import {
  loadingHtml,
  errorHtml,
  pageHead,
  statCard,
  scoreCard,
  bindScoreCard,
  patientBanner,
} from './shared.js';
import { screenChart } from '../charts.js';

const PHASES = [
  {
    key: 'baseline',
    label: 'SGD 1 & 2',
    sub: 'Pengkajian awal',
    fields: [
      { name: 'date', label: 'Tanggal pengkajian', type: 'date', required: true },
      { name: 'nurse', label: 'Perawat pengkaji', placeholder: 'Ns. …' },
      { name: 'complaint', label: 'Keluhan utama', type: 'textarea', rows: 3, full: true },
      { name: 'screen_history', label: 'Riwayat penggunaan gadget', type: 'textarea', rows: 3, full: true },
      { name: 'sleep_pattern', label: 'Pola tidur', type: 'textarea', rows: 3, full: true },
      { name: 'eating_pattern', label: 'Pola makan', type: 'textarea', rows: 3, full: true },
      { name: 'behavior', label: 'Perilaku & emosi', type: 'textarea', rows: 3, full: true },
      { name: 'activity', label: 'Aktivitas fisik & bermain', type: 'textarea', rows: 3, full: true },
      { name: 'family', label: 'Pola asuh & lingkungan keluarga', type: 'textarea', rows: 3, full: true },
      { name: 'notes', label: 'Kesimpulan SGD 1 & 2', type: 'textarea', rows: 3, full: true },
    ],
  },
  {
    key: 'impl1',
    label: 'Implementasi 1',
    sub: 'Intervensi tahap pertama',
    fields: [
      { name: 'date', label: 'Tanggal implementasi', type: 'date', required: true },
      { name: 'nurse', label: 'Perawat pelaksana' },
      {
        name: 'methods',
        label: 'Intervensi yang dilakukan',
        type: 'checkbox-group',
        full: true,
        options: [
          'Edukasi orang tua',
          'Sleep hygiene',
          'Pembatasan bertahap',
          'Aktivitas pengganti',
          'Kolaborasi pengasuh',
        ],
      },
      { name: 'detail', label: 'Uraian tindakan', type: 'textarea', rows: 4, full: true },
      { name: 'response', label: 'Respons anak & keluarga', type: 'textarea', rows: 3, full: true },
      { name: 'obstacle', label: 'Kendala', type: 'textarea', rows: 2, full: true },
      { name: 'plan', label: 'Rencana lanjutan', type: 'textarea', rows: 2, full: true },
    ],
  },
  {
    key: 'impl2',
    label: 'Implementasi 2',
    sub: 'Intervensi lanjutan',
    fields: [
      { name: 'date', label: 'Tanggal implementasi', type: 'date', required: true },
      { name: 'nurse', label: 'Perawat pelaksana' },
      {
        name: 'methods',
        label: 'Intervensi lanjutan',
        type: 'checkbox-group',
        full: true,
        options: [
          'Libatkan seluruh pengasuh',
          'Modifikasi jadwal',
          'Rujukan bila perlu',
          'Respons pasien',
          'Cek indikator keberhasilan',
        ],
      },
      { name: 'detail', label: 'Uraian tindakan', type: 'textarea', rows: 4, full: true },
      { name: 'response', label: 'Respons anak & keluarga', type: 'textarea', rows: 3, full: true },
      { name: 'obstacle', label: 'Kendala', type: 'textarea', rows: 2, full: true },
      { name: 'plan', label: 'Rencana lanjutan', type: 'textarea', rows: 2, full: true },
    ],
  },
  {
    key: 'final',
    label: 'Evaluasi Akhir',
    sub: 'Perbandingan hasil',
    fields: [
      { name: 'date', label: 'Tanggal evaluasi', type: 'date', required: true },
      { name: 'nurse', label: 'Perawat evaluator' },
      { name: 'conclusion', label: 'Kesimpulan hasil asuhan', type: 'textarea', rows: 4, full: true },
      { name: 'recommendation', label: 'Rekomendasi & rencana pulang', type: 'textarea', rows: 4, full: true },
    ],
  },
];

let activePhase = 'baseline';

const isFilled = (data) =>
  Object.entries(data || {}).some(([key, value]) => {
    if (['date', 'nurse'].includes(key)) return false;
    return Array.isArray(value) ? value.length > 0 : Boolean(String(value ?? '').trim());
  });

/* -------------------------------- dashboard ------------------------------- */

export async function dashboard(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const [score, plans, assessments] = await Promise.all([
      api.get('/api/score?days=30'),
      api.get('/api/care-plans'),
      api.get('/api/assessments'),
    ]);

    const days = score.days;
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? days.find((d) => d.date === selectedDate) || null : null;
      const filled = PHASES.filter((phase) => isFilled(assessments[phase.key]?.data)).length;
      const activePlans = plans.filter((p) => p.status === 'Berjalan').length;
      const week = days.slice(-7);
      const avgScreen = Math.round(week.reduce((s, d) => s + (d.screenMin || 0), 0) / week.filter((d) => d.screenMin != null).length || 0) || null;
      const avgSleep = Math.round(week.reduce((s, d) => s + (d.sleepMin || 0), 0) / week.filter((d) => d.sleepMin != null).length || 0) || null;

      root.innerHTML =
        pageHead(
          'Dashboard Perawat',
          'Pantau keseimbangan harian, asesmen, dan rencana asuhan anak.',
          `<a class="btn" href="#/nurse/monitoring">📈 Monitoring Harian</a>
           <a class="btn primary" href="#/nurse/assessment">📝 Lanjut Asesmen</a>`
        ) +
        patientBanner(ctx.boot.child) +
        `<div class="stat-grid" style="margin-top:18px">
          ${statCard({ icon: '📝', label: 'Asesmen terisi', value: `${filled}/4`, hint: 'SGD 1 & 2 → Evaluasi akhir', tone: 'amber' })}
          ${statCard({ icon: '🧭', label: 'Rencana berjalan', value: activePlans, hint: `${plans.length} total rencana`, tone: 'sky' })}
          ${statCard({ icon: '📱', label: 'Rata-rata screen time', value: avgScreen ? fmtDuration(avgScreen) : '—', hint: '7 hari terakhir', tone: 'rose' })}
          ${statCard({ icon: '🌙', label: 'Rata-rata tidur', value: avgSleep ? fmtHours(avgSleep) : '—', hint: '7 hari terakhir' })}
        </div>
        <div style="margin-top:18px">
          ${scoreCard(score, { subtitle: 'Dari catatan harian orang tua', selectedDay })}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Screen time harian</div><div class="card-sub">Target ${score.target} menit/hari<span class="no-print">. Geser grafik untuk melihat hari sebelumnya, klik batang untuk detail.</span></div></div></div>
          ${screenChart(days, score.target)}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Progres asesmen keperawatan</div><div class="card-sub">SGD 1 & 2, implementasi 1 & 2, evaluasi akhir</div></div></div>
          <div class="stepper vertical" style="margin-bottom:0">
            ${PHASES.map((phase, index) => {
              const done = isFilled(assessments[phase.key]?.data);
              return `<a class="step ${done ? 'done' : ''}" href="#/nurse/assessment" style="text-decoration:none;color:inherit">
                <div class="step-no">${done ? '✓' : index + 1}</div>
                <strong>${phase.label}</strong>
                <small>${done ? 'Terisi' : 'Belum diisi'}</small>
              </a>`;
            }).join('')}
          </div>
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Rencana asuhan</div><div class="card-sub">${activePlans} berjalan dari ${plans.length} rencana</div></div></div>
          <div class="table-wrap">
            <table class="data">
              <thead><tr><th>Rencana asuhan</th><th>PIC</th><th>Status</th></tr></thead>
              <tbody>
                ${
                  plans.length
                    ? plans
                        .slice(0, 5)
                        .map(
                          (p) => `<tr><td class="cell-title">${escapeHtml(p.title)}</td><td>${escapeHtml(p.pic || '—')}</td><td>${statusBadge(p.status)}</td></tr>`
                        )
                        .join('')
                    : `<tr><td colspan="3"><div class="empty">Belum ada rencana asuhan.</div></td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>`;
      bindChart();
    }

    function bindChart() {
      const scroll = root.querySelector('[data-chart-scroll]');
      if (scroll && !scroll.dataset.ready) {
        scroll.scrollLeft = scroll.scrollWidth;
        scroll.dataset.ready = '1';
      }
      root.querySelectorAll('[data-day]').forEach((el) => {
        try {
          const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
          if (selectedDate && d.date === selectedDate) el.classList.add('chart-day-selected');
        } catch {}
        el.addEventListener('click', () => {
          try {
            const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
            const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
            selectedDate = d.date === selectedDate ? null : d.date;
            render();
            const s = root.querySelector('[data-chart-scroll]');
            if (s && scrollLeft != null) {
              s.scrollLeft = scrollLeft;
              s.dataset.ready = '1';
            }
          } catch {}
        });
      });
      bindScoreCard(root, (date) => {
        selectedDate = date;
        render();
      });
    }

    render();
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* -------------------------------- assessment ------------------------------ */

function comparisonTable(score) {
  const { baseline, latest } = score.comparison;
  const rows = [
    { label: 'Screen time (menit)', before: baseline.screen, after: latest.screen, format: (v) => (v == null ? '—' : fmtDuration(v)), lowerBetter: true },
    { label: 'Durasi tidur', before: baseline.sleep, after: latest.sleep, format: (v) => (v == null ? '—' : fmtHours(v)), lowerBetter: false },
    { label: 'Aktivitas fisik (menit)', before: baseline.activity, after: latest.activity, format: (v) => (v == null ? '—' : fmtDuration(v)), lowerBetter: false },
    { label: 'Balance score', before: baseline.score, after: latest.score, format: (v) => (v == null ? '—' : `${v}/100`), lowerBetter: false },
  ];

  return `<div class="table-wrap">
    <table class="data">
      <thead><tr><th>Indikator</th><th>SGD 1 & 2 (awal)</th><th>Terkini</th><th>Perubahan</th></tr></thead>
      <tbody>${rows
        .map((row) => {
          const delta = row.before != null && row.after != null ? row.after - row.before : null;
          const good = delta == null ? null : row.lowerBetter ? delta < 0 : delta > 0;
          const tone = delta == null ? 'gray' : delta === 0 ? 'gray' : good ? 'green' : 'red';
          const sign = delta == null ? '' : delta > 0 ? '+' : '';
          return `<tr>
            <td class="cell-title">${row.label}</td>
            <td>${row.format(row.before)}</td>
            <td>${row.format(row.after)}</td>
            <td><span class="badge ${tone}">${delta == null ? '—' : `${sign}${Math.round(delta)}`}</span></td>
          </tr>`;
        })
        .join('')}</tbody>
    </table>
  </div>
  <p class="small muted" style="margin-top:8px">Perbandingan dihitung dari paruh awal dan paruh akhir periode 14 hari terakhir.</p>`;
}

function fieldMarkup(field, value) {
  const full = field.full || ['textarea', 'checkbox-group'].includes(field.type);
  const id = `af-${field.name}`;

  if (field.type === 'textarea') {
    return `<div class="field ${full ? 'full' : ''}"><label for="${id}">${escapeHtml(field.label)}</label>
      <textarea class="textarea" id="${id}" name="${field.name}" rows="${field.rows || 3}">${escapeHtml(value ?? '')}</textarea></div>`;
  }
  if (field.type === 'checkbox-group') {
    const selected = Array.isArray(value) ? value : [];
    return `<div class="field full"><label>${escapeHtml(field.label)}</label>
      <div class="check-grid">${field.options
        .map(
          (opt) => `<label class="check"><input type="checkbox" name="${field.name}" value="${escapeHtml(opt)}" ${selected.includes(opt) ? 'checked' : ''}/><span>${escapeHtml(opt)}</span></label>`
        )
        .join('')}</div></div>`;
  }
  if (field.type === 'date') {
    return `<div class="field ${full ? 'full' : ''}"><label for="${id}">${escapeHtml(field.label)}</label>
      <input class="input" id="${id}" type="date" name="${field.name}" value="${escapeHtml(value ?? '')}" /></div>`;
  }
  return `<div class="field ${full ? 'full' : ''}"><label for="${id}">${escapeHtml(field.label)}</label>
    <input class="input" id="${id}" type="${field.type || 'text'}" name="${field.name}" value="${escapeHtml(value ?? '')}" placeholder="${escapeHtml(field.placeholder || '')}" /></div>`;
}

async function drawAssessment(root, ctx) {
  const [assessments, score] = await Promise.all([api.get('/api/assessments'), api.get('/api/score?days=14')]);
  const phase = PHASES.find((p) => p.key === activePhase) || PHASES[0];
  const data = assessments[phase.key]?.data || {};

  root.innerHTML =
    pageHead(
      'Asesmen & Evaluasi Keperawatan',
      'Dokumentasikan SGD 1 & 2, implementasi, dan evaluasi akhir asuhan.',
      `<span class="badge blue">${PHASES.filter((p) => isFilled(assessments[p.key]?.data)).length}/4 tahap terisi</span>`
    ) +
    `<div class="stepper">
      ${PHASES.map((p, index) => {
        const filled = isFilled(assessments[p.key]?.data);
        return `<button class="step ${p.key === phase.key ? 'active' : ''} ${filled ? 'done' : ''}" data-phase="${p.key}">
          <div class="step-no">${filled ? '✓' : index + 1}</div>
          <strong>${p.label}</strong>
          <small>${p.sub}</small>
        </button>`;
      }).join('')}
    </div>
    ${phase.key === 'final' ? `<div class="card" style="margin-bottom:18px">
      <div class="card-head"><div><div class="card-title">Perbandingan SGD 1 & 2 vs Terkini</div><div class="card-sub">Data otomatis dari catatan harian</div></div></div>
      ${comparisonTable(score)}
    </div>` : ''}
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">${phase.label}</div><div class="card-sub">${phase.sub} · terakhir diperbarui ${assessments[phase.key] ? escapeHtml(relativeTime(assessments[phase.key].updated_at)) : 'belum pernah'}</div></div>
        ${isFilled(data) ? '<span class="badge green">✓ Sudah diisi</span>' : '<span class="badge amber">Belum diisi</span>'}
      </div>
      <form data-assessment class="form-grid">
        ${phase.fields.map((f) => fieldMarkup(f, data[f.name])).join('')}
        <div class="field full" style="flex-direction:row;justify-content:flex-end;gap:8px;border-top:1px solid var(--line);padding-top:14px">
          <button type="button" class="btn" data-reset>Muat ulang data</button>
          <button type="submit" class="btn primary" data-save>💾 Simpan ${phase.label}</button>
        </div>
      </form>
    </div>`;

  root.querySelectorAll('[data-phase]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePhase = btn.dataset.phase;
      drawAssessment(root, ctx);
    });
  });

  root.querySelector('[data-reset]').addEventListener('click', () => drawAssessment(root, ctx));

  root.querySelector('[data-assessment]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = {};
    for (const field of phase.fields) {
      if (field.type === 'checkbox-group') {
        values[field.name] = Array.from(form.querySelectorAll(`[name="${field.name}"]:checked`)).map((i) => i.value);
      } else {
        const input = form.querySelector(`[name="${field.name}"]`);
        values[field.name] = input ? input.value.trim() : '';
      }
    }

    const summaryMap = {
      baseline: `SGD 1 & 2: ${values.screen_history?.slice(0, 80) || 'pengkajian awal'}`,
      impl1: `Implementasi 1: ${(values.methods || []).join(', ') || 'intervensi tahap 1'}`,
      impl2: `Implementasi 2: ${(values.methods || []).join(', ') || 'intervensi tahap 2'}`,
      final: `Evaluasi akhir: ${values.conclusion?.slice(0, 100) || 'evaluasi'}`,
    };

    const button = form.querySelector('[data-save]');
    button.disabled = true;
    button.textContent = 'Menyimpan…';
    try {
      await api.put(`/api/assessments/${phase.key}`, { data: values, summary: summaryMap[phase.key] });
      toast(`${phase.label} berhasil disimpan.`);
      await drawAssessment(root, ctx);
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
      button.textContent = `💾 Simpan ${phase.label}`;
    }
  });
}

export async function assessment(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    await drawAssessment(root, ctx);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* -------------------------------- care plans ------------------------------ */

async function drawCarePlans(root) {
  const plans = await api.get('/api/care-plans');
  const counts = {
    Berjalan: plans.filter((p) => p.status === 'Berjalan').length,
    Selesai: plans.filter((p) => p.status === 'Selesai').length,
    Rencana: plans.filter((p) => p.status === 'Rencana').length,
  };

  root.innerHTML =
    pageHead(
      'Rencana Asuhan',
      'Susun dan evaluasi intervensi keperawatan bersama keluarga.',
      `<button class="btn primary" data-add>+ Tambah Rencana</button>`
    ) +
    `<div class="stat-grid">
      ${statCard({ icon: '🏃', label: 'Berjalan', value: counts.Berjalan, hint: 'Intervensi aktif', tone: 'sky' })}
      ${statCard({ icon: '✅', label: 'Selesai', value: counts.Selesai, hint: 'Tercapai' })}
      ${statCard({ icon: '📝', label: 'Rencana', value: counts.Rencana, hint: 'Belum dimulai', tone: 'amber' })}
    </div>
    <div class="card">
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Rencana</th><th>PIC</th><th>Status</th><th>Periode</th><th>Aksi</th></tr></thead>
        <tbody>${
          plans.length
            ? plans
                .map(
                  (p) => `<tr>
                    <td style="max-width:420px"><div class="cell-title">${escapeHtml(p.title)}</div><div class="cell-sub">${escapeHtml(p.description || '')}</div></td>
                    <td>${escapeHtml(p.pic || '—')}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td class="nowrap small">${p.start_date ? fmtDate(p.start_date) : '—'} → ${p.end_date ? fmtDate(p.end_date) : '—'}</td>
                    <td class="actions">
                      <button class="btn sm" data-edit="${p.id}">Edit</button>
                      <button class="btn sm danger" data-del="${p.id}">Hapus</button>
                    </td>
                  </tr>`
                )
                .join('')
            : `<tr><td colspan="5"><div class="empty"><div class="empty-ico">🧭</div>Belum ada rencana asuhan.</div></td></tr>`
        }</tbody>
      </table></div>
    </div>`;

  function formFor(plan = null) {
    openForm({
      title: plan ? 'Edit Rencana Asuhan' : 'Tambah Rencana Asuhan',
      fields: [
        { name: 'title', label: 'Judul rencana', required: true, placeholder: 'Contoh: Sleep hygiene rutin malam' },
        { name: 'pic', label: 'Penanggung jawab', placeholder: 'Ns. …' },
        { name: 'status', label: 'Status', type: 'select', options: ['Rencana', 'Berjalan', 'Selesai'] },
        { name: 'start_date', label: 'Tanggal mulai', type: 'date' },
        { name: 'end_date', label: 'Target selesai', type: 'date' },
        { name: 'description', label: 'Uraian intervensi', type: 'textarea', rows: 4 },
      ],
      values: plan || { status: 'Rencana', start_date: todayISO() },
      onSubmit: async (values) => {
        if (plan) await api.put(`/api/care-plans/${plan.id}`, values);
        else await api.post('/api/care-plans', values);
        toast(plan ? 'Rencana diperbarui.' : 'Rencana ditambahkan.');
        await drawCarePlans(root);
      },
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  root.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const plan = plans.find((p) => p.id === Number(btn.dataset.edit));
      if (plan) formFor(plan);
    });
  });
  root.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const plan = plans.find((p) => p.id === Number(btn.dataset.del));
      if (!plan) return;
      const ok = await confirmDialog({
        title: 'Hapus rencana asuhan',
        message: `Hapus rencana <strong>${escapeHtml(plan.title)}</strong>?`,
      });
      if (!ok) return;
      try {
        await api.del(`/api/care-plans/${plan.id}`);
        toast('Rencana dihapus.');
        await drawCarePlans(root);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
}

export async function careplans(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawCarePlans(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* -------------------------------- monitoring ------------------------------- */

export async function monitoring(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const score = await api.get('/api/score?days=30');
    const days = score.days;
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? days.find((d) => d.date === selectedDate) || null : null;
      const tableRows = days
        .slice()
        .map(
          (d) => `<tr data-row-date="${escapeHtml(d.date)}" class="${selectedDate === d.date ? 'row-selected' : ''}" style="cursor:pointer">
            <td class="nowrap">${fmtDate(d.date)}</td>
            <td>${d.screenMin == null ? '—' : `<span class="badge ${d.screenMin > score.target ? 'red' : 'green'}">${fmtDuration(d.screenMin)}</span>`}</td>
            <td>${d.sleepMin == null ? '—' : fmtHours(d.sleepMin)}</td>
            <td>${d.activityMin == null ? '—' : fmtDuration(d.activityMin)}</td>
            <td>${d.mood ? moodLabel(d.mood) : '—'}</td>
            <td style="max-width:240px">${behaviorLabels(d.behaviors)}</td>
            <td>${d.score == null ? '<span class="muted">—</span>' : `<span class="badge ${d.score >= 80 ? 'green' : d.score >= 60 ? 'amber' : 'red'}">${d.score}</span>`}</td>
          </tr>`
        )
        .join('');

      root.innerHTML =
        pageHead(
          'Monitoring Harian',
          'Rekap catatan harian dan skor keseimbangan anak.',
          `<button class="btn" onclick="window.print()">🖨️ Cetak</button>`
        ) +
        patientBanner(ctx.boot.child) +
        `<div style="margin-top:18px">
          ${scoreCard(score, { subtitle: 'Dari catatan harian orang tua', selectedDay })}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Screen time</div><div class="card-sub">Target ${score.target} menit/hari<span class="no-print">. Geser grafik untuk melihat hari sebelumnya, klik batang untuk detail.</span></div></div></div>
          ${screenChart(days, score.target)}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Rekap harian</div><div class="card-sub">Dari tanggal pertama sampai hari ini<span class="no-print"> · klik baris untuk detail</span></div></div></div>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Tanggal</th><th>Screen time</th><th>Tidur</th><th>Aktivitas</th><th>Mood</th><th>Perilaku</th><th>Skor</th></tr></thead>
            <tbody>${tableRows || `<tr><td colspan="7"><div class="empty">Belum ada data.</div></td></tr>`}</tbody>
          </table></div>
        </div>`;
      bindChart();
    }

    function bindChart() {
      const scroll = root.querySelector('[data-chart-scroll]');
      if (scroll && !scroll.dataset.ready) {
        scroll.scrollLeft = scroll.scrollWidth;
        scroll.dataset.ready = '1';
      }
      root.querySelectorAll('[data-day]').forEach((el) => {
        try {
          const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
          if (selectedDate && d.date === selectedDate) el.classList.add('chart-day-selected');
        } catch {}
        el.addEventListener('click', () => {
          try {
            const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
            const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
            selectedDate = d.date === selectedDate ? null : d.date;
            render();
            const s = root.querySelector('[data-chart-scroll]');
            if (s && scrollLeft != null) {
              s.scrollLeft = scrollLeft;
              s.dataset.ready = '1';
            }
          } catch {}
        });
      });
      root.querySelectorAll('[data-row-date]').forEach((row) => {
        row.addEventListener('click', () => {
          const date = row.getAttribute('data-row-date');
          const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
          selectedDate = date === selectedDate ? null : date;
          render();
          const s = root.querySelector('[data-chart-scroll]');
          if (s && scrollLeft != null) {
            s.scrollLeft = scrollLeft;
            s.dataset.ready = '1';
          }
        });
      });
      bindScoreCard(root, (date) => {
        selectedDate = date;
        render();
      });
    }

    render();
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
