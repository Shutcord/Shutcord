/*
 * Shutcord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and contributors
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

import "./home.css";

import { FormSwitch } from "@components/FormSwitch";
import { openPluginModal } from "@components/settings/tabs/plugins/PluginModal";
import Rebrand from "@plugins/shutcordRebrand";
import { ColorField } from "@utils/ColorField";
import { Slider } from "@webpack/common";
import { React } from "@webpack/common";

import { LOGO_IMAGE } from "./art";

const STYLES: Array<[string, string]> = [
    ["default", "Discord's own"],
    ["flat", "Flat"],
    ["outline", "Outline"],
    ["accent", "Accent"]
];

/** Shutcord Home: the few things people change most, at the top of the Shutcord settings */
export function ShutcordHome() {
    const s = Rebrand.settings.use(["glass", "glassStrength", "glassBlur", "animations", "accent", "bubbleStyle", "bubbleGlass", "statusDotsFlat"] as any) as any;
    const set = (k: string, v: unknown) => { (Rebrand.settings.store as any)[k] = v; };

    return (
        <section className="sc-home">
            <div className="sc-home-hero">
                <img className="sc-home-logo" src={LOGO_IMAGE} alt="" />
                <div className="sc-home-hero-text">
                    <h2>Shutcord</h2>
                    <p>Your Discord, your way. The things you change most are right here.</p>
                </div>
                <button type="button" className="sc-home-link" onClick={() => openPluginModal(Rebrand)}>All appearance settings</button>
            </div>

            <div className="sc-home-grid">
                <div className="sc-home-tile">
                    <FormSwitch
                        title="Glass"
                        description="See-through, blurred menus, popups and settings"
                        value={!!s.glass}
                        hideBorder
                        onChange={(v: boolean) => set("glass", v)}
                    />
                    {s.glass && (
                        <div className="sc-home-slider">
                            <span>Blur</span>
                            <Slider
                                markers={[0, 6, 12, 18, 24]}
                                minValue={0}
                                maxValue={24}
                                initialValue={s.glassBlur ?? 14}
                                onValueChange={(v: number) => set("glassBlur", Math.round(v))}
                                onValueRender={(v: number) => `${Math.round(v)}px`}
                                stickToMarkers={false}
                            />
                        </div>
                    )}
                    {s.glass && (
                        <div className="sc-home-slider">
                            <span>Strength</span>
                            <Slider
                                markers={[0, 25, 50, 75, 100]}
                                minValue={0}
                                maxValue={100}
                                initialValue={s.glassStrength ?? 55}
                                onValueChange={(v: number) => set("glassStrength", Math.round(v))}
                                onValueRender={(v: number) => `${Math.round(v)}`}
                                stickToMarkers={false}
                            />
                        </div>
                    )}
                </div>

                <div className="sc-home-tile">
                    <FormSwitch
                        title="Animations"
                        description="Hover, press and popup motion"
                        value={!!s.animations}
                        hideBorder
                        onChange={(v: boolean) => set("animations", v)}
                    />
                </div>

                <div className="sc-home-tile">
                    <div className="sc-home-label">Accent colour</div>
                    <ColorField value={s.accent || "#8ea2ff"} onChange={(v: string) => set("accent", v)} />
                </div>

                <div className="sc-home-tile">
                    <div className="sc-home-label">Status bubble</div>
                    <div className="sc-home-chips">
                        {STYLES.map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                className={"sc-home-chip" + ((s.bubbleStyle ?? "default") === value ? " on" : "")}
                                onClick={() => set("bubbleStyle", value)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}
