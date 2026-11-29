/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { SponsorsFile } from "./sponsors";

let data: SponsorsFile | null = null;
let reload: (() => void) | undefined;

export function setSponsorData(d: SponsorsFile | null) {
    data = d;
}

/** How many tier badge slots this person has, 0 if they are not a sponsor */
export function getTierSlots(userId?: string) {
    const sponsor = userId ? data?.sponsors?.[userId] : undefined;
    return (sponsor && data?.tiers?.[sponsor.tier]?.badges) || 0;
}

export function setBadgeReload(fn: (() => void) | undefined) {
    reload = fn;
}

/** Asks the badge API to fetch sponsors.json again, used after a badge was changed or hidden */
export function reloadBadges() {
    reload?.();
}
