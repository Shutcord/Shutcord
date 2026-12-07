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

import { getUserSetting } from "@api/UserSettings";
import { FormSwitch } from "@components/FormSwitch";
import { openSettingsPage } from "@plugins/commandPalette/commands/openSettings";
import { React, useStateFromStores, UserStore } from "@webpack/common";
import type { ReactNode } from "react";

type Def<T> = {
    getSetting(): T;
    updateSetting(v: T | ((old: T) => T)): Promise<void>;
    useSetting(): T;
};

function findSetting<T>(group: string, name: string): Def<T> | undefined {
    try {
        return getUserSetting<T>(group, name) as Def<T> | undefined;
    } catch {
        return undefined;
    }
}

/** Opens Discord's own page for something that is not rebuilt here. */
export function GoNative({ route, label }: { route: string; label: string; }) {
    return (
        <button type="button" className="rb-tile" onClick={() => openSettingsPage(route, label)}>
            <span>{label} in Discord</span>
        </button>
    );
}

function Unavailable({ title }: { title: string; }) {
    return (
        <div className="dp-row">
            <div className="grow"><b>{title}</b><small>Not available in this version of Discord</small></div>
        </div>
    );
}

function LiveToggle({ def, title, description, invert }: { def: Def<boolean>; title: string; description?: string; invert?: boolean; }) {
    const raw = def.useSetting();
    const value = invert ? !raw : !!raw;
    return (
        <FormSwitch
            title={title}
            description={description}
            value={value}
            hideBorder
            onChange={(v: boolean) => { void def.updateSetting(invert ? !v : v); }}
        />
    );
}

function Toggle(props: { group: string; name: string; title: string; description?: string; invert?: boolean; }) {
    const def = React.useMemo(() => findSetting<boolean>(props.group, props.name), []);
    return def ? <LiveToggle def={def} title={props.title} description={props.description} invert={props.invert} /> : <Unavailable title={props.title} />;
}

function LiveChips({ def, options }: { def: Def<number>; options: { label: string; value: number; hint: string; }[]; }) {
    const cur = Number(def.useSetting() ?? 0);
    return (
        <div className="dp-chips" role="radiogroup">
            {options.map(o => (
                <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={cur === o.value}
                    className={"dp-chip" + (cur === o.value ? " on" : "")}
                    onClick={() => { void def.updateSetting(o.value); }}
                >
                    <b>{o.label}</b>
                    <small>{o.hint}</small>
                </button>
            ))}
        </div>
    );
}

function Chips(props: { group: string; name: string; title: string; options: { label: string; value: number; hint: string; }[]; }) {
    const def = React.useMemo(() => findSetting<number>(props.group, props.name), []);
    return def ? <LiveChips def={def} options={props.options} /> : <Unavailable title={props.title} />;
}

function Row({ label, value, action, onAction }: { label: string; value: ReactNode; action?: string; onAction?(): void; }) {
    return (
        <div className="dp-row">
            <div className="grow"><small>{label}</small><b>{value}</b></div>
            {action && <button type="button" className="rb-tile dp-btn" onClick={onAction}>{action}</button>}
        </div>
    );
}

const mask = (email: string) => email.replace(/^(.).*(@.*)$/, "$1*****$2");

function created(id: string) {
    try {
        return new Date(Number((BigInt(id) >> 22n) + 1420070400000n)).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
    } catch {
        return "";
    }
}

export function AccountPage() {
    const user = useStateFromStores([UserStore], () => UserStore.getCurrentUser()) as any;
    const [reveal, setReveal] = React.useState(false);
    if (!user) return null;

    const avatar: string | undefined = user.getAvatarURL?.(void 0, 128, false);
    const edit = () => openSettingsPage("my_account", "My Account");

    return (
        <div className="rb">
            <div className="rb-hero">
                {avatar ? <img className="rb-logo dp-avatar" src={avatar} alt="" /> : <div className="rb-logo dp-avatar" />}
                <div className="grow">
                    <h2>{user.globalName || user.username}</h2>
                    <p>@{user.username}</p>
                </div>
                <button type="button" className="rb-go" onClick={() => openSettingsPage("profiles", "Profiles")}>Edit profile</button>
            </div>

            <section className="rb-card">
                <header><h3>Account info</h3><span>How you sign in</span></header>
                <div className="rb-fields">
                    <Row label="Username" value={user.username} action="Change" onAction={edit} />
                    <Row
                        label="Email"
                        value={user.email ? (reveal ? user.email : mask(user.email)) : "Not set"}
                        action={user.email ? (reveal ? "Hide" : "Reveal") : "Add"}
                        onAction={user.email ? () => setReveal(r => !r) : edit}
                    />
                    <Row label="Phone number" value={user.phone ? String(user.phone) : "Not added"} action={user.phone ? "Change" : "Add"} onAction={edit} />
                    <Row label="Account created" value={created(user.id)} />
                </div>
            </section>

            <section className="rb-card">
                <header><h3>Password &amp; security</h3><span>Keep your account safe</span></header>
                <div className="rb-fields">
                    <Row label="Password" value="••••••••" action="Change" onAction={edit} />
                    <Row label="Two-factor authentication" value={user.mfaEnabled ? "Enabled" : "Off"} action="Manage" onAction={edit} />
                    <Row label="Email verified" value={user.verified ? "Yes" : "No"} />
                </div>
            </section>
        </div>
    );
}

export function PrivacyPage() {
    return (
        <div className="rb">
            <section className="rb-card">
                <header><h3>Direct messages</h3><span>Who can reach you</span></header>
                <div className="rb-fields">
                    <Toggle
                        group="privacy"
                        name="defaultGuildsRestricted"
                        invert
                        title="Allow direct messages from server members"
                        description="Applies to new servers you join. Servers you are already in keep their own setting."
                    />
                </div>
            </section>

            <section className="rb-card">
                <header><h3>Safe direct messaging</h3><span>Scan images in direct messages for explicit content</span></header>
                <Chips
                    group="privacy"
                    name="explicitContentFilter"
                    title="Direct message filter"
                    options={[
                        { label: "Keep me safe", value: 2, hint: "Scan every direct message" },
                        { label: "My friends are nice", value: 1, hint: "Scan everyone except friends" },
                        { label: "I live on the edge", value: 0, hint: "Do not scan" }
                    ]}
                />
            </section>

            <section className="rb-card">
                <header><h3>More</h3><span>Pages that stay in Discord</span></header>
                <div className="rb-tiles">
                    <GoNative route="data_and_privacy" label="Data & Privacy" />
                    <GoNative route="authorized_apps" label="Authorized Apps" />
                    <GoNative route="family_center" label="Family Center" />
                </div>
            </section>
        </div>
    );
}
