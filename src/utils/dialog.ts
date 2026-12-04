/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface DialogOptions {
    title: string;
    body?: string;
    confirmText?: string;
    /** null hides the cancel button */
    cancelText?: string | null;
}

const STYLE_ID = "sc-dialog-style";

const CSS = `
.sc-dialog-backdrop { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .6); animation: sc-dialog-fade .15s ease; }
.sc-dialog { box-sizing: border-box; width: min(420px, calc(100vw - 32px)); padding: 22px; border: 1px solid var(--sc-line, rgba(255, 255, 255, .08)); border-radius: 14px; background: var(--sc-bg-2, #161618); color: var(--sc-text, #e4e4e7); font-family: var(--font-primary, "gg sans", sans-serif); box-shadow: 0 24px 64px rgba(0, 0, 0, .55); animation: sc-dialog-pop .18s cubic-bezier(.2, .8, .2, 1); }
.sc-dialog h2 { margin: 0; font-size: 18px; font-weight: 700; line-height: 1.3; }
.sc-dialog p { margin: 8px 0 0; font-size: 14px; line-height: 1.45; color: var(--sc-text-dim, #a1a1aa); white-space: pre-wrap; }
.sc-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
.sc-dialog button { height: 34px; padding: 0 16px; border: 0; border-radius: 8px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; transition: background-color .15s ease, filter .15s ease; }
.sc-dialog .sc-dialog-cancel { background: transparent; color: var(--sc-text, #e4e4e7); }
.sc-dialog .sc-dialog-cancel:hover { background: rgba(255, 255, 255, .07); }
.sc-dialog .sc-dialog-ok { background: var(--sc-accent, #8ea2ff); color: #0c0c0e; }
.sc-dialog .sc-dialog-ok:hover { filter: brightness(1.1); }
.sc-dialog button:focus-visible { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: 2px; }
@keyframes sc-dialog-fade { from { opacity: 0; } }
@keyframes sc-dialog-pop { from { opacity: 0; transform: scale(.96) translateY(6px); } }
`;

function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
}

/** An empty Shutcord dialog to put your own content in. Esc and a click outside close it */
export function openShutModal(fill: (box: HTMLElement, close: () => void) => void) {
    ensureStyle();
    const backdrop = document.createElement("div");
    backdrop.className = "sc-dialog-backdrop";
    const box = document.createElement("div");
    box.className = "sc-dialog";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const close = () => {
        document.removeEventListener("keydown", onKey, true);
        backdrop.remove();
    };
    function onKey(e: KeyboardEvent) {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        close();
    }
    document.addEventListener("keydown", onKey, true);
    backdrop.addEventListener("mousedown", e => { if (e.target === backdrop) close(); });
    backdrop.append(box);
    document.body.append(backdrop);
    fill(box, close);
    return close;
}

/** A small confirm / notice dialog drawn by Shutcord itself, so it never depends on Discord's own modals. Resolves true on confirm. */
export function shutDialog({ title, body, confirmText = "OK", cancelText = "Cancel" }: DialogOptions): Promise<boolean> {
    return new Promise(resolve => {
        ensureStyle();

        const backdrop = document.createElement("div");
        backdrop.className = "sc-dialog-backdrop";
        const box = document.createElement("div");
        box.className = "sc-dialog";
        box.setAttribute("role", "alertdialog");
        box.setAttribute("aria-modal", "true");

        const heading = document.createElement("h2");
        heading.textContent = title;
        box.append(heading);
        if (body) {
            const text = document.createElement("p");
            text.textContent = body;
            box.append(text);
        }

        const actions = document.createElement("div");
        actions.className = "sc-dialog-actions";
        const finish = (value: boolean) => {
            document.removeEventListener("keydown", onKey, true);
            backdrop.remove();
            resolve(value);
        };
        if (cancelText != null) {
            const cancel = document.createElement("button");
            cancel.type = "button";
            cancel.className = "sc-dialog-cancel";
            cancel.textContent = cancelText;
            cancel.onclick = () => finish(false);
            actions.append(cancel);
        }
        const ok = document.createElement("button");
        ok.type = "button";
        ok.className = "sc-dialog-ok";
        ok.textContent = confirmText;
        ok.onclick = () => finish(true);
        actions.append(ok);
        box.append(actions);

        function onKey(e: KeyboardEvent) {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                finish(false);
            } else if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                finish(true);
            }
        }
        document.addEventListener("keydown", onKey, true);
        backdrop.addEventListener("mousedown", e => { if (e.target === backdrop && cancelText != null) finish(false); });

        backdrop.append(box);
        document.body.append(backdrop);
        ok.focus();
    });
}
