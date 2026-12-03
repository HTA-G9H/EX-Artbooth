/* make-dock-preview.js
 *
 * jsdom does no CSS layout, so no test suite can see the bottom of the canvas
 * overlapping anything. This builds a self-contained page that uses the REAL
 * styles.css and the REAL markup extracted from index.html, so the geometry
 * can be judged in a browser: one mock canvas area as an animation project
 * (slider bar + frame bar + layer panel open) and one as a still project
 * (slider bar only).
 *
 *   node tools/make-dock-preview.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'app/styles.css'), 'utf8');

/* Balanced-tag extraction. Regex over nested markup has burned this project
   before; count depth instead. */
function extract(src, startMarker, tag = 'div') {
  const i = src.indexOf(startMarker);
  if (i === -1) throw new Error(`not found: ${startMarker}`);
  const open = `<${tag}`;
  const close = `</${tag}>`;
  let j = i;
  let depth = 0;
  for (;;) {
    const o = src.indexOf(open, j);
    const c = src.indexOf(close, j);
    if (c === -1) throw new Error('unbalanced');
    if (o !== -1 && o < c) { depth += 1; j = o + open.length; } else {
      depth -= 1; j = c + close.length;
      if (depth === 0) break;
    }
  }
  return src.slice(i, j);
}

const sprite = extract(html, '<svg class="icon-sprite"', 'svg');
const dock = extract(html, '<div class="bottom-dock" id="bottomDock">');
const layerPanel = extract(html, '<section id="layerPanel"', 'section')
  .replace('class="layer-panel hidden"', 'class="layer-panel"');
const fab = extract(html, '<button id="layerPanelBtn"', 'button');

/* A couple of frame thumbnails, since the strip is filled in by JS at runtime. */
const frames = [1, 2, 3].map((n) => `
  <button type="button" class="frame-chip${n === 1 ? ' active' : ''}">
    <span class="frame-chip-index">${n}</span>
  </button>`).join('');

function area(label, animation) {
  let d = dock;
  if (!animation) d = d.replace('class="frame-bar"', 'class="frame-bar hidden"');
  d = d.replace('<div id="frameStrip" class="frame-strip"></div>',
    `<div id="frameStrip" class="frame-strip">${frames}</div>`);
  return `
  <figure class="shot">
    <figcaption>${label}</figcaption>
    <section class="canvas-area mock${animation ? '' : ' no-frame-bar'}">
      <div class="mock-paper"></div>
      <div id="statusBar">brush - 1071, 972</div>
      ${d}
      ${animation ? layerPanel : fab}
    </section>
  </figure>`;
}

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>EX Artbooth - bottom dock preview</title>
<style>${css}</style>
<style>
  body { margin: 0; padding: 24px; background: #0a0a0b; color: #e9edf3;
         font-family: system-ui, sans-serif; }
  h1 { font-size: 16px; margin: 0 0 4px; }
  p.note { color: #8c93a1; font-size: 13px; max-width: 70ch; margin: 0 0 20px; }
  .shots { display: grid; gap: 24px; }
  .shot { margin: 0; }
  figcaption { font-size: 12px; color: #8c93a1; margin-bottom: 6px; }
  .canvas-area.mock { position: relative; height: 560px; border: 1px solid #262a33;
                      border-radius: 6px; overflow: hidden; }
  .mock-paper { position: absolute; left: 50%; top: 24px; transform: translateX(-50%);
                width: 300px; height: 420px; background: #fff; }
  .frame-chip { width: 54px; height: 42px; border: 1px solid #2c313b; border-radius: 4px;
                background: #15181f; color: #8c93a1; font-size: 11px; }
  .frame-chip.active { border-color: #26c281; color: #26c281; }
</style>
</head><body>
${sprite}
<h1>Bottom dock geometry</h1>
<p class="note">Real styles.css, real markup from index.html. The slider bar and the
frame bar are stacked in one flex column, so they cannot overlap; the status bar,
the layer FAB and the layer panel are offset by the measured dock height. Check
that nothing covers the frame thumbnails and that the layer panel clears the
sliders.</p>
<div class="shots">
${area('Animation project - slider bar, frame bar, layer panel open', true)}
${area('Still project - frame bar hidden, dock shrinks', false)}
</div>
<script>
  // Mirror updateDockHeight() from renderer.js.
  for (const areaEl of document.querySelectorAll('.canvas-area.mock')) {
    const dockEl = areaEl.querySelector('.bottom-dock');
    const apply = () => areaEl.style.setProperty('--dock-h',
      Math.round(dockEl.getBoundingClientRect().height) + 'px');
    apply();
    new ResizeObserver(apply).observe(dockEl);
  }
</script>
</body></html>`;

const out = path.join('/home/user', 'ex-artbooth-dock-preview.html');
fs.writeFileSync(out, page);
console.log(`wrote ${out} (${(page.length / 1024).toFixed(0)} KB)`);
