"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("lab", { state: (s) => ipcRenderer.send("state", s), onCommand: (fn) => ipcRenderer.on("command", (e, c) => fn(c)), send: (f) => ipcRenderer.send("frame", f), info: () => ipcRenderer.invoke("info"), copy: () => ipcRenderer.invoke("copy"), ask: (kind) => ipcRenderer.invoke("ask", kind),
  puppets: () => ipcRenderer.invoke("puppets"), savePuppet: (p) => ipcRenderer.invoke("puppet-save", p), openPuppet: (text) => ipcRenderer.invoke("puppet-open", text), removePuppet: (id) => ipcRenderer.invoke("puppet-remove", id), sharePuppet: (id) => ipcRenderer.invoke("puppet-share", id),
  clipOpen: (name) => ipcRenderer.invoke("clip-open", name), clipWrite: (bytes, at) => ipcRenderer.invoke("clip-write", bytes, at), clipClose: (whole) => ipcRenderer.invoke("clip-close", whole) });
