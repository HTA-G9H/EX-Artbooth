/*
 * EX Artbooth - free offline drawing and image editor
 * Copyright (C) 2026 HTA-G9H
 *
 * This program is free software: you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the
 * Free Software Foundation, either version 3 of the License, or (at your
 * option) any later version.
 *
 * This program is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General
 * Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this program. If not, see <https://www.gnu.org/licenses/>.
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#101319',
    title: 'EX Artbooth',
    icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));

  const menu = Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'Home (Recent Projects)', accelerator: 'CmdOrCtrl+H', click: () => sendMenu('home') },
        { type: 'separator' },
        { label: 'New', accelerator: 'CmdOrCtrl+N', click: () => sendMenu('new') },
        { label: 'Open Image...', accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open-image') },
        { label: 'Import Image as Layer...', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendMenu('import-layer') },
        { type: 'separator' },
        { label: 'Open EX Artbooth Project...', click: () => sendMenu('open-project') },
        { label: 'Save EX Artbooth Project...', accelerator: 'CmdOrCtrl+S', click: () => sendMenu('save-project') },
        { type: 'separator' },
        // One entry: the dialog itself carries the PNG / JPEG / PSD switch.
        { label: 'Export...', accelerator: 'CmdOrCtrl+E', click: () => sendMenu('export') },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => sendMenu('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Y', click: () => sendMenu('redo') },
        { type: 'separator' },
        { label: 'Apply Crop', accelerator: 'Enter', click: () => sendMenu('apply-crop') },
        { label: 'Cancel Crop', accelerator: 'Esc', click: () => sendMenu('cancel-crop') },
        { type: 'separator' },
        { label: 'Resize Canvas...', click: () => sendMenu('resize') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Fit to Window', accelerator: 'CmdOrCtrl+0', click: () => sendMenu('fit') },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => sendMenu('zoom-in') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => sendMenu('zoom-out') },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'About EX Artbooth', click: () => dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'EX Artbooth',
          message: 'EX Artbooth 0.27.0',
          detail: 'A free offline drawing and image editor.\n\n'
            + 'Copyright (C) 2026 HTA-G9H\n'
            + 'Licensed under the GNU General Public License v3 or later.\n'
            + 'This program comes with ABSOLUTELY NO WARRANTY. It is free\n'
            + 'software, and you are welcome to redistribute it under\n'
            + 'certain conditions; see the LICENSE file for details.\n\n'
            + 'Source: https://github.com/HTA-G9H/EX-Artbooth\n'
            + 'UI font: Hanken Grotesk, SIL OFL 1.1.\n'
            + 'Built with Electron and HTML Canvas.'
        }) }
      ]
    }
  ]);

  Menu.setApplicationMenu(menu);
}

function sendMenu(command) {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send('menu-command', command);
  }
}

function mimeFromPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.bmp') return 'image/bmp';
  return 'image/png';
}

/* The donation dialog is the only place the app reaches outside itself, and
   it opens the user's browser rather than loading anything in-app. The URL
   is allow-listed here, in the main process: the renderer cannot ask for an
   arbitrary address, so a bug or injected string in the UI cannot turn this
   into a way to launch anything. */
const DONATION_LINKS = {
  paypal: 'https://www.paypal.com/paypalme/HTAP9P'
};

ipcMain.handle('donate:open', async (_event, key) => {
  const url = DONATION_LINKS[key];
  if (!url) return { ok: false, error: 'unknown link' };
  await shell.openExternal(url);
  return { ok: true, url };
});

ipcMain.handle('textures:list', async () => {
  try {
    const manifestPath = path.join(__dirname, 'app', 'textures', 'textures.json');
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const data = JSON.parse(raw);
    const textures = Array.isArray(data.textures) ? data.textures : [];
    return textures.filter((entry) => entry && entry.id && entry.file
      && fs.existsSync(path.join(__dirname, 'app', 'textures', entry.file)));
  } catch (_err) {
    return [];
  }
});

ipcMain.handle('dialog:openImage', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open image',
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] },
      { name: 'All files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const buffer = fs.readFileSync(filePath);
  return {
    name: path.basename(filePath),
    path: filePath,
    dataUrl: `data:${mimeFromPath(filePath)};base64,${buffer.toString('base64')}`
  };
});

ipcMain.handle('dialog:openProject', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open EX Artbooth project',
    properties: ['openFile'],
    filters: [
      { name: 'EX Artbooth Project', extensions: ['exart', 'openpixel', 'json'] },
      { name: 'All files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  return {
    name: path.basename(filePath),
    path: filePath,
    text: fs.readFileSync(filePath, 'utf8')
  };
});

ipcMain.handle('dialog:chooseFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose default folder',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return { path: result.filePaths[0] };
});

ipcMain.handle('icc:open', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose an ICC colour profile',
    filters: [{ name: 'ICC Colour Profile', extensions: ['icc', 'icm'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const file = result.filePaths[0];
  try {
    const buffer = fs.readFileSync(file);
    if (buffer.length > 8 * 1024 * 1024) return { error: 'tooLarge' };
    return { path: file, name: path.basename(file), base64: buffer.toString('base64') };
  } catch (err) {
    return { error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('icc:read', async (_event, file) => {
  try {
    const buffer = fs.readFileSync(file);
    return { path: file, name: path.basename(file), base64: buffer.toString('base64') };
  } catch (err) {
    return null;
  }
});

ipcMain.handle('dialog:saveDataUrl', async (_event, payload) => {
  const { defaultPath, dataUrl, filters } = payload;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save file',
    defaultPath,
    filters: filters || [{ name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) return null;
  const base64 = dataUrl.split(',')[1];
  fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
  return { path: result.filePath };
});

ipcMain.handle('dialog:saveText', async (_event, payload) => {
  const { defaultPath, text, filters } = payload;
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save file',
    defaultPath,
    filters: filters || [{ name: 'All files', extensions: ['*'] }]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, text, 'utf8');
  return { path: result.filePath };
});


/* ---------------------------------------------------------------
   Project library on disk.

   Projects used to live in the renderer's localStorage as base64. That
   has a hard quota of a few megabytes, and when it filled the save
   failed silently -- the user lost work with only a console warning.
   Everything now lives under the app's userData folder:

     <userData>/library.json          index: metadata, folders, settings
     <userData>/projects/<id>.exart   one file per project, the heavy part

   Writes are atomic (temp file + rename) so a crash or a full disk
   cannot leave a half-written index behind.
   --------------------------------------------------------------- */

function libraryRoot() {
  return app.getPath('userData');
}
function libraryIndexPath() {
  return path.join(libraryRoot(), 'library.json');
}
function projectsDir() {
  const dir = path.join(libraryRoot(), 'projects');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function projectPath(id) {
  // Ids are generated internally, but never trust one straight from IPC.
  const safe = String(id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safe) return null;
  return path.join(projectsDir(), `${safe}.exart`);
}
function writeFileAtomic(target, contents) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, contents, 'utf8');
  fs.renameSync(temp, target);
}

const EMPTY_LIBRARY = { projects: [], deleted: [], folders: [], settings: {} };

ipcMain.handle('library:read', async () => {
  try {
    const file = libraryIndexPath();
    if (!fs.existsSync(file)) return { ...EMPTY_LIBRARY, root: libraryRoot() };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
      root: libraryRoot()
    };
  } catch (err) {
    // A corrupt index must not take the whole app down.
    return { ...EMPTY_LIBRARY, root: libraryRoot(), error: String(err.message || err) };
  }
});

ipcMain.handle('library:write', async (_event, payload) => {
  try {
    writeFileAtomic(libraryIndexPath(), JSON.stringify({
      projects: payload.projects || [],
      deleted: payload.deleted || [],
      folders: payload.folders || [],
      settings: payload.settings || {}
    }));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('project:read', async (_event, id) => {
  try {
    const file = projectPath(id);
    if (!file || !fs.existsSync(file)) return null;
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    return null;
  }
});

ipcMain.handle('project:write', async (_event, payload) => {
  try {
    const file = projectPath(payload.id);
    if (!file) return { ok: false, error: 'bad project id' };
    writeFileAtomic(file, payload.json);
    return { ok: true, bytes: Buffer.byteLength(payload.json, 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('project:delete', async (_event, ids) => {
  const list = Array.isArray(ids) ? ids : [ids];
  let removed = 0;
  list.forEach((id) => {
    try {
      const file = projectPath(id);
      if (file && fs.existsSync(file)) { fs.unlinkSync(file); removed += 1; }
    } catch (err) { /* keep going; a missing file is not an error */ }
  });
  return { removed };
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
