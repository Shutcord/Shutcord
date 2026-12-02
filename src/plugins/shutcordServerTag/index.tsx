/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Shutcord and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addMemberListDecorator, removeMemberListDecorator } from "@api/MemberListDecorators";
import { addMessageDecoration, removeMessageDecoration } from "@api/MessageDecorations";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { SHUTCORD_API } from "@shared/api";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import { Margins } from "@utils/margins";
import definePlugin, { OptionType } from "@utils/types";
import { React } from "@webpack/common";

interface SavedTag {
    tag?: string;
    tagColor?: string;
    tagIcon?: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const TAG = /^[\p{L}\p{N}]{1,5}$/u;
const REFRESH_MS = 5 * 60 * 1000;

const logger = new Logger("ShutcordServerTag");
const listeners = new Set<() => void>();
let tags: Record<string, SavedTag> = {};
let timer: ReturnType<typeof setInterval> | undefined;

async function refresh() {
    try {
        const res = await fetch(`${SHUTCORD_API}/profiles.json`);
        if (!res.ok) return;
        tags = await res.json();
        listeners.forEach(l => l());
    } catch (e) {
        logger.warn("Could not load tags", e);
    }
}

const settings = definePluginSettings({
    inChat: {
        type: OptionType.BOOLEAN,
        description: "Show tags next to names in messages",
        default: true
    },
    inMembers: {
        type: OptionType.BOOLEAN,
        description: "Show tags next to names in the member list",
        default: true
    },
    edit: {
        type: OptionType.COMPONENT,
        component: () => (
            <section>
                <Heading className={Margins.bottom8}>Your tag</Heading>
                <Paragraph>
                    Set your tag, colour and a Discord emoji on your Shutcord page. Everyone running Shutcord sees it within a few minutes.
                </Paragraph>
                <Button className={Margins.top8} onClick={() => ShutcordNative.native.openExternal(`${SHUTCORD_API}/me#tag`)}>
                    Edit my tag
                </Button>
            </section>
        )
    }
});

function Icon({ icon }: { icon: string; }) {
    if (/^\d{15,22}$/.test(icon))
        return <img src={`https://cdn.discordapp.com/emojis/${icon}.webp?size=32`} alt="" width={12} height={12} style={{ display: "block" }} />;
    return <span style={{ fontSize: 11, lineHeight: 1 }}>{icon}</span>;
}

function Tag({ userId }: { userId?: string; }) {
    const [, update] = React.useReducer((n: number) => n + 1, 0);
    React.useEffect(() => {
        listeners.add(update);
        return () => void listeners.delete(update);
    }, []);

    const saved = userId ? tags[userId] : undefined;
    const text = saved?.tag?.trim();
    if (!saved || !text || !TAG.test(text)) return null;

    const color = saved.tagColor && HEX.test(saved.tagColor) ? saved.tagColor : "#8ea2ff";
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 3,
                marginLeft: 4,
                padding: "0 5px",
                height: 16,
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 700,
                lineHeight: "16px",
                verticalAlign: "middle",
                color,
                background: `${color}2e`
            }}
        >
            {saved.tagIcon && <Icon icon={saved.tagIcon} />}
            {text}
        </span>
    );
}

export default definePlugin({
    name: "ShutcordServerTag",
    description: "Custom server tags with your own text, colour and Discord emoji, set on your Shutcord page and shown to everyone running Shutcord",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    enabledByDefault: true,
    settings,

    async start() {
        addMessageDecoration("ShutcordServerTag", props =>
            settings.store.inChat ? <Tag userId={props.message?.author?.id} /> : null
        );
        addMemberListDecorator("ShutcordServerTag", ({ user }) =>
            settings.store.inMembers ? <Tag userId={user?.id} /> : null
        );
        await refresh();
        timer = setInterval(refresh, REFRESH_MS);
    },

    stop() {
        clearInterval(timer);
        removeMessageDecoration("ShutcordServerTag");
        removeMemberListDecorator("ShutcordServerTag");
    }
});
