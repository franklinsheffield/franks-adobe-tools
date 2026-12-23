"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("lab", { state: (s) => ipcRenderer.send("state", s), onCommand: (fn) => ipcRenderer.on("command", (e, c) => fn(c)), send: (f) => ipcRenderer.send("frame", f), info: () => ipcRenderer.invoke("info"), copy: () => ipcRenderer.invoke("copy"), ask: (kind) => ipcRenderer.invoke("ask", kind) });
