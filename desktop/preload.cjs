const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aetheria', {
  quit: () => ipcRenderer.send('quit'),
  setFullscreen: (on) => ipcRenderer.send('fullscreen', on === true),
});
