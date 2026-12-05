/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { useEffect, useRef, useState } from "@webpack/common";

import { ensureColorStyle, HEX_RE, openColorPopup } from "./colorPicker";

interface ColorFieldProps {
    value: string;
    onChange(hex: string): void;
    /** every frame while dragging, without saving; onChange then comes once when you let go */
    onPreview?(hex: string): void;
    /** allow 8 digit hex with an opacity bar */
    alpha?: boolean;
}

/** A colour setting: a swatch, the hex code and a palette button, all opening Shutcord's colour popup */
export function ColorField({ value, onChange, onPreview, alpha }: ColorFieldProps) {
    ensureColorStyle();
    const [text, setText] = useState(value);
    const swatch = useRef<HTMLButtonElement>(null);
    useEffect(() => setText(value), [value]);

    const open = () => {
        if (swatch.current) openColorPopup(swatch.current, HEX_RE.test(value) ? value : "#8ea2ff", onChange, { alpha, onPreview });
    };

    return (
        <div className="sc-cf">
            <button ref={swatch} type="button" className="sc-cf-sw" style={{ background: HEX_RE.test(value) ? value : "transparent" }} onClick={open} aria-label="Pick a colour" />
            <input
                value={text}
                maxLength={alpha ? 9 : 7}
                spellCheck={false}
                onChange={e => {
                    const v = e.currentTarget.value.startsWith("#") ? e.currentTarget.value : `#${e.currentTarget.value}`;
                    setText(e.currentTarget.value);
                    if (HEX_RE.test(v) && (alpha || v.length === 7)) onChange(v.toLowerCase());
                }}
            />
        </div>
    );
}
