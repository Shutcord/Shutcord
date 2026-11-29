/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { Modal, openModal, TextInput, useEffect, useState } from "@webpack/common";

import { BADGE_PRESETS, COSMETIC_KINDS, CosmeticItem, CosmeticKind, loadCatalog } from "./catalog";
import { readJson, settings } from "./store";

const TABS = ["Profile", "Badges", "Cosmetics"] as const;

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange(v: string): void; placeholder?: string; }) {
    return (
        <div style={{ marginBottom: 12 }}>
            <Heading>{label}</Heading>
            <TextInput value={value} onChange={onChange} placeholder={placeholder} />
        </div>
    );
}

function ProfileTab() {
    const s = settings.use(["userId", "username", "displayName", "avatarUrl", "fakeNitro"]);

    return (
        <div>
            <Field label="User ID" value={s.userId} onChange={v => (s.userId = v.trim())} placeholder="Empty means you" />
            <Field label="Username" value={s.username} onChange={v => (s.username = v)} placeholder="Empty keeps the real one" />
            <Field label="Display name" value={s.displayName} onChange={v => (s.displayName = v)} placeholder="Empty keeps the real one" />
            <Field label="Avatar link" value={s.avatarUrl} onChange={v => (s.avatarUrl = v)} placeholder="https://..." />
            <FormSwitch title="Show as a Nitro user" value={s.fakeNitro} onChange={v => (s.fakeNitro = v)} />
        </div>
    );
}

function BadgesTab() {
    const s = settings.use(["badgeKeys"]);
    const keys = readJson<string[]>(s.badgeKeys, []);
    const [query, setQuery] = useState("");

    const set = (key: string, on: boolean) => {
        s.badgeKeys = JSON.stringify(on ? [...keys, key] : keys.filter(k => k !== key));
    };

    const q = query.trim().toLowerCase();
    const groups = [...new Set(BADGE_PRESETS.map(p => p.group))];

    return (
        <div>
            <TextInput value={query} onChange={setQuery} placeholder="Search badges" style={{ marginBottom: 12 }} />
            {groups.map(group => {
                const list = BADGE_PRESETS.filter(p => p.group === group && (!q || p.label.toLowerCase().includes(q)));
                if (!list.length) return null;

                return (
                    <div key={group} style={{ marginBottom: 12 }}>
                        <Heading>{group}</Heading>
                        {list.map(p => (
                            <div key={p.key} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <img src={p.icon} width={24} height={24} alt="" />
                                <div style={{ flex: 1 }}>
                                    <FormSwitch title={p.label} value={keys.includes(p.key)} onChange={v => set(p.key, v)} hideBorder />
                                </div>
                            </div>
                        ))}
                    </div>
                );
            })}
        </div>
    );
}

function CosmeticsTab() {
    const s = settings.use(["cosmetics"]);
    const chosen = readJson<Partial<Record<CosmeticKind, any>>>(s.cosmetics, {});

    const [kind, setKind] = useState<CosmeticKind>("decoration");
    const [query, setQuery] = useState("");
    const [items, setItems] = useState<CosmeticItem[] | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        loadCatalog().then(setItems).catch(e => setError(e?.body?.message ?? e?.message ?? "Could not load the shop"));
    }, []);

    const choose = (item: CosmeticItem | null) => {
        const next = { ...chosen };
        if (item && JSON.stringify(chosen[kind]) !== JSON.stringify(item.data)) next[kind] = item.data;
        else delete next[kind];
        s.cosmetics = JSON.stringify(next);
    };

    if (error) return <Paragraph>{error}</Paragraph>;
    if (!items) return <Paragraph>Loading the shop...</Paragraph>;

    const q = query.trim().toLowerCase();
    const shown = items.filter(i => i.kind === kind && (!q || (i.label + " " + i.collection).toLowerCase().includes(q)));
    const collections = new Map<string, CosmeticItem[]>();
    for (const i of shown) (collections.get(i.collection) ?? collections.set(i.collection, []).get(i.collection)!).push(i);

    return (
        <div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                {COSMETIC_KINDS.map(k => (
                    <Button key={k.kind} size="small" variant={kind === k.kind ? "primary" : "secondary"} onClick={() => setKind(k.kind)}>
                        {k.label}{chosen[k.kind] ? " •" : ""}
                    </Button>
                ))}
                {chosen[kind] && <Button size="small" variant="dangerSecondary" onClick={() => choose(null)}>Remove current</Button>}
            </div>
            <TextInput value={query} onChange={setQuery} placeholder="Search by name or collection, like Deadpool" style={{ marginBottom: 12 }} />

            {!collections.size && <Paragraph>Nothing found.</Paragraph>}
            {[...collections].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => (
                <div key={name} style={{ marginBottom: 16 }}>
                    <Heading>{name}</Heading>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: 8, marginTop: 6 }}>
                        {list.map(item => {
                            const on = JSON.stringify(chosen[kind]) === JSON.stringify(item.data);
                            return (
                                <div
                                    key={item.id}
                                    onClick={() => choose(item)}
                                    title={item.label}
                                    style={{
                                        cursor: "pointer", padding: 8, borderRadius: 10, textAlign: "center",
                                        background: "var(--background-mod-subtle)",
                                        outline: on ? "2px solid var(--text-default)" : "none"
                                    }}
                                >
                                    {item.preview
                                        ? <img src={item.preview} alt="" style={{ width: "100%", height: 64, objectFit: "contain" }} onError={e => (e.currentTarget.style.visibility = "hidden")} />
                                        : <div style={{ height: 64 }} />}
                                    <div style={{ fontSize: 12, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}
        </div>
    );
}

function Editor() {
    const [tab, setTab] = useState<typeof TABS[number]>("Profile");

    return (
        <div style={{ padding: "0 16px 16px" }}>
            <Paragraph style={{ marginBottom: 12 }}>Only you see these changes. Nothing is sent to Discord.</Paragraph>
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                {TABS.map(t => (
                    <Button key={t} size="small" variant={tab === t ? "primary" : "secondary"} onClick={() => setTab(t)}>{t}</Button>
                ))}
            </div>
            {tab === "Profile" && <ProfileTab />}
            {tab === "Badges" && <BadgesTab />}
            {tab === "Cosmetics" && <CosmeticsTab />}
        </div>
    );
}

export function openLarpEditor() {
    openModal(props => (
        <Modal {...props} size="lg" title="Larp editor">
            <Editor />
        </Modal>
    ));
}
