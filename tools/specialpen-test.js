#!/usr/bin/env node
/* The Special Pen group: Liquify, Lasso Fill/Eraser, Copy Pen, Gradation,
 * Edge Color Pen.
 *   NODE_PATH=/tmp/node_modules node tools/specialpen-test.js
 *
 * These all move or invent pixels, so every claim is checked against the
 * pixels themselves rather than against state flags.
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
const px = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data);
const alphaAt = (canvas, x, y) => px(canvas, x, y)[3];

(async () => {
  await wait(350);
  window.__exartTest.newProject();
  await wait(250);
  d.querySelector('.create-template-project').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await wait(450);
  for (const id of ['canvasArea', 'viewport']) d.getElementById(id).getBoundingClientRect = () => RECT;
  window.dispatchEvent(new window.Event('resize'));

  const T = window.__exartTest;
  const state = T.state;
  const layer = state.layers.find((l) => !l.isBackground && l.name !== 'Background');
  state.selectedLayerId = layer.id;
  const lctx = layer.canvas.getContext('2d');
  const reset = () => { lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height); };
  const live = () => state.layers.find((l) => l.id === layer.id);

  /* ---------- 1. the group is real ---------- */

  const source = fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8');
  for (const tool of ['liquify', 'lassoFill', 'lassoEraser', 'copyPen',
    'gradationParallel', 'gradationConcentric', 'edgeColor']) {
    check(`${tool} is a real tool, not a placeholder`, source.includes(`{ tool: '${tool}'`));
  }

  /* ---------- 2. Liquify ----------
     A hard vertical edge is the honest test subject: if pixels move, the
     edge moves, and that is measurable. */

  const edgeX = () => {
    const row = live().canvas.getContext('2d').getImageData(0, 300, 600, 1).data;
    for (let x = 0; x < 600; x++) if (row[x * 4 + 3] > 128) return x;
    return -1;
  };

  reset();
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(300, 200, 200, 200);
  const edgeBefore = edgeX();
  check('the test edge starts where expected', edgeBefore === 300, String(edgeBefore));

  state.brushSize = 120;
  state.special.liquifyMode = 'drag';
  state.special.liquifyStrength = 100;
  state.special.liquifyDistortion = 30;
  T.beginLiquify(layer);
  // Drag leftwards across the edge.
  for (let i = 0; i < 10; i++) {
    T.liquifyAt({ x: 300 - i * 6, y: 300 }, { x: 300 - (i - 1) * 6, y: 300 });
  }
  await wait(60);
  const edgeAfterDrag = edgeX();
  check('Drag pushes pixels in the direction of travel', edgeAfterDrag < edgeBefore,
    `${edgeBefore} -> ${edgeAfterDrag}`);

  // Revert should pull it back towards the snapshot taken at stroke start.
  // Measured near the middle of the brush, not at its rim: falloff makes the
  // rim barely move, so a rim measurement would pass on a broken Revert.
  const warpedSpot = alphaAt(live().canvas, 270, 300);
  check('the drag actually moved pixels into the test spot', warpedSpot > 200, String(warpedSpot));

  state.special.liquifyMode = 'revert';
  state.special.liquifyStrength = 100;
  for (let i = 0; i < 12; i++) T.liquifyAt({ x: 280, y: 300 }, { x: 280, y: 300 });
  await wait(60);
  const revertedSpot = alphaAt(live().canvas, 270, 300);
  check('Revert restores warped pixels to their original state',
    revertedSpot < 30, `${warpedSpot} -> ${revertedSpot}`);
  const edgeAfterRevert = edgeX();
  check('Revert moves the warped edge back towards where it started',
    edgeAfterRevert > edgeAfterDrag, `${edgeAfterDrag} -> ${edgeAfterRevert}`);
  T.endLiquify();

  // Expand and Shrink move the boundary in opposite directions.
  reset();
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(300, 200, 200, 200);
  state.special.liquifyMode = 'expand';
  state.special.liquifyStrength = 100;
  T.beginLiquify(layer);
  for (let i = 0; i < 8; i++) T.liquifyAt({ x: 320, y: 300 }, null);
  await wait(60);
  const expanded = edgeX();
  T.endLiquify();

  reset();
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(300, 200, 200, 200);
  state.special.liquifyMode = 'shrink';
  T.beginLiquify(layer);
  for (let i = 0; i < 8; i++) T.liquifyAt({ x: 320, y: 300 }, null);
  await wait(60);
  const shrunk = edgeX();
  T.endLiquify();
  check('Expand and Shrink move the edge opposite ways', expanded < shrunk,
    `expand ${expanded} vs shrink ${shrunk}`);

  // Liquify must not invent pixels beyond its own brush.
  reset();
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(300, 200, 200, 200);
  state.brushSize = 60;
  state.special.liquifyMode = 'drag';
  T.beginLiquify(layer);
  T.liquifyAt({ x: 320, y: 300 }, { x: 360, y: 300 });
  await wait(40);
  check('Liquify leaves pixels outside the brush untouched',
    alphaAt(live().canvas, 100, 100) === 0 && px(live().canvas, 450, 380)[0] === 255);
  T.endLiquify();

  /* ---------- 3. Lasso Eraser ---------- */

  reset();
  lctx.fillStyle = '#00aaff';
  lctx.fillRect(0, 0, 600, 600);
  const square = (x, y, size) => {
    T.beginLasso({ x, y });
    for (let i = 1; i <= 10; i++) T.extendLasso({ x: x + (size * i) / 10, y });
    for (let i = 1; i <= 10; i++) T.extendLasso({ x: x + size, y: y + (size * i) / 10 });
    for (let i = 1; i <= 10; i++) T.extendLasso({ x: x + size - (size * i) / 10, y: y + size });
    for (let i = 1; i <= 10; i++) T.extendLasso({ x, y: y + size - (size * i) / 10 });
  };
  const beforeErase = T.history.past.length;
  square(100, 100, 200);
  T.finishLassoErase();
  await wait(120);
  check('Lasso Eraser clears inside the boundary', alphaAt(live().canvas, 200, 200) === 0);
  check('Lasso Eraser leaves the outside intact', alphaAt(live().canvas, 450, 450) === 255);
  check('Lasso Eraser is one undo step', T.history.past.length === beforeErase + 1);

  /* ---------- 4. Copy Pen ---------- */

  reset();
  lctx.fillStyle = '#00ff00';
  lctx.fillRect(50, 50, 100, 100);

  state.brushSize = 60;
  state.brushOpacity = 1;
  state.special.copyMode = 'fixed';
  state.special.copySource = 'layer';
  state.special.copyZoom = 100;
  state.special.copyJitter = 0;

  check('the Copy Pen refuses to paint before a source is set', !T.copyPen.source);
  T.setCopySource({ x: 100, y: 100 });
  check('Alt-click sets the copy source', Boolean(T.copyPen.source));

  T.beginCopyStroke({ x: 400, y: 400 });
  T.copyPenAt({ x: 400, y: 400 });
  await wait(80);
  const cloned = px(live().canvas, 400, 400);
  check('the Copy Pen clones the sampled pixels', cloned[1] === 255 && cloned[0] === 0, cloned.join(','));

  // Fixed mode always reads the same origin, so a second dab elsewhere also
  // lands green rather than copying whatever is under the first dab.
  T.copyPenAt({ x: 300, y: 500 });
  await wait(60);
  check('Fixed tracking keeps reading from the same origin',
    px(live().canvas, 300, 500)[1] === 255, px(live().canvas, 300, 500).join(','));

  // Relative mode locks an offset at stroke start and carries it along.
  reset();
  lctx.fillStyle = '#ff00ff';
  lctx.fillRect(50, 50, 200, 200);
  T.copyPen.offset = null;
  state.special.copyMode = 'relative';
  T.setCopySource({ x: 100, y: 100 });
  T.beginCopyStroke({ x: 400, y: 400 });
  T.copyPenAt({ x: 410, y: 410 });
  await wait(60);
  check('Relative tracking clones with the stroke',
    px(live().canvas, 410, 410)[0] === 255 && px(live().canvas, 410, 410)[2] === 255,
    px(live().canvas, 410, 410).join(','));

  /* ---------- 5. Gradation ---------- */

  reset();
  state.brushColor = '#ff0000';
  state.brushOpacity = 1;
  const beforeGrad = T.history.past.length;
  T.applyGradation({ x: 0, y: 0 }, { x: 400, y: 0 }, 'parallel');
  await wait(120);
  const nearStart = alphaAt(live().canvas, 5, 50);
  const midway = alphaAt(live().canvas, 200, 50);
  const nearEnd = alphaAt(live().canvas, 395, 50);
  check('a parallel gradient is opaque at the start', nearStart > 240, String(nearStart));
  check('a parallel gradient fades along the drag',
    midway < nearStart && nearEnd < midway, `${nearStart} / ${midway} / ${nearEnd}`);
  check('the gradient is one undo step', T.history.past.length === beforeGrad + 1);

  reset();
  T.applyGradation({ x: 300, y: 300 }, { x: 500, y: 300 }, 'concentric');
  await wait(120);
  const centre = alphaAt(live().canvas, 300, 300);
  const ring = alphaAt(live().canvas, 300, 400);
  const outside = alphaAt(live().canvas, 300, 560);
  check('a concentric gradient is strongest at its centre', centre > ring, `${centre} vs ${ring}`);
  check('a concentric gradient fades to nothing at its edge', outside === 0, String(outside));

  // A drag too short to have a direction should be refused, not divide by zero.
  reset();
  T.applyGradation({ x: 100, y: 100 }, { x: 101, y: 100 }, 'parallel');
  await wait(60);
  check('a gradient drag that is too short is refused', alphaAt(live().canvas, 100, 100) === 0);

  /* ---------- 6. Edge Color Pen ---------- */

  reset();
  state.brushColor = '#ffffff';
  state.brushSize = 20;
  state.special.edgeWidth = 10;
  state.special.edgeColor = '#ff0000';
  T.edgeStroke.points = [{ x: 100, y: 300 }, { x: 300, y: 300 }, { x: 500, y: 300 }];
  const beforeEdge = T.history.past.length;
  T.finishEdgeStroke();
  await wait(120);

  const core = px(live().canvas, 300, 300);
  const outline = px(live().canvas, 300, 318);
  const beyond = alphaAt(live().canvas, 300, 345);
  check('the Edge Color Pen draws a core line in the brush colour',
    core[0] === 255 && core[1] === 255 && core[2] === 255, core.join(','));
  check('the Edge Color Pen surrounds it with the edge colour',
    outline[0] === 255 && outline[1] === 0 && outline[2] === 0, outline.join(','));
  check('the outline has a finite width', beyond === 0, String(beyond));
  check('an edge stroke is one undo step', T.history.past.length === beforeEdge + 1);

  // Drawn on release, so a self-crossing stroke keeps a clean core.
  reset();
  T.edgeStroke.points = [{ x: 100, y: 200 }, { x: 300, y: 400 }, { x: 100, y: 400 }, { x: 300, y: 200 }];
  T.finishEdgeStroke();
  await wait(120);
  const crossing = px(live().canvas, 200, 300);
  check('the outline never paints over its own core at a crossing',
    crossing[0] === 255 && crossing[1] === 255 && crossing[2] === 255, crossing.join(','));

  /* ---------- 7. the selection still governs everything ---------- */

  reset();
  T.clearSelection(true);
  state.lasso = { mode: 'set' };
  square(100, 100, 200);
  T.finishLasso();
  await wait(100);
  state.brushColor = '#00ff00';
  T.applyGradation({ x: 0, y: 0 }, { x: 600, y: 0 }, 'parallel');
  await wait(120);
  check('a gradient obeys an active selection',
    alphaAt(live().canvas, 200, 200) > 0 && alphaAt(live().canvas, 450, 450) === 0,
    `${alphaAt(live().canvas, 200, 200)} inside / ${alphaAt(live().canvas, 450, 450)} outside`);
  T.clearSelection(true);

  /* ---------- 8. translations and health ---------- */

  const keys = ['toolLiquify', 'toolLassoEraser', 'toolCopyPen', 'toolGradParallel',
    'toolGradConcentric', 'toolEdgeColor', 'liquifyModeLabel', 'copyModeLabel',
    'copyZoomLabel', 'edgeWidthLabel', 'hintLiquify', 'hintCopyPen'];
  const untranslated = keys.filter((k) => (source.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese', untranslated.length === 0, untranslated.join(', '));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
