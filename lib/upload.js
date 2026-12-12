'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_UPLOAD = 15 * 1024 * 1024; // 15 MB

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

function badRequest(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function readBody(req, limit = MAX_UPLOAD) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(badRequest('Ukuran berkas melebihi batas 15 MB.', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit = 2 * 1024 * 1024) {
  const raw = await readBody(req, limit);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw badRequest('Format data tidak valid (JSON).');
  }
}

/**
 * Parser multipart/form-data sederhana, binary-safe.
 */
function parseMultipart(buffer, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const separator = Buffer.from(`\r\n--${boundary}`);
  const fields = {};
  const files = [];

  let position = buffer.indexOf(delimiter);
  if (position === -1) return { fields, files };
  position += delimiter.length;

  while (position < buffer.length) {
    if (buffer[position] === 45 && buffer[position + 1] === 45) break; // "--" penutup
    if (buffer[position] === 13 && buffer[position + 1] === 10) position += 2;

    const headerEnd = buffer.indexOf('\r\n\r\n', position);
    if (headerEnd === -1) break;

    const headerText = buffer.slice(position, headerEnd).toString('utf8');
    const dataStart = headerEnd + 4;
    const next = buffer.indexOf(separator, dataStart);
    if (next === -1) break;

    const data = buffer.slice(dataStart, next);
    const nameMatch = /name="([^"]*)"/i.exec(headerText);
    const fileMatch = /filename="([^"]*)"/i.exec(headerText);
    const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(headerText);

    if (nameMatch) {
      const name = nameMatch[1];
      if (fileMatch && fileMatch[1]) {
        files.push({
          field: name,
          filename: path.basename(fileMatch[1]),
          contentType: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
          data,
        });
      } else {
        fields[name] = data.toString('utf8');
      }
    }

    position = next + separator.length;
  }

  return { fields, files };
}

async function readMultipart(req) {
  const contentType = req.headers['content-type'] || '';
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!contentType.includes('multipart/form-data') || !boundaryMatch) {
    throw badRequest('Permintaan harus berupa multipart/form-data.');
  }
  const boundary = (boundaryMatch[1] || boundaryMatch[2]).trim();
  const buffer = await readBody(req);
  return parseMultipart(buffer, boundary);
}

function saveUpload(file, uploadDir) {
  if (!file) return null;
  if (!file.data || !file.data.length) return null;

  const ext = path.extname(file.filename || '').replace('.', '').toLowerCase();
  if (!MIME_BY_EXT[ext]) {
    throw badRequest('Tipe berkas tidak diizinkan. Gunakan PDF, DOC/DOCX, PPT/PPTX, JPG, atau PNG.');
  }
  if (file.data.length > MAX_UPLOAD) {
    throw badRequest('Ukuran berkas melebihi batas 15 MB.', 413);
  }

  const storedName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, storedName), file.data);

  return {
    file_name: file.filename,
    stored_name: storedName,
    file_mime: MIME_BY_EXT[ext],
    file_size: file.data.length,
  };
}

function removeUpload(uploadDir, storedName) {
  if (!storedName) return;
  const target = path.join(uploadDir, path.basename(storedName));
  fs.rm(target, { force: true }, () => {});
}

module.exports = {
  MAX_UPLOAD,
  MIME_BY_EXT,
  readBody,
  readJson,
  readMultipart,
  parseMultipart,
  saveUpload,
  removeUpload,
};
