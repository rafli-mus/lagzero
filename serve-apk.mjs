import http from 'node:http';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const DIR = '/root/lagzero/app/dist';
// pilih APK LAGZERO terbaru di folder dist
const APK = DIR + '/' + fs.readdirSync(DIR).filter((f) => /^LAGZERO-.*\.apk$/.test(f))
  .map((f) => [f, fs.statSync(DIR + '/' + f).mtimeMs]).sort((a, b) => b[1] - a[1])[0][0];
const PORT = 8080;
const size = fs.statSync(APK).size;
// baca versionCode/versionName dari APK via aapt untuk endpoint /version
let VER = { versionCode: 0, versionName: '' };
try {
  const b = execSync(`aapt dump badging "${APK}"`, { encoding: 'utf8' });
  VER.versionCode = parseInt((b.match(/versionCode='(\d+)'/) || [])[1] || '0', 10);
  VER.versionName = (b.match(/versionName='([^']*)'/) || [])[1] || '';
} catch (e) {}
console.log('menyajikan', APK, VER);

const PAGE = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Install LAGZERO</title>
<style>
 body{margin:0;background:#070A09;color:#E8F0EC;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
 .box{max-width:360px;text-align:center}
 .bolt{filter:drop-shadow(0 0 20px rgba(0,230,118,.6))}
 h1{letter-spacing:3px;font-size:26px;margin:14px 0 4px}.g{color:#00E676}
 p{color:#8AA095;font-size:14px;line-height:1.6}
 a.btn{display:block;margin-top:22px;background:linear-gradient(180deg,#00e676,#00c765);color:#031a10;text-decoration:none;font-weight:800;padding:16px;border-radius:16px;font-size:16px;box-shadow:0 8px 24px rgba(0,230,118,.3)}
 ol{text-align:left;color:#8AA095;font-size:13px;line-height:1.7;margin-top:20px}
</style></head><body><div class="box">
 <svg class="bolt" viewBox="0 0 24 24" width="64" height="64"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" fill="#00E676"/></svg>
 <h1>LAG<span class="g">ZERO</span></h1>
 <p>Ketuk tombol di bawah untuk mengunduh, lalu buka file-nya untuk memasang.</p>
 <a class="btn" href="/LAGZERO.apk" download>Unduh & Install (${(size/1024).toFixed(0)} KB)</a>
 <ol>
  <li>Ketuk tombol hijau di atas.</li>
  <li>Setelah terunduh, ketuk notifikasi unduhan / buka folder <b>Download</b> → ketuk <b>LAGZERO.apk</b>.</li>
  <li>Bila muncul "Instal aplikasi tidak dikenal", izinkan untuk <b>Chrome</b> (atau aplikasi File), lalu ulangi.</li>
  <li>Ketuk <b>Install</b>.</li>
 </ol>
</div></body></html>`;

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/version') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ versionCode: VER.versionCode, versionName: VER.versionName }));
  } else if (url === '/LAGZERO.apk') {
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="LAGZERO.apk"',
      'Content-Length': size,
    });
    fs.createReadStream(APK).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGE);
  }
}).listen(PORT, '0.0.0.0', () => console.log('LAGZERO installer di http://localhost:' + PORT));
