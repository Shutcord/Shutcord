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

import { Heading } from "@components/Heading";
import { definePluginSettings } from "@api/Settings";
import { ColorField } from "@utils/ColorField";
import { Devs } from "@utils/constants";
import { Corner, createPill, placePill } from "@utils/sheet";
import definePlugin, { OptionType } from "@utils/types";

let pill: HTMLElement | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

function draw() {
    if (!pill) return;
    const { hour24, seconds, showDate, showWeekday, timezone, label } = settings.store;
    const now = new Date();
    const tz = timezone.trim() || undefined;
    let time: string;
    try {
        time = now.toLocaleTimeString([], {
            hour: "2-digit", minute: "2-digit", second: seconds ? "2-digit" : undefined, hour12: !hour24, timeZone: tz
        });
    } catch {
        time = now.toLocaleTimeString();
    }
    const parts: string[] = [];
    if (label.trim()) parts.push(label.trim());
    parts.push(time);
    if (showWeekday || showDate) {
        try {
            parts.push(now.toLocaleDateString([], {
                weekday: showWeekday ? "short" : undefined,
                day: showDate ? "numeric" : undefined,
                month: showDate ? "short" : undefined,
                timeZone: tz
            }));
        } catch { /* bad timezone, the time line already fell back */ }
    }
    pill.replaceChildren(...parts.map((t, i) => {
        const line = document.createElement("div");
        line.textContent = t;
        if (i < parts.length - 1 || parts.length === 1) line.style.fontWeight = "700";
        else line.style.opacity = ".7";
        return line;
    }));
}

function color(v: string, fallback: string) {
    return /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v.trim()) ? (v.trim().startsWith("#") ? v.trim() : "#" + v.trim()) : fallback;
}

/** Position, size, shape and colours all live here so a setting change just calls it again */
function layout() {
    if (!pill) return;
    const { corner, size, coverTitle, shape, textColor, bgColor, bgOpacity, borderColor, borderWidth, font, shadow, offset } = { ...settings.store, ...preview };
    placePill(pill, corner as Corner);

    // placePill uses a fixed 12px edge gap, move it by the offset setting instead
    const gap = `${Math.round(offset)}px`;
    for (const side of ["top", "bottom", "left", "right"] as const) {
        if (pill.style[side] === "12px") pill.style[side] = gap;
    }

    const px = Math.round(size);
    pill.style.fontSize = `${px}px`;
    pill.style.fontFamily = font === "mono" ? "ui-monospace, SFMono-Regular, Consolas, monospace"
        : font === "serif" ? "Georgia, 'Times New Roman', serif" : "system-ui, sans-serif";
    pill.style.color = color(textColor, "#e4e4e7");
    pill.style.textAlign = "center";
    pill.style.lineHeight = "1.2";
    pill.style.display = "flex";
    pill.style.flexDirection = "column";
    pill.style.justifyContent = "center";
    pill.style.alignItems = "center";
    pill.style.boxSizing = "border-box";
    pill.style.width = pill.style.height = pill.style.minWidth = pill.style.minHeight = "";
    pill.style.padding = `${Math.round(px * 0.4)}px ${Math.round(px * 0.85)}px`;

    const bg = color(bgColor, "#18181b");
    const alpha = Math.round(Math.max(0, Math.min(100, bgOpacity)) * 2.55).toString(16).padStart(2, "0");
    const full = bg.length === 4 ? "#" + [...bg.slice(1)].map(c => c + c).join("") : bg.slice(0, 7);
    pill.style.background = `${full}${alpha}`;
    pill.style.border = borderWidth > 0 ? `${borderWidth}px solid ${color(borderColor, "#ffffff1a")}` : "0";
    pill.style.boxShadow = shadow ? "0 6px 20px rgba(0,0,0,.35)" : "none";
    pill.style.zIndex = "9990";

    switch (shape) {
        case "square":
            pill.style.borderRadius = "0";
            break;
        case "rounded":
            pill.style.borderRadius = `${Math.round(px * 0.5)}px`;
            break;
        case "squircle":
            pill.style.borderRadius = "32%";
            pill.style.width = pill.style.height = `${Math.round(px * 6)}px`;
            pill.style.padding = "0";
            break;
        case "circle":
            pill.style.borderRadius = "50%";
            pill.style.width = pill.style.height = `${Math.round(px * 6)}px`;
            pill.style.padding = "0";
            break;
        default:
            pill.style.borderRadius = "999px";
    }

    // the top center spot is where Discord writes the page name (the "Friends" text), so the clock takes its place.
    // It keeps your own colours and border, only fully opaque so the page name underneath can't show through
    if (corner === "top-center" && coverTitle && shape !== "circle" && shape !== "squircle") {
        pill.style.top = "0";
        pill.style.borderRadius = shape === "square" ? "0" : "0 0 12px 12px";
        pill.style.minWidth = "260px";
        pill.style.background = full;
        pill.style.zIndex = "99999";
    }
    draw();
}

const DEFAULTS = { textColor: "#e4e4e7", bgColor: "#18181b", borderColor: "#ffffff1a" } as const;

// a colour being dragged in the picker shows on the clock before it is saved
let preview: Partial<Record<"textColor" | "bgColor" | "borderColor", string>> = {};

function ClockColor({ name, label, alpha }: { name: keyof typeof DEFAULTS; label: string; alpha?: boolean; }) {
    const value = settings.use([name])[name] || DEFAULTS[name];
    return (
        <section style={{ marginBottom: 12 }}>
            <Heading>{label}</Heading>
            <ColorField value={value} alpha={alpha} onPreview={v => { preview = { [name]: v }; layout(); }} onChange={v => { settings.store[name] = v; preview = {}; layout(); }} />
        </section>
    );
}

const settings = definePluginSettings({
    corner: {
        type: OptionType.SELECT,
        description: "Where the clock sits",
        options: [
            { label: "Bottom right", value: "bottom-right", default: true },
            { label: "Bottom center", value: "bottom-center" },
            { label: "Bottom left", value: "bottom-left" },
            { label: "Top right", value: "top-right" },
            { label: "Top center", value: "top-center" },
            { label: "Top left", value: "top-left" }
        ],
        onChange: layout
    },
    shape: {
        type: OptionType.SELECT,
        description: "Shape of the clock",
        options: [
            { label: "Pill", value: "pill", default: true },
            { label: "Rounded", value: "rounded" },
            { label: "Squared", value: "square" },
            { label: "Squircle", value: "squircle" },
            { label: "Circle", value: "circle" }
        ],
        onChange: layout
    },
    size: {
        type: OptionType.SLIDER,
        description: "Size of the clock",
        markers: [10, 12, 14, 18, 22, 28, 36],
        default: 12,
        stickToMarkers: false,
        onChange: layout
    },
    offset: {
        type: OptionType.SLIDER,
        description: "Distance from the window edge",
        markers: [0, 6, 12, 24, 36, 48],
        default: 12,
        stickToMarkers: false,
        onChange: layout
    },
    textColor: {
        type: OptionType.COMPONENT,
        component: () => <ClockColor name="textColor" label="Text colour" />
    },
    bgColor: {
        type: OptionType.COMPONENT,
        component: () => <ClockColor name="bgColor" label="Background colour" />
    },
    bgOpacity: {
        type: OptionType.SLIDER,
        description: "Background opacity in percent",
        markers: [0, 25, 50, 75, 85, 100],
        default: 85,
        stickToMarkers: false,
        onChange: layout
    },
    borderColor: {
        type: OptionType.COMPONENT,
        component: () => <ClockColor name="borderColor" label="Border colour" alpha />
    },
    borderWidth: {
        type: OptionType.SLIDER,
        description: "Border thickness",
        markers: [0, 1, 2, 3, 4],
        default: 1,
        stickToMarkers: true,
        onChange: layout
    },
    shadow: { type: OptionType.BOOLEAN, description: "Soft shadow under the clock", default: false, onChange: layout },
    font: {
        type: OptionType.SELECT,
        description: "Font",
        options: [
            { label: "Sans", value: "sans", default: true },
            { label: "Mono", value: "mono" },
            { label: "Serif", value: "serif" }
        ],
        onChange: layout
    },
    label: { type: OptionType.STRING, description: "Small text above the time, for example a city name. Leave empty for none", default: "", onChange: layout },
    timezone: { type: OptionType.STRING, description: "Time zone, for example Europe/Rome or America/New_York. Leave empty for your own", default: "", onChange: layout },
    showDate: { type: OptionType.BOOLEAN, description: "Show the date under the time", default: false, onChange: layout },
    showWeekday: { type: OptionType.BOOLEAN, description: "Show the weekday under the time", default: false, onChange: layout },
    coverTitle: {
        type: OptionType.BOOLEAN,
        description: "At top center, replace the page name in the title bar (the Friends text) instead of floating over it. Pill, rounded and squared shapes only",
        default: true,
        onChange: layout
    },
    hour24: { type: OptionType.BOOLEAN, description: "Use the 24 hour clock", default: true, onChange: draw },
    seconds: { type: OptionType.BOOLEAN, description: "Show seconds", default: false, onChange: draw }
});

export default definePlugin({
    name: "ShutcordClock",
    description: "A clock floating in a corner of the window. Choose the shape (pill, squared, squircle, circle), colours, font, date and time zone",
    tags: ["Utility", "Appearance"],
    authors: [Devs.Shutcord],
    settings,

    start() {
        pill = createPill("sc-clock", settings.store.corner as Corner);
        layout();
        timer = setInterval(draw, 1000);
    },

    stop() {
        clearInterval(timer);
        pill?.remove();
        pill = undefined;
    }
});
