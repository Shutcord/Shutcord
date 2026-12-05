/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const HEX_RE = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;
export const COLOR_PRESETS = ["#ef4444", "#f97316", "#fbbf24", "#34d399", "#22d3ee", "#8ea2ff", "#a78bfa", "#f472b6"];

const RECENT_KEY = "Shutcord_recentColors";
const STYLE_ID = "sc-cp-style";
const CSS = `
.sc-cp { position: fixed; z-index: 100002; contain: layout style paint; isolation: isolate; box-sizing: border-box; width: 268px; padding: 12px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 14px; background: var(--sc-bg-2, #161618); color: var(--sc-text, #e4e4e7); font-family: var(--font-primary, sans-serif); box-shadow: 0 18px 48px rgba(0,0,0,.55); animation: sc-cp-pop .14s cubic-bezier(.2,.8,.2,1); user-select: none; -webkit-user-select: none; }
@keyframes sc-cp-pop { from { opacity: 0; transform: translateY(4px) scale(.98); } }
.sc-cp * { box-sizing: border-box; }
.sc-cp-area { position: relative; height: 150px; border-radius: 10px; cursor: crosshair; touch-action: none; outline: none; background-image: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent); }
.sc-cp-area:focus-visible, .sc-cp-bar:focus-visible { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: 2px; }
.sc-cp-thumb { position: absolute; left: 0; top: 0; width: 16px; height: 16px; margin: -8px 0 0 -8px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px rgba(0,0,0,.45), 0 1px 4px rgba(0,0,0,.4); pointer-events: none; will-change: transform; }
.sc-cp-mid { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.sc-cp-bars { flex: 1; min-width: 0; display: grid; gap: 10px; }
.sc-cp-bar { position: relative; height: 12px; border-radius: 6px; cursor: pointer; touch-action: none; outline: none; }
.sc-cp-bar .sc-cp-thumb { top: 50%; margin-top: -8px; }
.sc-cp-hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.sc-cp-alpha { background-image: linear-gradient(to right, transparent, var(--sc-cp-solid, #fff)), conic-gradient(#8a8a8f 25%, #bdbdc2 0 50%, #8a8a8f 0 75%, #bdbdc2 0); background-size: 100% 100%, 8px 8px; }
.sc-cp-btn { flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 10px; background: transparent; color: var(--sc-text-dim, #a1a1aa); cursor: pointer; transition: color .12s ease, border-color .12s ease, background .12s ease; }
.sc-cp-btn:hover { color: var(--sc-text, #e4e4e7); border-color: var(--sc-line-strong, rgba(255,255,255,.22)); background: rgba(255,255,255,.04); }
.sc-cp-btn svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.sc-cp-prev { flex: none; width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); background-image: linear-gradient(var(--sc-cp-now, #000), var(--sc-cp-now, #000)), conic-gradient(#8a8a8f 25%, #bdbdc2 0 50%, #8a8a8f 0 75%, #bdbdc2 0); background-size: 100% 100%, 8px 8px; }
.sc-cp-row { display: flex; align-items: center; gap: 6px; margin-top: 12px; }
.sc-cp-mode { flex: none; width: 46px; height: 32px; padding: 0; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 9px; background: transparent; color: var(--sc-text-dim, #a1a1aa); font: 700 11px/1 var(--font-primary, sans-serif); letter-spacing: .04em; cursor: pointer; }
.sc-cp-mode:hover { color: var(--sc-text, #e4e4e7); background: rgba(255,255,255,.04); }
.sc-cp-in { flex: 1; min-width: 0; height: 32px; padding: 0 2px; border: 1px solid var(--sc-line, rgba(255,255,255,.1)); border-radius: 9px; background: rgba(255,255,255,.04); color: inherit; font: 600 12.5px/1 var(--font-code, monospace); text-align: center; }
.sc-cp-in.hex { text-align: left; padding: 0 10px; text-transform: lowercase; }
.sc-cp-in:focus { outline: 2px solid var(--sc-accent, #8ea2ff); outline-offset: -1px; }
.sc-cp-in.bad { outline: 2px solid #f87171; outline-offset: -1px; }
.sc-cp-lbl { margin: 14px 0 6px; font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--sc-text-dim, #71717a); }
.sc-cp-sw { display: flex; flex-wrap: wrap; gap: 6px; }
.sc-cp-sw button { width: 24px; height: 24px; padding: 0; border: 1px solid rgba(255,255,255,.12); border-radius: 8px; cursor: pointer; transition: transform .12s ease; }
.sc-cp-sw button:hover { transform: scale(1.14); }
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
const DROPPER = "<svg viewBox='0 0 24 24'><path d='m2 22 1-1h3l9-9M3 21v-3l9-9'/><path d='m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4z'/></svg>";
const COPY = "<svg viewBox='0 0 24 24'><rect x='9' y='9' width='12' height='12' rx='2'/><path d='M5 15V5a2 2 0 0 1 2-2h10'/></svg>";

/** Runs fn once on the next frame however often it is called, so heavy updates do not pile up while dragging */
export function coalesce<T extends (...a: any[]) => void>(fn: T) {
    let frame = 0;
    let args: any[] = [];
    return ((...a: any[]) => {
        args = a;
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; fn(...args); });
    }) as T;
}

interface Hsva { h: number; s: number; v: number; a: number; }

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const part = (n: number) => Math.round(n).toString(16).padStart(2, "0");

function fromHex(hex: string): Hsva {
    const m = HEX_RE.test(hex) ? hex.slice(1) : "8ea2ff";
    const r = parseInt(m.slice(0, 2), 16) / 255, g = parseInt(m.slice(2, 4), 16) / 255, b = parseInt(m.slice(4, 6), 16) / 255;
    const a = m.length === 8 ? parseInt(m.slice(6, 8), 16) / 255 : 1;
    return { ...fromRgb(r, g, b), a };
}

function fromRgb(r: number, g: number, b: number) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

function rgbOf({ h, s, v }: Hsva) {
    const f = (n: number) => {
        const k = (n + h / 60) % 6;
        return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)].map(x => Math.round(x * 255));
}

function hslOf(c: Hsva) {
    const l = c.v * (1 - c.s / 2);
    const s = l === 0 || l === 1 ? 0 : (c.v - l) / Math.min(l, 1 - l);
    return [Math.round(c.h), Math.round(s * 100), Math.round(l * 100)];
}

function fromHsl(h: number, s: number, l: number): Omit<Hsva, "a"> {
    const v = l + s * Math.min(l, 1 - l);
    return { h, s: v === 0 ? 0 : 2 * (1 - l / v), v };
}

const toHex = (c: Hsva, alpha: boolean) => `#${rgbOf(c).map(part).join("")}${alpha && c.a < 1 ? part(c.a * 255) : ""}`;

function readRecent(): string[] {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").filter((x: unknown) => typeof x === "string" && HEX_RE.test(x)).slice(0, 8); } catch { return []; }
}

function pushRecent(hex: string) {
    try {
        const list = [hex, ...readRecent().filter(x => x !== hex)].slice(0, 8);
        localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch { /* storage can be blocked */ }
}

function drag(el: HTMLElement, fn: (x: number, y: number) => void, onEnd?: () => void) {
    el.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        e.preventDefault();
        el.focus({ preventScroll: true });
        el.setPointerCapture(e.pointerId);
        const box = el.getBoundingClientRect();
        // pointer events can arrive far faster than frames are drawn: keep the newest and paint once per frame
        let x = 0;
        let y = 0;
        let frame = 0;
        const paint = () => { frame = 0; fn(x, y); };
        const move = (ev: PointerEvent) => {
            x = clamp((ev.clientX - box.left) / box.width);
            y = clamp((ev.clientY - box.top) / box.height);
            if (!frame) frame = requestAnimationFrame(paint);
        };
        move(e);
        el.addEventListener("pointermove", move, { passive: true });
        const end = () => {
            el.removeEventListener("pointermove", move);
            el.removeEventListener("pointerup", end);
            el.removeEventListener("pointercancel", end);
            if (frame) { cancelAnimationFrame(frame); paint(); }
            onEnd?.();
        };
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
    });
}

type Mode = "HEX" | "RGB" | "HSL";
const MODES: Mode[] = ["HEX", "RGB", "HSL"];

/**
 * Shutcord's colour popup: a colour square, hue and (optionally) opacity bars, an eyedropper, HEX, RGB and HSL boxes,
 * presets and the colours you used last. onChange fires at most once per frame while you drag. Returns a function that closes it.
 */
export function openColorPopup(anchor: HTMLElement, initial: string, onChange: (hex: string) => void, opts: { alpha?: boolean; /** called every frame while dragging, with no saving; onChange then comes once when you let go */ onPreview?: (hex: string) => void; } = {}) {
    ensureColorStyle();
    const alpha = !!opts.alpha;
    const c = fromHex(initial);
    const start = toHex(c, alpha);
    let mode: Mode = "HEX";
    let touched = false;
    let dragging = false;
    let previewFrame = 0;
    let last = start;

    const pop = document.createElement("div");
    pop.className = "sc-cp";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Colour picker");
    pop.innerHTML = `<div class="sc-cp-area" tabindex="0" role="slider" aria-label="Saturation and brightness"><div class="sc-cp-thumb"></div></div>
<div class="sc-cp-mid">
${"EyeDropper" in window ? `<button type="button" class="sc-cp-btn" data-act="drop" title="Pick a colour from the screen" aria-label="Pick a colour from the screen">${DROPPER}</button>` : ""}
<div class="sc-cp-bars"><div class="sc-cp-bar sc-cp-hue" tabindex="0" role="slider" aria-label="Hue"><div class="sc-cp-thumb"></div></div>${alpha ? '<div class="sc-cp-bar sc-cp-alpha" tabindex="0" role="slider" aria-label="Opacity"><div class="sc-cp-thumb"></div></div>' : ""}</div>
<div class="sc-cp-prev"></div></div>
<div class="sc-cp-row"><button type="button" class="sc-cp-mode" data-act="mode" title="Change the format"></button><div class="sc-cp-fields" style="display:flex;gap:6px;flex:1;min-width:0"></div><button type="button" class="sc-cp-btn" data-act="copy" title="Copy" aria-label="Copy the colour">${COPY}</button></div>
<div class="sc-cp-lbl">Colours</div><div class="sc-cp-sw" data-sw="presets"></div>
<div class="sc-cp-recent" hidden><div class="sc-cp-lbl">Recent</div><div class="sc-cp-sw" data-sw="recent"></div></div>`;
    const q = <T extends HTMLElement>(sel: string) => pop.querySelector<T>(sel)!;
    const area = q(".sc-cp-area"), hue = q(".sc-cp-hue"), prev = q(".sc-cp-prev"), fields = q(".sc-cp-fields"), modeBtn = q(".sc-cp-mode");
    const bar = pop.querySelector<HTMLElement>(".sc-cp-alpha");
    const thumb = (el: HTMLElement) => el.firstElementChild as HTMLElement;
    let areaW = 244;
    let areaH = 150;

    // Saving a setting writes all of Shutcord's settings, so while dragging the app hears about a colour a few times a second,
    // and always gets the final one the moment you let go
    const EVERY = 120;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sentAt = 0;
    const flush = () => {
        clearTimeout(timer);
        timer = undefined;
        const hex = toHex(c, alpha);
        if (hex === last) return;
        last = hex;
        sentAt = performance.now();
        onChange(hex);
    };
    const preview = () => {
        previewFrame = 0;
        opts.onPreview?.(toHex(c, alpha));
    };
    const emit = () => {
        touched = true;
        if (opts.onPreview) {
            if (!previewFrame) previewFrame = requestAnimationFrame(preview);
            // while a bar is held only the preview runs: the colour is saved once, on release
            if (dragging) return;
        }
        if (timer) return;
        const wait = Math.max(0, EVERY - (performance.now() - sentAt));
        timer = setTimeout(flush, wait);
    };

    let inputs: HTMLInputElement[] = [];
    const showFields = () => {
        modeBtn.textContent = mode;
        fields.textContent = "";
        const count = mode === "HEX" ? 1 : alpha ? 4 : 3;
        inputs = [];
        for (let i = 0; i < count; i++) {
            const input = document.createElement("input");
            input.className = `sc-cp-in${mode === "HEX" ? " hex" : ""}`;
            input.spellcheck = false;
            input.setAttribute("aria-label", mode === "HEX" ? "Hex colour" : `${mode} value ${i + 1}`);
            if (mode === "HEX") input.maxLength = alpha ? 9 : 7;
            else input.inputMode = "numeric";
            input.addEventListener("input", () => readFields(input));
            input.addEventListener("keydown", ev => {
                if (ev.key === "Enter") close();
                else if ((ev.key === "ArrowUp" || ev.key === "ArrowDown") && mode !== "HEX") {
                    const step = (ev.key === "ArrowUp" ? 1 : -1) * (ev.shiftKey ? 10 : 1);
                    input.value = String(Math.round((Number(input.value) || 0) + step));
                    ev.preventDefault();
                    readFields(input);
                }
            });
            fields.append(input);
            inputs.push(input);
        }
        paint(false);
    };

    const readFields = (from: HTMLInputElement) => {
        let ok = true;
        if (mode === "HEX") {
            const v = from.value.startsWith("#") ? from.value : `#${from.value}`;
            ok = HEX_RE.test(v) && (alpha || v.length === 7);
            if (ok) Object.assign(c, fromHex(v), alpha ? {} : { a: 1 });
        } else {
            const n = inputs.map(i => Number(i.value));
            ok = n.slice(0, 3).every(x => Number.isFinite(x)) && inputs.slice(0, 3).every(i => i.value.trim() !== "");
            if (ok && mode === "RGB") Object.assign(c, fromRgb(clamp(n[0], 0, 255) / 255, clamp(n[1], 0, 255) / 255, clamp(n[2], 0, 255) / 255));
            else if (ok) Object.assign(c, fromHsl(clamp(n[0], 0, 360), clamp(n[1], 0, 100) / 100, clamp(n[2], 0, 100) / 100));
            if (ok && alpha && inputs[3]?.value.trim()) c.a = clamp(n[3] / 100);
        }
        from.classList.toggle("bad", !ok);
        if (!ok) return;
        paint(true, from);
    };

    const paint = (send: boolean, skip?: HTMLInputElement) => {
        const hex = toHex(c, alpha);
        area.style.backgroundColor = `hsl(${c.h} 100% 50%)`;
        const w = areaW, h = areaH;
        const at = thumb(area);
        at.style.transform = `translate(${c.s * w}px, ${(1 - c.v) * h}px)`;
        at.style.background = toHex(c, false);
        const ht = thumb(hue);
        ht.style.left = `${(c.h / 360) * 100}%`;
        ht.style.background = `hsl(${c.h} 100% 50%)`;
        if (bar) {
            bar.style.setProperty("--sc-cp-solid", toHex({ ...c, a: 1 }, false));
            const bt = thumb(bar);
            bt.style.left = `${c.a * 100}%`;
            bt.style.background = toHex({ ...c, a: 1 }, false);
        }
        prev.style.setProperty("--sc-cp-now", hex);
        const rgb = rgbOf(c);
        const values = mode === "HEX" ? [hex] : mode === "RGB" ? rgb.map(String) : hslOf(c).map(String);
        if (mode !== "HEX" && alpha) values.push(String(Math.round(c.a * 100)));
        // the number boxes catch up when the drag ends, they cost more than they are worth every frame
        if (!dragging) inputs.forEach((input, i) => {
            if (input !== skip) { input.value = values[i] ?? ""; input.classList.remove("bad"); }
        });
        if (send) emit();
    };

    const endDrag = () => { dragging = false; paint(false); flush(); };
    drag(area, (x, y) => { dragging = true; c.s = x; c.v = 1 - y; paint(true); }, endDrag);
    drag(hue, x => { dragging = true; c.h = x * 360; paint(true); }, endDrag);
    if (bar) drag(bar, x => { dragging = true; c.a = x; paint(true); }, endDrag);

    // keyboard: arrows nudge, shift makes it bigger
    pop.addEventListener("keyup", flush);
    area.addEventListener("keydown", e => {
        const d = e.shiftKey ? 0.1 : 0.01;
        if (e.key === "ArrowLeft") c.s = clamp(c.s - d);
        else if (e.key === "ArrowRight") c.s = clamp(c.s + d);
        else if (e.key === "ArrowUp") c.v = clamp(c.v + d);
        else if (e.key === "ArrowDown") c.v = clamp(c.v - d);
        else return;
        e.preventDefault();
        paint(true);
    });
    const barKeys = (el: HTMLElement, fn: (dir: number, big: boolean) => void) => el.addEventListener("keydown", e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        fn(e.key === "ArrowRight" ? 1 : -1, e.shiftKey);
        paint(true);
    });
    barKeys(hue, (dir, big) => { c.h = (c.h + dir * (big ? 10 : 1) + 360) % 360; });
    if (bar) barKeys(bar, (dir, big) => { c.a = clamp(c.a + dir * (big ? 0.1 : 0.01)); });

    const setHex = (hex: string) => {
        Object.assign(c, fromHex(hex), alpha ? {} : { a: 1 });
        paint(true);
    };
    const fillSwatches = (name: string, list: string[]) => {
        const box = q(`[data-sw="${name}"]`);
        box.textContent = "";
        for (const hex of list) {
            const b = document.createElement("button");
            b.type = "button";
            b.title = hex;
            b.setAttribute("aria-label", hex);
            b.style.background = hex;
            b.onclick = () => setHex(hex);
            box.append(b);
        }
    };
    fillSwatches("presets", COLOR_PRESETS);
    const recent = readRecent();
    if (recent.length) { fillSwatches("recent", recent); q(".sc-cp-recent").hidden = false; }

    pop.addEventListener("click", async e => {
        const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
        if (act === "mode") { mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]; showFields(); }
        else if (act === "copy") {
            try { await navigator.clipboard.writeText(toHex(c, alpha)); } catch { /* clipboard can be blocked */ }
            const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")!;
            btn.style.color = "#34d399";
            setTimeout(() => { btn.style.color = ""; }, 700);
        } else if (act === "drop") {
            try {
                const result = await new (window as any).EyeDropper().open();
                setHex(result.sRGBHex);
            } catch { /* cancelled */ }
        }
    });

    document.body.append(pop);
    const place = () => {
        const a = anchor.getBoundingClientRect();
        const w = pop.offsetWidth, h = pop.offsetHeight;
        pop.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
        pop.style.top = `${a.bottom + 8 + h > innerHeight ? Math.max(8, a.top - h - 8) : a.bottom + 8}px`;
    };
    place();
    areaW = area.offsetWidth || areaW;
    areaH = area.offsetHeight || areaH;
    showFields();

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        cancelAnimationFrame(previewFrame);
        document.removeEventListener("mousedown", outside, true);
        document.removeEventListener("keydown", onKey, true);
        removeEventListener("resize", place);
        flush();
        if (touched && last !== start) pushRecent(toHex(c, false));
        pop.remove();
    };
    function outside(e: MouseEvent) {
        if (!pop.contains(e.target as Node) && !anchor.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
        if (e.key === "Escape") { e.stopPropagation(); close(); }
    }
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("keydown", onKey, true);
    addEventListener("resize", place);
    return close;
}
