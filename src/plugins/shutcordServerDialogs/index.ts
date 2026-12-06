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

const sheet = createSheet("sc-server-dialogs");

const CSS = `
[data-sc-hide] { display: none !important; }
/* a dialog stays invisible until it has been rewritten, so the original never shows */
[data-sc-srv]:not([data-sc-ready]) { opacity: 0 !important; }
[data-sc-srv="tell"] { opacity: 0 !important; pointer-events: none !important; }
/* after Create My Own, hold every dialog back until the Customize step is up, so the skipped step never flashes */
html[data-sc-skipping] [role="dialog"]:not([data-sc-srv="customize"]) { opacity: 0 !important; pointer-events: none !important; transition: none !important; animation: none !important; }
[data-sc-srv="customize"] { animation: none !important; }
[data-sc-srv="tell"], [data-sc-srv="tell"] * { animation: none !important; transition: none !important; }
/* shrink the dialogs to what is left in them */
[data-sc-srv="create"], [data-sc-srv="join"] { height: auto !important; min-height: 0 !important; max-height: none !important; }
[data-sc-srv="create"] :is([class*="content_"], [class*="scroller"], [class*="scrollerBase"]) { height: auto !important; min-height: 0 !important; max-height: none !important; flex: none !important; overflow: visible !important; }
[data-sc-srv="create"] [data-sc-join-row] { margin-top: 8px; }
`;

const settings = definePluginSettings({
    simplify: {
        type: OptionType.BOOLEAN,
        description: "Simple server dialogs: only Create My Own and Join a Server, a bare invite box, and the \"tell us more\" question skipped",
        default: true,
        onChange: () => run()
    }
});

const JOIN_ICON = '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="currentColor" opacity=".18"/><path d="M7 12h9m0 0-3.5-3.5M16 12l-3.5 3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const txt = (e: Element) => (e.textContent ?? "").trim();
const hide = (e: Element | null | undefined) => e?.setAttribute("data-sc-hide", "");

function buttons(root: Element) {
    return [...root.querySelectorAll<HTMLElement>('[role="button"], button, a')];
}

function tweakCreate(d: HTMLElement) {
    if (d.querySelector("[data-sc-join-row]")) return;
    const bs = buttons(d);
    const own = bs.find(b => txt(b) === "Create My Own");
    const join = bs.find(b => txt(b) === "Join a Server");
    if (!own || !join) return;

    for (const b of bs) {
        if (b === own || b === join || b.contains(own) || own.contains(b)) continue;
        if (b.getAttribute("aria-label")?.toLowerCase().includes("close")) continue;
        if (b.closest("[data-sc-join-row]")) continue;
        if (b.querySelector("svg") && !txt(b)) continue; // icon-only buttons, such as close
        if (txt(b)) hide(b);
    }
    for (const e of d.querySelectorAll("div, span, h1, h2, h3, h4, h5")) {
        if (e.children.length) continue;
        const t = txt(e);
        if (t === "Start from a template" || t === "Have an invite already?") hide(e);
    }

    // hide the original footer bar, all the way up to the part that does not hold Create My Own
    let top: HTMLElement = join;
    while (top.parentElement && top.parentElement !== d && !top.parentElement.contains(own)) top = top.parentElement;
    hide(top);

    own.addEventListener("click", () => {
        document.documentElement.setAttribute("data-sc-skipping", "");
        setTimeout(() => document.documentElement.removeAttribute("data-sc-skipping"), 2500);
    }, true);

    // clone the whole visible row (the tallest ancestor that holds only this one button) so both rows are the same size
    const visibleButtons = (e: Element) => buttons(e).filter(b => txt(b) && !b.closest("[data-sc-hide]"));
    let src: HTMLElement = own;
    while (src.parentElement && src.parentElement !== d && src.parentElement.getBoundingClientRect().height <= 90 && visibleButtons(src.parentElement).length === 1) src = src.parentElement;
    const size = src.getBoundingClientRect();
    const row = src.cloneNode(true) as HTMLElement;
    row.setAttribute("data-sc-join-row", "");
    row.removeAttribute("data-sc-hide");
    row.style.minHeight = `${Math.round(size.height)}px`;
    const label = [...row.querySelectorAll("*")].find(e => !e.children.length && txt(e) === "Create My Own");
    if (label) label.textContent = "Join a Server";
    const icon = row.querySelector("img, svg");
    if (icon) {
        const r = icon.getBoundingClientRect();
        const span = document.createElement("span");
        span.innerHTML = JOIN_ICON;
        span.style.cssText = `display:inline-flex;flex:none;align-items:center;justify-content:center;width:${Math.round(r.width) || 24}px;height:${Math.round(r.height) || 24}px;color:#57f287`;
        icon.replaceWith(span);
    }
    row.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        join.click();
    }, true);
    src.after(row);
}

function tweakJoin(d: HTMLElement) {
    const input = d.querySelector("input");
    if (!input) return;
    let field: Element = input;
    while (field.parentElement && field.parentElement !== d && !field.parentElement.matches('[class*="content_"], [class*="scroller"]')) field = field.parentElement;
    const parent = field.parentElement;
    if (!parent) return;
    for (let s = field.nextElementSibling; s; s = s.nextElementSibling) hide(s);
    for (const e of d.querySelectorAll("div, span, p")) {
        if (e.children.length) continue;
        if (txt(e).startsWith("Enter an invite below")) hide(e);
    }
}

function tweakTell(d: HTMLElement) {
    const skip = buttons(d).find(b => txt(b).toLowerCase() === "skip this question");
    if (skip && !d.hasAttribute("data-sc-skipped")) {
        d.setAttribute("data-sc-skipped", "");
        skip.click();
    }
}

function kind(d: HTMLElement) {
    const t = d.textContent ?? "";
    if (t.includes("Create Your Server") && t.includes("Create My Own")) return "create";
    if (t.includes("Tell Us More About Your Server")) return "tell";
    if (t.includes("Customize Your Server")) return "customize";
    if (t.includes("Join a Server") && d.querySelector("input")) return "join";
    return null;
}

function run() {
    if (!settings.store.simplify) return;
    for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
        const k = kind(d);
        if (!k) continue;
        d.setAttribute("data-sc-srv", k);
        if (!d.hasAttribute("data-sc-seen")) {
            d.setAttribute("data-sc-seen", "");
            setTimeout(() => d.setAttribute("data-sc-ready", ""), 90);
        }
        if (k === "customize") document.documentElement.removeAttribute("data-sc-skipping");
        if (k === "create") tweakCreate(d);
        else if (k === "join") tweakJoin(d);
        else if (k === "tell") tweakTell(d);
        if (k === "tell") setTimeout(() => d.removeAttribute("data-sc-srv"), 1500); // never leave it hidden
    }
}

let obs: MutationObserver | undefined;

export default definePlugin({
    name: "ShutcordServerDialogs",
    description: "Simpler add-a-server dialogs: Create My Own and Join a Server only, a bare invite box, and no \"tell us more\" question",
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    start() {
        sheet.set(CSS);
        // runs in the same task as the DOM change, before the browser paints, so the old dialog never flashes
        obs = new MutationObserver(() => run());
        obs.observe(document.body, { childList: true, subtree: true });
        run();
    },

    stop() {
        obs?.disconnect();
        sheet.clear();
        for (const e of document.querySelectorAll("[data-sc-hide]")) e.removeAttribute("data-sc-hide");
        for (const e of document.querySelectorAll("[data-sc-join-row]")) e.remove();
        for (const e of document.querySelectorAll("[data-sc-srv]")) for (const a of ["data-sc-srv", "data-sc-seen", "data-sc-ready"]) e.removeAttribute(a);
        document.documentElement.removeAttribute("data-sc-skipping");
    }
});
