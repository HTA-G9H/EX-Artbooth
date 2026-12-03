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
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('exArtboothAPI', {
  openImage: () => ipcRenderer.invoke('dialog:openImage'),
  openProject: () => ipcRenderer.invoke('dialog:openProject'),
  saveDataUrl: (payload) => ipcRenderer.invoke('dialog:saveDataUrl', payload),
  saveText: (payload) => ipcRenderer.invoke('dialog:saveText', payload),
  chooseFolder: () => ipcRenderer.invoke('dialog:chooseFolder'),
  listTextures: () => ipcRenderer.invoke('textures:list'),
  openIccProfile: () => ipcRenderer.invoke('icc:open'),
  readIccProfile: (file) => ipcRenderer.invoke('icc:read', file),
  readLibrary: () => ipcRenderer.invoke('library:read'),
  writeLibrary: (payload) => ipcRenderer.invoke('library:write', payload),
  readProjectFile: (id) => ipcRenderer.invoke('project:read', id),
  writeProjectFile: (payload) => ipcRenderer.invoke('project:write', payload),
  deleteProjectFiles: (ids) => ipcRenderer.invoke('project:delete', ids),
  openDonationLink: (key) => ipcRenderer.invoke('donate:open', key),
  onMenuCommand: (callback) => ipcRenderer.on('menu-command', (_event, command) => callback(command))
});
