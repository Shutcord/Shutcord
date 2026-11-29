/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { RestAPI } from "@webpack/common";

const CDN = "https://cdn.discordapp.com/badge-icons/";

export interface BadgePreset { key: string; label: string; group: string; icon: string; }

const preset = (group: string, key: string, label: string, icon: string): BadgePreset => ({ group, key, label, icon: CDN + icon + ".png" });

export const BADGE_PRESETS: BadgePreset[] = [
    preset("Discord", "staff", "Discord Staff", "5e74e9b61934fc1f67c65515d1f7e60d"),
    preset("Discord", "partner", "Partnered Server Owner", "3f9748e53446a137a052f3454e2de41e"),
    preset("Discord", "certified_moderator", "Moderator Programs Alumni", "fee1624003e2fee35cb398e125dc479b"),
    preset("Discord", "hypesquad", "HypeSquad Events", "bf01d1073931f921909045f3a39fd264"),
    preset("Discord", "bravery", "HypeSquad Bravery", "8a88d63823d8a71cd5e390baa45efa02"),
    preset("Discord", "brilliance", "HypeSquad Brilliance", "011940fd013da3f7fb926e4a1cd2e618"),
    preset("Discord", "balance", "HypeSquad Balance", "3aa41de486fa12454c3761e8e223442e"),
    preset("Discord", "bug1", "Discord Bug Hunter", "2717692c7dca7289b35297368a940dd0"),
    preset("Discord", "bug2", "Discord Bug Hunter (gold)", "848f79194d4be5ff5f81505cbd0ce1e6"),
    preset("Discord", "early_supporter", "Early Supporter", "7060786766c9c840eb3019e725d2b358"),
    preset("Discord", "bot_dev", "Early Verified Bot Developer", "6df5892e0f35b051f8b61eace34f4967"),
    preset("Discord", "active_dev", "Active Developer", "6bdc42827a38498929a4920da12695d9"),
    preset("Discord", "quest", "Completed a Quest", "7d9ae358c8c5e118768335dbe68b4fb8"),
    preset("Discord", "supports_commands", "Supports Commands", "6f9e37f9029ff57aef81db857890005e"),
    preset("Discord", "automod", "Uses AutoMod", "f2459b691ac7453ed6039bbcfaccbfcd"),

    preset("Nitro", "nitro", "Nitro Subscriber", "2ba85e8026a8614b640c2837bcdfe21b"),
    preset("Nitro", "tenure_1", "Nitro Bronze (1 month)", "4f33c4a9c64ce221936bd256c356f91f"),
    preset("Nitro", "tenure_3", "Nitro Silver (3 months)", "4514fab914bdbfb4ad2fa23df76121a6"),
    preset("Nitro", "tenure_6", "Nitro Gold (6 months)", "2895086c18d5531d499862e41d1155a6"),
    preset("Nitro", "tenure_12", "Nitro Platinum (1 year)", "0334688279c8359120922938dcb1d6f8"),
    preset("Nitro", "tenure_24", "Nitro Diamond (2 years)", "0d61871f72bb9a33a7ae568c1fb4f20a"),
    preset("Nitro", "tenure_36", "Nitro Emerald (3 years)", "11e2d339068b55d3a506cff34d3780f3"),
    preset("Nitro", "tenure_60", "Nitro Ruby (5 years)", "cd5e2cfd9d7f27a8cdcd3e8a8d5dc9f4"),
    preset("Nitro", "tenure_72", "Nitro Opal (6 years)", "5b154df19c53dce2af92c9b61e6be5e2"),

    preset("Server boost", "boost_1", "Server Boosting (1 month)", "51040c70d4f20a921ad6674ff86fc95c"),
    preset("Server boost", "boost_2", "Server Boosting (2 months)", "0e4080d1d333bc7ad29ef6528b6f2fb7"),
    preset("Server boost", "boost_3", "Server Boosting (3 months)", "72bed924410c304dbe3d00a6e593ff59"),
    preset("Server boost", "boost_6", "Server Boosting (6 months)", "df199d2050d3ed4ebf84d64ae83989f8"),
    preset("Server boost", "boost_9", "Server Boosting (9 months)", "996b3e870e8a22ce519b3a50e6bdd52f"),
    preset("Server boost", "boost_12", "Server Boosting (12 months)", "991c9f39ee33d7537d9f408c3e53141e"),
    preset("Server boost", "boost_15", "Server Boosting (15 months)", "cb3ae83c15e970e8f3d410bc62cb8b99"),
    preset("Server boost", "boost_18", "Server Boosting (18 months)", "7142225d31238f6387d9f09efaa02759"),
    preset("Server boost", "boost_24", "Server Boosting (24 months)", "ec92202290b48d0879b7413d2dde3bab")
];

export type CosmeticKind = "decoration" | "nameplate" | "effect";

export interface CosmeticItem {
    kind: CosmeticKind;
    /** The shop collection it belongs to, like "Deadpool & Wolverine" */
    collection: string;
    label: string;
    id: string;
    preview?: string;
    data: Record<string, any>;
}

export const COSMETIC_KINDS: { kind: CosmeticKind; label: string; }[] = [
    { kind: "decoration", label: "Avatar decorations" },
    { kind: "nameplate", label: "Nameplates" },
    { kind: "effect", label: "Profile effects" }
];

const pick = (o: any, camel: string, snake: string) => o?.[camel] ?? o?.[snake];

let catalog: Promise<CosmeticItem[]> | undefined;

/** Everything Discord sells in the shop, fetched once per session */
export function loadCatalog() {
    return catalog ??= fetchCatalog().catch(e => {
        catalog = undefined;
        throw e;
    });
}

async function fetchCatalog() {
    const res = await RestAPI.get({ url: "/collectibles-categories", query: { include_bundles: true } });
    const categories: any[] = Array.isArray(res.body) ? res.body : res.body?.categories ?? [];

    const seen = new Set<string>();
    const items: CosmeticItem[] = [];

    for (const category of categories) {
        const collection = String(category.name ?? "Other");
        const products: any[] = category.products ?? [];

        for (const product of products.flatMap(p => [p, ...(pick(p, "bundledProducts", "bundled_products") ?? [])])) {
            for (const item of product.items ?? []) {
                const skuId = String(pick(item, "skuId", "sku_id") ?? pick(product, "skuId", "sku_id") ?? item.id);
                const label = String(product.name ?? item.label ?? skuId);
                const type = item.type ?? product.type;

                let entry: CosmeticItem | undefined;
                if (type === 0 && item.asset) {
                    entry = {
                        kind: "decoration", collection, label, id: skuId,
                        preview: `https://cdn.discordapp.com/avatar-decoration-presets/${item.asset}.png?size=96&passthrough=false`,
                        data: { asset: item.asset, skuId }
                    };
                } else if (type === 1) {
                    entry = {
                        kind: "effect", collection, label, id: skuId,
                        preview: pick(item, "thumbnailPreviewSrc", "thumbnail_preview_src"),
                        data: { id: String(item.id ?? skuId), skuId }
                    };
                } else if (type === 2 && item.asset) {
                    entry = {
                        kind: "nameplate", collection, label, id: skuId,
                        preview: `https://cdn.discordapp.com/assets/collectibles/${item.asset}static.png`,
                        data: { asset: item.asset, skuId, label: item.label ?? label, palette: item.palette }
                    };
                }

                if (!entry || seen.has(entry.kind + entry.id)) continue;
                seen.add(entry.kind + entry.id);
                items.push(entry);
            }
        }
    }

    return items;
}
