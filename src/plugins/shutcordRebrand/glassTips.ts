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

/*
 * Glass tooltips. Discord builds a new tooltip element on every hover, and a new blurred element
 * paints once without its blur (the flash). This keeps one tooltip element in the page for good,
 * so its blur is always ready, and copies the text of Discord's tooltip into it. Discord's own
 * tooltip is hidden by CSS while this is on.
 */

const LAYER = '[class*="tooltipLayer_"]';

let tip: HTMLElement | undefined;
let observer: MutationObserver | undefined;
let current: HTMLElement | undefined;
let frame = 0;

function el() {
    if (!tip) {
        tip = document.createElement("div");
        tip.id = "sc-tip";
        document.body.append(tip);
    }
    return tip;
}

function hide() {
    cancelAnimationFrame(frame);
    current = undefined;
    tip?.removeAttribute("data-on");
}

/** Discord creates a tooltip at 0,0 and moves it a moment later: only a settled position counts */
function place(layer: HTMLElement) {
    const t = el();
    const box = layer.querySelector<HTMLElement>('[class*="tooltip_"]') ?? layer;
    const r = box.getBoundingClientRect();
    if (r.width < 2 || (r.left < 2 && r.top < 2)) {
        t.removeAttribute("data-on");
        return false;
    }
    t.style.left = `${Math.round(r.left)}px`;
    t.style.top = `${Math.round(r.top)}px`;
    t.style.minWidth = `${Math.round(r.width)}px`;
    t.style.minHeight = `${Math.round(r.height)}px`;
    t.setAttribute("data-on", "");
    return true;
}

let shownHtml = "";
let lastOpacity = 0;

function boxOf(layer: HTMLElement) {
    return layer.querySelector<HTMLElement>('[class*="tooltip_"]');
}

function copyContent(box: HTMLElement) {
    const t = el();
    shownHtml = box.innerHTML;
    t.replaceChildren(...[...box.childNodes].map(n => n.cloneNode(true)));
    for (const p of t.querySelectorAll('[class*="tooltipPointer"]')) p.remove();
}

function follow() {
    if (!current) return;
    const box = current.isConnected ? boxOf(current) : null;
    const op = box ? parseFloat(getComputedStyle(box).opacity) : 0;
    // gone: removed from the page, or Discord has started fading it out (it only ever fades out after you leave)
    if (!box || op < 0.1 || op < lastOpacity - 0.01 || getComputedStyle(current).display === "none") return hide();
    lastOpacity = op;
    if (box.innerHTML !== shownHtml) copyContent(box); // a slider's value changes while you drag
    place(current);
    frame = requestAnimationFrame(follow);
}

function show(layer: HTMLElement) {
    const t = el();
    const box = boxOf(layer);
    if (!box) return;
    copyContent(box);
    current = layer;
    lastOpacity = 0;
    t.removeAttribute("data-on"); // shown by place() once the position is real
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(follow);
}

function onPointer() {
    if (current) return;
    for (const layer of document.querySelectorAll<HTMLElement>(LAYER)) {
        const box = boxOf(layer);
        if (box && parseFloat(getComputedStyle(box).opacity) > 0.95) return show(layer);
    }
}

export function startGlassTips() {
    if (observer) return;
    document.documentElement.dataset.scCtip = "on";
    observer = new MutationObserver(records => {
        for (const rec of records) {
            for (const n of rec.addedNodes) {
                if (!(n instanceof HTMLElement)) continue;
                const layer = n.matches(LAYER) ? n : n.querySelector<HTMLElement>(LAYER);
                if (layer) return show(layer);
            }
        }
        if (current && !current.isConnected) hide();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // a tooltip Discord keeps in the page and shows again (slider values): pick it up when it is visible again
    document.addEventListener("pointerover", onPointer, true);
}

export function stopGlassTips() {
    observer?.disconnect();
    observer = undefined;
    document.removeEventListener("pointerover", onPointer, true);
    hide();
    tip?.remove();
    tip = undefined;
    delete document.documentElement.dataset.scCtip;
}
