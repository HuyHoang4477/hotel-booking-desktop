"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  getInfo: () => ipcRenderer.invoke("desktop:info"),
  print: () => ipcRenderer.invoke("desktop:print"),
  savePdf: () => ipcRenderer.invoke("desktop:pdf"),
  openPayment: (url) => ipcRenderer.invoke("desktop:payment", url),
});
