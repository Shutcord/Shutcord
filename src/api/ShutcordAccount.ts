/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { SHUTCORD_API } from "@shared/api";
import { OAuth2AuthorizeModal, openModal, React, RestAPI } from "@webpack/common";

/** Rejects with a readable message if something never answers, so the settings page cannot load forever */
function withTimeout<T>(promise: Promise<T>, ms: number, what: string) {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${what} did not answer in ${ms / 1000} seconds`)), ms);
        promise.then(v => { clearTimeout(timer); resolve(v); }, e => { clearTimeout(timer); reject(e); });
    });
}

const TOKEN_KEY = "Shutcord_account_token";
let token: string | undefined;

/** Asks Discord for a login code without showing anything. Works when the request is accepted as is */
async function silentCode(cfg: any): Promise<string | null> {
    const query = new URLSearchParams({
        client_id: cfg.clientId,
        response_type: "code",
        redirect_uri: cfg.redirectUri,
        scope: "identify"
    });
    const res: any = await withTimeout(RestAPI.post({
        url: `/oauth2/authorize?${query}`,
        body: { authorize: true, permissions: "0" }
    }), 20000, "Discord's login request");
    const location = res?.body?.location;
    return location ? new URL(location).searchParams.get("code") : null;
}

/** Shows Discord's own "Authorize" window, the same one every other login in Shutcord uses */
function modalCode(cfg: any) {
    return new Promise<string>((resolve, reject) => {
        let done = false;
        openModal((props: any) => React.createElement(OAuth2AuthorizeModal, {
            ...props,
            scopes: ["identify"],
            responseType: "code",
            redirectUri: cfg.redirectUri,
            permissions: 0n,
            clientId: cfg.clientId,
            cancelCompletesFlow: false,
            callback: ({ location }: any) => {
                done = true;
                const code = location ? new URL(location).searchParams.get("code") : null;
                code ? resolve(code) : reject(new Error("Discord did not give a login code"));
            }
        }), {
            onCloseCallback: () => { if (!done) reject(new Error("Login was cancelled")); }
        });
    });
}

/** Signs in to the Shutcord server with the Discord account that is already logged in */
async function login() {
    const cfg = await withTimeout(fetch(`${SHUTCORD_API}/auth/config`).then(r => r.json()), 15000, "The Shutcord server");
    if (!cfg.clientId) throw new Error("Login is not set up on the Shutcord server");

    let code: string | null = null;
    try {
        code = await silentCode(cfg);
    } catch { /* Discord refused the quiet way, ask the person to press Authorize instead */ }
    code ??= await modalCode(cfg);

    const out = await withTimeout(fetch(`${SHUTCORD_API}/auth/client`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code })
    }).then(r => r.json()), 15000, "The Shutcord server");
    if (!out.token) throw new Error(out.error || "Login failed");

    return out.token as string;
}

/** Turns whatever was thrown (an Error, or the {status, body} object Discord's RestAPI rejects with) into text */
export function errorText(e: any): string {
    if (!e) return "Unknown error";
    if (typeof e === "string") return e;
    if (e instanceof Error) return e.message;
    const body = e.body ?? e;
    const msg = body?.message ?? body?.error_description ?? body?.error ?? e.message;
    const status = e.status ?? body?.code;
    if (msg) return status ? `${msg} (${status})` : String(msg);
    try { return JSON.stringify(e).slice(0, 200); } catch { return "Unknown error"; }
}

/** Calls the Shutcord server as the current user. Signs in on the first call and again if the saved login ran out */
export async function accountFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
        token ??= await DataStore.get<string>(TOKEN_KEY);
        if (!token) {
            try {
                token = await login();
            } catch (e) {
                throw new Error(errorText(e));
            }
            await DataStore.set(TOKEN_KEY, token);
        }

        const res = await withTimeout(fetch(SHUTCORD_API + path, {
            ...init,
            headers: { ...init.headers, authorization: `Bearer ${token}`, "content-type": "application/json" }
        }), 20000, "The Shutcord server");

        if (res.status === 401 && attempt === 0) {
            token = undefined;
            await DataStore.del(TOKEN_KEY);
            continue;
        }

        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `Server error ${res.status}`);
        return json;
    }

    throw new Error("Could not log in to Shutcord");
}

export function fileToBase64(file: File) {
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

export interface AccountBadge { kind: "sponsor" | "custom"; url: string; tooltip: string; hidden: boolean; }
export interface SlotItem { index: number; badge: string; tooltip: string; link: string; }
export interface AccountInfo {
    id: string;
    whitelisted: boolean;
    tier: string | null;
    slots: number;
    items: SlotItem[];
    badges: AccountBadge[];
}
