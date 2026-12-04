/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const HEX_RE = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;
export const COLOR_PRESETS = ["#8ea2ff", "#34d399", "#f472b6", "#fbbf24", "#f87171", "#22d3ee", "#a78bfa", "#e4e4e7"];

const STYLE_ID = "sc-cp-style";
const CSS = `
.sc-cp { position: fixed; z-index: 100002; box-sizing: border-box; width: 240px; padding: 12px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 14px; background: var(--sc-bg-2, #161618); color: var(--sc-text, #e4e4e7); font-family: var(--font-primary, sans-serif); box-shadow: 0 18px 48px rgba(0,0,0,.55); animation: sc-cp-pop .14s cubic-bezier(.2,.8,.2,1); user-select: none; }
@keyframes sc-cp-pop { from { opacity: 0; transform: translateY(4px) scale(.98); } }
.sc-cp-area { position: relative; height: 130px; border-radius: 10px; cursor: crosshair; touch-action: none; background-image: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent); }
.sc-cp-thumb { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0,0,0,.4); pointer-events: none; }
.sc-cp-bar { position: relative; height: 12px; margin-top: 12px; border-radius: 6px; cursor: pointer; touch-action: none; }
.sc-cp-hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.sc-cp-alpha { background-image: linear-gradient(to right, transparent, var(--sc-cp-solid, #fff)), conic-gradient(#888 25%, #bbb 0 50%, #888 0 75%, #bbb 0); background-size: 100% 100%, 8px 8px; }
.sc-cp-bar .sc-cp-thumb { top: 50%; }
.sc-cp-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
.sc-cp-prev { flex: none; width: 32px; height: 32px; border-radius: 9px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); }
.sc-cp-hex { flex: 1; min-width: 0; height: 32px; padding: 0 10px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 9px; background: rgba(255,255,255,.04); color: inherit; font: 600 13px/1 var(--font-code, monospace); text-transform: lowercase; }
.sc-cp-hex:focus { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: -1px; }
.sc-cp-presets { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.sc-cp-presets button { width: 22px; height: 22px; padding: 0; border: 2px solid transparent; border-radius: 7px; cursor: pointer; transition: transform .12s ease; }
.sc-cp-presets button:hover { transform: scale(1.12); }
.sc-cf { display: flex; align-items: center; gap: 8px; }
.sc-cf-sw { flex: none; width: 34px; height: 34px; padding: 0; border: 1px solid var(--sc-line, rgba(255,255,255,.12)); border-radius: 10px; cursor: pointer; }
.sc-cf input { flex: 1; min-width: 0; max-width: 130px; height: 34px; padding: 0 10px; border: 1px solid var(--sc-line, rgba(255,255,255,.12)); border-radius: 10px; background: rgba(255,255,255,.04); color: var(--sc-text, #e4e4e7); font: 600 13px/1 var(--font-code, monospace); }
.sc-cf input:focus { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: -1px; }
.sc-cf-ic { flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px dashed var(--sc-line-strong, rgba(255,255,255,.2)); border-radius: 10px; background: transparent; color: var(--sc-text-dim, #a1a1aa); cursor: pointer; transition: color .12s ease, border-color .12s ease; }
.sc-cf-ic:hover { color: var(--sc-text, #e4e4e7); border-color: var(--sc-text-dim, #a1a1aa); }
`;

export function ensureColorStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
}

export const PALETTE_ICON = "<svg width='18' height='18' viewBox='0 0 24 24' aria-hidden='true'><path fill='currentColor' d='M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A3.7 3.7 0 0 0 21 8.7C21 5.4 17 3 12 3zM7.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z'/></svg>";

interface Hsva { h: number; s: number; v: number; a: number; }

function parse(hex: string): Hsva {
    const m = HEX_RE.test(hex) ? hex.slice(1) : "8ea2ff";
    const r = parseInt(m.slice(0, 2), 16) / 255, g = parseInt(m.slice(2, 4), 16) / 255, b = parseInt(m.slice(4, 6), 16) / 255;
    const a = m.length === 8 ? parseInt(m.slice(6, 8), 16) / 255 : 1;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max, a };
}

function rgbOf({ h, s, v }: Hsva) {
    const f = (n: number) => {
        const k = (n + h / 60) % 6;
        return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)].map(x => Math.round(x * 255));
}

function toHex(c: Hsva, alpha: boolean) {
    const part = (n: number) => n.toString(16).padStart(2, "0");
    const rgb = rgbOf(c).map(part).join("");
    return `#${rgb}${alpha && c.a < 1 ? part(Math.round(c.a * 255)) : ""}`;
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

function drag(el: HTMLElement, fn: (x: number, y: number) => void) {
    el.addEventListener("pointerdown", e => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent) => {
            const r = el.getBoundingClientRect();
            fn(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
        };
        move(e);
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", () => el.removeEventListener("pointermove", move), { once: true });
    });
}

/** Shutcord's own colour popup: a colour square, hue (and optionally opacity) bars, a hex box and some presets. Returns a function that closes it */
export function openColorPopup(anchor: HTMLElement, initial: string, onChange: (hex: string) => void, opts: { alpha?: boolean; } = {}) {
    ensureColorStyle();
    const alpha = !!opts.alpha;
    const c = parse(initial);
    const pop = document.createElement("div");
    pop.className = "sc-cp";
    pop.innerHTML = `<div class="sc-cp-area"><div class="sc-cp-thumb"></div></div>
<div class="sc-cp-bar sc-cp-hue"><div class="sc-cp-thumb"></div></div>
${alpha ? '<div class="sc-cp-bar sc-cp-alpha"><div class="sc-cp-thumb"></div></div>' : ""}
<div class="sc-cp-row"><div class="sc-cp-prev"></div><input class="sc-cp-hex" maxlength="${alpha ? 9 : 7}" spellcheck="false"></div>
<div class="sc-cp-presets"></div>`;
    const q = <T extends HTMLElement>(sel: string) => pop.querySelector<T>(sel)!;
    const area = q(".sc-cp-area"), hue = q(".sc-cp-hue"), prev = q(".sc-cp-prev"), input = q<HTMLInputElement>(".sc-cp-hex");
    const bar = pop.querySelector<HTMLElement>(".sc-cp-alpha");

    const paint = (emit: boolean, skipInput = false) => {
        const hex = toHex(c, alpha);
        area.style.backgroundColor = `hsl(${c.h} 100% 50%)`;
        const t = area.firstElementChild as HTMLElement;
        t.style.left = `${c.s * 100}%`;
        t.style.top = `${(1 - c.v) * 100}%`;
        (hue.firstElementChild as HTMLElement).style.left = `${(c.h / 360) * 100}%`;
        if (bar) {
            bar.style.setProperty("--sc-cp-solid", toHex({ ...c, a: 1 }, false));
            (bar.firstElementChild as HTMLElement).style.left = `${c.a * 100}%`;
        }
        prev.style.background = hex;
        if (!skipInput) input.value = hex;
        if (emit) onChange(hex);
    };

    drag(area, (x, y) => { c.s = x; c.v = 1 - y; paint(true); });
    drag(hue, x => { c.h = x * 360; paint(true); });
    if (bar) drag(bar, x => { c.a = x; paint(true); });
    input.addEventListener("input", () => {
        const v = input.value.startsWith("#") ? input.value : `#${input.value}`;
        if (!HEX_RE.test(v) || (!alpha && v.length === 9)) return;
        Object.assign(c, parse(v));
        paint(true, true);
    });
    const presets = q(".sc-cp-presets");
    for (const p of COLOR_PRESETS) {
        const b = document.createElement("button");
        b.type = "button";
        b.style.background = p;
        b.onclick = () => { Object.assign(c, parse(p), alpha ? { a: c.a } : {}); paint(true); };
        presets.append(b);
    }

    document.body.append(pop);
    const a = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
    pop.style.top = `${a.bottom + 8 + h > innerHeight ? Math.max(8, a.top - h - 8) : a.bottom + 8}px`;
    paint(false);

    const close = () => {
        document.removeEventListener("mousedown", outside, true);
        pop.remove();
    };
    function outside(e: MouseEvent) {
        if (!pop.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
    }
    document.addEventListener("mousedown", outside, true);
    return close;
}
