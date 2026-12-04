/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { accountFetch, errorText } from "@api/ShutcordAccount";
import { openShutModal } from "@utils/dialog";
import { openColorPopup, PALETTE_ICON } from "@utils/colorPicker";
import { UserStore } from "@webpack/common";

import { getShutcordStatus, setOwnStatus, type ShutcordStatus, type StatusIcon } from "../shutcordProfiles";

const ICONS: [StatusIcon, string, string][] = [
    ["dot", "Dot", "<circle cx='12' cy='12' r='9' fill='currentColor'/>"],
    ["star", "Star", "<path fill='currentColor' stroke='currentColor' stroke-width='2.8' stroke-linejoin='round' d='M12 3.4l2.5 5.4 5.7.7-4.2 3.9 1.1 5.7L12 16.3 6.9 19.1 8 13.4 3.8 9.5l5.7-.7z'/>"],
    ["moon", "Moon", "<mask id='scm'><rect width='24' height='24' fill='white'/><circle cx='6' cy='6' r='9' fill='black'/></mask><circle cx='12' cy='12' r='11' mask='url(#scm)' fill='currentColor'/>"],
    ["heart", "Heart", "<path fill='currentColor' d='M12 21s-9-5.5-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.5-9 12-9 12z'/>"],
    ["flower", "Flower", "<g fill='currentColor'><circle cx='12' cy='5.7' r='4.6'/><circle cx='18' cy='10.05' r='4.6'/><circle cx='15.7' cy='17.1' r='4.6'/><circle cx='8.3' cy='17.1' r='4.6'/><circle cx='6' cy='10.05' r='4.6'/><circle cx='12' cy='12' r='4'/></g>"],
    ["flame", "Flame", "<path fill='currentColor' stroke='currentColor' stroke-width='1.6' stroke-linejoin='round' d='M12.5 2.5c.6 3.6 5.5 6 5.5 11a6 6 0 0 1-12 0c0-2.4 1-4 2.4-5.4.3 1.6 1 2.6 2 3 0-3.5.6-6.2 2.1-8.6z'/>"],
    ["sparkle", "Sparkle", "<path fill='currentColor' stroke='currentColor' stroke-width='1.8' stroke-linejoin='round' d='M12 3c.8 5.2 3.8 8.2 9 9-5.2.8-8.2 3.8-9 9-.8-5.2-3.8-8.2-9-9 5.2-.8 8.2-3.8 9-9z'/>"]
];

const svg = (inner: string, size: number) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const iconSvg = (k: StatusIcon, size: number) => svg(ICONS.find(i => i[0] === k)![2], size);

const CSS = `
.sc-st-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; }
.sc-st-label { margin-top: 16px; font-size: 12px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; color: var(--sc-text-faint, #71717a); }
.sc-st-ic { display: grid; place-items: center; width: 40px; height: 40px; padding: 0 !important; border: 1px solid var(--sc-line, rgba(255,255,255,.08)) !important; border-radius: 12px !important; background: transparent; color: var(--sc-text-dim, #a1a1aa); }
.sc-st-ic[data-on] { border-color: var(--sc-st, #8ea2ff) !important; color: var(--sc-st, #8ea2ff); background: rgba(255, 255, 255, .05); }
.sc-st-sw { width: 28px; height: 28px; padding: 0 !important; border: 2px solid transparent !important; border-radius: 9px !important; cursor: pointer; transition: transform .12s ease; }
.sc-st-sw:hover { transform: scale(1.1); }
.sc-st-sw[data-on] { border-color: var(--sc-text, #e4e4e7) !important; }
.sc-st-pick { display: grid; place-items: center; width: 28px; height: 28px; padding: 0 !important; border: 1px dashed var(--sc-line-strong, rgba(255,255,255,.2)) !important; border-radius: 9px !important; background: transparent; color: var(--sc-text-dim, #a1a1aa); }
.sc-st-pick[data-on] { border-style: solid !important; border-color: var(--sc-text, #e4e4e7) !important; color: var(--sc-text, #e4e4e7); }
.sc-st-hex { margin-left: auto; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--sc-text-faint, #71717a); }
.sc-st-name { flex: 1; height: 40px; padding: 0 12px; border: 1px solid var(--sc-line, rgba(255,255,255,.08)); border-radius: 10px; background: rgba(255, 255, 255, .04); color: var(--sc-text, #e4e4e7); font: inherit; font-size: 14px; }
.sc-st-name:focus { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: -1px; }
.sc-st-preview { display: flex; align-items: center; gap: 10px; margin-top: 14px; padding: 12px; border-radius: 12px; background: rgba(255, 255, 255, .04); font-size: 14px; font-weight: 600; }
.sc-st-error { margin-top: 12px; font-size: 13px; color: #f23f43; }
`;

const LAST_KEY = "Shutcord_lastCustomStatus";

/** The custom status you used last, so it can be switched back on in one press */
export const lastCustomStatus = () => DataStore.get<ShutcordStatus>(LAST_KEY);

/** Saves your custom status to the Shutcord server (or removes it with null) and shows it right away */
export async function saveCustomStatus(me: string, status: ShutcordStatus | null) {
    await accountFetch("/me/status", { method: "PUT", body: JSON.stringify(status ? { color: status.color, icon: status.icon, name: status.name ?? "" } : {}) });
    setOwnStatus(me, status);
    if (status) await DataStore.set(LAST_KEY, status);
}

const PRESETS = ["#8ea2ff", "#34d399", "#f472b6", "#fbbf24", "#f87171", "#22d3ee", "#a78bfa", "#e4e4e7"];
const PALETTE = PALETTE_ICON;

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
<div class="sc-st-label">Colour</div><div class="sc-st-row" data-r="colours"><span class="sc-st-hex" data-r="hex"></span></div>
<div class="sc-st-label">Name</div><div class="sc-st-row"><input class="sc-st-name" maxlength="24" placeholder="Status name (up to 24 characters)"></div>
<div class="sc-st-preview" data-r="preview"></div>
<div class="sc-st-error" data-r="error" hidden></div>
<div class="sc-dialog-actions"><button type="button" class="sc-dialog-cancel" data-r="remove">Remove</button><button type="button" class="sc-dialog-cancel" data-r="cancel">Cancel</button><button type="button" class="sc-dialog-ok" data-r="save">Save</button></div>`;

        const $ = (k: string) => box.querySelector<HTMLElement>(`[data-r="${k}"]`)!;
        const name = box.querySelector<HTMLInputElement>(".sc-st-name")!;
        name.value = state.name ?? "";
        $("remove").hidden = !start;

        const paint = () => {
            box.style.setProperty("--sc-st", state.color);
            $("preview").innerHTML = `<span style="display:inline-flex;color:${state.color}">${iconSvg(state.icon, 22)}</span><span>${(state.name || "No name").replace(/</g, "&lt;")}</span>`;
            $("hex").textContent = state.color;
            $("colours").querySelectorAll<HTMLElement>("[data-c]").forEach(b => {
                const on = b.dataset.c === state.color.toLowerCase();
                if (on) b.setAttribute("data-on", "");
                else b.removeAttribute("data-on");
            });
            const custom = $("colours").querySelector<HTMLElement>(".sc-st-pick")!;
            if (PRESETS.includes(state.color.toLowerCase())) custom.removeAttribute("data-on");
            else custom.setAttribute("data-on", "");
            custom.style.color = PRESETS.includes(state.color.toLowerCase()) ? "" : state.color;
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
        for (const c of PRESETS) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "sc-st-sw";
            b.dataset.c = c;
            b.style.background = c;
            b.onclick = () => { state.color = c; paint(); };
            $("hex").before(b);
        }
        let closePicker: (() => void) | undefined;
        const pick = document.createElement("button");
        pick.type = "button";
        pick.className = "sc-st-pick";
        pick.title = "Pick any colour";
        pick.innerHTML = PALETTE;
        pick.onclick = () => { closePicker?.(); closePicker = openColorPopup(pick, state.color, v => { state.color = v; paint(); }); };
        $("hex").before(pick);
        name.oninput = () => { state.name = name.value; paint(); };
        paint();

        const run = async (status: ShutcordStatus | null) => {
            const buttons = box.querySelectorAll<HTMLButtonElement>(".sc-dialog-actions button");
            buttons.forEach(b => (b.disabled = true));
            $("error").hidden = true;
            try {
                await saveCustomStatus(me, status);
                onSaved();
                close();
            } catch (e) {
                $("error").textContent = errorText(e);
                $("error").hidden = false;
                buttons.forEach(b => (b.disabled = false));
            }
        };

        $("cancel").onclick = close;
        $("save").onclick = () => run({ color: state.color, icon: state.icon, name: (state.name ?? "").trim() || undefined });
        $("remove").onclick = () => run(null);
        name.focus();
    });
}
