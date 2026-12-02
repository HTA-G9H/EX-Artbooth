#!/usr/bin/env node
/* Renders the editor's left bar with the tool list open, using the real
 * markup and the real stylesheet, so the flyout's position can be eyeballed.
 * jsdom does no layout, so no automated suite can check this.
 *   node tools/make-toolbar-preview.js
 */
const fs = require('fs');
const path = require('path');

const appDir = path.join(__dirname, '..', 'app');
const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
const sprite = html.match(/<svg class="icon-sprite".*?<\/svg>/s)[0];
const leftbar = html.match(/<aside class="leftbar">.*?<\/aside>/s)[0];
const flyouts = html.match(/<div class="flyouts">.*?\n {6}<\/div>/s)[0];
const sliderBar = html.match(/<div class="slider-bar" id="sliderBar">.*?\n {8}<\/div>/s)[0];

const TOOLS = [
  ['Tools', [['t-brush', 'Brush', 1], ['t-eraser', 'Eraser'], ['t-bucket', 'Bucket'],
    ['t-eyedropper', 'Eyedropper'], ['t-text', 'Text'], ['t-canvas', 'Canvas']]],
  ['Planned', [['t-transform', 'Transform', 0, 1], ['t-magic', 'Magic wand', 0, 1],
    ['t-lasso', 'Lasso', 0, 1], ['t-filter', 'Filter', 0, 1], ['t-stainer', 'Stainer', 0, 1],
    ['t-blur', 'Blur', 0, 1], ['t-special', 'Special brush', 0, 1], ['t-vector', 'Vector', 0, 1],
    ['t-comic', 'Comic panel maker', 0, 1]]]
];

const items = TOOLS.map(([group, rows]) => `<div class="tool-list-head">${group}</div>` + rows.map(
  ([icon, name, active, planned]) => `<button type="button" class="tool-option${active ? ' active' : ''}${planned ? ' planned' : ''}">
    <svg class="ic"><use href="#ic-${icon}"/></svg><span class="tool-option-name">${name}</span>${planned ? '<span class="tool-badge">not built</span>' : ''}</button>`).join('')).join('');

const page = `<!doctype html><meta charset="utf-8"><title>EX Artbooth left bar</title>
<style>${css}
html, body { height: 100%; }
body { margin: 0; }
.workspace { height: 100vh; }
.preview-note { position: absolute; right: 16px; bottom: 16px; z-index: 60; color: rgba(255,255,255,.48); font: 12px system-ui, sans-serif; }
.icon-sprite { display: none; }
</style>
<body class="app">
${sprite}
<main class="workspace">
${leftbar}
${flyouts.replace('<div id="toolList" class="tool-list hidden"></div>', `<div id="toolList" class="tool-list">${items}</div>`)}
<section class="canvas-area" id="canvasArea">${sliderBar}<div id="statusBar">brush - 420, 310</div><div class="preview-note">static preview - the tool list is shown open</div></section>
<aside class="rightbar"></aside>
</main>
<script>
  // Same placement the renderer uses at open time.
  var panel = document.getElementById('toolList');
  var button = document.getElementById('toolPickerBtn');
  var host = panel.parentElement.getBoundingClientRect();
  var b = button.getBoundingClientRect();
  panel.style.left = Math.round(b.right - host.left + 8) + 'px';
  panel.style.top = Math.round(b.top - host.top) + 'px';
  button.classList.add('open');
</script>
</body>`;

const out = path.join(__dirname, '..', '..', 'ex-artbooth-toolbar-preview.html');
fs.writeFileSync(out, page);
console.log('wrote ' + out);
