# VYRON — HANDOFF (lanjutkan di akun/percakapan lain)

Tempel isi file ini di awal percakapan baru, lalu unggah `vyron.zip`. Perbarui bagian STATUS di akhir setiap sesi.

## 1. Tujuan produk
Platform web analisis hasil Free Fire: user unggah screenshot hasil match, OCR membaca ranking dan kill pemain, sistem mencocokkan ke roster (identitas tim = NAMA KAPTEN, bukan nama tim), menghitung poin di server, lalu menghasilkan poster JPG dari template admin. Brand VYRON, "MATCH INTELLIGENCE PLATFORM". Palet: #05070B, #0B1220, #111C2D, #7B2CFF, #36D9FF, #F5F7FA, #F5BD4F. Bahasa UI: Indonesia.

## 2. Aturan bisnis (tidak boleh diubah tanpa izin user)
- Mode: FAST_TOURNAMENT / SCRIM. Match 3 sampai 6. Map: Bermuda, Purgatory, Kalahari, Nexttera, Solara (per match). Maks 12 tim.
- Roster: satu baris per tim `KAPTEN | P2 | P3 | P4`. Validasi duplikat. Nama kapten = identitas tim.
- T.Kill = jumlah kill SEMUA anggota. T.Point = T.Kill x poin_kill + placement point (+ bonus Booyah hanya jika admin aktifkan). Placement: 12,9,8,7,6,5,4,3,2,1,0,0. Aturan ada di tabel `point_config`, bukan di frontend.
- Booyah = rank 1 (diturunkan server). Dicatat sebagai statistik.
- Koreksi manual maks 2 per sesi, dikunci di server (`apply_correction`), pesan ke-3: "Batas koreksi sesi ini telah tercapai." Koreksi/preview/download/riwayat tidak memotong credit.
- Credit: FREE maks 2 proses/hari dan 3 hari aktif/bulan (reset tanggal 1). PLUS/PREMIUM: pakai credit, kuota diatur admin. ADMIN unlimited. Potong credit hanya di `start_analysis`.
- Poster: template = gambar tetap. Hanya isi data dinamis yang diganti.
  - Poster 1 (Point Result): header PLACEMENT diganti TOTAL POINT. Kolom: NO | NAMA KAPTEN | BOOYAH | KILL(T.KILL) | TOTAL POINT | JUARA.
  - Poster 2 (Overall Standings): label RANK/TEAM NAME/PLACE/KILL/POINT TIDAK diubah. TEAM NAME diisi nama kapten.
  - Poster 3 dst: semua label asli, hanya field yang dikonfigurasi admin.
- Help AI dan integrasi Instagram/TikTok: OFF, tampil "Temporarily Unavailable". Jangan buat integrasi palsu.
- Jangan pakai data palsu untuk hasil. Slot kosong poster diisi "-".
- Secret key tidak boleh di frontend (hanya URL + anon key).
- Skill antislop mode DURING aktif (override sesi). Harga paket: tampilkan `[HARGA BELUM DIISI]` sampai admin mengisi.

## 3. Struktur proyek (root server statis = folder `vyron/`)
```
supabase/migrations/001_schema.sql   tabel, RLS, start_analysis, apply_correction, admin_adjust_credit
supabase/migrations/002_app.sql      trigger profil, save_match_results, session_overall, storage, tabel admin, log
shared/scoring.js                    scoreTeam, matchTeam (fuzzy kapten), parseRoster, similarity
src/poster-renderer.js               renderPoster (canvas): sel data, header_override, sosial, logo custom
src/ocr-geometry.json                koordinat OCR layar hasil FF (ref 1600x720)
templates/*.jpg + *.config.json      poster 1 dan 2 (gambar asli user) + peta kolom
web/index.html, styles.css, js/{config,api,ocr,app,admin}.js, assets/
tests/ocr_prototype.py, calibrate.py
```
Jalankan: isi `web/js/config.js`, jalankan 001 lalu 002 di Supabase SQL Editor, `npx serve vyron`, buka `/web/`. Jadikan satu akun ADMIN: ubah kolom `role` di tabel profiles lewat SQL Editor, lalu upload template di Admin > Result Templates (tombol "Muat contoh Poster 1/2").

## 4. Temuan OCR (screenshot asli user, 1600x720)
- Layar: kolom kiri rank 1-5, kolom kanan rank 7-12; **rank 6 tidak tampil** dan **rank 7 terpotong** di screenshot ini. Tiap tim 4 pemain (grid 2x2). UI menandai rank hilang/terpotong dan menyediakan "Tambah screenshot lanjutan" serta isi manual.
- Pendekatan: crop berbasis geometri + Tesseract (nama psm 7; kill whitelist digit, ulang dengan invert/threshold). Uji Python/Tesseract 5.3: 43 dari 44 kill terbaca benar, 1 kosong (baris rank 1, latar emas) yang ditandai untuk review. Nama kapten dengan simbol (T●REXX dst) terbaca mirip, ditangani fuzzy match (matched >=0.85 unik; "confirm" jika hanya anggota cocok; ambiguous/unmatched = pilih manual).
- Koordinat hanya diuji pada SATU screenshot. Resolusi/rasio lain belum diuji.

## 5. STATUS (sesi terakhir)
SUDAH ADA (kode ditulis, sintaks JS diperiksa `node --check`):
- Skema + RLS + fungsi server (credit, kuota, koreksi 2x, simpan hasil, overall, adjust credit, set role), storage, log perubahan admin.
- Web: landing, login/daftar, Home, Riwayat (+Export CSV, Download JPG), Akun, Help AI (off), Analisis Baru (mode, 3-6 match, map per match, upload multi-screenshot, roster live preview, logo, hide sosial), review OCR + koreksi baris + konfirmasi, tampilan hasil + tombol Koreksi (batas 2), Overall + perbandingan per match, pembuat poster + Download JPG.
- Admin: Overview, Users & Credit (+/- dengan alasan), Match History, Result Templates (upload, urutan, aktif, hapus, edit config JSON, preview), Point & Kuota, OCR Settings (geometri JSON), Pricing, Transactions, Announcements, Activity Logs, System.
- Renderer poster diuji padanannya di Python/PIL: posisi kolom pas di kedua poster.

BELUM TERUJI (wajib sebelum klaim selesai):
1. SQL 001+002 belum dijalankan di Supabase asli (kemungkinan perlu perbaikan kecil).
2. `web/` belum dijalankan end-to-end di browser dengan Supabase nyata (login, upload, RPC). Uji browser otomatis di sandbox gagal/terputus.
3. Tesseract.js di browser belum diuji (hanya prototipe Python). Akurasi bisa beda.
4. `poster-renderer.js` belum dijalankan di browser; font Barlow Condensed hanya termuat di browser dengan internet.
5. Pengujian daftar 14 butir di brief asli (match 3-6, semua map, koreksi 2x/3x, credit tidak terpotong, logo custom, hide sosial, export) belum dijalankan.

BELUM ADA / KURANG:
- Editor visual posisi teks/ukuran font/logo/tabel (sekarang edit JSON config). Field mapping admin juga via JSON.
- Template ke-3 dst: belum ada contoh; renderer sudah generik (config).
- Edge Function untuk OCR server-side (sekarang OCR di browser; hasil dihitung ulang di server, tapi screenshot tidak diverifikasi server).
- Edit "Draft Result" setelah refresh hanya dari `ocr_raw` (edit yang belum dikonfirmasi hilang saat refresh).
- Cover sel poster memakai warna sampel; ada sambungan warna tipis (baris 1 poster 1).
- Positioning sosial/logo poster 1 estimasi; kalibrasi dengan data nyata.
- Landing: tidak ada referensi website pertama (user belum mengirim), dibuat dari arah desain sendiri.
- Midtrans/pembayaran: tidak ada (di luar brief).

## 6. Keputusan / asumsi yang BELUM dikonfirmasi user
- Kolom PLACE poster 2 = total placement point (alternatif: urutan juara).
- Seri overall: total point > total kill > booyah.
- 1 pengiriman koreksi (boleh beberapa field) = 1 dari 2 koreksi.
- Koreksi hanya untuk hasil yang sudah dikonfirmasi; edit saat review OCR bebas.
- Logo VYRON dipotong dari gambar 3-varian milik user jadi PNG transparan (`web/assets`).

## 7. Langkah berikut (urutan disarankan)
1. User setup Supabase, jalankan SQL, isi config.js; lapor error apa pun, perbaiki.
2. Uji alur penuh dengan screenshot asli (match 3-6), cek 14 butir brief.
3. Kalibrasi OCR di browser (Tesseract.js) dan koordinat poster dengan 2-3 screenshot lain.
4. Editor visual template admin; template poster ke-3+.
5. Rapikan UI sesuai antislop (audit AFTER) setelah fungsi stabil.
