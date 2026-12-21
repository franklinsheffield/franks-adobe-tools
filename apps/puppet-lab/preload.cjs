"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("lab", { send: (f) => ipcRenderer.send("frame", f), info: () => ipcRenderer.invoke("info"), copy: () => ipcRenderer.invoke("copy"), ask: (kind) => ipcRenderer.invoke("ask", kind) });
