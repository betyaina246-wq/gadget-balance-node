'use strict';

const crypto = require('node:crypto');

const SESSION_HOURS = 12;
const REMEMBER_DAYS = 30;
const MIN_PASSWORD_LENGTH = 8;

/** Hash kata sandi dengan scrypt + salt acak. */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash, salt };
}

/** Verifikasi kata sandi memakai perbandingan waktu-konstan. */
function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const expected = Buffer.from(String(expectedHash), 'hex');
  if (!expected.length) return false;
  const actual = crypto.scryptSync(String(password), String(salt), expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Token sesi acak yang dikirim ke browser (disimpan sebagai hash di database). */
function newSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function sessionExpiry(remember = false) {
  const ms = remember ? REMEMBER_DAYS * 24 * 60 * 60 * 1000 : SESSION_HOURS * 60 * 60 * 1000;
  return new Date(Date.now() + ms);
}

function passwordProblem(password) {
  if (typeof password !== 'string' || !password.length) return 'Kata sandi wajib diisi.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (password.length > 200) return 'Kata sandi terlalu panjang (maksimal 200 karakter).';
  return null;
}

module.exports = {
  SESSION_HOURS,
  REMEMBER_DAYS,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  verifyPassword,
  newSessionToken,
  hashToken,
  sessionExpiry,
  passwordProblem,
};
