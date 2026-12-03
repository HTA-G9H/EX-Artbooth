#!/usr/bin/env node
/* Selection core and the magic wand.
 *   NODE_PATH=/tmp/node_modules node tools/selection-test.js
 *
 * The claim that matters is containment: with a selection live, no raster
 * write may land outside it. That is asserted on real pixels, not on state.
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
const click = (el, what) => {
  if (!el) throw new Error('missing ' + what);
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
};

const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

const RECT = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 };
const px = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data);

(async () => {
  await wait(350);
  window.__exartTest.newProject();
  await wait(250);
  click(d.querySelector('.create-template-project'), 'create');
  await wait(450);
  for (const id of ['canvasArea', 'viewport']) d.getElementById(id).getBoundingClientRect = () => RECT;
  window.dispatchEvent(new window.Event('resize'));

  const T = window.__exartTest;
  const state = T.state;

  const layer = state.layers.find((l) => !l.isBackground && l.name !== 'Background');
  state.selectedLayerId = layer.id;
  const lctx = layer.canvas.getContext('2d');

  /* ---------- 1. the wand finds a region ---------- */

  check('nothing is selected to begin with', !T.selectionActive());

  // A red square on a transparent layer: the classic "select inside the shape".
  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(100, 100, 200, 200);

  state.wand = { mode: 'new', reference: 'layer', match: 'color', strength: 10, expand: 0 };
  T.magicWandAt({ x: 150, y: 150 });
  await wait(120);

  check('the wand makes a selection', T.selectionActive());
  const bounds = T.selection.bounds;
  check('the selection matches the shape it was given',
    bounds && bounds.x === 100 && bounds.y === 100 && bounds.w === 200 && bounds.h === 200,
    bounds ? `${bounds.x},${bounds.y} ${bounds.w}x${bounds.h}` : 'none');

  const mask = T.selection.canvas;
  check('a pixel inside the shape is selected', px(mask, 150, 150)[3] > 0);
  check('a pixel outside the shape is not selected', px(mask, 50, 50)[3] === 0);

  /* ---------- 2. containment: the point of the whole feature ---------- */

  // Paint a long stroke that starts inside the selection and runs far outside.
  state.brushColor = '#0000ff';
  state.brushOpacity = 1;
  state.brushSize = 20;
  state.activeTool = 'brush';
  T.pushHistory('test stroke', [layer.id]);
  window.__exartTest.drawThroughSelection(lctx, (c) => {
    c.save();
    c.lineCap = 'round';
    c.lineWidth = 20;
    c.strokeStyle = '#0000ff';
    c.beginPath();
    c.moveTo(150, 150);
    c.lineTo(600, 150);
    c.stroke();
    c.restore();
  }, {});
  await wait(80);

  const insideStroke = px(layer.canvas, 150, 150);
  const outsideStroke = px(layer.canvas, 500, 150);
  check('paint lands inside the selection', insideStroke[2] === 255 && insideStroke[0] === 0, insideStroke.join(','));
  check('paint does NOT land outside the selection',
    outsideStroke[3] === 0, outsideStroke.join(','));
  // Just past the boundary must be untouched, not merely faint.
  const justOutside = px(layer.canvas, 305, 150);
  check('the selection edge is hard, not leaky', justOutside[3] === 0, justOutside.join(','));
  // And the red that was already there outside the stroke survives.
  const untouchedRed = px(layer.canvas, 290, 280);
  check('pixels outside the stroke keep their colour', untouchedRed[0] === 255, untouchedRed.join(','));

  /* ---------- 3. the bucket obeys the selection too ---------- */

  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  lctx.fillStyle = '#ffffff';
  lctx.fillRect(0, 0, 600, 600);
  state.brushColor = '#00ff00';
  state.activeTool = 'bucket';
  // The selection is still the 100,100 200x200 box.
  const beforeOutside = px(layer.canvas, 450, 450);
  // Driven through the real pointer dispatch, not by calling the fill directly.
  const vp = d.getElementById('viewport');
  vp.setPointerCapture = () => {};
  vp.releasePointerCapture = () => {};
  const toClient = (x, y) => ({
    clientX: RECT.left + state.view.offsetX + x * state.view.scale,
    clientY: RECT.top + state.view.offsetY + y * state.view.scale
  });
  const at = toClient(150, 150);
  vp.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, ...at }));
  vp.dispatchEvent(new window.PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, ...at }));
  await wait(200);

  const filledIn = px(layer.canvas, 150, 150);
  const filledOut = px(layer.canvas, 450, 450);
  check('the bucket fills inside the selection', filledIn[1] === 255 && filledIn[0] === 0, filledIn.join(','));
  check('the bucket cannot flood past the selection',
    filledOut.join(',') === beforeOutside.join(','), filledOut.join(','));

  /* ---------- 4. selection modes ---------- */

  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(100, 100, 100, 100);
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(400, 100, 100, 100);

  state.wand = { mode: 'new', reference: 'layer', match: 'color', strength: 10, expand: 0 };
  T.magicWandAt({ x: 150, y: 150 });
  await wait(80);
  const firstArea = T.selection.bounds;
  check('a new selection replaces the old one', firstArea.x === 100 && firstArea.w === 100,
    `${firstArea.x} ${firstArea.w}`);

  state.wand.mode = 'add';
  T.magicWandAt({ x: 450, y: 150 });
  await wait(80);
  check('add mode grows the selection to cover both shapes',
    T.selection.bounds.x === 100 && T.selection.bounds.w === 400, JSON.stringify(T.selection.bounds));

  state.wand.mode = 'subtract';
  T.magicWandAt({ x: 450, y: 150 });
  await wait(80);
  check('subtract mode removes a region again',
    T.selection.bounds.w === 100 && px(T.selection.canvas, 450, 150)[3] === 0, JSON.stringify(T.selection.bounds));

  /* ---------- 5. invert, select all, deselect ---------- */

  T.invertSelection();
  await wait(80);
  check('invert selects outside the old region', px(T.selection.canvas, 450, 450)[3] > 0);
  check('invert deselects inside the old region', px(T.selection.canvas, 150, 150)[3] === 0);

  T.selectAll();
  await wait(80);
  check('select all covers the document',
    T.selection.bounds.w === state.width && T.selection.bounds.h === state.height, JSON.stringify(T.selection.bounds));

  T.clearSelection(true);
  await wait(80);
  check('deselect clears the selection', !T.selectionActive());

  // With nothing selected, painting must work normally again.
  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  window.__exartTest.drawThroughSelection(lctx, (c) => {
    c.fillStyle = '#0000ff';
    c.fillRect(500, 500, 40, 40);
  }, {});
  check('painting is unrestricted once deselected', px(layer.canvas, 510, 510)[2] === 255);

  /* ---------- 6. opacity matching and expansion ---------- */

  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(100, 100, 100, 100);

  // Matching by opacity on a transparent layer selects the empty area.
  state.wand = { mode: 'new', reference: 'layer', match: 'opacity', strength: 5, expand: 0 };
  T.magicWandAt({ x: 10, y: 10 });
  await wait(100);
  check('opacity matching selects the transparent area', px(T.selection.canvas, 10, 10)[3] > 0);
  check('opacity matching excludes the painted shape', px(T.selection.canvas, 150, 150)[3] === 0);

  state.wand = { mode: 'new', reference: 'layer', match: 'color', strength: 10, expand: 0 };
  T.magicWandAt({ x: 150, y: 150 });
  await wait(80);
  const tight = T.selection.bounds.w;
  state.wand.expand = 5;
  T.magicWandAt({ x: 150, y: 150 });
  await wait(100);
  check('expansion grows the selection', T.selection.bounds.w > tight, `${tight} -> ${T.selection.bounds.w}`);

  /* ---------- 7. reset, the documented escape hatch ---------- */

  state.wand.strength = 99;
  T.resetWandOptions();
  await wait(80);
  check('reset restores the default strength', state.wand.strength === 32, String(state.wand.strength));
  check('reset clears a runaway selection', !T.selectionActive());

  /* ---------- 8. lasso ----------
     Driven through begin/extend/finish, which is what the pointer handlers
     call, so the gesture itself is under test and not just the maths. */

  T.clearSelection(true);
  const square = (x, y, size) => {
    T.beginLasso({ x, y });
    for (let i = 1; i <= 12; i++) T.extendLasso({ x: x + (size * i) / 12, y });
    for (let i = 1; i <= 12; i++) T.extendLasso({ x: x + size, y: y + (size * i) / 12 });
    for (let i = 1; i <= 12; i++) T.extendLasso({ x: x + size - (size * i) / 12, y: y + size });
    for (let i = 1; i <= 12; i++) T.extendLasso({ x, y: y + size - (size * i) / 12 });
  };

  state.lasso = { mode: 'set' };
  square(100, 100, 200);
  T.finishLasso();
  await wait(100);
  check('the lasso makes a selection', T.selectionActive());
  const lassoBounds = T.selection.bounds;
  check('the lasso selection matches the drawn path',
    lassoBounds && Math.abs(lassoBounds.w - 200) <= 2 && Math.abs(lassoBounds.h - 200) <= 2,
    JSON.stringify(lassoBounds));
  check('a point inside the lasso is selected', px(T.selection.canvas, 200, 200)[3] > 128);
  check('a point outside the lasso is not selected', px(T.selection.canvas, 400, 400)[3] === 0);

  // The path never has to be closed by hand.
  T.beginLasso({ x: 500, y: 100 });
  T.extendLasso({ x: 600, y: 100 });
  T.extendLasso({ x: 600, y: 200 });
  T.extendLasso({ x: 500, y: 200 });
  state.lasso.mode = 'set';
  T.finishLasso();
  await wait(80);
  check('an unclosed path still encloses an area', px(T.selection.canvas, 550, 150)[3] > 128);

  state.lasso.mode = 'add';
  square(100, 100, 100);
  T.finishLasso();
  await wait(80);
  check('add mode merges the new lasso with the old',
    px(T.selection.canvas, 550, 150)[3] > 128 && px(T.selection.canvas, 150, 150)[3] > 128);

  state.lasso.mode = 'subtract';
  square(100, 100, 100);
  T.finishLasso();
  await wait(80);
  check('subtract mode removes the lassoed part', px(T.selection.canvas, 150, 150)[3] === 0);

  // Containment is the whole point, so prove it for the lasso too.
  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  T.clearSelection(true);
  state.lasso.mode = 'set';
  square(100, 100, 200);
  T.finishLasso();
  await wait(80);
  T.drawThroughSelection(lctx, (c) => { c.fillStyle = '#ff00ff'; c.fillRect(0, 0, 800, 800); }, {});
  check('paint stays inside a lassoed area', px(layer.canvas, 200, 200)[0] === 255);
  check('paint cannot escape a lassoed area', px(layer.canvas, 500, 500)[3] === 0);

  // A stray tap must not wipe the selection or select a sliver.
  const keep = T.selection.bounds;
  T.beginLasso({ x: 700, y: 700 });
  T.extendLasso({ x: 700.5, y: 700.5 });
  T.finishLasso();
  await wait(80);
  check('a tap too small to enclose anything is ignored',
    JSON.stringify(T.selection.bounds) === JSON.stringify(keep), JSON.stringify(T.selection.bounds));

  // Esc mid-gesture abandons it.
  T.beginLasso({ x: 50, y: 50 });
  T.extendLasso({ x: 150, y: 50 });
  check('a lasso in progress is tracked', T.lasso.active);
  T.cancelLasso(true);
  check('cancelling drops the in-progress path', !T.lasso.active && T.lasso.points.length === 0);
  check('cancelling leaves the existing selection alone',
    JSON.stringify(T.selection.bounds) === JSON.stringify(keep));

  /* ---------- 9. Lasso Fill ---------- */

  T.clearSelection(true);
  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  state.brushColor = '#ffaa00';
  state.brushOpacity = 1;
  state.activeTool = 'lassoFill';
  const beforeFill = T.history.past.length;
  square(200, 200, 150);
  T.finishLassoFill();
  await wait(120);

  const fillIn = px(layer.canvas, 275, 275);
  check('lasso fill paints the enclosed shape',
    fillIn[0] === 255 && fillIn[1] === 170 && fillIn[2] === 0, fillIn.join(','));
  check('lasso fill leaves the outside alone', px(layer.canvas, 500, 500)[3] === 0);
  check('lasso fill is one undo step', T.history.past.length === beforeFill + 1,
    `${beforeFill} -> ${T.history.past.length}`);
  check('lasso fill does not leave a selection behind', !T.selectionActive());

  T.undo();
  await wait(150);
  const afterUndo = state.layers.find((l) => l.id === layer.id);
  check('undo removes a lasso fill', px(afterUndo.canvas, 275, 275)[3] === 0);

  /* ---------- 10. translation and health ---------- */

  const source = fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8');
  const keys = ['lassoModeLabel', 'toolLassoFill', 'toolGroupSpecial', 'hintLasso', 'hintLassoFill', 'wandModeLabel', 'wandRefLabel', 'wandMatchLabel', 'wandStrengthLabel',
    'wandExpandLabel', 'wandReset', 'selectionHead', 'deselect', 'hintMagic'];
  const untranslated = keys.filter((k) => (source.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese', untranslated.length === 0, untranslated.join(', '));

  check('the magic wand is a real entry in the tool list',
    source.includes("{ tool: 'magic'") && !source.includes("{ planned: 'magic'"));
  check('the lasso is a real entry in the tool list',
    source.includes("{ tool: 'lasso'") && !source.includes("{ planned: 'lasso'"));
  check('Lasso Fill sits under Special Pen',
    source.includes("toolGroupSpecial") && source.includes("{ tool: 'lassoFill'")
    && !source.includes("{ planned: 'specialBrush'"));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
