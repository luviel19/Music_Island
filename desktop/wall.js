const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('watch',fn=>ipcRenderer.on('frame',(_,frame)=>fn(frame)));