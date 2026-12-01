/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Settings, useSettings } from "@api/Settings";
import { AccountBadge, accountFetch, AccountInfo, errorText, fileToBase64, SlotItem } from "@api/ShutcordAccount";
import { Button } from "@components/Button";
import { Heading } from "@components/Heading";
import { ImageIcon } from "@components/Icons";
import { Paragraph } from "@components/Paragraph";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { Switch } from "@components/Switch";
import { shouldShowContributorBadge } from "@utils/misc";
import { reloadBadges } from "@utils/sponsorState";
import { showToast, TextInput, useEffect, useRef, UserStore, useState } from "@webpack/common";

type Update = (info: AccountInfo) => void;

function ShowSwitch({ url, info, onUpdate }: { url: string; info: AccountInfo; onUpdate: Update; }) {
    const hidden = info.badges.find(b => b.url === url)?.hidden ?? false;
    const [busy, setBusy] = useState(false);

    async function toggle(show: boolean) {
        setBusy(true);
        try {
            const res = await accountFetch<{ badges: AccountInfo["badges"]; }>("/me/badges", {
                method: "POST",
                body: JSON.stringify({ url, hidden: !show })
            });
            onUpdate({ ...info, badges: res.badges });
            reloadBadges();
        } catch (e: any) {
            showToast({ text: e.message, variant: "critical" });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div title={hidden ? "Hidden for everyone, turn on to show" : "Shown on your profile"} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Switch checked={!hidden} onChange={toggle} disabled={busy} />
        </div>
    );
}

function SlotRow({ item, info, onUpdate }: { item: SlotItem | null; info: AccountInfo; onUpdate: Update; }) {
    const [tooltip, setTooltip] = useState(item?.tooltip ?? "");
    const [link, setLink] = useState(item?.link ?? "");
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const input = useRef<HTMLInputElement>(null);

    const preview = file ? URL.createObjectURL(file) : item?.badge;

    async function save() {
        if (!item && !file) return showToast({ text: "Pick an image first", variant: "critical" });

        setBusy(true);
        try {
            const data = file ? await fileToBase64(file) : undefined;
            const info = await accountFetch<AccountInfo>(item ? `/me/slots/${item.index}` : "/me/slots", {
                method: item ? "PATCH" : "POST",
                body: JSON.stringify({ tooltip, link, data })
            });
            setFile(null);
            if (!item) { setTooltip(""); setLink(""); }
            onUpdate(info);
            reloadBadges();
            showToast({ text: "Saved", variant: "success" });
        } catch (e: any) {
            showToast({ text: e.message, variant: "critical" });
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        setBusy(true);
        try {
            onUpdate(await accountFetch<AccountInfo>(`/me/slots/${item!.index}`, { method: "DELETE" }));
            reloadBadges();
        } catch (e: any) {
            showToast({ text: e.message, variant: "critical" });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0", flexWrap: "wrap" }}>
            <div
                onClick={() => input.current?.click()}
                style={{
                    width: 48, height: 48, borderRadius: "50%", cursor: "pointer", flex: "none",
                    background: preview ? `center / cover url(${preview})` : "var(--background-mod-subtle)",
                    display: "grid", placeItems: "center", color: "var(--text-muted)"
                }}
                title="Click to choose an image"
            >
                {!preview && <ImageIcon width={20} height={20} />}
            </div>
            <input ref={input} type="file" accept="image/*" hidden onChange={e => setFile(e.target.files?.[0] ?? null)} />
            <div style={{ flex: "1 1 160px" }}>
                <TextInput placeholder="Name shown on hover" value={tooltip} onChange={setTooltip} maxLength={60} />
            </div>
            <div style={{ flex: "2 1 220px" }}>
                <TextInput placeholder="Link, opens after a confirmation (optional)" value={link} onChange={setLink} />
            </div>
            {item && <ShowSwitch url={item.badge} info={info} onUpdate={onUpdate} />}
            <Button size="small" disabled={busy} onClick={save}>{item ? "Save" : "Add"}</Button>
            {item && <Button size="small" variant="dangerPrimary" disabled={busy} onClick={remove}>Remove</Button>}
        </div>
    );
}

const CONTRIBUTOR_ICON = "https://raw.githubusercontent.com/Shutcord/Shutcord/main/badges/shutcord.png";

function BadgeLine({ icon, name, note, children }: { icon: string; name: string; note: string; children: React.ReactNode; }) {
    return (
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0" }}>
            <img src={icon} alt="" width={40} height={40} style={{ borderRadius: "50%", flex: "none", background: "var(--background-mod-subtle)" }} />
            <div style={{ flex: 1, minWidth: 0 }}>
                <Heading tag="h4">{name}</Heading>
                <Paragraph style={{ margin: 0 }}>{note}</Paragraph>
            </div>
            {children}
        </div>
    );
}

function ShutcordBadges({ info, onUpdate }: { info: AccountInfo | null; onUpdate: Update; }) {
    const settings = useSettings(["hideOwnContributorBadge"]);
    const me = UserStore.getCurrentUser()?.id ?? "";
    const sponsor: AccountBadge[] = info?.badges.filter(b => b.kind === "sponsor") ?? [];
    const contributor = shouldShowContributorBadge(me);

    if (!contributor && !sponsor.length) return null;

    return (
        <div style={{ marginTop: 24 }}>
            <Heading>Shutcord badges</Heading>
            <Paragraph style={{ margin: "4px 0 8px" }}>Badges Shutcord gave you. Switch one off to hide it.</Paragraph>
            {contributor && (
                <BadgeLine icon={CONTRIBUTOR_ICON} name="Shutcord Contributor" note="Hidden only in your own Shutcord, other people running Shutcord still see it">
                    <Switch
                        checked={!settings.hideOwnContributorBadge}
                        onChange={v => { Settings.hideOwnContributorBadge = !v; }}
                    />
                </BadgeLine>
            )}
            {info && sponsor.map(b => (
                <BadgeLine key={b.url} icon={b.url} name={b.tooltip || "Shutcord badge"} note="Hidden for everyone">
                    <ShowSwitch url={b.url} info={info} onUpdate={onUpdate} />
                </BadgeLine>
            ))}
        </div>
    );
}

function CustomBadgesTab() {
    const [info, setInfo] = useState<AccountInfo | null>(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        setError("");
        accountFetch<AccountInfo>("/me/account").then(setInfo).catch(e => setError(errorText(e)));
    }, [attempt]);

    const empty = info ? Math.max(0, info.slots - info.items.length) : 0;

    return (
        <SettingsTab>
            <Heading>Badges</Heading>
            {error ? (
                <>
                    <Paragraph style={{ margin: "4px 0 12px" }}>Could not load your account: {error}</Paragraph>
                    <Button size="small" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
                </>
            ) : !info ? (
                <Paragraph>Loading...</Paragraph>
            ) : info.slots > 0 && (
                <>
                    <Heading tag="h3" style={{ marginTop: 8 }}>Custom badges</Heading>
                    <Paragraph style={{ margin: "4px 0 12px" }}>
                        {info.tier} gives you {info.slots} badge slot{info.slots === 1 ? "" : "s"}, {info.items.length} used.
                        The switch shows or hides a badge for everyone. Add a link and people who click your badge get asked before it opens.
                    </Paragraph>

                    {info.items.map(item => (
                        <SlotRow key={`${item.index}-${item.badge}`} item={item} info={info} onUpdate={setInfo} />
                    ))}
                    {Array.from({ length: empty }, (_, i) => (
                        <SlotRow key={`new-${info.items.length}-${i}`} item={null} info={info} onUpdate={setInfo} />
                    ))}
                </>
            )}

            <ShutcordBadges info={info} onUpdate={setInfo} />
        </SettingsTab>
    );
}

export default wrapTab(CustomBadgesTab, "Badges");
