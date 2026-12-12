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

export function scoreCard(score, { title = 'Balance Score', subtitle = '', mode = 'today' } = {}) {
  const value = mode === 'overall' ? score.overall : score.today?.score;
  const label = mode === 'overall' ? score.label : score.todayLabel;
  const today = score.today || {};
  const tone = value == null ? 'danger' : value >= 80 ? 'success' : value >= 60 ? 'warning' : 'danger';

  return `<div class="card">
    <div class="card-head">
      <div>
        <div class="card-title">${escapeHtml(title)}</div>
        <div class="card-sub">${escapeHtml(subtitle || `Target screen time ${score.target} menit/hari`)}</div>
      </div>
      <span class="badge ${tone === 'success' ? 'green' : tone === 'warning' ? 'amber' : 'red'}">${escapeHtml(label)}</span>
    </div>
    <div class="gauge-card">
      ${gaugeHtml(value, mode === 'overall' ? 'Rata-rata' : 'Hari ini')}
      <div class="gauge-info">
        <h3>${value == null ? 'Belum ada data' : `${Math.round(value)} dari 100`}</h3>
        <p>${mode === 'overall' ? `Rata-rata ${score.days.length} hari terakhir` : `Rata-rata ${score.days.length} hari: <strong>${score.overall ?? '—'}</strong>`}</p>
        <div class="metric-list">
          <div class="metric"><label>Screen time</label><strong>${today.screenMin == null ? '—' : fmtDuration(today.screenMin)}</strong></div>
          <div class="metric"><label>Tidur</label><strong>${today.sleepMin == null ? '—' : fmtHours(today.sleepMin)}</strong></div>
          <div class="metric"><label>Aktivitas</label><strong>${today.activityMin == null ? '—' : fmtDuration(today.activityMin)}</strong></div>
          <div class="metric"><label>Perilaku</label><strong>${today.behaviors?.length ? `${today.behaviors.length} catatan` : 'Tenang'}</strong></div>
        </div>
      </div>
    </div>
  </div>`;
}

export function alertsCard(alerts) {
  const items = alerts?.length
    ? alerts
        .map(
          (a) => `<div class="alert-item ${a.level}">
            <div class="ai-ico">${a.level === 'danger' ? '🚨' : a.level === 'warning' ? '⚠️' : '✅'}</div>
            <div><strong>${escapeHtml(a.title)}</strong><span>${escapeHtml(a.detail || '')}</span></div>
          </div>`
        )
        .join('')
    : `<div class="alert-item success"><div class="ai-ico">✅</div><div><strong>Semua indikator terkendali</strong><span>Belum ada peringatan untuk periode ini.</span></div></div>`;

  return `<div class="card">
    <div class="card-head"><div><div class="card-title">Peringatan & Catatan</div><div class="card-sub">Analisis otomatis dari catatan harian</div></div></div>
    <div class="alert-list">${items}</div>
  </div>`;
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
