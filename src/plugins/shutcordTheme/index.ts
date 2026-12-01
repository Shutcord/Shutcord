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
import definePlugin, { OptionType } from "@utils/types";

import style from "./theme.css?managed";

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

function applyVars() {
    vars ??= createAndAppendStyle("shutcord-theme-vars", managedStyleRootNode);
    const s = settings.store;
    const p = PRESETS[s.preset] ?? PRESETS.graphite;
    const accent = hex(s.accent, "#d4d4d8");
    const border = s.borders === "none" ? "transparent" : s.borders === "strong" ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.07)";
    const strong = s.borders === "none" ? "transparent" : s.borders === "strong" ? "rgba(255,255,255,.26)" : "rgba(255,255,255,.12)";

    let css = `:root{--sc-radius:${s.radius}px;--sc-blur:${s.glass ? 14 : 0}px;--sc-accent:${accent};`
        + `--sc-bg-0:${p[0]};--sc-bg-1:${p[1]};--sc-bg-2:${p[2]};--sc-bg-3:${p[3]};--sc-bg-4:${p[4]};--sc-bg-5:${p[5]};`
        + `--sc-text:${p[6]};--sc-text-dim:${p[7]};--sc-text-faint:${p[8]};--sc-line:${border};--sc-line-strong:${strong};`
        + `--sc-anim:${s.animations ? 1 : 0};}`;

    const hide = Object.keys(HIDES).filter(k => (s as any)[k]).map(k => HIDES[k]);
    if (hide.length) css += `${hide.join(",")}{display:none !important;}`;
    vars.textContent = css;

    const root = document.documentElement;
    root.dataset.scPopup = s.popup;
    root.dataset.scSettings = s.settingsLayout;
    root.dataset.scMotion = s.animations ? "on" : "off";
}

const apply = () => applyVars();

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
        description: "Accent colour as hex, for example #d4d4d8 or #5865f2. Used for text selection and the keyboard focus ring",
        default: "#d4d4d8",
        onChange: apply
    },
    radius: {
        type: OptionType.SLIDER,
        description: "Corner roundness of popups, menus and cards",
        markers: [0, 4, 8, 12, 16, 20, 24],
        default: 12,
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
    name: "ShutcordTheme",
    description: "The Shutcord look: flat one-tone palette, soft corners, frosted popups and a card-style settings window. Pick a palette, accent and corner size, and hide parts of the interface. Turn it off to get plain Discord back",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    start() {
        enableStyle(style);
        applyVars();
    },

    stop() {
        disableStyle(style);
        vars?.remove();
        vars = undefined;
        const d = document.documentElement.dataset;
        delete d.scPopup;
        delete d.scSettings;
        delete d.scMotion;
    }
});
