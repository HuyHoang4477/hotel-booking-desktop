"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  getInfo: () => ipcRenderer.invoke("desktop:info"),
  saveBackend: (url) => ipcRenderer.invoke("desktop:save-backend", url),
  restart: () => ipcRenderer.invoke("desktop:restart"),
  print: () => ipcRenderer.invoke("desktop:print"),
  savePdf: () => ipcRenderer.invoke("desktop:pdf"),
  openPayment: (url) => ipcRenderer.invoke("desktop:payment", url),
});
