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
[data-sc-srv="tell"] { opacity: 0 !important; pointer-events: none !important; }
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

const JOIN_ICON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h12m0 0-5-5m5 5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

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

    // clone the whole row, not just the label button, so both rows are the same size
    let src: HTMLElement = own;
    while (src.parentElement && src.parentElement !== d && txt(src.parentElement) === "Create My Own") src = src.parentElement;
    const row = src.cloneNode(true) as HTMLElement;
    row.setAttribute("data-sc-join-row", "");
    row.removeAttribute("data-sc-hide");
    const label = [...row.querySelectorAll("*")].find(e => !e.children.length && txt(e) === "Create My Own");
    if (label) label.textContent = "Join a Server";
    const icon = row.querySelector("img, svg");
    if (icon) {
        const span = document.createElement("span");
        span.innerHTML = JOIN_ICON;
        span.style.cssText = "display:inline-flex;width:32px;justify-content:center;color:var(--sc-text-dim, #a1a1aa)";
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
    if (t.includes("Join a Server") && d.querySelector("input")) return "join";
    return null;
}

function run() {
    if (!settings.store.simplify) return;
    for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
        const k = kind(d);
        if (!k) continue;
        d.setAttribute("data-sc-srv", k);
        if (k === "create") tweakCreate(d);
        else if (k === "join") tweakJoin(d);
        else tweakTell(d);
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
        for (const e of document.querySelectorAll("[data-sc-srv]")) e.removeAttribute("data-sc-srv");
    }
});
