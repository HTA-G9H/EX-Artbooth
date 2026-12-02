/* Build a self-contained specimen page: the candidate faces embedded as data
   URIs, set in real EX Artbooth UI text, English and Vietnamese, at the real
   sizes the app uses (12px labels, 13px body, 15-16px headings). */
const fs = require('fs');
const fonts = JSON.parse(fs.readFileSync(`${__dirname}/fonts.json`, 'utf8'));

const notes = {
  'Hanken Grotesk': 'Closest to Degular of the five: humanist-geometric, big x-height, open apertures. Quietly friendly rather than cute. Reads cleanly at 12px.',
  'Onest': 'Geometric and even, slightly more neutral than Degular. Very steady in small UI labels; a little less character.',
  'Be Vietnam Pro': 'Drawn by a Vietnamese foundry, so the diacritics are designed rather than bolted on - the stacked marks sit tighter. Warm, slightly rounded.',
  'Nunito Sans': 'The friendliest of the five - soft, rounded terminals. Reads as approachable, arguably softer than a tool app wants.',
  'Quicksand': 'Fully rounded geometric. Very friendly, but low stroke contrast and circular forms make dense 12px UI harder to scan.'
};

const faceCss = Object.entries(fonts).map(([name, faces]) => faces.map((f) => `
@font-face {
  font-family: "${name}";
  font-style: normal;
  font-weight: ${f.w};
  src: url(data:font/woff2;base64,${f.b64}) format("woff2");
  unicode-range: ${f.ur};
}`).join('')).join('');

const sample = (name) => `
<section class="card" style="font-family: '${name}', sans-serif">
  <header>
    <h2>${name}</h2>
    <span class="tag">free &middot; open licence &middot; Vietnamese</span>
  </header>
  <p class="note">${notes[name]}</p>

  <div class="ui">
    <div class="row"><span class="lbl">Tool</span><b>Transform</b></div>
    <div class="row"><span class="lbl">Brush</span><b>Round</b></div>
    <div class="row"><span class="lbl">Blend Mode</span><b>Normal</b></div>
    <div class="sec">SELECTED LAYER</div>
    <div class="row"><span class="lbl">Layer Opacity</span><b>100%</b></div>
    <div class="status">brush &middot; 1071, 972 &nbsp;|&nbsp; Pan view vertically &middot; Ctrl + scroll to zoom</div>
  </div>

  <div class="ui vi">
    <div class="sec">LỚP ĐANG CHỌN</div>
    <div class="row"><span class="lbl">Công cụ</span><b>Biến đổi</b></div>
    <div class="row"><span class="lbl">Độ mờ lớp</span><b>100%</b></div>
    <div class="row"><span class="lbl">Chế độ hòa trộn</span><b>Bình Thường</b></div>
    <div class="row"><span class="lbl">Xóa vùng chọn</span><b>Đảo ngược</b></div>
  </div>

  <p class="dia">Tiếng Việt: ẫ ặ ệ ễ ộ ổ ờ ự ữ ỳ ỹ đ Đ — ĐƯỢC LƯU</p>
  <p class="big">Handgloves 0123456789</p>
  <p class="mix">Il1 O0 rn m — ag &amp; §</p>
</section>`;

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>EX Artbooth - UI font candidates</title>
<style>
${faceCss}
:root { --bg:#0a0a0b; --surface:#121314; --surface2:#15181f; --line:#262a33;
        --text:#e9edf3; --muted:#8c93a1; --green:#26c281; }
* { box-sizing: border-box; }
body { margin:0; padding:28px; background:var(--bg); color:var(--text);
       font-family: ui-sans-serif, system-ui, sans-serif; }
h1 { font-size:18px; margin:0 0 6px; }
.intro { color:var(--muted); font-size:13px; max-width:78ch; margin:0 0 8px; line-height:1.55; }
.intro b { color:var(--text); }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(330px,1fr));
        gap:16px; margin-top:20px; }
.card { background:var(--surface); border:1px solid var(--line); border-radius:8px; padding:16px; }
.card header { display:flex; align-items:baseline; justify-content:space-between;
               gap:8px; margin-bottom:6px; }
.card h2 { font-size:16px; margin:0; font-weight:600; }
.tag { font-size:10px; color:var(--green); letter-spacing:.04em; }
.note { font-size:12px; line-height:1.5; color:var(--muted); margin:0 0 12px; }
.ui { background:var(--surface2); border:1px solid var(--line); border-radius:6px;
      padding:10px 12px; margin-bottom:10px; }
.ui.vi { margin-bottom:12px; }
.sec { font-size:11px; letter-spacing:.08em; color:var(--muted); margin:2px 0 8px; }
.row { display:flex; justify-content:space-between; font-size:13px; padding:3px 0; }
.row .lbl { color:var(--muted); font-size:12px; }
.row b { font-weight:600; }
.status { margin-top:8px; font-size:12px; color:var(--green); }
.dia { font-size:15px; margin:10px 0 6px; }
.big { font-size:26px; margin:4px 0; font-weight:600; letter-spacing:-.01em; }
.mix { font-size:14px; color:var(--muted); margin:2px 0 0; }
</style></head><body>
<h1>UI font candidates for EX Artbooth</h1>
<p class="intro">All five are <b>free and openly licensed</b>, so they can be bundled in the
app, and all five <b>cover Vietnamese</b> — which rules out Figtree, Outfit, Urbanist and
Sora, the nearest free lookalikes to Degular, because they ship no Vietnamese subset.
Fonts are embedded in this page, so it renders with no network. Judge the small
grey labels and the Vietnamese block first: that is where UI fonts actually fail.</p>
<div class="grid">
${Object.keys(fonts).map(sample).join('\n')}
</div>
</body></html>`;

fs.writeFileSync('/home/user/ex-artbooth-font-specimen.html', page);
console.log(`wrote /home/user/ex-artbooth-font-specimen.html (${(page.length / 1024).toFixed(0)} KB)`);
