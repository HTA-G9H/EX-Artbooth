/* Download latin + vietnamese woff2 subsets for the candidate faces and
   store them base64-encoded, so the specimen page can embed them as data
   URIs. The workspace preview iframe has no network, so nothing may be
   loaded from a URL at view time. */
const https = require('https');
const fs = require('fs');

const UA = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/120 Safari/537.36';
const fams = {
  'Hanken Grotesk': 'Hanken+Grotesk',
  'Onest': 'Onest',
  'Be Vietnam Pro': 'Be+Vietnam+Pro',
  'Nunito Sans': 'Nunito+Sans',
  'Quicksand': 'Quicksand'
};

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
  const out = {};
  for (const [name, q] of Object.entries(fams)) {
    const css = await get(`https://fonts.googleapis.com/css2?family=${q}:wght@400;600&display=swap`);
    const blocks = css.split('@font-face').slice(1);
    out[name] = [];
    for (const b of blocks) {
      const sub = (/\/\*\s*([a-z-]+)\s*\*\//.exec(b) || [])[1];
      const w = (/font-weight:\s*(\d+)/.exec(b) || [])[1];
      const u = (/url\((https:[^)]+\.woff2)\)/.exec(b) || [])[1];
      const ur = (/unicode-range:\s*([^;]+);/.exec(b) || [])[1];
      if (!u || !['latin', 'vietnamese', 'latin-ext'].includes(sub)) continue;
      const buf = await get(u, true);
      out[name].push({ sub, w, ur, b64: buf.toString('base64'), bytes: buf.length });
    }
    const kb = (out[name].reduce((a, f) => a + f.bytes, 0) / 1024).toFixed(0);
    console.log(`${name}: ${out[name].length} faces, ${kb} KB`);
  }
  fs.writeFileSync(`${__dirname}/fonts.json`, JSON.stringify(out));
})();
