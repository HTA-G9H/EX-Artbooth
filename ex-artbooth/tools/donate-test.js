/* donate-test.js - the donation button and dialog.
 *
 * This feature handles payment destinations, so the checks that matter most
 * are not cosmetic: the QR images must exist and be referenced correctly,
 * the PayPal URL must live in the main process rather than being something
 * the renderer can choose, and the app must not have quietly gained the
 * ability to make network requests.
 */
const fs = require('fs');
const path = require('path');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (err) {
  console.error('jsdom is not installed. Try: NODE_PATH=/tmp/node_modules node tools/donate-test.js');
  process.exit(2);
}

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'app/index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'app/renderer.js'), 'utf8');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');

const results = [];
function check(label, ok, detail) {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const PAYPAL = 'https://www.paypal.com/paypalme/HTAP9P';

(async () => {
  const errors = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/app/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const d = window.document;
  window.addEventListener('error', (e) => errors.push(String(e.message)));

  /* ---- 1. the button ---- */

  const btn = d.getElementById('donateBtn');
  check('a donation button exists', Boolean(btn));
  check('the button sits in the top-right tool group',
    Boolean(btn) && Boolean(btn.closest('.right-tools')),
    btn ? (btn.parentElement || {}).className : '');

  /* It must come before the language toggle visually, i.e. be a sibling in
     the same group, and not be buried in a menu. */
  const lang = d.getElementById('langToggleBtn');
  check('the button is next to the language toggle',
    Boolean(btn) && Boolean(lang) && btn.parentElement === lang.parentElement);
  check('the button reads "donation" plus the chocolate',
    Boolean(btn) && /donation/i.test(btn.textContent) && /\u{1F36B}/u.test(btn.textContent),
    btn ? btn.textContent.trim() : '');

  /* The emoji here is wording, not an icon, so it must be opted out of the
     glyph guard explicitly rather than by weakening the rule. */
  check('the chocolate is an explicit glyph exemption',
    Boolean(btn) && Boolean(btn.querySelector('[data-allow-glyph]')));

  /* ---- 2. the dialog ---- */

  const overlay = d.getElementById('donateOverlay');
  check('the dialog exists', Boolean(overlay));
  check('the dialog starts hidden', Boolean(overlay) && overlay.classList.contains('hidden'));
  /* Regression: the dialog first borrowed .input-modal-overlay, and because
     it is always present in the DOM, every "is a modal open?" check in the
     app saw one - which silently disabled the Tab brush/eraser shortcut. */
  check('the dialog does not masquerade as an ad-hoc modal',
    Boolean(overlay) && !overlay.classList.contains('input-modal-overlay'),
    overlay ? overlay.className : '');
  check('modal checks ignore hidden overlays',
    /\.input-modal-overlay:not\(\.hidden\)/.test(renderer));

  check('the dialog is a real dialog for screen readers',
    Boolean(overlay) && Boolean(overlay.querySelector('[role="dialog"][aria-modal="true"]')));
  check('the dialog says what the donation is for',
    Boolean(overlay) && /chocolate/i.test(overlay.textContent),
    (overlay.querySelector('p') || {}).textContent);

  const momo = overlay && overlay.querySelector('img[src*="momo"]');
  const paypal = overlay && overlay.querySelector('img[src*="paypal"]');
  check('a MoMo option is offered', Boolean(momo));
  check('a PayPal option is offered', Boolean(paypal));
  check('both QR images have alt text',
    Boolean(momo) && Boolean(paypal) && momo.alt && paypal.alt);

  /* ---- 3. the QR files actually exist and are the right thing ---- */

  for (const img of [momo, paypal].filter(Boolean)) {
    const rel = img.getAttribute('src');
    const file = path.join(root, 'app', rel);
    check(`${rel} exists on disk`, fs.existsSync(file));
    if (fs.existsSync(file)) {
      const svg = fs.readFileSync(file, 'utf8');
      check(`${rel} is an svg with drawn modules`,
        svg.startsWith('<?xml') || svg.includes('<svg'), `${(svg.length / 1024).toFixed(1)} KB`);
      /* A QR rendered dark-on-dark will not scan. */
      check(`${rel} has a light background`, /#fff|#ffffff|white/i.test(svg));
    }
  }

  /* A QR on the dark panel needs a white plate behind it in CSS too. */
  check('the QR plate is white in CSS',
    /\.donate-qr\s*{[^}]*background:\s*#ffffff/.test(css));

  /* ---- 4. the PayPal destination ---- */

  check('the PayPal URL lives in the main process', main.includes(PAYPAL), 'main.js');
  check('the renderer does not hold the PayPal URL',
    !renderer.includes('paypal.com') && !renderer.includes('paypal.me'),
    'renderer only names the link');
  check('the main process allow-lists what may be opened',
    /DONATION_LINKS\s*=/.test(main) && /const url = DONATION_LINKS\[key\]/.test(main));
  check('an unknown link key is refused',
    /if \(!url\) return \{ ok: false/.test(main));

  /* The old QR pointed at a third-party shortener; it must be gone. */
  check('no third-party redirector is used anywhere',
    !main.includes('qrc-ai') && !renderer.includes('qrc-ai') && !html.includes('qrc-ai'));

  check('the link opens in the browser, not in the app',
    /shell\.openExternal/.test(main));
  check('openExternal is only reachable through the donate handler',
    (main.match(/shell\.openExternal/g) || []).length === 1);
  check('the preload exposes only a key, not a url',
    /openDonationLink: \(key\) => ipcRenderer\.invoke\('donate:open', key\)/.test(preload));

  /* ---- 5. still offline ---- */

  check('the app still makes no network request of its own',
    !/fetch\(['"`]https?:/.test(renderer)
    && !/XMLHttpRequest/.test(renderer)
    && !/<script src="http/.test(html)
    && !/@import url\(['"]?http/.test(css));
  check('the dialog tells the user the browser will be used',
    Boolean(overlay) && /browser/i.test(overlay.textContent));

  /* ---- 6. the MoMo payload ---- */

  const momoPayload = (/momo: '([^']+)'/.exec(renderer) || [])[1];
  check('the MoMo code is available to copy', Boolean(momoPayload));
  check('the MoMo code is an EMVCo/VietQR string',
    Boolean(momoPayload) && momoPayload.startsWith('000201'),
    momoPayload ? `${momoPayload.length} chars` : '');
  check('the MoMo code carries the MoMo acquirer id',
    Boolean(momoPayload) && momoPayload.includes('971025') && momoPayload.includes('MOMO'));
  check('copying falls back gracefully when the clipboard is refused',
    /donateCopyFailed/.test(renderer));

  /* ---- 7. wiring and i18n ---- */

  check('the dialog is wired once at startup',
    (renderer.match(/wireDonate\(\);/g) || []).length === 1);
  check('Escape closes the dialog before anything else handles it',
    /donateDialogOpen\(\)\) \{ event\.preventDefault\(\); closeDonateDialog\(\)/.test(renderer));

  const keys = ['donateBtn', 'donateTitle', 'donateHeading', 'donateBody', 'donateMomo',
    'donatePaypal', 'donateCopyMomo', 'donateOpenPaypal', 'donateFoot', 'donateCopied',
    'donateCopyFailed', 'donateOpened', 'donateNoBrowser'];
  const untranslated = keys.filter((k) => (renderer.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese',
    untranslated.length === 0, untranslated.join(', '));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
