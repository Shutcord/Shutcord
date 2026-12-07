/*
 * Shutcord, a modification for Discord's desktop app
 * Copyright (c) 2022 Vendicated and Megumin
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

import { isPluginEnabled } from "@api/PluginManager";
import { definePluginSettings } from "@api/Settings";
import { BackupRestoreIcon, BadgeIcon, CloudIcon, MainSettingsIcon, PaintbrushIcon, PatchHelperIcon, PlaceholderIcon, PluginsIcon, UpdaterIcon, VesktopSettingsIcon } from "@components/Icons";
import { BackupAndRestoreTab, CloudTab, CustomBadgesTab, EnabledPluginsTab, PatchHelperTab, PluginsTab, ShutcordTab, ThemesTab, UpdaterTab } from "@components/settings/tabs";
import { RebrandTab } from "@plugins/shutcordSettings/RebrandTab";
import { Devs } from "@utils/constants";
import { isTruthy } from "@utils/guards";
import { shouldShowContributorBadge } from "@utils/misc";
import { openShutcordTab } from "@utils/shutcordSettingsLink";
import { getTierSlots } from "@utils/sponsorState";
import definePlugin, { IconProps, OptionType } from "@utils/types";
import { waitFor } from "@webpack";
import { React, UserStore } from "@webpack/common";
import type { ComponentType, PropsWithChildren, ReactNode } from "react";

import gitHash from "~git-hash";

let LayoutTypes = {
    SECTION: 1,
    SIDEBAR_ITEM: 2,
    PANEL: 3,
    CATEGORY: 5,
    CUSTOM: 19,
};
waitFor(["SECTION", "SIDEBAR_ITEM", "PANEL", "CUSTOM"], v => LayoutTypes = v);

const FallbackSectionTypes = {
    HEADER: "HEADER",
    DIVIDER: "DIVIDER",
    CUSTOM: "CUSTOM"
};
type SectionTypes = typeof FallbackSectionTypes;

type SettingsLocation =
    | "top"
    | "aboveNitro"
    | "belowNitro"
    | "aboveActivity"
    | "belowActivity"
    | "bottom";

interface SettingsLayoutNode {
    type: number;
    key?: string;
    legacySearchKey?: string;
    getLegacySearchKey?(): string;
    useLabel?(): string;
    useTitle?(): string;
    buildLayout?(): SettingsLayoutNode[];
    icon?(): ReactNode;
    render?(): ReactNode;
    StronglyDiscouragedCustomComponent?(): ReactNode;
}

interface EntryOptions {
    key: string,
    title: string,
    panelTitle?: string,
    Component: ComponentType<{}>,
    Icon: ComponentType<IconProps>;
}
interface SettingsLayoutBuilder {
    key?: string;
    buildLayout(): SettingsLayoutNode[];
}

/** Discord's entries for the Shutcord pages hand over to the custom settings window; the page itself only shows if the window is not available. */
const viaWindowCache = new Map<string, ComponentType<{}>>();
function viaWindow(windowKey: string, Component: ComponentType<{}>): ComponentType<{}> {
    let wrapped = viaWindowCache.get(windowKey);
    if (!wrapped) {
        wrapped = function ViaWindow() {
            const [opened, setOpened] = React.useState<boolean | null>(null);
            React.useEffect(() => setOpened(openShutcordTab(windowKey)), []);
            return opened === false ? <Component /> : null;
        };
        viaWindowCache.set(windowKey, wrapped);
    }
    return wrapped;
}

const settings = definePluginSettings({
    settingsLocation: {
        type: OptionType.SELECT,
        description: "Where to put the Shutcord settings section",
        options: [
            { label: "At the very top", value: "top" },
            { label: "Above the Nitro section", value: "aboveNitro", default: true },
            { label: "Below the Nitro section", value: "belowNitro" },
            { label: "Above Activity Settings", value: "aboveActivity" },
            { label: "Below Activity Settings", value: "belowActivity" },
            { label: "At the very bottom", value: "bottom" },
        ] as { label: string; value: SettingsLocation; default?: boolean; }[]
    },
    includeShutcordInfoWhenCopying: {
        type: OptionType.BOOLEAN,
        description: "Also copy Shutcord info (Shutcord, Electron, Chromium) when clicking the version info in the bottom left area of the Settings page",
        default: true
    }
});

export default definePlugin({
    name: "Settings",
    description: "Adds Settings UI and debug info",
    authors: [Devs.Ven, Devs.Megu],
    required: true,

    settings,

    patches: [
        {
            find: "#{intl::COPY_VERSION}",
            replacement: [
                {
                    match: /"footnote\/normal".{0,300}?(?=null!=(\i)&&(.{0,20}\i\.\i.{0,200}?,children:).{0,15}?("span"),{className:(\i\.\i),children:\["Build Override: ",\1\.id,\i\]\}\)\}\))/,
                    replace: (m, _buildOverride, makeRow, component, className) => {
                        return `${m},$self.makeInfoElements(${component},${className}).map(e=>${makeRow}e})),`;
                    }
                },
                {
                    match: /copyValue:\i\.join\(" "\)/g,
                    replace: "$& + $self.getInfoString()"
                }
            ]
        },
        {
            find: ".buildLayout().map",
            replacement: {
                match: /(\i)\.buildLayout\(\)(?=\.map)/,
                replace: "$self.buildLayout($1)"
            }
        }
    ],

    buildEntry(options: EntryOptions): SettingsLayoutNode {
        const { key, title, panelTitle = title, Component, Icon } = options;

        const panel: SettingsLayoutNode = {
            key: key + "_panel",
            type: LayoutTypes.PANEL,
            useTitle: () => panelTitle,
            buildLayout: () => [{
                type: LayoutTypes.CATEGORY,
                key: key + "_category",
                buildLayout: () => [{
                    type: LayoutTypes.CUSTOM,
                    key: key + "_custom",
                    Component: Component,
                    useSearchTerms: () => [title]
                }]
            }]
        };

        return ({
            key,
            type: LayoutTypes.SIDEBAR_ITEM,
            useTitle: () => title,
            icon: () => <Icon width={20} height={20} />,
            buildLayout: () => [panel]
        });
    },

    buildLayout(originalLayoutBuilder: SettingsLayoutBuilder) {
        const layout = originalLayoutBuilder.buildLayout();
        if (originalLayoutBuilder.key !== "$Root") return layout;
        if (!Array.isArray(layout)) return layout;

        if (layout.some(s => s?.key === "shutcord_section")) return layout;

        const { buildEntry } = this;

        const shutcordEntries: SettingsLayoutNode[] = [
            buildEntry({
                key: "shutcord_main",
                title: "Shutcord",
                panelTitle: "Shutcord Settings",
                Component: viaWindow("main", ShutcordTab),
                Icon: MainSettingsIcon
            }),
            buildEntry({
                key: "shutcord_plugins",
                title: "Plugins",
                Component: viaWindow("plugins", PluginsTab),
                Icon: PluginsIcon
            }),
            buildEntry({
                key: "shutcord_enabled_plugins",
                title: "Enabled Plugins",
                Component: viaWindow("enabled", EnabledPluginsTab),
                Icon: PluginsIcon
            }),
            buildEntry({
                key: "shutcord_themes",
                title: "Themes",
                Component: viaWindow("themes", ThemesTab),
                Icon: PaintbrushIcon
            }),
            (getTierSlots(UserStore.getCurrentUser()?.id) > 0 || shouldShowContributorBadge(UserStore.getCurrentUser()?.id ?? "")) && buildEntry({
                key: "shutcord_custom_badges",
                title: "Badges",
                Component: viaWindow("badges", CustomBadgesTab),
                Icon: BadgeIcon
            }),
            !IS_UPDATER_DISABLED && UpdaterTab && buildEntry({
                key: "shutcord_updater",
                title: "Updater",
                panelTitle: "Shutcord Updater",
                Component: viaWindow("updater", UpdaterTab),
                Icon: UpdaterIcon
            }),
            buildEntry({
                key: "shutcord_cloud",
                title: "Cloud",
                panelTitle: "Shutcord Cloud",
                Component: viaWindow("cloud", CloudTab),
                Icon: CloudIcon
            }),
            buildEntry({
                key: "shutcord_backup_restore",
                title: "Backup & Restore",
                Component: viaWindow("backup", BackupAndRestoreTab),
                Icon: BackupRestoreIcon
            }),
            !IS_STANDALONE && PatchHelperTab && buildEntry({
                key: "shutcord_patch_helper",
                title: "Patch Helper",
                Component: PatchHelperTab,
                Icon: PatchHelperIcon
            }),
            ...this.customEntries.map(buildEntry),
            // TODO: Remove deprecated customSections in a future update
            ...this.customSections.map((func, i) => {
                const { section, element, label } = func(FallbackSectionTypes);
                if (Object.values(FallbackSectionTypes).includes(section)) return null;

                return buildEntry({
                    key: `shutcord_deprecated_custom_${section}`,
                    title: label,
                    Component: element,
                    Icon: section === "Vesktop" ? VesktopSettingsIcon : PlaceholderIcon
                });
            })
        ].filter(isTruthy);

        const shutcordSection: SettingsLayoutNode = {
            key: "shutcord_section",
            type: LayoutTypes.SECTION,
            useTitle: () => "Shutcord Settings",
            buildLayout: () => shutcordEntries
        };

        const { settingsLocation } = settings.store;

        const places: Record<SettingsLocation, string> = {
            top: "user_section",
            aboveNitro: "billing_section",
            belowNitro: "billing_section",
            aboveActivity: "games_and_apps_section",
            belowActivity: "games_and_apps_section",
            bottom: "utility_section"
        };

        const key = places[settingsLocation] ?? places.top;
        let idx = layout.findIndex(s => typeof s?.key === "string" && s.key === key);

        if (idx === -1) {
            idx = 2;
        } else if (settingsLocation.startsWith("below")) {
            idx += 1;
        }

        layout.splice(idx, 0, shutcordSection);

        // Shutcord Rebrand gets a category of its own under the Shutcord one
        if (isPluginEnabled("ShutcordRebrand")) {
            layout.splice(idx + 1, 0, {
                key: "shutcord_rebrand_section",
                type: LayoutTypes.SECTION,
                useTitle: () => "Shutcord Rebrand",
                buildLayout: () => [buildEntry({
                    key: "shutcord_rebrand",
                    title: "Rebrand",
                    panelTitle: "Shutcord Rebrand",
                    Component: viaWindow("rebrand", RebrandTab),
                    Icon: PaintbrushIcon
                })]
            } as SettingsLayoutNode);
        }

        return layout;
    },

    /** @deprecated Use customEntries */
    customSections: [] as ((SectionTypes: SectionTypes) => any)[],
    customEntries: [] as EntryOptions[],

    get electronVersion() {
        return ShutcordNative.native.getVersions().electron || window.legcord?.electron || null;
    },

    get chromiumVersion() {
        try {
            return ShutcordNative.native.getVersions().chrome
                // @ts-expect-error Typescript will add userAgentData IMMEDIATELY
                || navigator.userAgentData?.brands?.find(b => b.brand === "Chromium" || b.brand === "Google Chrome")?.version
                || null;
        } catch { // inb4 some stupid browser throws unsupported error for navigator.userAgentData, it's only in chromium
            return null;
        }
    },

    get additionalInfo() {
        if (IS_DEV) return " (Dev)";
        if (IS_WEB) return " (Web)";
        if (IS_VESKTOP) return ` (Vesktop v${VesktopNative.app.getVersion()})`;
        if (IS_STANDALONE) return " (Standalone)";
        return "";
    },

    getInfoRows() {
        const { electronVersion, chromiumVersion, additionalInfo } = this;

        const rows = [`Shutcord ${gitHash}${additionalInfo}`];

        if (electronVersion) rows.push(`Electron ${electronVersion}`);
        if (chromiumVersion) rows.push(`Chromium ${chromiumVersion}`);

        return rows;
    },

    getInfoString() {
        if (!settings.store.includeShutcordInfoWhenCopying) return "";
        return "\n" + this.getInfoRows().join("\n");
    },

    makeInfoElements(Component: ComponentType<PropsWithChildren<{ className?: string; }>>, className: string) {
        return this.getInfoRows().map((text, i) =>
            <Component key={i} className={className}>{text}</Component>
        );
    }
});
