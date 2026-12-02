# LAGZERO — System Architecture

**Status:** PHASE 0 (usulan, menunggu persetujuan). Belum ada kode fitur.

---

## 1. Keputusan arsitektur (penting — butuh persetujuanmu)

Spec meminta **Flutter + Kotlin + Platform Channels**. Audit PHASE 0 menemukan environment build
**tidak punya** Flutter/Dart/Kotlin/Gradle dan hanya Android SDK platform-23 (lihat
`ANDROID_LIMITATIONS.md §6`). Maka ada **dua jalur**:

### Jalur A — Flutter sesuai spec (ideal, risiko tinggi di sini)
Install Flutter SDK + Android cmdline-tools + platform-34 + Gradle, lalu bangun seperti spec.
- **Plus:** persis permintaan; UI Flutter; Platform Channels ke Kotlin.
- **Minus:** unduhan besar (~2–4 GB), pada arm64-proot Gradle/AGP sering gagal; waktu setup lama;
  belum tentu berhasil build APK di mesin ini.

### Jalur B — Native Android + UI WebView + Native Measurement Bridge (REKOMENDASI)
UI premium dari HTML/CSS/JS (hitam + hijau neon) di dalam `WebView`, dengan **jembatan native
Java/Kotlin** (`@JavascriptInterface`) yang melakukan **semua pengukuran nyata**: ping/jitter/loss
(socket), speed test, baterai/memori/thermal (Android API), deteksi & launch game (`PackageManager`).
Dibangun dengan pipeline manual `aapt → javac → d8 → zipalign → apksigner` yang **terbukti jalan** di sini.
- **Plus:** benar-benar bisa dibangun & dites di environment ini; UI premium cepat; semua angka tetap
  **nyata** karena diukur di lapisan native, bukan di JS; satu APK ringan; izin minimal.
- **Minus:** bukan Flutter/Dart (UI pakai web view, bukan widget Flutter). "Platform Channel" digantikan
  "JS↔Native bridge" yang setara secara fungsi.

> **Rekomendasi:** mulai **Jalur B** agar ada produk nyata yang bisa kamu pasang & buktikan. Bila nanti
> kamu mau versi Flutter murni, kita migrasikan UI-nya; lapisan pengukuran native bisa dipakai ulang.
> **Semua requirement fungsional & aturan kejujuran terpenuhi di kedua jalur.**

Dokumen di bawah menjelaskan desain yang **netral jalur** sebisa mungkin, dengan catatan khusus Jalur B.

---

## 2. Lapisan

```
┌──────────────────────────────────────────────┐
│ UI LAYER                                       │
│  Flutter widgets (Jalur A)                     │
│  atau HTML/CSS/JS dalam WebView (Jalur B)      │
│  → Splash, Dashboard, Analyzer, Boost,         │
│    Device, Launcher, Session, Settings         │
└───────────────┬──────────────────────────────┘
                │  Platform Channel (A) / JS Bridge (B)
┌───────────────▼──────────────────────────────┐
│ NATIVE CORE (Java/Kotlin) — sumber kebenaran  │
│  • NetworkProbe   (ping, jitter, loss, speed) │
│  • ConnInfo       (tipe jaringan, RSSI)       │
│  • DeviceMonitor  (baterai, memori, thermal)  │
│  • GameRegistry   (deteksi & launch game)     │
│  • BoostEngine    (diagnosa + aksi sah + verif)│
│  • SessionTracker (durasi, sampling sesi)     │
└───────────────┬──────────────────────────────┘
                │
┌───────────────▼──────────────────────────────┐
│ STORAGE: SQLite / penyimpanan lokal ringan     │
│  tabel: test_history, sessions, favorites,     │
│         settings                               │
└──────────────────────────────────────────────┘
```

**Aturan arsitektur:** angka pengukuran **hanya** dihasilkan di NATIVE CORE. UI tidak pernah
mengarang/menginterpolasi angka. UI hanya menampilkan apa yang dikirim core + label sumbernya.

---

## 3. Modul inti & kontrak

### NetworkProbe
- `ping(host, port, count, timeoutMs) → {samples[], min, avg, max, jitter, loss}`
  - Metode: TCP connect-time (`Socket.connect` ke `host:443`) diulang `count` kali; `loss` = gagal/total.
  - Jitter = stdev(samples sukses). Semua waktu dari `System.nanoTime()`.
- `multiPing(endpoints[]) → per-endpoint result` (mis. Cloudflare 1.1.1.1, Google 8.8.8.8, +1 regional).
- `downloadSpeed(url, maxBytes, maxMs) → Mbps` (unduh berkas uji, hitung byte/detik).
- `uploadSpeed(url, bytes) → Mbps` (opsional; nonaktif bila endpoint tak tersedia).
- Semua hasil menyertakan `source: "endpoint-uji"` — **tidak pernah** diklaim sebagai ping server game.

### ConnInfo
- `type → wifi | cellular | none`, `wifiRssi/linkSpeed` (bila izin ada), `cellularType (4g/5g)`.
- Pantau perpindahan jaringan via `ConnectivityManager.NetworkCallback`.

### DeviceMonitor
- `battery → {level, charging, temperatureC, health}` dari `ACTION_BATTERY_CHANGED`.
- `memory → {availMb, totalMb, lowMemory}` dari `ActivityManager.MemoryInfo`.
- `thermal → status` dari `PowerManager.getCurrentThermalStatus()` (API 29+, else "tidak tersedia").
- `device → {model, androidVersion, cpuCores}`.

### GameRegistry
- `installedGames()` = paket yang cocok daftar id dikenal (PUBG/ML/FF/Roblox/CODM/Genshin) ∪
  app berkategori `CATEGORY_GAME`. Deklarasi `<queries>` eksplisit di manifest.
- `launch(pkg)` via `getLaunchIntentForPackage`. `favorites` tersimpan lokal.

### BoostEngine (Smart Boost)
Alur: `measureBefore()` → `diagnose()` → `applySafeActions()` → `measureAfter()` → `report(before, after, actions, honestVerdict)`.
- `applySafeActions()` hanya: WifiLock HIGH_PERF, (opsional) minta ignore-battery-opt, GC proses sendiri,
  dan **daftar rekomendasi** untuk pengguna. Tidak ada aksi palsu.
- `honestVerdict`: bila `after ≈ before`, teks jujur: "jaringan/server membatasi; tidak ada perbaikan terukur".

### SessionTracker
- Mulai saat buka game dari launcher; sampling ping ringan tiap N detik (hemat baterai);
  catat kejadian buruk (loss spike, perpindahan jaringan); ringkasan di akhir.

---

## 4. Ambang status (ditetapkan, dapat dikalibrasi)

Berbasis **ping uji (avg), jitter, loss** — bukan hanya satu angka:

| Status | Ping avg | Jitter | Loss |
|---|---|---|---|
| **Excellent** | < 30 ms | < 10 ms | 0% |
| **Good** | 30–60 ms | 10–20 ms | ≤ 1% |
| **Unstable** | 60–120 ms **atau** jitter 20–50 ms | — | ≤ 3% |
| **Poor** | > 120 ms **atau** loss > 3% | — | — |

Status diambil dari **kondisi terburuk** di antara ketiganya. Selalu ditampilkan **dengan teks**
(mis. "Unstable — jitter tinggi"), tidak hanya warna. Catatan: < 20 ms hanya muncul bila benar terukur.

---

## 5. Data & penyimpanan
SQLite ringan (Jalur A: `sqflite`; Jalur B: `android.database.sqlite` via bridge, atau penyimpanan
file JSON ringan). Tabel: `test_history(ts, type, avg, jitter, loss, down, up, status)`,
`sessions(ts_start, ts_end, game, avg, min, max, events)`, `favorites(pkg, label)`, `settings(k, v)`.

## 6. Pengujian
- **Unit test:** perhitungan jitter/loss/status dari deret sampel sintetis; parser hasil; ambang status.
- **Integration test:** NetworkProbe terhadap endpoint nyata (jaringan tersedia) & jalur gagal (airplane mode).
- Pisahkan logika murni (dapat dites tanpa perangkat) dari panggilan Android.

## 7. Keamanan
Izin minimal (lihat Limitations §5). Tanpa root/Accessibility. Tanpa backend; semua lokal.
Tidak mengakses data app lain. Tidak ada API tersembunyi.
