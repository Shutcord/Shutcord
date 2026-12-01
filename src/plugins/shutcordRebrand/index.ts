/*
 * Shutcord, a modification for Discord's desktop app
 * Copyright (c) 2026 Shutcord and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { createSheet } from "@utils/sheet";
import definePlugin, { OptionType } from "@utils/types";

const MARK = "https://raw.githubusercontent.com/Shutcord/Shutcord/main/assets/icon-mark-128.png";

const sheet = createSheet("sc-rebrand");

// Interface chrome only. Messages, names, the message box and inputs are never touched
const INCLUDE = '[class*="standardSidebarView"], [role="menu"], [role="dialog"], [class*="tooltip"], [class*="title_"], [class*="layer_"], [class*="sidebar_"], [class*="privateChannels"], [class*="peopleColumn"], [class*="container_"]';
const EXCLUDE = '[class*="markup_"], [id^="message-"], [class*="messageContent"], [class*="username"], [class*="usernameFont"], [class*="embed"], [contenteditable], textarea, input, code, pre, script, style, [class*="vc-"]';

const originals = new WeakMap<Text, string>();
const touched = new Set<Text>();
let observer: MutationObserver | undefined;
let titleObserver: MutationObserver | undefined;
let pending = new Set<Node>();
let frame = 0;
let faviconEl: HTMLLinkElement | undefined;
let oldFavicon: string | undefined;

function swap(text: string) {
    const name = settings.store.appName.trim() || "Shutcord";
    return text
        .replace(/\bDiscord(?![.\w/-])/g, name)
        .replace(/\bDISCORD(?![.\w/-])/g, name.toUpperCase());
}

function rewrite(node: Text) {
    const value = node.nodeValue;
    if (!value || !/Discord|DISCORD/.test(value)) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(EXCLUDE) || !parent.closest(INCLUDE)) return;
    const next = swap(value);
    if (next === value) return;
    if (!originals.has(node)) originals.set(node, value);
    touched.add(node);
    node.nodeValue = next;
}

function scan(root: Node) {
    if (root.nodeType === Node.TEXT_NODE) return rewrite(root as Text);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) rewrite(n as Text);
}

function flush() {
    frame = 0;
    const nodes = pending;
    pending = new Set();
    nodes.forEach(n => n.isConnected && scan(n));
}

function queue(n: Node) {
    pending.add(n);
    frame ||= requestAnimationFrame(flush);
}

function applyTitle() {
    if (!settings.store.title) return;
    const next = swap(document.title);
    if (next !== document.title) document.title = next;
}

function applyFavicon() {
    faviconEl?.remove();
    faviconEl = undefined;
    if (!settings.store.favicon) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    oldFavicon ??= link?.href;
    faviconEl = document.createElement("link");
    faviconEl.rel = "icon";
    faviconEl.href = MARK;
    document.head.append(faviconEl);
}

function apply() {
    const s = settings.store;
    sheet.set(s.homeIcon
        ? `[data-list-item-id="guildsnav___home"] svg { opacity: 0 !important; }
[data-list-item-id="guildsnav___home"] [class*="childWrapper"] {
    background: center / 62% no-repeat url(${MARK}), var(--background-base-low, #161618) !important;
}`
        : "");

    if (s.replaceText) {
        scan(document.body);
        observer ??= new MutationObserver(muts => {
            for (const m of muts) {
                if (m.type === "characterData") queue(m.target);
                else m.addedNodes.forEach(queue);
            }
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    } else {
        observer?.disconnect();
        restoreText();
    }

    applyTitle();
    applyFavicon();
}

function restoreText() {
    for (const n of touched) {
        const o = originals.get(n);
        if (o != null && n.isConnected) n.nodeValue = o;
    }
    touched.clear();
}

const settings = definePluginSettings({
    appName: {
        type: OptionType.STRING,
        description: "The name that replaces 'Discord' in the interface",
        default: "Shutcord",
        onChange: () => { restoreText(); apply(); }
    },
    replaceText: {
        type: OptionType.BOOLEAN,
        description: "Replace the word Discord with the name above in menus, settings, tooltips and dialogs. Messages and usernames are never changed",
        default: true,
        onChange: apply
    },
    homeIcon: {
        type: OptionType.BOOLEAN,
        description: "Use the Shutcord mark on the home button at the top of the server list",
        default: true,
        onChange: apply
    },
    favicon: {
        type: OptionType.BOOLEAN,
        description: "Use the Shutcord mark as the page icon",
        default: true,
        onChange: apply
    },
    title: {
        type: OptionType.BOOLEAN,
        description: "Say Shutcord instead of Discord in the window title",
        default: true,
        onChange: apply
    }
});

export default definePlugin({
    name: "ShutcordRebrand",
    description: "Rebrands the interface: the home button, page icon, window title and the word Discord in menus, settings and dialogs all say Shutcord. Pick your own name if you like",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    start() {
        apply();
        titleObserver = new MutationObserver(applyTitle);
        const t = document.querySelector("title");
        if (t) titleObserver.observe(t, { childList: true, characterData: true, subtree: true });
    },

    stop() {
        observer?.disconnect();
        observer = undefined;
        titleObserver?.disconnect();
        titleObserver = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        pending.clear();
        restoreText();
        sheet.clear();
        faviconEl?.remove();
        faviconEl = undefined;
        document.title = document.title.replace(settings.store.appName.trim() || "Shutcord", "Discord");
        void oldFavicon;
    }
});
