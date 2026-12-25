import { api } from '../api.js';
import {
  escapeHtml,
  fmtDate,
  fmtDateLong,
  fmtDuration,
  fmtHours,
  fmtDateTime,
  todayISO,
  moodLabel,
  behaviorLabels,
  statusBadge,
  toast,
  openForm,
  openModal,
  confirmDialog,
  relativeTime,
} from '../ui.js';
import { loadingHtml, errorHtml, pageHead, statCard, scoreCard, patientBanner, emptyCard } from './shared.js';
import { screenChart } from '../charts.js';

const DEVICES = ['Handphone', 'Tablet', 'Televisi', 'Laptop', 'Lainnya'];
const QUALITIES = ['Baik', 'Cukup', 'Buruk'];

function link(role, module, label, primary = false) {
  return `<a class="btn ${primary ? 'primary' : ''}" href="#/${role}/${module}">${label}</a>`;
}

/* -------------------------------- dashboard ------------------------------- */

export async function dashboard(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const child = ctx.boot.child;
    const [score, gadget, sleep, mood, materials] = await Promise.all([
      api.get('/api/score?days=30'),
      api.get('/api/gadget-logs?limit=10'),
      api.get('/api/sleep-logs?limit=10'),
      api.get('/api/mood-logs?limit=10'),
      api.get('/api/materials?status=Terbit'),
    ]);

    const days = score.days;
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? days.find((d) => d.date === selectedDate) || null : null;
      const display = selectedDay || score.today || {};
      const recent = [
        ...gadget.map((r) => ({ type: '📱 Gadget', title: `${fmtDuration(r.duration_min)} · ${r.device || '-'}`, detail: r.activity || '', ts: r.created_at })),
        ...sleep.map((r) => ({ type: '🌙 Tidur', title: `${fmtHours(r.duration_min)}`, detail: `${r.bedtime || '-'} – ${r.wake_time || '-'}`, ts: r.created_at })),
        ...mood.map((r) => ({ type: '🙂 Mood', title: moodLabel(r.mood), detail: r.condition_notes || '', ts: r.created_at })),
      ]
        .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
        .slice(0, 6);

      root.innerHTML =
        pageHead(
          `Halo, ${child?.parent_name ? escapeHtml(child.parent_name.split(' ')[0]) : 'Bunda'} 👋`,
          `Pantau keseimbangan gadget ${escapeHtml(child?.name || 'anak')} hari ini.`,
          `${link('parent', 'gadget', '📱 Catat Gadget', true)}
           ${link('parent', 'sleep', '🌙 Catat Tidur')}`
        ) +
        patientBanner(child, `<span class="badge gray">${escapeHtml(fmtDateLong(new Date()))}</span>`) +
        `<div class="stat-grid" style="margin-top:18px">
          ${statCard({ icon: '📱', label: selectedDay ? 'Screen time' : 'Screen time hari ini', value: display.screenMin == null ? '—' : fmtDuration(display.screenMin), hint: selectedDay ? fmtDate(display.date) : `Target ${score.target} menit`, tone: display.screenMin > score.target ? 'rose' : '' })}
          ${statCard({ icon: '🌙', label: selectedDay ? 'Tidur' : 'Tidur semalam', value: display.sleepMin == null ? '—' : fmtHours(display.sleepMin), hint: selectedDay ? fmtDate(display.date) : 'Target 10–13 jam', tone: 'sky' })}
          ${statCard({ icon: '🏃', label: 'Aktivitas fisik', value: display.activityMin == null ? '—' : fmtDuration(display.activityMin), hint: selectedDay ? fmtDate(display.date) : 'Target 180 menit', tone: 'amber' })}
          ${statCard({ icon: '🙂', label: selectedDay ? 'Mood' : 'Mood hari ini', value: display.mood ? moodLabel(display.mood) : '—', hint: selectedDay ? fmtDate(display.date) : (display.behaviors?.length ? `${display.behaviors.length} catatan perilaku` : 'Belum ada catatan'), tone: 'violet' })}
        </div>
        <div class="grid-2">
          ${scoreCard(score, { subtitle: 'Dihitung otomatis dari catatan harian Anda', selectedDay })}
        </div>
        <div class="card" style="margin-top:18px">
          <div class="card-head"><div><div class="card-title">Screen time harian</div><div class="card-sub">Geser grafik untuk melihat hari sebelumnya, klik batang untuk detail hari itu</div></div><span class="badge ${score.overall >= 80 ? 'green' : score.overall >= 60 ? 'amber' : 'red'}">${escapeHtml(score.label)}</span></div>
          ${screenChart(days, score.target)}
          <div class="chart-legend"><span><i style="background:#14b8a6"></i>Dalam target</span><span><i style="background:#f43f5e"></i>Melebihi target</span><span><i style="background:#d97706"></i>Target</span></div>
        </div>
        <div class="grid-2-1" style="margin-top:18px">
          <div class="card">
            <div class="card-head"><div><div class="card-title">Catatan terakhir</div><div class="card-sub">Riwayat pengisian Anda</div></div></div>
            ${
              recent.length
                ? `<ul class="timeline">${recent
                    .map(
                      (item) => `<li class="tl-item">
                        <div class="tl-meta"><span>${item.type}</span><span>${escapeHtml(relativeTime(item.ts))}</span></div>
                        <strong>${escapeHtml(item.title)}</strong>
                        ${item.detail ? `<p>${escapeHtml(item.detail)}</p>` : ''}
                      </li>`
                    )
                    .join('')}</ul>`
                : `<div class="empty"><div class="empty-ico">📝</div>Mulai catat penggunaan gadget, tidur, dan mood anak.</div>`
            }
          </div>
          <div class="stack">
            <div class="card">
              <div class="card-head"><div><div class="card-title">Materi edukasi</div><div class="card-sub">${materials.length} materi dari Farmasi</div></div></div>
              ${
                materials.slice(0, 2).map(
                  (m) => `<div style="padding:9px 0;border-bottom:1px solid var(--line)">
                    <div class="cell-title">${escapeHtml(m.title)}</div>
                    <div class="cell-sub">${escapeHtml(m.category || '-')} · ${escapeHtml(m.audience || '')}</div>
                  </div>`
                ).join('') || `<div class="empty">Belum ada materi terbit.</div>`
              }
              <div style="margin-top:12px">${link('parent', 'materials', 'Lihat semua materi')}</div>
            </div>
            <div class="card">
              <div class="card-head"><div><div class="card-title">Menu cepat</div></div></div>
              <div class="row">${link('parent', 'gadget', '📱 Gadget')}${link('parent', 'sleep', '🌙 Tidur')}${link('parent', 'mood', '🙂 Mood')}</div>
            </div>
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
      root.querySelector('[data-score-reset]')?.addEventListener('click', () => {
        selectedDate = null;
        render();
      });
    }

    render();
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* ---------------------------------- gadget -------------------------------- */

async function drawGadget(root) {
  const rows = await api.get('/api/gadget-logs?limit=120');

  const week = rows.filter((r) => r.date >= new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const totalWeek = week.reduce((sum, r) => sum + Number(r.duration_min), 0);

  root.innerHTML =
    pageHead(
      'Catatan Penggunaan Gadget',
      'Catat durasi, perangkat, dan aktivitas layar anak setiap hari.',
      `<button class="btn primary" data-add>+ Tambah Catatan</button>`
    ) +
    `<div class="stat-grid">
      ${statCard({ icon: '📱', label: 'Total 7 hari', value: fmtDuration(totalWeek), hint: `${week.length} catatan` })}
      ${statCard({ icon: '⏱️', label: 'Rata-rata / hari', value: week.length ? fmtDuration(Math.round(totalWeek / week.length)) : '—', hint: '7 hari terakhir', tone: 'amber' })}
      ${statCard({ icon: '📅', label: 'Total catatan', value: rows.length, hint: 'Seluruh riwayat', tone: 'sky' })}
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="search grow"><input class="input" data-search placeholder="Cari perangkat atau aktivitas…" /></div>
        <span class="badge gray">${rows.length} catatan</span>
      </div>
      <div data-table>${gadgetTable(rows)}</div>
    </div>`;

  function gadgetTable(list) {
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>Tanggal</th><th>Durasi</th><th>Perangkat</th><th>Aktivitas</th><th>Keterangan</th><th>Aksi</th></tr></thead>
      <tbody>${list.length
        ? list
            .map(
              (r) => `<tr>
                <td class="nowrap">${fmtDate(r.date)}</td>
                <td><span class="badge ${r.duration_min > 60 ? 'red' : 'green'}">${fmtDuration(r.duration_min)}</span></td>
                <td>${escapeHtml(r.device || '—')}</td>
                <td>${escapeHtml(r.activity || '—')}</td>
                <td><span class="small muted">${escapeHtml(r.notes || '—')}</span></td>
                <td class="actions">
                  <button class="btn sm" data-edit="${r.id}">Edit</button>
                  <button class="btn sm danger" data-del="${r.id}">Hapus</button>
                </td>
              </tr>`
            )
            .join('')
        : `<tr><td colspan="6"><div class="empty"><div class="empty-ico">📱</div>Belum ada catatan gadget.</div></td></tr>`}</tbody>
    </table></div>`;
  }

  function formFor(row = null) {
    openForm({
      title: row ? 'Edit Catatan Gadget' : 'Tambah Catatan Gadget',
      subtitle: 'Catatan ini memengaruhi balance score harian.',
      fields: [
        { name: 'date', label: 'Tanggal', type: 'date', required: true },
        { name: 'duration_min', label: 'Durasi penggunaan (menit)', type: 'number', min: 1, max: 720, required: true, hint: 'Contoh: 1 jam = 60 menit.' },
        { name: 'device', label: 'Jenis perangkat', type: 'select', required: true, options: DEVICES },
        { name: 'activity', label: 'Aktivitas', required: true, placeholder: 'Menonton YouTube, bermain game, …' },
        { name: 'notes', label: 'Keterangan', type: 'textarea', rows: 3, placeholder: 'Contoh: sulit berhenti saat diminta.' },
      ],
      values: row || { date: todayISO(), device: 'Handphone', duration_min: 60 },
      onSubmit: async (values) => {
        if (row) await api.put(`/api/gadget-logs/${row.id}`, values);
        else await api.post('/api/gadget-logs', values);
        toast(row ? 'Catatan gadget diperbarui.' : 'Catatan gadget ditambahkan.');
        await drawGadget(root);
      },
    });
  }

  function bind(list) {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = list.find((r) => r.id === Number(btn.dataset.edit));
        if (row) formFor(row);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = list.find((r) => r.id === Number(btn.dataset.del));
        if (!row) return;
        const ok = await confirmDialog({
          title: 'Hapus catatan gadget',
          message: `Hapus catatan tanggal <strong>${fmtDate(row.date)}</strong> (${fmtDuration(row.duration_min)})?`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/gadget-logs/${row.id}`);
          toast('Catatan gadget dihapus.');
          await drawGadget(root);
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  root.querySelector('[data-search]').addEventListener('input', (event) => {
    const term = event.target.value.toLowerCase();
    const filtered = rows.filter((r) => `${r.device} ${r.activity} ${r.notes || ''}`.toLowerCase().includes(term));
    root.querySelector('[data-table]').innerHTML = gadgetTable(filtered);
    bind(filtered);
  });
  bind(rows);
}

export async function gadget(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawGadget(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* ---------------------------------- sleep --------------------------------- */

async function drawSleep(root) {
  const rows = await api.get('/api/sleep-logs?limit=120');
  const week = rows.filter((r) => r.date >= new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const avg = week.length ? Math.round(week.reduce((sum, r) => sum + Number(r.duration_min), 0) / week.length) : null;

  root.innerHTML =
    pageHead(
      'Catatan Tidur Anak',
      'Catat waktu tidur dan bangun; durasi dihitung otomatis.',
      `<button class="btn primary" data-add>+ Tambah Catatan</button>`
    ) +
    `<div class="stat-grid">
      ${statCard({ icon: '🌙', label: 'Rata-rata tidur', value: avg == null ? '—' : fmtHours(avg), hint: '7 hari terakhir', tone: 'sky' })}
      ${statCard({ icon: '✅', label: 'Tidur cukup', value: `${week.filter((r) => r.duration_min >= 600).length}/${week.length || 0}`, hint: 'Target ≥10 jam' })}
      ${statCard({ icon: '📅', label: 'Total catatan', value: rows.length, hint: 'Seluruh riwayat', tone: 'amber' })}
    </div>
    <div class="card">
      <div data-table>${sleepTable(rows)}</div>
    </div>`;

  function sleepTable(list) {
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>Tanggal</th><th>Tidur</th><th>Bangun</th><th>Durasi</th><th>Kualitas</th><th>Catatan</th><th>Aksi</th></tr></thead>
      <tbody>${list.length
        ? list
            .map(
              (r) => `<tr>
                <td class="nowrap">${fmtDate(r.date)}</td>
                <td>${escapeHtml(r.bedtime || '—')}</td>
                <td>${escapeHtml(r.wake_time || '—')}</td>
                <td><span class="badge ${r.duration_min >= 600 ? 'green' : 'amber'}">${fmtHours(r.duration_min)}</span></td>
                <td>${statusBadge(r.quality)}</td>
                <td><span class="small muted">${escapeHtml(r.notes || '—')}</span></td>
                <td class="actions">
                  <button class="btn sm" data-edit="${r.id}">Edit</button>
                  <button class="btn sm danger" data-del="${r.id}">Hapus</button>
                </td>
              </tr>`
            )
            .join('')
        : `<tr><td colspan="7"><div class="empty"><div class="empty-ico">🌙</div>Belum ada catatan tidur.</div></td></tr>`}</tbody>
    </table></div>`;
  }

  function formFor(row = null) {
    openForm({
      title: row ? 'Edit Catatan Tidur' : 'Tambah Catatan Tidur',
      subtitle: 'Durasi dihitung otomatis dari jam tidur dan jam bangun.',
      fields: [
        { name: 'date', label: 'Tanggal', type: 'date', required: true },
        { name: 'bedtime', label: 'Waktu tidur', type: 'time', required: true },
        { name: 'wake_time', label: 'Waktu bangun', type: 'time', required: true },
        { name: 'quality', label: 'Kualitas tidur', type: 'select', options: QUALITIES },
        { name: 'notes', label: 'Catatan', type: 'textarea', rows: 3, placeholder: 'Contoh: terbangun 2 kali, minta gadget.' },
      ],
      values: row || { date: todayISO(), bedtime: '21:30', wake_time: '06:30', quality: 'Baik' },
      onSubmit: async (values) => {
        if (row) await api.put(`/api/sleep-logs/${row.id}`, values);
        else await api.post('/api/sleep-logs', values);
        toast(row ? 'Catatan tidur diperbarui.' : 'Catatan tidur ditambahkan.');
        await drawSleep(root);
      },
    });
  }

  function bind(list) {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = list.find((r) => r.id === Number(btn.dataset.edit));
        if (row) formFor(row);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = list.find((r) => r.id === Number(btn.dataset.del));
        if (!row) return;
        const ok = await confirmDialog({
          title: 'Hapus catatan tidur',
          message: `Hapus catatan tidur tanggal <strong>${fmtDate(row.date)}</strong>?`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/sleep-logs/${row.id}`);
          toast('Catatan tidur dihapus.');
          await drawSleep(root);
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  bind(rows);
}

export async function sleep(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawSleep(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* ---------------------------------- mood ---------------------------------- */

async function drawMood(root) {
  const rows = await api.get('/api/mood-logs?limit=120');
  const week = rows.filter((r) => r.date >= new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));

  root.innerHTML =
    pageHead(
      'Catatan Mood Anak',
      'Catat suasana hati, perilaku, dan aktivitas fisik anak.',
      `<button class="btn primary" data-add>+ Tambah Catatan</button>`
    ) +
    `<div class="stat-grid">
      ${statCard({ icon: '😊', label: 'Mood terbanyak', value: week.length ? moodLabel(week[0].mood) : '—', hint: 'Catatan terakhir', tone: 'violet' })}
      ${statCard({ icon: '🏃', label: 'Rata-rata aktivitas', value: week.length ? fmtDuration(Math.round(week.reduce((s, r) => s + Number(r.activity_min || 0), 0) / week.length)) : '—', hint: '7 hari terakhir', tone: 'amber' })}
      ${statCard({ icon: '📅', label: 'Total catatan', value: rows.length, hint: 'Seluruh riwayat' })}
    </div>
    <div class="card">
      <div data-table>${moodTable(rows)}</div>
    </div>`;

  function moodTable(list) {
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th>Tanggal</th><th>Mood</th><th>Perilaku</th><th>Aktivitas fisik</th><th>Kondisi</th><th>Aksi</th></tr></thead>
      <tbody>${list.length
        ? list
            .map((r) => {
              let behaviors = [];
              try { behaviors = JSON.parse(r.behaviors || '[]'); } catch { behaviors = []; }
              return `<tr>
                <td class="nowrap">${fmtDate(r.date)}</td>
                <td>${moodLabel(r.mood)}</td>
                <td style="max-width:260px">${behaviorLabels(behaviors)}</td>
                <td>${r.activity_min == null ? '—' : fmtDuration(r.activity_min)}</td>
                <td><span class="small muted">${escapeHtml(r.condition_notes || '—')}</span></td>
                <td class="actions">
                  <button class="btn sm" data-edit="${r.id}">Edit</button>
                  <button class="btn sm danger" data-del="${r.id}">Hapus</button>
                </td>
              </tr>`;
            })
            .join('')
        : `<tr><td colspan="6"><div class="empty"><div class="empty-ico">🙂</div>Belum ada catatan mood.</div></td></tr>`}</tbody>
    </table></div>`;
  }

  function formFor(row = null) {
    let selected = [];
    try { selected = JSON.parse(row?.behaviors || '[]'); } catch { selected = []; }
    openForm({
      title: row ? 'Edit Catatan Mood' : 'Tambah Catatan Mood',
      subtitle: 'Data perilaku dipakai untuk menghitung komponen regulasi emosi.',
      fields: [
        { name: 'date', label: 'Tanggal', type: 'date', required: true },
        {
          name: 'mood',
          label: 'Suasana hati',
          type: 'select',
          required: true,
          options: [
            { value: 'senang', label: '😊 Senang' },
            { value: 'netral', label: '😐 Netral' },
            { value: 'rewel', label: '😟 Rewel' },
            { value: 'marah', label: '😠 Marah' },
          ],
        },
        {
          name: 'behaviors',
          label: 'Perilaku yang muncul',
          type: 'checkbox-group',
          options: [
            { value: 'tantrum', label: 'Tantrum' },
            { value: 'menolak_lepas', label: 'Menolak lepas gadget' },
            { value: 'rewel', label: 'Rewel / mudah menangis' },
            { value: 'agresif', label: 'Agresif' },
            { value: 'kooperatif', label: 'Kooperatif' },
            { value: 'ceria', label: 'Ceria' },
          ],
        },
        { name: 'activity_min', label: 'Aktivitas fisik / bermain di luar (menit)', type: 'number', min: 0, max: 600, hint: 'Target WHO: 180 menit/hari.' },
        { name: 'condition_notes', label: 'Kondisi / catatan', type: 'textarea', rows: 3, placeholder: 'Contoh: tantrum saat gadget diminta.' },
      ],
      values: row
        ? { ...row, behaviors: selected }
        : { date: todayISO(), mood: 'netral', behaviors: [], activity_min: 120 },
      onSubmit: async (values) => {
        if (row) await api.put(`/api/mood-logs/${row.id}`, values);
        else await api.post('/api/mood-logs', values);
        toast(row ? 'Catatan mood diperbarui.' : 'Catatan mood ditambahkan.');
        await drawMood(root);
      },
    });
  }

  function bind(list) {
    root.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = list.find((r) => r.id === Number(btn.dataset.edit));
        if (row) formFor(row);
      });
    });
    root.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = list.find((r) => r.id === Number(btn.dataset.del));
        if (!row) return;
        const ok = await confirmDialog({
          title: 'Hapus catatan mood',
          message: `Hapus catatan mood tanggal <strong>${fmtDate(row.date)}</strong>?`,
        });
        if (!ok) return;
        try {
          await api.del(`/api/mood-logs/${row.id}`);
          toast('Catatan mood dihapus.');
          await drawMood(root);
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
  }

  root.querySelector('[data-add]').addEventListener('click', () => formFor());
  bind(rows);
}

export async function mood(root) {
  root.innerHTML = loadingHtml();
  try {
    await drawMood(root);
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}

/* --------------------------------- materials ------------------------------- */

function materialCard(m) {
  return `<article class="material-card">
    <div class="row" style="justify-content:space-between">
      <span class="badge blue">${escapeHtml(m.category || 'Umum')}</span>
      <span class="badge gray">${escapeHtml(m.audience || 'Orang Tua')}</span>
    </div>
    <h3>${escapeHtml(m.title)}</h3>
    <p>${escapeHtml(m.summary || '')}</p>
    <div class="small muted">📅 ${fmtDate(m.created_at)} ${m.file_name ? `· 📎 ${escapeHtml(m.file_name)}` : ''}</div>
    <div class="mc-foot">
      <button class="btn sm" data-read="${m.id}">📖 Baca</button>
      ${m.stored_name ? `<a class="btn sm primary" href="/api/files/material/${m.id}">⬇ Unduh</a>` : '<span class="small muted">Tanpa berkas</span>'}
    </div>
  </article>`;
}

export async function materials(root, ctx) {
  root.innerHTML = loadingHtml();
  try {
    const list = await api.get('/api/materials?status=Terbit');

    root.innerHTML =
      pageHead(
        'Materi Edukasi',
        'Bahan edukasi dari Farmasi untuk membantu perawatan anak di rumah.',
        `<span class="badge green">${list.length} materi terbit</span>`
      ) +
      (list.length
        ? `<div class="material-grid">${list.map(materialCard).join('')}</div>`
        : emptyCard('Belum ada materi edukasi yang diterbitkan Farmasi.', '📚'));

    root.querySelectorAll('[data-read]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = list.find((item) => item.id === Number(btn.dataset.read));
        if (!m) return;
        openModal({
          title: m.title,
          subtitle: `${m.category || 'Umum'} · untuk ${m.audience || 'Orang Tua'}`,
          wide: true,
          body: `<div style="font-size:14px;line-height:1.75;color:var(--ink-700);white-space:pre-line">${escapeHtml(m.content || m.summary || 'Belum ada isi materi.')}</div>
            ${
              m.stored_name
                ? `<div class="file-box" style="margin-top:18px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                    <span>📎 ${escapeHtml(m.file_name || 'Berkas materi')} · ${(m.file_size / 1024).toFixed(0)} KB</span>
                    <a class="btn sm primary" href="/api/files/material/${m.id}">⬇ Unduh materi</a>
                  </div>`
                : ''
            }`,
          footer: `<button class="btn" data-close>Tutup</button>`,
        });
      });
    });
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
