# LAGZERO — Gaming Performance Booster

**Play Smooth. Play Better.**

Aplikasi Android untuk gamer yang mengukur kondisi jaringan dan HP secara nyata — tanpa angka palsu.

- **Network test**: ping, jitter, packet loss (TCP connect) dan kecepatan download/upload.
- **Device monitor**: suhu & level baterai, RAM, status thermal, frekuensi CPU.
- **Smart Boost**: hanya yang benar-benar bisa dilakukan aplikasi biasa (Wi-Fi high-performance lock, wake lock, pintasan ke pengaturan DND/Data Saver/Baterai), dengan pengukuran sebelum & sesudah — termasuk kalau hasilnya nol.
- **Game launcher & gaming session**.

Tanpa root, tanpa VPN, tanpa Accessibility.

## Arsitektur
Native Android (Java) + UI WebView (`app/assets/www`) yang disajikan dari `https://lagzero.local/`, dengan bridge JavaScript `LagNative` untuk semua pengukuran asli.

Dokumentasi lengkap ada di [`docs/`](docs/).

## Build
Tanpa Gradle — pipeline manual `aapt → javac → dx → zipalign → apksigner`:

```bash
cd app && ./build.sh   # → app/dist/LAGZERO-<versi>.apk
```

Butuh: OpenJDK, `aapt`, `dx`/`d8`, `zipalign`, `apksigner`, dan Android SDK platform 23.

## Demo
UI aslinya bisa dicoba di [rafli-mus.github.io](https://rafli-mus.github.io/) (angkanya disimulasikan di browser).
