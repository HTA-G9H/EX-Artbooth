/* cursor-shape-test.js - tool-shaped, colour-inverting cursors.
 *
 * jsdom never applies mix-blend-mode, so "is it inverted on screen" cannot
 * be observed directly. What CAN be checked is the thing that makes the
 * inversion work: the overlay must be painted with solid white where the
 * cursor body is, and must be fully transparent where detail is punched
 * out, because difference-blending white flips the artwork and
 * transparency leaves it alone.
 *
 * So these checks read the actual pixels of #cursorOverlay after a real
 * pointer move, rather than inspecting the source for the right function
 * calls.
 */
const fs = require('fs');
const path = require('path');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (err) {
  console.error('jsdom is not installed. Try: NODE_PATH=/tmp/node_modules node tools/cursor-shape-test.js');
  process.exit(2);
}

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(root, 'app/renderer.js'), 'utf8');

const results = [];
function check(label, ok, detail) {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const errors = [];
  /* Same boot sequence as cursor-tool-test: outside-only + eval, then create
     a project from the template so #editorView is actually shown - drawing
     is skipped entirely while the home view is up. */
  const indexFile = path.join(root, 'app', 'index.html');
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'file://' + indexFile
  });
  const { window } = dom;
  window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
  window.addEventListener('error', (e) => errors.push(String((e.error && e.error.stack) || e.message)));
  for (const file of ['color.js', 'mp4.js', 'renderer.js']) {
    window.eval(fs.readFileSync(path.join(root, 'app', file), 'utf8'));
  }
  const d = window.document;
  const click = (el) => el && el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  await wait(300);
  window.__exartTest.newProject();
  await wait(250);
  click(d.querySelector('.create-template-project'));
  await wait(400);

  const T = window.__exartTest;
  if (!T) { console.error('harness error: __exartTest missing'); process.exit(1); }

  /* jsdom returns a zero rect for everything, so #cursorOverlay sizes itself
     to 1x1 and every drawn pixel lands outside it. Stub both the canvas area
     and the viewport, then force a resize so the overlay re-sizes. */
  for (const id of ['canvasArea', 'viewport', 'cursorOverlay']) {
    const el = d.getElementById(id);
    if (el) el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800, x: 0, y: 0 });
  }
  window.dispatchEvent(new window.Event('resize'));
  await wait(250);
  T.state.view.scale = 1;

  const overlay = d.getElementById('cursorOverlay');
  const octx = overlay.getContext('2d');

  /* ---- the overlay is difference-blended: that is what inverts ---- */

  check('the cursor overlay is difference-blended in CSS',
    /#cursorOverlay\s*{[^}]*mix-blend-mode:\s*difference/.test(css)
    || /mix-blend-mode:\s*difference/.test(css));
  check('the system cursor is hidden where ours is drawn',
    /#viewport\.brush-cursor\s*{\s*cursor:\s*none/.test(css));

  /* ---- helpers ---- */

  /* selectTool() re-fits the view, which drags the zoom down to ~0.02 in a
     laid-out-less jsdom and collapses the brush radius to a sub-pixel dot.
     Pin the zoom on every draw; the zoom-specific checks set SCALE instead. */
  let SCALE = 1;
  function moveTo(cx, cy) {
    T.state.view.scale = SCALE;
    T.state.cursorPoint = { clientX: cx, clientY: cy };
    T.drawBrushCursor();
  }

  function px(x, y) {
    const d2 = octx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    return { r: d2[0], g: d2[1], b: d2[2], a: d2[3] };
  }

  /* Count opaque white pixels in a box - that is the inverting body. */
  function solidCount(cx, cy, half) {
    const x0 = Math.max(0, Math.round(cx - half));
    const y0 = Math.max(0, Math.round(cy - half));
    const w = Math.min(overlay.width - x0, half * 2);
    const h = Math.min(overlay.height - y0, half * 2);
    if (w <= 0 || h <= 0) return 0;
    const data = octx.getImageData(x0, y0, w, h).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 200 && data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200) n += 1;
    }
    return n;
  }

  const CX = 300;
  const CY = 300;

  /* ---- 1. a round brush paints a round, filled, inverting cursor ---- */

  T.selectTool('brush');
  T.state.brushSize = 40;
  await wait(120);
  moveTo(CX, CY);

  check('the brush tip in use is round', T.activeBrushTip() === 'round', T.activeBrushTip());
  check('the brush cursor is a filled body, not an empty outline',
    solidCount(CX, CY, 24) > 600, `${solidCount(CX, CY, 24)} solid px`);

  const centre = px(CX, CY);
  const inside = px(CX + 8, CY + 8);
  const outside = px(CX + 60, CY);
  check('the interior is solid white, which difference-blending inverts',
    inside.a > 200 && inside.r > 200 && inside.g > 200 && inside.b > 200,
    `rgba(${inside.r},${inside.g},${inside.b},${inside.a})`);
  check('outside the cursor nothing is drawn, so art is untouched',
    outside.a === 0, `alpha ${outside.a}`);

  /* The crosshair is punched out so the artwork shows through un-inverted. */
  check('the centre is punched clear so the target pixel stays visible',
    centre.a < 40, `alpha ${centre.a}`);

  /* ---- 2. the shape follows the tip, and the radius follows the size ---- */

  const roundEdgeOn = px(CX, CY - 19).a;      // inside a circle of r=20
  const roundCornerOff = px(CX - 19, CY - 19).a; // a circle has no corner here
  check('a round tip is a circle, not a square',
    roundEdgeOn > 200 && roundCornerOff === 0,
    `edge ${roundEdgeOn}, corner ${roundCornerOff}`);

  T.state.brushTip = 'square';
  moveTo(CX, CY);
  const squareCorner = px(CX - 19, CY - 19).a;
  check('a square tip would fill the corners',
    squareCorner > 200, `corner alpha ${squareCorner}`);
  T.state.brushTip = 'round';

  const small = (() => { T.state.brushSize = 12; moveTo(CX, CY); return solidCount(CX, CY, 40); })();
  const large = (() => { T.state.brushSize = 44; moveTo(CX, CY); return solidCount(CX, CY, 40); })();
  check('the cursor grows with the brush size', large > small * 2, `${small} -> ${large} px`);

  /* A very large brush must not black out the whole working area. */
  T.state.brushSize = 160;
  moveTo(CX, CY);
  const hollowMiddle = px(CX + 30, CY).a;
  check('a very large brush is hollow so the artwork stays visible',
    hollowMiddle === 0, `alpha ${hollowMiddle} at 30px from centre`);
  T.state.brushSize = 24;

  /* ---- 3. every tool gets a cursor, each with its own shape ---- */

  const toolsWithCursor = ['brush', 'eraser', 'bucket', 'eyedropper', 'magic', 'lasso',
    'transform', 'text', 'liquify', 'copyPen', 'gradationParallel', 'edgeColor'];

  const signatures = new Map();
  for (const tool of toolsWithCursor) {
    T.selectTool(tool);
    await wait(60);
    moveTo(CX, CY);
    const body = solidCount(CX, CY, 26);
    check(`${tool} draws an inverting cursor`, body > 20, `${body} solid px`);

    /* Fingerprint the shape so two tools can be compared. */
    const sig = [];
    for (let a = 0; a < 16; a += 1) {
      const ang = (a / 16) * Math.PI * 2;
      sig.push(px(CX + Math.cos(ang) * 7, CY + Math.sin(ang) * 7).a > 128 ? 1 : 0);
      sig.push(px(CX + Math.cos(ang) * 11, CY + Math.sin(ang) * 11).a > 128 ? 1 : 0);
    }
    signatures.set(tool, sig.join(''));
  }

  /* The point of the feature: tools must not all look the same. */
  const pointTools = ['bucket', 'eyedropper', 'magic', 'lasso', 'transform', 'text'];
  const distinct = new Set(pointTools.map((t) => signatures.get(t)));
  check('the point tools each have a distinct shape',
    distinct.size === pointTools.length,
    `${distinct.size} distinct of ${pointTools.length}`);

  check('a glyph cursor is not just the brush circle',
    signatures.get('bucket') !== signatures.get('brush'));

  /* Glyph cursors are a fixed screen size: zoom must not inflate them. */
  T.selectTool('bucket');
  await wait(60);
  moveTo(CX, CY);
  const glyphAt1x = solidCount(CX, CY, 26);
  SCALE = 4;
  moveTo(CX, CY);
  const glyphAt4x = solidCount(CX, CY, 26);
  check('glyph cursors do not scale with zoom',
    Math.abs(glyphAt4x - glyphAt1x) < 10, `${glyphAt1x} -> ${glyphAt4x}`);

  /* Brush cursors must, because they show the painted area. */
  T.selectTool('brush');
  SCALE = 1;
  T.state.brushSize = 20;
  await wait(60);
  moveTo(CX, CY);
  const brushAt1x = solidCount(CX, CY, 60);
  SCALE = 3;
  moveTo(CX, CY);
  const brushAt3x = solidCount(CX, CY, 60);
  check('brush cursors do scale with zoom, showing the real painted area',
    brushAt3x > brushAt1x * 2, `${brushAt1x} -> ${brushAt3x}`);
  SCALE = 1;

  /* ---- 4. it goes away when it should ---- */

  T.state.isViewPanning = true;
  moveTo(CX, CY);
  check('no cursor is drawn while panning the view', solidCount(CX, CY, 40) === 0);
  T.state.isViewPanning = false;

  check('the source no longer hard-codes a single ring shape',
    /BRUSH_TIP_SHAPES/.test(rendererSrc) && /TOOL_GLYPHS/.test(rendererSrc));
  check('the brush tip buttons are wired to something',
    /\[data-brush\]/.test(rendererSrc));

  check('no errors were thrown', errors.length === 0, errors[0] || '');

  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((err) => { console.error('harness error:', err); process.exit(1); });
