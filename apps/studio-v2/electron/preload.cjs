const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studioV2', {
  pickFolder: () => ipcRenderer.invoke('studio-v2:pick-folder'),
});
