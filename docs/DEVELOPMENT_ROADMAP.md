# LAGZERO — Development Roadmap

**Status:** PHASE 0–5 selesai & ter-build (v1.3.0, versionCode 4). PHASE 6 berjalan: pengujian di perangkat nyata oleh pengguna.

Legenda status: ✅ selesai · ⏳ menunggu persetujuan · ⬜ belum mulai.

---

## PHASE 0 — Project Audit ✅
- [x] Audit folder proyek (tidak ada `lagzero` sebelumnya; `boostly` ada & tidak disentuh).
- [x] Audit toolchain (Flutter/Dart/Kotlin/Gradle **tidak ada**; Java/aapt/zipalign/apksigner **ada**; SDK platform-23 saja).
- [x] Audit keterbatasan Android + environment → `ANDROID_LIMITATIONS.md`.
- [x] Dokumen: `PRODUCT_REQUIREMENTS.md`, `SYSTEM_ARCHITECTURE.md`, `ANDROID_LIMITATIONS.md`, `DEVELOPMENT_ROADMAP.md`.
- [x] **Tidak** menghapus/menimpa proyek apa pun.
- [ ] **Gate:** pilih Jalur A (Flutter) atau Jalur B (Native+WebView bridge) + setujui lanjut. ⏳

## PHASE 1 — Foundation ✅
- Struktur proyek (Jalur B: `app/` dengan `src/` native + `assets/www/` UI + `build.sh`).
- Manifest + izin minimal + `<queries>` game.
- Desain Dashboard (hitam + hijau neon, kartu membulat) — statis dulu, data menyusul.
- Navigasi antar 8 halaman.
- Lapisan penyimpanan lokal (skema tabel).
- **Deliverable:** APK yang bisa dipasang, UI tampil, belum ada angka nyata (placeholder berlabel "—").

## PHASE 2 — Network Engine ✅
- `NetworkProbe`: ping (TCP connect-time), jitter, packet loss, multi-endpoint.
- Download speed (+ upload bila endpoint tersedia).
- Skor stabilitas + deteksi perpindahan jaringan.
- Riwayat hasil ke SQLite.
- **Validasi dengan pengujian nyata** di Wi-Fi & seluler; bandingkan dengan tool lain untuk sanity check.
- Unit test: jitter/loss/status dari sampel sintetis.
- **Deliverable:** Network Analyzer berfungsi penuh dengan angka nyata berlabel sumber.

## PHASE 3 — Device Monitor ✅
- Bridge native: baterai (level/suhu/health/charging), memori, thermal status, info perangkat.
- Peringatan panas berbasis ambang.
- Tangani perangkat yang tak menyediakan suatu sensor (tampilkan "tidak tersedia", bukan angka palsu).
- **Deliverable:** Device Monitor berfungsi sesuai dukungan perangkat.

## PHASE 4 — Smart Boost ✅
- `BoostEngine`: measureBefore → diagnose → applySafeActions → measureAfter → report.
- Aksi sah: WifiLock HIGH_PERF, (opsional) ignore-battery-opt, GC sendiri, rekomendasi pengguna.
- Tampilan sebelum vs sesudah + verdict jujur (termasuk "tidak ada perbaikan terukur").
- **Deliverable:** AUTO BOOST nyata, tanpa klaim palsu.

## PHASE 5 — Game Launcher + Gaming Session ✅
- `GameRegistry`: deteksi game terpasang, favorit, launch intent.
- Pre-check sebelum bermain.
- `SessionTracker`: durasi, sampling ping sesi, peringatan, ringkasan akhir.
- **Deliverable:** pilih game → pre-check → main → ringkasan sesi.

## PHASE 6 — Testing & Rilis 🟡 (uji perangkat)
- Uji multi-jaringan (Wi-Fi/seluler/buruk/airplane), multi-perangkat bila memungkinkan.
- Uji konsumsi baterai saat sesi.
- Integration test jalur gagal.
- Perbaikan bug, pengetatan ambang status.
- **Deliverable:** APK rilis bertanda tangan (v1+v2+v3) + panduan pasang.

---

## Risiko teknis (ringkas)
1. **Build Flutter di environment ini** mungkin gagal (toolchain tak ada, arm64-proot). → Mitigasi: Jalur B.
2. **Pengukuran ping non-root** = proxy TCP, bukan ICMP/ping game. → Mitigasi: label jelas + multi-endpoint.
3. **Upload speed** bergantung endpoint publik. → Mitigasi: nonaktifkan bila tak ada, jangan palsukan.
4. **RSSI Wi-Fi** butuh izin lokasi di sebagian versi. → Mitigasi: minta saat dipakai + fallback "tidak tersedia".
5. **Pemasangan APK di HP pengguna** (riwayat: sempat "gagal mengurai paket"). → Mitigasi: tanda tangan v1+v2+v3, minSdk realistis, panduan pasang.
6. **Efek nyata "boost" kecil** pada non-root. → Mitigasi: produk jujur menonjolkan diagnosa+rekomendasi, bukan klaim ajaib.

## Catatan pemasangan (untuk nanti)
APK harus ditandatangani skema **v1+v2+v3** agar lolos parser berbagai OEM, `minSdkVersion` realistis
(mis. 24), dan diuji pasang di perangkat nyata sebelum disebut selesai.
