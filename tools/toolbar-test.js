#!/usr/bin/env node
/* The 0.18.0 left bar: Swap / Tool / Brush / Color / Opacity / Size,
 * the collapsible tool list, and the two tools it newly exposes
 * (bucket fill and eyedropper).
 *
 *   NODE_PATH=/tmp/node_modules node tools/toolbar-test.js
 *
 * jsdom does no layout, so nothing here asserts geometry. It asserts
 * behaviour: which element exists, what the state becomes, and what the
 * pixels look like after a tool runs.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const appDir = path.join(__dirname, '..', 'app');
const indexFile = path.join(appDir, 'index.html');
const html = fs.readFileSync(indexFile, 'utf8');
const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/app/index.html' });
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);

const errors = [];
window.addEventListener('error', (e) => errors.push(String((e.error && e.error.stack) || e.message)));
const realError = console.error;
console.error = (...args) => { errors.push(args.map(String).join(' ')); realError(...args); };

window.eval(fs.readFileSync(path.join(appDir, 'color.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(appDir, 'mp4.js'), 'utf8'));
window.eval(fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8'));

const d = window.document;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (el, what) => {
  if (!el) throw new Error('missing element: ' + what);
  el.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
};

const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

// The canvas lives at a known place so image coords are predictable.
const RECT = { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0 };
function stubLayout() {
  for (const id of ['canvasArea', 'viewport']) {
    const el = d.getElementById(id);
    if (el) el.getBoundingClientRect = () => RECT;
  }
  window.dispatchEvent(new window.Event('resize'));
}

// Mirror of screenToImage() in the renderer, run backwards.
function imageToClient(state, x, y) {
  const v = state.view;
  return {
    clientX: RECT.left + v.offsetX + x * v.scale,
    clientY: RECT.top + v.offsetY + y * v.scale
  };
}

function tapCanvas(state, x, y) {
  const vp = d.getElementById('viewport');
  const at = imageToClient(state, x, y);
  const opts = { bubbles: true, cancelable: true, pointerId: 1, button: 0, isPrimary: true, ...at };
  vp.setPointerCapture = () => {};
  vp.releasePointerCapture = () => {};
  vp.dispatchEvent(new window.PointerEvent('pointerdown', opts));
  vp.dispatchEvent(new window.PointerEvent('pointerup', opts));
}

function pixelAt(layer, x, y) {
  return Array.from(layer.canvas.getContext('2d').getImageData(x, y, 1, 1).data);
}

(async () => {
  await wait(350);
  window.__exartTest.newProject();
  await wait(250);
  click(d.querySelector('.create-template-project'), 'create project');
  await wait(450);
  stubLayout();

  const state = window.__exartTest.state;

  /* ---------- 1. the bar holds exactly the six promised controls ---------- */

  const bar = d.querySelector('.leftbar');
  check('the left bar exists', Boolean(bar));

  for (const [id, label] of [['swapToolBtn', 'Swap'], ['toolPickerBtn', 'Tool'],
    ['brushPickerBtn', 'Brush'], ['colorInput', 'Color']]) {
    check(`the bar has the ${label} control`, Boolean(d.getElementById(id)));
  }

  // 0.22.0: Size and Opacity moved to a floating bar over the canvas.
  for (const id of ['brushSize', 'brushOpacity']) {
    const el = d.getElementById(id);
    check(`${id} still exists`, Boolean(el));
    check(`${id} is no longer in the left bar`, Boolean(el) && !el.closest('.leftbar'));
    check(`${id} is in the slider bar`, Boolean(el) && Boolean(el.closest('#sliderBar')));
  }
  // 0.24.2: the slider bar moved one level down, into the bottom dock, so it
  // can no longer sit on top of the frame bar. The dock is what floats now.
  check('the slider bar floats over the canvas',
    Boolean(d.querySelector('.canvas-area > #bottomDock > #sliderBar')));

  // Each slider gets a stepper at each end and a readout, per the reference.
  for (const id of ['brushSize', 'brushOpacity']) {
    const row = d.getElementById(id).closest('.slider-row');
    const steps = row ? row.querySelectorAll('.slider-step').length : 0;
    check(`${id} has a stepper on each side`, steps === 2, `${steps} found`);
    check(`${id} has a numeric readout`, Boolean(row && row.querySelector('.slider-value')));
  }
  check('the opacity slider carries the checkerboard class',
    d.getElementById('brushOpacity').classList.contains('opacity-range'));
  const cssText = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  check('the checkerboard track is actually styled',
    /opacity-range::-webkit-slider-runnable-track\s*\{[^}]*linear-gradient/.test(cssText));

  // Steppers must move the value and keep the readout in step.
  const sizeInput = d.getElementById('brushSize');
  sizeInput.value = '24';
  sizeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(40);
  const plus = sizeInput.closest('.slider-row').querySelector('[data-step="brushSize:1"]');
  const minus = sizeInput.closest('.slider-row').querySelector('[data-step="brushSize:-1"]');
  plus.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
  plus.dispatchEvent(new window.PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  await wait(40);
  check('the + stepper raises the size', Number(sizeInput.value) === 25, sizeInput.value);
  check('the readout follows the stepper', d.getElementById('brushSizeText').textContent.includes('25'),
    d.getElementById('brushSizeText').textContent);
  check('the stepper updates the brush state', state.brushSize === 25, String(state.brushSize));

  // It must clamp rather than run past the end of the range.
  sizeInput.value = sizeInput.min;
  sizeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
  for (let i = 0; i < 3; i++) {
    minus.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 }));
    minus.dispatchEvent(new window.PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  }
  await wait(40);
  check('the stepper clamps at the minimum', Number(sizeInput.value) === Number(sizeInput.min), sizeInput.value);

  // No stray tool buttons left loose on the bar - they all moved into the list.
  const looseTools = Array.from(bar.children).filter((el) => el.matches('.tool[data-tool]'));
  check('no old tool buttons remain directly on the bar', looseTools.length === 0, `${looseTools.length} found`);

  /* ---------- 2. nothing is wired to a control that no longer exists ---------- */

  check('startup threw no errors', errors.length === 0, errors[0] || '');

  // The text and vector fields moved into the brush panel rather than vanishing.
  for (const id of ['fontSize', 'fontFamily', 'strokeWidth']) {
    const el = d.getElementById(id);
    check(`${id} still exists in the document`, Boolean(el));
    check(`${id} lives inside the brush panel`, Boolean(el && el.closest('#brushPanel')));
  }

  /* ---------- 3. Swap does what Tab does ---------- */

  state.activeTool = 'brush';
  click(d.getElementById('swapToolBtn'), 'swap');
  await wait(60);
  check('Swap turns the brush into the eraser', state.activeTool === 'eraser', state.activeTool);

  click(d.getElementById('swapToolBtn'), 'swap');
  await wait(60);
  check('Swap turns the eraser back into the brush', state.activeTool === 'brush', state.activeTool);

  state.activeTool = 'crop';
  click(d.getElementById('swapToolBtn'), 'swap');
  await wait(60);
  check('Swap from another tool selects the brush', state.activeTool === 'brush', state.activeTool);

  /* ---------- 4. the tool list ----------
     It opens as a flyout over the canvas, beside the button. jsdom does no
     layout, so the geometry itself cannot be asserted here - what is checked
     is the structure that makes the geometry possible. */

  const list = d.getElementById('toolList');
  const brushFly = d.getElementById('brushPanel');
  check('the tool list is not trapped inside the scrolling left bar', !list.closest('.leftbar'));
  check('the brush panel is not trapped inside the left bar', !brushFly.closest('.leftbar'));
  check('both panels live in the flyout layer', Boolean(list.closest('.flyouts')) && Boolean(brushFly.closest('.flyouts')));
  check('the flyout layer sits in the workspace', Boolean(d.querySelector('.workspace > .flyouts')));

  // The workspace is a three-column grid. The flyout layer must be positioned
  // out of flow, or it becomes a fourth grid item and starts a second row.
  const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  const flyoutRule = (css.match(/\.flyouts\s*\{[^}]*\}/) || [''])[0];
  check('the flyout layer is taken out of the grid flow', /position:\s*absolute/.test(flyoutRule), flyoutRule.replace(/\s+/g, ' ').slice(0, 60));
  const workspaceRule = (css.match(/\.workspace\s*\{[^}]*\}/) || [''])[0];
  check('the workspace is the positioning context for the flyouts', /position:\s*relative/.test(workspaceRule));
  // The bar scrolls its own content again now that the flyouts live outside
  // it - 'overflow: visible' was letting the last control get clipped.
  check('the left bar scrolls its own content rather than clipping it',
    /\.leftbar\s*\{[^}]*overflow-y:\s*auto/.test(css));
  check('the tool list starts collapsed', list.classList.contains('hidden'));

  click(d.getElementById('toolPickerBtn'), 'tool picker');
  await wait(60);
  check('clicking Tool opens the list', !list.classList.contains('hidden'));

  click(d.getElementById('toolPickerBtn'), 'tool picker');
  await wait(60);
  check('clicking Tool again closes the list', list.classList.contains('hidden'));

  click(d.getElementById('toolPickerBtn'), 'tool picker');
  await wait(60);

  // Every tool the user named must appear somewhere in the list.
  const listText = list.textContent.toLowerCase();
  // 'special brush' became the 'Special Pen' group that holds Lasso Fill,
  // at the user's request in 0.20.0 - so the heading is what is checked now.
  const required = ['transform', 'magic', 'lasso', 'filter', 'stainer', 'blur',
    'special pen', 'bucket', 'vector', 'text', 'comic panel maker', 'eyedropper', 'canvas'];
  const missing = required.filter((name) => !listText.includes(name));
  check('the list names all thirteen requested tools', missing.length === 0, missing.join(', '));
  check('Lasso Fill is listed under Special Pen', listText.includes('lasso fill'));

  // Held back for a later plan: these must not appear in the list.
  const withheld = ['heal', 'clone', 'rectangle', 'ellipse'];
  const present = withheld.filter((name) => listText.includes(name));
  check('heal, clone, rectangle and ellipse are not in the list', present.length === 0, present.join(', '));
  const withheldButtons = withheld.map((n) => n === 'rectangle' ? 'rect' : n)
    .filter((tool) => list.querySelector(`[data-tool="${tool}"]`));
  check('no button can select a withheld tool', withheldButtons.length === 0, withheldButtons.join(', '));

  // Tools that are not built are labelled as such rather than looking broken.
  const planned = list.querySelectorAll('[data-tool-planned]');
  check('unbuilt tools are marked, not silently dead', planned.length > 0 && Array.from(planned).every((el) => el.querySelector('.tool-badge')),
    `${planned.length} marked`);

  const bucketBtn = list.querySelector('[data-tool="bucket"]');
  click(bucketBtn, 'bucket entry');
  await wait(80);
  check('choosing a tool sets it active', state.activeTool === 'bucket', state.activeTool);
  check('choosing a tool closes the list', list.classList.contains('hidden'));
  check('the Tool button shows the current tool', d.getElementById('currentToolName').textContent.toLowerCase().includes('bucket'),
    d.getElementById('currentToolName').textContent);

  click(d.getElementById('swapToolBtn'), 'swap');
  await wait(60);
  check('the Tool button follows Swap too', d.getElementById('currentToolName').textContent.toLowerCase().includes('brush'),
    d.getElementById('currentToolName').textContent);

  /* ---------- 5. the brush panel ---------- */

  const panel = d.getElementById('brushPanel');
  click(d.getElementById('brushPickerBtn'), 'brush picker');
  await wait(60);
  check('clicking Brush opens the brush panel', !panel.classList.contains('hidden'));

  // With the brush active, the text-only fields stay out of the way.
  check('font fields are hidden while painting', d.getElementById('fontSize').closest('.side-field').classList.contains('hidden'));

  state.activeTool = 'text';
  window.__exartTest.updateBrushPanel();
  await wait(40);
  check('font fields appear for the text tool', !d.getElementById('fontSize').closest('.side-field').classList.contains('hidden'));
  check('stroke width stays hidden for the text tool', d.getElementById('strokeWidth').closest('.side-field').classList.contains('hidden'));

  state.activeTool = 'rect';
  window.__exartTest.updateBrushPanel();
  await wait(40);
  check('stroke width appears for a shape tool', !d.getElementById('strokeWidth').closest('.side-field').classList.contains('hidden'));

  // Opening one panel closes the other, so they cannot overlap on screen.
  click(d.getElementById('toolPickerBtn'), 'tool picker');
  await wait(60);
  check('opening the tool list closes the brush panel', panel.classList.contains('hidden'));
  closeAll();

  function closeAll() {
    d.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
  }

  /* ---------- 6. the eyedropper actually picks a colour ---------- */

  const layer = state.layers.find((l) => !l.isBackground && l.name !== 'Background') || state.layers[state.layers.length - 1];
  state.selectedLayerId = layer.id;
  const lctx = layer.canvas.getContext('2d');
  lctx.fillStyle = '#ff0000';
  lctx.fillRect(0, 0, 200, 200);

  state.brushColor = '#2fe6a6';
  state.activeTool = 'eyedropper';
  tapCanvas(state, 50, 50);
  await wait(120);
  check('the eyedropper picks up the colour under the cursor', state.brushColor.toLowerCase() === '#ff0000', state.brushColor);
  check('the eyedropper updates the Color swatch', d.getElementById('colorInput').value.toLowerCase() === '#ff0000',
    d.getElementById('colorInput').value);

  // Picking must not paint anything.
  const afterPick = pixelAt(layer, 50, 50);
  check('the eyedropper leaves the layer untouched', afterPick[0] === 255 && afterPick[1] === 0 && afterPick[2] === 0, afterPick.join(','));

  /* ---------- 7. bucket fill ---------- */

  lctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  lctx.fillStyle = '#ffffff';
  lctx.fillRect(0, 0, 300, 300);
  // A black wall down the middle: the fill must stop at it.
  lctx.fillStyle = '#000000';
  lctx.fillRect(140, 0, 20, 300);

  state.brushColor = '#0000ff';
  state.brushOpacity = 1;
  state.activeTool = 'bucket';
  const historyBefore = window.__exartTest.history.past.length;
  tapCanvas(state, 40, 40);
  await wait(200);

  const left = pixelAt(layer, 40, 40);
  const right = pixelAt(layer, 250, 40);
  const wall = pixelAt(layer, 150, 40);
  check('bucket fill paints the clicked region', left[2] === 255 && left[0] === 0, left.join(','));
  check('bucket fill does not cross a boundary', right[0] === 255 && right[1] === 255 && right[2] === 255, right.join(','));
  check('bucket fill leaves the boundary itself intact', wall[0] === 0 && wall[1] === 0 && wall[2] === 0, wall.join(','));
  check('bucket fill is undoable', window.__exartTest.history.past.length > historyBefore,
    `${historyBefore} -> ${window.__exartTest.history.past.length}`);

  window.__exartTest.undo();
  await wait(200);
  // Undo replaces the layer object, so read it back out of state by id
  // rather than trusting the reference captured earlier.
  const restored = state.layers.find((l) => l.id === layer.id);
  check('undo keeps the layer in place', Boolean(restored));
  const undone = pixelAt(restored, 40, 40);
  check('undo restores the pixels the bucket changed', undone[0] === 255 && undone[1] === 255 && undone[2] === 255, undone.join(','));

  // The background is locked, so a fill there must be refused rather than applied.
  const background = state.layers.find((l) => l.isBackground || l.name === 'Background');
  if (background) {
    state.selectedLayerId = background.id;
    const before = pixelAt(background, 10, 10);
    state.activeTool = 'bucket';
    tapCanvas(state, 10, 10);
    await wait(150);
    const after = pixelAt(background, 10, 10);
    check('bucket fill refuses the locked background', before.join(',') === after.join(','), after.join(','));
  } else {
    check('bucket fill refuses the locked background', true, 'no background layer');
  }

  /* ---------- 8. icons ----------
     A <use> pointing at a symbol that does not exist renders as nothing,
     which looks like a blank button rather than an error. Check every one. */

  const spriteIds = new Set(Array.from(d.querySelectorAll('symbol')).map((el) => el.id));
  click(d.getElementById('toolPickerBtn'), 'tool picker');
  await wait(60);
  const uses = Array.from(d.querySelectorAll('#toolList use'))
    .map((el) => (el.getAttribute('href') || '').replace('#', ''));
  const entries = d.querySelectorAll('#toolList .tool-option').length;
  check('every tool in the list carries an icon', uses.length === entries, `${uses.length} icons for ${entries} entries`);
  const dangling = uses.filter((id) => !spriteIds.has(id));
  check('no tool icon points at a missing symbol', dangling.length === 0, dangling.join(', '));
  const shared = uses.filter((id, i) => uses.indexOf(id) !== i);
  check('each tool has its own icon, not a recycled one', shared.length === 0, shared.join(', '));

  for (const id of ['swapToolBtn', 'toolPickerBtn', 'brushPickerBtn']) {
    const use = d.querySelector(`#${id} use`);
    const ref = use ? (use.getAttribute('href') || '').replace('#', '') : '';
    check(`the ${id} icon exists in the sprite`, spriteIds.has(ref), ref || 'no icon');
  }
  closeAll();

  /* ---------- 9. a withheld tool cannot strand the user ----------
     The engine still understands these tools, so an old project could load
     with one active - but there is no longer a button to switch away. */

  state.activeTool = 'rect';
  window.__exartTest.ensureReachableTool();
  check('an unreachable saved tool falls back to the brush', state.activeTool === 'brush', state.activeTool);

  /* ---------- 10. translation ---------- */

  const strings = fs.readFileSync(path.join(appDir, 'renderer.js'), 'utf8');
  const keys = ['sideSwap', 'sideTool', 'sideBrush', 'sideColor', 'sideOpacity', 'sideSize',
    'toolBucket', 'toolEyedropper', 'toolTransform', 'notBuilt'];
  const untranslated = keys.filter((k) => (strings.match(new RegExp(`\\b${k}:`, 'g')) || []).length < 2);
  check('every new string exists in English and Vietnamese', untranslated.length === 0, untranslated.join(', '));

  check('no errors were thrown during the run', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
