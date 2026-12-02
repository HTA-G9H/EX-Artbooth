/* make-donate-preview.js
 *
 * Renders the donation button and dialog as a standalone page using the real
 * stylesheet and the real markup from index.html, with the QR SVGs inlined so
 * it works with no network and no file access. The in-app preview cannot load
 * relative assets, so everything has to be embedded.
 *
 *   node tools/make-donate-preview.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');

function extract(src, startMarker, tag = 'div') {
  const i = src.indexOf(startMarker);
  if (i === -1) throw new Error(`not found: ${startMarker}`);
  const open = `<${tag}`;
  const close = `</${tag}>`;
  let j = i;
  let depth = 0;
  for (;;) {
    const o = src.indexOf(open, j);
    const c = src.indexOf(close, j);
    if (c === -1) throw new Error('unbalanced');
    if (o !== -1 && o < c) { depth += 1; j = o + open.length; } else {
      depth -= 1; j = c + close.length;
      if (depth === 0) break;
    }
  }
  return src.slice(i, j);
}

let dialog = extract(html, '<div class="donate-overlay hidden" id="donateOverlay">')
  .replace('donate-overlay hidden', 'donate-overlay');

/* Inline the QR codes as data URIs. */
for (const name of ['momo', 'paypal']) {
  const svg = fs.readFileSync(path.join(root, 'app/donate', `${name}-qr.svg`), 'utf8');
  const uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  dialog = dialog.replace(`donate/${name}-qr.svg`, uri);
}

const topbar = extract(html, '<div class="toolbar-group right-tools">');

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>EX Artbooth - donation dialog</title>
<style>${css}</style>
<style>
  body { margin:0; padding:0; background:#0a0a0b; }
  .mock-top { display:flex; justify-content:flex-end; padding:14px 18px;
              background:var(--surface); border-bottom:1px solid var(--line); }
  .stage { position:relative; height:720px; }
  .stage .donate-overlay { position:absolute; }
  .caption { color:#8c93a1; font:13px system-ui; padding:12px 18px 0; }
</style></head><body>
<div class="mock-top">${topbar}</div>
<p class="caption">The button as it sits in the top-right group, and the dialog it opens.
QR codes are the real generated ones, verified by decoding them back.</p>
<div class="stage">${dialog}</div>
</body></html>`;

const out = '/home/user/ex-artbooth-donate-preview.html';
fs.writeFileSync(out, page);
console.log(`wrote ${out} (${(page.length / 1024).toFixed(0)} KB)`);
