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

import { plugins } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { disableStyle, enableStyle, managedStyleRootNode } from "@api/Styles";
import { UserAreaButton, UserAreaRenderProps } from "@api/UserArea";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { openPluginModal } from "@components/settings/tabs/plugins/PluginModal";
import { ColorField } from "@utils/ColorField";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import { createSheet } from "@utils/sheet";
import definePlugin, { OptionType } from "@utils/types";
import { findByPropsLazy, findStoreLazy } from "@webpack";
import { PresenceStore, showToast, UserSettingsActionCreators, UserStore } from "@webpack/common";

import { getShutcordStatus, hasShutcordStatuses } from "../shutcordProfiles";
import { lastCustomStatus, openStatusEditor, saveCustomStatus } from "./statusEditor";
import style from "./theme.css?managed";

const MARK = "https://raw.githubusercontent.com/Shutcord/Shutcord/main/assets/icon-mark-128.png";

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
let bannerObserver: MutationObserver | undefined;
let pending = new Set<Node>();
let frame = 0;
let faviconEl: HTMLLinkElement | undefined;

function swap(text: string) {
    const name = settings.store.appName.trim() || "Shutcord";
    return text
        .replace(/\bDiscord(?![.\w/-])/g, name)
        .replace(/\bDISCORD(?![.\w/-])/g, name.toUpperCase());
}

function rewrite(node: Text) {
    if (!settings.store.replaceText) return;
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

    let css = `:root{--sc-radius:${s.radius}px;--sc-blur:${s.glass ? Math.min(s.glassBlur, 24) : 0}px;--sc-gl-fill:${Math.round(100 - s.glassStrength * 0.93)}%;--sc-accent:${accent};`
        + `--sc-bg-0:${p[0]};--sc-bg-1:${p[1]};--sc-bg-2:${p[2]};--sc-bg-3:${p[3]};--sc-bg-4:${p[4]};--sc-bg-5:${p[5]};`
        + `--sc-text:${p[6]};--sc-text-dim:${p[7]};--sc-text-faint:${p[8]};--sc-line:${border};--sc-line-strong:${strong};}`;

    const hide = Object.keys(HIDES).filter(k => (s as any)[k]).map(k => HIDES[k]);
    if (hide.length) css += `${hide.join(",")}{display:none !important;}`;
    css += `:root{--sc-avatar-r:${s.avatarShape === "default" ? "50%" : s.avatarShape};--sc-avatar-p:${s.avatarShape === "default" ? 0.5 : parseFloat(s.avatarShape) / 100};}`;
    if (s.bannerHole === "none") css += "[class*='banner_']{-webkit-mask-image:none !important;mask-image:none !important;}";
    else if (s.avatarShape !== "default") css += "[class*='banner_'][class*='fill_']:not([data-sc-bn]){-webkit-mask-image:none !important;mask-image:none !important;}";
    if (s.flatStatus) css += "svg[class*='mask_'] > circle[fill='black']{display:none !important;}";
    // the custom status bubble on profiles; empty colours leave the look of the chosen style alone
    css += `:root{--sc-bb-lift:${s.bubbleLift}px;--sc-bb-o:${s.bubbleOpacity}%;--sc-bb-fs:${({ small: 12, normal: 14, large: 16 } as Record<string, number>)[s.bubbleSize] ?? 14}px;`
        + (/^#[0-9a-f]{6}$/i.test(s.bubbleBg) ? `--sc-bb-bgc:${s.bubbleBg};` : "")
        + (/^#[0-9a-f]{6}$/i.test(s.bubbleFg) ? `--sc-bb-fgc:${s.bubbleFg};` : "") + "}";
    vars.textContent = css;

    const root = document.documentElement;
    root.dataset.scBubble = s.bubbleGlass || s.bubbleStyle === "glass" ? "glass" : s.bubbleStyle;
    root.dataset.scBubbleShape = s.bubbleCorners;
    root.dataset.scPopup = s.popup;
    root.dataset.scMotion = s.animations ? "on" : "off";
    root.dataset.scFx = s.effects;
    root.dataset.scGlass = s.glass ? "on" : "off";
    root.dataset.scDots = s.editDots ? "on" : "off";
    root.dataset.scDrawer = s.editorDrawer ? "on" : "off";
}

let removeBypass = false;

// the avatar is only edited through the dots button
function onEditClick(e: MouseEvent) {
    if (removeBypass || !settings.store.editDots || !(e.target instanceof Element)) return;
    const avatar = e.target.closest('[class*="avatar_"][class*="clickable_"]');
    if (avatar?.querySelector(':scope > [class*="editButton_"]') && !e.target.closest('[class*="editButton_"]')) {
        e.stopPropagation();
        e.preventDefault();
    }
}

const menuItems = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const labelOf = (el: HTMLElement) => el.textContent?.trim();

// the menu opened by the dots button has no Remove Avatar entry; run it through the avatar's own menu
function removeAvatar() {
    const avatar = document.querySelector<HTMLElement>('[class*="avatar_"][class*="clickable_"]:has(> [class*="editButton_"])');
    if (!avatar) return;
    const { dataset } = document.documentElement;
    dataset.scQuiet = "";
    removeBypass = true;
    avatar.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    removeBypass = false;
    let tries = 0;
    const timer = setInterval(() => {
        const item = menuItems(document).find(i => labelOf(i) === "Remove Avatar" && !i.hasAttribute("data-sc-remove"));
        if (item) item.click();
        if (item || ++tries > 20) {
            clearInterval(timer);
            delete dataset.scQuiet;
        }
    }, 50);
}

function addRemoveItem(menu: HTMLElement) {
    const items = menuItems(menu);
    const decoration = items.find(i => labelOf(i) === "Change Avatar Decoration");
    if (!decoration || items.some(i => labelOf(i) === "Remove Avatar")) return;
    const item = decoration.cloneNode(true) as HTMLElement;
    item.removeAttribute("id");
    item.setAttribute("data-sc-remove", "");
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue?.trim()) n.nodeValue = "Remove Avatar";
    item.addEventListener("click", e => {
        e.stopPropagation();
        removeAvatar();
    });
    decoration.after(item);
}

// "Custom Status" in Discord's status menus: a copy of a neighbouring row with our own icon and label.
// Pressing it switches your custom status on (the last one you used) or off; the Edit button opens the editor.
function addCustomStatusItem(menu: HTMLElement) {
    if (menu.querySelector("[data-sc-cstatus]")) return;
    const items = menuItems(menu);
    const online = items.find(i => /^Online/.test(labelOf(i)));
    const invisible = items.find(i => /^Invisible/.test(labelOf(i)));
    const badges = items.find(i => labelOf(i) === "Badges");
    // the status list itself, or the account menu that holds the status row
    const model = online && invisible ? online : badges;
    if (!model) return;
    const me = UserStore.getCurrentUser()?.id as string | undefined;
    if (!me) return;
    const active = getShutcordStatus(me);

    const item = model.cloneNode(true) as HTMLElement;
    item.removeAttribute("id");
    item.removeAttribute("aria-haspopup");
    item.setAttribute("aria-checked", active ? "true" : "false");
    item.setAttribute("data-sc-cstatus", "");
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    let labelled = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.nodeValue?.trim()) continue;
        n.nodeValue = labelled ? "" : active?.name ? `Custom Status: ${active.name}` : "Custom Status";
        labelled = true;
    }
    const icon = item.querySelector<SVGElement | HTMLElement>("svg, [class*=\"status\"]");
    if (icon) {
        const star = document.createElement("span");
        star.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" d="M12 3.4l2.5 5.4 5.7.7-4.2 3.9 1.1 5.7L12 16.3 6.9 19.1 8 13.4 3.8 9.5l5.7-.7z"/></svg>';
        star.style.cssText = `display:inline-flex;margin:0 2px;color:${active?.color ?? "inherit"}`;
        icon.replaceWith(star);
    }
    const edit = document.createElement("span");
    edit.textContent = active ? "\u2713 Edit" : "Set up";
    edit.style.cssText = "margin-left:auto;padding:2px 8px;border-radius:8px;font-size:12px;font-weight:600;background:rgba(255,255,255,.08)";
    item.append(edit);

    const closeMenu = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
    item.addEventListener("click", async e => {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        if (e.target === edit) return void setTimeout(() => openStatusEditor(applyStatuses), 60);
        try {
            if (active) {
                await saveCustomStatus(me, null);
                showToast({ text: "Custom status off", variant: "success" });
            } else {
                const last = await lastCustomStatus();
                if (!last) return void setTimeout(() => openStatusEditor(applyStatuses), 60);
                await saveCustomStatus(me, last);
                showToast({ text: "Custom status on", variant: "success" });
            }
            applyStatuses();
        } catch (err: any) {
            showToast({ text: err?.message ?? "Could not change the custom status", variant: "critical" });
        }
    }, true);
    if (online && invisible) {
        invisible.after(item);
        items.filter(i => /^(Online|Idle|Do Not Disturb|Invisible)/.test(labelOf(i))).forEach(i => i.addEventListener("click", dropCustomStatus, true));
    } else model.before(item);
}

let menuObserver: MutationObserver | undefined;
let editorObserver: MutationObserver | undefined;
let maskObserver: MutationObserver | undefined;

const EDITOR = '[class*="editingPanelEnabled_"]';

// The profile editor panel stays closed until this button opens it.
// The button lives on <body> (never inside Discord's own React tree, which crashes when its children change)
// and is placed from the measured card (closed) or drawer (open).
const editorToggles = new Map<HTMLElement, HTMLElement>();

function placeToggle(layout: HTMLElement, button: HTMLElement) {
    const open = layout.hasAttribute("data-sc-editor");
    const target = layout.querySelector<HTMLElement>(open ? ":scope > aside" : ':scope > [class*="outer_"]');
    const r = target?.getBoundingClientRect();
    if (!r?.width) {
        button.style.display = "none";
        return;
    }
    button.style.display = "";
    // fade with the profile when Discord closes it
    let opacity = 1;
    for (let el: HTMLElement | null = layout, i = 0; el && i < 8; el = el.parentElement, i++) opacity *= Number(getComputedStyle(el).opacity);
    button.style.opacity = String(opacity);
    button.style.pointerEvents = opacity < 0.5 ? "none" : "";
    button.style.left = `${Math.round((open ? r.right : r.left) - 40)}px`;
    button.style.top = `${Math.round(r.top + (open ? 9 : 12))}px`;
}

// one loop keeps every button on its profile every frame, so it opens, slides and closes together with it
let toggleFrame = 0;

function toggleLoop() {
    toggleFrame = 0;
    for (const [layout, button] of editorToggles) {
        if (!layout.isConnected) {
            button.remove();
            editorToggles.delete(layout);
        } else placeToggle(layout, button);
    }
    if (editorToggles.size) toggleFrame = requestAnimationFrame(toggleLoop);
}

function followToggle(layout: HTMLElement, button: HTMLElement, _ms?: number) {
    placeToggle(layout, button);
    if (!toggleFrame) toggleFrame = requestAnimationFrame(toggleLoop);
}

function addEditorToggle(layout: HTMLElement) {
    if (editorToggles.has(layout)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-sc-editor-toggle", "");
    button.innerHTML = '<svg class="sc-ed-open" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2 2.21 0 4-1.79 4-4 0-1.66-1.34-3-3-3Zm13.71-9.37-1.34-1.34a1 1 0 0 0-1.41 0L9 12.25 11.75 15l8.96-8.96a1 1 0 0 0 0-1.41Z"/></svg><svg class="sc-ed-close" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 7a1 1 0 0 1 1-1h8.2a3 3 0 0 1 5.6 0H19a1 1 0 1 1 0 2h-.2a3 3 0 0 1-5.6 0H5a1 1 0 0 1-1-1Zm0 10a1 1 0 0 1 1-1h.2a3 3 0 0 1 5.6 0H19a1 1 0 1 1 0 2h-8.2a3 3 0 0 1-5.6 0H5a1 1 0 0 1-1-1Z"/></svg>';
    button.setAttribute("aria-label", "Show Styles");
    button.onclick = () => {
        const open = !layout.hasAttribute("data-sc-editor");
        if (open) layout.setAttribute("data-sc-editor", "open");
        else layout.removeAttribute("data-sc-editor");
        if (open) button.setAttribute("data-open", "");
        else button.removeAttribute("data-open");
        button.setAttribute("aria-label", open ? "Hide Styles" : "Show Styles");
        followToggle(layout, button, 700);
    };
    document.body.append(button);
    editorToggles.set(layout, button);
    followToggle(layout, button, 1500);
}

function addEditorToggles(root: ParentNode) {
    root.querySelectorAll<HTMLElement>(EDITOR).forEach(addEditorToggle);
    for (const [layout, button] of editorToggles) {
        if (!layout.isConnected) {
            button.remove();
            editorToggles.delete(layout);
        } else placeToggle(layout, button);
    }
}

let peekTimer: ReturnType<typeof setTimeout> | undefined;
let peekHeader: HTMLElement | null = null;

function setPeek(header: HTMLElement | null) {
    clearTimeout(peekTimer);
    peekHeader?.removeAttribute("data-sc-peek");
    peekHeader = header;
    if (header) peekTimer = setTimeout(() => header.setAttribute("data-sc-peek", ""), 120);
}

// resting the cursor on the banner lifts it over the avatar
function onPeek(e: MouseEvent) {
    const header = settings.store.bannerPeek && e.target instanceof Element
        ? e.target.closest<HTMLElement>('[class*="profileHeaderBannerContainer_"]')?.closest<HTMLElement>('[class*="profileHeader_"]') ?? null
        : null;
    if (header !== peekHeader) setPeek(header);
}

const STATUS_COLORS: Record<string, string> = {
    online: "#23a55a", idle: "#f0b232", dnd: "#f23f43", streaming: "#593695", offline: "#80848e", invisible: "#80848e"
};

function userIdOf(el: Element): string | undefined {
    const img = el.matches("img") ? el : el.querySelector("img");
    const m = img?.getAttribute("src")?.match(/\/avatars\/(\d{17,20})\//);
    if (m) return m[1];

    const key = Object.keys(el).find(k => k.startsWith("__reactFiber$"));
    let f = key ? (el as any)[key] : undefined;
    for (let i = 0; f && i < 25; i++, f = f.return) {
        const p = f.memoizedProps;
        const id = p?.message?.author?.id ?? p?.user?.id ?? p?.author?.id;
        if (typeof id === "string") return id;
    }
}

// ---- custom status: people running Shutcord can replace their status dot with their own colour, icon and name ----
const statusIds = new WeakMap<Element, { src: string; id?: string }>();

const DOT_KIND: Record<string, string> = { online: "online", idle: "idle", dnd: "dnd", offline: "offline", invisible: "offline", streaming: "streaming" };

let statusesClean = false;
function applyStatuses() {
    const any = settings.store.customStatus && hasShutcordStatuses();
    const flat = settings.store.flatStatus;
    // nothing to draw: clean up once, then leave the page alone
    if (!any && !flat) {
        if (statusesClean) return;
        statusesClean = true;
    } else statusesClean = false;
    document.querySelectorAll<HTMLElement>('[class*="wrapper_"][role="img"]').forEach(w => {
        // an avatar with a status dot has a masked rectangle in its svg (not the typing indicator)
        const hasDot = flat && !!w.querySelector("svg rect[mask]") && !w.querySelector('svg rect[mask*="status-typing"]');
        let id: string | undefined;
        if (hasDot || any) {
            const src = w.querySelector("img")?.getAttribute("src") ?? "";
            let known = statusIds.get(w);
            if (!known || known.src !== src) {
                known = { src, id: userIdOf(w) };
                statusIds.set(w, known);
            }
            id = known.id;
        }

        // the fixed status dot Shutcord draws instead of Discord's animated one
        const kind = hasDot && id ? DOT_KIND[PresenceStore.getStatus(id) || "offline"] ?? "offline" : undefined;
        if (kind) {
            if (w.dataset.scDot !== kind) w.dataset.scDot = kind;
        } else if (w.dataset.scDot) delete w.dataset.scDot;

        const st = any ? getShutcordStatus(id) : null;
        if (!st) {
            if (w.dataset.scStatus) {
                delete w.dataset.scStatus;
                w.style.removeProperty("--sc-st");
                delete w.dataset.scTitle;
            }
            return;
        }
        if (w.dataset.scStatus !== st.icon) w.dataset.scStatus = st.icon;
        if (w.style.getPropertyValue("--sc-st") !== st.color) w.style.setProperty("--sc-st", st.color);
        if (st.name && w.dataset.scTitle !== st.name) w.dataset.scTitle = st.name;
    });
}

// custom status is one of the statuses: choosing Online, Idle, Do Not Disturb or Invisible switches it off
let lastOwnStatus: string | undefined;

function dropCustomStatus() {
    const me = UserStore.getCurrentUser()?.id as string | undefined;
    if (me && getShutcordStatus(me)) saveCustomStatus(me, null).then(applyStatuses, () => { });
}

function onPresence() {
    applyStatuses();
    const me = UserStore.getCurrentUser()?.id as string | undefined;
    if (!me) return;
    const now = PresenceStore.getStatus(me);
    const before = lastOwnStatus;
    lastOwnStatus = now;
    if (before && now && before !== now && settings.store.customStatus) dropCustomStatus();
}

// Shutcord's dot sits where Discord's own hover area is not, so it shows its own small tooltip: the custom name, or the status
const DOT_LABELS: Record<string, string> = { online: "Online", idle: "Idle", dnd: "Do Not Disturb", offline: "Offline", streaming: "Streaming" };
let dotTip: HTMLElement | undefined;

function hideDotTip() {
    dotTip?.remove();
    dotTip = undefined;
    delete document.documentElement.dataset.scTip;
}

const DOT_SEL = '[class*="wrapper_"][role="img"][data-sc-dot]';
// only dots on the full profile or the profile popup get Shutcord's tooltip, lists keep Discord's own
const PROFILE_SEL = '[class*="userPopout"], [class*="userProfile"], [class*="profilePopout"], [class*="editingPanelEnabled_"], [role="dialog"]';
let tipRoot: Element | null = null;
let tipFrame = 0;
let tipX = 0;
let tipY = 0;

/** Finds the dot under the pointer from geometry alone, so overlays and Discord's own hover areas do not matter */
function dotUnderPointer(x: number, y: number) {
    let best: { el: HTMLElement; cx: number; cy: number; r: number; dist: number; } | undefined;
    // only the dots inside the profile under the pointer are looked at, never the whole page
    if (!tipRoot?.isConnected) return undefined;
    for (const w of tipRoot.querySelectorAll<HTMLElement>(DOT_SEL)) {
        const r = w.getBoundingClientRect();
        if (!r.width || x < r.left - 14 || x > r.right + 14 || y < r.top - 14 || y > r.bottom + 14) continue;
        const cs = getComputedStyle(w, "::after");
        const size = parseFloat(cs.width) || Math.min(22, Math.max(10, r.width * 0.34));
        const right = parseFloat(cs.right);
        const bottom = parseFloat(cs.bottom);
        const cx = r.right - (Number.isFinite(right) ? right : -3) - size / 2;
        const cy = r.bottom - (Number.isFinite(bottom) ? bottom : -3) - size / 2;
        const reach = Math.max(size / 2 + 6, 12);
        const dist = Math.hypot(x - cx, y - cy);
        if (dist <= reach && (!best || dist < best.dist)) best = { el: w, cx, cy, r: size / 2, dist };
    }
    return best;
}

function showDotTip() {
    tipFrame = 0;
    const hit = dotUnderPointer(tipX, tipY);
    if (!hit) return hideDotTip();
    const w = hit.el;
    const text = (settings.store.customStatus ? w.dataset.scTitle : undefined) ?? DOT_LABELS[w.dataset.scDot ?? ""] ?? "";
    if (!text) return hideDotTip();
    if (!dotTip) {
        dotTip = document.createElement("div");
        dotTip.className = "sc-tip";
        document.body.append(dotTip);
        document.documentElement.dataset.scTip = "on";
    }
    if (dotTip.textContent !== text) dotTip.textContent = text;
    dotTip.style.left = `${Math.min(Math.max(hit.cx, 60), innerWidth - 60)}px`;
    dotTip.style.top = `${hit.cy - hit.r - 8}px`;
}

function onDotOut(e: MouseEvent) {
    if (!e.relatedTarget) hideDotTip();
}

function onDotMove(e: MouseEvent) {
    // never measure while the pointer is in one of Shutcord's own popups, they restyle every frame
    if ((e.target as Element | null)?.closest?.(".sc-cp, .sc-dialog")) {
        if (dotTip) hideDotTip();
        return;
    }
    // not inside a profile: nothing to do, and the page is not searched at all
    tipRoot = (e.target as Element | null)?.closest?.(PROFILE_SEL) ?? null;
    if (!tipRoot) {
        if (dotTip) hideDotTip();
        return;
    }
    tipX = e.clientX;
    tipY = e.clientY;
    if (!tipFrame) tipFrame = requestAnimationFrame(showDotTip);
}

// Discord's own tooltip over a status dot says "Do Not Disturb"; for a custom status it says the custom name instead
let hoverStatusEl: HTMLElement | null = null;
const STATUS_LABELS = new Set(["Online", "Idle", "Do Not Disturb", "Invisible", "Offline", "Streaming"]);

function fixTooltip() {
    const name = hoverStatusEl?.isConnected ? hoverStatusEl.dataset.scTitle : undefined;
    if (!name) return;
    document.querySelectorAll<HTMLElement>('[class*="tooltip_"], [role="tooltip"]').forEach(t => {
        const walker = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (STATUS_LABELS.has(n.nodeValue?.trim() ?? "") && n.nodeValue !== name) n.nodeValue = name;
        }
    });
}

// pressing your own picture in the bottom left steps through the statuses: online, idle, do not disturb, invisible
const UserSettingsDelay = findByPropsLazy("INFREQUENT_USER_ACTION");
const STATUS_CYCLE = ["online", "idle", "dnd", "invisible"];

function cycleStatus() {
    const me = UserStore.getCurrentUser()?.id;
    if (!me) return;
    const current = PresenceStore.getStatus(me) || "online";
    const index = STATUS_CYCLE.indexOf(current === "offline" ? "invisible" : current);
    const next = STATUS_CYCLE[(index + 1) % STATUS_CYCLE.length];
    try {
        UserSettingsActionCreators.PreloadedUserSettingsActionCreators.updateAsync("status", (s: any) => {
            s.status = { value: next };
        }, UserSettingsDelay.INFREQUENT_USER_ACTION);
    } catch (e) {
        console.error("[ShutcordRebrand] could not change the status", e);
    }
}

function onAvatarClick(e: MouseEvent) {
    if (!settings.store.statusCycle || e.button !== 0) return;
    const target = e.target as Element | null;
    const avatar = target?.closest?.('[class*="wrapper_"][role="img"]');
    if (!avatar?.closest('[aria-label="User area" i], [class*="panels_"]')) return;
    e.preventDefault();
    e.stopPropagation();
    cycleStatus();
}

function onOver(e: MouseEvent) {
    hoverStatusEl = (e.target as Element | null)?.closest?.("[data-sc-title]") as HTMLElement | null;
    const target = e.target as Element | null;
    const t = (target?.closest?.('[class*="wrapper_"][role="img"]')
        ?? target?.closest?.('li[class*="messageListItem"] :is([class*="avatar_"], [class*="username"])')) as HTMLElement | null;
    if (!t) return;
    const id = userIdOf(t);
    if (!id) return;
    const status = PresenceStore.getStatus(id) || "offline";
    t.style.setProperty("--sc-ring", STATUS_COLORS[status] ?? STATUS_COLORS.offline);
}

// ---- quests: only show the promo while one is running ----
const avatarSheet = createSheet("sc-avatarshape");
const QuestsStore = findStoreLazy("QuestsStore");
let questTimer: ReturnType<typeof setInterval> | undefined;

function applyQuests() {
    const root = document.documentElement;
    if (!settings.store.onlyActiveQuests) return root.classList.remove("sc-quests-idle");
    try {
        const store = QuestsStore as any;
        const all: any[] = store?.quests instanceof Map ? [...store.quests.values()] : Object.values(store?.quests ?? {});
        const running = all.some(q => q?.userStatus?.enrolledAt && !q?.userStatus?.completedAt);
        root.classList.toggle("sc-quests-idle", !running);
    } catch {
        root.classList.remove("sc-quests-idle");
    }
}

// Discord draws almost every avatar through a few shared SVG masks (a round shape, and a round shape with a hole for the status dot).
// Changing those masks changes every avatar at once: chat, member list, profile, account switcher.
const originalMasks = new Map<Element, string>();
let maskTimer: ReturnType<typeof setInterval> | undefined;

function radiusOf(shape: string) {
    if (shape === "default") return null;
    if (shape === "0") return 0;
    return parseFloat(shape) / 100;
}

let maskKey: string | undefined;

// Discord redraws a mask's children when the status changes, which drops our edits, so every pass looks at what is really there
function applyMasks() {
    const { avatarShape, flatStatus } = settings.store;
    const r = radiusOf(avatarShape);
    const key = `${r}|${flatStatus}`;
    if (key !== maskKey) {
        restoreMasks();
        maskKey = key;
    }
    // a flat status needs no hole, so CSS shapes the avatar itself (see applyAvatars) and nothing in Discord's masks is touched
    if (r != null && flatStatus) return;
    // default shape and a normal status: nothing to change, so the page is not searched at all
    if (r == null && !flatStatus) return;

    document.querySelectorAll("mask").forEach(mask => {
        const id = mask.id || "";
        // newer avatars use random ids (_r_66_): a white circle with a black rectangle cut out for the status dot
        const first = mask.firstElementChild;
        const isNewStatus = /^_r_/.test(id) && first?.tagName === "circle" && first.getAttribute("fill") === "white"
            && first.getAttribute("cx") === first.getAttribute("r") && !!mask.querySelector('rect[color="black"]');
        const isStatusAvatar = isNewStatus || /^svg-mask-avatar(-decoration)?-status/.test(id);
        const isPlain = /^svg-mask-(avatar-default|squircle)$/.test(id) || /^svg-mask-avatar-(voice|call|stage|decoration)/.test(id);
        if (!isStatusAvatar && !isPlain) return;

        const mine = mask.querySelector("[data-sc]");
        const white = mask.querySelector('[fill="white"]:not([data-sc]), [fill="#fff"]:not([data-sc]), [fill="#ffffff"]:not([data-sc])');
        const blacks = flatStatus && isStatusAvatar
            ? mask.querySelectorAll('[fill="black"], [fill="#000"], [fill="#000000"], rect[color="black"]')
            : [];
        if (r != null && white) {
            // fresh from Discord: remember it, then draw our shape
            originalMasks.set(mask, mask.innerHTML);
            const size = white.tagName === "circle" ? parseFloat(white.getAttribute("r") ?? "0.5") * 2 : 1;
            const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            rect.setAttribute("data-sc", "");
            rect.setAttribute("fill", "white");
            rect.setAttribute("x", "0");
            rect.setAttribute("y", "0");
            rect.setAttribute("width", String(size));
            rect.setAttribute("height", String(size));
            rect.setAttribute("rx", String(r * size));
            rect.setAttribute("ry", String(r * size));
            white.replaceWith(rect);
        } else if (!mine && blacks.length && !originalMasks.has(mask)) {
            originalMasks.set(mask, mask.innerHTML);
        }
        // the black parts are the hole cut around the status dot
        blacks.forEach(e => e.remove());
    });
}

function restoreMasks() {
    for (const [mask, html] of originalMasks) mask.innerHTML = html;
    originalMasks.clear();
    maskKey = undefined;
}

const svgUri = (inner: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>${inner}</svg>`)}")`;
const STATUS_DOTS: [string, string, string][] = [
    ["online", "#23a55a", "<circle cx='12' cy='12' r='12'/>"],
    ["idle", "#f0b232", "<mask id='m'><rect width='24' height='24' fill='white'/><circle cx='6' cy='6' r='9' fill='black'/></mask><circle cx='12' cy='12' r='12' mask='url(#m)'/>"],
    ["dnd", "#f23f43", "<path fill-rule='evenodd' d='M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zM6 10h12a2 2 0 0 1 0 4H6a2 2 0 0 1 0-4z'/>"],
    ["offline", "#80848e", "<path fill-rule='evenodd' d='M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm0 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10z'/>"],
    ["streaming", "#593695", "<path fill-rule='evenodd' d='M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zM9 7l8 5-8 5z'/>"]
];
const W = '[class*="wrapper_"][role="img"]';
const DOT_CSS = `${W}, ${W} > svg, [class*="avatar"]:has(${W}) { overflow: visible !important; }
${W}[data-sc-dot] { position: relative; }
${W}[data-sc-dot] svg rect[mask], ${W}[data-sc-dot] > svg > circle[fill="white"] { opacity: 0 !important; pointer-events: none !important; }
${W}[data-sc-dot]::after {
    content: ""; position: absolute; right: -3px; bottom: -3px; width: clamp(10px, 34%, 22px); aspect-ratio: 1; pointer-events: none;
    background: var(--sc-st, var(--sc-dot)); -webkit-mask: var(--sc-st-icon, var(--sc-dot-icon)) center / contain no-repeat; mask: var(--sc-st-icon, var(--sc-dot-icon)) center / contain no-repeat;
}
${STATUS_DOTS.map(([k, c, p]) => `${W}[data-sc-dot="${k}"] { --sc-dot: ${c}; --sc-dot-icon: ${svgUri(p)}; }`).join("\n")}
`;

function applyAvatars() {
    const { avatarShape: r, flatStatus } = settings.store;
    const shaped = r !== "default";
    // with a flat status the circle mask is switched off and the picture itself gets the shape, so a redraw by Discord cannot undo it
    const flat = shaped && flatStatus
        ? `[class*="wrapper_"][role="img"] > svg > foreignObject[mask] { mask: none !important; }
[class*="wrapper_"][role="img"] > svg > foreignObject > * { border-radius: ${r} !important; overflow: hidden; }
`
        : "";
    // A flat status: Discord's own dot is hidden and Shutcord draws one at a fixed spot past the corner, so a status change can never move it.
    // The custom status (data-sc-status) reuses the same spot with its own colour and icon.
    const nudge = flatStatus ? DOT_CSS : "";
    // plain <img> avatars, and the rings drawn around profile pictures
    avatarSheet.set(shaped
        ? nudge + flat + `img[class*="avatar"], [class*="avatar"] > img { border-radius: ${r} !important; }
:is([class*="avatarWrapper"], [class*="avatarHoverTarget"], [class*="avatarBorder"], [class*="avatarPositioner"], [class*="avatar_"][class*="clickable_"]), :is([class*="avatarWrapper"], [class*="avatarHoverTarget"], [class*="avatarBorder"], [class*="avatarPositioner"], [class*="avatar_"][class*="clickable_"])::before, :is([class*="avatarWrapper"], [class*="avatarHoverTarget"], [class*="avatarBorder"], [class*="avatarPositioner"], [class*="avatar_"][class*="clickable_"])::after { border-radius: ${r} !important; }`
        : nudge);
    applyMasks();
    applyBanners();
}

// the profile banner has a round hole cut around the avatar; make the hole follow the avatar shape
const THIN_GAP = 2;
const BANNER = '[class*="banner_"][class*="fill_"]';

function findAvatar(el: HTMLElement) {
    let root = el.parentElement;
    for (let i = 0; i < 6 && root; i++, root = root.parentElement) {
        const avatar = [...root.querySelectorAll<HTMLElement>('[class*="wrapper_"][role="img"]')].find(a => a.offsetWidth >= 64);
        if (avatar) return avatar;
    }
}

// the profile banner has a round hole cut around the avatar; draw our own around the real avatar, in its shape
function applyBanners() {
    const { avatarShape } = settings.store;
    document.querySelectorAll<HTMLElement>(BANNER).forEach(el => {
        if (avatarShape === "default" || settings.store.bannerHole !== "shape") return restoreBanner(el);
        const avatar = findAvatar(el);
        if (!avatar || !el.offsetWidth) return;
        const banner = el.getBoundingClientRect();
        const box = avatar.getBoundingClientRect();
        const scale = banner.width / el.offsetWidth;
        const size = box.width / scale + THIN_GAP * 2;
        const x = (box.left + box.width / 2 - banner.left) / scale;
        const y = (box.top + box.height / 2 - banner.top) / scale;
        const corner = ((parseFloat(avatarShape) / 100) * (size - THIN_GAP * 2) + THIN_GAP) / size;
        const sig = [size, x, y, corner].map(n => n.toFixed(2)).join("|");
        if (el.dataset.scBnSig === sig) return;
        el.dataset.scBnSig = sig;
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1' preserveAspectRatio='none'><rect width='1' height='1' rx='${corner}' ry='${corner}'/></svg>`;
        el.style.setProperty("--sc-bn-r", `${size / 2}px`);
        el.style.setProperty("--sc-bn-x", `${x}px`);
        el.style.setProperty("--sc-bn-y", `${y}px`);
        el.style.setProperty("--sc-bn-img", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
        el.setAttribute("data-sc-bn", "");
    });
}

function restoreBanner(el: HTMLElement) {
    if (!el.hasAttribute("data-sc-bn")) return;
    el.removeAttribute("data-sc-bn");
    delete el.dataset.scBnSig;
    ["--sc-bn-r", "--sc-bn-x", "--sc-bn-y", "--sc-bn-img"].forEach(k => el.style.removeProperty(k));
}

let fixFrame = 0;
function scheduleFix() {
    fixFrame ||= requestAnimationFrame(() => {
        fixFrame = 0;
        applyMasks();
        applyStatuses();
        fixTooltip();
    });
}

function applyAll() {
    applyVars();
    applyText();
    applyTitle();
    applyFavicon();
    applyQuests();
    applyAvatars();
}

const apply = () => applyAll();
const renamed = () => { restoreText(); applyAll(); };


function BubbleColors() {
    const { bubbleBg, bubbleFg } = settings.use(["bubbleBg", "bubbleFg"]);
    const row = (label: string, key: "bubbleBg" | "bubbleFg", value: string, fallback: string) => (
        <section style={{ marginBottom: 12 }}>
            <Heading>{label}</Heading>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <ColorField value={hex(value, fallback)} onChange={v => { settings.store[key] = v; apply(); }} />
                {value && <button type="button" className="sc-cf-ic" style={{ width: "auto", padding: "0 12px", font: "600 13px var(--font-primary)" }} onClick={() => { settings.store[key] = ""; apply(); }}>Auto</button>}
            </div>
        </section>
    );
    return (
        <>
            {row("Bubble fill", "bubbleBg", bubbleBg, "#1c1c20")}
            {row("Bubble text", "bubbleFg", bubbleFg, "#e4e4e7")}
        </>
    );
}

function AccentPicker() {
    const { accent } = settings.use(["accent"]);
    return (
        <section>
            <Heading>Accent colour</Heading>
            <Paragraph>Used for the focus ring, text selection and scrollbar hover</Paragraph>
            <ColorField
                value={hex(accent, "#8ea2ff")}
                onChange={value => {
                    settings.store.accent = value;
                    apply();
                }}
            />
        </section>
    );
}

const RebrandIcon = ({ className }: { className?: string; }) => (
    <img className={className} src={MARK} alt="" width={20} height={20} style={{ borderRadius: 4 }} />
);

function RebrandButton({ iconForeground, hideTooltips, nameplate }: UserAreaRenderProps) {
    return (
        <UserAreaButton
            tooltipText={hideTooltips ? void 0 : "Edit ShutcordRebrand"}
            icon={<RebrandIcon className={iconForeground} />}
            plated={nameplate != null}
            onClick={() => openPluginModal(plugins.ShutcordRebrand)}
        />
    );
}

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
        type: OptionType.COMPONENT,
        default: "#8ea2ff",
        component: AccentPicker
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
        description: "Liquid glass for menus, popups, dialogs and the Shutcord settings window: see-through and blurred, like the status bubble",
        default: false,
        onChange: apply
    },
    glassStrength: {
        type: OptionType.SLIDER,
        description: "How glassy it is: 0 is solid, 100 is almost completely clear",
        markers: [0, 25, 50, 75, 100],
        default: 55,
        stickToMarkers: false,
        onChange: apply
    },
    glassBlur: {
        type: OptionType.SLIDER,
        description: "How much the glass blurs what is behind it (px). Capped at 24: larger blurs make the glass flash clear for a moment over text",
        markers: [0, 6, 12, 18, 24],
        default: 14,
        stickToMarkers: false,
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
    onlyActiveQuests: {
        type: OptionType.BOOLEAN,
        description: "Hide the Quest promo above your user card unless you are running a quest",
        default: true,
        onChange: apply
    },
    bubbleStyle: {
        type: OptionType.SELECT,
        description: "Custom status bubble on profiles: the look of the bubble next to the avatar",
        options: [
            { label: "Discord's own", value: "default", default: true },
            { label: "Flat", value: "flat" },
            { label: "Outline", value: "outline" },
            { label: "Accent", value: "accent" }
        ],
        onChange: apply
    },
    bubbleGlass: {
        type: OptionType.BOOLEAN,
        description: "iOS glass: a frosted, see-through bubble that blurs what's behind it (replaces the style above)",
        default: false,
        onChange: apply
    },
    bubbleLift: {
        type: OptionType.SLIDER,
        description: "Raise the bubble over the banner (0 = Discord's own position)",
        markers: [0, 16, 32, 48, 64, 80],
        default: 0,
        stickToMarkers: false,
        onChange: apply
    },
    bubbleCorners: {
        type: OptionType.SELECT,
        description: "Bubble shape",
        options: [
            { label: "Discord default", value: "default" },
            { label: "Squircle", value: "squircle", default: true },
            { label: "Pill", value: "pill" }
        ],
        onChange: apply
    },
    bubbleOpacity: {
        type: OptionType.SLIDER,
        description: "Bubble fill opacity",
        markers: [20, 40, 60, 80, 100],
        default: 100,
        stickToMarkers: false,
        onChange: apply
    },
    bubbleSize: {
        type: OptionType.SELECT,
        description: "Bubble text size",
        options: [
            { label: "Small", value: "small" },
            { label: "Normal", value: "normal", default: true },
            { label: "Large", value: "large" }
        ],
        onChange: apply
    },
    bubbleBg: { type: OptionType.STRING, description: "", default: "", hidden: true },
    bubbleFg: { type: OptionType.STRING, description: "", default: "", hidden: true },
    bubbleColors: {
        type: OptionType.COMPONENT,
        component: BubbleColors
    },
    avatarShape: {
        type: OptionType.SELECT,
        description: "Shape of avatars everywhere: chat, member list, profile and the account switcher",
        options: [
            { label: "Discord default", value: "default", default: true },
            { label: "Squircle", value: "30%" },
            { label: "Rounded square", value: "12%" },
            { label: "Square", value: "0" }
        ],
        onChange: apply
    },
    bannerHole: {
        type: OptionType.SELECT,
        description: "The gap Discord cuts in a profile banner around the avatar",
        options: [
            { label: "Thin, follows the avatar shape", value: "shape", default: true },
            { label: "Remove it", value: "none" }
        ],
        onChange: apply
    },
    editorDrawer: {
        type: OptionType.BOOLEAN,
        description: "Profile editor panel as a closed side drawer you open with a button",
        default: true,
        onChange: apply
    },
    editDots: {
        type: OptionType.BOOLEAN,
        description: "Three-dot edit buttons on your own profile avatar and banner instead of the pencil",
        default: true,
        onChange: apply
    },
    bannerPeek: {
        type: OptionType.BOOLEAN,
        description: "Hold the cursor on your profile banner for a second to lift it over the avatar",
        default: true,
        onChange: apply
    },
    flatStatus: {
        type: OptionType.BOOLEAN,
        description: "Show the status as a plain dot or icon, without the dark ring cut out of the avatar around it",
        default: true,
        onChange: apply
    },
    customStatus: {
        type: OptionType.BOOLEAN,
        description: "Custom status: show other Shutcord users' status icons and add a Custom Status entry to the status menu",
        default: true,
        onChange: apply
    },
    statusCycle: {
        type: OptionType.BOOLEAN,
        description: "Pressing your picture in the bottom left steps through your statuses (online, idle, do not disturb, invisible)",
        default: true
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
    description: "The full Shutcord rebrand in one plugin: a modern animated interface with soft rounded menus, palettes and accent, hide switches, and Shutcord naming and icons in place of Discord's. Turn it off to get plain Discord back",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    dependencies: ["UserAreaAPI"],
    settings,
    userAreaButton: {
        icon: RebrandIcon,
        render: RebrandButton
    },

    start() {
        enableStyle(style);
        document.addEventListener("mouseover", onOver, true);
        document.addEventListener("click", onAvatarClick, true);
        document.addEventListener("mousemove", onDotMove, true);
        document.addEventListener("mouseout", onDotOut, true);
        lastOwnStatus = PresenceStore.getStatus(UserStore.getCurrentUser()?.id);
        PresenceStore.addChangeListener(onPresence);
        document.addEventListener("mouseover", onPeek, true);
        document.addEventListener("click", onEditClick, true);
        menuObserver = new MutationObserver(muts => {
            if (!settings.store.editDots && !settings.store.customStatus) return;
            for (const m of muts) {
                for (const n of m.addedNodes) {
                    if (!(n instanceof HTMLElement)) continue;
                    const menu = n.matches('[role="menu"]') ? n : n.querySelector<HTMLElement>('[role="menu"]');
                    if (!menu) continue;
                    if (settings.store.editDots) addRemoveItem(menu);
                    if (settings.store.customStatus) addCustomStatusItem(menu);
                }
            }
        });
        menuObserver.observe(document.body, { childList: true, subtree: true });
        editorObserver = new MutationObserver(muts => {
            if (!settings.store.editorDrawer) return;
            for (const m of muts) {
                for (const n of m.addedNodes) {
                    if (!(n instanceof HTMLElement)) continue;
                    if (n.matches(EDITOR)) addEditorToggle(n);
                    else addEditorToggles(n);
                }
            }
        });
        editorObserver.observe(document.body, { childList: true, subtree: true });
        // Discord redraws avatar masks (a status change, scrolling the member list): redo them before the next paint so the shape never flashes back
        // one pass per frame, no matter how many changes Discord makes (every message, every scroll step)
        maskObserver = new MutationObserver(scheduleFix);
        maskObserver.observe(document.body, { childList: true, subtree: true });
        addEditorToggles(document);
        applyAll();
        questTimer = setInterval(applyQuests, 3000);
        maskTimer = setInterval(() => {
            if (document.hidden) return;
            applyMasks();
            applyBanners();
            applyStatuses();
            if (settings.store.editorDrawer) addEditorToggles(document);
        }, 1500);
        bannerObserver = new MutationObserver(muts => {
            const hit = muts.some(m =>
                m.type === "attributes"
                    ? m.target instanceof Element && m.target.matches(BANNER)
                    : [...m.addedNodes].some(n => n instanceof Element && (n.matches(BANNER) || n.querySelector(BANNER)))
            );
            if (hit) applyBanners();
        });
        bannerObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
        titleObserver = new MutationObserver(applyTitle);
        const t = document.querySelector("title");
        if (t) titleObserver.observe(t, { childList: true, characterData: true, subtree: true });
    },

    stop() {
        document.removeEventListener("mouseover", onOver, true);
        document.removeEventListener("click", onAvatarClick, true);
        document.removeEventListener("mouseover", onPeek, true);
        document.removeEventListener("click", onEditClick, true);
        setPeek(null);
        maskObserver?.disconnect();
        maskObserver = undefined;
        cancelAnimationFrame(fixFrame);
        fixFrame = 0;
        document.removeEventListener("mousemove", onDotMove, true);
        document.removeEventListener("mouseout", onDotOut, true);
        cancelAnimationFrame(tipFrame);
        hideDotTip();
        PresenceStore.removeChangeListener(onPresence);
        document.querySelectorAll("[data-sc-dot]").forEach(e => e.removeAttribute("data-sc-dot"));
        document.querySelectorAll("[data-sc-cstatus]").forEach(e => e.remove());
        document.querySelectorAll<HTMLElement>("[data-sc-status]").forEach(w => {
            delete w.dataset.scStatus;
            w.style.removeProperty("--sc-st");
            delete w.dataset.scTitle;
        });
        editorObserver?.disconnect();
        editorObserver = undefined;
        document.querySelectorAll("[data-sc-editor-toggle]").forEach(e => e.remove());
        cancelAnimationFrame(toggleFrame);
        toggleFrame = 0;
        editorToggles.clear();
        document.querySelectorAll(EDITOR).forEach(e => e.removeAttribute("data-sc-editor"));
        menuObserver?.disconnect();
        menuObserver = undefined;
        disableStyle(style);
        observer?.disconnect();
        observer = undefined;
        titleObserver?.disconnect();
        titleObserver = undefined;
        bannerObserver?.disconnect();
        bannerObserver = undefined;
        avatarSheet.clear();
        clearInterval(maskTimer);
        restoreMasks();
        document.querySelectorAll<HTMLElement>("[data-sc-bn]").forEach(restoreBanner);
        clearInterval(questTimer);
        document.documentElement.classList.remove("sc-quests-idle");
            cancelAnimationFrame(frame);
        frame = 0;
        pending.clear();
        restoreText();
        vars?.remove();
        vars = undefined;
        faviconEl?.remove();
        faviconEl = undefined;
        document.title = document.title.replace(settings.store.appName.trim() || "Shutcord", "Discord");
        const d = document.documentElement.dataset;
        delete d.scPopup;
        delete d.scMotion;
        delete d.scFx;
        delete d.scGlass;
        delete d.scDots;
        delete d.scBubble;
        delete d.scBubbleShape;
        delete d.scDrawer;
    }
});
