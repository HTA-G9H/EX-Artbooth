#!/usr/bin/env node
/* Transform, mode 1 (Translate Scale).
 *   NODE_PATH=/tmp/node_modules node tools/transform-test.js
 *
 * Transform moves pixels, so every claim is checked by looking at where the
 * pixels ended up - not at the numbers in the transform state.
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
  await wait(500);
  for (const id of ['canvasArea', 'viewport']) d.getElementById(id).getBoundingClientRect = () => RECT;
  window.dispatchEvent(new window.Event('resize'));

  const T = window.__exartTest;
  const state = T.state;
  const layer = state.layers.find((l) => !l.isBackground && l.name !== 'Background');
  state.selectedLayerId = layer.id;
  const live = () => state.layers.find((l) => l.id === layer.id);
  const px = (x, y) => Array.from(live().canvas.getContext('2d').getImageData(x, y, 1, 1).data);
  const alpha = (x, y) => px(x, y)[3];
  const paintSquare = (x, y, size, colour) => {
    const ctx = live().canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, state.width, state.height);
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, size, size);
  };

  /* ---------- 1. the tool is real and non-modal ---------- */

  const source = fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8');
  check('transform is a real tool, not a placeholder',
    source.includes("{ tool: 'transform'") && !source.includes("{ planned: 'transform'"));
  const panel = d.getElementById('transformPanel');
  check('the transform panel exists', Boolean(panel));
  check('the transform panel starts hidden', panel.classList.contains('hidden'));

  /* ---------- 2. moving the whole layer ---------- */

  paintSquare(100, 100, 200, '#ff0000');
  T.transformOptions().target = 'layer';
  T.transformOptions().interp = 'bilinear';
  T.clearSelection(true);
  T.beginTransform();
  await wait(100);
  check('starting a transform opens the panel', !panel.classList.contains('hidden'));
  check('no modal backdrop blocks the canvas', !d.querySelector('.input-modal-overlay'));

  T.transform.tx = 200;
  T.transform.ty = 100;
  T.syncTransformInputs();
  const historyBefore = T.history.past.length;
  T.commitTransform();
  await wait(200);

  check('the content moved to its new position', px(350, 250)[0] === 255, px(350, 250).join(','));
  check('the content left its old position', alpha(150, 150) === 0, String(alpha(150, 150)));
  check('applying closes the panel', panel.classList.contains('hidden'));
  check('a transform is a single undo step', T.history.past.length === historyBefore + 1,
    `${historyBefore} -> ${T.history.past.length}`);

  T.undo();
  await wait(250);
  check('undo puts the pixels back', px(150, 150)[0] === 255 && alpha(350, 250) === 0,
    `${px(150, 150).join(',')} / ${alpha(350, 250)}`);

  /* ---------- 3. cancelling leaves no trace ---------- */

  paintSquare(100, 100, 200, '#00ff00');
  T.beginTransform();
  await wait(80);
  T.transform.tx = 300;
  T.syncTransformInputs();
  T.transform.tx = 300;
  const beforeCancel = T.history.past.length;
  T.cancelTransform();
  await wait(150);
  check('cancel restores the original pixels', px(150, 150)[1] === 255 && alpha(450, 150) === 0);
  check('cancel adds nothing to history', T.history.past.length === beforeCancel);

  /* ---------- 4. selection scope ----------
     With a selection live, only those pixels may move. */

  paintSquare(100, 100, 400, '#0000ff');
  T.clearSelection(true);
  state.lasso = { mode: 'set' };
  T.beginLasso({ x: 100, y: 100 });
  for (let i = 1; i <= 10; i++) T.extendLasso({ x: 100 + (150 * i) / 10, y: 100 });
  for (let i = 1; i <= 10; i++) T.extendLasso({ x: 250, y: 100 + (150 * i) / 10 });
  for (let i = 1; i <= 10; i++) T.extendLasso({ x: 250 - (150 * i) / 10, y: 250 });
  for (let i = 1; i <= 10; i++) T.extendLasso({ x: 100, y: 250 - (150 * i) / 10 });
  T.finishLasso();
  await wait(120);
  check('a selection is active before transforming', T.selectionActive());

  T.beginTransform();
  await wait(100);
  check('the frame is sized to the selection, not the layer',
    T.transform.bbox && T.transform.bbox.w <= 160 && T.transform.bbox.h <= 160,
    JSON.stringify(T.transform.bbox));

  T.transform.tx = 0;
  T.transform.ty = 250;
  T.commitTransform();
  await wait(250);

  check('the selected pixels moved', alpha(175, 425) > 0, String(alpha(175, 425)));
  check('pixels outside the selection stayed put', px(350, 150)[2] === 255, px(350, 150).join(','));
  check('the area the selection vacated is now empty', alpha(175, 175) === 0, String(alpha(175, 175)));
  check('committing clears the stale selection', !T.selectionActive());

  /* ---------- 5. scale and rotate ---------- */

  paintSquare(200, 200, 200, '#ffaa00');
  T.clearSelection(true);
  T.beginTransform();
  await wait(80);
  T.transform.scale = 0.5;
  T.commitTransform();
  await wait(250);
  // Halving about the canvas centre pulls the square inwards.
  const centreX = state.width / 2;
  const centreY = state.height / 2;
  const shrunkX = Math.round(centreX + (300 - centreX) * 0.5);
  const shrunkY = Math.round(centreY + (300 - centreY) * 0.5);
  check('scaling shrinks the content towards the centre', alpha(shrunkX, shrunkY) > 0,
    `${shrunkX},${shrunkY} -> ${alpha(shrunkX, shrunkY)}`);
  check('the original footprint is no longer fully covered', alpha(210, 210) === 0);

  // Rotation is checked on a wide, short bar centred on the canvas, so the
  // result always lands inside the document: a quarter turn must swap its
  // width and height rather than move it off-canvas.
  const cx = Math.round(centreX);
  const cy = Math.round(centreY);
  const barCtx = live().canvas.getContext('2d');
  barCtx.setTransform(1, 0, 0, 1, 0, 0);
  barCtx.clearRect(0, 0, state.width, state.height);
  barCtx.fillStyle = '#ff00ff';
  barCtx.fillRect(cx - 200, cy - 50, 400, 100);

  check('the bar is wide before rotating', alpha(cx + 150, cy) > 0 && alpha(cx, cy + 150) === 0,
    `${alpha(cx + 150, cy)} / ${alpha(cx, cy + 150)}`);

  T.beginTransform();
  await wait(80);
  T.transform.angle = Math.PI / 2;
  T.commitTransform();
  await wait(300);
  check('a quarter turn makes the bar tall instead of wide',
    alpha(cx, cy + 150) > 0 && alpha(cx + 150, cy) === 0,
    `${alpha(cx, cy + 150)} tall / ${alpha(cx + 150, cy)} wide`);
  check('rotation keeps the content centred', alpha(cx, cy) > 0, String(alpha(cx, cy)));

  /* ---------- 6. interpolation methods ---------- */

  const methods = ['nearest', 'average', 'bilinear', 'bicubic', 'lanczos2', 'lanczos3'];
  for (const method of methods) {
    check(`${method} is offered in the interpolation list`,
      Boolean(d.querySelector(`#transformInterp option[value="${method}"]`)));
  }

  // Nearest must not invent intermediate colours; a smooth kernel must.
  const edgeColours = (interp) => {
    paintSquare(200, 200, 200, '#ffffff');
    T.beginTransform();
    T.transformOptions().interp = interp;
    T.transform.scale = 1;
    T.transform.angle = 0.3;
    T.commitTransform();
    const data = live().canvas.getContext('2d').getImageData(0, 0, state.width, state.height).data;
    const partial = new Set();
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0 && data[i] < 255) partial.add(data[i]);
    }
    return partial.size;
  };

  const nearestPartials = edgeColours('nearest');
  await wait(60);
  const lanczosPartials = edgeColours('lanczos3');
  await wait(60);
  check('Nearest Neighbor produces hard edges with no blending',
    nearestPartials === 0, `${nearestPartials} partial alphas`);
  check('Lanczos 3 produces smoothly blended edges',
    lanczosPartials > 0, `${lanczosPartials} partial alphas`);

  /* ---------- 7. step undo inside the workspace ---------- */

  paintSquare(100, 100, 150, '#00ffff');
  T.transformOptions().interp = 'bilinear';
  T.beginTransform();
  await wait(80);
  T.transformPointerDown({ x: 150, y: 150 });
  T.transformPointerMove({ x: 250, y: 150 });
  T.transformPointerUp();
  await wait(60);
  const movedBy = T.transform.tx;
  check('dragging inside the frame moves the content', movedBy > 50, String(movedBy));

  click(d.getElementById('transformUndoBtn'));
  await wait(80);
  check('the in-workspace undo steps the transform back', T.transform.tx === 0, String(T.transform.tx));
  click(d.getElementById('transformRedoBtn'));
  await wait(80);
  check('the in-workspace redo restores the step', Math.abs(T.transform.tx - movedBy) < 1,
    String(T.transform.tx));
  T.cancelTransform();
  await wait(100);

  /* ---------- 8. toggles and translations ---------- */

  T.transformOptions().allowScale = false;
  T.transformOptions().allowRotate = false;
  paintSquare(100, 100, 150, '#ffffff');
  T.beginTransform();
  await wait(80);
  // With scaling off, a corner grab must fall through to move, not scale.
  const corner = { x: T.transform.bbox.x, y: T.transform.bbox.y };
  T.transformPointerDown({ x: corner.x + 1, y: corner.y + 1 });
  T.transformPointerMove({ x: corner.x + 80, y: corner.y + 80 });
  T.transformPointerUp();
  check('with Scaling off, a corner drag does not scale', T.transform.scale === 1,
    String(T.transform.scale));
  T.cancelTransform();
  await wait(80);
  T.transformOptions().allowScale = true;
  T.transformOptions().allowRotate = true;

  /* Regression: every button that says "Transform" must reach the real tool.
     The layer-panel rail button shipped as a placeholder and still raised a
     "not built" notice after the tool existed. */
  const railBtn = d.querySelector('[data-rail="transform"]');
  check('the layer panel has a Transform button', Boolean(railBtn));
  if (railBtn) {
    check('the layer rail Transform button is not labelled planned',
      !/planned/i.test(railBtn.getAttribute('title') || ''), railBtn.getAttribute('title'));
    T.cancelTransform();
    window.__exartTest.selectTool('brush');
    await wait(60);
    click(railBtn);
    await wait(120);
    check('the layer rail Transform button activates the real tool',
      window.__exartTest.state.activeTool === 'transform' && T.transform.active,
      `tool=${window.__exartTest.state.activeTool} active=${T.transform.active}`);
    // showNotice builds an .input-modal-overlay; a planned notice would leave
    // one standing in front of the canvas.
    check('no "not built" notice appeared',
      d.querySelectorAll('.input-modal-overlay').length === 0,
      String(d.querySelectorAll('.input-modal-overlay').length));
    check('opening Transform from the rail closes the layer panel',
      d.getElementById('layerPanel').classList.contains('hidden'));
    T.cancelTransform();
    await wait(60);
  }

  const keys = ['transformTitle', 'trMoveX', 'trZoom', 'trAngle', 'trTarget', 'trInterp',
    'trApply', 'trNearest', 'trLanczos3', 'hintTransform'];
  const untranslated = keys.filter((k) => (source.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese', untranslated.length === 0, untranslated.join(', '));

  const spriteIds = new Set(Array.from(d.querySelectorAll('symbol')).map((el) => el.id));
  const dangling = Array.from(d.querySelectorAll('#transformPanel use'))
    .map((el) => (el.getAttribute('href') || '').replace('#', ''))
    .filter((id) => !spriteIds.has(id));
  check('no icon in the transform panel points at a missing symbol', dangling.length === 0, dangling.join(', '));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
