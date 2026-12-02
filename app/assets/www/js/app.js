/* LAGZERO — UI shell.
   PHASE 1: Foundation. PHASE 2: Network Engine (ping/jitter/loss/speed nyata via bridge native).
   Angka yang belum diukur tampil "—" dengan penanda PHASE — tidak pernah data palsu. */
(function () {
  'use strict';

  // ---------- Bridge native ----------
  const N = window.LagNative || null;
  function sync(fn) { try { if (N && typeof N[fn] === 'function') return JSON.parse(N[fn]() || 'null'); } catch (e) {} return null; }
  function syncRaw(fn) { try { return N && N[fn] ? N[fn]() : null; } catch (e) { return null; } }

  const PENDING = {}; let RID = 0;
  window.__lzResolve = (id, res) => { const p = PENDING[id]; if (p) { delete PENDING[id]; p(res); } };
  function nativeAsync(method, params) {
    return new Promise((resolve, reject) => {
      if (!N || !N.call) { reject(new Error('bridge-absent')); return; }
      const id = 'r' + (++RID); PENDING[id] = resolve;
      setTimeout(() => { if (PENDING[id]) { delete PENDING[id]; reject(new Error('timeout')); } }, 40000);
      try { N.call(method, JSON.stringify(Object.assign({ id: id }, params || {}))); }
      catch (e) { delete PENDING[id]; reject(e); }
    });
  }

  const CAP = sync('capabilities') || { device: !!N };
  const DEVICE = sync('deviceInfo');

  // ---------- state ----------
  let lastNet = null;     // hasil tes jaringan terakhir
  let testing = false;    // sedang mengukur
  let updateInfo = null;  // hasil cek update
  let updating = false;   // sedang mengunduh update
  let devStatus = null;   // PHASE 3: status perangkat real-time
  let boostInfo = null;   // PHASE 4: hasil boost terakhir
  let boosting = false;   // PHASE 4: sedang boost
  let gamesData = null;   // PHASE 5: daftar game
  let activeSession = (window.Store && Store.get('activeSession')) || null; // PHASE 5
  let sessTimer = null;   // interval penghitung durasi sesi
  let pregame = null;     // {pkg,label} game yang akan dimainkan (Pre-Game Check)
  let pregameResult = null; // {net, dev}
  let pregameChecking = false;
  const UPDATE_URL = 'http://localhost:8080';

  // ---------- bridge sinkron dgn argumen ----------
  function callArg(fn, arg) { try { return (N && typeof N[fn] === 'function') ? N[fn](arg) : null; } catch (e) { return null; } }
  function pollDevice() { if (!N) return null; const d = sync('deviceStatus'); if (d) devStatus = d; return devStatus; }

  // ---------- Game saya (bebas tambah game apa pun) ----------
  const ICONS = {};              // cache pkg → data URI ikon asli
  let myGames = (window.Store && Store.get('myGames')) || null;
  let appsCache = null;          // daftar semua app terpasang (untuk picker)
  function gameIcon(pkg) {
    if (ICONS[pkg] !== undefined) return ICONS[pkg];
    let u = ''; try { u = callArg('appIcon', pkg) || ''; } catch (e) {}
    ICONS[pkg] = u || null; return ICONS[pkg];
  }
  function ensureMyGames() {
    if (myGames) return myGames;
    let seeded = [];
    const g = sync('games');     // seed sekali dari daftar populer yang terpasang
    if (g && g.games) seeded = g.games.filter((x) => x.installed).map((x) => ({ pkg: x.pkg, label: x.label }));
    myGames = seeded;
    if (window.Store) Store.set('myGames', myGames);
    return myGames;
  }
  function addGame(pkg, label) {
    ensureMyGames();
    if (myGames.some((x) => x.pkg === pkg)) return;
    myGames.push({ pkg: pkg, label: label || pkg });
    if (window.Store) Store.set('myGames', myGames);
  }
  function removeGame(pkg) {
    ensureMyGames();
    myGames = myGames.filter((x) => x.pkg !== pkg);
    if (window.Store) Store.set('myGames', myGames);
  }
  const CONN_LABEL = { wifi: 'WiFi', cellular: 'Paket data', other: 'Koneksi lain', none: 'Tak ada koneksi', unknown: '—' };

  // ---------- util ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild; };
  function toast(msg) {
    const t = el(`<div>${msg}</div>`);
    Object.assign(t.style, { position: 'fixed', left: '50%', bottom: '100px', transform: 'translateX(-50%)',
      background: '#111c17', color: '#E8F0EC', border: '1px solid rgba(0,230,118,.25)', padding: '11px 16px',
      borderRadius: '12px', fontSize: '13px', zIndex: 60, maxWidth: '86%', textAlign: 'center', boxShadow: '0 8px 30px rgba(0,0,0,.5)' });
    document.body.appendChild(t); setTimeout(() => t.remove(), 3000);
  }
  const PHASE = (n) => `<span class="phase-tag">PHASE ${n}</span>`;
  const infoSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>';
  const honestNote = (t) => `<details class="note"><summary>${infoSvg}<span>Catatan jujur</span><em>ketuk</em></summary><div class="note-body">${t}</div></details>`;
  const fmt = (v, dash) => (v === null || v === undefined || v === '' || Number.isNaN(v)) ? (dash || '—') : v;
  const metric = (k, v, unit) => `<div class="metric"><div class="v">${v}${unit ? ` <small>${unit}</small>` : ''}</div><div class="k">${k}</div></div>`;
  function fmtBytes(n) {
    if (n == null || Number.isNaN(n)) return '—';
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return Math.round(n / 1048576) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }
  const THERMAL = ['Normal', 'Ringan', 'Sedang', 'Berat', 'Kritis', 'Darurat', 'Shutdown'];
  function thermalLabel(t) { return (t == null) ? null : (THERMAL[t] || ('status ' + t)); }
  function fmtDur(ms) {
    const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + 'j ' : '') + (m || h ? m + 'm ' : '') + ss + 'd';
  }

  // ---------- status ----------
  function worst(p, j, l) {
    if (l > 3) return 'packet loss tinggi (' + l + '%)';
    if (p >= 120) return 'ping tinggi (' + Math.round(p) + ' ms)';
    if (j >= 50) return 'jitter sangat tinggi (' + Math.round(j) + ' ms)';
    if (j >= 20) return 'jitter tinggi (' + Math.round(j) + ' ms)';
    if (p >= 60) return 'ping agak tinggi (' + Math.round(p) + ' ms)';
    if (l > 1) return 'ada sedikit packet loss (' + l + '%)';
    return 'kondisi baik';
  }
  function statusOf(r) {
    if (!r) return { cls: 's-idle', word: 'Belum diuji', desc: 'Tekan TEST NETWORK untuk mengukur koneksimu.' };
    if (!r.ok) return { cls: 's-poor', word: 'Tidak ada koneksi', desc: 'Tidak bisa menjangkau endpoint uji. Periksa internetmu.' };
    const p = r.ping, j = r.jitter, l = r.loss;
    if (p < 30 && j < 10 && l === 0) return { cls: 's-ex', word: 'Excellent', desc: 'Koneksi sangat stabil — mantap buat ranked.' };
    if (p < 60 && j < 20 && l <= 1) return { cls: 's-good', word: 'Good', desc: 'Koneksi bagus untuk mayoritas game.' };
    if (p < 120 && j < 50 && l <= 3) return { cls: 's-un', word: 'Unstable', desc: 'Bisa muncul lag sesekali — ' + worst(p, j, l) + '.' };
    return { cls: 's-poor', word: 'Poor', desc: 'Rawan lag berat — ' + worst(p, j, l) + '.' };
  }
  function stabilityScore(r) {
    if (!r || !r.ok) return null;
    return Math.max(0, Math.min(100, Math.round(100 - (r.jitter * 1.6 + r.loss * 14))));
  }

  // ---------- Pages ----------
  const PAGES = {
    dashboard() {
      const st = statusOf(lastNet);
      const ds = pollDevice() || {};
      const ok = lastNet && lastNet.ok;
      const p = ok ? Math.round(lastNet.ping) : '—';
      const j = ok ? Math.round(lastNet.jitter) : '—';
      const l = lastNet ? (lastNet.loss != null ? lastNet.loss : '—') : '—';
      const dl = lastNet && lastNet.download != null ? lastNet.download : null;
      const ss = stabilityScore(lastNet);
      const ringP = testing ? 0 : (ok && ss != null ? ss : 0);
      return `
        <div class="hero ${st.cls} ${testing ? 'is-testing' : ''}">
          <div class="gauge" style="--p:${ringP}">
            <div class="gauge-core">
              <div class="gauge-num">${testing ? '<span class="pulse">•••</span>' : p}</div>
              <div class="gauge-unit">ms · ping uji</div>
            </div>
          </div>
          <div class="hero-meta">
            <div class="status-word"><span class="dot"></span>${testing ? 'Mengukur…' : st.word}</div>
            <div class="status-desc">${testing ? 'Mengukur ping, jitter & packet loss…' : st.desc}</div>
            ${ok && !testing ? `<div class="hero-chip">Stabilitas ${ss}/100</div>` : ''}
          </div>
        </div>
        <div class="metrics">
          ${metric('Ping', testing ? '…' : p, 'ms')}
          ${metric('Jitter', testing ? '…' : j, 'ms')}
          ${metric('Packet loss', testing ? '…' : l, '%')}
        </div>
        <div class="card">
          <div class="lrow"><div class="k">Download</div><div class="val">${fmt(dl)} ${dl != null ? '<small class="muted">Mbps</small>' : ''}</div></div>
          <div class="lrow"><div class="k">Endpoint terbaik</div><div class="val">${ok ? lastNet.bestHost : '—'}</div></div>
          <div class="lrow"><div class="k">Suhu baterai</div><div class="val ${ds.batteryTemp != null && ds.batteryTemp >= 40 ? 's-poor' : ''}">${ds.batteryTemp != null ? ds.batteryTemp + ' <small class="muted">°C</small>' : '—'}</div></div>
        </div>
        <div class="btns">
          <button class="btn btn-primary" data-act="boost" ${testing ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" fill="currentColor"/></svg>AUTO BOOST</button>
          <div class="btn-split">
            <button class="btn btn-ghost" data-act="test" ${testing ? 'disabled' : ''}>${testing ? 'Mengukur…' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3 8 4-16 3 8h4"/></svg>Tes jaringan'}</button>
            <button class="btn btn-ghost" data-act="play" ${testing ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>Main</button>
          </div>
        </div>
        ${honestNote('Ping di sini = hasil ukur ke <b>endpoint uji</b> (1.1.1.1 / 8.8.8.8), <b>bukan</b> ping server game & bukan angka in-game. Ini cerminan kualitas koneksimu.')}
      `;
    },

    analyzer() {
      const r = lastNet;
      const p = r && r.ok ? Math.round(r.ping) : '—';
      const j = r && r.ok ? Math.round(r.jitter) : '—';
      const l = r ? (r.loss != null ? r.loss : '—') : '—';
      const dl = r && r.download != null ? r.download : '—';
      const ul = r && r.upload != null ? r.upload : '—';
      const ss = stabilityScore(r);
      const eps = (r && r.endpoints) ? r.endpoints.map((e) => `
        <div class="lrow"><div class="k">${e.host}</div>
          <div class="val">${e.ok ? Math.round(e.avg) + ' <small class="muted">ms</small> · jitter ' + Math.round(e.jitter) + ' · loss ' + e.loss + '%' : '<span class="s-poor">gagal</span>'}</div>
        </div>`).join('') : '';
      const hist = (window.Store ? Store.get('testHistory') : []) || [];
      const histRows = hist.slice(0, 6).map((h) => `
        <div class="lrow"><div class="k">${new Date(h.ts).toLocaleString('id', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          <div class="val">${h.ping != null ? Math.round(h.ping) + ' ms' : '—'} <span class="tiny muted">· ${h.status || ''}</span></div></div>`).join('');

      return `
        <div class="page-h">Network Analyzer</div>
        <p class="page-sub">Ukur kualitas koneksimu secara nyata.</p>
        <div class="metrics">
          ${metric('Ping', testing ? '…' : p, 'ms')}${metric('Jitter', testing ? '…' : j, 'ms')}${metric('Loss', testing ? '…' : l, '%')}
        </div>
        <div class="metrics" style="margin-top:10px">
          ${metric('Download', testing ? '…' : dl, 'Mbps')}${metric('Upload', testing ? '…' : ul, 'Mbps')}${metric('Stabil', testing ? '…' : fmt(ss), '/100')}
        </div>
        <div class="btns"><button class="btn btn-primary" data-act="test" ${testing ? 'disabled' : ''}>${testing ? 'Mengukur…' : 'Mulai tes'}</button></div>
        ${eps ? `<div class="card"><div class="tiny muted" style="margin-bottom:6px">Per endpoint uji</div>${eps}</div>` : ''}
        ${histRows ? `<div class="card"><div class="tiny muted" style="margin-bottom:6px">Riwayat</div>${histRows}</div>` : ''}
        ${honestNote('Ping = waktu <b>TCP connect</b> ke beberapa endpoint uji; jitter = variasinya; loss = persentase percobaan gagal. Download/upload diukur ke endpoint uji Cloudflare. Semua berlabel endpoint uji, bukan server game.')}
      `;
    },

    boost() {
      const b = boostInfo;
      let result = '';
      if (b && b.before && b.after) {
        const be = b.before, af = b.after;
        const pd = b.pingDelta, jd = b.jitterDelta;
        let verdict;
        if (!be.ok || !af.ok) verdict = 'Pengukuran before/after tidak lengkap (koneksi sempat terputus). Coba lagi.';
        else if (pd > 2) verdict = `Ping membaik <b>${pd} ms</b> setelah boost.`;
        else if (pd < -2) verdict = `Ping justru naik ${Math.abs(pd)} ms — variasi jaringan biasa, bukan karena boost. Tidak kami sembunyikan.`;
        else verdict = 'Tidak ada perubahan ping yang berarti. Jujur: pada jaringanmu saat ini, boost lokal tak menambah/mengurangi latensi ke endpoint uji. Manfaat utamanya menjaga stabilitas (Wi-Fi/CPU tak turun daya) selama main.';
        result = `
          <div class="card">
            <div class="tiny muted" style="margin-bottom:6px">Hasil terukur</div>
            <div class="metrics">
              ${metric('Ping sebelum', be.ok ? Math.round(be.ping) : '—', 'ms')}
              ${metric('Ping sesudah', af.ok ? Math.round(af.ping) : '—', 'ms')}
              ${metric('Selisih', pd != null ? (pd > 0 ? '−' + pd : (pd < 0 ? '+' + Math.abs(pd) : '0')) : '—', 'ms')}
            </div>
            <div class="tiny" style="margin-top:10px;line-height:1.6">${verdict}</div>
          </div>
          <div class="card">
            <div class="tiny muted" style="margin-bottom:6px">Tindakan yang benar-benar dijalankan</div>
            ${(b.actions || []).map((a) => `<div class="lrow"><div class="k" style="font-size:13px">${a}</div></div>`).join('')}
          </div>`;
      }
      return `
        <div class="page-h">Smart Boost</div>
        <p class="page-sub">Diagnosa jujur + tindakan yang benar-benar diizinkan Android.</p>
        <div class="card"><div class="lrow" style="border:0;padding:0"><div class="ico-wrap">${infoSvg}</div><div><b>Yang AUTO BOOST lakukan</b><div class="tiny muted">Ukur ping sebelum → tahan Wi-Fi performa tinggi + CPU WakeLock + lepas memori app → ukur sesudah → tampilkan selisih nyata (termasuk bila nol).</div></div></div></div>
        <div class="btns"><button class="btn btn-primary" data-act="boost-run" ${boosting ? 'disabled' : ''}>${boosting ? 'Mengukur & menerapkan…' : (b ? 'Boost lagi' : 'AUTO BOOST')}</button></div>
        ${result}
        <div class="card">
          <div class="tiny muted" style="margin-bottom:8px">Tindakan manual (buka pengaturan Android)</div>
          <div class="chips">
            <button class="chip" data-act="setting" data-set="dnd">Jangan Ganggu</button>
            <button class="chip" data-act="setting" data-set="datasaver">Penghemat Data</button>
            <button class="chip" data-act="setting" data-set="battery">Optimasi Baterai</button>
            <button class="chip" data-act="setting" data-set="wifi">Wi-Fi</button>
          </div>
        </div>
        <div class="btns"><button class="btn btn-ghost" data-nav="conn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14 0M8.5 16.5a6 6 0 0 1 7 0M2 8.82a15 15 0 0 1 20 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>Panduan Koneksi (WiFi / Data)</button></div>
        ${honestNote('Aplikasi non-root tidak bisa mempercepat jaringan secara ajaib, tidak bisa menutup aplikasi lain, dan tidak mengubah rute ke server game. Yang nyata: menahan Wi-Fi/CPU agar tak turun daya saat main + mengarahkanmu ke pengaturan yang tepat. Bila hasil ukur tak membaik, LAGZERO mengatakannya apa adanya.')}
      `;
    },

    device() {
      const d = DEVICE || {}; const dev = CAP.device && DEVICE;
      const s = pollDevice() || {};
      const warns = [];
      if (s.batteryTemp != null && s.batteryTemp >= 40) warns.push('Baterai panas (' + s.batteryTemp + ' °C) — performa bisa diturunkan sistem (throttle). Istirahatkan HP / lepas casing.');
      if (s.thermal != null && s.thermal >= 2) warns.push('Status termal: ' + thermalLabel(s.thermal) + ' — sistem mulai membatasi performa.');
      if (s.memLow) warns.push('Memori rendah — tutup sebagian aplikasi latar sebelum main.');
      const tempCls = s.batteryTemp != null && s.batteryTemp >= 40 ? 's-poor' : (s.batteryTemp != null && s.batteryTemp >= 38 ? 's-un' : '');
      const thermCls = s.thermal != null && s.thermal >= 3 ? 's-poor' : (s.thermal != null && s.thermal >= 2 ? 's-un' : '');
      return `
        <div class="page-h">Device Monitor</div>
        <p class="page-sub">Data real-time dari Android API resmi, sesuai dukungan perangkat.</p>
        ${warns.map((w) => `<div class="note" style="border-color:rgba(255,90,90,.3)">${infoSvg}<div>${w}</div></div>`).join('')}
        <div class="card">
          <div class="lrow"><div class="k">Perangkat</div><div class="val">${dev ? (d.model || '—') : '—'}</div></div>
          <div class="lrow"><div class="k">Android</div><div class="val">${dev ? (d.android || '—') + (d.sdk ? ' (API ' + d.sdk + ')' : '') : '—'}</div></div>
          <div class="lrow"><div class="k">Inti CPU</div><div class="val">${dev ? (d.cpuCores || '—') : '—'}${s.cpuFreqMhz != null ? ' <small class="muted">· ' + s.cpuFreqMhz + ' MHz</small>' : ''}</div></div>
        </div>
        <div class="card">
          <div class="tiny muted" style="margin-bottom:6px">Baterai</div>
          <div class="lrow"><div class="k">Suhu baterai</div><div class="val ${tempCls}">${s.batteryTemp != null ? s.batteryTemp + ' <small class="muted">°C</small>' : '—'}</div></div>
          <div class="lrow"><div class="k">Level</div><div class="val">${s.batteryPct != null ? s.batteryPct + '%' : '—'}${s.charging ? ' <small class="muted">· mengisi</small>' : ''}</div></div>
          <div class="lrow"><div class="k">Status termal</div><div class="val ${thermCls}">${thermalLabel(s.thermal) || '<span class="muted">tak didukung perangkat</span>'}</div></div>
        </div>
        <div class="card">
          <div class="tiny muted" style="margin-bottom:6px">Memori (RAM perangkat)</div>
          <div class="lrow"><div class="k">Terpakai</div><div class="val ${s.memUsedPct != null && s.memUsedPct >= 85 ? 's-un' : ''}">${s.memUsedPct != null ? s.memUsedPct + '%' : '—'}</div></div>
          <div class="lrow"><div class="k">Tersedia</div><div class="val">${fmtBytes(s.memAvail)}</div></div>
          <div class="lrow"><div class="k">Total</div><div class="val">${fmtBytes(s.memTotal)}</div></div>
        </div>
        <div class="btns"><button class="btn btn-ghost" data-act="refresh-device">Segarkan</button></div>
        ${honestNote('Suhu yang dibaca adalah suhu <b>baterai</b> (bukan CPU langsung). <b>Memori aplikasi lain tak dapat dibaca</b> tanpa root — yang tampil adalah total/tersedia RAM perangkat. Frekuensi CPU muncul hanya bila sistem mengizinkan pembacaannya.')}
      `;
    },

    games() {
      if (!N) return `<div class="page-h">Game Launcher</div><div class="card"><div class="empty"><div>Deteksi game hanya jalan di aplikasi LAGZERO.</div></div></div>`;
      const list = ensureMyGames();
      const badge = (label) => (label || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
      const ico = (g) => { const u = gameIcon(g.pkg); return u ? `<img class="g-ico g-img" src="${u}" alt="">` : `<div class="g-ico">${badge(g.label)}</div>`; };
      const row = (g) => `
        <div class="lrow game-row">
          ${ico(g)}
          <div class="g-name"><b>${g.label}</b><div class="tiny muted">siap dimainkan</div></div>
          <button class="btn-mini" data-act="precheck" data-pkg="${g.pkg}" data-label="${g.label}">Main</button>
          <button class="g-del" data-act="rmgame" data-pkg="${g.pkg}" aria-label="Hapus">&times;</button>
        </div>`;
      return `
        <div class="page-h">Game Launcher</div>
        <p class="page-sub">${list.length ? list.length + ' game di daftarmu — ketuk “Main” untuk Pre-Game Check.' : 'Daftar game-mu masih kosong. Tambahkan game apa pun dari HP-mu.'}</p>
        ${list.length ? `<div class="card">${list.map(row).join('')}</div>` : `<div class="card"><div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="11" x2="10" y2="11"/><line x1="8" y1="9" x2="8" y2="13"/><line x1="15" y1="12" x2="15.01" y2="12"/><line x1="18" y1="10" x2="18.01" y2="10"/><rect x="2" y="6" width="20" height="12" rx="4"/></svg><div>Belum ada game di daftarmu.</div></div></div>`}
        <div class="btns"><button class="btn btn-ghost" data-nav="addgame"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>Tambah game</button></div>
        ${honestNote('Logo tiap game diambil <b>langsung dari HP-mu</b> (ikon app yang memang terpasang) — bukan logo tiruan. LAGZERO membuka game lewat launch intent resmi Android, tanpa overlay/modifikasi, jadi <b>aman dari deteksi anti-cheat</b> — sama seperti kamu mengetuk ikonnya sendiri.')}
      `;
    },

    addgame() {
      if (!N) return `<div class="page-h">Tambah Game</div><div class="card"><div class="empty"><div>Hanya tersedia di aplikasi LAGZERO.</div></div></div>`;
      if (!appsCache) { const a = sync('installedApps'); appsCache = (a && a.apps) || []; }
      const owned = {}; ensureMyGames().forEach((x) => { owned[x.pkg] = 1; });
      const avail = appsCache.filter((a) => !owned[a.pkg]);
      const badge = (label) => (label || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
      const rows = avail.map((a) => `
        <div class="lrow game-row">
          <div class="g-ico g-ico-dim">${badge(a.label)}</div>
          <div class="g-name"><b>${a.label}</b></div>
          <button class="btn-mini" data-act="addgame-pick" data-pkg="${a.pkg}" data-label="${a.label}">Tambah</button>
        </div>`).join('');
      return `
        <div class="page-h">Tambah Game</div>
        <p class="page-sub">Pilih aplikasi apa pun dari HP-mu — logonya ikut otomatis setelah ditambahkan.</p>
        <div class="card">${rows || '<div class="empty"><div>Semua aplikasi sudah ada di daftarmu.</div></div>'}</div>
        <div class="btns"><button class="btn btn-primary" data-nav="games">Selesai</button></div>
      `;
    },

    conn() {
      const ds = pollDevice() || {};
      const c = ds.conn || 'unknown';
      const tips = c === 'cellular'
        ? [['Kunci jaringan ke 4G/LTE', 'Pengaturan → Jaringan Seluler → Jenis jaringan pilihan → 4G/LTE. Hindari mode “Auto” yang bisa turun ke 3G saat main.'],
           ['Pakai APN bawaan operator', 'Jangan pakai “APN gaming” dari internet — itu tak menurunkan ping dan bisa merusak koneksi. APN default operator sudah optimal.'],
           ['Cari sinyal 4G penuh & stabil', 'Dekat jendela/ruang terbuka. Sinyal penuh ≠ internet cepat — yang penting bar 4G stabil, tidak kedip.'],
           ['Matikan WiFi saat pakai data', 'Supaya HP tidak bolak-balik pindah antara WiFi lemah dan data.']]
        : c === 'wifi'
        ? [['Pakai band 5GHz bila ada', 'Pilih SSID berakhiran “-5G”. Lebih kencang & minim gangguan dibanding 2.4GHz untuk jarak dekat.'],
           ['Dekat ke router', 'Tembok tebal & jarak jauh menaikkan jitter. Idealnya satu ruangan dengan router.'],
           ['Kurangi perangkat lain', 'Streaming/download di HP/TV lain menyedot bandwidth & bikin lag spike.'],
           ['Aktifkan QoS di router', 'Bila router mendukung, beri prioritas untuk perangkatmu saat main.']]
        : [['Sambungkan ke internet dulu', 'Belum terdeteksi koneksi aktif. Nyalakan WiFi atau paket data.']];
      return `
        <div class="page-h">Panduan Koneksi</div>
        <p class="page-sub">Saran nyata sesuai koneksimu sekarang — tanpa APN/proxy palsu.</p>
        <div class="hero ${c === 'wifi' || c === 'cellular' ? 's-good' : 's-idle'}">
          <div class="pg-badge" style="font-size:22px">${c === 'wifi' ? 'WiFi' : c === 'cellular' ? '4G' : '?'}</div>
          <div class="hero-meta">
            <div class="status-word"><span class="dot"></span>${CONN_LABEL[c] || '—'}</div>
            <div class="status-desc">${c === 'cellular' ? 'Kamu sedang pakai paket data.' : c === 'wifi' ? 'Kamu sedang pakai WiFi.' : 'Koneksi belum terdeteksi.'}</div>
          </div>
        </div>
        <div class="card">${tips.map((t) => `<div class="lrow" style="align-items:flex-start"><div class="ico-wrap" style="margin-top:2px">${infoSvg}</div><div><b style="font-size:14px">${t[0]}</b><div class="tiny muted" style="margin-top:3px;line-height:1.5">${t[1]}</div></div></div>`).join('')}</div>
        ${honestNote('APN & proxy <b>tidak</b> menurunkan ping ke server game — rute dikendalikan jaringan operator, bukan setelan di HP. Saran di sini adalah yang benar-benar berpengaruh pada stabilitas koneksimu.')}
      `;
    },

    session() {
      const hist = ((window.Store && Store.get('sessions')) || []);
      if (activeSession) {
        const held = devStatus; // tak krusial
        return `
          <div class="page-h">Gaming Session</div>
          <p class="page-sub">Sesi berjalan — tetap jalan walau kamu pindah ke game.</p>
          <div class="hero">
            <div class="status-word s-ex"><span class="dot"></span>${activeSession.game}</div>
            <div class="status-desc">Durasi: <span id="elapsed">${fmtDur(Date.now() - activeSession.start)}</span></div>
          </div>
          <div class="card">
            <div class="lrow"><div class="k">Wi-Fi performa tinggi + CPU</div><div class="val s-ex">ditahan ✓</div></div>
            <div class="lrow"><div class="k">Mulai</div><div class="val">${new Date(activeSession.start).toLocaleTimeString('id', { hour: '2-digit', minute: '2-digit' })}</div></div>
          </div>
          <div class="btns">
            <button class="btn btn-primary" data-act="open-game" data-pkg="${activeSession.pkg}">Kembali ke game</button>
            <button class="btn btn-ghost" data-act="end-session">Selesai sesi</button>
          </div>
          ${honestNote('Jujur soal batasan: saat game di depan, LAGZERO di latar <b>tidak</b> bisa mengukur ping terus-menerus (Android membatasi app latar) dan <b>tidak</b> bisa membaca ping in-game. Yang nyata dijaga: Wi-Fi/CPU tak turun daya + durasi sesi dicatat.')}
        `;
      }
      const rows = hist.slice(0, 10).map((s) => `
        <div class="lrow"><div class="k">${s.game}<div class="tiny muted">${new Date(s.start).toLocaleString('id', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div>
          <div class="val">${fmtDur((s.end || s.start) - s.start)}</div></div>`).join('');
      return `
        <div class="page-h">Gaming Session</div>
        <p class="page-sub">Mulai sesi dari Game Launcher. Riwayat sesi tersimpan di bawah.</p>
        ${hist.length
          ? `<div class="card"><div class="tiny muted" style="margin-bottom:6px">Riwayat sesi</div>${rows}</div>`
          : `<div class="card"><div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><div>Belum ada sesi. Buka game dari <b>Game Launcher</b> untuk memulai.</div></div></div>`}
        <div class="btns"><button class="btn btn-ghost" data-nav="games">Ke Game Launcher</button></div>
      `;
    },

    pregame() {
      const g = pregame || {};
      if (!g.pkg) {
        return `<div class="page-h">Pre-Game Check</div><div class="card"><div class="empty"><div>Pilih game dulu di Game Launcher.</div></div></div><div class="btns"><button class="btn btn-ghost" data-nav="games">Ke Game Launcher</button></div>`;
      }
      const net = pregameResult && pregameResult.net;
      const dev = (pregameResult && pregameResult.dev) || {};
      const checking = pregameChecking;

      // Susun daftar pemeriksaan (nyata, dapat ditindak)
      const items = [];
      if (net) {
        const stt = statusOf(net);
        if (!net.ok) items.push({ s: 'bad', t: 'Tidak ada koneksi ke endpoint uji', fix: { set: 'wifi', label: 'Buka Wi-Fi' } });
        else if (stt.cls === 's-ex' || stt.cls === 's-good') items.push({ s: 'ok', t: `Koneksi stabil — ping ${Math.round(net.ping)} ms, loss ${net.loss}%` });
        else if (stt.cls === 's-un') items.push({ s: 'warn', t: `Koneksi kurang stabil — ${worst(net.ping, net.jitter, net.loss)}`, fix: { set: 'wifi', label: 'Ganti Wi-Fi/data' } });
        else items.push({ s: 'bad', t: `Koneksi buruk — ${worst(net.ping, net.jitter, net.loss)}`, fix: { set: 'wifi', label: 'Pindah spot / ganti koneksi' } });
      }
      if (dev.batteryTemp != null) {
        if (dev.batteryTemp >= 40) items.push({ s: 'bad', t: `HP panas (${dev.batteryTemp} °C) — rawan throttle & fps drop. Dinginkan dulu / lepas casing.` });
        else if (dev.batteryTemp >= 38) items.push({ s: 'warn', t: `Suhu agak tinggi (${dev.batteryTemp} °C) — pantau saat main.` });
        else items.push({ s: 'ok', t: `Suhu HP aman (${dev.batteryTemp} °C)` });
      }
      if (dev.thermal != null && dev.thermal >= 2) items.push({ s: 'warn', t: `Status termal: ${thermalLabel(dev.thermal)} — sistem mulai membatasi performa.` });
      if (dev.memUsedPct != null) {
        if (dev.memUsedPct >= 85) items.push({ s: 'warn', t: `RAM hampir penuh (${dev.memUsedPct}%) — tutup aplikasi latar.`, fix: { set: 'apps', label: 'Kelola aplikasi' } });
        else items.push({ s: 'ok', t: `RAM lega (${dev.memUsedPct}% terpakai)` });
      }
      // Saran netral yang tak bisa dideteksi
      items.push({ s: 'tip', t: 'Aktifkan Jangan Ganggu agar notifikasi/telepon tak nyendat koneksi.', fix: { set: 'dnd', label: 'Jangan Ganggu' } });
      items.push({ s: 'tip', t: 'Nyalakan Penghemat Data biar app lain tak curi bandwidth saat main.', fix: { set: 'datasaver', label: 'Penghemat Data' } });

      const bad = items.filter((i) => i.s === 'bad').length;
      const warn = items.filter((i) => i.s === 'warn').length;
      let score, scls, verdict;
      if (checking || !net) { score = '…'; scls = 's-idle'; verdict = 'Memeriksa kesiapan…'; }
      else if (bad > 0) { score = 'Belum siap'; scls = 's-poor'; verdict = 'Ada kendala yang bikin lag. Sebaiknya beresin dulu sebelum main.'; }
      else if (warn > 0) { score = 'Cukup'; scls = 's-un'; verdict = 'Bisa main, tapi ada hal yang berpotensi bikin lag sesekali.'; }
      else { score = 'Siap!'; scls = 's-ex'; verdict = 'Semua aman — Wi-Fi/CPU akan dijaga selama sesi. Selamat main!'; }

      const dotCls = (s) => s === 'ok' ? 's-ex' : s === 'warn' ? 's-un' : s === 'bad' ? 's-poor' : 's-idle';
      const rows = items.map((i) => `
        <div class="check-row">
          <span class="dot ${dotCls(i.s)}"></span>
          <div class="check-t">${i.t}</div>
          ${i.fix ? `<button class="chip chip-fix" data-act="setting" data-set="${i.fix.set}">${i.fix.label}</button>` : ''}
        </div>`).join('');

      return `
        <div class="page-h">Pre-Game Check</div>
        <p class="page-sub">${g.label} — cegah lag sebelum masuk game.</p>
        <div class="hero ${scls}">
          <div class="pg-badge">${checking ? '<span class="pulse">•••</span>' : (bad ? '!' : (warn ? '~' : '✓'))}</div>
          <div class="hero-meta">
            <div class="status-word"><span class="dot"></span>${score}</div>
            <div class="status-desc">${verdict}</div>
          </div>
        </div>
        <div class="card">${rows || '<div class="empty"><div>Memeriksa…</div></div>'}</div>
        <div class="btns">
          <button class="btn btn-primary" data-act="launch" data-pkg="${g.pkg}" data-label="${g.label}" ${checking ? 'disabled' : ''}>${bad && !checking ? 'Tetap main' : 'Mulai main'}</button>
          <button class="btn btn-ghost" data-act="precheck-run" ${checking ? 'disabled' : ''}>${checking ? 'Memeriksa…' : 'Cek ulang'}</button>
        </div>
        ${honestNote('Pre-Game Check mencegah penyebab lag yang ada di sisimu (koneksi tak stabil, HP panas, RAM penuh, gangguan app lain). Yang tak bisa dicegah software — ping server game & sinyal operator — ditampilkan apa adanya, bukan disembunyikan.')}
      `;
    },

    settings() {
      const ver = syncRaw('appVersion') || '1.0.0';
      const canUpd = CAP.update;
      let updBlock;
      if (updating) {
        updBlock = `<button class="btn btn-primary" disabled>Mengunduh update…</button>`;
      } else if (updateInfo && updateInfo.newer) {
        const lv = (updateInfo.latest && updateInfo.latest.versionName) || '';
        updBlock = `<button class="btn btn-primary" data-act="doupdate">Update ke v${lv} sekarang</button>`;
      } else {
        updBlock = `<button class="btn btn-ghost" data-act="checkupdate" ${canUpd ? '' : 'disabled'}>Cek update</button>`;
      }
      const updMsg = updateInfo
        ? (updateInfo.newer
            ? `<div class="tiny" style="color:#00E676;margin-top:8px">Versi baru tersedia: v${updateInfo.latest.versionName}</div>`
            : `<div class="tiny muted" style="margin-top:8px">Kamu sudah pakai versi terbaru (v${ver}).</div>`)
        : '';
      return `
        <div class="page-h">Settings</div>
        <p class="page-sub">LAGZERO v${ver}</p>
        <div class="card">
          <div class="lrow"><div class="k">Versi</div><div class="val">${ver}</div></div>
          <div class="lrow"><div class="k">Akun</div><div class="val">Tanpa akun / login</div></div>
          <div class="lrow"><div class="k">Data</div><div class="val">Tersimpan di HP saja</div></div>
          <div class="lrow"><div class="k">Internet</div><div class="val">Dipakai untuk tes jaringan</div></div>
          <div class="lrow"><div class="k">Izin</div><div class="val tiny" style="text-align:right">Internet, status jaringan, Wi-Fi</div></div>
        </div>
        <div class="card">
          <div class="lrow" style="border:0;padding:0 0 10px"><div class="ico-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/></svg></div><div><b>Pembaruan dalam aplikasi</b><div class="tiny muted">Unduh & pasang versi baru tanpa buka browser (tetap satu tap konfirmasi Android).</div></div></div>
          <div class="btns" style="margin-top:4px">${updBlock}</div>
          ${updMsg}
        </div>
        ${honestNote('LAGZERO bekerja tanpa root, tanpa VPN/proxy palsu, tanpa Accessibility. Semua optimasi dapat dijelaskan. Tidak ada klaim yang tak bisa dibuktikan.')}
        <div class="credit">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12 .5A11.5 11.5 0 0 0 8.4 22.9c.6.1.8-.25.8-.56v-2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.1.1 1.7 1.2 1.7 1.2 1 1.7 2.6 1.2 3.3.9.1-.7.4-1.2.7-1.5-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.3.8 1 .8 2.1v3.1c0 .31.2.66.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>
          Dikembangkan oleh <a href="https://github.com/rafli-mus" rel="noopener">@rafli-mus</a>
        </div>
      `;
    },
  };

  // ---------- Network test ----------
  async function runTest() {
    if (testing) return;
    if (!N || !N.call) { toast('Tes nyata butuh aplikasi LAGZERO di HP (fitur ini tidak jalan di browser biasa).'); return; }
    testing = true; render();
    try {
      const r = await nativeAsync('network');
      lastNet = r;
      if (window.Store && r) {
        Store.push('testHistory', { ts: r.ts || Date.now(), ping: r.ok ? r.ping : null, jitter: r.ok ? r.jitter : null,
          loss: r.loss != null ? r.loss : null, download: r.download != null ? r.download : null,
          upload: r.upload != null ? r.upload : null, status: statusOf(r).word }, 20);
      }
      if (!r || !r.ok) toast('Tidak ada koneksi ke endpoint uji. Cek internetmu.');
    } catch (e) {
      toast('Tes gagal: ' + (e && e.message === 'timeout' ? 'kelamaan, coba lagi' : 'coba lagi'));
    } finally {
      testing = false; render();
    }
  }

  // ---------- Update ----------
  async function checkUpdate() {
    if (!N || !N.call) { toast('Cek update hanya tersedia di aplikasi LAGZERO.'); return; }
    try {
      updateInfo = await nativeAsync('checkUpdate', { url: UPDATE_URL });
      render();
      if (!updateInfo.newer) toast('Kamu sudah pakai versi terbaru.');
    } catch (e) {
      toast('Tidak bisa cek update — pastikan server update sedang menyala.');
    }
  }
  async function doUpdate() {
    if (updating) return;
    updating = true; render();
    try {
      await nativeAsync('update', { url: UPDATE_URL });
      toast('Unduhan selesai — lanjutkan di layar Install yang muncul.');
    } catch (e) {
      toast('Update gagal — pastikan server update menyala, lalu coba lagi.');
    } finally {
      updating = false; render();
    }
  }

  // ---------- Boost (PHASE 4) ----------
  async function runBoost() {
    if (boosting) return;
    if (!N || !N.call) { toast('Boost butuh aplikasi LAGZERO di HP.'); return; }
    boosting = true; render();
    try {
      boostInfo = await nativeAsync('boost');
    } catch (e) {
      toast('Boost gagal: ' + (e && e.message === 'timeout' ? 'kelamaan, coba lagi' : 'coba lagi'));
    } finally {
      boosting = false; render();
    }
  }

  // ---------- Game + Session (PHASE 5) ----------
  function launchGame(pkg, label) {
    if (!N || !N.launchGame) { toast('Buka game hanya tersedia di aplikasi LAGZERO.'); return; }
    let res = null;
    try { res = JSON.parse(callArg('launchGame', pkg) || 'null'); } catch (e) {}
    if (res && res.ok) {
      activeSession = { game: label || 'Game', pkg: pkg, start: Date.now() };
      if (window.Store) Store.set('activeSession', activeSession);
      go('session');
    } else {
      toast('Tidak bisa membuka game' + (res && res.reason ? ': ' + res.reason : '') + '.');
    }
  }
  function openGame(pkg) { try { callArg('launchGame', pkg); } catch (e) {} }

  // Pre-Game Check: cegah lag sebelum main
  function startPregame(pkg, label) {
    pregame = { pkg: pkg, label: label || 'Game' };
    pregameResult = null;
    go('pregame');
    runPregameCheck();
  }
  async function runPregameCheck() {
    if (pregameChecking) return;
    const dev = pollDevice() || {};
    if (!N || !N.call) { pregameResult = { net: null, dev: dev }; render(); return; }
    pregameChecking = true; render();
    try {
      const net = await nativeAsync('network');
      lastNet = net; // ikut perbarui dashboard
      pregameResult = { net: net, dev: pollDevice() || dev };
    } catch (e) {
      pregameResult = { net: { ok: false }, dev: dev };
    } finally {
      pregameChecking = false; render();
    }
  }
  function endSession() {
    if (!activeSession) return;
    try { if (N && N.endSession) N.endSession(); } catch (e) {}
    const done = Object.assign({}, activeSession, { end: Date.now() });
    if (window.Store) { Store.push('sessions', done, 30); Store.set('activeSession', null); }
    activeSession = null;
    toast('Sesi selesai — durasi ' + fmtDur(done.end - done.start) + '.');
    go('session');
  }
  function openSetting(which) { try { if (N && N.openSetting) N.openSetting(which); else toast('Hanya di aplikasi LAGZERO.'); } catch (e) {} }

  // penghitung durasi sesi berjalan
  function tickElapsed() {
    const e = document.getElementById('elapsed');
    if (e && activeSession) e.textContent = fmtDur(Date.now() - activeSession.start);
  }

  // ---------- Router ----------
  function current() { const h = (location.hash || '#dashboard').slice(1); return PAGES[h] ? h : 'dashboard'; }
  function render() {
    const name = current();
    $('#view').innerHTML = PAGES[name]();
    document.querySelectorAll('.bottomnav button').forEach((b) => b.classList.toggle('active', b.dataset.nav === name));
    window.scrollTo(0, 0);
    wire();
    if (sessTimer) { clearInterval(sessTimer); sessTimer = null; }
    if (name === 'session' && activeSession) sessTimer = setInterval(tickElapsed, 1000);
  }
  function go(name) { if (location.hash.slice(1) !== name) location.hash = name; else render(); }
  function wire() {
    document.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'test') runTest();
      else if (a === 'boost') go('boost');
      else if (a === 'boost-run') runBoost();
      else if (a === 'play') go('games');
      else if (a === 'precheck') startPregame(b.dataset.pkg, b.dataset.label);
      else if (a === 'precheck-run') runPregameCheck();
      else if (a === 'rmgame') { removeGame(b.dataset.pkg); render(); }
      else if (a === 'addgame-pick') { addGame(b.dataset.pkg, b.dataset.label); toast(b.dataset.label + ' ditambahkan'); render(); }
      else if (a === 'launch') launchGame(b.dataset.pkg, b.dataset.label);
      else if (a === 'open-game') openGame(b.dataset.pkg);
      else if (a === 'end-session') endSession();
      else if (a === 'setting') openSetting(b.dataset.set);
      else if (a === 'refresh-device') { pollDevice(); render(); }
      else if (a === 'checkupdate') checkUpdate();
      else if (a === 'doupdate') doUpdate();
    });
  }
  document.addEventListener('click', (e) => { const nav = e.target.closest('[data-nav]'); if (nav) { e.preventDefault(); go(nav.dataset.nav); } });
  window.addEventListener('hashchange', render);

  // ---------- Boot ----------
  function boot() {
    $('#app').hidden = false; render();
    setTimeout(() => { const sp = $('#splash'); if (sp) { sp.classList.add('hide'); setTimeout(() => sp.remove(), 450); } }, 900);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
