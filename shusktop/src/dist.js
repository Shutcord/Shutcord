/*
 * Shusktop, Shutcord in its own app
 * Copyright (c) 2026 Shutcord and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const { app, net } = require("electron");
const fs = require("fs");
const path = require("path");

const REPO = "Shutcord/Shutcord";
const BASE = `https://github.com/${REPO}/releases/download/devbuild/`;

// file in the release -> name it gets on disk
const FILES = {
    "shutcordDesktopMain.js": "shutcordDesktopMain.js",
    "shutcordDesktopPreload.js": "shutcordDesktopPreload.js",
    "shutcordDesktopRenderer.js": "shutcordDesktopRenderer.js",
    // the release does not ship a separate css for the app, the normal one is the same file
    "renderer.css": "shutcordDesktopRenderer.css"
};

const distDir = () => path.join(app.getPath("userData"), "shutcord");
const versionFile = () => path.join(distDir(), "version.txt");

const installedVersion = () => {
    try { return fs.readFileSync(versionFile(), "utf8").trim(); } catch { return ""; }
};

const complete = () => Object.values(FILES).every(f => fs.existsSync(path.join(distDir(), f)));

async function latestVersion() {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/tags/devbuild`, { headers: { accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    // the release title ends with the build hash, like "DevBuild 00942dc"
    return String((await res.json()).name ?? "").trim();
}

async function download(file, to) {
    const res = await net.fetch(BASE + file);
    if (!res.ok) throw new Error(`Could not download ${file} (${res.status})`);
    fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
}

/**
 * Makes sure the Shutcord build is on disk and up to date.
 * Returns what happened so the app can tell the user: "ready", "updated" or "offline"
 */
async function ensureDist() {
    fs.mkdirSync(distDir(), { recursive: true });

    let latest;
    try {
        latest = await latestVersion();
    } catch (e) {
        if (complete()) return "offline";
        throw new Error("Shutcord could not be downloaded. Check your internet connection and start Shusktop again.\n\n" + e.message);
    }

    if (complete() && latest && installedVersion() === latest) return "ready";

    // download everything to temp names first so a broken download never replaces a working build
    const temps = [];
    try {
        for (const [file, name] of Object.entries(FILES)) {
            const tmp = path.join(distDir(), name + ".part");
            await download(file, tmp);
            temps.push([tmp, path.join(distDir(), name)]);
        }
    } catch (e) {
        for (const [tmp] of temps) fs.rmSync(tmp, { force: true });
        if (complete()) return "offline";
        throw e;
    }

    for (const [tmp, final] of temps) fs.renameSync(tmp, final);
    fs.writeFileSync(versionFile(), latest);
    return "updated";
}

module.exports = { hasDist: complete, ensureDist, distDir, installedVersion, latestVersion };
