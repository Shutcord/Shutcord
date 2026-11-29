/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AccountBadge, AccountInfo, accountFetch } from "@api/ShutcordAccount";
import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { SHUTCORD_API } from "@shared/api";
import { reloadBadges } from "@utils/sponsorState";
import { Modal, openModal, showToast, useEffect, useState } from "@webpack/common";

function BadgeList() {
    const [badges, setBadges] = useState<AccountBadge[] | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        accountFetch<AccountInfo>("/me/account")
            .then(info => setBadges(info.badges))
            .catch(e => setError(e.message));
    }, []);

    async function toggle(b: AccountBadge, shown: boolean) {
        try {
            const res = await accountFetch<{ badges: AccountBadge[]; }>("/me/badges", {
                method: "POST",
                body: JSON.stringify({ url: b.url, hidden: !shown })
            });
            setBadges(res.badges);
            reloadBadges();
            showToast({ text: shown ? "Badge shown to everyone" : "Badge hidden from everyone", variant: "success" });
        } catch (e: any) {
            showToast({ text: e.message, variant: "critical" });
        }
    }

    if (error) return <Paragraph>{error}</Paragraph>;
    if (!badges) return <Paragraph>Loading your badges...</Paragraph>;
    if (!badges.length) return <Paragraph>You have no Shutcord badges yet.</Paragraph>;

    return (
        <div>
            {badges.map(b => (
                <div key={b.url} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <img src={b.url} width={32} height={32} alt="" style={{ borderRadius: "50%", objectFit: "cover" }} />
                    <div style={{ flex: 1 }}>
                        <FormSwitch
                            title={b.tooltip || "Badge"}
                            description={b.hidden ? "Hidden from everyone" : "Visible to everyone"}
                            value={!b.hidden}
                            onChange={v => toggle(b, v)}
                            hideBorder
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function openBadgeManager() {
    openModal(props => (
        <Modal {...props} size="md" title="Your Shutcord badges">
            <div style={{ padding: "0 16px 16px" }}>
                <Paragraph style={{ marginBottom: 12 }}>
                    Switch a badge off to hide it from everyone. You can switch it back on here or on your profile page on the website.
                </Paragraph>
                <BadgeList />
                {SHUTCORD_API && (
                    <Button
                        variant="secondary"
                        style={{ marginTop: 12 }}
                        onClick={() => ShutcordNative.native.openExternal(SHUTCORD_API + "/me")}
                    >
                        Open the website
                    </Button>
                )}
            </div>
        </Modal>
    ));
}

/** Asks before leaving Discord for the link on a badge */
export function confirmOpenBadgeLink(url: string) {
    openModal(props => (
        <Modal {...props} size="sm" title="Open this link?">
            <div style={{ padding: "0 16px 16px" }}>
                <Paragraph>This badge links to a website outside of Discord. Only continue if you trust it.</Paragraph>
                <Paragraph style={{ margin: "12px 0", wordBreak: "break-all", fontWeight: 600 }}>{url}</Paragraph>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <Button variant="secondary" onClick={props.onClose}>Cancel</Button>
                    <Button
                        variant="primary"
                        onClick={() => {
                            props.onClose();
                            ShutcordNative.native.openExternal(url);
                        }}
                    >
                        Open link
                    </Button>
                </div>
            </div>
        </Modal>
    ));
}
