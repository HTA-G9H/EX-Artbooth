# EX Artbooth — Mobile Port Handoff

**Source version:** 0.16.0 (desktop, Windows, Electron)
**Target:** Android + iOS, via **Capacitor**, reusing the existing web codebase
**Written:** 2026-09-26

---

## How to use this file

1. Open a new chat. **Paste the prompt in Part 1** (everything inside the box).
2. Attach or paste **`EX-Artbooth-0.16.0-source.zip`** — the whole desktop codebase, 1.5 MB.
3. If you can only paste text and not files, paste **Parts 2–7** of this document after the prompt. They contain everything the new chat needs to understand the app without reading the source.

Parts 2–7 are also a plain-English record of the project, useful on their own.

---

# Part 1 — The prompt to paste

> I want to build the mobile version of an app I already have working on Windows. It is called **EX Artbooth**, a free Photoshop / ibisPaint alternative. I am attaching the full desktop source (`EX-Artbooth-0.16.0-source.zip`).
>
> **The desktop app is already HTML + CSS + JavaScript running in Electron**, drawing to HTML Canvas. There is no framework — no React, no build step, no bundler. Three script files do everything: `app/renderer.js` (4,325 lines, the whole editor), `app/color.js` (792 lines, ICC colour engine), `app/mp4.js` (232 lines, MP4 muxer).
>
> **Target: Android and iOS, using Capacitor**, reusing this codebase rather than rewriting. The drawing engine, layer system, undo system, colour engine and MP4 muxer should carry over close to unchanged. The work is mostly: replacing the Electron desktop integration, redesigning the UI for touch, and fixing the storage layer.
>
> **Before writing any code, read the source and tell me:**
> 1. Your plan, in order, with what you will reuse verbatim vs rewrite.
> 2. Anything in my list below that you think is wrong or that you would sequence differently.
>
> **The five things that must be solved, in this order:**
>
> 1. **Storage. Do this first — it is a data-loss bug, not a feature.** Projects are currently saved into `localStorage` as base64 (keys `openpixel.projects.v1`, `.deletedProjects.v1`, `.projectFolders.v1`, `.settings.v1`). It already silently fails on desktop when the quota fills — you will see `DOMException: Could not update local project library` in the console. On mobile this is worse: iOS WKWebView can **evict localStorage entirely** under storage pressure, destroying the user's artwork. Migrate to `@capacitor/filesystem`, one file per project, with a small index. Write a migration that imports any existing localStorage projects on first run.
>
> 2. **There is no menu bar on mobile.** In desktop 0.13.0 I deliberately removed the on-screen file toolbar and moved every file command into the native Electron menu bar. On mobile that menu does not exist, so **15 commands are currently unreachable**: `home`, `new`, `open-image`, `import-layer`, `open-project`, `save-project`, `export`, `undo`, `redo`, `apply-crop`, `cancel-crop`, `resize`, `fit`, `zoom-in`, `zoom-out`. They are all already wired to named functions in an actions map in `renderer.js` (search `onMenuCommand`). You need to design mobile UI that reaches all of them. Undo and redo in particular need permanent on-screen buttons, since `Ctrl+Z` / `Ctrl+Y` do not exist on a phone.
>
> 3. **Replace the Electron bridge.** `preload.js` exposes `window.exArtboothAPI` with 9 methods, used in 15 places in `renderer.js`: `openImage`, `openProject`, `saveDataUrl` (×4), `saveText`, `chooseFolder` (×2), `listTextures` (×2), `openIccProfile` (×2), `readIccProfile` (×2), `onMenuCommand`. Keep the **same object name and the same method signatures** and reimplement the body with Capacitor plugins, so `renderer.js` barely changes. Note `fetch()` works in Capacitor (it serves over `http://localhost`), unlike Electron's `file://` — so `listTextures` can just fetch `app/textures/textures.json` directly instead of going through IPC.
>
> 4. **Touch and stylus input.** Desktop assumes a mouse: middle-drag to pan, `Ctrl+wheel` to zoom, `Tab` to swap brush/eraser, hover to show the brush ring. Mobile needs two-finger pan and pinch zoom, and the hover ring has no meaning on touch (keep it for stylus hover where supported). **Implement pen pressure** — `PointerEvent.pressure` gives you Apple Pencil and S-Pen pressure in a WebView, and the desktop app never used it. Pressure driving brush size and opacity is the single biggest quality win for a drawing app and it is currently missing. Also enlarge touch targets: the current UI uses 26–32 px buttons, which is below the 44 pt / 48 dp minimum.
>
> 5. **Memory limits.** Desktop settings are sized for a PC and will crash a phone. The undo history is capped at **40 steps / 192 MB** (`history` object in `renderer.js`) — cut this to roughly 10–15 steps and 48 MB on mobile. A single layer on the default 1440×3200 document is ~18 MB, and iOS WKWebView caps total canvas memory hard; large documents with many layers will go blank rather than error. Cap document size and layer count per platform, and test on a real low-RAM Android device, not just a simulator.
>
> **Things that should carry over unchanged — do not rewrite these:**
> - `app/color.js` — the ICC colour engine. Pure JS, no platform APIs. Verified against littleCMS; builds real ICC v2.1 profiles and embeds them as PNG `iCCP` / JPEG `APP2`. Treat it as a black box.
> - `app/mp4.js` — the MP4 muxer. Pure JS, no dependencies. Validated against mp4box.js.
> - The undo/redo engine, the layer/blend/mask compositor, the adjustment pipeline, the animation frame system.
> - The design tokens in `styles.css` (three brand colours only: green `#26c281`, black, white) and the 34-icon inline SVG sprite in `index.html`.
>
> **MP4 export — verify before relying on it.** Video export uses Chromium's WebCodecs `VideoEncoder` with H.264, no ffmpeg. Android WebView supports this. iOS WKWebView should from iOS 16.4, but **probe `VideoEncoder.isConfigSupported()` at runtime and keep the existing graceful fallback message**, do not assume. There is already a three-profile fallback chain in `exportAnimationMp4()`.
>
> **Hard constraints, carried over from the desktop app. These are not negotiable:**
> - App name is **EX Artbooth**.
> - **No AI features.** I have rejected this repeatedly.
> - **Only three colours: green, black, white.** No gradients beyond checkerboards, no pill-shaped buttons, no stock/emoji icons, consistent spacing, clear headings.
> - Background layer is always locked to the bottom and always fills the canvas.
> - Animation frame bar appears **only** for animation projects.
> - Animation FPS accepts any typed value down to 0.001.
> - Every new user-facing string must be added in **both English and Vietnamese**.
> - Never use `window.prompt()` / `alert()` — use the existing in-app modal pattern (`input-modal-overlay` + `input-modal-card`).
>
> **How I expect you to work.** The desktop app was built over many iterations and the lesson that mattered most was: *do not claim something works because it looks right — measure it.* There are 5 automated test suites in `tools/` (97 checks total) that run headless with jsdom; port them and keep them passing. But also know their limit: **jsdom does no CSS layout**, so it cannot catch a visual bug. On mobile, layout and touch are most of the risk, so plan to verify on a real device and tell me plainly what you have and have not actually tested.
>
> Start by reading the source and giving me your plan.

---

# Part 2 — What the app is

A free Photoshop / ibisPaint alternative that runs as a real installable app, not a website. Built over 16 released versions. The user is replacing ibisPaint X with it.

**Stack:** Electron 32.3.3 + electron-builder 25.1.8. Plain HTML/CSS/JS, **no framework, no bundler, no build step**. The renderer is one IIFE in `app/renderer.js`.

**Ships as:** a Windows unpacked folder (~103 MB zipped, of which ~98 MB is the Electron runtime). An NSIS installer (~60–70 MB) can only be built on Windows — `electron-builder --win nsis` fails on Linux with "wine is required".

---

# Part 3 — File map

| File | Lines | What it is |
|---|---:|---|
| `app/renderer.js` | 4,325 | The entire editor: state, tools, layers, compositing, undo, frames, export, UI, i18n |
| `app/styles.css` | 1,951 | All styling. 3-colour token system at `:root` |
| `app/index.html` | 328 | Markup + a 34-symbol inline SVG icon sprite right after `<body>` |
| `app/color.js` | 792 | ICC colour engine (see Part 6) |
| `app/mp4.js` | 232 | MP4 container muxer (see Part 6) |
| `main.js` | 216 | Electron main process: window, native menu bar, 8 IPC handlers |
| `preload.js` | 13 | `contextBridge` exposing `window.exArtboothAPI` |
| `app/textures/` | — | 16 JPG material textures + `textures.json` manifest |
| `appicons/` | — | `icon.ico` (8 sizes), `icon.png` 512×512 |
| `tools/*.js` | ~1,050 | 5 test suites + 3 build helpers (see Part 7) |

**Do not store assets in folders named `build`, `dist`, `out`, `target`, `coverage` or `node_modules`** — the workspace snapshot system excludes them and they vanish between sessions. That is why icons live in `appicons/`.

---

# Part 4 — Complete feature inventory

**Home / gallery**
- Clean recent-projects home screen. Top: Back (hidden when not needed) + title. Bottom dock: `+` create, `i` project info, `…` menu with recently-deleted projects.
- `Choose` multi-selects **projects already in the gallery** (not files from disk); selected projects can be grouped into a folder or bulk-deleted.
- `+` creates folders as well as projects; the user picks where the folder goes. Folders nest.
- Clicking a project focuses it and dims the others, showing Back, Play and Share.
- Per-type default destination folders for project / animation / image saves.

**Document & layers**
- Raster, text, shape and adjustment layers. Masks, clipping masks, alpha lock, 16 blend modes, per-layer opacity.
- Per-layer user lock (`userLocked`) blocking paint, erase, heal, clone, move, flip, invert, merge, mask, rename, adjustments, drag-reorder and delete — while still allowing select, visibility, opacity and blend changes.
- Background layer is always bottom, always fills the canvas, cannot be moved or deleted. Modes: solid colour, light checkerboard, dark checkerboard, or one of 16 textures.
- ibisPaint-style layer panel with thumbnails, drag reorder, and an icon rail.

**Tools:** Brush, Eraser, Heal, Clone, Text, Rect, Ellipse, Crop. One shared size/opacity/colour control. **Tab** swaps brush↔eraser, and jumps to brush from any other tool.

**View:** wheel = vertical pan, Shift+wheel = horizontal, Ctrl+wheel = zoom at cursor, middle-drag = free pan. Fit and zoom buttons.

**Brush cursor:** a ring at the true brush diameter, scaling with zoom, drawn on a separate overlay canvas composited with `mix-blend-mode: difference` so it inverts the artwork underneath and can never become invisible.

**Undo / redo:** `Ctrl+Z` / `Ctrl+Y`, plus Edit menu. 40 steps inside a 192 MB budget. Copy-on-write snapshots; brush strokes are compacted to the bounding box they touched, so 40 strokes on a 1440×3200 document cost ~0.15 MB instead of ~703 MB. Covers every mutation listed in Part 6.

**Animation:** frames with a bottom-centre strip, left-to-right. Adding a frame offers "new" or "duplicate previous (keeping layers)". Onion skin shows the previous frame at 80% reduced opacity. FPS accepts any typed value, minimum 0.001. Frame bar appears **only** for animation projects.

**Background across frames (0.15.0):** the Background dialog in an animation offers **This frame / All frames / Frame range (From–To, inclusive)**, with a live summary line. Reversed ranges are tolerated, out-of-range numbers clamp, and one undo reverses the whole operation.

**Export:** one `Export` command opens a dialog.
- *Basic:* PNG / JPEG / PSD / **MP4** (MP4 only for animations), transparency toggle (PNG only), super-resolution ×2, live output-size readout.
- *Colour:* RGB or grayscale; profile = sRGB / Display P3 / Adobe RGB / ProPhoto / **Load ICC profile from disk**; all four rendering intents; black point compensation. Pixels are genuinely converted and the profile is embedded.
- PSD export is **not built** — it shows a notice.
- Settings persist; the filename records the options chosen.

**Other:** English + Vietnamese UI. `.exart` project format (still opens legacy `.openpixel` / `.json`). Template picker grouped Illustration / Printable / Animation, plus custom size and import-image-using-its-dimensions.

---

# Part 5 — The platform layer you must replace

### `window.exArtboothAPI` — 9 methods, 15 call sites

| Method | Calls | Does | Capacitor replacement |
|---|---:|---|---|
| `openImage()` | 1 | Native open dialog → image | File picker plugin + Filesystem read |
| `openProject()` | 1 | Open `.exart` | File picker plugin |
| `saveDataUrl({defaultPath,dataUrl,filters})` | 4 | Write base64 to a chosen path | `@capacitor/filesystem` + `@capacitor/share`; iOS Photos needs `NSPhotoLibraryAddUsageDescription`, Android needs MediaStore for the gallery |
| `saveText({defaultPath,text,filters})` | 1 | Write a text file | Filesystem |
| `chooseFolder()` | 2 | Pick a default destination | No real equivalent on mobile — replace with app-managed folders |
| `listTextures()` | 2 | Read `textures.json` over IPC | **Just `fetch('textures/textures.json')`** — works in Capacitor |
| `openIccProfile()` | 2 | Pick an `.icc` file | File picker |
| `readIccProfile(file)` | 2 | Read profile bytes | Filesystem |
| `onMenuCommand(cb)` | 1 | Native menu → renderer | **No menu bar on mobile.** Call the same callback from your new UI |

Keep the object name and signatures identical; swap the implementation. `renderer.js` then needs almost no changes.

### The 15 orphaned menu commands

`home`, `new`, `open-image`, `import-layer`, `open-project`, `save-project`, `export`, `undo`, `redo`, `apply-crop`, `cancel-crop`, `resize`, `fit`, `zoom-in`, `zoom-out`.

All are already wired to named functions in the `actions` map inside `onMenuCommand` in `renderer.js`. You only need UI that triggers them.

### Keyboard shortcuts with no mobile equivalent

`Ctrl+Z` undo, `Ctrl+Y` redo, `Ctrl+E` export, `Ctrl+S` save project, `Ctrl+H` home, `Ctrl+N` new, `Ctrl+O` open, `Ctrl+Shift+O` import layer, `Ctrl+0` fit, `Ctrl+±` zoom, `Enter`/`Esc` crop, **`Tab` brush↔eraser**.

### Storage — fix first

Keys: `openpixel.projects.v1`, `openpixel.deletedProjects.v1`, `openpixel.projectFolders.v1`, `openpixel.settings.v1`. Projects are stored as base64 canvas data inside `localStorage`.

This **already fails on desktop** once the quota fills, silently, with `DOMException: Could not update local project library`. It has been a known unfixed bug for most of the project's life. On iOS, WKWebView may evict localStorage under storage pressure — meaning lost artwork. Move to the filesystem and keep the key names only for a one-time migration.

---

# Part 6 — Contracts and invariants that must not break

**Colour engine (`app/color.js`)**
`PROFILES` = `srgb` (D65, piecewise TRC), `display-p3` (D65, sRGB TRC), `adobe-rgb` (D65, gamma 563/256), `prophoto` (**D50**, gamma 1.8). Pipeline: sRGB decode LUT → optional linear-light luma grayscale (.2126/.7152/.0722) → `SRGB_TO_XYZ` → Bradford D65→D50 → (absolute: `diag(srcAbs/dstAbs)`) → `invert(dest.toXYZd50)` → black point compensation → `gamutMap()` → 4096-entry encode LUT. Transparent pixels are skipped. `buildICC()` writes ICC v2.1. `tagDataUrl()` inserts PNG `iCCP` after IHDR and JPEG `APP2 ICC_PROFILE\0` after SOI+APP0. Validated against littleCMS: 0–1 levels of error on all intents except `prophoto/absolute` (documented difference — lcms treats v2+`chad` profiles as pre-adapted).
*It hand-writes stored deflate blocks + adler32 for the PNG chunk on purpose, because `CompressionStream` is not always available. Do not "simplify" this.*

**Export contract**
`exportDefaults = { format:'png', transparent:false, superRes:false, colorSpace:'rgb', profile:'srgb', intent:'relative', blackPoint:true, customProfilePath:'' }`. `openExportDialog()` is async and takes no arguments — format is chosen inside the dialog. `buildExportCanvas()` → `{canvas, stats}`. Persisted at `settings.exportOptions`. A remembered `mp4` format is reset to `png` if the project is not an animation.

**Undo contract**
`history = { past, future, limit:40, budget:192MB, bytes, suspended }`. `pushHistory(label, touched)` is called **before** a command runs; `touched` is `'all'` or an array of layer ids whose pixels change — untouched layers are held by reference. `restoreState` reassigns each frame's **layers array by reference**, so anything that edits a frame other than the current one must *replace* that array, not mutate it, or undo will silently do nothing. Painting gestures call `compactStrokeHistory()` on pointer-up to shrink the snapshot to the stroke's bounding box.

**Layer lock**
`isBackgroundLayer(l)` = `l.isBackground || l.name === 'Background'`. `isLayerLocked(l)` = `l.userLocked && !isBackgroundLayer(l)`. **Do not reuse the existing `layer.locked` flag** — `isBackgroundLayer` keys off it.

**Animation**
`isAnimationProject()` = `meta.kind === 'animation'` → else category lowercased `=== 'animation'` → else `frames.length > 1`.

**i18n**
`data-i18n` sets textContent; `data-i18n-title` sets the title. **Icon-only buttons take `data-i18n-title` only** — putting `data-i18n` on an icon button makes `applyLanguage()` overwrite the SVG. Labelled icon buttons put `data-i18n` on an inner `<span>`, never on the button. Every string needs an EN and a VI entry. Status-bar messages are English-only by design.

**Design system**
`--green:#26c281`, `--green-hover:#2fd690`, `--green-press:#1ea76d`, `--black:#000`, `--white:#fff`; neutrals `--bg:#0a0a0b`, `--surface:#121314`, `--surface-2:#17181a`, `--surface-3:#1e1f22`, `--line:rgba(255,255,255,.10)`, `--text:#fff`, `--soft:rgba(255,255,255,.72)`, `--muted:rgba(255,255,255,.48)`. Spacing `--s1..--s6` = 4/8/12/16/24/32. Radii 2/4/6 px — **zero `999px`**. Green means active/interactive only; read-only values use `--soft`. Icons: `<svg class="ic"><use href="#ic-NAME"/></svg>`, 34 symbols, `stroke: currentColor`, width 1.6, no fill.

**Misc:** add a CSS rule in the same patch as any new class or `tools/check-classes.js` fails. Removing a button without removing its `addEventListener` throws at startup and gives a blank window.

---

# Part 7 — Testing

Five headless suites in `tools/`, run with jsdom + node-canvas. **97 checks, all passing at 0.16.0.**

| Suite | Checks | Covers |
|---|---:|---|
| `ui-smoke.js` | 22 | Icon sprite integrity, language switch, layer rows, lock badge, export dialog, format switch, MP4 gating, no runtime errors |
| `mp4-test.js` | 22 | MP4 container parsed back with **mp4box.js**, an independent demuxer: sample sizes, byte-identical round trip, timing, keyframes, 0.001 fps, failure modes |
| `bg-scope-test.js` | 16 | Background across frames: all three scopes, undo/redo for each, reversed range, clamping, memory sharing |
| `cursor-tool-test.js` | 21 | Tab from every tool, Tab not hijacking fields/dialogs, ring size tracking brush size, ring neutrality, overlay clearing |
| `undo-test.js` | 16 | Real pointer gestures compared pixel-by-pixel; stroke compaction (0.15 MB vs 703 MB); step cap; redo-stack clearing |

Setup: `cd /tmp && npm install jsdom canvas mp4box`, then `NODE_PATH=/tmp/node_modules node tools/<suite>.js`.

**Known limits of these tests — read this.** jsdom performs **no CSS layout**. It cannot detect overlap, collapse, or invisibility. Two real bugs shipped past a fully green suite: a home-screen title collapsing because a `120px 1fr 120px` grid had a hidden element in one track, and a scrollbar drawn on top of the layer rail's icons. Both were only found from screenshots. On mobile, layout and touch are the dominant risk, so device testing is not optional.

A second rule from the desktop project: **measure, do not eyeball.** A claim that buttons had the wrong text colour was disproved by counting pixels in a screenshot with Pillow — they were exactly `(38,194,129)` with black text.

---

# Part 8 — Known gaps and open risks

Carried over from desktop; all still true at 0.16.0.

**Missing features (ibisPaint has these, EX Artbooth does not):**
- No pressure or tilt support — stylus is treated as a mouse. *Biggest gap for a drawing app; mobile is where to fix it.*
- No selection tools at all — no lasso, magic wand, or select-and-transform.
- Transform and FX are placeholder buttons.
- No real brush engine — one round brush, no texture, scatter, or custom tips.
- PSD export is not built; PSD import does not exist either.
- MP4 share from the home screen was specified but never wired (export from inside the editor works).

**Technical debt:**
- `localStorage` storage, as described above. **Highest priority.**
- 14 npm vulnerabilities (13 high, 1 critical), never remediated.
- Status-bar messages are not translated.
- Nobody has confirmed the shipped Windows EXE launches on a clean machine that is not the developer's.

**Dead ends — do not retry these:**
- `electron-builder --win nsis` cannot run on Linux ("wine is required"). Desktop-only concern.
- `win.icon` alone does not set the EXE icon; it needs `resedit` via an `afterPack` hook. Desktop-only.
- Writing the ICC `curv` table in the encode direction (ICC curves are device→linear).
- Implementing absolute colorimetric as "omit chromatic adaptation" — 37/255 error.
- Downloading ICC profiles from `www.color.org` — it serves HTML. Use `raw.githubusercontent.com/saucecontrol/Compact-ICC-Profiles/master/profiles/`.
- `fetch()` under `file://` in Electron. **Not a problem in Capacitor.**

---

# Part 9 — Suggested build order

1. **Capacitor shell** — get the existing `app/` loading unchanged on both platforms. Expect it to look wrong and be unusable by touch. That is fine; prove the engine runs.
2. **Storage migration** to `@capacitor/filesystem`, with a localStorage importer. *Protects the user's work before anything else is built on top.*
3. **`exArtboothAPI` reimplementation** with the same 9 signatures.
4. **Mobile UI shell** — reach all 15 orphaned commands; permanent undo/redo buttons; 44 pt / 48 dp touch targets; bottom sheets instead of the desktop side panels.
5. **Touch gestures** — two-finger pan, pinch zoom, and a replacement for the `Tab` brush/eraser swap.
6. **Pen pressure** — size and opacity from `PointerEvent.pressure`. The one genuine upgrade over desktop.
7. **Memory caps** — reduce history limits, cap document size and layer count per platform, test on a low-RAM Android device.
8. **MP4 verification** on both platforms, keeping the existing fallback path.
9. Port the five test suites and keep them green.

---

*Everything in Parts 2–8 was read out of the 0.16.0 source, not recalled from memory. If something contradicts the code, the code is right.*
