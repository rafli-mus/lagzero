/* Penyimpanan lokal ringan LAGZERO (PHASE 1).
   Foundation memakai localStorage sebagai key-value JSON. Di PHASE 2+ riwayat/sesi
   dapat dipindah ke SQLite native bila diperlukan. Aman bila storage tidak tersedia. */
(function (w) {
  const KEY = 'lagzero.v1';
  const DEFAULT = { settings: { autoReduceSampling: true }, favorites: [], testHistory: [], sessions: [] };

  function readAll() {
    try { return Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULT); }
  }
  function writeAll(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  const Store = {
    get(k) { return readAll()[k]; },
    set(k, v) { const d = readAll(); d[k] = v; return writeAll(d); },
    push(k, item, max) {
      const d = readAll(); const arr = Array.isArray(d[k]) ? d[k] : [];
      arr.unshift(item); if (max) arr.length = Math.min(arr.length, max);
      d[k] = arr; writeAll(d); return arr;
    },
    all: readAll,
  };
  w.Store = Store;
})(window);
