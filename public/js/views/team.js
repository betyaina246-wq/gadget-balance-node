import { api } from '../api.js';
import { escapeHtml, relativeTime, roleBadge, statusBadge } from '../ui.js';
import { loadingHtml, errorHtml, pageHead, scoreCard, alertsCard, patientBanner } from './shared.js';

export async function team(root) {
  root.innerHTML = loadingHtml();
  try {
    const [team, score] = await Promise.all([api.get('/api/team'), api.get('/api/score?days=14')]);

    root.innerHTML =
      pageHead(
        'Ringkasan Tim Interprofesional',
        'Kolaborasi Perawat, Farmasi, ARS, Admin, dan Orang Tua dalam satu pandangan.'
      ) +
      patientBanner(team.child) +
      `<div class="grid-2" style="margin-top:18px">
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
      </div>`;
  } catch (error) {
    root.innerHTML = errorHtml(error);
  }
}
