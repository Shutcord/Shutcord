/*
 * Shusktop, Shutcord in its own app
 * Copyright (c) 2026 Shutcord and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const { app, BrowserWindow, Menu, Tray, clipboard, desktopCapturer, dialog, ipcMain, nativeImage, session, shell } = require("electron");
const fs = require("fs");
const path = require("path");

const { distDir, ensureDist, hasDist, installedVersion } = require("./dist");

const CHANNELS = { stable: "https://discord.com/app", ptb: "https://ptb.discord.com/app", canary: "https://canary.discord.com/app" };
const ICON = path.join(__dirname, "tray.png");

app.setName("Shusktop");
app.commandLine.appendSwitch("enable-features", "WebRtcPipeWireCapturer,CanvasOopRasterization");
app.commandLine.appendSwitch("disable-renderer-backgrounding");

if (!app.requestSingleInstanceLock()) {
    app.quit();
    process.exit(0);
}

// settings of the app itself, Shutcord keeps its own in the ShutcordData folder
const settingsFile = path.join(app.getPath("userData"), "shusktop.json");
const defaults = { channel: "stable", minimizeToTray: true, bounds: { width: 1280, height: 800 }, maximized: false };
let settings = defaults;
try { settings = { ...defaults, ...JSON.parse(fs.readFileSync(settingsFile, "utf8")) }; } catch { }
const saveSettings = () => {
    try { fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2)); } catch { }
};

process.env.SHUTCORD_USER_DATA_DIR = path.join(app.getPath("userData"), "ShutcordData");

let win = null;
let tray = null;
let quitting = false;

// Discord blocks or limits clients that call themselves Electron
app.userAgentFallback = app.userAgentFallback.replace(/\s(Shusktop|Electron)\/\S+/g, "");

ipcMain.on("shusktop:dist", e => (e.returnValue = distDir()));
ipcMain.handle("shusktop:version", () => app.getVersion());
ipcMain.handle("shusktop:build", () => installedVersion());
ipcMain.handle("shusktop:relaunch", () => { app.relaunch(); quitting = true; app.exit(); });
ipcMain.handle("shusktop:showItemInFolder", (_, p) => shell.showItemInFolder(String(p)));
ipcMain.handle("shusktop:copyImage", (_, buffer, url) => {
    const image = nativeImage.createFromBuffer(Buffer.from(buffer));
    if (!image.isEmpty()) clipboard.writeImage(image);
    else if (url) clipboard.writeText(String(url));
});

function createWindow() {
    win = new BrowserWindow({
        ...settings.bounds,
        minWidth: 940,
        minHeight: 500,
        title: "Shusktop",
        icon: ICON,
        backgroundColor: "#0b0b0c",
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            // the preload has to load Shutcord's own preload from the downloaded folder
            sandbox: false,
            spellcheck: true
        }
    });

    if (settings.maximized) win.maximize();
    win.once("ready-to-show", () => win.show());

    win.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//.test(url)) shell.openExternal(url);
        return { action: "deny" };
    });

    win.webContents.on("will-navigate", (e, url) => {
        const host = new URL(url).hostname;
        if (host !== "discord.com" && !host.endsWith(".discord.com")) {
            e.preventDefault();
            if (/^https?:\/\//.test(url)) shell.openExternal(url);
        }
    });

    const remember = () => {
        if (!win || win.isDestroyed() || win.isMinimized()) return;
        settings.maximized = win.isMaximized();
        if (!settings.maximized) settings.bounds = win.getBounds();
        saveSettings();
    };
    win.on("resize", remember);
    win.on("move", remember);

    win.on("close", e => {
        if (quitting || !settings.minimizeToTray) return;
        e.preventDefault();
        win.hide();
    });
    win.on("closed", () => (win = null));

    win.loadURL(CHANNELS[settings.channel] ?? CHANNELS.stable);
}

function showWindow() {
    if (!win) return createWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}

function buildTray() {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 18, height: 18 }));
    tray.setToolTip("Shusktop");
    const channel = (label, key) => ({
        label, type: "radio", checked: settings.channel === key,
        click: () => { settings.channel = key; saveSettings(); win?.loadURL(CHANNELS[key]); }
    });
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: "Open Shusktop", click: showWindow },
        { type: "separator" },
        channel("Discord", "stable"),
        channel("Discord PTB", "ptb"),
        channel("Discord Canary", "canary"),
        { type: "separator" },
        {
            label: "Keep running in the tray when closed", type: "checkbox", checked: settings.minimizeToTray,
            click: item => { settings.minimizeToTray = item.checked; saveSettings(); }
        },
        {
            label: "Check for a Shutcord update", click: async () => {
                try {
                    const result = await ensureDist();
                    dialog.showMessageBox({
                        message: result === "updated" ? "Shutcord was updated. Restart Shusktop to use it." : "Shutcord is up to date.",
                        buttons: result === "updated" ? ["Restart now", "Later"] : ["OK"]
                    }).then(r => { if (result === "updated" && r.response === 0) { app.relaunch(); quitting = true; app.exit(); } });
                } catch (e) {
                    dialog.showErrorBox("Update failed", e.message);
                }
            }
        },
        { type: "separator" },
        { label: "Quit", click: () => { quitting = true; app.quit(); } }
    ]));
    tray.on("click", showWindow);
}

function buildMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
        { role: "editMenu" },
        {
            label: "View",
            submenu: [
                { role: "reload" }, { role: "forceReload" }, { role: "toggleDevTools" }, { type: "separator" },
                { role: "resetZoom" }, { role: "zoomIn", accelerator: "CommandOrControl+=" }, { role: "zoomOut" }, { type: "separator" },
                { role: "togglefullscreen" }
            ]
        },
        { role: "windowMenu" }
    ]));
}

function allowMedia() {
    const ses = session.defaultSession;

    ses.setPermissionRequestHandler((_, permission, callback) => {
        callback(["media", "notifications", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "display-capture", "mediaKeySystem"].includes(permission));
    });

    // screen sharing: shares the first screen, with system audio on Windows
    ses.setDisplayMediaRequestHandler(async (_, callback) => {
        const sources = await desktopCapturer.getSources({ types: ["screen"] });
        if (!sources.length) return callback({});
        callback({ video: sources[0], audio: process.platform === "win32" ? "loopback" : undefined });
    });
}

app.on("second-instance", showWindow);
app.on("before-quit", () => (quitting = true));
app.on("activate", showWindow);
app.on("window-all-closed", () => { if (quitting && process.platform !== "darwin") app.quit(); });

app.whenReady().then(async () => {
    // start straight from the saved copy of Shutcord, a network check before the window opens is what made it slow
    const hasCopy = hasDist();
    if (!hasCopy) {
        try {
            await ensureDist();
        } catch (e) {
            dialog.showErrorBox("Shusktop could not start", e.message);
            return app.exit(1);
        }
    }

    // Shutcord's own main process code: settings, themes, plugins and the content security policy
    try {
        require(path.join(distDir(), "shutcordDesktopMain.js"));
    } catch (e) {
        dialog.showErrorBox("Shutcord failed to load", String(e?.stack ?? e));
    }

    allowMedia();
    buildMenu();
    buildTray();
    createWindow();

    // look for a newer Shutcord in the background, it is used the next time Shusktop starts
    if (hasCopy) ensureDist().catch(() => { });
});
