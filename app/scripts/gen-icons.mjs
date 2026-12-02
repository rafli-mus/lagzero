// Membuat ikon launcher LAGZERO (PNG legacy, semua densitas) dari SVG inline.
// Memakai 'sharp' milik proyek boostly agar tak perlu install ulang.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/root/boostly/client/node_modules/.bin/placeholder');
const sharp = require('sharp');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 108 108">
  <defs>
    <radialGradient id="g" cx="50%" cy="38%" r="75%">
      <stop offset="0%" stop-color="#10211a"/><stop offset="100%" stop-color="#050a08"/>
    </radialGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="108" height="108" rx="24" fill="url(#g)"/>
  <rect x="2" y="2" width="104" height="104" rx="23" fill="none" stroke="#00e676" stroke-opacity="0.22" stroke-width="2"/>
  <path d="M60 20 34 60h18l-4 28 28-42H56l4-26Z" fill="#00e676" filter="url(#glow)"/>
</svg>`;

const DENSITIES = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };

for (const [dir, size] of Object.entries(DENSITIES)) {
  const out = join(ROOT, 'res', dir);
  mkdirSync(out, { recursive: true });
  const png = await sharp(Buffer.from(SVG)).resize(size, size).png().toBuffer();
  writeFileSync(join(out, 'ic_launcher.png'), png);
  console.log('✓', dir, size + 'px');
}
console.log('selesai');
