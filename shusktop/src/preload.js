/*
 * Shusktop, Shutcord in its own app
 * Copyright (c) 2026 Shutcord and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const { contextBridge, ipcRenderer, webFrame } = require("electron");
const fs = require("fs");
const path = require("path");

const dist = ipcRenderer.sendSync("shusktop:dist");

// what Shutcord's app build expects to find next to its own native bridge
contextBridge.exposeInMainWorld("VesktopNative", {
    app: {
        getVersion: () => "Shusktop",
        relaunch: () => ipcRenderer.invoke("shusktop:relaunch"),
        isOutdated: async () => false,
        openUpdater: () => { }
    },
    fileManager: {
        showItemInFolder: p => ipcRenderer.invoke("shusktop:showItemInFolder", p)
    },
    clipboard: {
        copyImage: (buffer, url) => ipcRenderer.invoke("shusktop:copyImage", buffer, url)
    }
});

// Shutcord's bridge to its main process (settings, themes, plugins) and then the client mod itself
require(path.join(dist, "shutcordDesktopPreload.js"));
webFrame.executeJavaScript(fs.readFileSync(path.join(dist, "shutcordDesktopRenderer.js"), "utf8"));
