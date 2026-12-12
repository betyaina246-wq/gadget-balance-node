/* Utilitas UI: format, modal, form, toast. */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export const ROLE_META = {
  admin: { label: 'Admin', full: 'Admin — Informatika Medis', icon: '🛠️', color: 'violet' },
  parent: { label: 'Orang Tua', full: 'Orang Tua Pasien', icon: '👨‍👩‍👧', color: 'amber' },
  nurse: { label: 'Perawat', full: 'Perawat', icon: '🩺', color: 'teal' },
  pharmacy: { label: 'Farmasi', full: 'Farmasi', icon: '💊', color: 'sky' },
  ars: { label: 'ARS', full: 'Administrasi Rumah Sakit', icon: '🗂️', color: 'rose' },
};

export const MODULE_LABELS = {
  dashboard: 'Dashboard',
  users: 'Manajemen Pengguna',
  children: 'Manajemen Data Anak',
  gadget: 'Catatan Penggunaan Gadget',
  sleep: 'Catatan Tidur Anak',
  mood: 'Catatan Mood Anak',
  materials: 'Materi Edukasi',
  assessment: 'Asesmen & Evaluasi',
  careplans: 'Rencana Asuhan',
  monitoring: 'Monitoring Harian',
  documents: 'Dokumen ARS',
  team: 'Ringkasan Tim',
};

export const MODULE_ICONS = {
  dashboard: '▦',
  users: '👥',
  children: '🧒',
  gadget: '📱',
  sleep: '🌙',
  mood: '🙂',
  materials: '📚',
  assessment: '📝',
  careplans: '🧭',
  monitoring: '📈',
  documents: '🗂️',
  team: '🤝',
};

export const BEHAVIORS = {
  tantrum: 'Tantrum',
  menolak_lepas: 'Menolak lepas gadget',
  rewel: 'Rewel / mudah menangis',
  agresif: 'Agresif',
  kooperatif: 'Kooperatif',
  ceria: 'Ceria',
};

export const MOODS = {
  senang: { label: 'Senang', icon: '😊' },
  netral: { label: 'Netral', icon: '😐' },
  rewel: { label: 'Rewel', icon: '😟' },
  marah: { label: 'Marah', icon: '😠' },
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const text = String(value);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00`) : new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value, { short = false } = {}) {
  const d = toDate(value);
  if (!d) return '—';
  if (short) return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit' });
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDateTime(value) {
  const d = toDate(value);
  if (!d) return '—';
  return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
}

export function fmtDateLong(value) {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function fmtDuration(minutes) {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) return '0 menit';
  const hours = Math.floor(m / 60);
  const rest = Math.round(m % 60);
  if (!hours) return `${rest} menit`;
  return rest ? `${hours} jam ${rest} menit` : `${hours} jam`;
}

export function fmtHours(minutes) {
  return `${(Number(minutes || 0) / 60).toFixed(1)} jam`;
}

export function fmtBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function calcAge(birthDate) {
  const d = toDate(birthDate);
  if (!d) return '—';
  const today = new Date();
  let years = today.getFullYear() - d.getFullYear();
  const beforeBirthday =
    today.getMonth() < d.getMonth() || (today.getMonth() === d.getMonth() && today.getDate() < d.getDate());
  if (beforeBirthday) years -= 1;
  if (years < 1) {
    const months = Math.max(
      0,
      (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth())
    );
    return `${months} bulan`;
  }
  return `${years} tahun`;
}

export function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function roleLabel(role) {
  return ROLE_META[role]?.label || role;
}

export function roleBadge(role) {
  const meta = ROLE_META[role];
  if (!meta) return `<span class="badge gray">${escapeHtml(role)}</span>`;
  const tone = { admin: 'violet', parent: 'amber', nurse: 'green', pharmacy: 'blue', ars: 'red' }[role] || 'gray';
  return `<span class="badge ${tone}">${meta.icon} ${escapeHtml(meta.label)}</span>`;
}

export function statusBadge(status) {
  const map = {
    Terbit: 'green',
    Final: 'green',
    Selesai: 'green',
    Aktif: 'green',
    Seimbang: 'green',
    Baik: 'green',
    Berjalan: 'blue',
    Draft: 'amber',
    Rencana: 'amber',
    Cukup: 'amber',
    'Perlu Perhatian': 'amber',
    'Risiko Tinggi': 'red',
    Buruk: 'red',
    Diarsipkan: 'gray',
    Nonaktif: 'gray',
  };
  const tone = map[status] || 'gray';
  return `<span class="badge ${tone}">${escapeHtml(status || '—')}</span>`;
}

export function moodLabel(mood) {
  const info = MOODS[mood];
  return info ? `${info.icon} ${info.label}` : escapeHtml(mood || '—');
}

export function behaviorLabels(list) {
  if (!Array.isArray(list) || !list.length) return '<span class="muted small">Tidak ada catatan perilaku</span>';
  return list.map((b) => `<span class="badge gray">${escapeHtml(BEHAVIORS[b] || b)}</span>`).join(' ');
}

export function toast(message, type = 'success') {
  const host = document.getElementById('toast-root');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${type === 'error' ? '⚠️' : type === 'info' ? 'ℹ️' : '✅'}</span><span>${escapeHtml(message)}</span>`;
  host.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s ease, transform .25s ease';
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

export function emptyState(text, icon = '🌱') {
  return `<div class="empty"><div class="empty-ico">${icon}</div>${escapeHtml(text)}</div>`;
}

/* ---------------------------------- modal --------------------------------- */

let activeModal = null;

export function openModal({ title, subtitle = '', body, footer = '', wide = false, onClose = null }) {
  closeModal();

  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-head">
          <div>
            <h2>${escapeHtml(title)}</h2>
            ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button type="button" class="modal-close" data-close aria-label="Tutup">✕</button>
        </div>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
      </div>
    </div>`;

  const backdrop = root.querySelector('[data-backdrop]');
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    activeModal = null;
    if (onClose) onClose();
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  root.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', close));
  document.addEventListener('keydown', onKey);

  activeModal = { close };
  return { root, close };
}

export function closeModal() {
  if (activeModal) activeModal.close();
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

/* ---------------------------------- form ---------------------------------- */

function optionsOf(field) {
  return (field.options || []).map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
}

function fieldHtml(field, values) {
  const value = values[field.name];
  const full = field.full ?? ['textarea', 'file', 'checkbox-group', 'section'].includes(field.type);

  if (field.type === 'section') {
    return `<div class="field full" style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px">
      <strong style="font-size:12.5px;letter-spacing:.02em;color:var(--ink-700)">${escapeHtml(field.label)}</strong>
      ${field.help ? `<span class="hint">${escapeHtml(field.help)}</span>` : ''}
    </div>`;
  }

  const id = `fld-${field.name}-${Math.random().toString(36).slice(2, 6)}`;
  let control = '';

  if (field.type === 'select') {
    control = `<select class="select" id="${id}" name="${field.name}" ${field.required ? 'required' : ''}>
      ${field.placeholder ? `<option value="">${escapeHtml(field.placeholder)}</option>` : ''}
      ${optionsOf(field)
        .map(
          (opt) =>
            `<option value="${escapeHtml(opt.value)}" ${String(value ?? '') === String(opt.value) ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
        )
        .join('')}
    </select>`;
  } else if (field.type === 'textarea') {
    control = `<textarea class="textarea" id="${id}" name="${field.name}" rows="${field.rows || 4}" placeholder="${escapeHtml(field.placeholder || '')}" ${field.required ? 'required' : ''}>${escapeHtml(value ?? '')}</textarea>`;
  } else if (field.type === 'checkbox-group') {
    const selected = Array.isArray(value) ? value : [];
    control = `<div class="check-grid">
      ${optionsOf(field)
        .map(
          (opt) => `<label class="check">
            <input type="checkbox" name="${field.name}" value="${escapeHtml(opt.value)}" ${selected.includes(opt.value) ? 'checked' : ''} />
            <span>${escapeHtml(opt.label)}</span>
          </label>`
        )
        .join('')}
    </div>`;
  } else if (field.type === 'file') {
    control = `<div class="file-box">
      <div>${escapeHtml(field.help || 'PDF, DOC/DOCX, PPT/PPTX, JPG, atau PNG. Maksimal 15 MB.')}</div>
      <input type="file" id="${id}" name="${field.name}" accept="${field.accept || '.pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png'}" />
      ${
        field.currentName
          ? `<div class="current-file">📎 Berkas saat ini: <strong>${escapeHtml(field.currentName)}</strong></div>`
          : ''
      }
      ${field.help2 ? `<div class="hint" style="margin-top:6px">${escapeHtml(field.help2)}</div>` : ''}
    </div>`;
  } else {
    control = `<input class="input" id="${id}" type="${field.type || 'text'}" name="${field.name}"
      value="${escapeHtml(value ?? '')}"
      ${field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : ''}
      ${field.min !== undefined ? `min="${field.min}"` : ''}
      ${field.max !== undefined ? `max="${field.max}"` : ''}
      ${field.step !== undefined ? `step="${field.step}"` : ''}
      ${field.required ? 'required' : ''} />`;
  }

  return `<div class="field ${full ? 'full' : ''}">
    <label for="${id}">${escapeHtml(field.label)} ${field.required ? '<span class="req">*</span>' : ''}</label>
    ${control}
    ${field.hint && field.type !== 'file' ? `<span class="hint">${escapeHtml(field.hint)}</span>` : ''}
  </div>`;
}

export function openForm({ title, subtitle = '', fields, values = {}, submitLabel = 'Simpan', wide = false, successMessage = null, onSubmit }) {
  const formId = `form-${Math.random().toString(36).slice(2, 8)}`;
  const body = `<form id="${formId}" class="form-grid" autocomplete="off">${fields
    .map((field) => fieldHtml(field, values))
    .join('')}</form>`;

  const { root, close } = openModal({
    title,
    subtitle,
    wide,
    body,
    footer: `<button type="button" class="btn" data-close>Batal</button>
      <button type="submit" form="${formId}" class="btn primary" data-submit>${escapeHtml(submitLabel)}</button>`,
  });

  const form = root.querySelector(`#${formId}`);
  const submitBtn = root.querySelector('[data-submit]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const out = {};
    for (const field of fields) {
      if (field.type === 'section') continue;

      if (field.type === 'file') {
        const input = form.querySelector(`[name="${field.name}"]`);
        out[field.name] = input && input.files.length ? input.files[0] : null;
      } else if (field.type === 'checkbox-group') {
        out[field.name] = Array.from(form.querySelectorAll(`[name="${field.name}"]:checked`)).map(
          (input) => input.value
        );
        if (field.required && !out[field.name].length) {
          toast(`${field.label} wajib dipilih.`, 'error');
          return;
        }
      } else {
        const raw = new FormData(form).get(field.name);
        if (field.type === 'number') {
          out[field.name] = raw === null || raw === '' ? null : Number(raw);
        } else {
          out[field.name] = typeof raw === 'string' ? raw.trim() : raw;
        }
        if (field.required && (out[field.name] === '' || out[field.name] === null)) {
          toast(`${field.label} wajib diisi.`, 'error');
          const input = form.querySelector(`[name="${field.name}"]`);
          if (input) input.focus();
          return;
        }
      }
    }

    submitBtn.disabled = true;
    const original = submitBtn.textContent;
    submitBtn.textContent = 'Menyimpan…';
    try {
      await onSubmit(out);
      close();
      if (successMessage) toast(successMessage);
    } catch (error) {
      toast(error.message || 'Gagal menyimpan data.', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = original;
    }
  });

  const first = form.querySelector('input:not([type=file]), select, textarea');
  if (first) setTimeout(() => first.focus(), 60);

  return { close };
}

export function confirmDialog({ title = 'Konfirmasi', message, confirmLabel = 'Ya, hapus', danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const { root, close } = openModal({
      title,
      body: `<p style="font-size:13.5px;color:var(--ink-600);line-height:1.6">${message}</p>`,
      footer: `<button type="button" class="btn" data-close>Batal</button>
        <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-confirm>${escapeHtml(confirmLabel)}</button>`,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });

    root.querySelector('[data-confirm]').addEventListener('click', () => {
      settled = true;
      resolve(true);
      close();
    });
  });
}

export function debounce(fn, wait = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function relativeTime(value) {
  const d = toDate(value);
  if (!d) return '';
  const diff = Date.now() - d.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return fmtDate(value);
}
