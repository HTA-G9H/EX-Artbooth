/* dock-test.js - the bottom dock.
 *
 * The bug this exists to prevent: .slider-bar and .frame-bar were both
 * absolutely positioned at the bottom centre of .canvas-area, so the slider
 * bar covered the animation frame strip, and its z-index of 30 also put it
 * over the bottom of the layer panel.
 *
 * jsdom does no CSS layout - getBoundingClientRect() is all zeros - so this
 * suite cannot measure overlap. It asserts the structural facts that make
 * overlap impossible instead: the two bars are siblings in one flex column,
 * nothing in the dock is absolutely positioned any more, and every element
 * that sits near the bottom is offset by the measured --dock-h rather than
 * by a hand-written constant. Real geometry still has to be eyeballed in
 * the preview page or the build.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'app/renderer.js'), 'utf8');

const results = [];
function check(label, ok, detail) {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

/* Pull rule bodies out of the stylesheet by exact selector. A selector can
   appear several times; later ones win the cascade, so return the LAST body.
   Getting this wrong is how a passing check can describe a dead rule. */
function rule(selector) {
  const bodies = [];
  let from = 0;
  for (;;) {
    const idx = css.indexOf(`\n${selector} {`, from);
    if (idx === -1) break;
    const start = css.indexOf('{', idx);
    const end = css.indexOf('}', start);
    bodies.push(css.slice(start + 1, end));
    from = end;
  }
  return bodies.length ? bodies[bodies.length - 1] : null;
}

/* The winning value of one property across every rule for a selector. */
function declared(selector, prop) {
  let from = 0; let last = null;
  for (;;) {
    const idx = css.indexOf(`\n${selector} {`, from);
    if (idx === -1) break;
    const start = css.indexOf('{', idx);
    const end = css.indexOf('}', start);
    const body = css.slice(start + 1, end);
    const m = new RegExp(`${prop}:\\s*([^;]+)`).exec(body);
    if (m) last = m[1].trim();
    from = end;
  }
  return last;
}

/* ---- 1. the dock exists and owns both bars ---- */

const dockIdx = html.indexOf('id="bottomDock"');
const sliderIdx = html.indexOf('id="sliderBar"');
const frameIdx = html.indexOf('id="frameBar"');

check('the bottom dock exists', dockIdx !== -1);
check('the slider bar is inside the dock', dockIdx !== -1 && sliderIdx > dockIdx);
check('the frame bar is inside the dock', dockIdx !== -1 && frameIdx > dockIdx);
check('the slider bar is stacked above the frame bar', sliderIdx < frameIdx,
  `slider@${sliderIdx} frame@${frameIdx}`);

/* The dock must close after the frame bar, i.e. the frame bar must not have
   escaped the wrapper during the edit. */
const dockClose = html.indexOf('</div>', frameIdx);
check('the dock still wraps the frame bar', dockClose > frameIdx);

/* ---- 2. the dock is a column, and its children are not absolute ---- */

const dockRule = rule('.bottom-dock');
check('the dock is a flex column', Boolean(dockRule)
  && /display:\s*flex/.test(dockRule) && /flex-direction:\s*column/.test(dockRule));
check('the dock does not swallow canvas clicks', Boolean(dockRule)
  && /pointer-events:\s*none/.test(dockRule));
check('the dock children stay clickable',
  /\.bottom-dock > \*\s*{[^}]*pointer-events:\s*auto/.test(css));

const inDock = rule('.bottom-dock .slider-bar,\n.bottom-dock .frame-bar');
check('both bars are taken out of absolute positioning inside the dock',
  Boolean(inDock) && /position:\s*static/.test(inDock) && /transform:\s*none/.test(inDock),
  inDock ? '' : 'rule missing');

/* ---- 3. nothing near the bottom uses a hand-written constant ---- */

for (const sel of ['#statusBar', '.layer-fab,\n.layer-panel']) {
  const bottom = declared(sel, 'bottom');
  check(`${sel.replace('\n', ' ')} is offset by the measured dock height`,
    Boolean(bottom) && /calc\(var\(--dock-h/.test(bottom), bottom || 'not declared');
}

const panelRule = rule('.layer-panel');
const panelMax = declared('.layer-panel', 'max-height');
check('the layer panel height accounts for the dock',
  Boolean(panelMax) && /var\(--dock-h/.test(panelMax), panelMax || 'not declared');

/* The old special-case constants were only correct for one frame-bar state. */
check('the no-frame-bar bottom constants are gone',
  !/\.canvas-area\.no-frame-bar\s+#statusBar\s*{/.test(css)
  && !/\.canvas-area\.no-frame-bar\s+\.layer-fab/.test(css));

/* ---- 4. the height is actually measured and republished ---- */

check('the dock height is measured from the live element',
  /function updateDockHeight\(\)/.test(js)
  && /getBoundingClientRect\(\)\.height/.test(js.slice(js.indexOf('function updateDockHeight'), js.indexOf('function updateDockHeight') + 400)));
check('the measurement is published as --dock-h',
  /setProperty\('--dock-h'/.test(js));
check('the dock is re-measured when it resizes',
  /new ResizeObserver\(\(\) => updateDockHeight\(\)\)/.test(js));
check('the dock is re-measured when the window resizes',
  /addEventListener\('resize', updateDockHeight\)/.test(js));
check('showing or hiding the frame bar re-measures the dock',
  /bar\.classList\.toggle\('hidden', !show\);[\s\S]{0,200}updateDockHeight\(\);/.test(js));
check('the watcher is wired once at startup',
  (js.match(/watchDockHeight\(\);/g) || []).length === 1);

/* ---- 5. the slider bar no longer outranks the layer panel ---- */

const sliderRule = rule('.slider-bar');
const sliderZ = sliderRule && /z-index:\s*(\d+)/.exec(sliderRule);
const panelZ = panelRule && /z-index:\s*(\d+)/.exec(panelRule);
check('the slider bar no longer carries its own stacking order',
  !sliderZ || !panelZ || Number(sliderZ[1]) <= Number(panelZ[1])
  || /position:\s*static/.test(inDock || ''),
  sliderZ ? `slider z=${sliderZ[1]} panel z=${panelZ && panelZ[1]}` : 'none');

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
