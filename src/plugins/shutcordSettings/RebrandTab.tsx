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

import { isSettingHidden, plugins } from "@api/PluginManager";
import { useSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { OptionComponentMap } from "@components/settings/tabs/plugins/components";
import { OptionType } from "@utils/types";
import { React } from "@webpack/common";

const SECTIONS: { title: string; blurb: string; keys: string[]; }[] = [
    { title: "Look", blurb: "Palette, accent colour, corners and motion", keys: ["preset", "accent", "effects", "radius", "borders", "popup", "animations"] },
    { title: "Glass", blurb: "See-through, blurred panes for menus, popups and the settings window", keys: ["glass", "glassStrength", "glassBlur"] },
    { title: "Status bubble", blurb: "The bubble above your avatar", keys: ["bubbleStyle", "bubbleGlass", "bubbleLift", "bubbleCorners", "bubbleOpacity", "bubbleSize", "bubbleColors", "flatStatus", "customStatus", "statusCycle"] },
    { title: "Profile", blurb: "Avatars, banners and the profile editor", keys: ["avatarShape", "bannerHole", "editorDrawer", "editDots", "bannerPeek"] },
    { title: "App", blurb: "Name, icon and title of the app", keys: ["appName", "replaceText", "favicon", "title", "onlyActiveQuests"] },
    { title: "Hide parts of Discord", blurb: "Switch off the pieces you never use", keys: ["hideMembers", "hideServerList", "hideChannelList", "hideSearch", "hideNitroShop", "hideActiveNow", "hideTypingBar", "hideVoiceButtons"] }
];

const SWATCH: Record<string, [string, string]> = {
    graphite: ["#161618", "#8b8bff"],
    oled: ["#000000", "#8b8bff"],
    slate: ["#171c28", "#6c8cff"],
    mocha: ["#1d1814", "#d4a373"],
    forest: ["#131a16", "#6fcf97"],
    plum: ["#1a141c", "#c084fc"]
};

export function RebrandTab() {
    const plugin = plugins.ShutcordRebrand;
    const st = useSettings(["plugins.ShutcordRebrand.*"]).plugins.ShutcordRebrand;
    if (!plugin?.settings) return <p>The ShutcordRebrand plugin is not available.</p>;

    const def = plugin.settings.def as Record<string, any>;
    const used = new Set(SECTIONS.flatMap(s => s.keys));
    const rest = Object.keys(def).filter(k => !used.has(k));
    const sections = [...SECTIONS, { title: "More", blurb: "Everything else", keys: rest }];

    const field = (key: string) => {
        const setting = def[key];
        if (!setting || setting.type === OptionType.CUSTOM || isSettingHidden(plugin.settings!, setting)) return null;
        const Component = OptionComponentMap[setting.type as OptionType];
        return (
            <ErrorBoundary noop key={key}>
                <Component
                    id={key}
                    setting={setting}
                    onChange={(v: any) => { (st as any)[key] = v; }}
                    pluginSettings={st}
                    definedSettings={plugin.settings!}
                    closePluginSettings={() => { }}
                />
            </ErrorBoundary>
        );
    };

    const presets: { label: string; value: string; }[] = def.preset?.options ?? [];
    const cur = (st as any).preset ?? "graphite";

    return (
        <div className="rb">
            <div className="rb-hero">
                <div>
                    <h2>Rebrand</h2>
                    <p>The whole Shutcord look in one place. Changes apply instantly.</p>
                </div>
                <div className="rb-presets" role="radiogroup" aria-label="Palette">
                    {presets.map(o => {
                        const [bg, ac] = SWATCH[o.value] ?? ["#161618", "#8b8bff"];
                        return (
                            <button
                                key={o.value}
                                role="radio"
                                aria-checked={cur === o.value}
                                className={"rb-sw" + (cur === o.value ? " on" : "")}
                                title={o.label}
                                onClick={() => { (st as any).preset = o.value; }}
                                style={{ background: bg }}
                            >
                                <i style={{ background: ac }} />
                            </button>
                        );
                    })}
                </div>
            </div>
            {sections.map(sec => {
                const fields = sec.keys.map(field).filter(Boolean);
                if (!fields.length) return null;
                return (
                    <section className="rb-card" key={sec.title}>
                        <header>
                            <h3>{sec.title}</h3>
                            <span>{sec.blurb}</span>
                        </header>
                        <div className="rb-fields">{fields}</div>
                    </section>
                );
            })}
        </div>
    );
}
