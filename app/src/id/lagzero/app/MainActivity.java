package id.lagzero.app;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.lang.reflect.Method;
import java.util.ArrayList;

/**
 * LAGZERO — shell WebView offline + jembatan pengukuran native.
 * UI (assets/www) disajikan dari dalam APK lewat https://lagzero.local/.
 * SEMUA ANGKA berasal dari pengukuran nyata di kelas Native (bukan dikarang di UI).
 *
 * PHASE 2: Network Engine aktif (ping TCP connect-time, jitter, packet loss,
 * download & upload speed ke endpoint uji). Perangkat & boost menyusul PHASE 3–4.
 */
public class MainActivity extends Activity {

    static final String HOST = "lagzero.local";
    static final String BASE = "https://lagzero.local/";

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " LagzeroApp/1.0");

        web.addJavascriptInterface(new Native(), "LagNative");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return serveAsset(u.getPath());
                return null;
            }
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }
        });

        setContentView(web);
        web.loadUrl(BASE);
    }

    private WebResourceResponse serveAsset(String path) {
        if (path == null || path.equals("/")) path = "/index.html";
        String rel = "www" + path;
        try {
            if (!path.substring(path.lastIndexOf('/') + 1).contains(".")) rel = "www/index.html";
            return new WebResourceResponse(mimeOf(rel), "UTF-8", getAssets().open(rel));
        } catch (Exception e) {
            try { return new WebResourceResponse("text/html", "UTF-8", getAssets().open("www/index.html")); }
            catch (Exception e2) { return null; }
        }
    }

    private String mimeOf(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js"))   return "application/javascript";
        if (name.endsWith(".css"))  return "text/css";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".svg"))  return "image/svg+xml";
        if (name.endsWith(".png"))  return "image/png";
        return "application/octet-stream";
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        releaseLocks();
        super.onDestroy();
    }

    static double round1(double v) { return Math.round(v * 10.0) / 10.0; }

    // Locks sesi (dilepas saat endSession). Nyata & dapat dijelaskan — bukan trik.
    private WifiManager.WifiLock wifiLock;
    private PowerManager.WakeLock wakeLock;

    // ---------- PHASE 3: Device Monitor ----------

    /** Baca status perangkat dari Android API resmi. Semua nilai nyata; yang tak tersedia → null. */
    private JSONObject readDeviceStatus() {
        JSONObject o = new JSONObject();
        try {
            // Baterai: sticky broadcast ACTION_BATTERY_CHANGED (tanpa izin runtime).
            Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (b != null) {
                int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                int tempRaw = b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
                int status = b.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = b.getIntExtra(BatteryManager.EXTRA_PLUGGED, -1);
                int voltage = b.getIntExtra(BatteryManager.EXTRA_VOLTAGE, -1);
                o.put("batteryPct", (level >= 0 && scale > 0) ? Math.round(100.0 * level / scale) : JSONObject.NULL);
                o.put("batteryTemp", tempRaw != Integer.MIN_VALUE ? (Object) round1(tempRaw / 10.0) : JSONObject.NULL);
                o.put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
                o.put("plugged", plugged > 0);
                o.put("voltage", voltage > 0 ? (Object) voltage : JSONObject.NULL);
            }
            // Memori: ActivityManager.MemoryInfo (RAM perangkat, bukan per-app lain).
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                am.getMemoryInfo(mi);
                o.put("memAvail", mi.availMem);
                o.put("memTotal", mi.totalMem);
                o.put("memLow", mi.lowMemory);
                o.put("memUsedPct", mi.totalMem > 0 ? Math.round(100.0 * (mi.totalMem - mi.availMem) / mi.totalMem) : JSONObject.NULL);
            }
            // Termal: PowerManager.getCurrentThermalStatus() (API 29+). Refleksi agar kompilasi di jar API 23.
            o.put("thermal", readThermalStatus());
            // Frekuensi CPU inti 0 (kHz) jika sysfs terbaca; sering ditolak SELinux → null (jujur).
            o.put("cpuFreqMhz", readCpuFreqMhz());
            // Jenis koneksi aktif (WiFi / seluler) via ConnectivityManager resmi.
            o.put("conn", readConnType());
        } catch (Exception e) {
            try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
        }
        return o;
    }

    /** Status termal 0..6 (NONE..SHUTDOWN) + label; null bila perangkat/OS tak mendukung. */
    private Object readThermalStatus() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) return JSONObject.NULL;
            Method m = PowerManager.class.getMethod("getCurrentThermalStatus");
            Object r = m.invoke(pm);
            if (r instanceof Integer) return (int) (Integer) r;
            return JSONObject.NULL;
        } catch (Throwable t) { return JSONObject.NULL; }
    }

    @SuppressWarnings("deprecation")
    private String readConnType() {
        try {
            android.net.ConnectivityManager cm =
                (android.net.ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return "unknown";
            android.net.NetworkInfo ni = cm.getActiveNetworkInfo();
            if (ni == null || !ni.isConnected()) return "none";
            int t = ni.getType();
            if (t == android.net.ConnectivityManager.TYPE_WIFI) return "wifi";
            if (t == android.net.ConnectivityManager.TYPE_MOBILE) return "cellular";
            return "other";
        } catch (Throwable t) { return "unknown"; }
    }

    private Object readCpuFreqMhz() {
        java.io.BufferedReader r = null;
        try {
            r = new java.io.BufferedReader(new java.io.FileReader("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq"));
            String line = r.readLine();
            if (line == null) return JSONObject.NULL;
            long khz = Long.parseLong(line.trim());
            return Math.round(khz / 1000.0);
        } catch (Throwable t) {
            return JSONObject.NULL;
        } finally { try { if (r != null) r.close(); } catch (Exception ignored) {} }
    }

    // ---------- PHASE 5: Game Launcher ----------

    // Nama paket & label game yang didukung (deklarasi sesuai <queries> di manifest).
    private static final String[][] GAME_LIST = {
        { "com.tencent.ig", "PUBG Mobile" },
        { "com.pubg.imobile", "PUBG Mobile (BGMI)" },
        { "com.mobile.legends", "Mobile Legends" },
        { "com.dts.freefireth", "Free Fire" },
        { "com.dts.freefiremax", "Free Fire MAX" },
        { "com.activision.callofduty.shooter", "Call of Duty: Mobile" },
        { "com.roblox.client", "Roblox" },
        { "com.miHoYo.GenshinImpact", "Genshin Impact" },
    };

    private JSONObject listGames() {
        JSONObject out = new JSONObject();
        JSONArray arr = new JSONArray();
        int installed = 0;
        for (String[] g : GAME_LIST) {
            JSONObject o = new JSONObject();
            boolean has = false;
            String label = g[1];
            try {
                Intent li = getPackageManager().getLaunchIntentForPackage(g[0]);
                has = (li != null);
                if (has) {
                    try {
                        CharSequence cs = getPackageManager().getApplicationLabel(
                            getPackageManager().getApplicationInfo(g[0], 0));
                        if (cs != null && cs.length() > 0) label = cs.toString();
                    } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {}
            if (has) installed++;
            try {
                o.put("pkg", g[0]); o.put("label", label); o.put("installed", has);
                if (has) { String ic = iconDataUri(g[0]); if (ic != null) o.put("icon", ic); }
            } catch (Exception ignored) {}
            arr.put(o);
        }
        try { out.put("games", arr); out.put("installedCount", installed); } catch (Exception ignored) {}
        return out;
    }

    /** Ambil ikon ASLI aplikasi game dari device (yang sudah terpasang) → data URI PNG. */
    private String iconDataUri(String pkg) {
        try {
            Drawable d = getPackageManager().getApplicationIcon(pkg);
            int w = d.getIntrinsicWidth(), h = d.getIntrinsicHeight();
            if (w <= 0) w = 96;
            if (h <= 0) h = 96;
            int max = 108;
            if (w > max || h > max) {
                float s = Math.min(max / (float) w, max / (float) h);
                w = Math.max(1, Math.round(w * s));
                h = Math.max(1, Math.round(h * s));
            }
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bmp);
            d.setBounds(0, 0, w, h);
            d.draw(c);
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, bo);
            bmp.recycle();
            return "data:image/png;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable t) {
            return null;
        }
    }

    /** Semua app yang punya launcher intent (sesuai <queries> MAIN/LAUNCHER), kecuali LAGZERO sendiri. */
    private JSONObject listInstalledApps() {
        JSONObject out = new JSONObject();
        JSONArray arr = new JSONArray();
        try {
            Intent main = new Intent(Intent.ACTION_MAIN, null);
            main.addCategory(Intent.CATEGORY_LAUNCHER);
            java.util.List<android.content.pm.ResolveInfo> ris =
                getPackageManager().queryIntentActivities(main, 0);
            java.util.ArrayList<String[]> rows = new java.util.ArrayList<>();
            java.util.HashSet<String> seen = new java.util.HashSet<>();
            String self = getPackageName();
            for (android.content.pm.ResolveInfo ri : ris) {
                if (ri.activityInfo == null) continue;
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || pkg.equals(self) || seen.contains(pkg)) continue;
                seen.add(pkg);
                String label = pkg;
                try { CharSequence cs = ri.loadLabel(getPackageManager()); if (cs != null) label = cs.toString(); } catch (Exception ignored) {}
                rows.add(new String[]{ pkg, label });
            }
            java.util.Collections.sort(rows, new java.util.Comparator<String[]>() {
                public int compare(String[] a, String[] b) { return a[1].compareToIgnoreCase(b[1]); }
            });
            for (String[] r : rows) {
                JSONObject o = new JSONObject();
                o.put("pkg", r[0]); o.put("label", r[1]);
                arr.put(o);
            }
            out.put("apps", arr);
        } catch (Exception e) {
            try { out.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
        }
        return out;
    }

    private JSONObject oneAppInfo(String pkg) {
        JSONObject o = new JSONObject();
        try {
            Intent li = getPackageManager().getLaunchIntentForPackage(pkg);
            boolean has = li != null;
            String label = pkg;
            if (has) {
                try { label = getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg, 0)).toString(); }
                catch (Exception ignored) {}
            }
            o.put("pkg", pkg); o.put("label", label); o.put("installed", has);
            if (has) { String ic = iconDataUri(pkg); if (ic != null) o.put("icon", ic); }
        } catch (Exception e) {
            try { o.put("installed", false); } catch (Exception ignored) {}
        }
        return o;
    }

    private JSONObject doLaunchGame(final String pkg) {
        JSONObject o = new JSONObject();
        try {
            final Intent li = getPackageManager().getLaunchIntentForPackage(pkg);
            if (li == null) { o.put("ok", false).put("reason", "tidak terpasang"); return o; }
            acquireLocks();               // mulai sesi: tahan Wi-Fi performa tinggi + CPU
            li.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(new Runnable() { public void run() {
                try { startActivity(li); } catch (Exception ignored) {} } });
            o.put("ok", true);
        } catch (Exception e) {
            try { o.put("ok", false).put("reason", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
        }
        return o;
    }

    // ---------- PHASE 4: Smart Boost (hanya tindakan legal non-root) ----------

    /** Tahan WifiLock performa tinggi + partial WakeLock. Nyata: mencegah Wi-Fi/CPU turun daya saat main. */
    private synchronized void acquireLocks() {
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "lagzero:wifi");
            }
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } catch (Exception ignored) {}
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lagzero:cpu");
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire(3 * 60 * 60 * 1000L); // batas aman 3 jam
        } catch (Exception ignored) {}
    }

    private synchronized void releaseLocks() {
        try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
    }

    private boolean locksHeld() {
        return (wifiLock != null && wifiLock.isHeld()) || (wakeLock != null && wakeLock.isHeld());
    }

    /**
     * Boost jujur: ukur ringkas SEBELUM → terapkan locks + lepas memori app sendiri → ukur SESUDAH.
     * Mengembalikan kedua pengukuran + daftar tindakan nyata. Bila tak ada perbaikan, UI mengatakannya apa adanya.
     */
    private JSONObject runBoost(JSONObject a) {
        JSONObject r = new JSONObject();
        try {
            JSONObject before = quickNet();
            // Tindakan nyata:
            acquireLocks();
            System.gc();                  // lepas memori heap aplikasi sendiri (bukan app lain — itu mustahil non-root)
            try { Thread.sleep(400); } catch (InterruptedException ignored) {}
            JSONObject after = quickNet();

            JSONArray actions = new JSONArray();
            actions.put("WifiLock performa tinggi ditahan" + (wifiLock != null && wifiLock.isHeld() ? " ✓" : " (tak tersedia)"));
            actions.put("CPU WakeLock parsial ditahan" + (wakeLock != null && wakeLock.isHeld() ? " ✓" : " (tak tersedia)"));
            actions.put("Memori aplikasi LAGZERO dilepas (GC)");

            r.put("before", before);
            r.put("after", after);
            r.put("actions", actions);
            r.put("held", locksHeld());
            if (before.optBoolean("ok", false) && after.optBoolean("ok", false)) {
                r.put("pingDelta", round1(before.optDouble("ping", 0) - after.optDouble("ping", 0)));
                r.put("jitterDelta", round1(before.optDouble("jitter", 0) - after.optDouble("jitter", 0)));
            }
        } catch (Exception e) {
            try { r.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
        }
        return r;
    }

    /** Pengukuran jaringan ringkas (endpoint terbaik, 6 sampel) untuk before/after boost. */
    private JSONObject quickNet() {
        JSONObject r = new JSONObject();
        try {
            JSONObject best = null;
            for (String h : new String[]{ "1.1.1.1", "8.8.8.8" }) {
                JSONObject e = measureEndpoint(h, 443, 6);
                if (e.optBoolean("ok", false) && (best == null || e.getDouble("avg") < best.getDouble("avg"))) best = e;
            }
            if (best != null) {
                r.put("ok", true);
                r.put("host", best.getString("host"));
                r.put("ping", best.getDouble("avg"));
                r.put("jitter", best.getDouble("jitter"));
                r.put("loss", best.getDouble("loss"));
            } else { r.put("ok", false); }
        } catch (Exception e) {
            try { r.put("ok", false); } catch (Exception ignored) {}
        }
        return r;
    }

    private void openSystemSetting(String name) {
        String action;
        if ("datasaver".equals(name)) action = "android.settings.DATA_USAGE_SETTINGS";
        else if ("battery".equals(name)) action = "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS";
        else if ("dnd".equals(name)) action = "android.settings.ZEN_MODE_SETTINGS";
        else if ("wifi".equals(name)) action = "android.settings.WIFI_SETTINGS";
        else if ("apps".equals(name)) action = "android.settings.APPLICATION_SETTINGS";
        else action = "android.settings.SETTINGS";
        try {
            Intent i = new Intent(action);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            try { startActivity(new Intent("android.settings.SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception ignored) {}
        }
    }

    /** Jembatan JS ↔ Native. */
    final class Native {
        @JavascriptInterface
        public String deviceInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("model", Build.MANUFACTURER + " " + Build.MODEL);
                o.put("android", Build.VERSION.RELEASE);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("cpuCores", Runtime.getRuntime().availableProcessors());
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public String appVersion() { return "1.8.0"; }

        @JavascriptInterface
        public String capabilities() {
            return "{\"device\":true,\"network\":true,\"update\":true,\"battery\":true,\"thermal\":true,\"memory\":true,\"games\":true,\"boost\":true,\"session\":true,\"apps\":true,\"conn\":true}";
        }

        /** PHASE 3: status perangkat real-time (baterai, memori, termal, freq CPU). Sinkron, ringan. */
        @JavascriptInterface
        public String deviceStatus() { return readDeviceStatus().toString(); }

        /** PHASE 5: daftar game yang didukung + status terpasang (via PackageManager resmi). */
        @JavascriptInterface
        public String games() { return listGames().toString(); }

        /** PHASE 5: semua aplikasi yang bisa diluncurkan (buat tambah game sendiri). Tanpa ikon (ringan). */
        @JavascriptInterface
        public String installedApps() { return listInstalledApps().toString(); }

        /** Ikon ASLI satu aplikasi (data URI PNG). Dipanggil per-game sesuai kebutuhan. */
        @JavascriptInterface
        public String appIcon(String pkg) { String u = iconDataUri(pkg); return u == null ? "" : u; }

        /** Label + status terpasang untuk paket apa pun yang dipilih pengguna. */
        @JavascriptInterface
        public String appInfo(String pkg) { return oneAppInfo(pkg).toString(); }

        /** PHASE 5: buka game lewat launch intent resmi + mulai locks sesi. */
        @JavascriptInterface
        public String launchGame(String pkg) { return doLaunchGame(pkg).toString(); }

        /** PHASE 4/5: lepas locks sesi (dipanggil saat sesi selesai). */
        @JavascriptInterface
        public void endSession() { releaseLocks(); }

        /** PHASE 4: buka layar Pengaturan Android yang relevan (tindakan di tangan pengguna). */
        @JavascriptInterface
        public void openSetting(final String name) {
            runOnUiThread(new Runnable() { public void run() { openSystemSetting(name); } });
        }

        /** RPC async: hasil dikirim balik ke JS via window.__lzResolve(id, result). */
        @JavascriptInterface
        public void call(final String method, final String argsJson) {
            new Thread(new Runnable() {
                public void run() {
                    String id = "";
                    String result;
                    try {
                        JSONObject a = new JSONObject(argsJson);
                        id = a.optString("id", "");
                        result = dispatch(method, a).toString();
                    } catch (Exception e) {
                        try { result = new JSONObject().put("error", String.valueOf(e.getMessage())).toString(); }
                        catch (Exception e2) { result = "{}"; }
                    }
                    final String fid = id, fr = result;
                    web.post(new Runnable() {
                        public void run() {
                            web.evaluateJavascript(
                                "window.__lzResolve&&window.__lzResolve(" + JSONObject.quote(fid) + "," + fr + ")", null);
                        }
                    });
                }
            }).start();
        }

        private JSONObject dispatch(String method, JSONObject a) throws Exception {
            if ("network".equals(method)) return runNetwork();
            if ("boost".equals(method)) return runBoost(a);
            if ("checkUpdate".equals(method)) return checkUpdate(a.optString("url"));
            if ("update".equals(method)) return doUpdate(a.optString("url"));
            return new JSONObject().put("error", "metode tak dikenal: " + method);
        }
    }

    // ---------- Update dalam aplikasi ----------

    private int currentVersionCode() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; }
        catch (Exception e) { return 0; }
    }

    private JSONObject httpGetJson(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(4000);
        c.setReadTimeout(5000);
        try {
            InputStream in = c.getInputStream();
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[4096]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            return new JSONObject(bo.toString("UTF-8"));
        } finally { c.disconnect(); }
    }

    private JSONObject checkUpdate(String base) throws Exception {
        JSONObject srv = httpGetJson(base + "/version");
        int cur = currentVersionCode();
        JSONObject o = new JSONObject();
        o.put("current", cur);
        o.put("latest", srv);
        o.put("newer", srv.optInt("versionCode", 0) > cur);
        return o;
    }

    private JSONObject doUpdate(String base) throws Exception {
        File out = new File(getExternalFilesDir(null), ApkProvider.FILE_NAME);
        HttpURLConnection c = (HttpURLConnection) new URL(base + "/LAGZERO.apk").openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(20000);
        long total = 0;
        try {
            InputStream in = c.getInputStream();
            java.io.FileOutputStream fo = new java.io.FileOutputStream(out);
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) { fo.write(buf, 0, n); total += n; }
            fo.flush(); fo.close(); in.close();
        } finally { c.disconnect(); }
        if (total <= 0) throw new Exception("unduhan kosong");

        final Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.FILE_NAME);
        runOnUiThread(new Runnable() {
            public void run() {
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try { startActivity(i); } catch (Exception ignored) {}
            }
        });
        JSONObject o = new JSONObject();
        o.put("ok", true);
        o.put("bytes", total);
        return o;
    }

    // ---------- Network engine ----------

    private JSONObject runNetwork() {
        JSONObject r = new JSONObject();
        try {
            String[] hosts = { "1.1.1.1", "8.8.8.8" };     // endpoint uji (Cloudflare, Google)
            JSONArray eps = new JSONArray();
            JSONObject best = null;
            double lossSum = 0; int lossN = 0;
            for (String h : hosts) {
                JSONObject e = measureEndpoint(h, 443, 10);
                eps.put(e);
                lossSum += e.optDouble("loss", 100); lossN++;
                if (e.optBoolean("ok", false)) {
                    if (best == null || e.getDouble("avg") < best.getDouble("avg")) best = e;
                }
            }
            r.put("endpoints", eps);
            if (best != null) {
                r.put("ok", true);
                r.put("bestHost", best.getString("host"));
                r.put("ping", best.getDouble("avg"));
                r.put("min", best.getDouble("min"));
                r.put("max", best.getDouble("max"));
                r.put("jitter", best.getDouble("jitter"));
                r.put("loss", best.getDouble("loss"));
            } else {
                r.put("ok", false);
                r.put("loss", lossN > 0 ? round1(lossSum / lossN) : 100);
            }
            double dn = downloadSpeed();
            double up = uploadSpeed();
            r.put("download", dn > 0 ? (Object) round1(dn) : JSONObject.NULL);
            r.put("upload",   up > 0 ? (Object) round1(up) : JSONObject.NULL);
            r.put("ts", System.currentTimeMillis());
        } catch (Exception e) {
            try { r.put("ok", false).put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) {}
        }
        return r;
    }

    /** Ukur latensi = waktu TCP connect ke host:port, diulang count kali. */
    private JSONObject measureEndpoint(String host, int port, int count) {
        JSONObject o = new JSONObject();
        ArrayList<Double> samples = new ArrayList<>();
        int fail = 0;
        for (int i = 0; i < count; i++) {
            Socket sk = new Socket();
            long t0 = System.nanoTime();
            try {
                sk.connect(new InetSocketAddress(host, port), 2000);
                samples.add((System.nanoTime() - t0) / 1e6);
            } catch (Exception e) {
                fail++;
            } finally {
                try { sk.close(); } catch (Exception ignored) {}
            }
            try { Thread.sleep(120); } catch (InterruptedException ignored) {}
        }
        try {
            o.put("host", host);
            o.put("samples", samples.size());
            o.put("loss", round1(100.0 * fail / count));
            if (samples.isEmpty()) { o.put("ok", false); o.put("avg", 0); return o; }
            double min = Double.MAX_VALUE, max = 0, sum = 0;
            for (double v : samples) { sum += v; if (v < min) min = v; if (v > max) max = v; }
            double avg = sum / samples.size();
            double var = 0; for (double v : samples) var += (v - avg) * (v - avg);
            double jitter = Math.sqrt(var / samples.size());
            o.put("ok", true);
            o.put("avg", round1(avg));
            o.put("min", round1(min));
            o.put("max", round1(max));
            o.put("jitter", round1(jitter));
        } catch (Exception ignored) {}
        return o;
    }

    /** Download speed (Mbps) dari endpoint uji Cloudflare. -1 bila gagal. */
    private double downloadSpeed() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://speed.cloudflare.com/__down?bytes=25000000").openConnection();
            c.setConnectTimeout(5000);
            c.setReadTimeout(8000);
            InputStream in = c.getInputStream();
            byte[] buf = new byte[65536];
            long total = 0, t0 = System.nanoTime(), deadline = t0 + 4_000_000_000L;
            int n;
            while ((n = in.read(buf)) > 0) { total += n; if (System.nanoTime() > deadline) break; }
            double secs = (System.nanoTime() - t0) / 1e9;
            in.close();
            if (secs <= 0 || total <= 0) return -1;
            return (total * 8.0 / 1e6) / secs;
        } catch (Exception e) {
            return -1;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Upload speed (Mbps, perkiraan) ke endpoint uji Cloudflare. -1 bila gagal/tak tersedia. */
    private double uploadSpeed() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://speed.cloudflare.com/__up").openConnection();
            c.setConnectTimeout(5000);
            c.setReadTimeout(8000);
            c.setDoOutput(true);
            c.setRequestMethod("POST");
            int bytes = 3_000_000;
            c.setFixedLengthStreamingMode(bytes);
            OutputStream os = c.getOutputStream();
            byte[] buf = new byte[65536];
            long t0 = System.nanoTime();
            int sent = 0;
            while (sent < bytes) { int chunk = Math.min(buf.length, bytes - sent); os.write(buf, 0, chunk); sent += chunk; }
            os.flush(); os.close();
            int code = c.getResponseCode();
            double secs = (System.nanoTime() - t0) / 1e9;
            if (code >= 200 && code < 400 && secs > 0) return (bytes * 8.0 / 1e6) / secs;
            return -1;
        } catch (Exception e) {
            return -1;
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
