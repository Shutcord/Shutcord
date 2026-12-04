/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { accountFetch, errorText } from "@api/ShutcordAccount";
import { openShutModal } from "@utils/dialog";
import { UserStore } from "@webpack/common";

import { getShutcordStatus, setOwnStatus, type ShutcordStatus, type StatusIcon } from "../shutcordProfiles";

const ICONS: [StatusIcon, string, string][] = [
    ["dot", "Dot", "<circle cx='12' cy='12' r='9' fill='currentColor'/>"],
    ["star", "Star", "<path fill='currentColor' stroke='currentColor' stroke-width='2.8' stroke-linejoin='round' d='M12 3.4l2.5 5.4 5.7.7-4.2 3.9 1.1 5.7L12 16.3 6.9 19.1 8 13.4 3.8 9.5l5.7-.7z'/>"],
    ["moon", "Moon", "<path fill='currentColor' d='M21 14.5A9.5 9.5 0 0 1 9.5 3 9.5 9.5 0 1 0 21 14.5z'/>"],
    ["heart", "Heart", "<path fill='currentColor' d='M12 21s-9-5.5-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.5-9 12-9 12z'/>"]
];

const svg = (inner: string, size: number) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const iconSvg = (k: StatusIcon, size: number) => svg(ICONS.find(i => i[0] === k)![2], size);

const CSS = `
.sc-st-row { display: flex; gap: 8px; align-items: center; margin-top: 10px; }
.sc-st-label { margin-top: 16px; font-size: 12px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; color: var(--sc-text-faint, #71717a); }
.sc-st-ic { display: grid; place-items: center; width: 40px; height: 40px; padding: 0 !important; border: 1px solid var(--sc-line, rgba(255,255,255,.08)) !important; border-radius: 12px !important; background: transparent; color: var(--sc-text-dim, #a1a1aa); }
.sc-st-ic[data-on] { border-color: var(--sc-st, #8ea2ff) !important; color: var(--sc-st, #8ea2ff); background: rgba(255, 255, 255, .05); }
.sc-st-color { width: 48px; height: 40px; padding: 2px; border: 1px solid var(--sc-line, rgba(255,255,255,.08)); border-radius: 10px; background: transparent; cursor: pointer; }
.sc-st-name { flex: 1; height: 40px; padding: 0 12px; border: 1px solid var(--sc-line, rgba(255,255,255,.08)); border-radius: 10px; background: rgba(255, 255, 255, .04); color: var(--sc-text, #e4e4e7); font: inherit; font-size: 14px; }
.sc-st-name:focus { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: -1px; }
.sc-st-preview { display: flex; align-items: center; gap: 10px; margin-top: 14px; padding: 12px; border-radius: 12px; background: rgba(255, 255, 255, .04); font-size: 14px; font-weight: 600; }
.sc-st-error { margin-top: 12px; font-size: 13px; color: #f23f43; }
`;

/** The editor for your custom status: icon, colour and name. Saves to the Shutcord server so everyone running Shutcord sees it */
export function openStatusEditor(onSaved: () => void) {
    const me = UserStore.getCurrentUser()?.id as string | undefined;
    if (!me) return;
    const start = getShutcordStatus(me);
    const state: ShutcordStatus = start ?? { color: "#8ea2ff", icon: "star", name: "" };

    openShutModal((box, close) => {
        if (!document.getElementById("sc-st-style")) {
            const style = document.createElement("style");
            style.id = "sc-st-style";
            style.textContent = CSS;
            document.head.append(style);
        }

        box.innerHTML = `<h2>Custom status</h2><p>Replaces your status dot with your own icon and colour for everyone running Shutcord.</p>
<div class="sc-st-label">Icon</div><div class="sc-st-row" data-r="icons"></div>
<div class="sc-st-label">Colour and name</div><div class="sc-st-row"><input class="sc-st-color" type="color"><input class="sc-st-name" maxlength="24" placeholder="Status name (up to 24 characters)"></div>
<div class="sc-st-preview" data-r="preview"></div>
<div class="sc-st-error" data-r="error" hidden></div>
<div class="sc-dialog-actions"><button type="button" class="sc-dialog-cancel" data-r="remove">Remove</button><button type="button" class="sc-dialog-cancel" data-r="cancel">Cancel</button><button type="button" class="sc-dialog-ok" data-r="save">Save</button></div>`;

        const $ = (k: string) => box.querySelector<HTMLElement>(`[data-r="${k}"]`)!;
        const color = box.querySelector<HTMLInputElement>(".sc-st-color")!;
        const name = box.querySelector<HTMLInputElement>(".sc-st-name")!;
        color.value = state.color;
        name.value = state.name ?? "";
        $("remove").hidden = !start;

        const paint = () => {
            box.style.setProperty("--sc-st", state.color);
            $("preview").innerHTML = `<span style="display:inline-flex;color:${state.color}">${iconSvg(state.icon, 22)}</span><span>${(state.name || "No name").replace(/</g, "&lt;")}</span>`;
            $("icons").querySelectorAll<HTMLElement>("button").forEach(b => {
                if (b.dataset.k === state.icon) b.setAttribute("data-on", "");
                else b.removeAttribute("data-on");
            });
        };

        for (const [key, label] of ICONS) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "sc-st-ic";
            b.title = label;
            b.dataset.k = key;
            b.innerHTML = iconSvg(key, 20);
            b.onclick = () => { state.icon = key; paint(); };
            $("icons").append(b);
        }
        color.oninput = () => { state.color = color.value; paint(); };
        name.oninput = () => { state.name = name.value; paint(); };
        paint();

        const send = async (body: object) => {
            const buttons = box.querySelectorAll<HTMLButtonElement>(".sc-dialog-actions button");
            buttons.forEach(b => (b.disabled = true));
            $("error").hidden = true;
            try {
                await accountFetch("/me/status", { method: "PUT", body: JSON.stringify(body) });
                return true;
            } catch (e) {
                $("error").textContent = errorText(e);
                $("error").hidden = false;
                return false;
            } finally {
                buttons.forEach(b => (b.disabled = false));
            }
        };

        $("cancel").onclick = close;
        $("save").onclick = async () => {
            const body = { color: state.color, icon: state.icon, name: (state.name ?? "").trim() };
            if (!await send(body)) return;
            setOwnStatus(me, { color: body.color, icon: body.icon, name: body.name || undefined });
            onSaved();
            close();
        };
        $("remove").onclick = async () => {
            if (!await send({})) return;
            setOwnStatus(me, null);
            onSaved();
            close();
        };
        name.focus();
    });
}
