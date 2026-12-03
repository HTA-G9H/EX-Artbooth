# EX Artbooth

**A free drawing and image-editing app for Windows. Fully offline, no
account, no telemetry.**

Built as a PC alternative to ibisPaint X and a lighter stand-in for
Photoshop, with a complete **English and Vietnamese** interface.

![Build Windows](https://github.com/HTA-G9H/EX-Artbooth/actions/workflows/build-windows.yml/badge.svg)

> **Status: pre-1.0 and under active development.** It is genuinely usable,
> but features are still landing and the format of saved projects may change
> between versions. See [the roadmap](ROADMAP.md) for what is coming and
> [the changelog](CHANGELOG.md) for what each version added.

---

## Download

Grab the latest installer from the
[**Releases page**](https://github.com/HTA-G9H/EX-Artbooth/releases).

- `EX-Artbooth-<version>-x64.exe` — installer, the normal choice.
- `EX-Artbooth-<version>-portable.exe` — runs from a folder or a USB stick,
  installs nothing.

**Windows will warn you the first time.** The app is not code-signed — a
certificate costs a few hundred dollars a year and this is a free project —
so SmartScreen shows *"Windows protected your PC"*. Click **More info →
Run anyway**. If that is not acceptable to you, build it yourself from
source with the instructions below; the result is identical.

## What it does

**Drawing**
- Brush, eraser, bucket fill, eyedropper, text
- **Special pens**: Liquify, Lasso Fill, Lasso Eraser, Copy Pen, Parallel
  and Concentric Gradation, Edge Color
- Brush size and opacity on a bottom slider bar, with press-and-hold steppers
- Cursors shaped like the tool, colour-inverted so they stay visible on any
  artwork

**Selection**
- Magic wand with colour/alpha matching, tolerance and edge expansion
- Freehand lasso with set / add / subtract modes
- Marching-ants outline; every tool respects an active selection

**Layers**
- Unlimited layers, opacity, blend modes, lock, merge down, reorder
- Per-layer adjustments: brightness, contrast, exposure, saturation
- Backgrounds: solid colour, transparent, or textured

**Transform**
- Move, scale and rotate, scoped to a selection or the whole layer
- Six interpolation methods — Nearest Neighbor, Average Pixel, Bilinear,
  Bicubic, Lanczos 2, Lanczos 3 — all genuinely implemented, not just listed
- Step-by-step undo *inside* the transform before you commit

**Animation**
- Frame strip, onion skinning, adjustable frame rate from 0.001 fps upward
- **MP4 export** via a hand-written H.264 muxer — no ffmpeg, no downloads

**Files**
- Export PNG, JPEG, PSD and MP4
- Projects saved locally as `.exart`, with a file-backed gallery
- Non-destructive undo/redo with a memory budget

## Why it might suit you

- **It works with the WiFi off.** No network requests of any kind: no
  auto-updater, no telemetry, no crash reporter, no account.
- **Nothing leaves your machine.** Projects are plain files in your user
  folder.
- **Vietnamese throughout** — every string, not a half-translated menu.
- **Free, and open source.**

## Build it yourself

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/HTA-G9H/EX-Artbooth.git
cd EX-Artbooth
npm install
npm start
```

To produce the Windows installer yourself:

```bash
npx electron-builder --win nsis portable
```

Output lands in `release/`. Note this step only works **on Windows** —
`electron-builder` needs Wine to build an NSIS installer from Linux or
macOS. The GitHub Actions workflow in `.github/workflows/build-windows.yml`
does this automatically on every tagged release.

## Tests

There is no GUI test environment, so the suites run under jsdom with a real
canvas implementation and assert behaviour at the **pixel level** — that a
transform moved the right pixels, that Nearest Neighbor produces zero
partial alphas while Lanczos 3 produces many, that a cursor's interior is
solid white so difference-blending inverts it.

```bash
npm install --no-save jsdom canvas mp4box
npm run check            # every CSS class used actually exists
npm run ui-smoke         # app boots, icons resolve, main flows run
npm run transform-test   # and selection-test, specialpen-test, dock-test, ...
```

All fifteen suites must pass before a release is tagged; CI runs them on
every push.

**What the tests cannot see:** jsdom performs no CSS layout and ignores
`mix-blend-mode`, so overlapping panels and the cursor inversion are
invisible to it. Those are checked by eye using the preview generators in
`tools/` (`npm run cursor-preview`, `npm run dock-preview`).

## Project layout

```
app/            renderer, styles, markup, fonts, textures, QR assets
  renderer.js   the editor itself
  color.js      colour conversion and ICC handling
  mp4.js        H.264 MP4 muxer
main.js         Electron main process and IPC
preload.js      the context bridge
tools/          test suites and preview/asset generators
appicons/       application icon artwork
```

## Contributing

Issues and pull requests are welcome. Two house rules:

1. **Tests prove behaviour, not structure.** Assert the pixels changed, not
   that a function was called.
2. **Every user-facing string needs English *and* Vietnamese.** The suites
   check this and will fail the build.

## Licence

**GNU General Public License v3.0 or later** — see [LICENSE](LICENSE).

In plain terms: you may use, study, modify and redistribute this freely,
including commercially. If you distribute a modified version, you must
release your source under the GPL too. Nobody can take this code, close it
up and sell it as their own.

Third-party components keep their own licences, all GPL-compatible:

| Component | Licence |
| --- | --- |
| Electron | MIT |
| Chromium | BSD-3-Clause (notices ship inside the build) |
| Hanken Grotesk (UI font) | SIL OFL 1.1 — [`app/fonts/OFL.txt`](app/fonts/OFL.txt) |

The font is bundled, not merged into the program, so it stays under the OFL
and the GPL does not apply to it. If you fork this and change the font, keep
`OFL.txt` with whatever font files you ship.

## Support

EX Artbooth is free. If it is useful to you, there is a **donation 🍫**
button in the app with MoMo and PayPal — it buys chocolate for whoever is
awake at 3am fixing the undo stack.
