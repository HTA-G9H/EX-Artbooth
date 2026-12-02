#!/usr/bin/env node
/* The non-modal resize panel.
 *   NODE_PATH=/tmp/node_modules node tools/resize-test.js
 *
 * The claim under test is that resizing no longer blocks the canvas: no
 * backdrop, no dimming, and panning and zooming still work while the panel
 * is open.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const appDir = path.join(__dirname, '..', 'app');
const indexFile = path.join(appDir, 'index.html');
const dom = new JSDOM(fs.readFileSync(indexFile, 'utf8'), {
  runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/app/index.html'
});
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);

const errors = [];
window.addEventListener('error', (e) => errors.push(String((e.error && e.error.stack) || e.message)));

window.eval(fs.readFileSync(path.join(appDir, 'color.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(appDir, 'mp4.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8'));

const d = window.document;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};
const RECT = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 };
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

(async () => {
  await wait(350);
  window.__exartTest.newProject();
  await wait(250);
  click(d.querySelector('.create-template-project'));
  await wait(450);
  for (const id of ['canvasArea', 'viewport']) d.getElementById(id).getBoundingClientRect = () => RECT;
  window.dispatchEvent(new window.Event('resize'));

  const T = window.__exartTest;
  const state = T.state;
  const panel = d.getElementById('resizePanel');

  /* ---------- 1. it is not a modal ---------- */

  check('the resize panel starts hidden', panel.classList.contains('hidden'));

  T.openResizePanel();
  await wait(80);
  check('the panel opens', !panel.classList.contains('hidden'));

  // The old implementation built an .input-modal-overlay, which covered the
  // screen and swallowed every pointer event.
  check('no modal backdrop is created', !d.querySelector('.input-modal-overlay'));
  check('the panel lives inside the canvas area', Boolean(d.querySelector('.canvas-area > #resizePanel')));

  const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  const rule = (css.match(/\.resize-panel\s*\{[^}]*\}/) || [''])[0];
  // Nothing may blur the artwork - not a backdrop, and not the panel itself.
  check('the panel does not dim or blur the canvas behind it',
    !/filter:\s*blur/.test(rule) && !/backdrop-filter/.test(rule));

  const source = fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8');
  check('resize no longer goes through the blocking text prompt',
    !/resizeDocument[\s\S]{0,400}requestTextInput/.test(source));

  /* ---------- 2. the canvas stays interactive ---------- */

  const vp = d.getElementById('viewport');
  vp.setPointerCapture = () => {};
  vp.releasePointerCapture = () => {};

  const zoomBefore = state.view.scale;
  d.getElementById('zoomInBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(80);
  check('zooming still works while the panel is open', state.view.scale !== zoomBefore,
    `${zoomBefore} -> ${state.view.scale}`);

  // Painting must still reach the canvas rather than being blocked.
  const layer = state.layers.find((l) => !l.isBackground && l.name !== 'Background');
  state.selectedLayerId = layer.id;
  state.activeTool = 'brush';
  state.brushColor = '#ff0000';
  state.brushSize = 30;
  state.brushOpacity = 1;
  const toClient = (x, y) => ({
    clientX: RECT.left + state.view.offsetX + x * state.view.scale,
    clientY: RECT.top + state.view.offsetY + y * state.view.scale
  });
  const a = toClient(100, 100);
  const b = toClient(160, 100);
  const opts = { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, pressure: 1 };
  vp.dispatchEvent(new window.PointerEvent('pointerdown', { ...opts, ...a }));
  vp.dispatchEvent(new window.PointerEvent('pointermove', { ...opts, ...b }));
  vp.dispatchEvent(new window.PointerEvent('pointerup', { ...opts, ...b }));
  await wait(120);
  const live = state.layers.find((l) => l.id === layer.id);
  const painted = live.canvas.getContext('2d').getImageData(130, 100, 1, 1).data;
  check('the canvas can still be painted on while resizing', painted[3] > 0, Array.from(painted).join(','));

  /* ---------- 3. the preview reflects the proposed size ---------- */

  const widthEl = d.getElementById('resizeWidth');
  const heightEl = d.getElementById('resizeHeight');
  check('the fields start at the current size',
    Number(widthEl.value) === state.width && Number(heightEl.value) === state.height,
    `${widthEl.value}x${heightEl.value}`);

  const startW = state.width;
  const startH = state.height;
  widthEl.value = String(Math.round(startW / 2));
  widthEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  check('the proposed size follows the width field',
    T.resizePanelState.w === Math.round(startW / 2), String(T.resizePanelState.w));
  check('locked aspect ratio drives the height too',
    Math.abs(Number(heightEl.value) - Math.round(startH / 2)) <= 2, heightEl.value);
  check('the readout reports the change',
    d.getElementById('resizeReadout').textContent.includes('50%'),
    d.getElementById('resizeReadout').textContent);

  // Unlocking must let the two move independently.
  click(d.getElementById('resizeLinkBtn'));
  await wait(40);
  const heldHeight = heightEl.value;
  widthEl.value = String(startW);
  widthEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  check('unlocking the ratio leaves the height alone', heightEl.value === heldHeight,
    `${heldHeight} -> ${heightEl.value}`);

  // Nothing is committed until Resize is pressed.
  check('the document is untouched until applied',
    state.width === startW && state.height === startH, `${state.width}x${state.height}`);

  /* ---------- 4. applying, and cancelling ---------- */

  click(d.getElementById('resizeCancelBtn'));
  await wait(60);
  check('cancel closes the panel', panel.classList.contains('hidden'));
  check('cancel changes nothing', state.width === startW && state.height === startH);

  T.openResizePanel();
  await wait(60);
  widthEl.value = '640';
  widthEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  heightEl.value = '480';
  heightEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  const historyBefore = T.history.past.length;
  click(d.getElementById('resizeApplyBtn'));
  await wait(150);

  check('applying resizes the document', state.width === 640 && state.height === 480,
    `${state.width}x${state.height}`);
  check('applying closes the panel', panel.classList.contains('hidden'));
  check('a resize is one undo step', T.history.past.length === historyBefore + 1,
    `${historyBefore} -> ${T.history.past.length}`);
  check('the layers were resized with the document',
    state.layers.every((l) => l.kind !== 'raster' || (l.canvas.width === 640 && l.canvas.height === 480)));

  T.undo();
  await wait(200);
  check('undo restores the old canvas size', state.width === startW && state.height === startH,
    `${state.width}x${state.height}`);

  /* ---------- 5. a stale selection cannot survive a resize ----------
     The mask is sized to the old canvas, so keeping it would clip paint
     against a boundary that no longer matches anything. */

  T.selectAll();
  await wait(80);
  check('a selection is active before resizing', T.selectionActive());
  T.openResizePanel();
  await wait(60);
  d.getElementById('resizeWidth').value = '500';
  d.getElementById('resizeWidth').dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(60);
  click(d.getElementById('resizeApplyBtn'));
  await wait(150);
  check('resizing clears the now-stale selection', !T.selectionActive());

  /* ---------- 6. escape, and translation ---------- */

  T.openResizePanel();
  await wait(60);
  d.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(60);
  check('Escape closes the panel', panel.classList.contains('hidden'));

  const keys = ['resizeTitle', 'widthLabel', 'heightLabel', 'lockAspect', 'resizeApply', 'resizeHint'];
  const untranslated = keys.filter((k) => (source.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese', untranslated.length === 0, untranslated.join(', '));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
