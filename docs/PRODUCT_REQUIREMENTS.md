# LAGZERO — Product Requirements (PRD)

**Produk:** LAGZERO — Gaming Performance Booster
**Tagline:** Play Smooth. Play Better.
**Platform:** Android-first. Tanpa backend, tanpa akun, tanpa root, tanpa API berbayar.
**Status dokumen:** PHASE 0 (perencanaan). Belum ada fitur yang diimplementasikan.

---

## 1. Visi

Aplikasi pendamping gaming universal yang membantu pengguna **mengurangi gangguan lag**
dengan cara yang **jujur dan dapat dibuktikan lewat pengukuran nyata** — bukan animasi kosong.

LAGZERO **mengukur, mendiagnosis, dan merekomendasikan**. Yang bisa dioptimasi secara sah oleh
aplikasi non-root sangat terbatas; karena itu nilai utama produk ada di **diagnosis akurat +
rekomendasi tepat + verifikasi sebelum/sesudah**, bukan klaim "boost ajaib".

Game yang didukung (deteksi + launcher): PUBG Mobile, Mobile Legends, Free Fire, Roblox,
Call of Duty Mobile, Genshin Impact, dan game Android lain yang terpasang.

### Target ping
Idealnya < 20 ms **bila jaringan & server memungkinkan**. Aplikasi **tidak pernah menjanjikan**
< 20 ms untuk semua pengguna. Angka yang ditampilkan selalu diberi label sumbernya.

---

## 2. Prinsip kejujuran (non-negotiable)

1. **Tidak ada data ping palsu.** Semua angka berasal dari pengukuran nyata saat itu.
2. **Tidak ada fitur dummy.** Tombol yang tidak bisa melakukan hal nyata tidak dibuat.
3. **Bedakan jelas** tiga jenis ping: (a) ping ke endpoint uji LAGZERO, (b) ping ke server game
   *jika* dapat diukur secara sah, (c) ping yang ditampilkan di dalam game. Ketiganya tidak diklaim sama.
4. **Tidak ada VPN/proxy palsu**, tidak mengubah routing operator, tidak "memperbaiki BTS/server".
5. **Smart Boost** hanya menjalankan optimasi yang benar-benar tersedia di Android non-root, lalu
   menunjukkan hasil ukur sebelum vs sesudah. Bila tidak ada perbaikan, aplikasi mengatakannya apa adanya.
6. Setiap optimasi harus **dapat dijelaskan** (ada penjelasan "apa yang dilakukan & kenapa").

> Lihat `ANDROID_LIMITATIONS.md` untuk daftar lengkap apa yang bisa & tidak bisa dilakukan.

---

## 3. Fitur & requirement

### A. Smart Boost (tombol AUTO BOOST)
Saat ditekan, berurutan:
1. Cek konektivitas internet (ada/tidak).
2. Deteksi jenis jaringan: Wi-Fi / seluler / tidak ada.
3. Ukur **ping, jitter, packet loss** (ke endpoint uji).
4. Baca kondisi perangkat yang tersedia (baterai, memori, suhu baterai, status isi).
5. Identifikasi kemungkinan penyebab lag dari hasil ukur.
6. Jalankan optimasi aman yang tersedia (lihat Limitations §Smart Boost).
7. Tampilkan hasil **sebelum vs sesudah** dengan selisih nyata.

**Larangan:** tidak menaikkan/menurunkan angka tanpa pengukuran ulang nyata.

### B. Network Analyzer
- Ping test, jitter test, packet loss test.
- Download speed, upload speed.
- Skor stabilitas jaringan (dihitung dari jitter + loss + variansi).
- Deteksi perpindahan jaringan (Wi-Fi↔seluler) selama pengujian.
- Riwayat hasil pengujian (lokal).
- Uji ke **beberapa endpoint** yang relevan; tampilkan per-endpoint.
- Setiap angka diberi label sumber (endpoint uji, bukan server game).

### C. Network Optimizer
Analisis kondisi: Wi-Fi lemah, sinyal seluler lemah, latensi tinggi, jitter tinggi, packet loss,
koneksi tidak stabil. Beri tindakan sesuai hasil ukur:
- Rekomendasi pindah Wi-Fi/seluler **berdasarkan pengukuran**, bukan tebakan.
- Rekomendasi mendekat ke router, cek jaringan operator.
- Peringatan saat koneksi berpindah jaringan.
- Pemeriksaan ulang setelah pengguna mengubah sesuatu.

**Larangan:** klaim mengubah routing operator / server game; VPN-proxy palsu.

### D. Device Monitor
Pantau via Android API resmi: suhu baterai, kondisi baterai, memori tersedia, status pengisian,
info perangkat, peringatan panas. Gunakan API sesuai versi Android + izin yang ada.
**Larangan:** klaim membaca total penggunaan RAM/suhu CPU bila perangkat tidak menyediakan.

### E. Game Launcher
- Tampilkan game terpasang yang terdeteksi (daftar paket dikenal + heuristik kategori game).
- Pilih game, buka lewat launch intent resmi Android.
- Simpan game favorit (lokal).
- Jalankan pre-check sebelum bermain.
**Larangan:** mengakses/memodifikasi file internal game.

### F. Gaming Session
- Catat durasi bermain.
- Pantau koneksi selama sesi (bila diizinkan), tampilkan perubahan ping uji.
- Peringatan saat koneksi bermasalah.
- Ringkasan setelah bermain (ping rata-rata/min/maks, kejadian buruk, durasi).

---

## 4. Halaman (UI)
Splash, Dashboard, Network Analyzer, Smart Boost, Device Monitor, Game Launcher, Gaming Session, Settings.

**Dashboard wajib:** status koneksi, jenis jaringan, ping uji, jitter, packet loss, suhu baterai (jika ada),
tombol AUTO BOOST, TEST NETWORK, PLAY GAME.

**Indikator status:** Excellent / Good / Unstable / Poor — **selalu dengan teks**, tidak hanya warna
(aksesibilitas). Ambang ditentukan di `SYSTEM_ARCHITECTURE.md`.

---

## 5. Desain
Premium, minimalis, modern, gamer. Latar hitam gelap, aksen **hijau neon**, teks putih, kartu sudut
membulat, animasi halus & ringan. Hindari kesan "aplikasi cheat".

---

## 6. Standar kualitas
Semua tombol berfungsi; tanpa data palsu; tangani gagal jaringan & perangkat tak mendukung; ringan &
hemat baterai; arsitektur modular; UI terpisah dari implementasi native; ada unit/integration test untuk
fungsi penting (pengukuran jaringan, parsing hasil, logika status); **tidak merusak proyek yang sudah ada**.

---

## 7. Di luar lingkup (Non-goals)
- Tidak menurunkan ping server game yang di luar kendali aplikasi.
- Tidak ada fitur root / Accessibility untuk mengakali Android.
- Tidak ada akun, cloud sync, atau iklan di rilis awal.
