'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  db,
  DATA_DIR,
  UPLOAD_DIR,
  ROLE_MODULES,
  ROLES,
  DEMO_PASSWORDS,
  DEFAULT_PASSWORD,
} = require('./db');
const { computeScore, labelFor } = require('./lib/score');
const { readJson, readMultipart, saveUpload, removeUpload } = require('./lib/upload');
const {
  hashPassword,
  verifyPassword,
  newSessionToken,
  hashToken,
  sessionExpiry,
  passwordProblem,
} = require('./lib/auth');

const HTTP_PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
const PUBLIC_DIR = path.join(__dirname, 'public');
const CERT_DIR = path.join(DATA_DIR, 'certs');
const CERT_PASSPHRASE = process.env.CERT_PASSPHRASE || 'gadget-balance-local';
const TRUST_CERT = process.env.TRUST_CERT !== '0';
const FORCE_HTTP = process.env.FORCE_HTTP === '1' || process.env.NO_HTTPS === '1';
const SESSION_COOKIE = 'gb_session';

/** Di belakang reverse proxy (Render, Railway, Nginx), TLS ditangani proxy. */
function isSecureRequest(req) {
  if (req.socket.encrypted) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dateDaysAgo(n) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return iso(d);
}

function json(res, data, status = 200) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function fail(res, error) {
  const status = error.status || 400;
  if (status >= 500) console.error(error);
  json(res, { error: error.message || 'Terjadi kesalahan pada server.' }, status);
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    role: row.role,
    status: row.status,
    child_id: row.child_id,
    created_at: row.created_at,
  };
}

/* --------------------------------- sessions -------------------------------- */

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function currentUser(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.username, u.role, u.status, u.child_id, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now() || row.status !== 'Aktif') {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return publicUser(row);
}

function setSessionCookie(req, res, token, remember) {
  const bits = [`${SESSION_COOKIE}=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/', 'SameSite=Lax'];
  if (remember) bits.push(`Max-Age=${30 * 24 * 60 * 60}`);
  if (isSecureRequest(req)) bits.push('Secure');
  res.setHeader('Set-Cookie', bits.join('; '));
}

function clearSessionCookie(req, res) {
  const bits = [`${SESSION_COOKIE}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(req)) bits.push('Secure');
  res.setHeader('Set-Cookie', bits.join('; '));
}

function setUserPassword(userId, password) {
  const { hash, salt } = hashPassword(password);
  db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, userId);
  demoAccountCache = null;
}

/* ------------------------------- demo accounts ----------------------------- */

let demoAccountCache = null;

function demoAccounts() {
  if (demoAccountCache) return demoAccountCache;

  const rows = db
    .prepare("SELECT username, name, role FROM users WHERE status = 'Aktif'")
    .all();
  const stmt = db.prepare('SELECT password_hash, password_salt FROM users WHERE username = ?');
  const accounts = [];

  for (const role of ROLES) {
    const candidates = rows
      .filter((row) => row.role === role)
      .sort((a, b) => Number(Boolean(DEMO_PASSWORDS[b.username])) - Number(Boolean(DEMO_PASSWORDS[a.username])));

    for (const row of candidates) {
      const creds = stmt.get(row.username);
      if (!creds || !creds.password_hash || !creds.password_salt) continue;

      const passwords = [];
      if (DEMO_PASSWORDS[row.username]) passwords.push(DEMO_PASSWORDS[row.username]);
      if (!passwords.includes(DEFAULT_PASSWORD)) passwords.push(DEFAULT_PASSWORD);

      const password = passwords.find((candidate) => verifyPassword(candidate, creds.password_salt, creds.password_hash));
      if (password) {
        accounts.push({ username: row.username, name: row.name, role: row.role, password });
        break;
      }
    }
  }

  demoAccountCache = accounts;
  return accounts;
}

/* ------------------------------ login throttling --------------------------- */

const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (forwarded.length) return forwarded[forwarded.length - 1];
  return String(req.socket.remoteAddress || 'unknown');
}

function loginBlockSeconds(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) return 0;
  if (entry.blockedUntil && entry.blockedUntil > now) {
    return Math.ceil((entry.blockedUntil - now) / 1000);
  }
  if (now - entry.first > LOGIN_WINDOW_MS) {
    loginAttempts.delete(ip);
  }
  return 0;
}

function noteLoginFailure(ip) {
  const now = Date.now();
  let entry = loginAttempts.get(ip);
  if (!entry || now - entry.first > LOGIN_WINDOW_MS) {
    entry = { count: 0, first: now, blockedUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= MAX_LOGIN_ATTEMPTS) entry.blockedUntil = now + 60 * 1000;
  loginAttempts.set(ip, entry);
}

/* ------------------------------- authorization ----------------------------- */

const TEAM_ROLES = ['admin', 'nurse', 'pharmacy', 'ars'];

function canAccess(user, method, pathname) {
  const role = user.role;
  const read = method === 'GET' || method === 'HEAD';

  if (pathname === '/api/bootstrap' || pathname === '/api/score') return true;
  if (pathname === '/api/me' || pathname === '/api/logout' || pathname === '/api/password') return true;
  if (pathname.startsWith('/api/files/')) return read;
  if (pathname.startsWith('/api/users')) return role === 'admin';
  if (pathname.startsWith('/api/summary') || pathname.startsWith('/api/audit')) return role === 'admin';
  if (pathname.startsWith('/api/children')) return read || role === 'admin';
  if (
    pathname.startsWith('/api/gadget-logs') ||
    pathname.startsWith('/api/sleep-logs') ||
    pathname.startsWith('/api/mood-logs')
  ) {
    return read || role === 'parent';
  }
  if (pathname.startsWith('/api/assessments') || pathname.startsWith('/api/care-plans')) {
    return read || role === 'nurse';
  }
  if (pathname.startsWith('/api/materials')) return read || role === 'pharmacy';
  if (pathname.startsWith('/api/ars-documents')) return read || role === 'ars';
  if (pathname.startsWith('/api/notes') || pathname.startsWith('/api/team')) return TEAM_ROLES.includes(role);
  return false;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers.host || '');
  } catch {
    return false;
  }
}

/** Saat berjalan di balik proxy (Railway/Render), paksa http -> https. */
function redirectToHttps(req, res) {
  if (!FORCE_HTTP) return false;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto !== 'http') return false;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return false;
  res.writeHead(308, { Location: `https://${host}${req.url}` });
  res.end();
  return true;
}

function securityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  if (isSecureRequest(req)) res.setHeader('Strict-Transport-Security', 'max-age=86400');
}

function audit(ctx, action, entity, entityId, detail) {
  db.prepare(
    `INSERT INTO audit_log (role, actor, action, entity, entity_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ctx.role || 'system',
    ctx.actor || 'Sistem',
    action,
    entity,
    entityId ?? null,
    detail || null,
    new Date().toISOString()
  );
}

/* ---------------------------------- tables --------------------------------- */

const FIELDS = {
  users: ['name', 'username', 'role', 'status', 'child_id'],
  children: [
    'name',
    'birth_date',
    'sex',
    'parent_name',
    'address',
    'notes',
    'target_screen_min',
  ],
  gadget_logs: ['child_id', 'date', 'duration_min', 'device', 'activity', 'notes'],
  sleep_logs: ['child_id', 'date', 'bedtime', 'wake_time', 'duration_min', 'quality', 'notes'],
  mood_logs: ['child_id', 'date', 'mood', 'behaviors', 'activity_min', 'condition_notes'],
  care_plans: ['child_id', 'title', 'description', 'pic', 'status', 'start_date', 'end_date'],
  materials: [
    'title',
    'category',
    'audience',
    'summary',
    'content',
    'status',
    'file_name',
    'stored_name',
    'file_mime',
    'file_size',
  ],
  ars_documents: [
    'type',
    'title',
    'doc_date',
    'child_id',
    'status',
    'notes',
    'file_name',
    'stored_name',
    'file_mime',
    'file_size',
  ],
  notes: ['child_id', 'role', 'author', 'content'],
};

const HAS_UPDATED_AT = new Set(['materials', 'ars_documents']);

const clean = (v) => (v === undefined ? null : v);

function getRow(table, id) {
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
}

function insertRow(table, data) {
  const fields = FIELDS[table];
  const keys = fields.filter((k) => data[k] !== undefined);
  if (!keys.length) throw Object.assign(new Error('Data tidak lengkap.'), { status: 400 });

  const values = keys.map((k) => clean(data[k]));
  const info = db
    .prepare(`INSERT INTO ${table} (${keys.join(', ')}, created_at) VALUES (${keys.map(() => '?').join(', ')}, ?)`)
    .run(...values, new Date().toISOString());
  return getRow(table, Number(info.lastInsertRowid));
}

function updateRow(table, id, data) {
  const fields = FIELDS[table];
  const keys = fields.filter((k) => data[k] !== undefined);
  if (!keys.length) throw Object.assign(new Error('Tidak ada data yang diubah.'), { status: 400 });

  const sets = keys.map((k) => `${k} = ?`);
  const values = keys.map((k) => clean(data[k]));
  if (HAS_UPDATED_AT.has(table)) {
    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
  }

  const info = db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
  if (!info.changes) throw Object.assign(new Error('Data tidak ditemukan.'), { status: 404 });
  return getRow(table, id);
}

function deleteRow(table, id) {
  const info = db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  if (!info.changes) throw Object.assign(new Error('Data tidak ditemukan.'), { status: 404 });
}

function firstChild() {
  const child = db.prepare('SELECT * FROM children ORDER BY id LIMIT 1').get();
  if (!child) throw Object.assign(new Error('Data anak belum tersedia.'), { status: 404 });
  return child;
}

function toNumber(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function durationFromTimes(bedtime, wakeTime) {
  const parse = (t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const bed = parse(bedtime);
  const wake = parse(wakeTime);
  if (bed == null || wake == null) return null;
  let diff = wake - bed;
  if (diff <= 0) diff += 1440;
  return diff;
}

/* ---------------------------------- routing -------------------------------- */

const routes = [];

function add(method, pattern, handler) {
  routes.push({ method, segments: pattern.split('/').filter(Boolean), handler });
}

function match(method, pathname) {
  const parts = pathname.split('/').filter(Boolean);
  for (const route of routes) {
    if (route.method !== method) continue;
    if (route.segments.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i];
      if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(parts[i]);
      else if (seg !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: route.handler, params };
  }
  return null;
}

/* ----------------------------------- API ----------------------------------- */

add('GET', '/api/bootstrap', (ctx) => {
  const child = db.prepare('SELECT * FROM children ORDER BY id LIMIT 1').get() || null;
  const rows = db.prepare('SELECT role, module, enabled FROM role_permissions').all();
  const permissions = {};
  for (const role of ROLES) {
    permissions[role] = {};
    for (const mod of ROLE_MODULES[role]) permissions[role][mod] = true;
  }
  for (const row of rows) {
    if (permissions[row.role] && row.module in permissions[row.role]) {
      permissions[row.role][row.module] = Boolean(row.enabled);
    }
  }
  return {
    user: publicUser(ctx.user),
    child,
    permissions,
    roles: ROLES,
    roleModules: ROLE_MODULES,
    today: iso(new Date()),
  };
});

/* ----------------------------------- auth ---------------------------------- */

add('GET', '/api/demo-accounts', () => ({
  accounts: process.env.DEMO_ACCOUNTS === '0' ? [] : demoAccounts(),
}));

add('POST', '/api/login', (ctx) => {
  return (async () => {
    const ip = clientIp(ctx.req);
    const blockedFor = loginBlockSeconds(ip);
    if (blockedFor > 0) {
      throw Object.assign(
        new Error(`Terlalu banyak percobaan gagal. Coba lagi dalam ${blockedFor} detik.`),
        { status: 429 }
      );
    }

    const body = await readJson(ctx.req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) {
      throw Object.assign(new Error('Username dan kata sandi wajib diisi.'), { status: 400 });
    }

    const row = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username);
    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      noteLoginFailure(ip);
      throw Object.assign(new Error('Username atau kata sandi salah.'), { status: 401 });
    }
    if (row.status !== 'Aktif') {
      throw Object.assign(new Error('Akun ini sedang nonaktif. Hubungi Admin.'), { status: 403 });
    }

    loginAttempts.delete(ip);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());

    const token = newSessionToken();
    const remember = Boolean(body.remember);
    const expires = sessionExpiry(remember);
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      hashToken(token),
      row.id,
      new Date().toISOString(),
      expires.toISOString(),
      ip,
      String(ctx.req.headers['user-agent'] || '').slice(0, 300)
    );

    setSessionCookie(ctx.req, ctx.res, token, remember);
    const user = publicUser(row);
    audit({ role: user.role, actor: user.name }, 'Masuk', 'users', user.id, `Login sebagai ${user.role}`);
    return { user };
  })();
});

add('GET', '/api/me', (ctx) => ({ user: publicUser(ctx.user) }));

add('POST', '/api/logout', (ctx) => {
  const token = readCookie(ctx.req, SESSION_COOKIE);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  clearSessionCookie(ctx.req, ctx.res);
  audit(ctx, 'Keluar', 'users', ctx.user.id, 'Logout');
  return { ok: true };
});

add('PUT', '/api/password', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    if (!body.current_password) throw Object.assign(new Error('Kata sandi saat ini wajib diisi.'), { status: 400 });
    const problem = passwordProblem(body.new_password);
    if (problem) throw Object.assign(new Error(problem), { status: 400 });

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    if (!row || !verifyPassword(String(body.current_password), row.password_salt, row.password_hash)) {
      throw Object.assign(new Error('Kata sandi saat ini salah.'), { status: 400 });
    }
    if (String(body.current_password) === String(body.new_password)) {
      throw Object.assign(new Error('Kata sandi baru harus berbeda dari kata sandi saat ini.'), { status: 400 });
    }

    setUserPassword(row.id, body.new_password);
    audit(ctx, 'Ubah', 'users', row.id, 'Mengubah kata sandi sendiri');
    return { ok: true };
  })();
});

add('GET', '/api/summary', () => {
  const userRows = db.prepare('SELECT role, COUNT(*) AS total FROM users GROUP BY role').all();
  const usersByRole = Object.fromEntries(ROLES.map((r) => [r, 0]));
  for (const row of userRows) usersByRole[row.role] = row.total;

  const materials = db.prepare('SELECT COUNT(*) AS c FROM materials').get().c;
  const published = db.prepare(`SELECT COUNT(*) AS c FROM materials WHERE status = 'Terbit'`).get().c;
  const documents = db.prepare('SELECT COUNT(*) AS c FROM ars_documents').get().c;
  const children = db.prepare('SELECT COUNT(*) AS c FROM children').get().c;
  const logs7 = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM gadget_logs WHERE date >= ?) +
        (SELECT COUNT(*) FROM sleep_logs WHERE date >= ?) +
        (SELECT COUNT(*) FROM mood_logs WHERE date >= ?) AS c`
    )
    .get(dateDaysAgo(6), dateDaysAgo(6), dateDaysAgo(6)).c;
  const audit = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 8').all();

  return { usersByRole, usersTotal: Object.values(usersByRole).reduce((a, b) => a + b, 0), materials, published, documents, children, logs7, audit };
});

/* users */
add('GET', '/api/users', () =>
  db
    .prepare('SELECT id, name, username, role, status, child_id, created_at FROM users ORDER BY role, name')
    .all()
);

add('POST', '/api/users', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    if (!body.name || !body.username) throw Object.assign(new Error('Nama dan username wajib diisi.'), { status: 400 });
    if (!ROLES.includes(body.role)) throw Object.assign(new Error('Role tidak valid.'), { status: 400 });
    const password = body.password ? String(body.password) : 'gadget123';
    const problem = passwordProblem(password);
    if (problem) throw Object.assign(new Error(problem), { status: 400 });
    try {
      const row = insertRow('users', {
        name: body.name,
        username: String(body.username).trim().toLowerCase(),
        role: body.role,
        status: body.status || 'Aktif',
        child_id: body.role === 'parent' ? toNumber(body.child_id, firstChild().id) : null,
      });
      setUserPassword(row.id, password);
      audit(ctx, 'Tambah', 'users', row.id, `Akun ${row.username} (${row.role})`);
      return publicUser(getRow('users', row.id));
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) throw Object.assign(new Error('Username sudah dipakai.'), { status: 400 });
      throw err;
    }
  })();
});

add('PUT', '/api/users/:id', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    let password = null;
    if (body.password) {
      const problem = passwordProblem(String(body.password));
      if (problem) throw Object.assign(new Error(problem), { status: 400 });
      password = String(body.password);
    }

    const existing = getRow('users', ctx.params.id);
    if (!existing) throw Object.assign(new Error('Data tidak ditemukan.'), { status: 404 });

    const patch = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.username !== undefined) patch.username = String(body.username).trim().toLowerCase();
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role)) throw Object.assign(new Error('Role tidak valid.'), { status: 400 });
      patch.role = body.role;
    }
    if (body.status !== undefined) patch.status = body.status;
    if (body.role !== undefined || body.child_id !== undefined) {
      const role = body.role !== undefined ? body.role : existing.role;
      patch.child_id = role === 'parent' ? toNumber(body.child_id, firstChild().id) : null;
    }

    const changed = Object.keys(patch).length > 0;
    if (!changed && !password) {
      throw Object.assign(new Error('Tidak ada data yang diubah.'), { status: 400 });
    }
    if (changed) {
      updateRow('users', ctx.params.id, patch);
      demoAccountCache = null;
    }
    const row = getRow('users', ctx.params.id);
    if (password) {
      setUserPassword(row.id, password);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
      audit(ctx, 'Reset', 'users', row.id, `Kata sandi @${row.username} diatur ulang`);
    }
    if (changed) audit(ctx, 'Edit', 'users', row.id, `Akun ${row.username}`);
    return publicUser(getRow('users', row.id));
  })();
});

add('DELETE', '/api/users/:id', (ctx) => {
  const row = getRow('users', ctx.params.id);
  if (!row) throw Object.assign(new Error('Data tidak ditemukan.'), { status: 404 });
  if (row.username === 'admin') {
    throw Object.assign(new Error('Akun admin utama tidak dapat dihapus.'), { status: 400 });
  }
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
  deleteRow('users', row.id);
  demoAccountCache = null;
  audit(ctx, 'Hapus', 'users', row.id, 'Akun pengguna dihapus');
  return { ok: true };
});

/* children */
add('GET', '/api/children', () => db.prepare('SELECT * FROM children ORDER BY id').all());

add('POST', '/api/children', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    if (!body.name) throw Object.assign(new Error('Nama anak wajib diisi.'), { status: 400 });
    const row = insertRow('children', {
      name: body.name,
      birth_date: body.birth_date || null,
      sex: body.sex || null,
      parent_name: body.parent_name || null,
      address: body.address || null,
      notes: body.notes || null,
      target_screen_min: toNumber(body.target_screen_min, 60),
    });
    audit(ctx, 'Tambah', 'children', row.id, row.name);
    return row;
  })();
});

add('PUT', '/api/children/:id', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    const row = updateRow('children', ctx.params.id, body);
    audit(ctx, 'Edit', 'children', row.id, row.name);
    return row;
  })();
});

add('DELETE', '/api/children/:id', (ctx) => {
  deleteRow('children', ctx.params.id);
  audit(ctx, 'Hapus', 'children', ctx.params.id, 'Data anak dihapus');
  return { ok: true };
});

/* generic child logs */
function registerLogs(resource, table, prepareData, label) {
  add('GET', `/api/${resource}`, (ctx) => {
    const limit = Math.min(180, Math.max(1, Number(ctx.query.get('limit') || 60)));
    return db
      .prepare(`SELECT * FROM ${table} WHERE child_id = ? ORDER BY date DESC, id DESC LIMIT ?`)
      .all(firstChild().id, limit);
  });

  add('POST', `/api/${resource}`, (ctx) => {
    return (async () => {
      const body = await readJson(ctx.req);
      const data = prepareData(body);
      data.child_id = firstChild().id;
      const row = insertRow(table, data);
      audit(ctx, 'Tambah', table, row.id, label);
      return row;
    })();
  });

  add('PUT', `/api/${resource}/:id`, (ctx) => {
    return (async () => {
      const body = await readJson(ctx.req);
      const row = updateRow(table, ctx.params.id, prepareData(body, true));
      audit(ctx, 'Edit', table, row.id, label);
      return row;
    })();
  });

  add('DELETE', `/api/${resource}/:id`, (ctx) => {
    deleteRow(table, ctx.params.id);
    audit(ctx, 'Hapus', table, ctx.params.id, label);
    return { ok: true };
  });
}

registerLogs(
  'gadget-logs',
  'gadget_logs',
  (body, partial = false) => {
    const data = {};
    if (!partial || body.date !== undefined) data.date = body.date || iso(new Date());
    if (!partial || body.duration_min !== undefined) {
      const duration = toNumber(body.duration_min);
      if (!duration || duration <= 0) throw Object.assign(new Error('Durasi gadget harus lebih dari 0 menit.'), { status: 400 });
      data.duration_min = duration;
    }
    if (body.device !== undefined) data.device = body.device;
    if (body.activity !== undefined) data.activity = body.activity;
    if (body.notes !== undefined) data.notes = body.notes;
    return data;
  },
  'Catatan penggunaan gadget'
);

registerLogs(
  'sleep-logs',
  'sleep_logs',
  (body, partial = false) => {
    const data = {};
    if (!partial || body.date !== undefined) data.date = body.date || iso(new Date());
    if (body.bedtime !== undefined) data.bedtime = body.bedtime;
    if (body.wake_time !== undefined) data.wake_time = body.wake_time;
    const computed = durationFromTimes(body.bedtime, body.wake_time);
    if (!partial || body.duration_min !== undefined || computed) {
      const duration = toNumber(body.duration_min, computed);
      if (!duration || duration <= 0) throw Object.assign(new Error('Durasi tidur tidak valid.'), { status: 400 });
      data.duration_min = duration;
    }
    if (body.quality !== undefined) data.quality = body.quality;
    if (body.notes !== undefined) data.notes = body.notes;
    return data;
  },
  'Catatan tidur'
);

registerLogs(
  'mood-logs',
  'mood_logs',
  (body, partial = false) => {
    const data = {};
    if (!partial || body.date !== undefined) data.date = body.date || iso(new Date());
    if (body.mood !== undefined) data.mood = body.mood;
    if (body.behaviors !== undefined) {
      data.behaviors = JSON.stringify(Array.isArray(body.behaviors) ? body.behaviors : []);
    }
    if (body.activity_min !== undefined) data.activity_min = toNumber(body.activity_min, 0);
    if (body.condition_notes !== undefined) data.condition_notes = body.condition_notes;
    return data;
  },
  'Catatan mood anak'
);

/* assessments */
add('GET', '/api/assessments', () => {
  const rows = db.prepare('SELECT * FROM assessments WHERE child_id = ?').all(firstChild().id);
  const map = {};
  for (const row of rows) {
    let data = {};
    try {
      data = JSON.parse(row.data);
    } catch {
      data = {};
    }
    map[row.phase] = { ...row, data };
  }
  return map;
});

add('PUT', '/api/assessments/:phase', (ctx) => {
  return (async () => {
    const phases = ['baseline', 'impl1', 'impl2', 'final'];
    if (!phases.includes(ctx.params.phase)) throw Object.assign(new Error('Tahap asesmen tidak valid.'), { status: 400 });
    const body = await readJson(ctx.req);
    const child = firstChild();
    const data = JSON.stringify(body.data || {});
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO assessments (child_id, phase, data, summary, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(child_id, phase) DO UPDATE SET data = excluded.data, summary = excluded.summary, updated_at = excluded.updated_at`
    ).run(child.id, ctx.params.phase, data, body.summary || null, now);
    audit(ctx, 'Simpan', 'assessments', null, `Asesmen ${ctx.params.phase}`);
    return { ok: true, phase: ctx.params.phase };
  })();
});

/* care plans */
add('GET', '/api/care-plans', () =>
  db.prepare('SELECT * FROM care_plans WHERE child_id = ? ORDER BY id DESC').all(firstChild().id)
);

add('POST', '/api/care-plans', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    if (!body.title) throw Object.assign(new Error('Judul rencana wajib diisi.'), { status: 400 });
    const row = insertRow('care_plans', { ...body, child_id: firstChild().id });
    audit(ctx, 'Tambah', 'care_plans', row.id, row.title);
    return row;
  })();
});

add('PUT', '/api/care-plans/:id', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    const row = updateRow('care_plans', ctx.params.id, body);
    audit(ctx, 'Edit', 'care_plans', row.id, row.title);
    return row;
  })();
});

add('DELETE', '/api/care-plans/:id', (ctx) => {
  deleteRow('care_plans', ctx.params.id);
  audit(ctx, 'Hapus', 'care_plans', ctx.params.id, 'Rencana asuhan dihapus');
  return { ok: true };
});

/* materials */
add('GET', '/api/materials', (ctx) => {
  const status = ctx.query.get('status');
  const search = (ctx.query.get('q') || '').trim();
  let sql = 'SELECT * FROM materials WHERE 1 = 1';
  const args = [];
  if (status) {
    sql += ' AND status = ?';
    args.push(status);
  }
  if (search) {
    sql += ' AND (title LIKE ? OR category LIKE ? OR summary LIKE ?)';
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  sql += ' ORDER BY id DESC';
  return db.prepare(sql).all(...args);
});

add('POST', '/api/materials', (ctx) => {
  return (async () => {
    const { fields, files } = await readMultipart(ctx.req);
    if (!fields.title) throw Object.assign(new Error('Judul materi wajib diisi.'), { status: 400 });
    const file = saveUpload(files.find((f) => f.field === 'file'), UPLOAD_DIR);
    try {
      const row = insertRow('materials', {
        title: fields.title,
        category: fields.category || 'Umum',
        audience: fields.audience || 'Orang Tua',
        summary: fields.summary || '',
        content: fields.content || '',
        status: fields.status || 'Draft',
        ...(file || {}),
      });
      audit(ctx, 'Tambah', 'materials', row.id, row.title);
      return row;
    } catch (err) {
      if (file) removeUpload(UPLOAD_DIR, file.stored_name);
      throw err;
    }
  })();
});

add('PUT', '/api/materials/:id', (ctx) => {
  return (async () => {
    const existing = getRow('materials', ctx.params.id);
    if (!existing) throw Object.assign(new Error('Materi tidak ditemukan.'), { status: 404 });
    const { fields, files } = await readMultipart(ctx.req);
    const file = saveUpload(files.find((f) => f.field === 'file'), UPLOAD_DIR);
    try {
      const row = updateRow('materials', ctx.params.id, {
        ...fields,
        ...(file || {}),
      });
      if (file && existing.stored_name) removeUpload(UPLOAD_DIR, existing.stored_name);
      audit(ctx, 'Edit', 'materials', row.id, row.title);
      return row;
    } catch (err) {
      if (file) removeUpload(UPLOAD_DIR, file.stored_name);
      throw err;
    }
  })();
});

add('DELETE', '/api/materials/:id', (ctx) => {
  const existing = getRow('materials', ctx.params.id);
  if (!existing) throw Object.assign(new Error('Materi tidak ditemukan.'), { status: 404 });
  deleteRow('materials', ctx.params.id);
  if (existing.stored_name) removeUpload(UPLOAD_DIR, existing.stored_name);
  audit(ctx, 'Hapus', 'materials', ctx.params.id, existing.title);
  return { ok: true };
});

/* ARS documents */
add('GET', '/api/ars-documents', (ctx) => {
  const type = ctx.query.get('type');
  const status = ctx.query.get('status');
  const search = (ctx.query.get('q') || '').trim();
  let sql = 'SELECT * FROM ars_documents WHERE 1 = 1';
  const args = [];
  if (type) {
    sql += ' AND type = ?';
    args.push(type);
  }
  if (status) {
    sql += ' AND status = ?';
    args.push(status);
  }
  if (search) {
    sql += ' AND (title LIKE ? OR notes LIKE ?)';
    args.push(`%${search}%`, `%${search}%`);
  }
  sql += ' ORDER BY doc_date DESC, id DESC';
  return db.prepare(sql).all(...args);
});

add('POST', '/api/ars-documents', (ctx) => {
  return (async () => {
    const { fields, files } = await readMultipart(ctx.req);
    if (!fields.title) throw Object.assign(new Error('Judul dokumen wajib diisi.'), { status: 400 });
    if (!fields.type) throw Object.assign(new Error('Jenis dokumen wajib dipilih.'), { status: 400 });
    const file = saveUpload(files.find((f) => f.field === 'file'), UPLOAD_DIR);
    try {
      const row = insertRow('ars_documents', {
        type: fields.type,
        title: fields.title,
        doc_date: fields.doc_date || iso(new Date()),
        child_id: firstChild().id,
        status: fields.status || 'Draft',
        notes: fields.notes || '',
        ...(file || {}),
      });
      audit(ctx, 'Tambah', 'ars_documents', row.id, `${row.type}: ${row.title}`);
      return row;
    } catch (err) {
      if (file) removeUpload(UPLOAD_DIR, file.stored_name);
      throw err;
    }
  })();
});

add('PUT', '/api/ars-documents/:id', (ctx) => {
  return (async () => {
    const existing = getRow('ars_documents', ctx.params.id);
    if (!existing) throw Object.assign(new Error('Dokumen tidak ditemukan.'), { status: 404 });
    const { fields, files } = await readMultipart(ctx.req);
    const file = saveUpload(files.find((f) => f.field === 'file'), UPLOAD_DIR);
    try {
      const row = updateRow('ars_documents', ctx.params.id, { ...fields, ...(file || {}) });
      if (file && existing.stored_name) removeUpload(UPLOAD_DIR, existing.stored_name);
      audit(ctx, 'Edit', 'ars_documents', row.id, `${row.type}: ${row.title}`);
      return row;
    } catch (err) {
      if (file) removeUpload(UPLOAD_DIR, file.stored_name);
      throw err;
    }
  })();
});

add('DELETE', '/api/ars-documents/:id', (ctx) => {
  const existing = getRow('ars_documents', ctx.params.id);
  if (!existing) throw Object.assign(new Error('Dokumen tidak ditemukan.'), { status: 404 });
  deleteRow('ars_documents', ctx.params.id);
  if (existing.stored_name) removeUpload(UPLOAD_DIR, existing.stored_name);
  audit(ctx, 'Hapus', 'ars_documents', ctx.params.id, existing.title);
  return { ok: true };
});

/* file download */
add('GET', '/api/files/:kind/:id', (ctx) => {
  const table = ctx.params.kind === 'material' ? 'materials' : ctx.params.kind === 'document' ? 'ars_documents' : null;
  if (!table) throw Object.assign(new Error('Jenis berkas tidak dikenal.'), { status: 404 });
  const row = getRow(table, ctx.params.id);
  if (!row || !row.stored_name) throw Object.assign(new Error('Berkas tidak tersedia.'), { status: 404 });

  const filePath = path.join(UPLOAD_DIR, path.basename(row.stored_name));
  if (!fs.existsSync(filePath)) throw Object.assign(new Error('Berkas fisik tidak ditemukan.'), { status: 404 });

  const filename = row.file_name || path.basename(filePath);
  const asciiName = filename.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, "'");
  const stat = fs.statSync(filePath);

  ctx.res.writeHead(200, {
    'Content-Type': row.file_mime || 'application/octet-stream',
    'Content-Length': stat.size,
    'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(ctx.res);
  db.prepare(`UPDATE ${table} SET downloads = downloads + 1 WHERE id = ?`).run(row.id);
  return null; // respons sudah ditangani
});

/* score */
add('GET', '/api/score', (ctx) => {
  const child = firstChild();
  const days = Math.min(90, Math.max(7, Number(ctx.query.get('days') || 14)));
  const start = dateDaysAgo(days - 1);
  const gadget = db.prepare('SELECT * FROM gadget_logs WHERE child_id = ? AND date >= ?').all(child.id, start);
  const sleep = db.prepare('SELECT * FROM sleep_logs WHERE child_id = ? AND date >= ?').all(child.id, start);
  const mood = db.prepare('SELECT * FROM mood_logs WHERE child_id = ? AND date >= ?').all(child.id, start);
  return computeScore({ days, target: child.target_screen_min || 60, gadget, sleep, mood });
});

/* notes */
add('GET', '/api/notes', () =>
  db.prepare('SELECT * FROM notes WHERE child_id = ? ORDER BY id DESC LIMIT 50').all(firstChild().id)
);

add('POST', '/api/notes', (ctx) => {
  return (async () => {
    const body = await readJson(ctx.req);
    if (!body.content) throw Object.assign(new Error('Isi catatan wajib diisi.'), { status: 400 });
    const row = insertRow('notes', {
      child_id: firstChild().id,
      role: ROLES.includes(body.role) ? body.role : ctx.role,
      author: body.author || ctx.actor,
      content: body.content,
    });
    audit(ctx, 'Tambah', 'notes', row.id, 'Catatan interprofesi');
    return row;
  })();
});

add('DELETE', '/api/notes/:id', (ctx) => {
  const row = getRow('notes', ctx.params.id);
  if (!row) throw Object.assign(new Error('Catatan tidak ditemukan.'), { status: 404 });
  deleteRow('notes', ctx.params.id);
  audit(ctx, 'Hapus', 'notes', ctx.params.id, 'Catatan interprofesi');
  return { ok: true };
});

/* team summary */
add('GET', '/api/team', () => {
  const child = firstChild();
  const notes = db.prepare('SELECT * FROM notes WHERE child_id = ? ORDER BY id DESC LIMIT 20').all(child.id);
  const gadget = db.prepare('SELECT * FROM gadget_logs WHERE child_id = ? ORDER BY id DESC LIMIT 10').all(child.id);
  const sleep = db.prepare('SELECT * FROM sleep_logs WHERE child_id = ? ORDER BY id DESC LIMIT 10').all(child.id);
  const mood = db.prepare('SELECT * FROM mood_logs WHERE child_id = ? ORDER BY id DESC LIMIT 10').all(child.id);
  const materials = db.prepare('SELECT * FROM materials ORDER BY id DESC LIMIT 10').all();
  const documents = db.prepare('SELECT * FROM ars_documents ORDER BY id DESC LIMIT 10').all();
  const carePlans = db.prepare('SELECT * FROM care_plans WHERE child_id = ? ORDER BY id DESC').all(child.id);
  const assessments = db
    .prepare(`SELECT * FROM assessments WHERE child_id = ? AND data NOT IN ('{}', '') ORDER BY updated_at DESC LIMIT 10`)
    .all(child.id);

  const ASSESSMENT_LABELS = {
    baseline: 'SGD 1 & 2',
    impl1: 'Implementasi 1',
    impl2: 'Implementasi 2',
    final: 'Evaluasi Akhir',
  };

  const timeline = [
    ...gadget.map((r) => ({ role: 'parent', type: 'Catatan gadget', title: `${r.duration_min} menit · ${r.device || '-'}`, detail: r.activity || r.notes || '', ts: r.created_at })),
    ...sleep.map((r) => ({ role: 'parent', type: 'Catatan tidur', title: `${(r.duration_min / 60).toFixed(1)} jam`, detail: `${r.bedtime || '-'} – ${r.wake_time || '-'}`, ts: r.created_at })),
    ...mood.map((r) => ({ role: 'parent', type: 'Catatan mood', title: r.mood || '-', detail: r.condition_notes || '', ts: r.created_at })),
    ...notes.map((r) => ({ role: r.role, type: 'Catatan interprofesi', title: r.author || r.role, detail: r.content, ts: r.created_at })),
    ...materials.map((r) => ({ role: 'pharmacy', type: 'Materi edukasi', title: r.title, detail: `${r.status} · ${r.category || ''}`, ts: r.updated_at || r.created_at })),
    ...documents.map((r) => ({ role: 'ars', type: r.type, title: r.title, detail: `${r.status} · ${r.doc_date || ''}`, ts: r.updated_at || r.created_at })),
    ...carePlans.map((r) => ({ role: 'nurse', type: 'Rencana asuhan', title: r.title, detail: `${r.status}${r.pic ? ` · ${r.pic}` : ''}`, ts: r.created_at })),
    ...assessments.map((r) => ({ role: 'nurse', type: 'Asesmen', title: ASSESSMENT_LABELS[r.phase] || r.phase, detail: r.summary || '', ts: r.updated_at })),
  ]
    .filter((item) => item.ts)
    .sort((a, b) => String(b.ts).localeCompare(String(a.ts)))
    .slice(0, 18);

  return {
    child,
    notes,
    timeline,
    carePlans,
    counts: {
      notes: notes.length,
      logs: gadget.length + sleep.length + mood.length,
      materials: materials.length,
      documents: documents.length,
    },
  };
});

add('GET', '/api/audit', (ctx) => {
  const limit = Math.min(100, Math.max(1, Number(ctx.query.get('limit') || 30)));
  return db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit);
});

/* --------------------------------- static ---------------------------------- */

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback untuk path tanpa ekstensi
    if (!path.extname(filePath)) {
      const fallback = path.join(PUBLIC_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('File tidak ditemukan');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': STATIC_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

/* ---------------------------------- server --------------------------------- */

function handleRequest(secure) {
  return async (req, res) => {
    securityHeaders(req, res);
    if (redirectToHttps(req, res)) return;
    const url = new URL(req.url, `${secure ? 'https' : 'http'}://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    try {
      if (pathname.startsWith('/api/')) {
        const isPublic = pathname === '/api/login' || pathname === '/api/demo-accounts';
        const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);

        if (mutating && !sameOrigin(req)) {
          json(res, { error: 'Permintaan lintas situs ditolak.' }, 403);
          return;
        }

        const matched = match(req.method, pathname);
        if (!matched) {
          json(res, { error: `Endpoint ${req.method} ${pathname} tidak ditemukan.` }, 404);
          return;
        }

        const user = isPublic ? null : currentUser(req);
        if (!isPublic && !user) {
          json(res, { error: 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.' }, 401);
          return;
        }
        if (!isPublic && !canAccess(user, req.method, pathname)) {
          json(res, { error: 'Anda tidak memiliki akses ke fitur ini.' }, 403);
          return;
        }

        const ctx = {
          req,
          res,
          params: matched.params,
          query: url.searchParams,
          user,
          role: user ? user.role : 'system',
          actor: user ? user.name : 'Sistem',
        };
        const result = await matched.handler(ctx);
        if (result !== null && !res.writableEnded) json(res, result);
        return;
      }

      if (req.method !== 'GET') {
        res.writeHead(405);
        res.end('Method not allowed');
        return;
      }
      serveStatic(req, res, pathname);
    } catch (err) {
      if (!res.writableEnded) fail(res, err);
    }
  };
}

function localIpv4() {
  const out = new Set(['127.0.0.1', '::1']);
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.internal) continue;
      if (net.family === 'IPv4') out.add(net.address);
    }
  }
  return [...out];
}

function certificateTargets() {
  return {
    dns: ['localhost', 'gadget-balance.local', os.hostname()].filter(Boolean),
    ips: localIpv4(),
  };
}

function readCertInfo() {
  try {
    const raw = fs.readFileSync(path.join(CERT_DIR, 'cert-info.json'), 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function certificateCovers(cfg) {
  const info = readCertInfo();
  if (!info || !info.notAfter) return false;
  if (new Date(info.notAfter).getTime() - Date.now() < 14 * 24 * 60 * 60 * 1000) return false;
  const infoDns = Array.isArray(info.dns) ? info.dns : [info.dns].filter(Boolean);
  const infoIps = Array.isArray(info.ips) ? info.ips : [info.ips].filter(Boolean);
  return (
    cfg.dns.every((name) => infoDns.includes(name)) && cfg.ips.every((ip) => infoIps.includes(ip))
  );
}

function ensureCertificate() {
  const pfxPath = path.join(CERT_DIR, 'server.pfx');

  if (process.platform !== 'win32') {
    if (fs.existsSync(pfxPath)) return { pfx: fs.readFileSync(pfxPath), passphrase: CERT_PASSPHRASE };
    console.warn('  Sertifikat HTTPS tidak ditemukan. Letakkan server.pfx di data/certs atau jalankan tanpa HTTPS.');
    return null;
  }

  fs.mkdirSync(CERT_DIR, { recursive: true });
  const cfg = certificateTargets();
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    path.join(__dirname, 'scripts', 'setup-https.ps1'),
    '-OutputDir',
    CERT_DIR,
    '-DnsCsv',
    cfg.dns.join(','),
    '-IpsCsv',
    cfg.ips.join(','),
    '-PfxPassword',
    CERT_PASSPHRASE,
  ];
  if (TRUST_CERT) args.push('-Trust');
  if (!certificateCovers(cfg)) args.push('-Force');

  try {
    const output = execFileSync('powershell.exe', args, {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 120000,
    }).trim();
    if (output) console.log(`  Sertifikat HTTPS: ${output.replace(/\r?\n/g, ' | ')}`);
  } catch (err) {
    console.warn(`  Gagal menyiapkan sertifikat HTTPS: ${err.message}`);
  }

  if (!fs.existsSync(pfxPath)) return null;
  return { pfx: fs.readFileSync(pfxPath), passphrase: CERT_PASSPHRASE };
}

let httpRedirectStarted = false;
let activeHttpsPort = HTTPS_PORT;

function startHttpRedirect(httpsPort) {
  if (httpRedirectStarted) return;
  httpRedirectStarted = true;

  const hostnameOf = (header) => {
    if (!header) return 'localhost';
    if (header.startsWith('[')) return header.slice(1, header.indexOf(']'));
    return header.split(':')[0];
  };

  const redirect = http.createServer((req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    const certPath = path.join(CERT_DIR, 'server.cer');

    if (pathname === '/server.cer' && fs.existsSync(certPath)) {
      const cer = fs.readFileSync(certPath);
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="gadget-balance.cer"',
        'Content-Length': cer.length,
        'Cache-Control': 'no-store',
      });
      res.end(cer);
      return;
    }

    if (pathname === '/sertifikat') {
      const host = hostnameOf(req.headers.host);
      const printable = host.includes(':') ? `[${host}]` : host;
      const page = `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pasang Sertifikat — Gadget Balance</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;padding:24px;background:#f4f7fb;color:#14213d;line-height:1.55}
main{max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:24px;box-shadow:0 8px 30px rgba(20,33,61,.08)}
h1{font-size:1.25rem;margin:0 0 4px}p{margin:8px 0}
a.button{display:inline-block;margin:16px 0;padding:12px 18px;border-radius:10px;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600}
ol{padding-left:20px}li{margin:6px 0}code{background:#eef2ff;padding:2px 6px;border-radius:6px}
.small{font-size:.9rem;color:#475569}
</style></head><body><main>
<h1>Pasang Sertifikat HTTPS</h1>
<p>Agar browser di HP tidak menampilkan peringatan, pasang sertifikat ini sekali saja.</p>
<a class="button" href="/server.cer">Unduh sertifikat (.cer)</a>
<p class="small">Setelah diunduh, buka file tersebut dari notifikasi atau aplikasi Files.</p>
<ol>
  <li><b>Android:</b> Settings &rarr; Security &rarr; Encryption &amp; credentials &rarr; Install a certificate &rarr; <b>CA certificate</b> &rarr; pilih file yang diunduh.</li>
  <li><b>iPhone/iPad:</b> Settings &rarr; Profile Downloaded &rarr; Install. Lalu Settings &rarr; General &rarr; About &rarr; Certificate Trust Settings &rarr; aktifkan full trust.</li>
  <li>Buka <code>https://${printable}:${httpsPort}</code> lagi.</li>
</ol>
<p class="small">Tanpa memasang sertifikat, Anda tetap bisa memilih “Advanced / Lanjutan” &rarr; “Proceed” pada halaman peringatan, tetapi beberapa browser tidak menyediakan tombol tersebut.</p>
</main></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(page);
      return;
    }

    const host = hostnameOf(req.headers.host);
    const printable = host.includes(':') ? `[${host}]` : host;
    const location = `https://${printable}:${httpsPort}${req.url || '/'}`;
    res.writeHead(308, { Location: location, 'Cache-Control': 'no-store' });
    res.end(`Pindah ke ${location}`);
  });

  const tryListen = (port, attempt = 0) => {
    redirect.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && attempt < 10) tryListen(port + 1, attempt + 1);
      else console.warn(`  Redirect HTTP tidak aktif: ${err.message}`);
    });
    redirect.listen(port, () => {
      console.log(`  HTTP  http://localhost:${port}  (dialihkan ke HTTPS)`);
    });
  };
  tryListen(HTTP_PORT);
}

function startHttps(credentials) {
  const listen = (port, attempt = 0) => {
    const server = https.createServer(credentials, handleRequest(true));
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && attempt < 10) listen(port + 1, attempt + 1);
      else {
        console.error('Gagal menjalankan HTTPS:', err.message);
        startHttpOnly();
      }
    });
    server.listen(port, () => {
      activeHttpsPort = port;
      console.log('');
      console.log('  Sistem Gadget Balance');
      console.log(`  HTTPS https://localhost:${port}`);
      for (const ip of localIpv4().filter((ip) => ip !== '127.0.0.1' && ip !== '::1')) {
        const printable = ip.includes(':') ? `[${ip}]` : ip;
        console.log(`        https://${printable}:${port}`);
      }
      console.log('  Tekan Ctrl+C untuk berhenti.');
      console.log('');
      startHttpRedirect(port);
    });
  };
  listen(HTTPS_PORT);
  return activeHttpsPort;
}

function startHttpOnly() {
  const server = http.createServer(handleRequest(false));
  const listen = (port, attempt = 0) => {
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && attempt < 10) listen(port + 1, attempt + 1);
      else {
        console.error('Gagal menjalankan server:', err.message);
        process.exit(1);
      }
    });
    server.listen(port, () => {
      console.log('');
      console.log('  Sistem Gadget Balance');
      console.log(
        FORCE_HTTP
          ? `  Server berjalan di http://localhost:${port} (mode hosting, HTTPS ditangani proxy)`
          : `  Server berjalan di http://localhost:${port} (tanpa HTTPS)`
      );
      console.log('  Tekan Ctrl+C untuk berhenti.');
      console.log('');
    });
  };
  listen(HTTP_PORT);
}

const credentials = FORCE_HTTP ? null : ensureCertificate();
if (credentials) startHttps(credentials);
else startHttpOnly();
