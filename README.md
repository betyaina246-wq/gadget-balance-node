# Sistem Gadget Balance

Aplikasi web untuk memantau dan memperbaiki keseimbangan penggunaan gadget pada anak usia 4 tahun. Dibuat sebagai tugas **Interprofessional Education (IPE)** yang melibatkan lima peran: Admin (Informatika Medis), Orang Tua, Perawat, Farmasi, dan ARS (Administrasi Rekam Medis).

Aplikasi berjalan di komputer lokal dengan **autentikasi akun** dan **HTTPS**. Setiap pengguna masuk memakai username dan kata sandi, lalu hanya melihat menu dan data sesuai perannya.

---

## 1. Fitur per Role

### 🛠️ Admin — Informatika Medis
- Dashboard ringkasan sistem (jumlah akun, data anak, materi, dokumen, aktivitas terbaru).
- CRUD akun pengguna (nama, username, role, anak terkait, status).
- Menambah akun dengan kata sandi dan mengatur ulang kata sandi pengguna (sesi lama otomatis berakhir).
- CRUD data anak (identitas, orang tua/wali, target screen time, catatan).

### 👨‍👩‍👧 Orang Tua Pasien
- Dashboard harian: screen time, tidur, aktivitas, mood, balance score, peringatan otomatis.
- Catatan gadget: tanggal, durasi (menit), perangkat, aktivitas, keterangan.
- Catatan tidur: jam tidur, jam bangun, durasi otomatis, kualitas, catatan.
- Catatan mood: suasana hati, perilaku (bisa lebih dari satu), aktivitas fisik, kondisi.
- Materi edukasi dari Farmasi: baca isi materi dan unduh berkas.

### 👩‍⚕️ Perawat
- Dashboard: ringkasan skor, tren, peringatan, progres asesmen, rencana asuhan.
- Asesmen keperawatan 4 tahap: **Baseline → Implementasi 1 → Implementasi 2 → Evaluasi Akhir**.
- Evaluasi akhir menampilkan tabel perbandingan baseline vs kondisi terkini.
- Rencana asuhan (CRUD): judul, PIC, status, periode, uraian intervensi.
- Monitoring harian: grafik 14 hari, rekap tabel, dan tombol cetak.

### 💊 Farmasi
- Dashboard materi: total, terbit, draft, jumlah unduhan, sebaran kategori.
- CRUD materi edukasi (judul, kategori, sasaran, ringkasan, isi, status).
- Unggah berkas materi (PDF, DOC/DOCX, PPT/PPTX, JPG, PNG) dan unduh kembali.

### 🗂️ ARS — Administrasi Rekam Medis
- Dashboard dokumen: total, final, draft, unduhan, kelengkapan per jenis.
- CRUD dokumen dengan 4 jenis: **Surat Persetujuan Pasien, SAP, POA, Dokumentasi**.
- Unggah/unduh berkas, filter berdasarkan jenis dan status, pencarian.

### 🤝 Ringkasan Tim (Admin, Perawat, Farmasi, ARS)
- Kontribusi tiap profesi, linimasa kolaborasi, ringkasan rencana asuhan.
- Catatan interprofesi (SBAR ringkas) yang bisa ditambah dan dihapus setiap role yang memiliki menu ini.

---

## 2. Acuan Kesehatan

Target harian mengikuti rekomendasi WHO 2019 untuk anak usia 2–4 tahun:

| Indikator | Target |
| --- | --- |
| Screen time | ≤ 60 menit/hari |
| Aktivitas fisik | ≥ 180 menit/hari |
| Tidur | 10–13 jam/hari |

**Balance Score (0–100)** dihitung otomatis dari catatan orang tua dengan bobot:

- Screen time 35%
- Aktivitas fisik 30%
- Tidur 25%
- Regulasi emosi / perilaku 10%

Kategori: **Seimbang** (≥ 80), **Perlu Perhatian** (60–79), **Berisiko** (< 60).

---

## 3. Teknologi

- **Backend**: Node.js murni (`node:http` + `node:https`) + `node:sqlite` bawaan Node. Tanpa dependency, tanpa `npm install`.
- **Autentikasi**: kata sandi di-hash dengan `scrypt` + salt; sesi disimpan di tabel `sessions` (token di-hash, cookie `HttpOnly` + `SameSite=Lax` + `Secure`).
- **Frontend**: HTML, CSS, dan JavaScript ES Modules (SPA dengan hash routing). Tanpa framework.
- **Penyimpanan**: database SQLite di `data/gadget-balance.db`, berkas unggahan di `data/uploads/` (maksimal 15 MB per berkas).
- **Grafik**: SVG buatan sendiri (tanpa library chart).

---

## 4. Cara Menjalankan

Prasyarat: **Node.js 22.5 atau lebih baru** (diuji pada Node 26.13.1). `node:sqlite` sudah tersedia bawaan.

```bash
node server.js
```

Saat pertama kali dijalankan di Windows, server otomatis membuat sertifikat HTTPS lokal di `data/certs/` dan memasangnya ke trust store pengguna (`CurrentUser\Root`) agar browser tidak menampilkan peringatan. Sertifikat berlaku 2 tahun dan diperbarui otomatis bila alamat IP komputer berubah.

Alamat yang ditampilkan di terminal:

- **https://localhost:3443** — alamat utama (HTTPS).
- **http://localhost:3000** — otomatis dialihkan (308) ke HTTPS.
- **https://<IP-LAN>:3443** — dapat dibuka dari perangkat lain di Wi-Fi yang sama.

Jika port sedang dipakai, server otomatis mencoba port berikutnya dan menampilkan alamat aktual.

Variabel lingkungan opsional:

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PORT` | `3000` | Port server HTTP (redirect). |
| `HTTPS_PORT` | `3443` | Port server HTTPS. |
| `CERT_PASSPHRASE` | `gadget-balance-local` | Passphrase file `server.pfx`. |
| `TRUST_CERT` | aktif | Set `0` agar sertifikat tidak dipasang otomatis ke trust store. |

Tidak perlu `npm install` dan tidak perlu build apa pun.

---

## 5. Akun Demo

Saat database baru pertama kali di-seed, akun berikut dibuat otomatis. Kata sandi dapat diganti setelah masuk melalui tombol **Ubah kata sandi**.

Halaman masuk menampilkan **satu akun per role yang masih memakai kata sandi awal**, sehingga daftar demo selalu berisi akun yang benar-benar bisa dipakai. Jika kata sandi sebuah akun sudah diganti, akun itu hilang dari daftar demo.

| Nama | Role | Username | Kata sandi |
| --- | --- | --- | --- |
| Admin Sistem | Admin — Informatika Medis | `admin` | `admin123` |
| Ibu Sinta Pratama | Orang Tua Pasien | `orangtua` | `ortu12345` |
| Ns. Dina Kartika | Perawat | `perawat` | `perawat123` |
| Apt. Rani Fadilah | Farmasi | `farmasi` | `farmasi123` |
| Bagas Wicaksono, S.KM | ARS | `ars` | `ars12345` |

Akun tambahan yang dibuat lewat Admin memakai kata sandi yang diisi saat membuat akun. Akun lama yang belum memiliki kata sandi, serta akun perawat tambahan seperti `perawat1`–`perawat4`, memakai kata sandi awal `gadget123`. Kata sandi baru minimal 8 karakter.

Data awal berisi 1 pasien: **Anak G** (4 tahun), 14 hari catatan harian, 3 asesmen terisi, 4 materi edukasi, dan 4 dokumen ARS.

> Ganti semua kata sandi demo sebelum sistem dipakai untuk data nyata.

---

## 6. Keamanan dan Hak Akses

- **Login wajib** untuk seluruh API kecuali `POST /api/login`. Permintaan tanpa sesi valid mendapat `401`.
- **Pembatasan percobaan login**: 5 kegagalan dalam 10 menit memblokir IP tersebut selama 60 detik.
- **Hak akses per role**:

  | Fitur | Admin | Orang Tua | Perawat | Farmasi | ARS |
  | --- | :-: | :-: | :-: | :-: | :-: |
  | Akun pengguna | ✅ | — | — | — | — |
  | Data anak (ubah) | ✅ | — | — | — | — |
  | Catatan gadget/tidur/mood (ubah) | — | ✅ | — | — | — |
  | Asesmen & rencana asuhan (ubah) | — | — | ✅ | — | — |
  | Materi edukasi (ubah) | — | — | — | ✅ | — |
  | Dokumen ARS (ubah) | — | — | — | — | ✅ |
  | Ringkasan Tim & catatan interprofesi | ✅ | — | ✅ | ✅ | ✅ |
  | Melihat data (read-only) | ✅ | ✅ | ✅ | ✅ | ✅ |

- **Audit log** mencatat pelaku berdasarkan akun yang sedang masuk (bukan header dari browser).
- **CSRF**: permintaan yang mengubah data ditolak bila `Origin` berbeda dengan host server.
- **Header keamanan**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, dan HSTS pada HTTPS.
- Sesi berlaku 12 jam, atau 30 hari bila opsi **Ingat saya** dicentang. Logout menghapus sesi di server.

---

## 7. Berbagi ke Perangkat Lain (HTTPS)

Sertifikat yang dibuat server adalah **self-signed**. Agar teman tidak melihat peringatan "koneksi tidak aman", sertifikat `data/certs/server.cer` perlu dipasang di perangkat mereka satu kali:

**Windows (Chrome/Edge)**
1. Salin `data/certs/server.cer` ke perangkat teman.
2. Klik dua kali file → **Install Certificate** → **Current User**.
3. Pilih **Place all certificates in the following store** → **Trusted Root Certification Authorities**.
4. Selesaikan, tutup browser, lalu buka kembali `https://<IP-anda>:3443`.

Atau lewat PowerShell:

```powershell
certutil -user -addstore Root server.cer
```

**Android/iOS (paling mudah)**: buka `http://<IP-anda>:3000/sertifikat` dari HP, unduh sertifikat, lalu pasang sebagai sertifikat CA:

- **Android:** Settings → Security → Encryption & credentials → Install a certificate → **CA certificate** → pilih file yang diunduh.
- **iPhone/iPad:** Settings → Profile Downloaded → Install, lalu Settings → General → About → Certificate Trust Settings → aktifkan **full trust**.

Setelah itu buka `https://<IP-anda>:3443` dari HP.

**Jika tetap muncul peringatan**: pastikan alamat yang dibuka sama dengan salah satu nama di sertifikat (mis. `https://192.168.1.9:3443`) dan sertifikat sudah dipasang. Sertifikat akan dibuat ulang otomatis bila IP komputer berubah; unduh ulang lewat `http://<IP-anda>:3000/sertifikat`.

Catatan: cara ini cocok untuk demo di jaringan lokal. Untuk akses internet permanen, gunakan domain + sertifikat resmi (mis. Let's Encrypt melalui Caddy/Nginx) di VPS.

---

## 8. Hosting Gratis (Render)

Aplikasi bisa dijalankan gratis di Render. Pada paket gratis, **data bersifat sementara**: database SQLite dan file upload kembali ke kondisi awal setiap service restart atau deploy ulang. Cocok untuk demo, bukan untuk data asli.

1. Unggah proyek ke GitHub. Buat repo kosong, lalu dari folder proyek:

   ```powershell
   git init
   git add .
   git commit -m "Siap hosting"
   git branch -M main
   git remote add origin https://github.com/<username>/gadget-balance.git
   git push -u origin main
   ```

   Database, file upload, dan sertifikat sudah diabaikan `.gitignore`, jadi tidak ikut terunggah.

2. Buka [render.com](https://render.com) → **New +** → **Blueprint** → pilih repo → **Apply**. File `render.yaml` sudah berisi konfigurasi paket gratis.

   Alternatif manual: **New + → Web Service**, runtime Node, build command `npm install`, start command `npm start`, plan **Free**, lalu tambahkan environment variable `FORCE_HTTP=1` dan `NODE_VERSION=24`.

3. Setelah deploy selesai, buka URL `https://<nama-service>.onrender.com` dan masuk memakai akun demo seperti biasa.

Catatan hosting:

- Service gratis tidur setelah ±15 menit tanpa akses; pembukaan pertama bisa memakan waktu ±1 menit.
- Setiap restart/deploy, database dan upload kembali ke data seed.
- HTTPS ditangani Render. Aplikasi berjalan HTTP di belakang proxy (`FORCE_HTTP=1`); cookie tetap `Secure` karena membaca header `X-Forwarded-Proto`.
- Untuk menyembunyikan daftar akun demo di halaman login, set environment variable `DEMO_ACCOUNTS=0`.
- Jangan memakai data pasien asli di hosting publik.
- Jika nanti butuh data permanen, gunakan volume/disk berbayar, VPS, atau database terpisah.

**Memperbarui setelah hosting:** lakukan perubahan, lalu `git add .`, `git commit -m "..."`, dan `git push`. Render otomatis deploy ulang.

---

## 9. Struktur Proyek

```
.
├── server.js              # HTTP/HTTPS server, REST API, auth, static file server
├── db.js                  # Skema SQLite, seed data, daftar modul per role
├── package.json           # Script start
├── render.yaml            # Konfigurasi deploy gratis di Render
├── lib/
│   ├── auth.js            # Hash scrypt, token sesi, aturan kata sandi
│   ├── score.js           # Perhitungan balance score, alert, perbandingan
│   ├── upload.js          # Parser multipart, validasi & penyimpanan berkas
│   └── samplefiles.js     # Generator PDF contoh untuk seed
├── scripts/
│   └── setup-https.ps1    # Pembuat sertifikat HTTPS lokal (Windows)
├── public/
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── app.js         # Login, shell, router, ubah kata sandi
│       ├── api.js         # Wrapper fetch (cookie sesi)
│       ├── ui.js          # Helper UI (format, modal, form, toast, badge)
│       ├── charts.js      # Gauge, line chart, bar chart (SVG)
│       └── views/         # admin, parent, nurse, pharmacy, ars, team, shared
└── data/                  # Dibuat otomatis saat server pertama kali jalan
    ├── gadget-balance.db
    ├── uploads/
    └── certs/             # server.pfx, server.cer, cert-info.json
```

---

## 10. Ringkasan API

| Metode | Endpoint | Keterangan |
| --- | --- | --- |
| POST | `/api/login` | Masuk dengan username & kata sandi (publik) |
| GET | `/api/demo-accounts` | Akun demo yang masih memakai kata sandi awal (publik) |
| GET | `/api/me` | Profil pengguna yang sedang masuk |
| POST | `/api/logout` | Keluar dan hapus sesi |
| PUT | `/api/password` | Ubah kata sandi sendiri |
| GET | `/api/bootstrap` | Profil pengguna, data anak, permission, modul per role |
| GET | `/api/summary` | Ringkasan dashboard admin |
| GET/POST | `/api/users` | Daftar / tambah akun (khusus Admin) |
| PUT/DELETE | `/api/users/:id` | Ubah / hapus akun; isi `password` untuk reset |
| GET/POST | `/api/children` | Daftar / tambah data anak |
| PUT/DELETE | `/api/children/:id` | Ubah / hapus data anak |
| GET/POST | `/api/gadget-logs` | Catatan gadget |
| PUT/DELETE | `/api/gadget-logs/:id` | Ubah / hapus catatan gadget |
| GET/POST | `/api/sleep-logs` · `/api/mood-logs` | Catatan tidur & mood |
| PUT/DELETE | `/api/sleep-logs/:id` · `/api/mood-logs/:id` | Ubah / hapus catatan |
| GET/PUT | `/api/assessments` · `/api/assessments/:phase` | Asesmen 4 tahap |
| GET/POST | `/api/care-plans` | Rencana asuhan |
| GET/POST | `/api/materials` | Materi edukasi (mendukung multipart) |
| GET/POST | `/api/ars-documents` | Dokumen ARS (mendukung multipart) |
| GET | `/api/files/material/:id` · `/api/files/document/:id` | Unduh berkas |
| GET | `/api/score?days=14` | Balance score, tren, alert, perbandingan |
| GET | `/api/team` | Ringkasan kolaborasi tim |
| GET/POST/DELETE | `/api/notes` · `/api/notes/:id` | Catatan interprofesi |
| GET | `/api/audit` | Jejak audit perubahan data |

Seluruh endpoint selain `/api/login` dan `/api/demo-accounts` memerlukan cookie sesi. Endpoint yang tidak sesuai role mengembalikan `403`.

---

## 11. Catatan & Reset Data

- **Reset data demo**: hentikan server, hapus folder `data/`, lalu jalankan `node server.js` lagi. Database, berkas contoh, dan sertifikat HTTPS akan dibuat ulang.
- **Hapus data anak**: sistem menjaga minimal satu data anak agar dashboard tetap berjalan.
- **Format berkas**: PDF, DOC, DOCX, PPT, PPTX, JPG, JPEG, PNG. Maksimal 15 MB.
- **Menu role** bersifat tetap sesuai peran masing-masing; tidak ada pengaturan akses manual.

---

## 12. Pemecahan Masalah

| Masalah | Solusi |
| --- | --- |
| `node:sqlite` tidak ditemukan | Perbarui Node.js ke versi 22.5+ (disarankan 26.x). |
| Port 3000/3443 dipakai | Server otomatis pindah port; lihat URL di terminal. |
| Peringatan sertifikat di browser | Pasang `data/certs/server.cer` ke Trusted Root, atau set `TRUST_CERT=0` lalu pasang manual. |
| Sertifikat tidak berlaku setelah IP berubah | Hentikan server, hapus `data/certs/`, jalankan ulang. Salin `server.cer` baru ke perangkat lain. |
| Lupa kata sandi | Masuk sebagai Admin, buka **Manajemen Pengguna** → **Edit** → isi kata sandi baru. |
| Login diblokir sementara | Tunggu 60 detik setelah 5 kali gagal, lalu coba lagi. |
| Halaman kosong / data hilang | Hapus folder `data/`, jalankan ulang server untuk seed baru. |
| Unggahan gagal | Pastikan ukuran ≤ 15 MB dan ekstensi didukung. |
