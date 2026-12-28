/* Grafik SVG tanpa dependency. */

const scoreColor = (value) => (value >= 80 ? '#0d9488' : value >= 60 ? '#d97706' : '#e11d48');

export function gaugeHtml(score, label = 'Balance score') {
  const value = score == null ? 0 : Math.max(0, Math.min(100, score));
  const length = Math.PI * 80;
  const dash = (length * value) / 100;
  const color = score == null ? '#a9bab7' : scoreColor(value);
  const display = score == null ? '—' : Math.round(value);

  return `<div class="gauge">
    <svg viewBox="0 0 200 124" role="img" aria-label="Balance score ${display}">
      <path d="M20 108 A80 80 0 0 1 180 108" fill="none" stroke="#e6efed" stroke-width="16" stroke-linecap="round" />
      <path d="M20 108 A80 80 0 0 1 180 108" fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round"
        stroke-dasharray="${dash.toFixed(2)} ${length.toFixed(2)}" />
      <circle cx="20" cy="108" r="3.5" fill="${color}" opacity="0.35" />
      <circle cx="180" cy="108" r="3.5" fill="${color}" opacity="0.35" />
    </svg>
    <div class="gauge-value">
      <strong style="color:${color}">${display}</strong>
      <span>${label}</span>
    </div>
  </div>`;
}

function xLabels(days, x, y, every = null) {
  const step = every || Math.max(1, Math.ceil(days.length / 7));
  return days
    .map((day, index) => {
      if (index % step !== 0 && index !== days.length - 1) return '';
      const d = new Date(`${day.date}T00:00:00`);
      const text = `${d.getDate()}/${d.getMonth() + 1}`;
      return `<text x="${x(index).toFixed(1)}" y="${y}" font-size="9.5" fill="#7d918e" text-anchor="middle">${text}</text>`;
    })
    .join('');
}

export function scoreChart(days, { height = 200 } = {}) {
  const width = 640;
  const pad = { l: 30, r: 14, t: 16, b: 26 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const x = (index) => pad.l + (days.length <= 1 ? plotW / 2 : (plotW * index) / (days.length - 1));
  const y = (value) => pad.t + plotH * (1 - value / 100);
  const gradientId = `g${Math.random().toString(36).slice(2, 7)}`;

  const grid = [0, 25, 50, 75, 100]
    .map(
      (tick) => `<g>
        <line x1="${pad.l}" x2="${width - pad.r}" y1="${y(tick)}" y2="${y(tick)}" stroke="#eef4f2" stroke-width="1" />
        <text x="${pad.l - 7}" y="${y(tick) + 3}" font-size="9.5" fill="#a9bab7" text-anchor="end">${tick}</text>
      </g>`
    )
    .join('');

  const segments = [];
  let current = [];
  days.forEach((day, index) => {
    if (day.score == null) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push({ index, value: day.score });
    }
  });
  if (current.length) segments.push(current);

  const paths = segments
    .map((segment) => {
      if (segment.length === 1) {
        const point = segment[0];
        return `<circle cx="${x(point.index)}" cy="${y(point.value)}" r="4" fill="${scoreColor(point.value)}" />`;
      }
      const line = segment
        .map((point, i) => `${i === 0 ? 'M' : 'L'} ${x(point.index).toFixed(1)} ${y(point.value).toFixed(1)}`)
        .join(' ');
      const area = `${line} L ${x(segment[segment.length - 1].index).toFixed(1)} ${y(0)} L ${x(segment[0].index).toFixed(1)} ${y(0)} Z`;
      return `<path d="${area}" fill="url(#${gradientId})" opacity="0.55" />
        <path d="${line}" fill="none" stroke="#0d9488" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('');

  const dots = days
    .map((day, index) =>
      day.score == null
        ? ''
        : `<g><circle cx="${x(index).toFixed(1)}" cy="${y(day.score).toFixed(1)}" r="3.4" fill="#fff" stroke="${scoreColor(day.score)}" stroke-width="2.2">
            <title>${day.date}: ${day.score}</title>
          </circle></g>`
    )
    .join('');

  return `<div class="chart-wrap">
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Tren balance score">
      <defs>
        <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#14b8a6" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid}
      ${paths}
      ${dots}
      ${xLabels(days, x, height - 8)}
    </svg>
  </div>`;
}

export function screenChart(days, target = 60, { height = 200 } = {}) {
  const hasData = (d) => d && (d.screenMin != null || d.sleepMin != null || d.activityMin != null || d.mood != null || d.score != null);
  let start = 0;
  let end = days.length - 1;
  while (start <= end && !hasData(days[start])) start += 1;
  while (end >= start && !hasData(days[end])) end -= 1;
  const visibleDays = start <= end ? days.slice(start, end + 1) : days.slice(-1);
  const width = Math.max(640, visibleDays.length * 48);
  const pad = { l: 42, r: 14, t: 16, b: 26 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const values = visibleDays.map((d) => d.screenMin).filter((v) => v != null);
  const highest = Math.max(target * 1.5, ...values, 120);
  const max = Math.ceil(highest / 60) * 60;
  const slot = plotW / Math.max(visibleDays.length, 1);
  const barW = slot * 0.56;
  const y = (value) => pad.t + plotH * (1 - value / max);

  const ticks = [];
  for (let value = 0; value <= max; value += 60) ticks.push(value);

  const axis = `<svg viewBox="0 0 ${pad.l} ${height}" style="width:${pad.l}px;min-width:${pad.l}px;height:${height}px">
    <line x1="${pad.l}" x2="${pad.l}" y1="${pad.t}" y2="${pad.t + plotH}" stroke="#cbd5d1" stroke-width="1.2" />
    <text x="${pad.l - 8}" y="${pad.t - 5}" font-size="9" fill="#94a3b8" text-anchor="end">menit</text>
    ${ticks
      .map(
        (value) => `<g>
          <line x1="${pad.l - 4}" x2="${pad.l}" y1="${y(value)}" y2="${y(value)}" stroke="#cbd5d1" stroke-width="1" />
          <text x="${pad.l - 8}" y="${y(value) + 3}" font-size="10" fill="#64748b" text-anchor="end">${value}</text>
        </g>`
      )
      .join('')}
  </svg>`;

  const grid = ticks
    .map(
      (value) => `<line x1="${pad.l}" x2="${width - pad.r}" y1="${y(value)}" y2="${y(value)}" stroke="#eef4f2" stroke-width="1" />`
    )
    .join('');

  const bars = visibleDays
    .map((day, index) => {
      const cx = pad.l + slot * index + slot / 2;
      if (day.screenMin == null) return '';
      const barHeight = Math.max(2, plotH - (y(day.screenMin) - pad.t));
      const color = day.screenMin > target ? '#f43f5e' : '#14b8a6';
      const payload = encodeURIComponent(JSON.stringify({ date: day.date, score: day.score ?? null, screenMin: day.screenMin ?? null, sleepMin: day.sleepMin ?? null, activityMin: day.activityMin ?? null, mood: day.mood ?? null, behaviors: day.behaviors ?? [] }));
      return `<g class="chart-bar-hit" data-day="${payload}" style="cursor:pointer">
        <rect x="${(cx - slot / 2).toFixed(1)}" y="${pad.t}" width="${slot.toFixed(1)}" height="${plotH.toFixed(1)}" fill="transparent"></rect>
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${y(day.screenMin).toFixed(1)}" width="${barW.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="3.5" fill="${color}" opacity="0.85">
          <title>${day.date}: ${day.screenMin} menit</title>
        </rect>
      </g>`;
    })
    .join('');

  const targetY = y(Math.min(target, max));
  const targetLine = `<line x1="${pad.l}" x2="${width - pad.r}" y1="${targetY}" y2="${targetY}" stroke="#d97706" stroke-width="1.4" stroke-dasharray="5 4" />
    <text x="${width - pad.r}" y="${targetY - 6}" font-size="9.5" fill="#d97706" text-anchor="end">Target ${target}</text>`;

  const plotWView = width - pad.l;
  return `<div class="chart-shell">
    <div class="chart-screen">
      <div class="chart-scroll" data-chart-scroll>
        <div class="chart-axis" aria-hidden="true">${axis}</div>
        <svg class="chart-plot" viewBox="${pad.l} 0 ${plotWView} ${height}" role="img" aria-label="Tren screen time" style="width:${plotWView}px;min-width:${plotWView}px;height:${height}px">
          ${grid}
          ${bars}
          ${targetLine}
          ${xLabels(visibleDays, (index) => pad.l + slot * index + slot / 2, height - 8, 1)}
        </svg>
      </div>
    </div>
    <div class="chart-print">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Tren screen time" style="width:100%;height:auto;display:block">
        <line x1="${pad.l}" x2="${pad.l}" y1="${pad.t}" y2="${pad.t + plotH}" stroke="#cbd5d1" stroke-width="1.2" />
        <text x="${pad.l - 8}" y="${pad.t - 5}" font-size="9" fill="#94a3b8" text-anchor="end">menit</text>
        ${ticks
          .map(
            (value) => `<g>
              <line x1="${pad.l}" x2="${width - pad.r}" y1="${y(value)}" y2="${y(value)}" stroke="#eef4f2" stroke-width="1" />
              <line x1="${pad.l - 4}" x2="${pad.l}" y1="${y(value)}" y2="${y(value)}" stroke="#cbd5d1" stroke-width="1" />
              <text x="${pad.l - 8}" y="${y(value) + 3}" font-size="10" fill="#64748b" text-anchor="end">${value}</text>
            </g>`
          )
          .join('')}
        ${bars}
        ${targetLine}
        ${xLabels(visibleDays, (index) => pad.l + slot * index + slot / 2, height - 8, 1)}
      </svg>
    </div>
  </div>`;
}

export function simpleBars(days, key, { height = 170, color = '#0ea5e9', unit = 'menit', maxValue = null } = {}) {
  const width = 640;
  const pad = { l: 34, r: 14, t: 16, b: 26 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const values = days.map((d) => d[key]).filter((v) => v != null);
  const max = maxValue || Math.max(60, ...values, 1) * 1.15;
  const slot = plotW / Math.max(days.length, 1);
  const barW = slot * 0.56;
  const y = (value) => pad.t + plotH * (1 - value / max);

  const bars = days
    .map((day, index) => {
      if (day[key] == null) return '';
      const cx = pad.l + slot * index + slot / 2;
      const barHeight = Math.max(2, plotH - (y(day[key]) - pad.t));
      return `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y(day[key]).toFixed(1)}" width="${barW.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="3.5" fill="${color}" opacity="0.85">
        <title>${day.date}: ${day[key]} ${unit}</title>
      </rect>`;
    })
    .join('');

  return `<div class="chart-wrap">
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik ${key}">
      <line x1="${pad.l}" x2="${width - pad.r}" y1="${y(0)}" y2="${y(0)}" stroke="#eef4f2" />
      ${bars}
      ${xLabels(days, (index) => pad.l + slot * index + slot / 2, height - 8)}
    </svg>
  </div>`;
}
