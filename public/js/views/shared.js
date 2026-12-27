import { escapeHtml, calcAge, fmtDate, fmtDateLong, fmtDuration, fmtHours, statusBadge, initials, ROLE_META } from '../ui.js';
import { gaugeHtml } from '../charts.js';

export const loadingHtml = (text = 'Memuat data…') =>
  `<div class="loading"><div class="spinner"></div><span>${escapeHtml(text)}</span></div>`;

export function errorHtml(error) {
  return `<div class="card"><div class="empty">
    <div class="empty-ico">⚠️</div>
    <strong style="display:block;color:var(--ink-700);margin-bottom:4px">Gagal memuat data</strong>
    <span>${escapeHtml(error.message || 'Terjadi kesalahan.')}</span>
  </div></div>`;
}

/** Baris ketiga header: peran pengguna · tanggal hari ini. */
function pageMeta() {
  const role = (location.hash.match(/^#\/([^/]+)/) || [])[1];
  const roleFull = ROLE_META[role]?.full || '';
  const date = fmtDateLong(new Date());
  return roleFull ? `${roleFull} · ${date}` : date;
}

export function pageHead(title, subtitle, actions = '') {
  return `<div class="page-head">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(subtitle)}</p>
      <div class="page-meta">${escapeHtml(pageMeta())}</div>
    </div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}
  </div>`;
}

export function statCard({ icon = '📊', label, value, hint = '', tone = '' }) {
  return `<div class="stat-card ${tone}">
    <div class="sc-ico">${icon}</div>
    <div class="sc-label">${escapeHtml(label)}</div>
    <div class="sc-value">${escapeHtml(value)}</div>
    ${hint ? `<div class="sc-hint">${escapeHtml(hint)}</div>` : ''}
  </div>`;
}

export function scoreCard(score, { title = 'Balance Score', subtitle = '', mode = 'today', selectedDay = null } = {}) {
  const latestWithData = [...(score.days || [])].reverse().find((d) => d.score != null) || null;
  const isFallback = !selectedDay && mode !== 'overall' && score.today?.score == null && latestWithData != null;
  const day = selectedDay || (mode === 'overall' ? null : (score.today?.score != null ? score.today : latestWithData)) || null;
  const value = mode === 'overall' ? score.overall : day?.score;
  const label = mode === 'overall'
    ? score.label
    : isFallback
      ? (value >= 80 ? 'Seimbang' : value >= 60 ? 'Perlu Perhatian' : 'Risiko Tinggi')
      : (selectedDay ? (day?.score == null ? 'Belum ada data' : day.score >= 80 ? 'Seimbang' : day.score >= 60 ? 'Cukup' : 'Perlu perhatian') : score.todayLabel);
  const tone = value == null ? 'danger' : value >= 80 ? 'success' : value >= 60 ? 'warning' : 'danger';
  const gaugeLabel = mode === 'overall' ? 'Rata-rata' : (selectedDay || isFallback ? fmtDate(day.date) : 'Hari ini');
  const dayTitle = mode === 'overall'
    ? `Rata-rata ${score.days.length} hari terakhir`
    : (isFallback
      ? `Belum ada catatan hari ini · data terakhir <strong>${escapeHtml(fmtDate(day.date))}</strong> · Rata-rata ${score.days.length} hari: <strong>${score.overall ?? '—'}</strong>`
      : (selectedDay
        ? `Data tanggal <strong>${escapeHtml(fmtDate(day.date))}</strong> · Rata-rata ${score.days.length} hari: <strong>${score.overall ?? '—'}</strong>`
        : `Rata-rata ${score.days.length} hari: <strong>${score.overall ?? '—'}</strong>`));

  const dayOptions = (score.days || [])
    .filter((d) => d.score != null)
    .slice()
    .reverse()
    .map(
      (d) => `<option value="${escapeHtml(d.date)}"${selectedDay?.date === d.date ? ' selected' : ''}>${escapeHtml(fmtDate(d.date))} · ${Math.round(d.score)}</option>`
    )
    .join('');

  return `<div class="card" data-score-card>
    <div class="card-head">
      <div>
        <div class="card-title">${escapeHtml(title)}</div>
        <div class="card-sub">${escapeHtml(subtitle || `Target screen time ${score.target} menit/hari`)}${selectedDay ? ' · <button type="button" class="link-btn" data-score-reset>kembali ke hari ini</button>' : ''}</div>
      </div>
      <div class="score-head-tools">
        <label class="score-day-pick">
          <span>📅 Pilih hari</span>
          <select class="select" data-score-day aria-label="Pilih hari untuk melihat Balance Score">
            <option value=""${selectedDay ? '' : ' selected'}>${score.today?.score == null && latestWithData ? 'Data terakhir' : 'Hari ini'}</option>
            ${dayOptions}
          </select>
        </label>
        <span class="badge ${tone === 'success' ? 'green' : tone === 'warning' ? 'amber' : 'red'}">${escapeHtml(label || 'Belum ada data')}</span>
      </div>
    </div>
    <div class="gauge-card">
      ${gaugeHtml(value, gaugeLabel)}
      <div class="gauge-info">
        <h3>${value == null ? 'Belum ada data' : `${Math.round(value)} dari 100`}</h3>
        <p>${dayTitle}</p>
        <div class="metric-list">
          <div class="metric"><label>Screen time</label><strong>${day?.screenMin == null ? '—' : fmtDuration(day.screenMin)}</strong></div>
          <div class="metric"><label>Tidur</label><strong>${day?.sleepMin == null ? '—' : fmtHours(day.sleepMin)}</strong></div>
          <div class="metric"><label>Aktivitas</label><strong>${day?.activityMin == null ? '—' : fmtDuration(day.activityMin)}</strong></div>
          <div class="metric"><label>Perilaku</label><strong>${day?.behaviors?.length ? `${day.behaviors.length} catatan` : 'Tenang'}</strong></div>
        </div>
      </div>
    </div>
  </div>`;
}

export function bindScoreCard(root, onSelect) {
  const select = root.querySelector('[data-score-day]');
  const apply = (date) => {
    const scrollLeft = root.querySelector('[data-chart-scroll]')?.scrollLeft;
    onSelect(date);
    const s = root.querySelector('[data-chart-scroll]');
    if (s && scrollLeft != null) {
      s.scrollLeft = scrollLeft;
      s.dataset.ready = '1';
    }
  };
  if (select) select.addEventListener('change', () => apply(select.value || null));
  root.querySelector('[data-score-reset]')?.addEventListener('click', () => apply(null));
}

export function patientBanner(child, extra = '') {
  if (!child) return '';
  return `<div class="card tight" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:14px">
      <div class="avatar" style="width:48px;height:48px;font-size:16px">${escapeHtml(initials(child.name))}</div>
      <div>
        <div class="card-title" style="font-size:17px">${escapeHtml(child.name)}</div>
        <div class="card-sub">${escapeHtml(calcAge(child.birth_date))} · ${escapeHtml(child.sex || '—')} · Wali: ${escapeHtml(child.parent_name || '—')}</div>
      </div>
    </div>
    <div class="row">
      <span class="badge blue">🎯 Target ${child.target_screen_min} menit/hari</span>
      ${extra}
    </div>
  </div>`;
}

export function navLink(role, module) {
  return `#/${role}/${module}`;
}


export function emptyCard(message, icon = '🌱') {
  return `<div class="card"><div class="empty"><div class="empty-ico">${icon}</div>${escapeHtml(message)}</div></div>`;
}

export function ageLabel(child) {
  return `${calcAge(child.birth_date)} · ${fmtDate(child.birth_date)}`;
}

export function statusCell(status) {
  return statusBadge(status);
}
