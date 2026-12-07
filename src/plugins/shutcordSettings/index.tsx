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

import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { disableStyle, enableStyle } from "@api/Styles";
import { BackupRestoreIcon, BadgeIcon, CloudIcon, MainSettingsIcon, PaintbrushIcon, PluginsIcon, UpdaterIcon } from "@components/Icons";
import { BackupAndRestoreTab, CloudTab, CustomBadgesTab, EnabledPluginsTab, PluginsTab, ShutcordTab, ThemesTab, UpdaterTab } from "@components/settings/tabs";
import SettingsPlugin from "@plugins/_core/settings";
import { Devs } from "@utils/constants";
import { shouldShowContributorBadge } from "@utils/misc";
import { setSettingsOpener } from "@utils/shutcordSettingsLink";
import { getTierSlots } from "@utils/sponsorState";
import definePlugin, { OptionType } from "@utils/types";
import { createRoot, UserStore } from "@webpack/common";
import type { ComponentType } from "react";

import style from "./style.css?managed";
import { AccountPage, PrivacyPage } from "./DiscordPages";
import { RebrandPage, rebrandSections } from "./RebrandTab";
import { SettingsWindow, WindowTab } from "./Window";

const settings = definePluginSettings({
    enabled: {
        type: OptionType.BOOLEAN,
        description: "Open the Shutcord pages (Shutcord, Plugins, Themes, Updater, Cloud, Backup) in the custom Shutcord settings window",
        default: true
    }
});

// Discord pages that stay Discord's own: a click opens them in Discord's settings
const DISCORD_LINKS: [string, string][] = [
    ["profiles", "Profiles"], ["notifications", "Notifications"], ["devices", "Devices"], ["connections", "Connections"],
    ["appearance", "Appearance"], ["accessibility", "Accessibility"], ["voice_and_video", "Voice & Video"], ["chat", "Chat"],
    ["text_and_images", "Text & Images"], ["keybinds", "Keybinds"], ["advanced", "Advanced"]
];

function tabs(): WindowTab[] {
    const id = UserStore.getCurrentUser()?.id ?? "";
    const list: (WindowTab | false)[] = [
        { key: "main", group: "Shutcord", title: "Shutcord", Component: ShutcordTab, Icon: MainSettingsIcon },
        { key: "plugins", group: "Extend", title: "Plugins", Component: PluginsTab, Icon: PluginsIcon },
        { key: "enabled", group: "Extend", title: "Enabled Plugins", Component: EnabledPluginsTab, Icon: PluginsIcon },
        { key: "themes", group: "Extend", title: "Themes", Component: ThemesTab, Icon: PaintbrushIcon },
        (getTierSlots(id) > 0 || shouldShowContributorBadge(id)) && { key: "badges", group: "Extend", title: "Badges", Component: CustomBadgesTab, Icon: BadgeIcon },
        !IS_UPDATER_DISABLED && !!UpdaterTab && { key: "updater", group: "System", title: "Updater", Component: UpdaterTab as ComponentType, Icon: UpdaterIcon },
        { key: "cloud", group: "System", title: "Cloud", Component: CloudTab, Icon: CloudIcon },
        { key: "backup", group: "System", title: "Backup & Restore", Component: BackupAndRestoreTab, Icon: BackupRestoreIcon },
    ];
    if (isPluginEnabled("ShutcordRebrand")) {
        for (const sec of rebrandSections()) {
            list.push({ key: "rb_" + sec.id, group: "Shutcord Rebrand", title: sec.title, Component: () => <RebrandPage id={sec.id} />, Icon: PaintbrushIcon });
        }
    }
    // Discord's own settings, as a group of this window: rebuilt pages first, then links to the rest
    list.push(
        { key: "d_account", group: "Discord", title: "Account", Component: AccountPage },
        { key: "d_privacy", group: "Discord", title: "Data & Privacy", Component: PrivacyPage }
    );
    for (const [route, title] of DISCORD_LINKS) list.push({ key: "d_" + route, group: "Discord", title, route, Component: () => null });
    for (const e of SettingsPlugin.customEntries) list.push({ key: "x_" + e.key, group: "Extend", title: e.title, Component: e.Component, Icon: e.Icon });
    const order = ["Shutcord", "Shutcord Rebrand", "Discord", "Extend", "System"];
    return (list.filter(Boolean) as WindowTab[]).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

let host: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

function nativeLayer() {
    return document.querySelector<HTMLElement>('[class*="layer_"]:not([class*="baseLayer_"]) [class*="modalContentInner_"]');
}

function closeNative() {
    const el = nativeLayer();
    const btn = el?.closest<HTMLElement>('[class*="layer_"]')?.querySelector<HTMLElement>('[aria-label="Close"]');
    if (btn) btn.click();
    else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
}

function close(also: boolean) {
    if (!host) return;
    const h = host, r = root;
    host = null; root = null;
    document.documentElement.removeAttribute("data-sc-sw");
    document.removeEventListener("keydown", onKey, true);
    h.classList.add("out");
    setTimeout(() => { r?.unmount(); h.remove(); }, 170);
    if (also && nativeLayer()) closeNative();
}

function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    // a modal opened from a tab (plugin settings, say) takes Escape first
    if (document.querySelector('[class*="layerContainer_"] [role="dialog"]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close(true);
}

function last(list: WindowTab[]) {
    try {
        const k = localStorage.getItem("sc-sw-last");
        if (k && list.some(t => t.key === k)) return k;
    } catch { /* storage can be unavailable */ }
    return list[0].key;
}

export function openShutcordSettings(key?: string) {
    const list = tabs();
    if (key === "rebrand") key = list.find(t => t.key.startsWith("rb_"))?.key;
    if (host) {
        host.dispatchEvent(new CustomEvent("sc-sw-goto", { detail: key }));
        return;
    }
    host = document.createElement("div");
    host.id = "sc-set";
    document.body.append(host);
    root = createRoot(host);
    root.render(<SettingsWindow tabs={list} initial={key ?? last(list)} onClose={close} host={host} />);
    document.documentElement.dataset.scSw = "";
    document.addEventListener("keydown", onKey, true);
}

function pick(e: Event) {
    if (!settings.store.enabled || host) return;
    const tab = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[role="tab"]');
    if (!tab) return;
    // climb to the part of the sidebar that holds the "Shutcord Settings" header
    let side: HTMLElement | null = tab.parentElement;
    for (let i = 0; i < 10 && side && !(side.textContent ?? "").includes("Shutcord Settings"); i++) side = side.parentElement;
    if (!side) return;
    const label = (tab.textContent ?? "").trim();
    if (label === "Rebrand" && (side.textContent ?? "").includes("Shutcord Rebrand")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openShutcordSettings("rebrand");
        return;
    }
    const hit = tabs().find(t => t.title === label && t.group !== "Shutcord Rebrand");
    if (!hit) return;
    // only entries below the "Shutcord Settings" header
    const header = [...side.querySelectorAll<HTMLElement>("*")].find(n => n.children.length === 0 && (n.textContent ?? "").trim() === "Shutcord Settings");
    if (header && !(header.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openShutcordSettings(hit.key);
}

function onKeyTab(e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") pick(e);
}

export default definePlugin({
    name: "ShutcordSettings",
    description: "A custom Shutcord settings window with its own sidebar, search, animations and glass",
    tags: ["Appearance"],
    authors: [Devs.Shutcord],
    // always on, so Discord's own entries can hand over to the window (the "enabled" setting still switches it off)
    required: true,
    dependencies: ["UserSettingsAPI"],
    settings,

    start() {
        enableStyle(style);
        setSettingsOpener(tab => {
            if (!settings.store.enabled) return false;
            openShutcordSettings(tab);
            return true;
        });
        document.addEventListener("click", pick, true);
        document.addEventListener("keydown", onKeyTab, true);
    },

    stop() {
        document.removeEventListener("click", pick, true);
        document.removeEventListener("keydown", onKeyTab, true);
        setSettingsOpener(null);
        close(false);
        disableStyle(style);
    }
});
