// Shrinks and recompresses large images in /assets so uploads from a phone stay fast on the website.
// Keeps each file name and format (so links never break), keeps transparency, fixes phone rotation.
// Run by GitHub after every push that touches /assets, or by hand from the Actions tab.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.argv[2] || 'assets';
const MAX_WIDTH = 1600;         // widest side we keep
const MIN_BYTES = 220 * 1024;   // smaller files are left alone
const EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

let saved = 0, changed = 0;
for (const file of walk(ROOT)) {
  const before = fs.statSync(file).size;
  let meta;
  try { meta = await sharp(file).metadata(); } catch { console.log('skip (unreadable):', file); continue; }
  const tooWide = Math.max(meta.width || 0, meta.height || 0) > MAX_WIDTH;
  if (before < MIN_BYTES && !tooWide) continue;
  const ext = path.extname(file).toLowerCase();
  let img = sharp(file).rotate().resize({ width: MAX_WIDTH, height: MAX_WIDTH, fit: 'inside', withoutEnlargement: true });
  if (ext === '.jpg' || ext === '.jpeg') img = img.jpeg({ quality: 78, mozjpeg: true });
  else if (ext === '.png') img = img.png({ palette: false, compressionLevel: 9, adaptiveFiltering: true });
  else img = img.webp({ quality: 78 });
  const buf = await img.toBuffer();
  if (buf.length < before * 0.95 || tooWide) {
    fs.writeFileSync(file, buf);
    saved += before - buf.length; changed++;
    console.log(`optimized ${file}: ${Math.round(before / 1024)} KB -> ${Math.round(buf.length / 1024)} KB`);
  }
}
console.log(changed ? `Done. ${changed} image(s) optimized, ${Math.round(saved / 1024)} KB saved.` : 'Nothing to optimize.');
