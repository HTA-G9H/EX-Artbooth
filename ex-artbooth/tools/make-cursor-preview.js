/* make-cursor-preview.js
 *
 * Renders every tool cursor over artwork so the shapes and the inversion can
 * actually be judged. No test can do this: jsdom never applies
 * mix-blend-mode, so the inverting effect is invisible to the suites.
 *
 * The cursor paths are read out of renderer.js and re-used here, so the
 * preview cannot drift from the app by being drawn twice.
 *
 *   node tools/make-cursor-preview.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app/renderer.js'), 'utf8');

/* Lift the two shape tables verbatim. */
function lift(name) {
  const start = src.indexOf(`const ${name} = {`);
  if (start === -1) throw new Error(`missing ${name}`);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(start, j + 1) + ';';
    }
  }
  throw new Error(`unbalanced ${name}`);
}

const tables = [lift('BRUSH_TIP_SHAPES'), lift('GLYPH_CURSORS'), lift('TOOL_GLYPHS')].join('\n');

const TOOLS = [
  ['brush', 'Brush', 'round tip, size 36'],
  ['eraser', 'Eraser', 'same round tip'],
  ['liquify', 'Liquify', 'size-accurate'],
  ['copyPen', 'Copy Pen', 'size-accurate'],
  ['edgeColor', 'Edge Color', 'size-accurate'],
  ['bucket', 'Bucket', 'fixed glyph'],
  ['eyedropper', 'Eyedropper', 'fixed glyph'],
  ['magic', 'Magic Wand', 'fixed glyph'],
  ['lasso', 'Lasso', 'fixed glyph'],
  ['transform', 'Transform', 'fixed glyph'],
  ['text', 'Text', 'fixed glyph'],
  ['crop', 'Crop', 'fixed glyph'],
  ['gradationParallel', 'Gradation', 'fixed glyph'],
  ['lassoFill', 'Lasso Fill', 'fixed glyph']
];

const cells = TOOLS.map(([tool, label, note]) => `
  <figure class="cell">
    <div class="art" data-tool="${tool}">
      <canvas width="240" height="150"></canvas>
    </div>
    <figcaption><b>${label}</b><span>${note}</span></figcaption>
  </figure>`).join('');

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>EX Artbooth - tool cursors</title>
<style>
  body { margin:0; padding:24px; background:#0a0a0b; color:#e9edf3;
         font-family: system-ui, sans-serif; }
  h1 { font-size:17px; margin:0 0 6px; }
  p.note { color:#8c93a1; font-size:13px; max-width:78ch; line-height:1.55; margin:0 0 18px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:14px; }
  .cell { margin:0; }
  .art { position:relative; width:240px; height:150px; border:1px solid #262a33;
         border-radius:6px; overflow:hidden; }
  .art canvas { display:block; }
  .art .cursor { position:absolute; inset:0; mix-blend-mode:difference; pointer-events:none; }
  figcaption { font-size:12px; margin-top:6px; display:flex; justify-content:space-between; gap:8px; }
  figcaption b { font-weight:600; }
  figcaption span { color:#8c93a1; }
  .sizes { display:flex; gap:14px; flex-wrap:wrap; margin-top:26px; }
</style></head><body>
<h1>Tool cursors</h1>
<p class="note">Every cursor is drawn on a difference-blended overlay, so the artwork inside it is
colour-inverted - which is what makes it readable over black, white, mid-grey and
saturated colour alike. Brush-type cursors are sized in document pixels and track
zoom, because they show the exact area that will be painted; point tools use a
fixed-size glyph. Large brushes are hollowed out so they do not black out the
area you are aiming at.</p>
<div class="grid">${cells}</div>

<h1 style="margin-top:28px">Brush size, from 6 to 220 px</h1>
<p class="note">Note where the solid disc becomes a band: past 26px radius the middle is punched
out so you can still see what you are painting over.</p>
<div class="sizes" id="sizes"></div>

<script>
${tables}

function paintArt(ctx, w, h) {
  // Bands that defeat a single-colour cursor: white, black, mid grey, colour.
  const bands = ['#ffffff', '#0b0d12', '#7f7f7f', '#26c281', '#c0392b'];
  const bw = w / bands.length;
  bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * bw, 0, bw + 1, h); });
  ctx.strokeStyle = 'rgba(128,128,128,.85)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 14 + i * 22);
    ctx.bezierCurveTo(w * 0.3, 2 + i * 22, w * 0.7, 30 + i * 22, w, 12 + i * 22);
    ctx.stroke();
  }
}

const RING = { brush:1, eraser:1, heal:1, clone:1, liquify:1, copyPen:1, edgeColor:1 };

function punchCrosshair(ctx, x, y, arm, thickness) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  ctx.fillRect(x - arm, y - thickness / 2, arm * 2, thickness);
  ctx.fillRect(x - thickness / 2, y - arm, thickness, arm * 2);
  ctx.restore();
}

function drawBrushCursor(ctx, x, y, radius, tip) {
  const shape = BRUSH_TIP_SHAPES[tip] || BRUSH_TIP_SHAPES.round;
  ctx.save();
  ctx.fillStyle = '#fff';
  if (radius >= 1.5) {
    ctx.beginPath(); shape(ctx, x, y, radius); ctx.fill();
    if (radius > 26) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); shape(ctx, x, y, radius - 10); ctx.fill();
      ctx.restore();
    }
  } else {
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  if (radius > 26) {
    ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
    punchCrosshair(ctx, x, y, 7, 1.5);
  } else if (radius >= 6) {
    punchCrosshair(ctx, x, y, Math.min(radius - 1.5, 5), 1.4);
  }
  ctx.restore();
}

function drawGlyph(ctx, x, y, name) {
  const draw = GLYPH_CURSORS[name];
  if (!draw) return;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.translate(x, y);
  ctx.beginPath();
  draw(ctx);
  ctx.fill('evenodd');
  ctx.restore();
  punchCrosshair(ctx, x, y, 2.5, 1);
}

for (const holder of document.querySelectorAll('.art')) {
  const base = holder.querySelector('canvas');
  paintArt(base.getContext('2d'), base.width, base.height);

  const cur = document.createElement('canvas');
  cur.width = base.width; cur.height = base.height;
  cur.className = 'cursor';
  holder.appendChild(cur);
  const ctx = cur.getContext('2d');

  const tool = holder.dataset.tool;
  // Three positions across the bands, so the inversion is visible on each.
  for (const x of [48, 120, 196]) {
    if (RING[tool]) drawBrushCursor(ctx, x, 75, 18, 'round');
    else drawGlyph(ctx, x, 75, TOOL_GLYPHS[tool] || 'dot');
  }
}

const sizes = document.getElementById('sizes');
for (const size of [6, 16, 36, 80, 140, 220]) {
  const wrap = document.createElement('figure');
  wrap.className = 'cell';
  const dim = Math.max(120, size + 50);
  wrap.innerHTML = '<div class="art" style="width:' + dim + 'px;height:' + dim + 'px">'
    + '<canvas width="' + dim + '" height="' + dim + '"></canvas></div>'
    + '<figcaption><b>' + size + ' px</b></figcaption>';
  sizes.appendChild(wrap);
  const holder = wrap.querySelector('.art');
  const base = holder.querySelector('canvas');
  paintArt(base.getContext('2d'), dim, dim);
  const cur = document.createElement('canvas');
  cur.width = dim; cur.height = dim; cur.className = 'cursor';
  holder.appendChild(cur);
  drawBrushCursor(cur.getContext('2d'), dim / 2, dim / 2, size / 2, 'round');
}
</script>
</body></html>`;

const out = '/home/user/ex-artbooth-cursor-preview.html';
fs.writeFileSync(out, page);
console.log(`wrote ${out} (${(page.length / 1024).toFixed(0)} KB)`);
