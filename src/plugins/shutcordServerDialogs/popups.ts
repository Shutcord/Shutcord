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

import { NavigationRouter, RestAPI, showToast, UserStore } from "@webpack/common";

const TEMPLATE = "2TffvPucqHkN"; // Discord's own "Create My Own" template

export const POPUP_CSS = `
[data-sc-under] { opacity: 0 !important; pointer-events: none !important; }
#sc-pop { position: fixed; inset: 0; z-index: 100000; display: grid; place-items: center; background: rgba(0, 0, 0, .55); font-family: var(--font-primary, system-ui, sans-serif); }
#sc-pop, #sc-pop * { animation: none !important; transition: none !important; box-sizing: border-box; }
#sc-pop .p { position: relative; width: min(440px, calc(100vw - 32px)); padding: 24px; border-radius: 16px; background: var(--sc-bg-2, #161618); border: 1px solid var(--sc-line-strong, rgba(255,255,255,.12)); box-shadow: 0 24px 64px rgba(0,0,0,.55); color: var(--sc-text, #e4e4e7); }
#sc-pop h2 { margin: 0 0 6px; text-align: center; font-size: 22px; font-weight: 700; color: #fafafa; }
#sc-pop .sub { margin: 0 0 18px; text-align: center; font-size: 14px; color: var(--sc-text-dim, #a1a1aa); }
#sc-pop .x { position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; padding: 0; display: grid; place-items: center; background: transparent; color: var(--sc-text-dim, #a1a1aa); border: 0; border-radius: 8px; cursor: pointer; }
#sc-pop .x:hover { color: #fff; background: rgba(255,255,255,.08); }
#sc-pop .row { display: flex; align-items: center; gap: 16px; width: 100%; height: 56px; margin-top: 8px; padding: 0 16px; border: 1px solid var(--sc-line, rgba(255,255,255,.07)); border-radius: 10px; background: var(--sc-bg-3, #1c1c1f); color: var(--sc-text, #e4e4e7); font: inherit; font-size: 15px; font-weight: 500; text-align: left; cursor: pointer; }
#sc-pop .row:hover { background: var(--sc-bg-4, #232327); }
#sc-pop .row .ic { flex: none; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; }
#sc-pop .row .ch { margin-left: auto; color: var(--sc-text-faint, #71717a); }
#sc-pop label { display: block; margin: 14px 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; color: var(--sc-text-dim, #a1a1aa); }
#sc-pop input[type="text"] { width: 100%; height: 42px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--sc-line-strong, rgba(255,255,255,.12)); background: var(--sc-bg-1, #111113); color: var(--sc-text, #e4e4e7); font: inherit; font-size: 15px; outline: none; }
#sc-pop input[type="text"]:focus { border-color: var(--sc-accent, #8ea2ff); }
#sc-pop .err { min-height: 18px; margin: 8px 2px 0; font-size: 13px; color: #f87171; }
#sc-pop .bar { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; }
#sc-pop .btn { height: 38px; padding: 0 18px; border: 0; border-radius: 10px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
#sc-pop .back { background: transparent; color: var(--sc-text-dim, #a1a1aa); padding: 0 8px; }
#sc-pop .back:hover { color: var(--sc-text, #e4e4e7); }
#sc-pop .go { background: var(--sc-accent, #8ea2ff); color: var(--sc-accent-text, #0d0d0f); }
#sc-pop .go[disabled] { opacity: .5; cursor: default; }
#sc-pop .up { display: grid; place-items: center; width: 84px; height: 84px; margin: 0 auto; border-radius: 50%; border: 2px dashed var(--sc-text-faint, #71717a); background: transparent center / cover no-repeat; color: var(--sc-text-dim, #a1a1aa); font-size: 12px; font-weight: 700; cursor: pointer; }
#sc-pop .up:hover { color: #fff; border-color: #fff; }
`;

let root: HTMLElement | undefined;
let under: HTMLElement | undefined;

export function closePopup() {
    root?.remove();
    root = undefined;
    under?.removeAttribute("data-sc-under");
    under = undefined;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
}

function show(build: (p: HTMLElement) => HTMLElement | undefined) {
    root?.remove();
    root = h("div");
    root.id = "sc-pop";
    root.setAttribute("data-no-focus-lock", "true"); // lets Discord's focus lock leave our inputs alone
    const p = h("div", "p");
    p.setAttribute("role", "group");
    p.setAttribute("aria-modal", "true");
    const focus = build(p);
    const x = h("button", "x");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    x.addEventListener("click", closePopup);
    p.append(x);
    root.append(p);
    root.addEventListener("mousedown", e => { if (e.target === root) closePopup(); });
    root.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Escape") closePopup();
    });
    root.addEventListener("keyup", e => e.stopPropagation());
    root.addEventListener("keypress", e => e.stopPropagation());
    document.body.append(root);
    focus?.focus();
}

function row(icon: string, color: string, label: string, onClick: () => void) {
    const b = h("button", "row");
    b.type = "button";
    b.innerHTML = `<span class="ic" style="color:${color};background:${color}22">${icon}</span><span>${label}</span><svg class="ch" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    b.addEventListener("click", onClick);
    return b;
}

const PLUS = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const ENTER = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h12m0 0-4-4m4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function bar(back: (() => void) | undefined, label: string, go: () => void) {
    const b = h("div", "bar");
    const back_ = h("button", "btn back", "Back");
    back_.type = "button";
    back_.addEventListener("click", back ?? closePopup);
    const ok = h("button", "btn go", label);
    ok.type = "button";
    ok.addEventListener("click", go);
    b.append(back_, ok);
    return { bar: b, ok };
}

export function inviteCode(v: string) {
    const code = v.trim().replace(/^https?:\/\//i, "").replace(/^(www\.)?(discord\.gg|discord(app)?\.com\/invite)\//i, "").split(/[/?#\s]/)[0];
    return /^[\w-]{2,}$/.test(code) ? code : null;
}

/** Add a Server: the two choices */
export function openAdd() {
    show(p => {
        p.append(h("h2", "", "Create Your Server"), h("p", "sub", "Your server is where you and your friends hang out. Make yours and start talking."));
        p.append(row(PLUS, "#8ea2ff", "Create My Own", openCreate), row(ENTER, "#57f287", "Join a Server", () => openJoin()));
        return undefined;
    });
}

export function openJoin(below?: HTMLElement, back: (() => void) | undefined = below ? undefined : openAdd) {
    if (below) {
        under = below;
        below.setAttribute("data-sc-under", "");
    }
    show(p => {
        p.append(h("h2", "", "Join a Server"));
        const l = h("label", "", "Invite link");
        const input = h("input");
        input.type = "text";
        input.placeholder = "https://discord.gg/hTKzmak";
        input.autocomplete = "off";
        input.spellcheck = false;
        const err = h("div", "err");
        const { bar: bb, ok } = bar(back, "Join Server", async () => {
            const code = inviteCode(input.value);
            if (!code) { err.textContent = "Paste an invite link or code."; return; }
            ok.disabled = true;
            err.textContent = "";
            try {
                const { body } = await RestAPI.post({ url: `/invites/${code}`, body: {} });
                showToast({ text: `Joined ${body?.guild?.name ?? "the server"}`, variant: "success" });
                const u = under;
                closePopup();
                u?.querySelector<HTMLElement>('[aria-label="Close"]')?.click();
            } catch (e: any) {
                err.textContent = e?.body?.message ?? "That invite is invalid or has expired.";
                ok.disabled = false;
            }
        });
        input.addEventListener("keydown", e => { if (e.key === "Enter") ok.click(); });
        p.append(l, input, err, bb);
        return input;
    });
}

export function openCreate() {
    show(p => {
        p.append(h("h2", "", "Customize Your Server"), h("p", "sub", "Give your new server a personality with a name and an icon. You can always change it later."));
        let icon: string | null = null;
        const up = h("button", "up", "Upload");
        up.type = "button";
        const file = h("input");
        file.type = "file";
        file.accept = "image/*";
        file.style.display = "none";
        up.addEventListener("click", () => file.click());
        file.addEventListener("change", () => {
            const f = file.files?.[0];
            if (!f || f.size > 10 * 1024 * 1024) return;
            const r = new FileReader();
            r.onload = () => {
                icon = String(r.result);
                up.style.backgroundImage = `url("${icon}")`;
                up.textContent = "";
            };
            r.readAsDataURL(f);
        });
        const l = h("label", "", "Server name");
        const input = h("input");
        input.type = "text";
        input.value = `${(UserStore.getCurrentUser() as any)?.username ?? "My"}'s server`;
        input.maxLength = 100;
        const err = h("div", "err");
        const { bar: bb, ok } = bar(openAdd, "Create", async () => {
            const name = input.value.trim();
            if (!name) { err.textContent = "Give your server a name."; return; }
            ok.disabled = true;
            err.textContent = "";
            try {
                const { body } = await RestAPI.post({ url: "/guilds", body: { name, icon, channels: [], system_channel_id: null, guild_template_code: TEMPLATE } });
                closePopup();
                showToast({ text: `Created ${name}`, variant: "success" });
                if (body?.id) NavigationRouter.transitionToGuild(body.id);
            } catch (e: any) {
                err.textContent = e?.body?.message ?? "Could not create the server.";
                ok.disabled = false;
            }
        });
        input.addEventListener("keydown", e => { if (e.key === "Enter") ok.click(); });
        p.append(up, file, l, input, err, bb);
        return input;
    });
}
