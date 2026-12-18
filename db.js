'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { makePdf } = require('./lib/samplefiles');
const { hashPassword } = require('./lib/auth');

const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'gadget-balance.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const ROLE_MODULES = {
  admin: ['dashboard', 'users', 'children', 'team'],
  parent: ['dashboard', 'gadget', 'sleep', 'mood', 'materials'],
  nurse: ['dashboard', 'assessment', 'careplans', 'monitoring', 'team'],
  pharmacy: ['dashboard', 'materials', 'team'],
  ars: ['dashboard', 'documents', 'team'],
};

const ROLES = Object.keys(ROLE_MODULES);

/** Kata sandi awal akun demo. Pengguna dapat menggantinya setelah masuk. */
const DEMO_PASSWORDS = {
  admin: 'admin123',
  orangtua: 'ortu12345',
  perawat: 'perawat123',
  farmasi: 'farmasi123',
  ars: 'ars12345',
};
const DEFAULT_PASSWORD = 'gadget123';

function seedPassword(username) {
  return DEMO_PASSWORDS[username] || DEFAULT_PASSWORD;
}

function insertSeedUser(name, username, role, childId, now) {
  const { hash, salt } = hashPassword(seedPassword(username));
  db.prepare(
    `INSERT INTO users (name, username, role, status, child_id, password_hash, password_salt, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(name, username, role, 'Aktif', childId, hash, salt, now);
}

function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS children (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      birth_date TEXT,
      sex TEXT,
      parent_name TEXT,
      address TEXT,
      notes TEXT,
      target_screen_min INTEGER NOT NULL DEFAULT 60,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Aktif',
      child_id INTEGER,
      password_hash TEXT,
      password_salt TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT NOT NULL,
      module TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (role, module)
    );

    CREATE TABLE IF NOT EXISTS gadget_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      device TEXT,
      activity TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sleep_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      bedtime TEXT,
      wake_time TEXT,
      duration_min INTEGER NOT NULL,
      quality TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mood_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      mood TEXT,
      behaviors TEXT,
      activity_min INTEGER,
      condition_notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER NOT NULL,
      phase TEXT NOT NULL,
      data TEXT NOT NULL,
      summary TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE (child_id, phase)
    );

    CREATE TABLE IF NOT EXISTS care_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      pic TEXT,
      status TEXT NOT NULL DEFAULT 'Rencana',
      start_date TEXT,
      end_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT,
      audience TEXT,
      summary TEXT,
      content TEXT,
      status TEXT NOT NULL DEFAULT 'Draft',
      file_name TEXT,
      stored_name TEXT,
      file_mime TEXT,
      file_size INTEGER,
      downloads INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ars_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      doc_date TEXT,
      child_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Draft',
      notes TEXT,
      file_name TEXT,
      stored_name TEXT,
      file_mime TEXT,
      file_size INTEGER,
      downloads INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id INTEGER,
      role TEXT NOT NULL,
      author TEXT,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT,
      actor TEXT,
      action TEXT NOT NULL,
      entity TEXT,
      entity_id INTEGER,
      detail TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_gadget_date ON gadget_logs(child_id, date);
    CREATE INDEX IF NOT EXISTS idx_sleep_date ON sleep_logs(child_id, date);
    CREATE INDEX IF NOT EXISTS idx_mood_date ON mood_logs(child_id, date);
    CREATE INDEX IF NOT EXISTS idx_notes_date ON notes(created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_log(created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
  `);

  // Database lama belum memiliki kolom kata sandi.
  const userColumns = db.prepare("PRAGMA table_info('users')").all().map((col) => col.name);
  if (!userColumns.includes('password_hash')) db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  if (!userColumns.includes('password_salt')) db.exec('ALTER TABLE users ADD COLUMN password_salt TEXT');
}

/** Lengkapi kata sandi untuk akun lama yang belum memilikinya. */
function migratePasswords() {
  const rows = db
    .prepare('SELECT id, username FROM users WHERE password_hash IS NULL OR password_salt IS NULL')
    .all();
  const stmt = db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?');
  for (const row of rows) {
    const { hash, salt } = hashPassword(seedPassword(row.username));
    stmt.run(hash, salt, row.id);
  }
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dateDaysAgo(n) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return isoDate(d);
}

function tsDaysAgo(n, hour = 9, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function clock(totalMinutes) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Susun jadwal tidur dari durasi (menit) dengan jam tidur awal 21:30. */
function sleepSchedule(durationMin, bedHour = 21, bedMinute = 30) {
  const bed = bedHour * 60 + bedMinute;
  return { bedtime: clock(bed), wake_time: clock(bed + durationMin) };
}

function seed() {
  const existing = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (existing.c > 0) return;

  db.exec('BEGIN');
  try {
    const now = new Date().toISOString();

    const childId = Number(
      db
        .prepare(
          `INSERT INTO children (name, birth_date, sex, parent_name, address, notes, target_screen_min, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'Anak G',
          dateDaysAgo(365 * 4 + 40),
          'Laki-laki',
          'Ibu Sinta Pratama',
          'Jl. Melati No. 12, Bandung',
          'Rujukan dari Puskesmas. Orang tua mengeluh anak rewel dan tantrum saat gadget diambil. Tidak ada riwayat penyakit kronis.',
          60,
          now
        ).lastInsertRowid
    );

    insertSeedUser('Admin Sistem', 'admin', 'admin', null, now);
    insertSeedUser('Ibu Sinta Pratama', 'orangtua', 'parent', childId, now);
    insertSeedUser('Ns. Dina Kartika', 'perawat', 'nurse', null, now);
    insertSeedUser('Apt. Rani Fadilah', 'farmasi', 'pharmacy', null, now);
    insertSeedUser('Bagas Wicaksono, S.KM', 'ars', 'ars', null, now);

    const permStmt = db.prepare(
      `INSERT INTO role_permissions (role, module, enabled) VALUES (?, ?, 1)`
    );
    for (const [role, mods] of Object.entries(ROLE_MODULES)) {
      for (const mod of mods) permStmt.run(role, mod);
    }

    // 14 hari data orang tua (dari paling lama ke hari ini)
    const plan = [
      { screen: 300, sleepH: 8.0, activity: 40, mood: 'marah', behaviors: ['tantrum', 'menolak_lepas'], quality: 'Buruk' },
      { screen: 280, sleepH: 8.2, activity: 50, mood: 'marah', behaviors: ['tantrum', 'rewel'], quality: 'Buruk' },
      { screen: 270, sleepH: 8.5, activity: 60, mood: 'rewel', behaviors: ['menolak_lepas', 'rewel'], quality: 'Buruk' },
      { screen: 260, sleepH: 8.5, activity: 60, mood: 'rewel', behaviors: ['menolak_lepas'], quality: 'Buruk' },
      { screen: 240, sleepH: 9.0, activity: 70, mood: 'rewel', behaviors: ['rewel'], quality: 'Cukup' },
      { screen: 250, sleepH: 8.8, activity: 80, mood: 'netral', behaviors: [], quality: 'Buruk' },
      { screen: 220, sleepH: 9.2, activity: 90, mood: 'netral', behaviors: ['menolak_lepas'], quality: 'Cukup' },
      { screen: 200, sleepH: 9.5, activity: 100, mood: 'netral', behaviors: [], quality: 'Cukup' },
      { screen: 190, sleepH: 9.6, activity: 110, mood: 'netral', behaviors: [], quality: 'Cukup' },
      { screen: 170, sleepH: 9.8, activity: 120, mood: 'senang', behaviors: ['rewel'], quality: 'Cukup' },
      { screen: 160, sleepH: 10.2, activity: 150, mood: 'senang', behaviors: [], quality: 'Baik' },
      { screen: 140, sleepH: 10.5, activity: 170, mood: 'senang', behaviors: [], quality: 'Baik' },
      { screen: 130, sleepH: 10.8, activity: 190, mood: 'senang', behaviors: [], quality: 'Baik' },
      { screen: 120, sleepH: 11.0, activity: 200, mood: 'senang', behaviors: [], quality: 'Baik' },
    ];

    const devices = [
      { device: 'Handphone', activity: 'Menonton YouTube' },
      { device: 'Tablet', activity: 'Bermain game' },
      { device: 'Televisi', activity: 'Menonton kartun' },
    ];

    const gadgetStmt = db.prepare(
      `INSERT INTO gadget_logs (child_id, date, duration_min, device, activity, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const sleepStmt = db.prepare(
      `INSERT INTO sleep_logs (child_id, date, bedtime, wake_time, duration_min, quality, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const moodStmt = db.prepare(
      `INSERT INTO mood_logs (child_id, date, mood, behaviors, activity_min, condition_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    plan.forEach((p, i) => {
      const daysAgo = plan.length - 1 - i;
      const date = dateDaysAgo(daysAgo);
      const created = tsDaysAgo(daysAgo, 20, 15);
      const device = devices[i % devices.length];
      const sleepMin = Math.round(p.sleepH * 60);
      const sched = sleepSchedule(sleepMin);

      gadgetStmt.run(
        childId,
        date,
        p.screen,
        device.device,
        device.activity,
        p.screen > 180 ? 'Sulit berhenti saat diminta.' : 'Mulai bisa diarahkan.',
        created
      );
      sleepStmt.run(
        childId,
        date,
        sched.bedtime,
        sched.wake_time,
        sleepMin,
        p.quality,
        p.quality === 'Buruk' ? 'Sering terbangun malam hari.' : 'Tidur lebih tenang.',
        created
      );
      moodStmt.run(
        childId,
        date,
        p.mood,
        JSON.stringify(p.behaviors),
        p.activity,
        p.behaviors.length ? 'Tantrum muncul saat gadget diminta.' : 'Bermain kooperatif.',
        created
      );
    });

    // Asesmen keperawatan (SGD 1 & 2, Implementasi 1, Implementasi 2 terisi; Evaluasi Akhir kosong)
    const assessmentStmt = db.prepare(
      `INSERT INTO assessments (child_id, phase, data, summary, updated_at) VALUES (?, ?, ?, ?, ?)`
    );

    assessmentStmt.run(
      childId,
      'baseline',
      JSON.stringify({
        date: dateDaysAgo(12),
        nurse: 'Ns. Dina Kartika',
        complaint:
          'Ibu mengeluh Anak G menggunakan gadget 4-5 jam/hari, tantrum dan menangis saat gadget diambil, serta sulit tidur malam.',
        screen_history:
          'Mulai intens sejak 1 tahun lalu. Handphone dan tablet digunakan untuk menonton YouTube dan bermain game, terutama setelah pulang sekolah dan sebelum tidur.',
        sleep_pattern:
          'Tidur pukul 22.30-23.00, bangun 06.00. Sering terbangun malam dan minta gadget. Durasi tidur rata-rata 8 jam.',
        eating_pattern:
          'Makan sambil menonton gadget. Nafsu makan cukup, sayur dan buah jarang, sering ngemil makanan manis.',
        behavior:
          'Tantrum 3-4 kali/hari, menolak lepas gadget, mudah rewel, belum mampu mengungkapkan emosi dengan kata-kata.',
        activity:
          'Aktivitas fisik di luar rumah <60 menit/hari. Sebagian besar waktu di dalam rumah.',
        family:
          'Kedua orang tua bekerja. Pengasuhan dibantu nenek. Aturan screen time belum konsisten dan sering dilanggar saat anak menangis.',
        notes:
          'Kesimpulan: pola asuh dan kebiasaan screen time berlebih. Belum ada tanda gangguan tumbuh kembang berat.',
      }),
      'SGD 1 & 2: screen time 4-5 jam/hari, tidur 8 jam, tantrum 3-4x/hari.',
      tsDaysAgo(12, 10, 30)
    );

    assessmentStmt.run(
      childId,
      'impl1',
      JSON.stringify({
        date: dateDaysAgo(9),
        nurse: 'Ns. Dina Kartika',
        methods: ['Edukasi orang tua', 'Sleep hygiene', 'Pembatasan bertahap', 'Aktivitas pengganti'],
        detail:
          'Edukasi dampak screen time berlebih. Menyusun rutinitas tidur pukul 21.30. Mengurangi screen time 30 menit/minggu. Menyediakan mainan konstruktif dan jadwal bermain di luar rumah 120 menit/hari.',
        response:
          'Orang tua kooperatif. Hari ke-3 Anak G masih tantrum 2x/hari, namun mau bermain di luar saat diajak.',
        obstacle: 'Nenek masih memberi gadget saat Anak G menangis agar tenang.',
        plan: 'Lanjutkan pembatasan bertahap, libatkan nenek dalam edukasi, pantau catatan harian orang tua.',
      }),
      'Implementasi 1: edukasi, sleep hygiene, pembatasan bertahap, aktivitas pengganti.',
      tsDaysAgo(9, 11, 0)
    );

    assessmentStmt.run(
      childId,
      'impl2',
      JSON.stringify({
        date: dateDaysAgo(5),
        nurse: 'Ns. Dina Kartika',
        methods: ['Libatkan seluruh pengasuh', 'Modifikasi jadwal', 'Respons pasien', 'Cek indikator keberhasilan'],
        detail:
          'Membuat papan reward bintang untuk hari tanpa tantrum. Nenek diberikan penjelasan ulang dan ikut menandatangani kontrak keluarga. Rutinitas malam ditambah pijat lembut 10 menit.',
        response:
          'Screen time turun menjadi 2-3 jam/hari. Tantrum menurun menjadi 1x/hari. Tidur mulai pukul 21.30.',
        obstacle: 'Akhir pekan screen time kembali meningkat karena acara keluarga.',
        plan: 'Evaluasi akhir setelah 2 minggu, bandingkan dengan SGD 1 & 2.',
      }),
      'Implementasi 2: libatkan pengasuh, modifikasi jadwal, cek indikator keberhasilan.',
      tsDaysAgo(5, 9, 45)
    );

    assessmentStmt.run(
      childId,
      'final',
      JSON.stringify({ date: '', conclusion: '', recommendation: '' }),
      null,
      tsDaysAgo(5, 9, 45)
    );

    // Rencana asuhan
    const planStmt = db.prepare(
      `INSERT INTO care_plans (child_id, title, description, pic, status, start_date, end_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    planStmt.run(
      childId,
      'Sleep hygiene rutin malam',
      'Rutinitas tidur pukul 21.30: mandi hangat, pijat lembut, cerita, tanpa gadget 1 jam sebelum tidur.',
      'Ns. Dina Kartika',
      'Berjalan',
      dateDaysAgo(9),
      dateDaysAgo(-7),
      tsDaysAgo(9, 12, 0)
    );
    planStmt.run(
      childId,
      'Pengurangan screen time bertahap',
      'Kurangi 30 menit per minggu hingga mencapai target <=60 menit/hari. Libatkan seluruh pengasuh.',
      'Ns. Dina Kartika',
      'Berjalan',
      dateDaysAgo(9),
      dateDaysAgo(-5),
      tsDaysAgo(9, 12, 5)
    );
    planStmt.run(
      childId,
      'Aktivitas pengganti di luar ruangan',
      'Jadwalkan bermain di luar rumah minimal 120 menit/hari dan aktivitas motorik kasar.',
      'Ns. Dina Kartika',
      'Berjalan',
      dateDaysAgo(8),
      dateDaysAgo(-6),
      tsDaysAgo(8, 9, 30)
    );
    planStmt.run(
      childId,
      'Edukasi keluarga & kontrak reward',
      'Papan reward bintang, edukasi nenek, dan kesepakatan aturan gadget seluruh anggota keluarga.',
      'Ns. Dina Kartika',
      'Selesai',
      dateDaysAgo(5),
      dateDaysAgo(2),
      tsDaysAgo(5, 10, 0)
    );

    // Materi edukasi + file contoh
    function addMaterial(title, category, audience, summary, content, status, lines) {
      const stored = `seed-material-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const pdf = makePdf(title, lines);
      fs.writeFileSync(path.join(UPLOAD_DIR, stored), pdf);
      db.prepare(
        `INSERT INTO materials (title, category, audience, summary, content, status, file_name, stored_name, file_mime, file_size, downloads, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        title,
        category,
        audience,
        summary,
        content,
        status,
        `${title.replace(/[^\w\s-]/g, '').slice(0, 60)}.pdf`,
        stored,
        'application/pdf',
        pdf.length,
        status === 'Terbit' ? 3 : 0,
        now,
        now
      );
    }

    addMaterial(
      'Mengenal Screen Time Sehat untuk Anak 4 Tahun',
      'Screen Time',
      'Orang Tua',
      'Panduan singkat batas layar, tanda bahaya, dan cara mengurangi screen time tanpa tantrum.',
      'Anak usia 2-4 tahun disarankan menggunakan layar tidak lebih dari 1 jam per hari. Screen time sebaiknya didampingi, konten dipilih, dan tidak dilakukan saat makan atau 1 jam sebelum tidur.\n\nTanda perlu perhatian: tantrum berat saat gadget diambil, sulit fokus, gangguan tidur, dan menarik diri dari permainan.\n\nTips: tetapkan jadwal, gunakan timer, berikan pilihan aktivitas pengganti, dan konsisten antar pengasuh.',
      'Terbit',
      [
        'Anak usia 2-4 tahun: screen time maksimal 1 jam per hari.',
        'Dampingi anak dan pilih konten yang sesuai usia.',
        'Hindari layar saat makan dan 1 jam sebelum tidur.',
        'Gunakan timer dan aturan yang konsisten antar pengasuh.',
        'Siapkan aktivitas pengganti: main di luar, buku, puzzle.',
      ]
    );

    addMaterial(
      'Tidur Berkualitas untuk Anak Usia Dini',
      'Tidur',
      'Orang Tua',
      'Cara menyusun rutinitas tidur dan mengenali tanda kurang tidur pada anak 4 tahun.',
      'Anak usia 3-5 tahun membutuhkan tidur 10-13 jam per hari termasuk tidur siang.\n\nRutinitas yang konsisten membantu anak tidur lebih cepat: mandi hangat, pijat, menyikat gigi, membaca buku, lalu lampu redup.\n\nHindari gadget 60 menit sebelum tidur karena cahaya biru menunda rasa kantuk.',
      'Terbit',
      [
        'Kebutuhan tidur anak 3-5 tahun: 10-13 jam per hari.',
        'Buat rutinitas tidur yang sama setiap malam.',
        'Matikan gadget minimal 1 jam sebelum tidur.',
        'Jaga kamar tetap gelap, tenang, dan sejuk.',
        'Batasi tidur siang maksimal 2 jam dan tidak terlalu sore.',
      ]
    );

    addMaterial(
      'Mengatasi Tantrum Saat Gadget Diambil',
      'Perilaku',
      'Orang Tua',
      'Strategi menenangkan anak dan menghindari tarik-ulur saat membatasi gadget.',
      'Tantrum adalah cara anak 4 tahun menyampaikan emosi yang belum bisa diucapkan.\n\nLangkah: tetap tenang, turunkan suara, beri nama emosinya ("Anak G marah karena gadget dimatikan"), tawarkan dua pilihan aktivitas, dan jangan menyerah pada aturan.\n\nBerikan pujian saat anak berhasil tenang. Hindari hukuman fisik dan ancaman.',
      'Terbit',
      [
        'Tetap tenang dan jangan berdebat saat anak tantrum.',
        'Beri nama emosi anak dengan kalimat sederhana.',
        'Tawarkan dua pilihan aktivitas pengganti.',
        'Berikan pujian saat anak berhasil tenang.',
        'Konsisten: aturan sama di rumah dan saat diasuh nenek.',
      ]
    );

    addMaterial(
      'Ide Aktivitas Pengganti Gadget di Rumah',
      'Aktivitas',
      'Orang Tua',
      'Daftar kegiatan motorik, sensorik, dan sosial untuk mengalihkan anak dari layar.',
      'Aktivitas pengganti sebaiknya menyenangkan dan melibatkan gerak tubuh.\n\nContoh: bermain bola, lompat di halaman, menyusun balok, bermain pasir, mewarnai, bermain peran, dan membantu pekerjaan rumah sederhana.\n\nLibatkan anak memilih aktivitas agar ia merasa memiliki kendali.',
      'Draft',
      [
        'Bermain bola dan lompat di halaman.',
        'Menyusun balok, puzzle, dan bermain peran.',
        'Mewarnai, menggunting, dan menempel.',
        'Membantu pekerjaan rumah sederhana.',
        'Ajak anak memilih aktivitas agar lebih kooperatif.',
      ]
    );

    // Dokumen ARS + file contoh
    function addDocument(type, title, docDate, status, notes, lines) {
      const stored = `seed-doc-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const pdf = makePdf(title, lines);
      fs.writeFileSync(path.join(UPLOAD_DIR, stored), pdf);
      db.prepare(
        `INSERT INTO ars_documents (type, title, doc_date, child_id, status, notes, file_name, stored_name, file_mime, file_size, downloads, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        type,
        title,
        docDate,
        childId,
        status,
        notes,
        `${type.replace(/[^\w\s-]/g, '').slice(0, 40)}.pdf`,
        stored,
        'application/pdf',
        pdf.length,
        status === 'Final' ? 1 : 0,
        now,
        now
      );
    }

    addDocument(
      'Surat Persetujuan Pasien',
      'Surat Persetujuan Konseling Gadget Balance',
      dateDaysAgo(13),
      'Final',
      'Ditandatangani orang tua/wali sebagai persetujuan tindakan konseling dan pengisian data.',
      [
        'SURAT PERSETUJUAN PASIEN',
        'Pasien: Anak G (4 tahun)',
        'Tindakan: Konseling gadget balance dan asuhan keperawatan',
        'Penanggung jawab: Ibu Sinta Pratama',
        'Status: Disetujui dan ditandatangani.',
      ]
    );

    addDocument(
      'SAP',
      'SAP Kunjungan Evaluasi Mingguan',
      dateDaysAgo(6),
      'Final',
      'Satuan acara penyuluhan untuk kunjungan evaluasi minggu pertama.',
      [
        'SATUAN ACARA PENYULUHAN (SAP)',
        'Topik: Screen time sehat dan rutinitas tidur',
        'Sasaran: Orang tua dan pengasuh',
        'Waktu: 30 menit',
        'Metode: Diskusi dan demonstrasi',
      ]
    );

    addDocument(
      'POA',
      'POA Pendampingan Pasien Anak',
      dateDaysAgo(3),
      'Draft',
      'Surat kuasa pendampingan administrasi pasien oleh wali.',
      [
        'POWER OF ATTORNEY (POA)',
        'Pemberi kuasa: Ibu Sinta Pratama',
        'Penerima kuasa: Nenek (pengasuh utama)',
        'Keperluan: Pendampingan administrasi dan kunjungan kontrol.',
        'Status: Menunggu tanda tangan.',
      ]
    );

    addDocument(
      'Dokumentasi',
      'Dokumentasi Edukasi Keluarga',
      dateDaysAgo(4),
      'Final',
      'Dokumentasi kegiatan edukasi keluarga dan kontrak reward.',
      [
        'DOKUMENTASI KEGIATAN',
        'Kegiatan: Edukasi keluarga dan penandatanganan kontrak reward',
        'Peserta: Orang tua, nenek, perawat',
        'Hasil: Keluarga menyepakati aturan screen time bersama.',
        'Dokumentasi foto dan daftar hadir terlampir.',
      ]
    );

    // Catatan interprofesi
    const noteStmt = db.prepare(
      `INSERT INTO notes (child_id, role, author, content, created_at) VALUES (?, ?, ?, ?, ?)`
    );
    noteStmt.run(
      childId,
      'nurse',
      'Ns. Dina Kartika',
      'S: Ibu mengeluh Anak G tantrum saat gadget diambil. O: Screen time 4-5 jam/hari, tidur 8 jam. A: Kebiasaan screen time berlebih. P: Edukasi, sleep hygiene, pembatasan bertahap.',
      tsDaysAgo(12, 11, 0)
    );
    noteStmt.run(
      childId,
      'pharmacy',
      'Apt. Rani Fadilah',
      'Edukasi kepada orang tua: tidak memberikan melatonin atau sedatif tanpa resep dokter. Fokus pada perbaikan rutinitas tidur dan suplementasi hanya bila ada indikasi.',
      tsDaysAgo(11, 9, 30)
    );
    noteStmt.run(
      childId,
      'ars',
      'Bagas Wicaksono, S.KM',
      'Surat persetujuan pasien sudah lengkap dan diarsipkan. Menunggu kelengkapan POA sebelum klaim kunjungan berikutnya.',
      tsDaysAgo(6, 14, 15)
    );
    noteStmt.run(
      childId,
      'nurse',
      'Ns. Dina Kartika',
      'Evaluasi minggu pertama: screen time turun menjadi 2-3 jam/hari, tantrum 1x/hari, tidur pukul 21.30. Lanjutkan kontrak reward dan evaluasi akhir.',
      tsDaysAgo(2, 10, 0)
    );

    // Audit log contoh
    const auditStmt = db.prepare(
      `INSERT INTO audit_log (role, actor, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    auditStmt.run('admin', 'Admin Sistem', 'Seed data', 'system', null, 'Data contoh sistem dimuat', now);
    auditStmt.run('parent', 'Ibu Sinta Pratama', 'Tambah', 'gadget_logs', 14, 'Catatan penggunaan gadget hari ini', tsDaysAgo(0, 19, 30));
    auditStmt.run('pharmacy', 'Apt. Rani Fadilah', 'Terbitkan', 'materials', 1, 'Materi screen time sehat diterbitkan', tsDaysAgo(2, 8, 15));
    auditStmt.run('ars', 'Bagas Wicaksono, S.KM', 'Upload', 'ars_documents', 4, 'Dokumentasi edukasi keluarga', tsDaysAgo(4, 13, 0));

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

migrate();
migratePasswords();
seed();

module.exports = {
  db,
  DATA_DIR,
  UPLOAD_DIR,
  ROLE_MODULES,
  ROLES,
  DEMO_PASSWORDS,
  DEFAULT_PASSWORD,
};
