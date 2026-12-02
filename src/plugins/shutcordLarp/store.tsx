/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { OptionType } from "@utils/types";

let opener: (() => void) | undefined;

/** The editor imports the settings, so it hands itself over here instead of being imported */
export function setEditorOpener(fn: () => void) {
    opener = fn;
}

export function readJson<T>(raw: string, fallback: T): T {
    try {
        return JSON.parse(raw) ?? fallback;
    } catch {
        return fallback;
    }
}

export const settings = definePluginSettings({
    editor: {
        type: OptionType.COMPONENT,
        component: () => <Button onClick={() => opener?.()}>Open the larp editor</Button>
    },
    userId: {
        type: OptionType.STRING,
        description: "User ID to change. Leave empty to change yourself",
        default: ""
    },
    username: {
        type: OptionType.STRING,
        description: "Username shown for them (empty keeps the real one)",
        default: ""
    },
    displayName: {
        type: OptionType.STRING,
        description: "Display name shown for them (empty keeps the real one)",
        default: ""
    },
    avatarUrl: {
        type: OptionType.STRING,
        description: "Image link for their avatar (empty keeps the real one)",
        default: ""
    },
    fakeNitro: {
        type: OptionType.BOOLEAN,
        description: "Show them as a Nitro user (client side)",
        default: false
    },
    badgeKeys: {
        type: OptionType.STRING,
        description: "",
        default: "[]",
        hidden: true
    },
    cosmetics: {
        type: OptionType.STRING,
        description: "",
        default: "{}",
        hidden: true
    },
    accounts: {
        type: OptionType.STRING,
        description: "",
        default: "{}",
        hidden: true
    }
});

/** The fields above are kept separately for every account you are logged in with */
export const ACCOUNT_FIELDS = ["userId", "username", "displayName", "avatarUrl", "fakeNitro", "badgeKeys", "cosmetics"] as const;

export interface AccountLarp {
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    fakeNitro: boolean;
    badgeKeys: string;
    cosmetics: string;
    real?: { username: string; globalName: string | null | undefined; };
}
