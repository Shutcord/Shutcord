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
import { disableStyle, enableStyle, managedStyleRootNode } from "@api/Styles";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import { createSheet } from "@utils/sheet";
import definePlugin, { OptionType } from "@utils/types";

import style from "./theme.css?managed";

const MARK = "https://raw.githubusercontent.com/Shutcord/Shutcord/main/assets/icon-mark-128.png";

const homeSheet = createSheet("sc-rebrand-home");
let vars: HTMLStyleElement | undefined;

// bg0 (deepest) to bg5 (highest), then the three text tones
const PRESETS: Record<string, string[]> = {
    graphite: ["#0d0d0f", "#111113", "#161618", "#1c1c1f", "#232327", "#2b2b30", "#e4e4e7", "#a1a1aa", "#71717a"],
    oled: ["#000000", "#050505", "#0a0a0a", "#111111", "#181818", "#202020", "#e8e8e8", "#a0a0a0", "#6e6e6e"],
    slate: ["#0e1116", "#12161c", "#171c23", "#1d232b", "#252c35", "#2e3641", "#e2e8f0", "#9aa7b8", "#6b7788"],
    mocha: ["#110e0d", "#161211", "#1b1615", "#221c1a", "#2a2321", "#332b28", "#ece4df", "#b0a39b", "#7d716a"],
    forest: ["#0b100d", "#0f1511", "#141b16", "#1a221c", "#212b24", "#29342c", "#e0eae2", "#9bad9f", "#6a7a6e"],
    plum: ["#100d12", "#150f18", "#1a141d", "#211a25", "#29212e", "#322937", "#eae2ee", "#ab9fb3", "#7a6e82"]
};

const HIDES: Record<string, string> = {
    hideMembers: '[class*="membersWrap"]',
    hideServerList: 'nav[aria-label="Servers sidebar"], [class*="guilds_"]',
    hideChannelList: 'div[class^="sidebar_"]',
    hideSearch: '[class*="toolbar_"] [class*="search"]',
    hideNitroShop: 'a[href="/shop"], [data-list-item-id$="___shop"], [data-list-item-id$="___nitro"], [data-list-item-id*="quests"], [class*="premiumPromo"]',
    hideActiveNow: '[class*="nowPlayingColumn"], [class*="activityFeed"]',
    hideTypingBar: '[class*="typing_"]',
    hideVoiceButtons: '[class*="panels_"] [class*="actionButtons"]'
};

function hex(v: string, fallback: string) {
    return /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim()) ? (v.trim().startsWith("#") ? v.trim() : "#" + v.trim()) : fallback;
}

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
    faviconEl = document.createElement("link");
    faviconEl.rel = "icon";
    faviconEl.href = MARK;
    document.head.append(faviconEl);
}

function restoreText() {
    for (const n of touched) {
        const o = originals.get(n);
        if (o != null && n.isConnected) n.nodeValue = o;
    }
    touched.clear();
}

function applyText() {
    if (settings.store.replaceText) {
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
}

function applyVars() {
    vars ??= createAndAppendStyle("shutcord-theme-vars", managedStyleRootNode);
    const s = settings.store;
    const p = PRESETS[s.preset] ?? PRESETS.graphite;
    const accent = hex(s.accent, "#8ea2ff");
    const border = s.borders === "none" ? "transparent" : s.borders === "strong" ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.07)";
    const strong = s.borders === "none" ? "transparent" : s.borders === "strong" ? "rgba(255,255,255,.26)" : "rgba(255,255,255,.12)";

    let css = `:root{--sc-radius:${s.radius}px;--sc-blur:${s.glass ? 14 : 0}px;--sc-accent:${accent};`
        + `--sc-bg-0:${p[0]};--sc-bg-1:${p[1]};--sc-bg-2:${p[2]};--sc-bg-3:${p[3]};--sc-bg-4:${p[4]};--sc-bg-5:${p[5]};`
        + `--sc-text:${p[6]};--sc-text-dim:${p[7]};--sc-text-faint:${p[8]};--sc-line:${border};--sc-line-strong:${strong};}`;

    const hide = Object.keys(HIDES).filter(k => (s as any)[k]).map(k => HIDES[k]);
    if (hide.length) css += `${hide.join(",")}{display:none !important;}`;
    vars.textContent = css;

    const root = document.documentElement;
    root.dataset.scPopup = s.popup;
    root.dataset.scSettings = s.settingsLayout;
    root.dataset.scMotion = s.animations ? "on" : "off";
    root.dataset.scFx = s.effects;

    homeSheet.set(s.homeIcon
        ? `[data-list-item-id="guildsnav___home"] svg { opacity: 0 !important; }
[data-list-item-id="guildsnav___home"] [class*="childWrapper"] {
    background: center / 62% no-repeat url(${MARK}) !important;
    background-color: transparent !important;
}`
        : "");
}

function applyAll() {
    applyVars();
    applyText();
    applyTitle();
    applyFavicon();
}

const apply = () => applyAll();
const renamed = () => { restoreText(); applyAll(); };

const settings = definePluginSettings({
    preset: {
        type: OptionType.SELECT,
        description: "Colour palette",
        options: [
            { label: "Graphite (default)", value: "graphite", default: true },
            { label: "OLED black", value: "oled" },
            { label: "Slate blue", value: "slate" },
            { label: "Mocha", value: "mocha" },
            { label: "Forest", value: "forest" },
            { label: "Plum", value: "plum" }
        ],
        onChange: apply
    },
    accent: {
        type: OptionType.STRING,
        description: "Accent colour as hex, for example #8ea2ff or #34d399. Used for the focus ring, text selection and scrollbar hover",
        default: "#8ea2ff",
        onChange: apply
    },
    effects: {
        type: OptionType.SELECT,
        description: "Motion effects: lifting icons, pressed buttons, fading messages and rising reactions",
        options: [
            { label: "Full", value: "full", default: true },
            { label: "Subtle (fewer animations)", value: "subtle" },
            { label: "Off", value: "off" }
        ],
        onChange: apply
    },
    radius: {
        type: OptionType.SLIDER,
        description: "Corner roundness of popups, menus and cards",
        markers: [0, 4, 8, 12, 16, 20, 24],
        default: 8,
        stickToMarkers: false,
        onChange: apply
    },
    borders: {
        type: OptionType.SELECT,
        description: "Outline strength around popups and cards",
        options: [
            { label: "None", value: "none" },
            { label: "Soft", value: "soft", default: true },
            { label: "Strong", value: "strong" }
        ],
        onChange: apply
    },
    glass: {
        type: OptionType.BOOLEAN,
        description: "Frosted glass blur behind popups, menus and tooltips",
        default: true,
        onChange: apply
    },
    popup: {
        type: OptionType.SELECT,
        description: "How popups, menus and modals appear",
        options: [
            { label: "Pop (scale in)", value: "pop", default: true },
            { label: "Slide up", value: "slide" },
            { label: "Fade", value: "fade" },
            { label: "None", value: "none" }
        ],
        onChange: apply
    },
    settingsLayout: {
        type: OptionType.SELECT,
        description: "Look of Discord's settings window",
        options: [
            { label: "Cards (new)", value: "cards", default: true },
            { label: "Plain", value: "plain" }
        ],
        onChange: apply
    },
    animations: {
        type: OptionType.BOOLEAN,
        description: "Hover and popup animations. Turn off for an instant, static interface",
        default: true,
        onChange: apply
    },
    appName: {
        type: OptionType.STRING,
        description: "The name that replaces 'Discord' in the interface",
        default: "Shutcord",
        onChange: renamed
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
    },
    hideMembers: { type: OptionType.BOOLEAN, description: "Hide the member list", default: false, onChange: apply },
    hideServerList: { type: OptionType.BOOLEAN, description: "Hide the server list", default: false, onChange: apply },
    hideChannelList: { type: OptionType.BOOLEAN, description: "Hide the channel list", default: false, onChange: apply },
    hideSearch: { type: OptionType.BOOLEAN, description: "Hide the search box in the top bar", default: false, onChange: apply },
    hideNitroShop: { type: OptionType.BOOLEAN, description: "Hide the Nitro, Shop and Quests entries", default: false, onChange: apply },
    hideActiveNow: { type: OptionType.BOOLEAN, description: "Hide the Active Now column", default: false, onChange: apply },
    hideTypingBar: { type: OptionType.BOOLEAN, description: "Hide the 'someone is typing' line", default: false, onChange: apply },
    hideVoiceButtons: { type: OptionType.BOOLEAN, description: "Hide the mute, deafen and settings buttons at the bottom left", default: false, onChange: apply }
});

export default definePlugin({
    name: "ShutcordRebrand",
    description: "The full Shutcord rebrand in one plugin: a modern animated interface with soft rounded menus, palettes and accent, a card-style settings window, hide switches, and Shutcord naming and icons in place of Discord's. Turn it off to get plain Discord back",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    start() {
        enableStyle(style);
        applyAll();
        titleObserver = new MutationObserver(applyTitle);
        const t = document.querySelector("title");
        if (t) titleObserver.observe(t, { childList: true, characterData: true, subtree: true });
    },

    stop() {
        disableStyle(style);
        observer?.disconnect();
        observer = undefined;
        titleObserver?.disconnect();
        titleObserver = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        pending.clear();
        restoreText();
        homeSheet.clear();
        vars?.remove();
        vars = undefined;
        faviconEl?.remove();
        faviconEl = undefined;
        document.title = document.title.replace(settings.store.appName.trim() || "Shutcord", "Discord");
        const d = document.documentElement.dataset;
        delete d.scPopup;
        delete d.scSettings;
        delete d.scMotion;
        delete d.scFx;
    }
});
