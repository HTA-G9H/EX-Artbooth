/* Download the chosen UI face into app/fonts/ as real woff2 files.
 *
 *   node fontwork/install.js "Hanken Grotesk" HankenGrotesk
 *
 * Only the latin, latin-ext and vietnamese subsets are kept - Cyrillic and
 * Greek would roughly double the size for an app whose UI is English and
 * Vietnamese only. Each weight/subset pair becomes its own file, and the
 * matching @font-face block with its unicode-range is printed so the
 * browser downloads nothing it does not need.
 */
const https = require('https');
const fs = require('fs');
const path = require('path');

const family = process.argv[2];
const slug = process.argv[3];
if (!family || !slug) { console.error('usage: install.js "Family Name" Slug'); process.exit(1); }

const UA = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/120 Safari/537.36';
const WEIGHTS = [400, 500, 600, 700];
const KEEP = ['latin', 'latin-ext', 'vietnamese'];
const outDir = path.join(__dirname, '..', 'ex-artbooth', 'app', 'fonts');

function get(url, bin) {
  return new Promise((res, rej) => {
    https.get(url, { headers: { 'User-Agent': UA } }, (r) => {
      const c = [];
      r.on('data', (d) => c.push(d));
      r.on('end', () => res(bin ? Buffer.concat(c) : Buffer.concat(c).toString()));
    }).on('error', rej);
  });
}

(async () => {
  const q = family.replace(/ /g, '+');
  const css = await get(`https://fonts.googleapis.com/css2?family=${q}:ital,wght@0,${WEIGHTS.join(';0,')};1,400&display=swap`);
  const blocks = css.split('@font-face').slice(1);
  const faces = [];
  let total = 0;

  for (const b of blocks) {
    const sub = (/\/\*\s*([a-z-]+)\s*\*\//.exec(b) || [])[1];
    const w = (/font-weight:\s*(\d+)/.exec(b) || [])[1];
    const style = (/font-style:\s*(\w+)/.exec(b) || [, 'normal'])[1];
    const u = (/url\((https:[^)]+\.woff2)\)/.exec(b) || [])[1];
    const ur = (/unicode-range:\s*([^;]+);/.exec(b) || [])[1];
    if (!u || !KEEP.includes(sub)) continue;
    const buf = await get(u, true);
    const file = `${slug}-${w}${style === 'italic' ? 'i' : ''}-${sub}.woff2`;
    fs.writeFileSync(path.join(outDir, file), buf);
    total += buf.length;
    faces.push({ file, w, style, ur, sub, bytes: buf.length });
  }

  const css2 = faces.map((f) => `@font-face {
  font-family: "${family}";
  font-style: ${f.style};
  font-weight: ${f.w};
  font-display: swap;
  src: url("fonts/${f.file}") format("woff2");
  unicode-range: ${f.ur};
}`).join('\n');

  fs.writeFileSync(path.join(__dirname, 'faces.css'), css2);
  console.log(`${faces.length} files, ${(total / 1024).toFixed(0)} KB total`);
  console.log(faces.map((f) => `  ${f.file}  ${(f.bytes / 1024).toFixed(0)}KB`).join('\n'));
})();
