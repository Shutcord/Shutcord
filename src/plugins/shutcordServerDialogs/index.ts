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
import { RestAPI, showToast } from "@webpack/common";

const sheet = createSheet("sc-server-dialogs");

const CSS = `
[data-sc-hide] { display: none !important; }
/* a dialog stays invisible until it has been rewritten, so the original never shows */
[data-sc-srv]:not([data-sc-ready]) { opacity: 0 !important; }
html[data-sc-hold] [role="dialog"]:not([data-sc-ready]) { opacity: 0 !important; pointer-events: none !important; transition: none !important; animation: none !important; }
[data-sc-srv="tell"] { opacity: 0 !important; pointer-events: none !important; }
/* after Create My Own, hold every dialog back until the Customize step is up, so the skipped step never flashes */
html[data-sc-skipping] [role="dialog"]:not([data-sc-srv="customize"]) { opacity: 0 !important; pointer-events: none !important; transition: none !important; animation: none !important; }
[data-sc-srv="customize"] { animation: none !important; }
/* no open, scale or step-slide animations in these dialogs: nothing half-moved is ever on screen, and sizes measure true */
[data-sc-srv], [data-sc-srv] *, html[data-sc-hold] [role="dialog"], html[data-sc-hold] [role="dialog"] * { animation: none !important; transition: none !important; }
[data-sc-srv="tell"], [data-sc-srv="tell"] * { animation: none !important; transition: none !important; }
/* shrink the dialogs to what is left in them */
[data-sc-srv="create"], [data-sc-srv="join"] { height: auto !important; min-height: 0 !important; max-height: none !important; }
[data-sc-srv="create"] :is([class*="content_"], [class*="scroller"], [class*="scrollerBase"]) { height: auto !important; min-height: 0 !important; max-height: none !important; flex: none !important; overflow: visible !important; }
[data-sc-srv="create"] [data-sc-join-row] { margin-top: 8px; }
`;

const JOIN_CSS = `
[data-sc-under] { opacity: 0 !important; pointer-events: none !important; }
#sc-jm { position: fixed; inset: 0; z-index: 100000; display: grid; place-items: center; font-family: var(--font-primary, system-ui, sans-serif); }
#sc-jm .sc-jm-panel { width: min(440px, calc(100vw - 32px)); box-sizing: border-box; padding: 24px; border-radius: 16px; background: var(--sc-bg-2, #161618); border: 1px solid var(--sc-line-strong, rgba(255,255,255,.12)); box-shadow: 0 24px 64px rgba(0,0,0,.55); color: var(--sc-text, #e4e4e7); }
#sc-jm h2 { margin: 0 0 18px; text-align: center; font-size: 22px; font-weight: 700; color: #fafafa; }
#sc-jm label { display: block; margin-bottom: 8px; font-size: 12px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; color: var(--sc-text-dim, #a1a1aa); }
#sc-jm input { width: 100%; box-sizing: border-box; height: 42px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--sc-line-strong, rgba(255,255,255,.12)); background: var(--sc-bg-1, #111113); color: var(--sc-text, #e4e4e7); font: inherit; font-size: 15px; outline: none; }
#sc-jm input:focus { border-color: var(--sc-accent, #8ea2ff); }
#sc-jm .sc-jm-err { min-height: 18px; margin: 8px 2px 0; font-size: 13px; color: #f87171; }
#sc-jm .sc-jm-row { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; }
#sc-jm button { font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; border: 0; border-radius: 10px; height: 38px; padding: 0 18px; }
#sc-jm .sc-jm-back { background: transparent; color: var(--sc-text-dim, #a1a1aa); padding: 0 8px; }
#sc-jm .sc-jm-back:hover { color: var(--sc-text, #e4e4e7); }
#sc-jm .sc-jm-go { background: var(--sc-accent, #8ea2ff); color: var(--sc-accent-text, #0d0d0f); }
#sc-jm .sc-jm-go[disabled] { opacity: .5; cursor: default; }
`;

function inviteCode(v: string) {
    const code = v.trim().replace(/^https?:\/\//i, "").replace(/^(www\.)?(discord\.gg|discord(app)?\.com\/invite)\//i, "").split(/[/?#\s]/)[0];
    return /^[\w-]{2,}$/.test(code) ? code : null;
}

let joinEl: HTMLElement | undefined;

function closeJoin() {
    joinEl?.remove();
    joinEl = undefined;
    for (const e of document.querySelectorAll("[data-sc-under]")) e.removeAttribute("data-sc-under");
}

/** Our own Join a Server popup: nothing of Discord's join dialog is ever shown */
function openJoin(under: HTMLElement) {
    closeJoin();
    under.setAttribute("data-sc-under", "");
    const root = document.createElement("div");
    root.id = "sc-jm";
    root.innerHTML = `<div class="sc-jm-panel" role="dialog" aria-label="Join a Server"><h2>Join a Server</h2><label for="sc-jm-in">Invite link</label><input id="sc-jm-in" placeholder="https://discord.gg/hTKzmak" autocomplete="off" spellcheck="false"><div class="sc-jm-err"></div><div class="sc-jm-row"><button type="button" class="sc-jm-back">Back</button><button type="button" class="sc-jm-go">Join Server</button></div></div>`;
    const input = root.querySelector("input")!;
    const err = root.querySelector<HTMLElement>(".sc-jm-err")!;
    const go = root.querySelector<HTMLButtonElement>(".sc-jm-go")!;

    const submit = async () => {
        const code = inviteCode(input.value);
        if (!code) { err.textContent = "Paste an invite link or code."; return; }
        go.disabled = true;
        err.textContent = "";
        try {
            const { body } = await RestAPI.post({ url: `/invites/${code}`, body: {} });
            showToast({ text: `Joined ${body?.guild?.name ?? "the server"}`, variant: "success" });
            closeJoin();
            under.querySelector<HTMLElement>('[aria-label="Close"]')?.click();
        } catch (e: any) {
            err.textContent = e?.body?.message ?? "That invite is invalid or has expired.";
            go.disabled = false;
        }
    };

    go.addEventListener("click", submit);
    root.querySelector(".sc-jm-back")!.addEventListener("click", closeJoin);
    root.addEventListener("mousedown", e => { if (e.target === root) closeJoin(); });
    root.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); submit(); }
        else if (e.key === "Escape") { e.stopPropagation(); closeJoin(); }
    }, true);
    document.body.append(root);
    joinEl = root;
    input.focus();
}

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

function hold() {
    document.documentElement.setAttribute("data-sc-hold", "");
    setTimeout(() => document.documentElement.removeAttribute("data-sc-hold"), 1500);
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

    // the row people see is the nearest ancestor with a border: clone that, so the size and look are identical
    let src: HTMLElement = own;
    for (let e: HTMLElement | null = own; e && e !== d; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (parseFloat(cs.borderTopWidth) > 0 && e.offsetHeight >= 36 && e.offsetWidth >= 200) { src = e; break; }
    }
    const size = { height: src.offsetHeight };
    const row = src.cloneNode(true) as HTMLElement;
    row.setAttribute("data-sc-join-row", "");
    row.removeAttribute("data-sc-hide");
    row.style.height = `${Math.round(size.height)}px`;
    row.style.minHeight = `${Math.round(size.height)}px`;
    row.style.boxSizing = "border-box";
    const label = [...row.querySelectorAll("*")].find(e => !e.children.length && txt(e) === "Create My Own");
    if (label) label.textContent = "Join a Server";
    const icon = row.querySelector("img, svg");
    if (icon) {
        const r = { width: (icon as HTMLElement).offsetWidth, height: (icon as HTMLElement).offsetHeight };
        const span = document.createElement("span");
        span.innerHTML = JOIN_ICON;
        span.style.cssText = `display:inline-flex;flex:none;align-items:center;justify-content:center;width:${Math.round(r.width) || 24}px;height:${Math.round(r.height) || 24}px;margin-right:16px;color:#57f287`;
        icon.replaceWith(span);
    }
    row.addEventListener("click", e => {
        e.preventDefault();
        e.stopPropagation();
        openJoin(d);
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
    if (t.includes("Invite link") && d.querySelector("input")) return "join";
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
        if (d.getAttribute("data-sc-srv") !== k) {
            d.removeAttribute("data-sc-ready"); // a new step in the same dialog: hold it back until it is rewritten
            hold();
        }
        d.setAttribute("data-sc-srv", k);
        if (k === "customize") document.documentElement.removeAttribute("data-sc-skipping");
        if (k === "create") tweakCreate(d);
        else if (k === "join") tweakJoin(d);
        else if (k === "tell") tweakTell(d);
        if (!d.hasAttribute("data-sc-ready") && k !== "tell" && (k !== "create" || d.querySelector("[data-sc-join-row]")) && (k !== "join" || d.querySelector("[data-sc-hide]") || d.querySelector("input"))) {
            d.setAttribute("data-sc-ready", "");
            document.documentElement.removeAttribute("data-sc-hold");
        }
        if (k === "tell") setTimeout(() => d.removeAttribute("data-sc-srv"), 1500); // never leave it hidden
    }
}

let obs: MutationObserver | undefined;

function onAddClick(e: MouseEvent) {
    const el = e.target as HTMLElement | null;
    if (!el?.closest) return;
    const b = el.closest('[data-list-item-id="guildsnav___create-join-button"], [aria-label="Add a Server"]');
    if (b) hold();
}

export default definePlugin({
    name: "ShutcordServerDialogs",
    description: "Simpler add-a-server dialogs: Create My Own and Join a Server only, a bare invite box, and no \"tell us more\" question",
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    start() {
        sheet.set(CSS + JOIN_CSS);
        document.addEventListener("click", onAddClick, true);
        // runs in the same task as the DOM change, before the browser paints, so the old dialog never flashes
        obs = new MutationObserver(() => run());
        obs.observe(document.body, { childList: true, subtree: true });
        run();
    },

    stop() {
        obs?.disconnect();
        closeJoin();
        document.removeEventListener("click", onAddClick, true);
        document.documentElement.removeAttribute("data-sc-hold");
        sheet.clear();
        for (const e of document.querySelectorAll("[data-sc-hide]")) e.removeAttribute("data-sc-hide");
        for (const e of document.querySelectorAll("[data-sc-join-row]")) e.remove();
        for (const e of document.querySelectorAll("[data-sc-srv]")) for (const a of ["data-sc-srv", "data-sc-seen", "data-sc-ready"]) e.removeAttribute(a);
        document.documentElement.removeAttribute("data-sc-skipping");
    }
});
