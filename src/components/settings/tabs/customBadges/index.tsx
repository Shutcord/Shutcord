/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AccountInfo, accountFetch, errorText, fileToBase64, SlotItem } from "@api/ShutcordAccount";
import { Button } from "@components/Button";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { SettingsTab, wrapTab } from "@components/settings/tabs/BaseTab";
import { Switch } from "@components/Switch";
import { reloadBadges } from "@utils/sponsorState";
import { showToast, TextInput, useEffect, useRef, useState } from "@webpack/common";

type Update = (info: AccountInfo) => void;

function ShowSwitch({ item, info, onUpdate }: { item: SlotItem; info: AccountInfo; onUpdate: Update; }) {
    const hidden = info.badges.find(b => b.url === item.badge)?.hidden ?? false;
    const [busy, setBusy] = useState(false);

    async function toggle(show: boolean) {
        setBusy(true);
        try {
            const res = await accountFetch<{ badges: AccountInfo["badges"]; }>("/me/badges", {
                method: "POST",
                body: JSON.stringify({ url: item.badge, hidden: !show })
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
                {!preview && "+"}
            </div>
            <input ref={input} type="file" accept="image/*" hidden onChange={e => setFile(e.target.files?.[0] ?? null)} />
            <div style={{ flex: "1 1 160px" }}>
                <TextInput placeholder="Name shown on hover" value={tooltip} onChange={setTooltip} maxLength={60} />
            </div>
            <div style={{ flex: "2 1 220px" }}>
                <TextInput placeholder="Link, opens after a confirmation (optional)" value={link} onChange={setLink} />
            </div>
            {item && <ShowSwitch item={item} info={info} onUpdate={onUpdate} />}
            <Button size="small" disabled={busy} onClick={save}>{item ? "Save" : "Add"}</Button>
            {item && <Button size="small" variant="dangerPrimary" disabled={busy} onClick={remove}>Remove</Button>}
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

    if (error) return (
        <SettingsTab>
            <Heading>Custom Badges</Heading>
            <Paragraph style={{ margin: "4px 0 12px" }}>Could not load your badges: {error}</Paragraph>
            <Button size="small" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
        </SettingsTab>
    );
    if (!info) return <SettingsTab><Paragraph>Loading...</Paragraph></SettingsTab>;

    const empty = Math.max(0, info.slots - info.items.length);

    return (
        <SettingsTab>
            <Heading>Custom Badges</Heading>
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
        </SettingsTab>
    );
}

export default wrapTab(CustomBadgesTab, "Custom Badges");
