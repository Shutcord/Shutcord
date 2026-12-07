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

import { openNotificationLogModal } from "@api/Notifications/notificationLog";
import { isPluginEnabled } from "@api/PluginManager";
import { useSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Divider } from "@components/Divider";
import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { FolderIcon, GithubIcon, LogIcon, PaintbrushIcon, RestartIcon } from "@components/Icons";
import { Paragraph } from "@components/Paragraph";
import { SpecialCard } from "@components/settings/SpecialCard";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { openContributorModal } from "@components/settings/tabs/plugins/ContributorModal";
import { openBadgeManager } from "@components/ShutcordBadgeManager";
import NoTrack from "@plugins/_core/noTrack";
import { SHUTCORD_API } from "@shared/api";
import { gitRemote } from "@shared/shutcordUserAgent";
import { IS_WINDOWS } from "@utils/constants";
import { Margins } from "@utils/margins";
import { isPluginDev } from "@utils/misc";
import { openRebrandSettings } from "@utils/shutcordSettingsLink";
import { relaunch } from "@utils/native";
import { promptToRestart } from "@utils/promptToRestart";
import { React, UserStore } from "@webpack/common";
import type { ComponentType } from "react";

import { BANNER_CONTRIB, BANNER_DONATE, BANNER_DONOR, LOGO_IMAGE } from "./art";
import { DonateButtonComponent, isDonor } from "./DonateButton";
import { MacOSVibrancySettings } from "./MacVibrancySettings";
import { NotificationSection } from "./NotificationSettings";
import { openPlayground } from "./playground";
import { WindowsMaterialSettings } from "./WindowsMaterialSettings";

type KeysOfType<Object, Type> = {
    [K in keyof Object]: Object[K] extends Type ? K : never;
}[keyof Object];

function Switches() {
    const settings = useSettings(["useQuickCss", "enableReactDevtools", "frameless", "nativeTitleBar", "transparent", "winCtrlQ", "disableMinSize"]);
    const { disableAnalytics } = NoTrack.settings.use(["disableAnalytics"]);

    const Switches = [
        {
            key: "useQuickCss",
            title: "Enable Custom CSS",
            description: "Apply your configured QuickCSS"
        },
        {
            value: disableAnalytics,
            updateSetting(newValue) {
                NoTrack.settings.store.disableAnalytics = newValue;
            },
            reactKey: "NoTrack::disableAnalytics",
            key: null!,
            title: "Block Discord Analytics",
            description: NoTrack.settings.def.disableAnalytics.description,
            restartRequired: NoTrack.settings.def.disableAnalytics.restartNeeded,
        },
        {
            key: "hideOwnSponsorBadges",
            title: "Hide my own Shutcord badges",
            description: "Hides the Shutcord badges on your own profile, on your screen only. Other Shutcord users still see them"
        },
        {
            key: "hideSponsorBadges",
            title: "Hide everyone's Shutcord badges",
            description: "Stops showing Shutcord sponsor and custom badges on every profile"
        },
        IS_DISCORD_DESKTOP && {
            key: "nativeTitleBar",
            title: "Enable the system's title bar in addition to Discord's custom one",
            restartRequired: true
        },
        !IS_WEB && {
            key: "transparent",
            title: "Enable window transparency",
            description: "A theme that supports transparency is required or this will do nothing. Stops the window from being resizable as a side effect",
            restartRequired: true
        },
        IS_DISCORD_DESKTOP && {
            key: "disableMinSize",
            title: "Disable minimum window size",
            description: "Allows you to resize the window to any size, even smaller than Discord's minimum size",
            restartRequired: true
        },
        !IS_WEB && IS_WINDOWS && {
            key: "winCtrlQ",
            title: "Register Ctrl+Q as shortcut to close Discord (Alternative to Alt+F4)",
            restartRequired: true
        },
        !IS_WEB && {
            key: "enableReactDevtools",
            title: "Enable React Developer Tools",
            description: "Mainly useful for plugin developers. Ignore this if you don't know what it is",
            restartRequired: true
        },
    ] satisfies Array<false | {
        key: KeysOfType<typeof settings, boolean>;
        reactKey?: string;
        title: string;
        description?: string;
        restartRequired?: boolean;
        updateSetting?(newValue: boolean): void;
        value?: boolean;
    }>;

    return Switches.map(setting => {
        if (!setting) {
            return null;
        }

        const { reactKey, key, value, title, description, restartRequired, updateSetting = v => (settings[key] = v) } = setting;

        return (
            <FormSwitch
                key={reactKey ?? key}
                title={title}
                description={description}
                value={value ?? settings[key]}
                hideBorder
                onChange={v => {
                    updateSetting(v);

                    if (restartRequired) {
                        promptToRestart("relaunch");
                    }
                }}
            />
        );
    });
}

function BadgeCard() {
    if (!SHUTCORD_API) return null;

    return (
        <div style={{ marginTop: 16 }}>
            <Heading>Your Shutcord badges</Heading>
            <Paragraph className={Margins.bottom8}>
                Hide a badge from everyone or bring it back. Right click one of your badges and pick Hide Badge From Everyone, or use the button below.
            </Paragraph>
            <Button size="small" onClick={openBadgeManager}>Manage badges</Button>
        </div>
    );
}

function Tile({ Icon, text, action }: { Icon: ComponentType<any>; text: string; action(): void; }) {
    return (
        <button type="button" className="rb-tile" onClick={action}>
            <Icon width={20} height={20} />
            <span>{text}</span>
        </button>
    );
}

function ShutcordSettings() {
    const user = UserStore?.getCurrentUser();

    return (
        <SettingsTab>
            <div className="rb">
                <div className="rb-hero">
                    <img className="rb-logo" src={LOGO_IMAGE} alt="" />
                    <div className="grow">
                        <h2>Shutcord</h2>
                        <p>Your Discord, your way.</p>
                    </div>
                    {isPluginEnabled("ShutcordRebrand") && (
                        <button type="button" className="rb-go" onClick={() => openRebrandSettings()}>Rebrand</button>
                    )}
                </div>

                <section className="rb-card">
                    <header>
                        <h3>Quick actions</h3>
                        <span>The things you reach for most</span>
                    </header>
                    <div className="rb-tiles">
                        <Tile Icon={LogIcon} text="Notification log" action={openNotificationLogModal} />
                        <Tile Icon={PaintbrushIcon} text="Edit QuickCSS" action={() => ShutcordNative.quickCss.openEditor()} />
                        {!IS_WEB && <Tile Icon={RestartIcon} text="Relaunch Discord" action={relaunch} />}
                        {!IS_WEB && <Tile Icon={FolderIcon} text="Settings folder" action={() => ShutcordNative.settings.openFolder()} />}
                        {SHUTCORD_API && <Tile Icon={PaintbrushIcon} text="Edit my profile" action={() => ShutcordNative.native.openExternal(SHUTCORD_API + "/me")} />}
                        <Tile Icon={GithubIcon} text="Source code" action={() => ShutcordNative.native.openExternal("https://github.com/" + gitRemote)} />
                        {IS_DEV && <Tile Icon={PaintbrushIcon} text="Component playground" action={() => openPlayground()} />}
                    </div>
                </section>

                <section className="rb-card">
                    <header>
                        <h3>Settings</h3>
                        <span>Behaviour of Shutcord and the window</span>
                    </header>
                    <div className="rb-fields">
                        <Switches />
                    </div>
                    <BadgeCard />
                </section>

                {isDonor(user?.id)
                    ? (
                        <SpecialCard
                            title="Donations"
                            subtitle="Thank you for donating!"
                            description="Thank you for supporting Shutcord!"
                            cardImage={LOGO_IMAGE}
                            backgroundImage={BANNER_DONOR}
                            backgroundColor="#1d1d21"
                        >
                            <DonateButtonComponent />
                        </SpecialCard>
                    )
                    : (
                        <SpecialCard
                            title="Support the Project"
                            description="Please consider supporting the development of Shutcord by donating!"
                            cardImage={LOGO_IMAGE}
                            backgroundImage={BANNER_DONATE}
                            backgroundColor="#1d1d21"
                        >
                            <DonateButtonComponent />
                        </SpecialCard>
                    )
                }

                {isPluginDev(user?.id) && (
                    <SpecialCard
                        title="Contributions"
                        subtitle="Thank you for contributing!"
                        description="Since you've contributed to Shutcord you now have a cool new badge!"
                        cardImage={LOGO_IMAGE}
                        backgroundImage={BANNER_CONTRIB}
                        backgroundColor="#1d1d21"
                        buttonTitle="See what you've contributed to"
                        buttonOnClick={() => openContributorModal(user)}
                    />
                )}

                <MacOSVibrancySettings />
                <WindowsMaterialSettings />
                <NotificationSection />
            </div>
        </SettingsTab>
    );
}

export default wrapTab(ShutcordSettings, "Shutcord Settings");
