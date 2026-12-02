#!/usr/bin/env node
/* Project library on disk (0.17.0).
 *
 * Part A loads the REAL main.js with a stubbed `electron` module, so the
 * actual IPC handlers are exercised against a temp folder -- not a
 * reimplementation of them that could agree with a bug.
 *
 * Part B runs the renderer in jsdom with a bridge wired to those same
 * handlers, so a save really travels renderer -> IPC -> disk and back.
 *
 *   NODE_PATH=/tmp/node_modules node tools/storage-test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { JSDOM } = require('jsdom');

const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'exart-lib-'));

/* ---------------- Part A: the real main-process handlers ---------------- */

const handlers = {};
const electronStub = {
  app: {
    getPath: () => userData,
    whenReady: () => new Promise(() => {}),   // never resolves: no window is made
    on: () => {},
    quit: () => {}
  },
  BrowserWindow: Object.assign(function () {}, { getAllWindows: () => [] }),
  Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} },
  dialog: { showSaveDialog: async () => ({ canceled: true }), showOpenDialog: async () => ({ canceled: true }), showMessageBox: async () => ({}) },
  ipcMain: { handle: (channel, fn) => { handlers[channel] = fn; } }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronStub;
  return originalLoad.apply(this, arguments);
};
require(path.join(__dirname, '..', 'main.js'));
Module._load = originalLoad;

const call = (channel, arg) => handlers[channel](null, arg);

check('main.js registers the library handlers',
  ['library:read', 'library:write', 'project:read', 'project:write', 'project:delete'].every((c) => handlers[c]),
  Object.keys(handlers).join(', '));

(async () => {
  // --- empty library on a fresh install ---
  let lib = await call('library:read');
  check('a fresh install reads an empty library',
    Array.isArray(lib.projects) && lib.projects.length === 0 && lib.root === userData);

  // --- write then read the index ---
  await call('library:write', {
    projects: [{ id: 'abc123', name: 'Test project', updatedAt: 1 }],
    deleted: [], folders: [{ id: 'f1', name: 'Folder' }], settings: { lang: 'vi' }
  });
  lib = await call('library:read');
  check('the index round-trips', lib.projects.length === 1 && lib.projects[0].name === 'Test project'
    && lib.folders.length === 1 && lib.settings.lang === 'vi');

  // --- project bodies live in their own files ---
  const body = JSON.stringify({ layers: ['x'.repeat(50000)] });   // ~50 KB, over no quota
  const wrote = await call('project:write', { id: 'abc123', json: body });
  check('a project body is written to its own file', wrote.ok === true && wrote.bytes > 49000, `${wrote.bytes} bytes`);
  check('the file is where it should be', fs.existsSync(path.join(userData, 'projects', 'abc123.exart')));
  const readBack = await call('project:read', 'abc123');
  check('the project body round-trips byte for byte', readBack === body);

  // --- the index must stay small: no project body inside it ---
  const indexSize = fs.statSync(path.join(userData, 'library.json')).size;
  check('the index stays small because bodies are separate', indexSize < 1000, `${indexSize} bytes`);

  // --- a much larger project, the case localStorage could not hold ---
  const huge = JSON.stringify({ data: 'y'.repeat(12 * 1024 * 1024) });   // 12 MB
  const hugeWrite = await call('project:write', { id: 'huge1', json: huge });
  check('a 12 MB project saves without a quota error', hugeWrite.ok === true, `${(hugeWrite.bytes / 1048576).toFixed(1)} MB`);
  const hugeBack = await call('project:read', 'huge1');
  check('the 12 MB project reads back intact', hugeBack === huge);

  // --- path traversal must not escape the projects folder ---
  await call('project:write', { id: '../../escape', json: 'nope' });
  const escaped = fs.existsSync(path.join(userData, '..', '..', 'escape.exart'))
    || fs.existsSync(path.join(userData, 'escape.exart'));
  check('a malicious project id cannot escape the folder', !escaped);
  check('reading an unknown project returns null', (await call('project:read', 'does-not-exist')) === null);

  // --- deletion ---
  const del = await call('project:delete', ['abc123']);
  check('deleting removes the file', del.removed === 1 && !fs.existsSync(path.join(userData, 'projects', 'abc123.exart')));
  check('deleting something already gone is not an error', (await call('project:delete', ['abc123'])).removed === 0);

  // --- a corrupt index must not take the app down ---
  fs.writeFileSync(path.join(userData, 'library.json'), '{ this is not json');
  const broken = await call('library:read');
  check('a corrupt index degrades instead of throwing',
    Array.isArray(broken.projects) && broken.projects.length === 0 && Boolean(broken.error), broken.error);

  // --- writes are atomic: no .tmp left behind ---
  await call('library:write', { projects: [], deleted: [], folders: [], settings: {} });
  const leftovers = fs.readdirSync(userData).filter((f) => f.endsWith('.tmp'));
  check('atomic writes leave no temp files', leftovers.length === 0, leftovers.join(', '));

  /* ---------------- Part B: renderer through the real handlers ---------------- */

  const appDir = path.join(__dirname, '..', 'app');
  const indexFile = path.join(appDir, 'index.html');

  // A renderer instance wired to the same main-process handlers.
  async function launch({ seedLocalStorage } = {}) {
    // A real origin, not file://, so localStorage exists -- the migration and
    // quota cases need it. jsdom gives file:// an opaque origin with no storage.
    const dom = new JSDOM(fs.readFileSync(indexFile, 'utf8'), { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/app/index.html' });
    const { window } = dom;
    window.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 0);
    const errors = [];
    window.addEventListener('error', (e) => errors.push(String((e.error && e.error.stack) || e.message)));

    if (seedLocalStorage) {
      window.localStorage.setItem('openpixel.projects.v1', JSON.stringify(seedLocalStorage));
    }

    window.exArtboothAPI = {
      readLibrary: () => call('library:read'),
      writeLibrary: (payload) => call('library:write', payload),
      readProjectFile: (id) => call('project:read', id),
      writeProjectFile: (payload) => call('project:write', payload),
      deleteProjectFiles: (ids) => call('project:delete', ids),
      listTextures: async () => [],
      onMenuCommand: () => {}
    };

    for (const f of ['color.js', 'mp4.js', 'renderer.js']) {
      window.eval(fs.readFileSync(path.join(appDir, f), 'utf8'));
    }
    await new Promise((r) => setTimeout(r, 600));
    return { window, dom, errors };
  }

  // Start from a clean library for part B.
  await call('library:write', { projects: [], deleted: [], folders: [], settings: {} });

  const a = await launch();
  const docA = a.window.document;
  a.window.__exartTest.newProject();
  await new Promise((r) => setTimeout(r, 250));
  docA.querySelector('.create-template-project').dispatchEvent(new a.window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  a.window.__exartTest.state.projectName = 'Saved to disk';
  a.window.__exartTest.upsertCurrentProject();
  await new Promise((r) => setTimeout(r, 700));

  const afterSave = await call('library:read');
  check('saving puts the project in the on-disk index', afterSave.projects.length === 1, `${afterSave.projects.length} entries`);
  check('the index entry carries no project body', afterSave.projects.length === 1 && !afterSave.projects[0].json);
  const savedId = afterSave.projects[0] && afterSave.projects[0].id;
  check('the project body is on disk', Boolean(savedId) && fs.existsSync(path.join(userData, 'projects', `${savedId}.exart`)));
  check('the index is still small next to the artwork', fs.statSync(path.join(userData, 'library.json')).size
    < fs.statSync(path.join(userData, 'projects', `${savedId}.exart`)).size);
  check('saving produced no runtime errors', a.errors.length === 0, a.errors.slice(0, 1).join(''));

  // --- a second, independent launch must see the project: real persistence ---
  const b = await launch();
  const reopened = b.window.__exartTest.getRecentProjects();
  check('a fresh launch sees the saved project', reopened.length === 1 && reopened[0].name === 'Saved to disk',
    reopened.map((p) => p.name).join(', '));
  const bodyText = await b.window.__exartTest.readProjectBody(reopened[0]);
  check('the saved project can be read back from its file', typeof bodyText === 'string' && bodyText.length > 100,
    `${bodyText ? bodyText.length : 0} chars`);
  check('what was read back is a real project', (() => {
    try { const parsed = JSON.parse(bodyText); return Array.isArray(parsed.layers) && parsed.layers.length > 0; }
    catch (_e) { return false; }
  })());

  // --- the original bug: a full localStorage must no longer lose work ---
  const c = await launch();
  c.window.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  const docC = c.window.document;
  c.window.__exartTest.newProject();
  await new Promise((r) => setTimeout(r, 250));
  docC.querySelector('.create-template-project').dispatchEvent(new c.window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  c.window.__exartTest.state.projectName = 'Survives a full quota';
  c.window.__exartTest.upsertCurrentProject();
  await new Promise((r) => setTimeout(r, 700));
  const afterQuota = await call('library:read');
  check('a project still saves when localStorage is full',
    afterQuota.projects.some((p) => p.name === 'Survives a full quota'),
    afterQuota.projects.map((p) => p.name).join(', '));

  // --- migration of a project left behind in localStorage by an old build ---
  await call('library:write', { projects: [], deleted: [], folders: [], settings: {} });
  const legacy = [{
    id: 'legacy01', name: 'From the old build', width: 100, height: 100,
    layerCount: 1, frameCount: 1, meta: {}, updatedAt: 5, size: 20,
    json: JSON.stringify({ width: 100, height: 100, layers: [{ kind: 'raster', name: 'Layer 1' }] })
  }];
  const m = await launch({ seedLocalStorage: legacy });
  await new Promise((r) => setTimeout(r, 400));
  const migrated = await call('library:read');
  check('an old localStorage project is migrated to disk',
    migrated.projects.some((p) => p.id === 'legacy01'), migrated.projects.map((p) => p.name).join(', '));
  check('the migrated body was written to its own file', fs.existsSync(path.join(userData, 'projects', 'legacy01.exart')));
  check('the migrated index entry dropped its inline body',
    migrated.projects.every((p) => !p.json));
  check('the original localStorage copy is left intact as a safety net',
    JSON.parse(m.window.localStorage.getItem('openpixel.projects.v1')).length === 1);

  // Running again must not duplicate it.
  const m2 = await launch({ seedLocalStorage: legacy });
  await new Promise((r) => setTimeout(r, 400));
  const twice = await call('library:read');
  check('migration does not run twice', twice.projects.filter((p) => p.id === 'legacy01').length === 1,
    `${twice.projects.length} entries`);
  check('migration produced no runtime errors', m2.errors.length === 0, m2.errors.slice(0, 1).join(''));

  fs.rmSync(userData, { recursive: true, force: true });
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('harness error:', e.stack); process.exit(1); });
