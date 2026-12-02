/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2026 Shutcord and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addMemberListDecorator, removeMemberListDecorator } from "@api/MemberListDecorators";
import { addMessageDecoration, removeMessageDecoration } from "@api/MessageDecorations";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { UserStore } from "@webpack/common";

const settings = definePluginSettings({
    tag: {
        type: OptionType.STRING,
        description: "Your custom server tag (up to 5 characters)",
        default: "SHUT"
    },
    color: {
        type: OptionType.STRING,
        description: "Tag colour as a hex code",
        default: "#8ea2ff"
    },
    solid: {
        type: OptionType.BOOLEAN,
        description: "Solid tag instead of a tinted one",
        default: false
    },
    shield: {
        type: OptionType.BOOLEAN,
        description: "Show the small shield before the tag",
        default: true
    },
    inChat: {
        type: OptionType.BOOLEAN,
        description: "Show the tag next to your name in messages",
        default: true
    },
    inMembers: {
        type: OptionType.BOOLEAN,
        description: "Show the tag next to your name in the member list",
        default: true
    }
});

function Tag({ userId }: { userId?: string; }) {
    const { tag, color, solid, shield } = settings.use(["tag", "color", "solid", "shield"]);
    const text = tag.trim().slice(0, 5);
    if (!text || !userId || userId !== UserStore.getCurrentUser()?.id) return null;

    const hex = /^#[0-9a-f]{6}$/i.test(color.trim()) ? color.trim() : "#8ea2ff";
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
                color: solid ? "#0d0d0f" : hex,
                background: solid ? hex : `${hex}2e`
            }}
        >
            {shield && (
                <svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true">
                    <path fill="currentColor" d="M4.5 0 0 1.6v3.1C0 7.2 1.8 9.2 4.5 10 7.2 9.2 9 7.2 9 4.7V1.6L4.5 0Z" />
                </svg>
            )}
            {text}
        </span>
    );
}

export default definePlugin({
    name: "ShutcordServerTag",
    description: "Set a custom server tag with your own text and colour, shown next to your name",
    tags: ["Appearance", "Customisation"],
    authors: [Devs.Shutcord],
    settings,

    start() {
        addMessageDecoration("ShutcordServerTag", props =>
            settings.store.inChat ? <Tag userId={props.message?.author?.id} /> : null
        );
        addMemberListDecorator("ShutcordServerTag", ({ user }) =>
            settings.store.inMembers ? <Tag userId={user?.id} /> : null
        );
    },

    stop() {
        removeMessageDecoration("ShutcordServerTag");
        removeMemberListDecorator("ShutcordServerTag");
    }
});
