/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { addProfileBadge, BadgePosition, ProfileBadge, removeProfileBadge } from "@api/Badges";
import { UserAreaButton, UserAreaRenderProps } from "@api/UserArea";
import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";
import { UserProfileStore, UserStore } from "@webpack/common";

import { BADGE_PRESETS } from "./catalog";
import { openLarpEditor } from "./Editor";
import { readJson, setEditorOpener, settings } from "./store";

setEditorOpener(openLarpEditor);

function targetId(): string | undefined {
    return settings.store.userId.trim() || UserStore.getCurrentUser()?.id;
}

let activeBadges: ProfileBadge[] = [];
let badgeSig = "";

function refreshBadges() {
    badgeSig = settings.store.badgeKeys;
    for (const b of activeBadges) removeProfileBadge(b);
    activeBadges = [];

    const keys = readJson<string[]>(settings.store.badgeKeys, []);
    const shouldShow = ({ userId }: { userId: string; }) => userId === targetId();

    for (const key of keys) {
        const p = BADGE_PRESETS.find(x => x.key === key);
        if (!p) continue;

        const badge: ProfileBadge = { id: `shutcord-larp-${p.key}`, key: p.key, description: p.label, iconSrc: p.icon, position: BadgePosition.START, shouldShow };
        activeBadges.push(badge);
        addProfileBadge(badge);
    }
}

interface Original {
    username: string;
    globalName: string | null | undefined;
    premiumType: number | null | undefined;
    avatarDecorationData: any;
    collectibles: any;
    profileEffect: any;
    getAvatarURL: any;
    ownAvatarFn: boolean;
}

const originals = new Map<string, Original>();
let timer: ReturnType<typeof setInterval> | undefined;
let lastTarget: string | undefined;

const same = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function restore() {
    for (const [id, o] of originals) {
        const user: any = UserStore.getUser(id);
        if (user) {
            user.username = o.username;
            user.globalName = o.globalName;
            user.premiumType = o.premiumType;
            user.avatarDecorationData = o.avatarDecorationData;
            user.collectibles = o.collectibles;
            if (o.ownAvatarFn) user.getAvatarURL = o.getAvatarURL;
            else delete user.getAvatarURL;
        }

        const profile: any = UserProfileStore.getUserProfile(id);
        if (profile) profile.profileEffect = o.profileEffect;
    }
    originals.clear();
}

function set(obj: any, key: string, value: any) {
    if (same(obj[key], value)) return false;
    obj[key] = value;
    return true;
}

function apply() {
    if (badgeSig !== settings.store.badgeKeys) refreshBadges();

    const id = targetId();
    if (!id) return;
    if (lastTarget && lastTarget !== id) restore();
    lastTarget = id;

    const user: any = UserStore.getUser(id);
    if (!user) return;
    const profile: any = UserProfileStore.getUserProfile(id);

    const { username, displayName, avatarUrl, fakeNitro } = settings.store;
    const cosmetics = readJson<any>(settings.store.cosmetics, {});

    if (!originals.has(id)) {
        originals.set(id, {
            username: user.username,
            globalName: user.globalName,
            premiumType: user.premiumType,
            avatarDecorationData: user.avatarDecorationData,
            collectibles: user.collectibles,
            profileEffect: profile?.profileEffect,
            getAvatarURL: user.getAvatarURL,
            ownAvatarFn: Object.prototype.hasOwnProperty.call(user, "getAvatarURL")
        });
    }
    const o = originals.get(id)!;
    let changed = false;

    // Discord swaps the user object out now and then, so every field is compared before it is touched
    changed = set(user, "username", username.trim() || o.username) || changed;
    changed = set(user, "globalName", displayName.trim() || o.globalName) || changed;
    changed = set(user, "premiumType", fakeNitro ? 2 : o.premiumType) || changed;

    const decoration = cosmetics.decoration ? { asset: cosmetics.decoration.asset, skuId: cosmetics.decoration.skuId, expiresAt: null } : o.avatarDecorationData;
    changed = set(user, "avatarDecorationData", decoration) || changed;

    const nameplate = cosmetics.nameplate;
    changed = set(user, "collectibles", nameplate ? { ...o.collectibles, nameplate } : o.collectibles) || changed;

    if (profile) {
        const effect = cosmetics.effect ? { id: cosmetics.effect.id, skuId: cosmetics.effect.skuId, expiresAt: null } : o.profileEffect;
        changed = set(profile, "profileEffect", effect) || changed;
    }

    const link = avatarUrl.trim();
    if (link && user.__larpAvatar !== link) {
        user.getAvatarURL = () => link;
        user.__larpAvatar = link;
        changed = true;
    } else if (!link && user.__larpAvatar) {
        if (o.ownAvatarFn) user.getAvatarURL = o.getAvatarURL;
        else delete user.getAvatarURL;
        delete user.__larpAvatar;
        changed = true;
    }

    if (changed) (UserStore as any).emitChange?.();
}

const LarpIcon = ({ className }: { className?: string; }) => (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.1 0-8 2.1-8 5.2 0 .5.4.8.8.8h6.2a6 6 0 0 1 2.4-4.6A9 9 0 0 0 12 14Zm7 .5 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z" />
    </svg>
);

function LarpButton({ iconForeground, hideTooltips, nameplate }: UserAreaRenderProps) {
    return (
        <UserAreaButton
            tooltipText={hideTooltips ? void 0 : "Larp editor"}
            icon={<LarpIcon className={iconForeground} />}
            plated={nameplate != null}
            onClick={openLarpEditor}
        />
    );
}

export default definePlugin({
    name: "ShutcordLarp",
    description: "Client side only: change how any user's name, avatar, badges and shop cosmetics look to you. Only you see it, nothing is sent to Discord",
    tags: ["Customisation", "Fun"],
    authors: [Devs.Shutcord],
    dependencies: ["UserAreaAPI"],
    settings,
    userAreaButton: {
        icon: LarpIcon,
        render: LarpButton
    },

    start() {
        refreshBadges();
        apply();
        timer = setInterval(apply, 1500);
    },

    stop() {
        clearInterval(timer);
        timer = undefined;
        for (const b of activeBadges) removeProfileBadge(b);
        activeBadges = [];
        restore();
        lastTarget = undefined;
        (UserStore as any).emitChange?.();
    }
});
