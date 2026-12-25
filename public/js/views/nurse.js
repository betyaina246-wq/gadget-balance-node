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
      { name: 'nurse', label: 'Perawat pengkaji', placeholder: 'Ns. ÔÇª' },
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
      api.get('/api/score?days=14'),
      api.get('/api/care-plans'),
      api.get('/api/assessments'),
    ]);

    const filled = PHASES.filter((phase) => isFilled(assessments[phase.key]?.data)).length;
    const activePlans = plans.filter((p) => p.status === 'Berjalan').length;
    const week = score.days.slice(-7);
    const avgScreen = Math.round(week.reduce((s, d) => s + (d.screenMin || 0), 0) / week.filter((d) => d.screenMin != null).length || 0) || null;
    const avgSleep = Math.round(week.reduce((s, d) => s + (d.sleepMin || 0), 0) / week.filter((d) => d.sleepMin != null).length || 0) || null;
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? score.days.find((d) => d.date === selectedDate) || null : null;
      root.innerHTML =
        pageHead(
          'Dashboard Perawat',
          'Pantau keseimbangan harian, asesmen, dan rencana asuhan anak.',
          `<a class="btn" href="#/nurse/monitoring">?? Monitoring Harian</a>
         <a class="btn primary" href="#/nurse/assessment">?? Lanjut Asesmen</a>`
        ) +
        patientBanner(ctx.boot.child) +
        `<div class="stat-grid" style="margin-top:18px">
          ${statCard({ icon: '??', label: 'Asesmen terisi', value: `${filled}/4`, hint: 'SGD 1 & 2 ? Evaluasi akhir', tone: 'amber' })}
          ${statCard({ icon: '??', label: 'Rencana berjalan', value: activePlans, hint: `${plans.length} total rencana`, tone: 'sky' })}
          ${statCard({ icon: '??', label: 'Rata-rata screen time', value: avgScreen ? fmtDuration(avgScreen) : '?', hint: '7 hari terakhir', tone: 'rose' })}
          ${statCard({ icon: '??', label: 'Rata-rata tidur', value: avgSleep ? fmtHours(avgSleep) : '?', hint: '7 hari terakhir' })}
        </div>
        <div style="margin-top:18px">
          ${scoreCard(score, { subtitle: 'Dari catatan harian orang tua', selectedDay })}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head">
            <div>
              <div class="card-title">Screen time harian</div>
              <div class="card-sub">Geser grafik untuk melihat hari sebelumnya. Klik batang untuk melihat detail hari itu.</div>
            </div>
          </div>
          ${screenChart(score.days, score.target)}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Progres asesmen keperawatan</div><div class="card-sub">SGD 1 & 2, implementasi 1 & 2, evaluasi akhir</div></div></div>
          <div class="stepper vertical" style="margin-bottom:0">
            ${PHASES.map((phase, index) => {
              const done = isFilled(assessments[phase.key]?.data);
              return `<a class="step ${done ? 'done' : ''}" href="#/nurse/assessment" style="text-decoration:none;color:inherit">
                <div class="step-no">${done ? '?' : index + 1}</div>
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
              <thead><tr><th>Diagnosis / masalah</th><th>Intervensi</th><th>Target</th><th>Status</th></tr></thead>
              <tbody>${plans.length ? plans.slice(0, 6).map((p) => `<tr>
                <td><strong>${escapeHtml(p.diagnosis)}</strong></td>
                <td class="small muted">${escapeHtml(p.intervention)}</td>
                <td class="small">${escapeHtml(p.target || '?')}</td>
                <td>${statusBadge(p.status)}</td>
              </tr>`).join('') : '<tr><td colspan="4"><div class="empty">Belum ada rencana asuhan.</div></td></tr>'}</tbody>
            </table>
          </div>
        </div>`;
      bindChart();
    }

    function bindChart() {
      const scroll = root.querySelector('[data-chart-scroll]');
      if (scroll && !scroll.dataset.ready) { scroll.scrollLeft = scroll.scrollWidth; scroll.dataset.ready = '1'; }
      root.querySelectorAll('[data-day]').forEach((el) => {
        try {
          const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
          if (selectedDate && d.date === selectedDate) el.classList.add('chart-day-selected');
        } catch {}
        el.addEventListener('click', () => {
          try {
            const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
            const next = d.date === selectedDate ? null : d.date;
            const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
            selectedDate = next;
            render();
            const s = root.querySelector('[data-chart-scroll]');
            if (s && scrollLeft != null) { s.scrollLeft = scrollLeft; s.dataset.ready = '1'; }
          } catch {}
        });
      });
      root.querySelector('[data-score-reset]')?.addEventListener('click', () => { selectedDate = null; render(); });
    }

    render();
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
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
      ${statCard({ icon: '­ƒÅâ', label: 'Berjalan', value: counts.Berjalan, hint: 'Intervensi aktif', tone: 'sky' })}
      ${statCard({ icon: 'Ô£à', label: 'Selesai', value: counts.Selesai, hint: 'Tercapai' })}
      ${statCard({ icon: '­ƒôØ', label: 'Rencana', value: counts.Rencana, hint: 'Belum dimulai', tone: 'amber' })}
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
                    <td>${escapeHtml(p.pic || 'ÔÇö')}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td class="nowrap small">${p.start_date ? fmtDate(p.start_date) : 'ÔÇö'} ÔåÆ ${p.end_date ? fmtDate(p.end_date) : 'ÔÇö'}</td>
                    <td class="actions">
                      <button class="btn sm" data-edit="${p.id}">Edit</button>
                      <button class="btn sm danger" data-del="${p.id}">Hapus</button>
                    </td>
                  </tr>`
                )
                .join('')
            : `<tr><td colspan="5"><div class="empty"><div class="empty-ico">­ƒº¡</div>Belum ada rencana asuhan.</div></td></tr>`
        }</tbody>
      </table></div>
    </div>`;

  function formFor(plan = null) {
    openForm({
      title: plan ? 'Edit Rencana Asuhan' : 'Tambah Rencana Asuhan',
      fields: [
        { name: 'title', label: 'Judul rencana', required: true, placeholder: 'Contoh: Sleep hygiene rutin malam' },
        { name: 'pic', label: 'Penanggung jawab', placeholder: 'Ns. ÔÇª' },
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
    const score = await api.get('/api/score?days=14');
    const days = score.days;
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? days.find((d) => d.date === selectedDate) || null : null;
      const tableRows = days
        .slice()
        .reverse()
        .map((d) => `<tr data-row-date="${escapeHtml(d.date)}" class="${selectedDate===d.date ? 'row-selected' : ''}" style="cursor:pointer">
          <td class="nowrap">${fmtDate(d.date)}</td>
          <td>${d.screenMin == null ? '?' : `<span class="badge ${d.screenMin > score.target ? 'red' : 'green'}">${fmtDuration(d.screenMin)}</span>`}</td>
          <td>${d.sleepMin == null ? '?' : fmtHours(d.sleepMin)}</td>
          <td>${d.mood ? moodLabel(d.mood) : '?'}</td>
          <td style="max-width:240px">${behaviorLabels(d.behaviors)}</td>
          <td>${d.score == null ? '<span class="muted">?</span>' : `<span class="badge ${d.score >= 80 ? 'green' : d.score >= 60 ? 'amber' : 'red'}">${d.score}</span>`}</td>
        </tr>`)
        .join('');

      root.innerHTML =
        pageHead(
          'Monitoring Harian',
          'Rekap 14 hari catatan harian dan skor keseimbangan anak.',
          `<button class="btn" onclick="window.print()">??? Cetak</button>`
        ) +
        patientBanner(ctx.boot.child) +
        `<div style="margin-top:18px">
          ${scoreCard(score, { subtitle: 'Dari catatan harian orang tua', selectedDay })}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head">
            <div>
              <div class="card-title">Screen time</div>
              <div class="card-sub">Target ${score.target} menit/hari. Geser grafik untuk melihat hari sebelumnya, klik batang untuk melihat detail.</div>
            </div>
          </div>
          ${screenChart(days, score.target)}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Rekap harian</div><div class="card-sub">Diurutkan dari hari terbaru</div></div></div>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Tanggal</th><th>Screen time</th><th>Tidur</th><th>Mood</th><th>Perilaku</th><th>Skor</th></tr></thead>
            <tbody>${tableRows || `<tr><td colspan="6"><div class="empty">Belum ada data.</div></td></tr>`}</tbody>
          </table></div>
        </div>`;
      bindChart();
    }

    function bindChart() {
      const scroll = root.querySelector('[data-chart-scroll]');
      if (scroll && !scroll.dataset.ready) { scroll.scrollLeft = scroll.scrollWidth; scroll.dataset.ready = '1'; }
      root.querySelectorAll('[data-day]').forEach((el) => {
        try {
          const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
          if (selectedDate && d.date === selectedDate) el.classList.add('chart-day-selected');
        } catch {}
        el.addEventListener('click', () => {
          try {
            const d = JSON.parse(decodeURIComponent(el.getAttribute('data-day')));
            const next = d.date === selectedDate ? null : d.date;
            const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
            selectedDate = next;
            render();
            const s = root.querySelector('[data-chart-scroll]');
            if (s && scrollLeft != null) { s.scrollLeft = scrollLeft; s.dataset.ready = '1'; }
          } catch {}
        });
      });
      root.querySelectorAll('[data-row-date]').forEach((row) => {
        row.addEventListener('click', () => {
          const date = row.getAttribute('data-row-date');
          selectedDate = date === selectedDate ? null : date;
          render();
        });
      });
      root.querySelector('[data-score-reset]')?.addEventListener('click', () => { selectedDate = null; render(); });
    }

    render();
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
