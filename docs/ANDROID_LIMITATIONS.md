# LAGZERO — Keterbatasan Android (Honest Capability Map)

Dokumen ini adalah **jaminan kejujuran** produk. Ia memisahkan apa yang **benar-benar bisa**
dilakukan aplikasi Android **non-root** dari apa yang **tidak bisa** (dan karenanya tidak akan diklaim).

Legenda: ✅ bisa & akan dipakai · ⚠️ bisa sebagian/bergantung perangkat · ❌ tidak bisa tanpa root/ToS-aman.

---

## 1. Jaringan

| Kemampuan | Status | Cara sah | Catatan jujur |
|---|---|---|---|
| Ukur latensi ke endpoint uji | ✅ | TCP connect-time berulang ke `host:443` (mis. 1.1.1.1, 8.8.8.8) | Ini **ping ke endpoint uji**, bukan ke server game. Diberi label jelas. |
| ICMP ping murni | ⚠️ | `InetAddress.isReachable()` | Di banyak perangkat butuh ICMP yang bisa diblokir; fallback ke TCP. Tidak diandalkan sendirian. |
| Jitter | ✅ | Standar deviasi dari deret latensi | Nyata, dari sampel yang sama. |
| Packet loss | ⚠️ | Rasio percobaan gagal/timeout dari N percobaan | Ini **loss pada probe uji**, bukan loss di dalam game. Dilabeli demikian. |
| Download speed | ✅ | Unduh berkas uji berukuran diketahui, ukur byte/detik | Pilih endpoint publik yang mengizinkan; tampilkan sumbernya. |
| Upload speed | ⚠️ | POST data ke endpoint yang menerima upload uji | Bergantung ketersediaan endpoint; bila tak ada, fitur dinonaktifkan (bukan dipalsukan). |
| Ping ke server game | ❌/⚠️ | — | Umumnya **tidak diketahui alamat server** & memprobe bisa melanggar ToS. Tidak diklaim. |
| Ping yang tampil di dalam game | ❌ | — | Aplikasi lain tidak membagikan angka ini. Tidak diklaim sama dengan hasil uji. |
| Mengubah routing operator / memperbaiki BTS / server | ❌ | — | Mustahil dari aplikasi. Tidak akan ada klaim ini. |
| Memaksa pindah Wi-Fi↔seluler | ❌ | — | Android modern (10+) tidak izinkan app mematikan/menyalakan data/Wi-Fi. Hanya **rekomendasi** + buka Settings. |
| Deteksi jenis & kualitas koneksi | ✅ | `ConnectivityManager` + `NetworkCapabilities` (+ `WifiManager.rssi` untuk kekuatan Wi-Fi) | RSSI butuh izin lokasi di sebagian versi; bila ditolak, tampilkan "tidak tersedia". |

## 2. Perangkat (Device Monitor)

| Kemampuan | Status | Cara sah | Catatan |
|---|---|---|---|
| Suhu baterai | ✅ | `Intent.ACTION_BATTERY_CHANGED` → `EXTRA_TEMPERATURE` | Suhu **baterai**, bukan CPU. Dilabeli jelas. |
| Level & status pengisian baterai | ✅ | `BatteryManager` | — |
| Kondisi/health baterai | ⚠️ | `EXTRA_HEALTH` | Nilai kasar (good/overheat/dll), bergantung OEM. |
| Memori tersedia & total | ✅ | `ActivityManager.MemoryInfo` (`availMem`, `totalMem`, `lowMemory`) | Ini memori sistem tersedia, bukan rincian per-app lain. |
| Penggunaan RAM aplikasi lain | ❌ | — | Tidak diizinkan. Tidak diklaim. |
| Suhu CPU | ❌/⚠️ | — | Hampir semua perangkat non-root tidak mengekspos ini. Bila benar-benar ada sensor publik → ⚠️; default: tidak ditampilkan. |
| Info perangkat (model, Android, inti CPU) | ✅ | `Build`, `Runtime.availableProcessors()` | `deviceMemory` detail terbatas. |
| Peringatan panas | ✅ | Ambang dari suhu baterai + `PowerManager.getCurrentThermalStatus()` (API 29+) | Thermal status resmi bila tersedia. |

## 3. "Optimasi" yang benar-benar tersedia (Smart Boost)

Aplikasi non-root **tidak bisa** "mempercepat" jaringan atau RAM secara ajaib. Yang **nyata & sah**:

| Tindakan | Status | Efek nyata |
|---|---|---|
| `WifiManager.WifiLock` (HIGH_PERF) selama sesi | ✅ | Mencegah Wi-Fi tidur/turun daya saat bermain. Efek kecil tapi nyata. |
| Minta pengecualian dari Battery Optimization (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) | ⚠️ | Mengurangi throttling background untuk LAGZERO sendiri (demi pemantauan sesi). |
| `PerformanceHint` / `Game Mode` API (Android 12+/13+) | ⚠️ | Beri sinyal "mode performa" ke sistem bila didukung OEM. |
| Bersihkan cache LAGZERO sendiri + `System.gc()` | ✅ | Hanya proses sendiri. Jujur: dampak ke game minimal. |
| Rekomendasi tindakan ke pengguna (tutup app background, dekat router, ganti jaringan) | ✅ | Pengguna yang bertindak; aplikasi mengukur ulang untuk verifikasi. |
| "Menutup paksa app lain" | ❌ | `killBackgroundProcesses` sudah tidak efektif sejak Android 8; tidak dipakai sebagai klaim. |

**Kesimpulan Smart Boost yang jujur:** diagnosa → terapkan tindakan nyata yang kecil + pandu pengguna →
**ukur ulang** → tampilkan selisih sebenarnya. Bila selisih ~0, aplikasi menyatakannya, bukan memalsukan.

## 4. Game Launcher
✅ Deteksi game terpasang via `PackageManager` (daftar package id dikenal + kategori `ApplicationInfo.CATEGORY_GAME`).
✅ Buka game via `getLaunchIntentForPackage`. ✅ Favorit lokal.
❌ Membaca/mengubah file internal game. ⚠️ `QUERY_ALL_PACKAGES` dibatasi Play Policy → pakai `<queries>` eksplisit untuk game yang didukung + kategori game.

## 5. Izin yang akan diminta (seminimal mungkin)
- `INTERNET`, `ACCESS_NETWORK_STATE` — wajib untuk pengujian jaringan.
- `ACCESS_WIFI_STATE` — tipe/kekuatan Wi-Fi.
- (Opsional, saat dipakai) `ACCESS_FINE_LOCATION` — hanya bila pengguna ingin kekuatan sinyal Wi-Fi detail; dengan penjelasan.
- **Tidak** meminta: kontak, penyimpanan luas, kamera, mikrofon, SMS, Accessibility, root.

## 6. Keterbatasan LINGKUNGAN BUILD (bukan keterbatasan Android)
> Ditemukan saat audit PHASE 0 — memengaruhi pilihan arsitektur. Lihat `SYSTEM_ARCHITECTURE.md`.

- **Flutter, Dart, Kotlin compiler, Gradle, adb: tidak terpasang** di environment ini (Termux→proot Ubuntu, arm64).
- Android SDK yang ada **hanya platform-23** + build-tools minimal (`debian`); **tidak ada** platform-34,
  cmdline-tools, NDK, atau Google Maven. Build Flutter/Gradle standar **tidak bisa jalan** tanpa unduhan besar
  yang pada arm64-proot sering gagal.
- Yang **terbukti bisa**: pipeline manual `aapt → javac → dx/d8 → zipalign → apksigner` (sudah dipakai sukses untuk proyek lain di mesin ini).
- Implikasi: membangun **Flutter persis seperti spec** berisiko tinggi/tidak layak di sini. Alternatif yang
  layak & tetap memenuhi semua requirement fungsional diajukan di `SYSTEM_ARCHITECTURE.md` untuk persetujuanmu.
