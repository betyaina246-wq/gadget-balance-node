import { api } from '../api.js';
import { escapeHtml, statusBadge } from '../ui.js';
import { loadingHtml, errorHtml, pageHead, scoreCard, bindScoreCard, patientBanner } from './shared.js';

export async function team(root) {
  root.innerHTML = loadingHtml();
  try {
    const [team, score] = await Promise.all([api.get('/api/team'), api.get('/api/score?days=14')]);
    let selectedDate = null;

    function render() {
      const selectedDay = selectedDate ? score.days.find((d) => d.date === selectedDate) || null : null;
      root.innerHTML =
        pageHead(
          'Ringkasan Tim Interprofesional',
          'Kolaborasi Perawat, Farmasi, ARS, Admin, dan Orang Tua dalam satu pandangan.'
        ) +
        patientBanner(team.child) +
        `<div style="margin-top:18px">
          ${scoreCard(score, { subtitle: 'Dihitung dari data yang diisi seluruh tim', selectedDay })}
        </div>
        <div class="stack" style="margin-top:18px">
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
        </div>`;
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
