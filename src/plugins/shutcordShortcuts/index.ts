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

import { definePluginSettings, Settings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";

const PALETTES = ["graphite", "oled", "slate", "mocha", "forest", "plum"];

function theme(): Record<string, any> {
    return (Settings.plugins as any).ShutcordRebrand;
}

function flip(key: string) {
    const t = theme();
    if (t) t[key] = !t[key];
}

const settings = definePluginSettings({
    zenHidesSearch: {
        type: OptionType.BOOLEAN,
        description: "Zen mode (Ctrl+Alt+Z) also hides the search box",
        default: true
    }
});

function onKey(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || !e.altKey || e.shiftKey) return;
    const t = theme();
    if (!t) return;

    switch (e.code) {
        case "KeyM": flip("hideMembers"); break;
        case "KeyS": flip("hideServerList"); break;
        case "KeyL": flip("hideChannelList"); break;
        case "KeyP": {
            const i = PALETTES.indexOf(t.preset);
            t.preset = PALETTES[(i + 1) % PALETTES.length];
            break;
        }
        case "KeyF": {
            const order = ["full", "subtle", "off"];
            t.effects = order[(order.indexOf(t.effects) + 1) % order.length];
            break;
        }
        case "KeyZ": {
            const on = !(t.hideMembers && t.hideServerList && t.hideChannelList);
            t.hideMembers = t.hideServerList = t.hideChannelList = on;
            if (settings.store.zenHidesSearch) t.hideSearch = on;
            break;
        }
        default: return;
    }
    e.preventDefault();
}

export default definePlugin({
    name: "ShutcordShortcuts",
    description: "Keyboard shortcuts for the Shutcord look. Ctrl+Alt+M members, Ctrl+Alt+S server list, Ctrl+Alt+L channel list, Ctrl+Alt+Z zen mode (hides all of them), Ctrl+Alt+P next palette, Ctrl+Alt+F cycle effects. Needs ShutcordRebrand",
    tags: ["Shortcuts", "Appearance"],
    authors: [Devs.Shutcord],
    settings,

    start() {
        document.addEventListener("keydown", onKey);
    },

    stop() {
        document.removeEventListener("keydown", onKey);
    }
});
