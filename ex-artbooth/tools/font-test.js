/* font-test.js - the bundled UI font.
 *
 * The app is offline, ships an English AND a Vietnamese UI, and must never
 * synthesise a weight. Those three facts are what this suite protects. The
 * Vietnamese check is the important one: a font missing those glyphs does
 * not fail loudly, it silently falls back for just those characters, which
 * is easy to miss if you only ever look at the English UI.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');
const fontDir = path.join(root, 'app/fonts');

const results = [];
function check(label, ok, detail) {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const FAMILY = 'Hanken Grotesk';

/* ---- 1. the token ---- */

const token = /--font-ui:\s*([^;]+);/.exec(css);
check('a --font-ui token exists', Boolean(token));
const stack = token ? token[1].replace(/\s+/g, ' ').trim() : '';

check('the bundled family is first in the stack',
  new RegExp(`^"${FAMILY}"`).test(stack), stack.slice(0, 44));
check('the body uses the token, not a hardcoded stack',
  /body\s*{[^}]*font-family:\s*var\(--font-ui\)/.test(css));
check('the old Inter stack is gone',
  !/font-family:\s*Inter,\s*ui-sans-serif/.test(css));
check('the stack still ends in a generic family', /sans-serif\s*$/.test(stack));

/* Degular was commercial and could never ship; make sure no rule still
   reaches for it and silently renders as something else. */
check('no rule still asks for the unshippable Degular',
  !/font-family:\s*["']?Degular/.test(css));

/* ---- 2. the faces ---- */

const faces = (css.match(/@font-face\s*{[^}]*}/g) || [])
  .filter((f) => f.includes(FAMILY));
check('the family has @font-face rules', faces.length > 0, `${faces.length} faces`);

const parsed = faces.map((f) => ({
  w: (/font-weight:\s*(\d+)/.exec(f) || [])[1],
  style: (/font-style:\s*(\w+)/.exec(f) || [, 'normal'])[1],
  src: (/src:\s*([^;]+);/.exec(f) || [, ''])[1],
  range: (/unicode-range:\s*([^;]+);/.exec(f) || [])[1],
  display: /font-display:\s*swap/.test(f)
}));

for (const w of ['400', '500', '600', '700']) {
  check(`weight ${w} is a real file, never synthesised`,
    parsed.some((p) => p.w === w && p.style === 'normal'));
}
check('an italic is provided', parsed.some((p) => p.style === 'italic'));
check('every face swaps rather than blocking', parsed.every((p) => p.display));
check('every face is subset with a unicode-range', parsed.every((p) => p.range),
  `${parsed.filter((p) => !p.range).length} without`);

/* ---- 3. Vietnamese ---- */

/* U+1EA0-1EF9 is the Vietnamese block - the stacked-diacritic characters. */
const viRanges = parsed.filter((p) => /1EA0|1EF9/i.test(p.range || ''));
check('a Vietnamese subset is declared in CSS', viRanges.length >= 4,
  `${viRanges.length} faces cover U+1EA0-1EF9`);

const files = fs.existsSync(fontDir) ? fs.readdirSync(fontDir) : [];
const viFiles = files.filter((f) => /vietnamese\.woff2$/.test(f));
check('Vietnamese font files are actually present', viFiles.length >= 4,
  `${viFiles.length} files`);
for (const w of ['400', '500', '600', '700']) {
  check(`weight ${w} can render Vietnamese`,
    files.includes(`HankenGrotesk-${w}-vietnamese.woff2`));
}

/* ---- 4. offline, and the files really exist ---- */

const srcs = parsed.map((p) => p.src).join(' ');
check('no font is fetched over the network',
  !/https?:/.test(srcs) && !/\/\//.test(srcs), 'all src urls are relative');
check('the stylesheet makes no remote font request',
  !/@import/.test(css)
  && !/fonts\.googleapis|fonts\.gstatic|typekit/.test(css));

/* Every url() must resolve to a file on disk - a missing one is invisible
   until the app is running. */
const referenced = [...css.matchAll(/url\("fonts\/([^"]+)"\)/g)].map((m) => m[1]);
check('every @font-face url points at a file that exists',
  referenced.length > 0 && referenced.every((f) => files.includes(f)),
  referenced.filter((f) => !files.includes(f)).join(', ') || `${referenced.length} files, all present`);

/* And every bundled binary should be referenced - dead weight in a build. */
const binaries = files.filter((f) => /\.woff2$/.test(f));
check('no bundled font file is unreferenced',
  binaries.every((f) => referenced.includes(f)),
  binaries.filter((f) => !referenced.includes(f)).join(', ') || 'none');

/* ---- 5. licence and payload ---- */

check('the font licence ships with the files',
  files.includes('OFL.txt')
  && /SIL OPEN FONT LICENSE/i.test(fs.readFileSync(path.join(fontDir, 'OFL.txt'), 'utf8')));
check('the folder documents the font and why it was chosen',
  files.includes('README.txt')
  && /Vietnamese/i.test(fs.readFileSync(path.join(fontDir, 'README.txt'), 'utf8')));

/* The files must really be woff2, not a 404 page saved with the right
   extension - that has happened before in this project with a download. */
const badMagic = binaries.filter((f) => {
  const fd = fs.openSync(path.join(fontDir, f), 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  return buf.toString('latin1') !== 'wOF2';
});
check('every bundled file is really a woff2', badMagic.length === 0,
  badMagic.join(', ') || `${binaries.length} files verified`);

const bytes = binaries.reduce((a, f) => a + fs.statSync(path.join(fontDir, f)).size, 0);
check('the font payload stays small', bytes < 400 * 1024,
  `${(bytes / 1024).toFixed(0)} KB across ${binaries.length} files`);

/* ---- 6. the build ships them ---- */

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
check('app/fonts is inside the packaged file list',
  (pkg.build.files || []).some((g) => g === 'app/**/*' || g.startsWith('app/fonts')),
  (pkg.build.files || []).join(' '));

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
