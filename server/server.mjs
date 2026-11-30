#!/usr/bin/node
/*
 * Shutcord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Shutcord API: sponsors + badges + profile colours/banners. No dependencies, Node 20+.
//   OWNER_ID=<your discord id> DISCORD_CLIENT_ID=... DISCORD_CLIENT_SECRET=... PUBLIC_URL=https://api.example.com node server/server.mjs
// See server/README.md.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// Reads KEY=VALUE lines from a .env file (ENV_FILE, server/.env or the folder above). Real environment variables win.
for (const f of [process.env.ENV_FILE, join(here, ".env"), join(here, "..", ".env")].filter(Boolean)) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
        const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
        if (!m || line.trim().startsWith("#")) continue;
        process.env[m[1]] ??= m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
    console.log("Loaded settings from " + f);
    break;
}
const { env } = process;
const PORT = Number(env.PORT || 8787);
const DATA = env.DATA_DIR || join(here, "data");
const PUBLIC_URL = (env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const OWNER_ID = env.OWNER_ID || "";
const CLIENT_ID = env.DISCORD_CLIENT_ID || "";
const CLIENT_SECRET = env.DISCORD_CLIENT_SECRET || "";
const SPONSORS_ONLY = env.PROFILES_SPONSORS_ONLY === "1";
const BOT_TOKEN = env.DISCORD_BOT_TOKEN || "";
const GUILD_ID = env.DISCORD_GUILD_ID || "";
const IMPORT_URL = env.IMPORT_URL || "https://raw.githubusercontent.com/Shutcord/Shutcord/main/sponsors.json";
const DISCORD_API = (env.DISCORD_API || "https://discord.com/api").replace(/\/$/, "");

if (!/^\d{15,22}$/.test(OWNER_ID)) {
    console.error("Set OWNER_ID to your Discord user ID (Developer Mode, right click yourself, Copy User ID).");
    process.exit(1);
}
if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET)
    console.warn("DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not set: nobody can log in to the dashboard until you set them.");

mkdirSync(join(DATA, "badges"), { recursive: true });
const BANNER_HOSTS = ["cdn.discordapp.com", "media.discordapp.net", "i.imgur.com", "i.ibb.co"];
const F = { sponsors: join(DATA, "sponsors.json"), profiles: join(DATA, "profiles.json"), admins: join(DATA, "admins.json"), integ: join(DATA, "integration.json"), users: join(DATA, "users.json"), hidden: join(DATA, "hidden-badges.json"), secret: join(DATA, "secret") };
if (!existsSync(F.sponsors)) {
    const seed = join(here, "..", "sponsors.json");
    writeFileSync(F.sponsors, existsSync(seed) ? readFileSync(seed) : JSON.stringify({ tiers: {}, sponsors: {} }));
}
if (!existsSync(F.profiles)) writeFileSync(F.profiles, "{}");
if (!existsSync(F.admins)) writeFileSync(F.admins, "[]");
if (!existsSync(F.users)) writeFileSync(F.users, "{}");
if (!existsSync(F.hidden)) writeFileSync(F.hidden, "{}");
if (!existsSync(F.integ)) writeFileSync(F.integ, "{\"tierRoles\":{}}");
if (!existsSync(F.secret)) writeFileSync(F.secret, randomBytes(32).toString("hex"));
const SECRET = readFileSync(F.secret, "utf8").trim();

// After a domain change, images that were saved with the old address are pointed at the new one
// OLD_URLS is a comma separated list, it defaults to the first domain Shutcord used
for (const old of (env.OLD_URLS || "https://shutcord.shut.wtf").split(",").map(u => u.trim().replace(/\/$/, "")).filter(Boolean)) {
    if (old === PUBLIC_URL) continue;
    for (const f of [F.sponsors, F.profiles, F.hidden]) {
        const text = readFileSync(f, "utf8");
        if (text.includes(old + "/badges/")) {
            writeFileSync(f, text.replaceAll(old + "/badges/", PUBLIC_URL + "/badges/"));
            console.log(`Moved badge links in ${f} from ${old} to ${PUBLIC_URL}`);
        }
    }
}

const readJson = f => JSON.parse(readFileSync(f, "utf8"));
const writeJson = (f, d) => { writeFileSync(f + ".tmp", JSON.stringify(d, null, 2)); renameSync(f + ".tmp", f); };

// ---------- helpers ----------
const ID = /^\d{15,22}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const sign = s => createHmac("sha256", SECRET).update(s).digest("hex");
const safeEq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const makeSession = id => { const exp = Date.now() + 30 * 864e5; return `${id}.${exp}.${sign(id + "." + exp)}`; };
const bearerOf = req => /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || "")?.[1];
function readSession(req) {
    const m = /(?:^|;\s*)sc_session=([^;]+)/.exec(req.headers.cookie || "");
    const [id, exp, sig] = (bearerOf(req) ?? m?.[1] ?? "").split(".");
    if (!id || !exp || !sig || !ID.test(id) || Number(exp) < Date.now() || !safeEq(sig, sign(id + "." + exp))) return null;
    return id;
}
// cookies need the extra header as protection against other websites, a bearer token does not
const csrfOk = req => !!bearerOf(req) || req.headers["x-requested-with"] === "shutcord";

const hits = new Map();
function limited(req, max = 60) {
    const k = req.socket.remoteAddress + (req.headers["cf-connecting-ip"] || "");
    const now = Date.now(), h = (hits.get(k) ?? []).filter(t => now - t < 60000);
    h.push(now); hits.set(k, h);
    return h.length > max;
}

function sponsorProblems(d) {
    for (const [id, s] of Object.entries(d.sponsors)) {
        if (!ID.test(id)) return `${id}: not a Discord ID`;
        const tier = d.tiers[s.tier];
        if (!tier) return `${id}: unknown tier ${s.tier}`;
        if ((s.badges ?? []).length > tier.badges) return `${tier.name} allows only ${tier.badges} badge(s)`;
    }
}

const IMG_TYPES = [
    ["image/png", [0x89, 0x50, 0x4e, 0x47], "png"],
    ["image/jpeg", [0xff, 0xd8, 0xff], "jpg"],
    ["image/gif", [0x47, 0x49, 0x46, 0x38], "gif"],
];
function sniff(buf) {
    for (const [mime, magic, ext] of IMG_TYPES) if (magic.every((b, i) => buf[i] === b)) return { mime, ext };
    if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
    return null;
}

function body(req, limit = 2_000_000) {
    return new Promise((res, rej) => {
        const chunks = []; let n = 0;
        req.on("data", c => { n += c.length; if (n > limit) { rej(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); } else chunks.push(c); });
        req.on("end", () => { try { res(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { rej(Object.assign(new Error("bad json"), { status: 400 })); } });
    });
}

const state_next = req => /(?:^|;\s*)sc_next=admin/.test(req.headers.cookie || "") ? "/admin" : "/me";
const send = (res, code, data, headers = {}) => {
    const isStr = typeof data === "string" || Buffer.isBuffer(data);
    res.writeHead(code, { "access-control-allow-origin": "*", "x-content-type-options": "nosniff", ...(isStr ? {} : { "content-type": "application/json" }), ...headers });
    res.end(isStr ? data : JSON.stringify(data));
};
const html = (res, page) => send(res, 200, page, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' https: data:" });

const roleOf = id => id === OWNER_ID ? "owner" : readJson(F.admins).includes(id) ? "admin" : null;
const userCard = id => {
    const u = readJson(F.users)[id] ?? {};
    return { id, name: u.name, handle: u.handle, avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=128` : null };
};
const userName = id => readJson(F.users)[id]?.name;

// ---------- Discord roles ----------
const botReady = () => !!(BOT_TOKEN && GUILD_ID);
const lc = s => String(s || "").toLowerCase();

async function discordBot(method, path, json) {
    const r = await fetch(DISCORD_API + path, { method, headers: { authorization: "Bot " + BOT_TOKEN, "content-type": "application/json" }, body: json ? JSON.stringify(json) : undefined });
    return r.status;
}

/** Gives the member the role of `tierKey` and takes the other tier roles away (null = take all away). Returns a problem text or null */
async function syncRoles(discordId, tierKey) {
    if (!botReady()) return null;
    const roles = readJson(F.integ).tierRoles;
    let problem = null;
    for (const [k, id] of Object.entries(roles)) {
        if (!id) continue;
        const st = await discordBot(k === tierKey ? "PUT" : "DELETE", `/guilds/${GUILD_ID}/members/${discordId}/roles/${id}`);
        if (k === tierKey && st >= 300) problem = st === 404 ? "they are not in your Discord server yet" : `Discord refused (HTTP ${st}): is the bot's role above the tier roles?`;
    }
    return problem;
}

const userNames = () => Object.fromEntries(Object.entries(readJson(F.users)).map(([id, u]) => [id, u.name]));
const userAvatars = () => Object.fromEntries(Object.entries(readJson(F.users)).filter(([, u]) => u.avatar).map(([id, u]) => [id, `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=64`]));
const userHandles = () => Object.fromEntries(Object.entries(readJson(F.users)).map(([id, u]) => [id, u.handle || ""]));
const out = d => ({ ...d, names: userNames(), handles: userHandles(), avatars: userAvatars() });

// badges a person chose to hide are left out of the public file, so nobody else sees them
function hiddenFor(id) { return new Set(readJson(F.hidden)[id] ?? []); }

function publicSponsors() {
    const d = readJson(F.sponsors), hidden = readJson(F.hidden);
    const keep = (id, list) => (list ?? []).filter(b => !(hidden[id] ?? []).includes(b.badge));
    for (const [id, s] of Object.entries(d.sponsors ?? {})) if (s.badges) s.badges = keep(id, s.badges);
    for (const id of Object.keys(d.custom ?? {})) {
        d.custom[id] = keep(id, d.custom[id]);
        if (!d.custom[id].length) delete d.custom[id];
    }
    return JSON.stringify(d);
}

function cleanLink(v) {
    const t = String(v ?? "").trim();
    if (!t) return { link: undefined };
    try {
        const u = new URL(t);
        if (u.protocol !== "https:" || t.length > 300) throw 0;
        return { link: u.toString() };
    } catch { return { error: "the link must start with https:// and be under 300 characters" }; }
}

function slotInfo(id) {
    const d = readJson(F.sponsors), s = d.sponsors?.[id], tier = s && d.tiers?.[s.tier];
    return {
        whitelisted: !!tier && tier.badges > 0,
        tier: tier?.name ?? null,
        slots: tier?.badges ?? 0,
        items: (s?.badges ?? []).map((b, index) => ({ index, badge: b.badge, tooltip: b.tooltip || "", link: b.link || "" }))
    };
}

function badgesOf(id) {
    const d = readJson(F.sponsors), hidden = hiddenFor(id);
    const row = (kind, b) => ({ kind, url: b.badge, tooltip: b.tooltip || "", hidden: hidden.has(b.badge) });
    return [...(d.sponsors?.[id]?.badges ?? []).map(b => row("sponsor", b)), ...(d.custom?.[id] ?? []).map(b => row("custom", b))];
}


function rememberUser(user) {
    if (!user?.id) return;
    const users = readJson(F.users);
    users[user.id] = { name: String(user.global_name || user.username || "").slice(0, 40), handle: String(user.username || "").slice(0, 40), avatar: /^\w{1,40}$/.test(user.avatar || "") ? user.avatar : users[user.id]?.avatar };
    writeJson(F.users, users);
    return users[user.id];
}

async function discordBotJson(path) {
    try {
        const r = await fetch(DISCORD_API + path, { headers: { authorization: "Bot " + BOT_TOKEN } });
        return r.ok ? await r.json() : null;
    } catch { return null; }
}

/** Name for a Discord ID: from the file, else asked from Discord with the bot (best effort) */
async function resolveUser(id) {
    return readJson(F.users)[id] ?? (botReady() ? rememberUser(await discordBotJson("/users/" + id)) : undefined);
}

function storeBadgeImage(buf, prefix, maxKb = 512) {
    const type = sniff(buf);
    if (!type) return { error: "image must be png, jpg, gif or webp" };
    if (buf.length > maxKb * 1024) return { error: `image over ${maxKb} KB` };
    const name = `${prefix}-${Date.now().toString(36)}.${type.ext}`;
    writeFileSync(join(DATA, "badges", name), buf);
    return { url: `${PUBLIC_URL}/badges/${name}` };
}

const dropBadgeFile = url => {
    const f = join(DATA, "badges", String(url).split("/").pop());
    if (String(url).startsWith(PUBLIC_URL) && existsSync(f)) unlinkSync(f);
};

// ---------- routes ----------
const server = createServer(async (req, res) => {
    try {
        const url = new URL(req.url, PUBLIC_URL);
        const path = url.pathname;
        if (req.method === "OPTIONS") return send(res, 204, "", { "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE", "access-control-allow-headers": "authorization,content-type" });
        if (limited(req, req.method === "GET" ? 240 : 40)) return send(res, 429, { error: "slow down" });

        // public
        if (path === "/stats.json") {
            if (!ghStats.data || Date.now() - ghStats.at > 600000) {
                try {
                    const h = { accept: "application/vnd.github+json", "user-agent": "shutcord-site" };
                    const [commits, releases] = await Promise.all([
                        fetch("https://api.github.com/repos/Shutcord/Shutcord/commits?per_page=8", { headers: h }).then(r => r.json()),
                        fetch("https://api.github.com/repos/Shutcord/Shutcord/releases?per_page=30", { headers: h }).then(r => r.json())
                    ]);
                    ghStats.data = {
                        commits: (Array.isArray(commits) ? commits : []).map(c => ({ sha: String(c.sha).slice(0, 7), message: String(c.commit?.message || "").split("\n")[0].slice(0, 90), date: c.commit?.author?.date })),
                        downloads: (Array.isArray(releases) ? releases : []).reduce((n, r) => n + (r.assets || []).reduce((m, a) => m + (a.download_count || 0), 0), 0)
                    };
                    ghStats.at = Date.now();
                } catch { ghStats.data ??= { commits: [], downloads: 0 }; ghStats.at = Date.now() - 540000; }
            }
            return send(res, 200, ghStats.data, { "cache-control": "public, max-age=300" });
        }
        if (path === "/sponsors.json") return send(res, 200, publicSponsors(), { "content-type": "application/json", "cache-control": "public, max-age=60" });
        if (path === "/profiles.json") return send(res, 200, readFileSync(F.profiles), { "content-type": "application/json", "cache-control": "public, max-age=60" });
        if (path === "/profiles") {
            const ids = (url.searchParams.get("ids") || "").split(",").filter(i => ID.test(i)).slice(0, 100);
            const all = readJson(F.profiles), out = {};
            for (const i of ids) if (all[i]) out[i] = all[i];
            return send(res, 200, out, { "cache-control": "public, max-age=60" });
        }
        const bm = /^\/badges\/([\w.@-]+)$/.exec(path);
        if (bm && req.method === "GET") {
            const f = join(DATA, "badges", bm[1]);
            if (!existsSync(f)) return send(res, 404, { error: "not found" });
            const buf = readFileSync(f);
            return send(res, 200, buf, { "content-type": sniff(buf)?.mime ?? "application/octet-stream", "cache-control": "public, max-age=3600" });
        }
        if (path === "/health") return send(res, 200, { ok: true });

        // admin
        if (path === "/admin") return html(res, ADMIN_PAGE);
        if (path.startsWith("/admin/api/")) {
            const uid = readSession(req);
            if (!uid) return send(res, 401, { error: "not logged in" });
            const role = roleOf(uid);
            if (path === "/admin/api/me") return send(res, 200, { id: uid, name: userName(uid) ?? null, role });
            if (!role) return send(res, 403, { error: "you are not an admin" });
            if (req.method !== "GET" && req.headers["x-requested-with"] !== "shutcord") return send(res, 403, { error: "missing header" });
            const d = readJson(F.sponsors);

            if (path === "/admin/api/integration") {
                if (role !== "owner") return send(res, 403, { error: "only the owner changes this" });
                const cfg = readJson(F.integ);
                const view = () => ({ botConfigured: botReady(), tierRoles: cfg.tierRoles });
                if (req.method === "GET") return send(res, 200, view());
                if (req.method === "POST") {
                    const b = await body(req, 5000);
                    for (const [k, v] of Object.entries(b.tierRoles ?? {})) {
                        if (!d.tiers[k]) continue;
                        if (v && !ID.test(String(v))) return send(res, 400, { error: `Role ID for ${k} must be 15-22 digits` });
                        cfg.tierRoles[k] = v || "";
                    }
                    writeJson(F.integ, cfg);
                    return send(res, 200, view());
                }
            }

            if (path === "/admin/api/admins") {
                if (role !== "owner") return send(res, 403, { error: "only the owner manages admins" });
                const admins = readJson(F.admins);
                const view = () => ({ owner: { id: OWNER_ID, name: userName(OWNER_ID) ?? null }, admins: admins.map(id => ({ id, name: userName(id) ?? null })) });
                if (req.method === "GET") return send(res, 200, view());
                if (req.method === "POST") {
                    const b = await body(req, 2000);
                    if (!ID.test(b.id || "")) return send(res, 400, { error: "Discord ID must be 15-22 digits" });
                    if (b.id === OWNER_ID) return send(res, 400, { error: "that's you, the owner" });
                    if (!admins.includes(b.id)) { admins.push(b.id); writeJson(F.admins, admins); }
                    return send(res, 200, view());
                }
                if (req.method === "DELETE") {
                    const b = await body(req, 2000);
                    writeJson(F.admins, admins.filter(i => i !== b.id));
                    return send(res, 200, { ...view(), admins: admins.filter(i => i !== b.id).map(id => ({ id, name: userName(id) ?? null })) });
                }
            }

            if (path === "/admin/api/data" && req.method === "GET") return send(res, 200, out(d));

            if (path === "/admin/api/lookup" && req.method === "GET") {
                const q = (url.searchParams.get("q") || "").trim().slice(0, 50);
                if (!q) return send(res, 200, []);
                const found = new Map();
                if (ID.test(q)) found.set(q, { id: q, name: (await resolveUser(q))?.name ?? null });
                for (const [id, u] of Object.entries(readJson(F.users))) if (lc(u.name + " " + (u.handle || "")).includes(lc(q))) found.set(id, { id, name: u.name });
                if (botReady() && !ID.test(q)) {
                    const members = await discordBotJson(`/guilds/${GUILD_ID}/members/search?query=${encodeURIComponent(q)}&limit=10`);
                    for (const m of Array.isArray(members) ? members : []) { const u = rememberUser(m.user); if (u) found.set(m.user.id, { id: m.user.id, name: u.name }); }
                }
                return send(res, 200, [...found.values()].slice(0, 15));
            }

            const pm = /^\/admin\/api\/(?:sponsor\/(\d+)\/badge|custom\/(\d+))\/(\d+)$/.exec(path);
            if (pm && req.method === "PATCH") {
                const id = pm[1] || pm[2];
                const item = (pm[1] ? d.sponsors[id]?.badges : d.custom?.[id])?.[Number(pm[3])];
                if (!item) return send(res, 404, { error: "badge not found" });
                const b = await body(req, 3_000_000);
                if (typeof b.tooltip === "string") item.tooltip = b.tooltip.slice(0, 60);
                if (typeof b.link === "string") {
                    const l = cleanLink(b.link);
                    if (l.error) return send(res, 400, { error: l.error });
                    if (l.link) item.link = l.link; else delete item.link;
                }
                if (b.data) {
                    const r = storeBadgeImage(Buffer.from(String(b.data), "base64"), (pm[1] ? "" : "c-") + id);
                    if (r.error) return send(res, 400, { error: r.error });
                    dropBadgeFile(item.badge);
                    item.badge = r.url;
                }
                writeJson(F.sponsors, d);
                return send(res, 200, out(d));
            }

            if (path === "/admin/api/import" && req.method === "POST") {
                let src;
                try { src = await fetch(IMPORT_URL, { headers: { "cache-control": "no-cache" } }).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }
                catch (e) { return send(res, 502, { error: "Could not download " + IMPORT_URL + " (" + e.message + ")" }); }
                let added = 0, skipped = 0;
                for (const [id, s] of Object.entries(src.sponsors ?? {})) {
                    if (!ID.test(id) || !d.tiers[s?.tier] || d.sponsors[id]) { skipped++; continue; }
                    d.sponsors[id] = { tier: s.tier, ...(s.github ? { github: String(s.github) } : {}), badges: (s.badges ?? []).slice(0, d.tiers[s.tier].badges) };
                    added++;
                }
                for (const [id, list] of Object.entries(src.custom ?? {})) {
                    if (!ID.test(id) || !Array.isArray(list) || d.custom?.[id]) { skipped++; continue; }
                    (d.custom ??= {})[id] = list.filter(b => b && typeof b.badge === "string").slice(0, 10);
                    added++;
                }
                writeJson(F.sponsors, d);
                for (const id of Object.keys(d.sponsors)) await resolveUser(id);
                return send(res, 200, { ...out(d), imported: { added, skipped } });
            }

            if (path === "/admin/api/sponsor" && req.method === "POST") {
                const b = await body(req);
                if (!ID.test(b.id || "")) return send(res, 400, { error: "Discord ID must be 15-22 digits" });
                if (!d.tiers[b.tier]) return send(res, 400, { error: "unknown tier" });
                const s = d.sponsors[b.id] ??= { tier: b.tier };
                s.tier = b.tier;
                if (typeof b.github === "string") s.github = b.github.replace(/[^\w-]/g, "").slice(0, 39) || undefined;
                const p = sponsorProblems(d);
                if (p) return send(res, 400, { error: p });
                writeJson(F.sponsors, d);
                await resolveUser(b.id);
                const problem = await syncRoles(b.id, b.tier);
                return send(res, 200, { ...out(d), note: problem ? `Saved, but the role was not given: ${problem}.` : undefined });
            }

            if (path === "/admin/api/badge" && req.method === "POST") {
                const b = await body(req, 3_000_000);
                const s = d.sponsors[b.id];
                if (!s) return send(res, 404, { error: "add the sponsor first" });
                const tier = d.tiers[s.tier];
                if ((s.badges ?? []).length >= tier.badges) return send(res, 400, { error: `${tier.name} allows only ${tier.badges} badge(s)` });
                const buf = Buffer.from(String(b.data || ""), "base64");
                const type = sniff(buf);
                if (!type) return send(res, 400, { error: "image must be png, jpg, gif or webp" });
                if (buf.length > 512 * 1024) return send(res, 400, { error: "image over 512 KB" });
                const name = `${b.id}-${Date.now().toString(36)}.${type.ext}`;
                writeFileSync(join(DATA, "badges", name), buf);
                (s.badges ??= []).push({ tooltip: String(b.tooltip || tier.name).slice(0, 60), badge: `${PUBLIC_URL}/badges/${name}` });
                writeJson(F.sponsors, d);
                return send(res, 200, out(d));
            }

            if (path === "/admin/api/custom" && req.method === "POST") {
                const b = await body(req, 3_000_000);
                if (!ID.test(b.id || "")) return send(res, 400, { error: "Discord ID must be 15-22 digits" });
                const list = (d.custom ??= {})[b.id] ??= [];
                if (list.length >= 10) return send(res, 400, { error: "10 custom badges is the maximum per person" });
                const buf = Buffer.from(String(b.data || ""), "base64");
                const type = sniff(buf);
                if (!type) return send(res, 400, { error: "image must be png, jpg, gif or webp" });
                if (buf.length > 512 * 1024) return send(res, 400, { error: "image over 512 KB" });
                const name = `c-${b.id}-${Date.now().toString(36)}.${type.ext}`;
                writeFileSync(join(DATA, "badges", name), buf);
                list.push({ tooltip: String(b.tooltip || "Shutcord").slice(0, 60), badge: `${PUBLIC_URL}/badges/${name}` });
                writeJson(F.sponsors, d);
                await resolveUser(b.id);
                return send(res, 200, out(d));
            }

            const cm = /^\/admin\/api\/custom\/(\d+)\/(\d+)$/.exec(path);
            if (cm && req.method === "DELETE") {
                const list = d.custom?.[cm[1]];
                if (!list?.[Number(cm[2])]) return send(res, 404, { error: "not found" });
                const [gone] = list.splice(Number(cm[2]), 1);
                const f = join(DATA, "badges", gone.badge.split("/").pop());
                if (gone.badge.startsWith(PUBLIC_URL) && existsSync(f)) unlinkSync(f);
                if (!list.length) delete d.custom[cm[1]];
                writeJson(F.sponsors, d);
                return send(res, 200, out(d));
            }

            const dm = /^\/admin\/api\/sponsor\/(\d+)(?:\/badge\/(\d+))?$/.exec(path);
            if (dm && req.method === "DELETE") {
                const s = d.sponsors[dm[1]];
                if (!s) return send(res, 404, { error: "not found" });
                const drop = u => { const f = join(DATA, "badges", u.split("/").pop()); if (u.startsWith(PUBLIC_URL) && existsSync(f)) unlinkSync(f); };
                if (dm[2] !== undefined) { const [gone] = (s.badges ?? []).splice(Number(dm[2]), 1); if (gone) drop(gone.badge); }
                else { (s.badges ?? []).forEach(x => drop(x.badge)); delete d.sponsors[dm[1]]; await syncRoles(dm[1], null); }
                writeJson(F.sponsors, d);
                return send(res, 200, out(d));
            }
            return send(res, 404, { error: "no such admin route" });
        }

        // profile login (Discord OAuth2, scope identify only)
        if (path === "/login") {
            if (!CLIENT_ID) return send(res, 503, "Profile login is not configured (DISCORD_CLIENT_ID).", { "content-type": "text/plain" });
            const state = randomBytes(16).toString("hex");
            const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: PUBLIC_URL + "/callback", response_type: "code", scope: "identify", state, prompt: "none" });
            const next = url.searchParams.get("next") === "admin" ? "admin" : "me";
            return send(res, 302, "", { location: "https://discord.com/oauth2/authorize?" + q, "set-cookie": [`sc_state=${state}; HttpOnly; Path=/; Max-Age=600; SameSite=Lax`, `sc_next=${next}; HttpOnly; Path=/; Max-Age=600; SameSite=Lax`] });
        }
        if (path === "/callback") {
            const state = /(?:^|;\s*)sc_state=([^;]+)/.exec(req.headers.cookie || "")?.[1];
            const code = url.searchParams.get("code");
            if (!state || state !== url.searchParams.get("state") || !code) return send(res, 400, "Login expired, try again.", { "content-type": "text/plain" });
            const tok = await fetch(DISCORD_API + "/oauth2/token", {
                method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: PUBLIC_URL + "/callback" })
            }).then(r => r.json());
            if (!tok.access_token) return send(res, 400, "Discord refused the login.", { "content-type": "text/plain" });
            const me = await fetch(DISCORD_API + "/users/@me", { headers: { authorization: "Bearer " + tok.access_token } }).then(r => r.json());
            if (!ID.test(me.id || "")) return send(res, 400, "Could not read your Discord ID.", { "content-type": "text/plain" });
            rememberUser(me);
            return send(res, 302, "", { location: state_next(req), "set-cookie": `sc_session=${makeSession(me.id)}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax${PUBLIC_URL.startsWith("https") ? "; Secure" : ""}` });
        }
        if (path === "/logout") return send(res, 302, "", { location: "/me", "set-cookie": "sc_session=; Path=/; Max-Age=0" });
        if (path === "/me" && req.method === "GET") return html(res, ME_PAGE);
        if (path === "/me/profile") {
            const id = readSession(req);
            if (!id) return send(res, 401, { error: "not logged in" });
            const all = readJson(F.profiles);
            if (req.method === "GET") return send(res, 200, { ...userCard(id), profile: all[id] ?? {}, allowed: !SPONSORS_ONLY || !!readJson(F.sponsors).sponsors[id] });
            if (req.method === "PUT") {
                if (SPONSORS_ONLY && !readJson(F.sponsors).sponsors[id]) return send(res, 403, { error: "profile styling is for sponsors" });
                const b = await body(req, 10_000);
                const p = {};
                for (const k of ["color", "accent"]) if (b[k]) { if (!HEX.test(b[k])) return send(res, 400, { error: `${k} must look like #aabbcc` }); p[k] = b[k].toLowerCase(); }
                if (b.banner) {
                    let u; try { u = new URL(b.banner); } catch { return send(res, 400, { error: "banner must be a link" }); }
                    if ((u.protocol !== "https:" && u.origin !== new URL(PUBLIC_URL).origin) || b.banner.length > 600) return send(res, 400, { error: "banner must be an https link under 600 characters" });
                    if (!BANNER_HOSTS.includes(u.hostname) && u.origin !== new URL(PUBLIC_URL).origin) return send(res, 400, { error: "use the upload button, or a link from " + BANNER_HOSTS.join(", ") });
                    p.banner = b.banner;
                }
                if (all[id]?.banner && all[id].banner !== p.banner) dropBadgeFile(all[id].banner);
                if (Object.keys(p).length) all[id] = p; else delete all[id];
                writeJson(F.profiles, all);
                return send(res, 200, { id, profile: all[id] ?? {} });
            }
        }
        if (path === "/auth/config") return send(res, 200, { clientId: CLIENT_ID, redirectUri: PUBLIC_URL + "/callback" });
        if (path === "/auth/client" && req.method === "POST") {
            if (!CLIENT_ID || !CLIENT_SECRET) return send(res, 503, { error: "login is not set up on this server" });
            const b = await body(req, 2000);
            const tok = await fetch(DISCORD_API + "/oauth2/token", {
                method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code: String(b.code || ""), redirect_uri: PUBLIC_URL + "/callback" })
            }).then(r => r.json());
            if (!tok.access_token) return send(res, 400, { error: "Discord refused the login" });
            const me = await fetch(DISCORD_API + "/users/@me", { headers: { authorization: "Bearer " + tok.access_token } }).then(r => r.json());
            if (!ID.test(me.id || "")) return send(res, 400, { error: "could not read your Discord ID" });
            rememberUser(me);
            return send(res, 200, { token: makeSession(me.id), id: me.id });
        }
        if (path === "/me/account" && req.method === "GET") {
            const id = readSession(req);
            if (!id) return send(res, 401, { error: "not logged in" });
            return send(res, 200, { ...userCard(id), ...slotInfo(id), badges: badgesOf(id) });
        }
        const sm = /^\/me\/slots(?:\/(\d+))?$/.exec(path);
        if (sm) {
            const id = readSession(req);
            if (!id) return send(res, 401, { error: "not logged in" });
            if (!csrfOk(req)) return send(res, 403, { error: "missing header" });
            const d = readJson(F.sponsors), info = slotInfo(id);
            if (!info.whitelisted) return send(res, 403, { error: "custom badges are for sponsors" });
            const s = d.sponsors[id];
            const b = await body(req, 3_000_000);
            const l = cleanLink(b.link);
            if (l.error && typeof b.link === "string") return send(res, 400, { error: l.error });

            if (req.method === "POST" && !sm[1]) {
                if ((s.badges ?? []).length >= info.slots) return send(res, 400, { error: `you have no free slots (${info.slots})` });
                const r = storeBadgeImage(Buffer.from(String(b.data || ""), "base64"), id);
                if (r.error) return send(res, 400, { error: r.error });
                const item = { tooltip: String(b.tooltip || info.tier).slice(0, 60), badge: r.url };
                if (l.link) item.link = l.link;
                (s.badges ??= []).push(item);
                writeJson(F.sponsors, d);
                return send(res, 200, { ...slotInfo(id), badges: badgesOf(id) });
            }
            const item = sm[1] !== undefined ? s.badges?.[Number(sm[1])] : undefined;
            if (!item) return send(res, 404, { error: "badge not found" });
            if (req.method === "PATCH") {
                if (typeof b.tooltip === "string") item.tooltip = b.tooltip.slice(0, 60);
                if (typeof b.link === "string") { if (l.link) item.link = l.link; else delete item.link; }
                if (b.data) {
                    const r = storeBadgeImage(Buffer.from(String(b.data), "base64"), id);
                    if (r.error) return send(res, 400, { error: r.error });
                    const hidden = readJson(F.hidden);
                    if (hidden[id]?.includes(item.badge)) { hidden[id] = hidden[id].map(u => u === item.badge ? r.url : u); writeJson(F.hidden, hidden); }
                    dropBadgeFile(item.badge);
                    item.badge = r.url;
                }
                writeJson(F.sponsors, d);
                return send(res, 200, { ...slotInfo(id), badges: badgesOf(id) });
            }
            if (req.method === "DELETE") {
                const [gone] = s.badges.splice(Number(sm[1]), 1);
                dropBadgeFile(gone.badge);
                const hidden = readJson(F.hidden);
                if (hidden[id]) { hidden[id] = hidden[id].filter(u => u !== gone.badge); if (!hidden[id].length) delete hidden[id]; writeJson(F.hidden, hidden); }
                writeJson(F.sponsors, d);
                return send(res, 200, { ...slotInfo(id), badges: badgesOf(id) });
            }
        }
        if (path === "/me/badges") {
            const id = readSession(req);
            if (!id) return send(res, 401, { error: "not logged in" });
            if (req.method === "GET") return send(res, 200, { badges: badgesOf(id) });
            if (req.method === "POST") {
                if (!csrfOk(req)) return send(res, 403, { error: "missing header" });
                const b = await body(req, 2000);
                const mine = badgesOf(id);
                if (!mine.some(x => x.url === b.url)) return send(res, 404, { error: "that badge is not yours" });
                const all = readJson(F.hidden);
                const list = new Set(all[id] ?? []);
                if (b.hidden) list.add(b.url); else list.delete(b.url);
                if (list.size) all[id] = [...list]; else delete all[id];
                writeJson(F.hidden, all);
                return send(res, 200, { badges: badgesOf(id) });
            }
        }
        if (path === "/me/banner" && req.method === "POST") {
            const id = readSession(req);
            if (!id) return send(res, 401, { error: "not logged in" });
            if (req.headers["x-requested-with"] !== "shutcord") return send(res, 403, { error: "missing header" });
            if (SPONSORS_ONLY && !readJson(F.sponsors).sponsors[id]) return send(res, 403, { error: "profile styling is for sponsors" });
            const b = await body(req, 3_500_000);
            const r = storeBadgeImage(Buffer.from(String(b.data || ""), "base64"), `banner-${id}`, 2048);
            if (r.error) return send(res, 400, { error: r.error });
            const all = readJson(F.profiles);
            if (all[id]?.banner) dropBadgeFile(all[id].banner);
            all[id] = { ...all[id], banner: r.url };
            writeJson(F.profiles, all);
            return send(res, 200, { id, profile: all[id] });
        }
        const dl = /^\/download\/(installer|shusktop)$/.exec(path);
        if (dl) {
            const repo = "Shutcord/Shutcord", tag = dl[1];
            const page = `https://github.com/${repo}/releases`;
            try {
                const ua = String(req.headers["user-agent"] || "");
                const os = /Windows/i.test(ua) ? "win" : /Mac OS|Macintosh/i.test(ua) ? "mac" : /Linux|X11/i.test(ua) ? "linux" : "win";
                const want = { win: /(setup|install).*\.exe$|\.exe$/i, mac: /\.(dmg|pkg)$/i, linux: /\.appimage$/i }[os];
                const key = tag + os, hit = dlCache.get(key);
                let url = hit && Date.now() - hit.t < 300000 ? hit.url : null;
                if (!url) {
                    const rel = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, { headers: { accept: "application/vnd.github+json", "user-agent": "shutcord-site" } }).then(r => r.json());
                    const assets = (rel.assets || []).filter(a => want.test(a.name) && !/portable/i.test(a.name));
                    url = (assets.find(a => /setup|install/i.test(a.name)) || assets[0])?.browser_download_url;
                    if (url) dlCache.set(key, { url, t: Date.now() });
                }
                return send(res, 302, "", { location: url || page });
            } catch { return send(res, 302, "", { location: page }); }
        }
        if (path === "/" ) return html(res, LANDING_PAGE);
        if (path === "/logo.svg") return send(res, 200, LOGO_SVG, { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" });
        send(res, 404, { error: "not found" });
    } catch (e) {
        send(res, e.status || 500, { error: e.status ? e.message : "server error" });
        if (!e.status) console.error(e);
    }
});

const dlCache = new Map();
const ghStats = { data: null, at: 0 };

const LOGO_SVG = String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 610 512" width="610" height="512"><g transform="translate(-10 55)"><defs><mask id="m" maskUnits="userSpaceOnUse" x="-100" y="-100" width="900" height="800"><rect x="-100" y="-100" width="900" height="800" fill="#fff"/><g transform="translate(428 262) rotate(-6) scale(0.46 -0.46) translate(-389 -344)"><path d="M733 405H522Q522 465 490.5 500.0Q459 535 401 535Q334 535 302.5 493.0Q271 451 271 376V312Q271 238 302.5 195.5Q334 153 399 153Q463 153 496.0 186.0Q529 219 529 279H733Q733 138 646.5 63.0Q560 -12 402 -12Q226 -12 135.5 78.0Q45 168 45 344Q45 520 135.5 610.0Q226 700 402 700Q555 700 644.0 623.5Q733 547 733 405Z" stroke-linejoin="round" stroke-width="56" fill="#000" stroke="#000"/></g></mask></defs><g mask="url(#m)"><g transform="translate(190 140) rotate(-6) scale(0.46 -0.46) translate(-364.5 -344)"><path d="M667 488V476H460V480Q460 510 438.0 530.0Q416 550 371 550Q327 550 303.5 537.0Q280 524 280 505Q280 478 312.0 465.0Q344 452 415 438Q498 421 551.5 402.5Q605 384 645.0 342.0Q685 300 686 228Q686 106 603.5 47.0Q521 -12 383 -12Q222 -12 132.5 42.0Q43 96 43 233H252Q252 181 279.0 163.5Q306 146 363 146Q405 146 432.5 155.0Q460 164 460 192Q460 217 429.5 229.5Q399 242 330 256Q246 274 191.0 293.5Q136 313 95.0 358.0Q54 403 54 480Q54 593 141.5 646.5Q229 700 363 700Q495 700 580.0 646.5Q665 593 667 488Z" stroke-linejoin="round" stroke-width="28" fill="#a1a1aa" stroke="#a1a1aa"/></g></g><g transform="translate(428 262) rotate(-6) scale(0.46 -0.46) translate(-389 -344)"><path d="M733 405H522Q522 465 490.5 500.0Q459 535 401 535Q334 535 302.5 493.0Q271 451 271 376V312Q271 238 302.5 195.5Q334 153 399 153Q463 153 496.0 186.0Q529 219 529 279H733Q733 138 646.5 63.0Q560 -12 402 -12Q226 -12 135.5 78.0Q45 168 45 344Q45 520 135.5 610.0Q226 700 402 700Q555 700 644.0 623.5Q733 547 733 405Z" stroke-linejoin="round" stroke-width="28" fill="#e4e4e7" stroke="#e4e4e7"/></g></g></svg>`;

const UI_CSS = String.raw`:root{color-scheme:dark;--bg:#0b0b0d;--panel:#131315;--panel2:#1a1a1d;--line:#222226;--line2:#34343a;--txt:#f2f2f4;--mut:#9a9aa3;--dim:#62626b;--btn:#f2f2f4;--btnt:#0b0b0d;--blue:#5865f2;--bad:#f87171;--ok:#4ade80;--r:22px;--r2:16px}
*{box-sizing:border-box}[hidden]{display:none!important}html{scroll-behavior:smooth;scrollbar-color:#2a2a30 transparent;scrollbar-width:thin}
::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-thumb{background:#2a2a30;border-radius:10px;border:2px solid var(--bg)}::-webkit-scrollbar-track{background:transparent}
body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.55 "Segoe UI Variable Text","Segoe UI",Inter,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}h1,h2,h3{margin:0;letter-spacing:-.025em}
.wrap{max-width:1080px;margin:0 auto;padding:0 22px}
.nav{position:sticky;top:12px;z-index:20;margin:12px auto 0;max-width:1080px;padding:0 12px}
.nav .wrap{display:flex;align-items:center;gap:6px;height:56px;background:rgba(19,19,21,.82);backdrop-filter:blur(16px);border:1px solid var(--line);border-radius:999px;padding:0 10px 0 18px;max-width:none}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:700;font-size:16px;letter-spacing:-.01em;margin-right:10px}
.brand img{width:30px;height:auto}
.nav .sp{flex:1}.nav a.l{color:var(--mut);text-decoration:none;font-size:14px;padding:7px 12px;border-radius:999px;transition:.12s}.nav a.l:hover{color:var(--txt);background:rgba(255,255,255,.06)}
.me{display:flex;align-items:center;gap:10px;color:var(--mut);font-size:13px}
.av{width:30px;height:30px;border-radius:50%;background:var(--panel2) center/cover;border:1px solid var(--line2);display:grid;place-items:center;font-size:12px;font-weight:700;color:var(--mut);flex:none;overflow:hidden}
.av.l{width:46px;height:46px;font-size:16px}
.btn,button{font:inherit;font-size:14px;font-weight:600;cursor:pointer;border-radius:999px;padding:10px 20px;border:1px solid var(--btn);background:var(--btn);color:var(--btnt);text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:background .15s,border-color .15s,opacity .15s,transform .08s}
.btn:hover,button:hover{background:#fff;border-color:#fff}.btn:active,button:active{transform:scale(.98)}
.btn.ghost,button.ghost{background:rgba(255,255,255,.03);color:var(--txt);border-color:var(--line2)}.btn.ghost:hover,button.ghost:hover{background:rgba(255,255,255,.09);border-color:#55555d}
.btn.bad,button.bad{background:transparent;color:var(--bad);border-color:#4b2a2a}.btn.bad:hover,button.bad:hover{background:rgba(248,113,113,.1);border-color:#7a3a3a}
.btn.sm,button.sm{padding:6px 14px;font-size:13px}
button:disabled{opacity:.35;cursor:default;pointer-events:none}
input,select,textarea{font:inherit;font-size:14px;background:var(--bg);color:var(--txt);border:1px solid var(--line2);border-radius:14px;padding:10px 14px;min-width:0;transition:border-color .12s,background .12s}
input:focus,select:focus{outline:none;border-color:#7a7a84;background:#0e0e10}input::placeholder{color:var(--dim)}
input[type=file]{padding:5px 8px 5px 5px;color:var(--mut);font-size:13px;border-radius:999px;max-width:100%}
input[type=file]::file-selector-button{font:inherit;font-size:13px;font-weight:600;border:1px solid var(--line2);background:rgba(255,255,255,.05);color:var(--txt);border-radius:999px;padding:6px 14px;margin-right:10px;cursor:pointer;transition:.12s}
input[type=file]::file-selector-button:hover{background:rgba(255,255,255,.12)}
select{appearance:none;-webkit-appearance:none;padding-right:38px;border-radius:999px;cursor:pointer;background:var(--bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%239a9aa3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1 1.5l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 15px center}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);padding:22px}
.card h2{font-size:16px;font-weight:650}.card .sub{color:var(--mut);font-size:13px;margin:3px 0 16px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.row.g{margin:12px 0}
.grow{flex:1;min-width:0}.mut{color:var(--mut)}.dim{color:var(--dim)}small{color:var(--mut);font-size:12.5px}
.pill{display:inline-block;border:1px solid var(--line2);border-radius:999px;padding:2px 11px;font-size:11.5px;color:var(--mut);font-weight:500}
.tabs{display:flex;gap:6px;margin:24px 0 22px;overflow-x:auto;scrollbar-width:none;padding:5px;background:var(--panel);border:1px solid var(--line);border-radius:999px;width:fit-content;max-width:100%}.tabs::-webkit-scrollbar{display:none}
.tab{background:none;border:0;border-radius:999px;color:var(--mut);padding:8px 18px;font-weight:600}
.tab:hover{background:rgba(255,255,255,.06);color:var(--txt);border-color:transparent}.tab.on{background:var(--txt);color:var(--btnt)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:24px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:20px;padding:18px 20px}.stat b{display:block;font-size:30px;letter-spacing:-.03em;line-height:1.1}.stat span{color:var(--mut);font-size:12.5px}
.stack{display:grid;gap:14px}
.tg{position:relative;width:46px;height:28px;flex:none;display:inline-block}.tg input{opacity:0;position:absolute;inset:0;margin:0;cursor:pointer;z-index:1;width:100%;height:100%}
.tg i{position:absolute;inset:0;background:#3a3a42;border-radius:99px;transition:.18s}.tg i:after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.18s}
.tg input:checked+i{background:var(--blue)}.tg input:checked+i:after{transform:translateX(18px)}
.bimg{width:38px;height:38px;border-radius:30%;object-fit:cover;background:var(--panel2);flex:none}
.item{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px 14px;border:1px solid var(--line);border-radius:20px;background:var(--bg)}
.item+.item{margin-top:10px}
.empty{padding:30px;text-align:center;color:var(--mut);border:1px dashed var(--line2);border-radius:var(--r)}
#toasts{position:fixed;right:16px;bottom:16px;display:grid;gap:8px;z-index:50;max-width:calc(100vw - 32px)}
.t{display:flex;gap:10px;align-items:center;background:var(--panel2);border:1px solid var(--line2);border-radius:999px;padding:11px 20px;box-shadow:0 10px 30px rgba(0,0,0,.5);animation:in .2s ease-out;min-width:240px;font-size:14px}
.t.ok{border-color:#2a5a3a}.t.err{border-color:#6a2f2f}.t.out{animation:out .18s ease-in forwards}
@keyframes in{from{opacity:0;transform:translateY(8px)}}@keyframes out{to{opacity:0;transform:translateY(6px)}}
.center{max-width:400px;margin:110px auto;text-align:center}.center img{width:84px;margin-bottom:18px}.center h1{font-size:24px}.center p{color:var(--mut);margin:8px 0 22px}
@media(max-width:640px){.nav .hide{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
.js .reveal{opacity:0;transform:translateY(16px);transition:opacity .7s ease,transform .7s ease}.js .reveal.in{opacity:1;transform:none}
dialog{background:var(--panel2);color:var(--txt);border:1px solid var(--line2);border-radius:26px;padding:26px;max-width:400px;width:calc(100vw - 32px)}dialog::backdrop{background:rgba(0,0,0,.65);backdrop-filter:blur(4px)}
dialog h3{font-size:18px;margin-bottom:6px}dialog p{color:var(--mut);margin:0 0 20px;font-size:14px}dialog .row{justify-content:flex-end}
.sk{background:linear-gradient(90deg,var(--panel) 25%,var(--panel2) 50%,var(--panel) 75%);background-size:200% 100%;animation:sk 1.2s infinite;border-radius:20px;height:76px}@keyframes sk{to{background-position:-200% 0}}
.chips{display:flex;gap:8px;flex-wrap:wrap}.chip{background:transparent;border:1px solid var(--line2);color:var(--mut);border-radius:999px;padding:6px 15px;font-size:13px;font-weight:500}.chip:hover{background:rgba(255,255,255,.06);color:var(--txt);border-color:#55555d}.chip.on{background:var(--txt);color:var(--btnt);border-color:var(--txt)}
.bars{display:grid;gap:14px}.bar1{display:grid;grid-template-columns:110px 1fr 40px;gap:12px;align-items:center;font-size:13px}.bar1 i{display:block;height:10px;border-radius:10px;background:var(--line);overflow:hidden}.bar1 i b{display:block;height:100%;background:var(--txt);border-radius:10px;transition:width .6s}.bar1 span:last-child{text-align:right;color:var(--mut)}
kbd{font:inherit;font-size:11px;border:1px solid var(--line2);border-radius:8px;padding:1px 7px;color:var(--mut)}

.fb{position:relative;display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line2);background:rgba(255,255,255,.04);color:var(--txt);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer;transition:.12s;max-width:100%}
.fb:hover{background:rgba(255,255,255,.1);border-color:#55555d}.fb.has{border-color:#7a7a84}
.fb input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;padding:0}
.fb svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.fb span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}
.dd{position:relative;display:inline-block;min-width:170px}
.ddb{width:100%;justify-content:space-between!important;font-weight:500!important;padding:10px 16px!important}
.ddb svg{width:14px;height:14px;fill:none;stroke:var(--mut);stroke-width:2;stroke-linecap:round;stroke-linejoin:round;transition:transform .15s}
.ddb:has(+ .ddm:not([hidden])) svg{transform:rotate(180deg)}
.ddm{position:absolute;left:auto;right:0;top:calc(100% + 8px);z-index:40;background:var(--panel2);border:1px solid var(--line2);border-radius:22px;padding:6px;box-shadow:0 24px 60px rgba(0,0,0,.65);max-height:300px;overflow:auto;animation:in .15s ease-out;min-width:200px}
.ddo{display:block;width:100%;text-align:left;background:transparent!important;border:0!important;color:var(--mut)!important;border-radius:16px!important;padding:9px 14px!important;font-weight:500!important;font-size:14px!important}
.ddo:hover{background:rgba(255,255,255,.08)!important;color:var(--txt)!important}.ddo.on{background:rgba(255,255,255,.12)!important;color:var(--txt)!important}
input[type=file]{display:none}
.tier-pick .dd{width:100%}`;

const UI_JS = String.raw`(function(){
var CH='<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',UP='<svg viewBox="0 0 24 24"><path d="M12 16V4M6 10l6-6 6 6M5 20h14"/></svg>';
function esc(s){return String(s).replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c]})}
function closeAll(){[].forEach.call(document.querySelectorAll('.ddm'),function(m){m.hidden=true})}
document.addEventListener('click',closeAll);document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAll()});
function file(i){if(i.dataset.enh||i.hidden)return;i.dataset.enh=1;var l=document.createElement('label'),t=document.createElement('span'),d=i.dataset.label||'Choose image';l.className='fb';t.textContent=d;i.parentNode.insertBefore(l,i);l.insertAdjacentHTML('beforeend',UP);l.append(i,t);i.addEventListener('change',function(){t.textContent=i.files[0]?i.files[0].name:d;l.classList.toggle('has',!!i.files[0])})}
function select(s){if(s.dataset.enh)return;s.dataset.enh=1;var w=document.createElement('div'),b=document.createElement('button'),m=document.createElement('div');w.className='dd';b.type='button';b.className='ddb ghost';m.className='ddm';m.hidden=true;s.parentNode.insertBefore(w,s);w.append(b,m,s);s.style.display='none';
function label(){var o=s.options[s.selectedIndex];b.innerHTML='<span>'+esc(o?o.text:'')+'</span>'+CH}
b.onclick=function(e){e.stopPropagation();var shut=m.hidden;closeAll();if(!shut)return;m.innerHTML='';[].forEach.call(s.options,function(o,i){var d=document.createElement('button');d.type='button';d.className='ddo';if(i===s.selectedIndex)d.className+=' on';d.textContent=o.text;d.onclick=function(ev){ev.stopPropagation();s.selectedIndex=i;label();m.hidden=true;s.dispatchEvent(new Event('change'))};m.append(d)});m.hidden=false};
label();new MutationObserver(label).observe(s,{childList:true,subtree:true})}
function scan(){[].forEach.call(document.querySelectorAll('input[type=file]:not([data-enh])'),file);[].forEach.call(document.querySelectorAll('select:not([data-enh])'),select)}
scan();new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
})();`;

const withCss = html => html.replace("@@CSS@@", UI_CSS).replace("</body>", `<script>${UI_JS}</script></body>`);

const LANDING_PAGE = withCss(String.raw`<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Shutcord, Discord your way</title>
<meta name=description content="Shutcord is a Discord client mod with 400+ plugins, custom badges, themes and a desktop app of its own.">
<meta property=og:title content="Shutcord"><meta property=og:description content="Discord, your way. Plugins, themes, custom badges and a desktop app."><meta property=og:image content=/logo.svg>
<link rel=icon href=/logo.svg type=image/svg+xml>
<style>@@CSS@@
body{overflow-x:hidden}
.glow{position:absolute;left:50%;top:-120px;width:1100px;height:700px;transform:translateX(-50%);background:radial-gradient(closest-side,rgba(255,255,255,.08),transparent);pointer-events:none}
.hero{text-align:center;padding:84px 0 0;position:relative}
.tag{display:inline-flex;gap:10px;align-items:center;border:1px solid var(--line2);background:rgba(255,255,255,.03);border-radius:999px;padding:6px 16px 6px 7px;font-size:13px;color:var(--mut);text-decoration:none;margin-bottom:28px}.tag b{background:var(--txt);color:var(--btnt);border-radius:999px;padding:2px 10px;font-size:11.5px}.tag:hover{color:var(--txt);border-color:#55555d}
.hero img.logo{width:92px;height:auto;margin-bottom:22px}
.hero h1{font-size:clamp(52px,10vw,104px);font-weight:800;letter-spacing:-.055em;line-height:.95}
.hero h1 span{color:var(--dim)}
.hero p.lead{max-width:600px;margin:24px auto 34px;color:var(--mut);font-size:20px;line-height:1.5}
.hero .row{justify-content:center;gap:12px}.hero .btn{padding:15px 30px;font-size:16px}
.meta{margin-top:20px;color:var(--dim);font-size:13.5px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}.meta b{color:var(--mut);font-weight:600}
.shot{margin:60px auto 0;max-width:960px;border:1px solid var(--line2);border-radius:30px;background:var(--panel);overflow:hidden;box-shadow:0 50px 140px rgba(0,0,0,.7),0 0 0 8px rgba(255,255,255,.015);text-align:left;position:relative}
.shot .bar{display:flex;gap:8px;padding:14px 20px;border-bottom:1px solid var(--line);background:var(--bg)}.shot .bar i{width:12px;height:12px;border-radius:50%;background:var(--line2)}
.shot .body{display:grid;grid-template-columns:230px 1fr;min-height:380px}
.shot aside{border-right:1px solid var(--line);padding:16px;display:grid;gap:3px;align-content:start;background:var(--bg)}
.shot aside small{padding:8px 12px;color:var(--dim);text-transform:uppercase;font-size:10.5px;letter-spacing:.1em;font-weight:700}
.shot aside div{padding:9px 14px;border-radius:14px;color:var(--mut);font-size:14px}.shot aside div.on{background:var(--panel2);color:var(--txt)}
.shot main{padding:20px}
.shot .s{background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:10px 18px;color:var(--dim);font-size:14px;margin-bottom:14px}
.pg{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.pc2{background:var(--bg);border:1px solid var(--line);border-radius:20px;padding:14px 16px;display:flex;gap:10px;align-items:flex-start}
.pc2 b{font-size:14px;display:block}.pc2 span{color:var(--mut);font-size:12.5px}.pc2 .tg{margin-left:auto;transform:scale(.8);transform-origin:right top}
.floatb{position:absolute;display:flex;gap:8px;background:var(--panel2);border:1px solid var(--line2);border-radius:22px;padding:10px 12px;right:26px;bottom:24px;box-shadow:0 20px 50px rgba(0,0,0,.6);animation:fl 5s ease-in-out infinite}
.floatb img{width:28px;height:28px;border-radius:30%}
@keyframes fl{50%{transform:translateY(-8px)}}
@media(max-width:720px){.shot .body{grid-template-columns:1fr}.shot aside{display:none}.pg{grid-template-columns:1fr}}
section{padding:110px 0 0}
.h{text-align:center;margin-bottom:40px}.h small{display:inline-block;color:var(--mut);border:1px solid var(--line2);border-radius:999px;padding:4px 14px;font-size:12px;font-weight:600;margin-bottom:16px;letter-spacing:.02em}.h h2{font-size:clamp(34px,5vw,56px);font-weight:780;letter-spacing:-.045em;line-height:1.02}.h p{color:var(--mut);margin:14px auto 0;max-width:560px;font-size:17px}
.big{background:var(--panel);border:1px solid var(--line);border-radius:36px;padding:48px 32px;text-align:center;overflow:hidden;position:relative}
.big .num{font-size:clamp(64px,12vw,140px);font-weight:800;letter-spacing:-.06em;line-height:1}
.big .num span{color:var(--dim)}
.big p{color:var(--mut);margin:10px auto 26px;max-width:480px;font-size:17px}
.marq{margin:40px -32px 0;display:grid;gap:12px;mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent)}
.mrow{display:flex;gap:12px;width:max-content;animation:mv 60s linear infinite}.mrow.r{animation-direction:reverse;animation-duration:70s}.marq:hover .mrow{animation-play-state:paused}
@keyframes mv{to{transform:translateX(-50%)}}
.mc{width:280px;flex:none;text-align:left;background:var(--bg);border:1px solid var(--line);border-radius:22px;padding:16px 18px}.mc b{font-size:14.5px;display:flex;align-items:center;gap:8px}.mc em{font-style:normal;color:var(--dim);font-size:11px;border:1px solid var(--line2);border-radius:999px;padding:0 8px;font-weight:500}.mc span{display:block;color:var(--mut);font-size:13px;margin-top:4px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:820px){.two{grid-template-columns:1fr}}
.blk{background:var(--panel);border:1px solid var(--line);border-radius:32px;padding:34px;display:flex;flex-direction:column;overflow:hidden;position:relative;transition:border-color .2s}.blk:hover{border-color:var(--line2)}
.blk small{color:var(--dim);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase}.blk h3{font-size:28px;letter-spacing:-.035em;margin:10px 0 10px;line-height:1.1}.blk p{color:var(--mut);margin:0 0 22px;font-size:15.5px}.blk .btn{align-self:flex-start;margin-top:auto}
.commits{display:grid;gap:8px;margin:0 0 22px}.cm{display:flex;gap:12px;align-items:center;background:var(--bg);border:1px solid var(--line);border-radius:18px;padding:11px 16px;font-size:13.5px}.cm code{font:12px ui-monospace,Consolas,monospace;color:var(--dim)}.cm span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cm time{color:var(--dim);font-size:12px}
.tiers{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:0 0 22px}
.tier{background:var(--bg);border:1px solid var(--line);border-radius:24px;padding:18px;display:grid;gap:4px}.tier b{font-size:15px}.tier .pr{font-size:30px;font-weight:780;letter-spacing:-.04em}.tier .pr small{font-size:13px;color:var(--mut);font-weight:500}
.tier .sl{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}.tier .sl i{width:26px;height:26px;border-radius:30%;border:1px dashed var(--line2)}.tier .sl i.f{border:0;background:var(--line2)}
.prof{border-radius:26px;overflow:hidden;background:linear-gradient(180deg,#6366f1,#a855f7);margin:0 0 22px}.prof .pb{height:70px}.prof .pi{background:rgba(0,0,0,.45);margin:-0px 14px 14px;border-radius:20px;padding:14px;position:relative;top:-6px}
.prof .a{width:60px;height:60px;border-radius:50%;background:#2f2f36;border:5px solid rgba(0,0,0,.5);margin:-44px 0 6px 6px;position:relative}.prof b{display:block;font-size:17px}.prof .bd{display:flex;gap:6px;margin-top:8px}.prof .bd i{width:22px;height:22px;border-radius:30%;background:rgba(255,255,255,.35)}
.tray{background:var(--bg);border:1px solid var(--line);border-radius:24px;padding:8px;margin:0 0 22px;display:grid;gap:2px}.tray div{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:16px;font-size:14px;color:var(--mut)}.tray div:first-child{background:var(--panel2);color:var(--txt)}.tray i{width:18px;height:18px;border-radius:30%;border:1.5px solid var(--line2)}.tray em{margin-left:auto;font-style:normal;font-size:11px;color:var(--dim);border:1px solid var(--line2);border-radius:999px;padding:0 9px}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}@media(max-width:820px){.three{grid-template-columns:1fr}}
.three .blk{padding:28px}.three .blk h3{font-size:22px}
.ico{width:46px;height:46px;border-radius:30%;border:1px solid var(--line2);display:grid;place-items:center;margin-bottom:18px;background:var(--bg)}.ico svg{width:22px;height:22px;fill:none;stroke:var(--txt);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:16px}
.dl .card{display:flex;flex-direction:column;gap:6px;padding:28px;border-radius:32px}.dl .card h2{font-size:20px}.dl .card p{color:var(--mut);margin:4px 0 20px;font-size:14.5px;flex:1}.dl .card.main{border-color:var(--line2);background:var(--panel2)}.dl .btn{width:100%}
.faq{display:grid;gap:10px;max-width:760px;margin:0 auto}details{background:var(--panel);border:1px solid var(--line);border-radius:24px;padding:0 24px;transition:border-color .15s}details[open],details:hover{border-color:var(--line2)}summary{cursor:pointer;padding:19px 0;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:12px;font-size:15.5px}summary::-webkit-details-marker{display:none}summary:after{content:"+";color:var(--mut);font-size:22px;line-height:1;transition:transform .2s}details[open] summary:after{transform:rotate(45deg)}details p{color:var(--mut);margin:0 0 20px;font-size:15px}
.cta{margin:110px 0 0;border:1px solid var(--line2);border-radius:44px;padding:80px 24px;text-align:center;background:radial-gradient(closest-side at 50% 0,rgba(255,255,255,.07),transparent),var(--panel)}.cta h2{font-size:clamp(34px,5vw,60px);letter-spacing:-.05em;line-height:1}.cta p{color:var(--mut);margin:14px 0 30px;font-size:17px}.cta .btn{padding:15px 34px;font-size:16px}
footer{border-top:1px solid var(--line);margin-top:100px;padding:56px 0 50px}
.fg{display:grid;grid-template-columns:1.6fr repeat(3,1fr);gap:30px}@media(max-width:760px){.fg{grid-template-columns:1fr 1fr}}
.fg h4{margin:0 0 12px;font-size:13px;color:var(--txt)}.fg a{display:block;color:var(--mut);text-decoration:none;font-size:14px;padding:4px 0}.fg a:hover{color:var(--txt)}.fg p{color:var(--dim);font-size:13px;max-width:300px;margin:12px 0 0}
</style></head><body>
<nav class=nav><div class=wrap><a class=brand href=/><img src=/logo.svg alt=""><span>Shutcord</span></a><span class=sp></span>
<a class="l hide" href=#plugins>Plugins</a><a class="l hide" href=#badges>Badges</a><a class="l hide" href=#download>Download</a><a class="l hide" href=#faq>FAQ</a><a class="l hide" href=https://github.com/Shutcord/Shutcord>GitHub</a>
<a class="btn sm ghost" href=/me>My profile</a><a class="btn sm" href=#download>Download</a></div></nav>

<header class="wrap hero"><div class=glow></div>
<a class=tag href=#shusktop><b>New</b> Shusktop, the Shutcord desktop app</a>
<h1>Shutcord<br><span>Discord, your way.</span></h1>
<p class=lead>A Discord client mod with over 400 plugins, themes, custom badges and an app of its own. Open source, quiet and clean.</p>
<div class=row><a class=btn id=dlmain href=/download/installer>Download the installer</a><a class="btn ghost" href=/download/shusktop>Get Shusktop</a></div>
<div class=meta><span id=dlnote>Windows, macOS and Linux</span><span>&middot;</span><span><b id=ndl>0</b> downloads</span></div>
<div class="shot reveal"><div class=bar><i></i><i></i><i></i></div><div class=body>
<aside><small>Shutcord settings</small><div>Shutcord</div><div class=on>Plugins</div><div>Enabled plugins</div><div>Themes</div><div>Custom badges</div><div>Updater</div><div>Cloud</div></aside>
<main><div class=s>Search for a plugin...</div><div class=pg id=mockpl></div></main>
<div class=floatb id=floatb></div></div></div>
</header>

<section id=plugins><div class=wrap><div class="h reveal"><small>Why Shutcord?</small><h2>Every plugin you want,<br>in one place</h2></div>
<div class="big reveal"><div class=num><span id=n416>0</span><span>+</span></div><p>plugins from Vencord, Equicord, Nightcord and our own. Search them, filter them, turn them on.</p>
<a class=btn href=#download>Get Shutcord</a>
<div class=marq><div class=mrow id=r1></div><div class="mrow r" id=r2></div></div></div></div></section>

<section><div class=wrap><div class=two>
<div class="blk reveal"><small>Always up to date</small><h3>New builds all the time</h3><p>Shutcord tells you when a new version is out and updates in one click. This is what is happening in the repo right now.</p><div class=commits id=commits><div class=sk style="height:46px"></div><div class=sk style="height:46px"></div><div class=sk style="height:46px"></div></div><a class="btn ghost" href=https://github.com/Shutcord/Shutcord/commits/main>View repository</a></div>
<div class="blk reveal" id=badges><small>Sponsors</small><h3>Badges on your profile</h3><p>Sponsors get their own badges, with a link and a tooltip. Everyone running Shutcord sees them.</p><div class=tiers id=tiers></div><a class="btn ghost" href=/me>Manage my badges</a></div>
</div></div></section>

<section id=shusktop><div class=wrap><div class=two>
<div class="blk reveal"><small>Shusktop</small><h3>A desktop app, Shutcord built in</h3><p>Opens Discord in its own window with Shutcord already inside. Updates itself, lives in the tray, and does not touch your normal Discord.</p><div class=tray><div><i></i><span>Open Shusktop</span></div><div><i></i><span>Discord Stable</span><em>on</em></div><div><i></i><span>Keep running in the tray</span><em>on</em></div><div><i></i><span>Check for a Shutcord update</span></div></div><a class=btn href=/download/shusktop>Download Shusktop</a></div>
<div class="blk reveal"><small>Your profile</small><h3>Colours and a banner</h3><p>Tint your profile card and add a banner from the website or in the app. Live preview included.</p><div class=prof><div class=pb></div><div class=pi><div class=a></div><b>Your name</b><small style="color:#d6d6dc">your.handle</small><div class=bd><i></i><i></i><i></i></div></div></div><a class="btn ghost" href=/me>Open my profile</a></div>
</div></div></section>

<section><div class=wrap><div class="h reveal"><small>There is more</small><h2>Built the way<br>it should be</h2></div>
<div class=three>
<div class="blk reveal"><div class=ico><svg viewBox="0 0 24 24"><path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/></svg></div><h3>Open source</h3><p>All of it is on GitHub under the GPL. Read it, build it, change it.</p><a class="btn ghost" href=https://github.com/Shutcord/Shutcord>View source</a></div>
<div class="blk reveal"><div class=ico><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg></div><h3>Themes and QuickCSS</h3><p>Write your own CSS in the same editor VS Code uses, right inside Discord.</p><a class="btn ghost" href=#download>Try it</a></div>
<div class="blk reveal"><div class=ico><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg></div><h3>No tracking</h3><p>Shutcord does not collect anything about you. Plugins that talk to a server say so.</p><a class="btn ghost" href=https://github.com/Shutcord/Shutcord>Check the code</a></div>
</div></div></section>

<section id=download><div class=wrap><div class="h reveal"><small>Download</small><h2>Get Shutcord</h2><p>Pick whichever you like. You can switch at any time.</p></div>
<div class="dl reveal">
<div class="card main"><h2>Installer</h2><p>Patches your existing Discord. Choose Stable, PTB or Canary, press Install, done.</p><a class=btn href=/download/installer>Download installer</a></div>
<div class=card><h2>Shusktop</h2><p>A standalone desktop app with Shutcord built in. Does not touch your Discord install. <a href=https://github.com/Shutcord/Shutcord/releases/tag/shusktop style="color:var(--txt)">Linux, macOS and portable</a></p><a class="btn ghost" href=/download/shusktop>Download Shusktop</a></div>
<div class=card><h2>Source</h2><p>Build it yourself. Everything is on GitHub under the GPL.</p><a class="btn ghost" href=https://github.com/Shutcord/Shutcord>View on GitHub</a></div>
</div></div></section>

<section id=faq><div class=wrap><div class="h reveal"><small>FAQ</small><h2>Common questions</h2></div>
<div class="faq reveal">
<details><summary>How do I install it?</summary><p>Download the installer, open it, pick your Discord and press Install. Discord restarts and Shutcord shows up at the top of User Settings.</p></details>
<details><summary>Windows says the installer is unknown. Is it safe?</summary><p>The installers are not signed yet, so Windows SmartScreen may warn. Press More info, then Run anyway. The source is on GitHub, you can read or build it yourself.</p></details>
<details><summary>What is Shusktop?</summary><p>A separate desktop app that opens Discord with Shutcord already inside. It keeps itself up to date and does not change your normal Discord.</p></details>
<details><summary>Will I get banned?</summary><p>Client mods go against Discord's Terms of Service. In practice accounts are almost never actioned for it, but the risk is yours.</p></details>
<details><summary>How do I uninstall?</summary><p>Open the installer again and press Uninstall. Shusktop can be removed like any other app.</p></details>
<details><summary>How do I get badges?</summary><p>Become a sponsor and your tier badges show up on your profile. Manage them any time from <a href=/me style="color:var(--txt)">your profile page</a>.</p></details>
</div></div></section>

<div class=wrap><div class="cta reveal"><h2>Ready when<br>you are.</h2><p>It takes about a minute.</p><a class=btn href=/download/installer>Download Shutcord</a></div></div>

<footer><div class=wrap><div class=fg>
<div><a class=brand href=/ style="padding:0"><img src=/logo.svg alt=""><span>Shutcord</span></a><p>A community built Discord client mod. Not affiliated with Discord Inc. Client mods go against Discord's Terms of Service, use at your own risk.</p></div>
<div><h4>Product</h4><a href=#plugins>Plugins</a><a href=#badges>Badges</a><a href=#shusktop>Shusktop</a><a href=#download>Download</a></div>
<div><h4>Resources</h4><a href=https://github.com/Shutcord/Shutcord>Source code</a><a href=https://github.com/Shutcord/Shutcord/releases>Releases</a><a href=https://github.com/Shutcord/ShutcordInstaller>Installer</a></div>
<div><h4>Account</h4><a href=/me>My profile</a><a href=/admin>Dashboard</a></div>
</div></div></footer>
<script>
var $=function(i){return document.getElementById(i)};
var PL=[['Shutcord','ShutcordClock','A small clock floating in a corner of the window.'],['Shutcord','ShutcordLarp','Change how any name, avatar or badge looks to you.'],['Shutcord','ShutcordFocusMode','Hide the side lists with one shortcut.'],['Shutcord','ShutcordCountdown','A live countdown in everyone\'s own time zone.'],['Shutcord','ShutcordAvatarShape','Pick the shape of avatars in chat.'],['Shutcord','ShutcordCleanChatBar','Choose which buttons stay in the message box.'],['Vencord','MessageLogger','See messages that were deleted or edited.'],['Vencord','ShowHiddenChannels','Show the channels you cannot open.'],['Vencord','BetterFolders','Show a folder\'s servers in their own sidebar.'],['Vencord','SpotifyControls','Spotify controls under your profile.'],['Vencord','ReviewDB','Read and write reviews on profiles.'],['Vencord','Decor','Custom avatar decorations.'],['Vencord','Translate','Translate messages with Google, DeepL or Kagi.'],['Vencord','ViewRaw','View the raw content of any message.'],['Vencord','FakeNitro','Send emojis and stickers without Nitro.'],['Vencord','VoiceMessages','Send voice messages from your computer.']];
function card(p){return '<div class=mc><b>'+p[1]+'<em>'+p[0]+'</em></b><span>'+p[2]+'</span></div>'}
function fillRow(el,list){var h=list.map(card).join('');el.innerHTML=h+h}
fillRow($('r1'),PL.slice(0,8));fillRow($('r2'),PL.slice(8));
$('mockpl').innerHTML=PL.slice(0,6).map(function(p,i){return '<div class=pc2><div><b>'+p[1]+'</b><span>'+p[2]+'</span></div><label class=tg><input type=checkbox '+(i%3===2?'':'checked')+'><i></i></label></div>'}).join('');
var ua=navigator.userAgent,os=/Windows/.test(ua)?'Windows':/Mac/.test(ua)?'macOS':/Linux|X11/.test(ua)?'Linux':'';
if(os==='Windows')$('dlmain').textContent='Download for Windows';else if(os)$('dlnote').textContent='You are on '+os+', Shusktop works there';
function count(el,to){var s=null;function step(t){s=s||t;var p=Math.min(1,(t-s)/1100);el.textContent=Math.round(to*(1-Math.pow(1-p,3))).toLocaleString('en-US');if(p<1)requestAnimationFrame(step)}requestAnimationFrame(step)}
function ago(d){var m=Math.max(1,Math.round((Date.now()-new Date(d))/60000));if(m<60)return m+'m';var h=Math.round(m/60);if(h<48)return h+'h';return Math.round(h/24)+'d'}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
fetch('/stats.json').then(function(r){return r.json()}).then(function(d){
  $('commits').innerHTML=(d.commits||[]).slice(0,5).map(function(c){return '<div class=cm><code>'+esc(c.sha)+'</code><span>'+esc(c.message)+'</span><time>'+ago(c.date)+'</time></div>'}).join('')||'<small>Nothing to show right now.</small>';
  if(d.downloads>0)count($('ndl'),d.downloads);else $('ndl').parentNode.style.display='none'
}).catch(function(){$('commits').innerHTML='';$('ndl').parentNode.style.display='none'});
fetch('/sponsors.json').then(function(r){return r.json()}).then(function(d){
  var t=Object.keys(d.tiers||{}).map(function(k){return d.tiers[k]}).sort(function(a,b){return a.usd-b.usd});
  $('tiers').innerHTML=t.map(function(x){var dots='';for(var i=0;i<x.badges;i++)dots+='<i class=f></i>';return '<div class=tier><b>'+esc(x.name)+'</b><div class=pr>$'+x.usd+' <small>/ month</small></div><small>'+x.badges+' badge'+(x.badges===1?'':'s')+'</small><div class=sl>'+dots+'</div></div>'}).join('')||'<small>Sponsor tiers are coming soon.</small>';
  var imgs=[];Object.keys(d.sponsors||{}).forEach(function(k){(d.sponsors[k].badges||[]).forEach(function(b){if(imgs.length<4&&b.badge)imgs.push(b.badge)})});
  $('floatb').innerHTML=imgs.map(function(u){return '<img src="'+esc(u)+'" alt="">'}).join('');if(!imgs.length)$('floatb').remove()
}).catch(function(){$('floatb').remove()});
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');if(e.target.querySelector('#n416'))count($('n416'),416);io.unobserve(e.target)}})},{threshold:.1});
document.documentElement.classList.add('js');[].forEach.call(document.querySelectorAll('.reveal'),function(e){io.observe(e)});
setTimeout(function(){[].forEach.call(document.querySelectorAll('.reveal'),function(e){e.classList.add('in')});if($('n416').textContent==='0')count($('n416'),416)},4000);
</script></body></html>
`);

const ADMIN_PAGE = withCss(String.raw`<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Shutcord dashboard</title><link rel=icon href=/logo.svg type=image/svg+xml>
<style>@@CSS@@
main{padding-bottom:70px}
.pc{padding:16px}.pc .head{display:flex;gap:12px;align-items:center;margin-bottom:12px}.pc .head b{font-size:15px}
.pc .item input{flex:1;min-width:120px}
.hit{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--line)}.hit:last-child{border:0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:760px){.two{grid-template-columns:1fr}}
label.f{display:grid;gap:6px;color:var(--mut);font-size:12.5px}
</style></head><body>
<nav class=nav><div class=wrap><a class=brand href=/><img src=/logo.svg alt=""><span>Dashboard</span></a><span class=sp></span><div class=me id=who></div></div></nav>
<dialog id=dlg><h3 id=dt></h3><p id=dp></p><div class=row><button class=ghost id=dn>Cancel</button><button class=bad id=dy>Remove</button></div></dialog>
<div id=gate class="center" hidden></div>
<main class=wrap id=app hidden>
<div class=stats id=stats></div>
<div class=tabs id=tabs></div>

<div id=v-overview class=stack>
  <div class=card><h2>Sponsors by tier</h2><div class=sub>How your sponsors are spread out.</div><div class=bars id=tierbars></div></div>
  <div class=two><div class=card><h2>Quick actions</h2><div class=sub>The things you do most.</div><div class=row><button id=qa1>Add a sponsor</button><button class=ghost id=qa2>Add a custom badge</button><button class=ghost id=qa3>Find someone</button></div></div>
  <div class=card><h2>Badge usage</h2><div class=sub>Filled slots across all tiers.</div><div class=bars id=usebars></div></div></div>
</div>
<div id=v-people hidden>
  <div class=row style="margin-bottom:10px"><input id=q class=grow placeholder="Search by username or user ID  (press /)"><select id=sort><option value=name>Sort by name</option><option value=tier>Sort by tier</option><option value=badges>Most badges</option></select></div><div class=chips id=tchips style="margin-bottom:14px"></div>
  <div id=results class=card hidden></div>
  <div id=list class=stack></div>
</div>

<div id=v-add hidden class=two>
  <div class=card><h2>Add or change a sponsor</h2><div class=sub>Pick a tier for a Discord user. Their role is given automatically when the bot is set up.</div>
    <div class=stack><label class=f>Discord user ID<input id=id placeholder="123456789012345678"></label><label class=f>Tier<select id=tier></select></label><button id=add>Save sponsor</button></div></div>
  <div class=card><h2>Custom badge</h2><div class=sub>For staff, testers and friends. Not tied to a tier, up to 10 each.</div>
    <div class=stack><label class=f>Discord user ID<input id=cid placeholder="123456789012345678"></label><label class=f>Tooltip<input id=ctip placeholder="Staff"></label><label class=f>Image<input id=cfile type=file accept="image/*"></label><button id=cadd>Add badge</button></div></div>
</div>

<div id=v-team hidden class=two>
  <div class=card><h2>Admins</h2><div class=sub>Only the owner can change this.</div><div id=admins></div>
    <div class=row style="margin-top:12px"><input id=aid class=grow placeholder="Discord user ID"><button id=aadd>Make admin</button></div></div>
  <div class=card><h2>Discord roles</h2><div class=sub>Given automatically when you add a sponsor.</div><div id=integ></div></div>
</div>

<div id=v-import hidden>
  <div class=card><h2>Import</h2><div class=sub>Copies sponsors and badges that are in the GitHub file but not here yet. Nothing is overwritten.</div>
    <div class=row><button id=imp>Import from GitHub file</button><small id=impmsg></small></div></div>
</div>
</main>
<div id=toasts></div>
<script>
var $=function(i){return document.getElementById(i)};var D,ME,Q='',MATCH=new Set(),TAB='overview',A=null,TF='',SORT='name';
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function toast(text,kind){var t=document.createElement('div');t.className='t '+(kind||'');t.textContent=text;$('toasts').appendChild(t);setTimeout(function(){t.classList.add('out');setTimeout(function(){t.remove()},200)},kind==='err'?5000:2600)}
var msg=function(t){if(t)toast(t,'err')};
async function api(p,m,b){var r=await fetch('/admin/api/'+p,{method:m||'GET',headers:{'content-type':'application/json','x-requested-with':'shutcord'},body:b?JSON.stringify(b):undefined});var j=await r.json().catch(function(){return{}});if(!r.ok){var e=new Error(j.error||r.status);e.status=r.status;throw e}return j}
var nm=function(id){return D.names&&D.names[id]?D.names[id]:null};
function avatar(id,big){var n=nm(id)||id,a=D.avatars&&D.avatars[id];return '<span class="av'+(big?' l':'')+'"'+(a?' style="background-image:url('+esc(a)+')"':'')+'>'+(a?'':esc(String(n).charAt(0).toUpperCase()))+'</span>'}
function hit(id,extra){return !Q||MATCH.has(id)||(id+' '+(nm(id)||'')+' '+((D.handles&&D.handles[id])||'')+' '+(extra||'')).toLowerCase().indexOf(Q)>=0}

function ask(title,text,yes){return new Promise(function(res){$('dt').textContent=title;$('dp').textContent=text;$('dy').textContent=yes||'Remove';var d=$('dlg');d.showModal();$('dn').onclick=function(){d.close();res(false)};$('dy').onclick=function(){d.close();res(true)};d.onclose=function(){res(false)}})}
function gate(html){$('gate').hidden=false;$('app').hidden=true;$('gate').innerHTML='<img src=/logo.svg alt="">'+html}
function setWho(){$('who').innerHTML='<span class=hide>'+esc(ME.name||ME.id)+' <span class=pill>'+ME.role+'</span></span><a class="btn sm ghost" href=/logout>Log out</a>'}

function stats(){
  var sp=Object.keys(D.sponsors),cu=D.custom||{},nb=0,i;
  sp.forEach(function(k){nb+=(D.sponsors[k].badges||[]).length});Object.keys(cu).forEach(function(k){nb+=cu[k].length});
  var items=[[sp.length,'Sponsors'],[Object.keys(cu).length,'People with custom badges'],[nb,'Badges in use']];
  if(A)items.push([A.admins.length+1,'Admins']);
  $('stats').innerHTML=items.map(function(x){return '<div class=stat><b>'+x[0]+'</b><span>'+x[1]+'</span></div>'}).join('');
}
function tabs(){
  var t=[['overview','Overview'],['people','People'],['add','Add'],['import','Import']];if(ME.role==='owner')t.splice(2,0,['team','Team']);
  $('tabs').innerHTML=t.map(function(x){return '<button class="tab'+(TAB===x[0]?' on':'')+'" data-t='+x[0]+'>'+x[1]+'</button>'}).join('');
  $('tabs').querySelectorAll('button').forEach(function(b){b.onclick=function(){TAB=b.dataset.t;location.hash=TAB;tabs()}});
  ['overview','people','add','team','import'].forEach(function(k){$('v-'+k).hidden=TAB!==k});if(TAB==='overview')overview()
}

function badgeRow(b,base,tag){
  var r=document.createElement('div');r.className='item';
  var im=document.createElement('img');im.className='bimg';im.src=b.badge;im.onerror=function(){im.style.opacity='.3'};
  var tt=document.createElement('input');tt.value=b.tooltip||'';tt.placeholder='Tooltip';
  var lk=document.createElement('input');lk.value=b.link||'';lk.placeholder='Link (optional)';
  var f=document.createElement('input');f.type='file';f.accept='image/*';f.title='Replace the image';
  var sv=document.createElement('button');sv.className='sm';sv.textContent='Save';
  sv.onclick=function(){var file=f.files[0];function go(data){run(function(){return api(base,'PATCH',{tooltip:tt.value,link:lk.value,data:data})},'Saved')}if(!file)return go();var fr=new FileReader();fr.onload=function(){go(fr.result.split(',')[1])};fr.readAsDataURL(file)};
  var x=document.createElement('button');x.className='sm bad';x.textContent='Remove';x.onclick=function(){ask('Remove this badge?','This cannot be undone.').then(function(y){if(y)run(function(){return api(base,'DELETE')},'Removed')})};
  r.append(im);if(tag){var p=document.createElement('span');p.className='pill';p.textContent=tag;r.append(p)}r.append(tt,lk,f,sv,x);return r
}
function draw(){
  stats();
  $('tier').innerHTML=Object.keys(D.tiers).map(function(k){var t=D.tiers[k];return '<option value='+k+'>'+esc(t.name)+' ($'+t.usd+', '+t.badges+' badges)</option>'}).join('');
  var list=$('list');list.innerHTML='';
  var ids=[];Object.keys(D.sponsors).concat(Object.keys(D.custom||{})).forEach(function(k){if(ids.indexOf(k)<0)ids.push(k)});
  var tk=Object.keys(D.tiers);$('tchips').innerHTML=['','custom'].concat(tk).map(function(k){var l=k===''?'All':k==='custom'?'Custom only':D.tiers[k].name;return '<button class="chip'+(TF===k?' on':'')+'" data-k="'+k+'">'+esc(l)+'</button>'}).join('');
  $('tchips').onclick=function(e){if(e.target.dataset.k===undefined)return;TF=e.target.dataset.k;draw()};
  ids=ids.filter(function(id){var s=D.sponsors[id];return TF===''||(TF==='custom'?!!(D.custom||{})[id]:s&&s.tier===TF)});
  ids.sort(function(a,b){var sa=D.sponsors[a],sb=D.sponsors[b];if(SORT==='tier')return ((sb&&D.tiers[sb.tier]?D.tiers[sb.tier].usd:-1)-(sa&&D.tiers[sa.tier]?D.tiers[sa.tier].usd:-1));if(SORT==='badges')return (((sb&&sb.badges||[]).length+((D.custom||{})[b]||[]).length)-((sa&&sa.badges||[]).length+((D.custom||{})[a]||[]).length));return String(nm(a)||a).localeCompare(String(nm(b)||b))});
  var shown=0;
  ids.forEach(function(id){
    var s=D.sponsors[id],custom=(D.custom||{})[id]||[];if(!hit(id,((s&&s.github)||'')+' '+(s?s.tier:'')))return;shown++;
    var t=s?(D.tiers[s.tier]||{name:'?',badges:0}):null;
    var c=document.createElement('div');c.className='card pc';
    c.innerHTML='<div class=head>'+avatar(id,true)+'<div class=grow><b>'+esc(nm(id)||id)+'</b><br><small>'+(nm(id)?esc(id)+' &middot; ':'')+(s?esc(t.name)+(s.github?' &middot; '+esc(s.github):'')+' &middot; '+(s.badges||[]).length+'/'+t.badges+' tier badges':'No tier')+' &middot; '+custom.length+' custom</small></div></div>';
    if(s)(s.badges||[]).forEach(function(b,i){c.append(badgeRow(b,'sponsor/'+id+'/badge/'+i))});
    custom.forEach(function(b,i){c.append(badgeRow(b,'custom/'+id+'/'+i,'custom'))});
    var r=document.createElement('div');r.className='row g';
    if(s&&(s.badges||[]).length<t.badges){
      var f=document.createElement('input');f.type='file';f.accept='image/*';var tt=document.createElement('input');tt.placeholder='Tooltip';var u=document.createElement('button');u.className='sm ghost';u.textContent='Add tier badge';
      u.onclick=function(){var file=f.files[0];if(!file)return msg('Pick an image first');var fr=new FileReader();fr.onload=function(){run(function(){return api('badge','POST',{id:id,tooltip:tt.value,data:fr.result.split(',')[1]})},'Badge added')};fr.readAsDataURL(file)};r.append(f,tt,u)}
    if(s){var del=document.createElement('button');del.className='sm bad';del.style.marginLeft='auto';del.textContent='Remove sponsor';del.onclick=function(){ask('Remove '+(nm(id)||id)+'?','They stop being a sponsor and lose their tier badges.').then(function(y){if(y)run(function(){return api('sponsor/'+id,'DELETE')},'Sponsor removed')})};r.append(del)}
    if(r.childNodes.length)c.append(r);list.append(c)});
  if(!shown)list.innerHTML='<div class=empty>'+(Q?'Nobody matches that.':'Nobody here yet. If you added people earlier, use Import.')+'</div>'
}
function showResults(list){
  MATCH=new Set(list.map(function(u){return u.id}));if(D)draw();var el=$('results');el.innerHTML='';el.hidden=!Q;if(!Q)return;
  if(!list.length){el.innerHTML='<small>No match. Search finds people who logged in here and members of your Discord server (with the bot). Pasting a user ID always works.</small>';return}
  list.forEach(function(u){var r=document.createElement('div');r.className='hit';r.innerHTML='<span class=av>'+esc((u.name||'?').charAt(0).toUpperCase())+'</span><div class=grow><b>'+esc(u.name||'(unknown name)')+'</b> <small>'+esc(u.id)+'</small></div>';
    var a=document.createElement('button');a.className='sm ghost';a.textContent='Make sponsor';a.onclick=function(){$('id').value=u.id;TAB='add';tabs()};
    var b=document.createElement('button');b.className='sm ghost';b.textContent='Custom badge';b.onclick=function(){$('cid').value=u.id;TAB='add';tabs()};r.append(a,b);el.append(r)})
}
$('sort').onchange=function(){SORT=this.value;draw()};
var qt;$('q').oninput=function(){Q=$('q').value.trim().toLowerCase();MATCH=new Set();if(D)draw();clearTimeout(qt);qt=setTimeout(async function(){if(!Q)return showResults([]);try{showResults(await api('lookup?q='+encodeURIComponent($('q').value.trim())))}catch(e){msg(e.message)}},300)};

function bars(el,rows,max){el.innerHTML=rows.length?rows.map(function(r){return '<div class=bar1><span>'+esc(r[0])+'</span><i><b style="width:'+(max?Math.round(r[1]/max*100):0)+'%"></b></i><span>'+r[1]+(r[2]?'/'+r[2]:'')+'</span></div>'}).join(''):'<small>Nothing yet.</small>'}
function overview(){
  var counts={},used={},cap={};Object.keys(D.tiers).forEach(function(k){counts[k]=0;used[k]=0;cap[k]=0});
  Object.keys(D.sponsors).forEach(function(id){var s=D.sponsors[id];if(counts[s.tier]===undefined)return;counts[s.tier]++;used[s.tier]+=(s.badges||[]).length;cap[s.tier]+=D.tiers[s.tier].badges});
  var m=Math.max.apply(null,Object.keys(counts).map(function(k){return counts[k]}).concat([1]));
  bars($('tierbars'),Object.keys(counts).map(function(k){return [D.tiers[k].name,counts[k]]}),m);
  bars($('usebars'),Object.keys(counts).filter(function(k){return cap[k]}).map(function(k){return [D.tiers[k].name,used[k],cap[k]]}),Math.max.apply(null,Object.keys(cap).map(function(k){return cap[k]}).concat([1])));
}
document.addEventListener('keydown',function(e){if(e.key==='/'&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)&&ME){e.preventDefault();TAB='people';tabs();$('q').focus()}});
function drawInteg(I){
  var el=$('integ');el.innerHTML='<p style="margin-top:0">Bot: <span class=pill>'+(I.botConfigured?'ready':'not set up, no roles are given')+'</span></p>';
  var inputs={};Object.keys(D.tiers).forEach(function(k){var t=D.tiers[k];var r=document.createElement('div');r.className='row g';r.innerHTML='<b style="width:110px">'+esc(t.name)+'</b>';var i=document.createElement('input');i.className='grow';i.placeholder='Discord role ID';i.value=I.tierRoles[k]||'';inputs[k]=i;r.append(i);el.append(r)});
  var b=document.createElement('button');b.textContent='Save roles';b.onclick=async function(){try{var tr={};for(var k in inputs)tr[k]=inputs[k].value.trim();drawInteg(await api('integration','POST',{tierRoles:tr}));toast('Roles saved','ok')}catch(e){msg(e.message)}};el.append(b)
}
function drawAdmins(a){
  A=a;stats();var el=$('admins');el.innerHTML='';
  function row(p,owner){var d=document.createElement('div');d.className='item';d.innerHTML='<span class=av>'+esc((p.name||'?').charAt(0).toUpperCase())+'</span><div class=grow><b>'+esc(p.name||'(not logged in yet)')+'</b><br><small>'+esc(p.id)+(owner?' &middot; owner':'')+'</small></div>';
    if(!owner){var x=document.createElement('button');x.className='sm bad';x.textContent='Remove';x.onclick=function(){runA(function(){return api('admins','DELETE',{id:p.id})},'Admin removed')};d.append(x)}el.append(d)}
  row(a.owner,true);a.admins.forEach(function(p){row(p,false)})
}
async function run(f,ok){try{D=await f();draw();if(ok)toast(ok,'ok');if(D.note)toast(D.note)}catch(e){msg(e.message)}}
async function runA(f,ok){try{drawAdmins(await f());if(ok)toast(ok,'ok')}catch(e){msg(e.message)}}

(async function(){
  try{ME=await api('me')}catch(e){return gate('<h1>Shutcord dashboard</h1><p>Log in with Discord to continue.</p><a class=btn href="/login?next=admin">Log in with Discord</a>')}
  if(!ME.role)return gate('<h1>No access</h1><p>You are logged in as '+esc(ME.name||ME.id)+', but you are not an admin.</p><a class="btn ghost" href=/logout>Log out</a>');
  setWho();$('app').hidden=false;
  var h=location.hash.slice(1);if(['overview','people','add','team','import'].indexOf(h)>=0&&(h!=='team'||ME.role==='owner'))TAB=h;
  $('stats').innerHTML='<div class=sk></div><div class=sk></div><div class=sk></div>';D=await api('data');
  if(ME.role==='owner'){drawAdmins(await api('admins'));drawInteg(await api('integration'));$('aadd').onclick=function(){runA(function(){return api('admins','POST',{id:$('aid').value.trim()})},'Admin added')}}
  tabs();draw();
  $('qa1').onclick=function(){TAB='add';tabs();$('id').focus()};$('qa2').onclick=function(){TAB='add';tabs();$('cid').focus()};$('qa3').onclick=function(){TAB='people';tabs();$('q').focus()};
  $('cadd').onclick=function(){var file=$('cfile').files[0];if(!file)return msg('Pick an image first');var fr=new FileReader();fr.onload=function(){run(function(){return api('custom','POST',{id:$('cid').value.trim(),tooltip:$('ctip').value,data:fr.result.split(',')[1]})},'Badge added')};fr.readAsDataURL(file)};
  $('imp').onclick=async function(){try{D=await api('import','POST',{});$('impmsg').textContent='Added '+D.imported.added+', skipped '+D.imported.skipped+' (already here or invalid).';draw()}catch(e){msg(e.message)}};
  $('add').onclick=function(){run(function(){return api('sponsor','POST',{id:$('id').value.trim(),tier:$('tier').value})},'Sponsor saved')}
})();
</script></body></html>
`);

const ME_PAGE = withCss(String.raw`<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Shutcord profile</title><link rel=icon href=/logo.svg type=image/svg+xml>
<style>@@CSS@@
main{padding-bottom:90px}
.top{display:flex;gap:16px;align-items:center;margin-top:28px}.top h1{font-size:24px}.top small{display:block}
.lay{display:grid;grid-template-columns:320px 1fr;gap:20px;align-items:start}@media(max-width:800px){.lay{grid-template-columns:1fr}}
.pv{position:sticky;top:78px}
.pcard{border-radius:26px;overflow:hidden;border:1px solid var(--line);background:linear-gradient(180deg,var(--p,#2a2a30),var(--a,#2a2a30));transition:background .2s}
.pbanner{height:108px;background:var(--p,#3a3a42) center/cover no-repeat}
.pbody{padding:0 14px 14px}
.pav{width:84px;height:84px;border-radius:50%;border:6px solid rgba(0,0,0,.55);background:#2f2f36 center/cover;margin-top:-44px;display:grid;place-items:center;font-size:30px;font-weight:700;color:#cfcfd6}
.pin{background:rgba(0,0,0,.5);border-radius:20px;padding:12px;margin-top:10px}
.pname{font-size:19px;font-weight:700;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.pname img{width:18px;height:18px;border-radius:50%}
.pbadges{display:flex;gap:5px;margin-top:6px;flex-wrap:wrap}.pbadges img{width:22px;height:22px;border-radius:30%}
.phand{color:#c8c8d0;font-size:13px}
.sec{margin-top:12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#d6d6dc}
.ln{height:8px;border-radius:4px;background:rgba(255,255,255,.14);margin-top:7px}
.pnote{color:var(--dim);font-size:12px;margin:10px 2px 0;text-align:center}
.pick{display:grid;gap:10px}.pr{display:flex;gap:10px;align-items:center}
.sw{position:relative;width:46px;height:46px;border-radius:16px;border:1px solid var(--line2);overflow:hidden;flex:none}
.sw input{position:absolute;inset:-8px;width:70px;height:70px;border:0;padding:0;cursor:pointer;background:none}
.hex{display:flex;align-items:center;gap:6px;flex:1}.hex span{color:var(--mut)}
.presets{display:flex;gap:7px;flex-wrap:wrap}
.dot,.pair{border:2px solid transparent;cursor:pointer;padding:0;outline:1px solid var(--line2);background-clip:padding-box}.dot{width:26px;height:26px;border-radius:50%}.pair{height:38px;border-radius:14px}
.dot:hover,.pair:hover{background-color:inherit;border-color:#777}.dot.on,.pair.on{border-color:#fff}
.pairs{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px}
.lab{font-size:12px;color:var(--mut);font-weight:600;margin:2px 0 -2px}
.sw2{display:flex;justify-content:space-between;align-items:center;gap:12px}
.drop{border:1.5px dashed var(--line2);border-radius:20px;padding:18px;text-align:center;color:var(--mut);cursor:pointer;font-size:13px}.drop:hover,.drop.over{border-color:var(--mut);color:var(--txt);background:var(--panel2)}
.thumb{height:84px;border-radius:18px;background:var(--panel2) center/cover;border:1px solid var(--line)}
details summary{cursor:pointer;color:var(--mut);font-size:13px;margin-top:12px}
.bar{position:fixed;left:0;right:0;bottom:0;background:rgba(13,13,15,.92);backdrop-filter:blur(10px);border-top:1px solid var(--line);padding:12px 0;z-index:15;transform:translateY(110%);transition:transform .2s}.bar.show{transform:none}
.bar .wrap{display:flex;gap:10px;align-items:center;justify-content:flex-end}.bar span{margin-right:auto;color:var(--mut);font-size:14px}
.lock{padding:16px 18px;border:1px dashed var(--line2);border-radius:20px;color:var(--mut);font-size:14px}
.meter{height:6px;background:var(--line);border-radius:6px;overflow:hidden;margin:10px 0 16px}.meter i{display:block;height:100%;background:var(--txt)}
</style></head><body>
<nav class=nav><div class=wrap><a class=brand href=/><img src=/logo.svg alt=""><span>Shutcord</span></a><span class=sp></span><div class=me id=who></div></div></nav>
<div id=root><div class=wrap style="margin-top:40px"><div class=sk style="height:64px;width:260px"></div><div class=sk style="margin-top:30px;height:220px"></div></div></div>
<div class=bar id=bar><div class=wrap><span>You have unsaved changes</span><button class=ghost id=reset>Reset</button><button id=save>Save changes</button></div></div>
<div id=toasts></div>
<script>
var $=function(i){return document.getElementById(i)};
var S={c:'#6366f1',a:'#a855f7',on:false,b:'',orig:''},U={},ACC=null,TAB='badges';
var PRESET=['#ef4444','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#6366f1','#a855f7','#ec4899','#71717a','#d4d4d8','#18181b'];
var PAIRS=[['#6366f1','#a855f7'],['#3b82f6','#14b8a6'],['#f97316','#ec4899'],['#22c55e','#14b8a6'],['#ef4444','#7f1d1d'],['#eab308','#f97316'],['#71717a','#27272a'],['#ec4899','#6366f1']];
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function toast(text,kind){var t=document.createElement('div');t.className='t '+(kind||'');t.textContent=text;$('toasts').appendChild(t);setTimeout(function(){t.classList.add('out');setTimeout(function(){t.remove()},200)},kind==='err'?5000:2600)}
function hex6(v){v=String(v||'').trim().replace('#','');if(/^[0-9a-f]{3}$/i.test(v))v=v.split('').map(function(x){return x+x}).join('');return /^[0-9a-f]{6}$/i.test(v)?'#'+v.toLowerCase():null}
function snap(){return JSON.stringify([S.on?S.c:'',S.on?S.a:'',S.b])}
function dirty(){return !!S.orig&&snap()!==S.orig}
function J(url,method,body){return fetch(url,{method:method||'GET',headers:{'content-type':'application/json','x-requested-with':'shutcord'},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){if(!r.ok){var e=new Error(j.error||('Error '+r.status));e.status=r.status;throw e}return j})})}
function fileB64(file){return new Promise(function(ok){var fr=new FileReader();fr.onload=function(){ok(String(fr.result).split(',')[1])};fr.readAsDataURL(file)})}

function login(msg){$('who').innerHTML='';$('root').innerHTML='<div class=center><img src=/logo.svg alt=""><h1>Your Shutcord profile</h1><p>'+msg+'</p><a class=btn href=/login>Log in with Discord</a></div>'}

function render(){
  var name=U.name||U.handle||'You';
  $('who').innerHTML='<span class=av style="'+(U.avatar?'background-image:url('+esc(U.avatar)+')':'')+'">'+(U.avatar?'':esc(name.charAt(0).toUpperCase()))+'</span><span class=hide>'+esc(name)+'</span><a class="btn sm ghost" href=/logout>Log out</a>';
  var tabs=[['badges','Badges'],['profile','Profile'],];if(ACC&&ACC.whitelisted)tabs.push(['slots','Custom badges']);
  $('root').innerHTML='<div class=wrap><div class=top><span class="av l" style="width:64px;height:64px;font-size:24px;'+(U.avatar?'background-image:url('+esc(U.avatar)+')':'')+'">'+(U.avatar?'':esc(name.charAt(0).toUpperCase()))+'</span><div><h1>'+esc(name)+'</h1><small>'+esc(U.handle||'')+(ACC&&ACC.tier?' &middot; '+esc(ACC.tier)+' sponsor':'')+'</small></div><div class=row style="margin-left:auto"><span class=pill>'+((ACC&&ACC.badges)||[]).filter(function(b){return !b.hidden}).length+' badges shown</span></div></div>'
  +'<div class=tabs>'+tabs.map(function(t){return '<button class="tab'+(TAB===t[0]?' on':'')+'" data-t='+t[0]+'>'+t[1]+'</button>'}).join('')+'</div><main id=pane></main></div>';
  document.querySelectorAll('.tab').forEach(function(b){b.onclick=function(){TAB=b.dataset.t;render()}});
  if(TAB==='profile')renderProfile();else if(TAB==='slots')renderSlots();else renderBadges();
  syncBar()
}
function syncBar(){var d=TAB==='profile'&&dirty();$('bar').classList.toggle('show',d)}

/* badges */
function renderBadges(){
  $('pane').innerHTML='<div class=card><h2>Your badges</h2><div class=sub>Switch a badge off to hide it from everyone. You can turn it back on any time.</div><div id=bgbox></div></div>';
  var list=(ACC&&ACC.badges)||[],b=$('bgbox');
  if(!list.length){b.innerHTML='<div class=empty>You have no badges yet.</div>';return}
  list.forEach(function(x){
    var r=document.createElement('div');r.className='item';
    r.innerHTML='<img class=bimg src="'+esc(x.url)+'" alt=""><div class=grow><b>'+esc(x.tooltip||'Badge')+'</b><br><small>'+(x.kind==='sponsor'?'Sponsor badge':'Custom badge')+(x.hidden?' &middot; hidden':'')+'</small></div><label class=tg><input type=checkbox'+(x.hidden?'':' checked')+'><i></i></label>';
    r.querySelector('input').onchange=function(){var inp=this;J('/me/badges','POST',{url:x.url,hidden:!inp.checked}).then(function(j){ACC.badges=j.badges;toast(inp.checked?'Badge shown':'Badge hidden','ok');renderBadges()}).catch(function(e){inp.checked=!inp.checked;toast(e.message,'err')})};
    b.appendChild(r)})
}

/* custom slots */
function slotCall(url,method,body,okMsg){return J(url,method,body).then(function(j){ACC.slots=j.slots;ACC.items=j.items;ACC.badges=j.badges;toast(okMsg,'ok');renderSlots()}).catch(function(e){toast(e.message,'err')})}
function renderSlots(){
  var n=ACC.items.length,m=ACC.slots;
  $('pane').innerHTML='<div class=card><h2>Custom badges</h2><div class=sub>Your '+esc(ACC.tier||'')+' tier includes '+m+' badge'+(m===1?'':'s')+'. Add an image, a tooltip and an optional link. People who press the badge get a confirmation before it opens.</div>'
  +'<div class=row><b>'+n+' of '+m+' used</b></div><div class=meter><i style="width:'+(m?Math.min(100,n/m*100):0)+'%"></i></div><div id=sl></div></div>';
  var el=$('sl');
  ACC.items.forEach(function(it){
    var r=document.createElement('div');r.className='item';
    r.innerHTML='<img class=bimg src="'+esc(it.badge)+'" alt=""><input class=grow data-k=tt placeholder=Tooltip maxlength=60 value="'+esc(it.tooltip)+'"><input class=grow data-k=lk placeholder="https://… (optional)" value="'+esc(it.link)+'"><input type=file data-k=f accept="image/*" title="Replace the image"><button class=sm data-k=sv>Save</button><button class="sm bad" data-k=rm>Remove</button>';
    r.querySelector('[data-k=sv]').onclick=async function(){var f=r.querySelector('[data-k=f]').files[0],body={tooltip:r.querySelector('[data-k=tt]').value,link:r.querySelector('[data-k=lk]').value};if(f)body.data=await fileB64(f);slotCall('/me/slots/'+it.index,'PATCH',body,'Saved')};
    r.querySelector('[data-k=rm]').onclick=function(){if(confirm('Remove this badge?'))slotCall('/me/slots/'+it.index,'DELETE',null,'Removed')};
    el.appendChild(r)});
  if(n<m){
    var a=document.createElement('div');a.className='item';a.style.borderStyle='dashed';
    a.innerHTML='<span class=bimg style="display:grid;place-items:center;color:var(--mut)">+</span><input class=grow data-k=tt placeholder="Tooltip" maxlength=60><input class=grow data-k=lk placeholder="https://… (optional)"><input type=file data-k=f accept="image/*"><button class=sm data-k=ad>Add badge</button>';
    a.querySelector('[data-k=ad]').onclick=async function(){var f=a.querySelector('[data-k=f]').files[0];if(!f)return toast('Pick an image first','err');slotCall('/me/slots','POST',{tooltip:a.querySelector('[data-k=tt]').value,link:a.querySelector('[data-k=lk]').value,data:await fileB64(f)},'Badge added')};
    el.appendChild(a)}
  else if(!n)el.innerHTML='<div class=empty>Your tier has no badge slots.</div>'
}

/* profile */
function renderProfile(){
  if(!U.allowed){$('pane').innerHTML='<div class=lock>Profile styling is for sponsors. Once you are one, your colours and banner show up here.</div>';return}
  var name=U.name||U.handle||'You',av=U.avatar?'background-image:url('+esc(U.avatar)+')':'';
  $('pane').innerHTML='<div class=lay>'
  +'<div class=pv><div class=pcard id=pc><div class=pbanner id=pb></div><div class=pbody><div class=pav style="'+av+'">'+(U.avatar?'':esc(name.charAt(0).toUpperCase()))+'</div>'
  +'<div class=pin><div class=pname>'+esc(name)+'</div><div class=phand>'+esc(U.handle||'')+'</div>'
  +(ACC&&ACC.badges&&ACC.badges.filter(function(b){return !b.hidden}).length?'<div class=pbadges>'+ACC.badges.filter(function(b){return !b.hidden}).map(function(b){return '<img src="'+esc(b.url)+'" title="'+esc(b.tooltip)+'" alt="">'}).join('')+'</div>':'')+'<div class=sec>About me</div><div class=ln style="width:80%"></div><div class=ln style="width:55%"></div><div class=sec>Member since</div><div class=ln style="width:35%"></div></div></div></div>'
  +'<div class=pnote>Live preview. Only people using Shutcord see this.</div></div>'
  +'<div class=stack>'
  +'<div class=card><div class=sw2><div><h2>Custom colours</h2><div class=sub style="margin:0">Tint your whole profile card with two colours.</div></div><label class=tg><input type=checkbox id=on><i></i></label></div><div id=cbox class=pick style="margin-top:14px"></div></div>'
  +'<div class=card><h2>Banner</h2><div class=sub>png, jpg, gif or webp, up to 2 MB. Animated gifs work.</div><div id=bbox></div></div>'
  +'</div></div>';
  $('on').checked=S.on;$('on').onchange=function(){S.on=this.checked;paint(true)};
  paint(true)
}
function colourRow(label,key){
  return '<div class=lab>'+label+'</div><div class=pr><label class=sw id=sw_'+key+' style="background:'+S[key]+'"><input type=color id=cp_'+key+' value="'+S[key]+'"></label>'
  +'<div class=hex><span>#</span><input type=text id=hx_'+key+' maxlength=7 value="'+S[key].slice(1)+'" spellcheck=false style="width:100%"></div></div>'
  +'<div class=presets>'+PRESET.map(function(p){return '<button class="dot'+(S[key]===p?' on':'')+'" data-k='+key+' data-v='+p+' style="background:'+p+'" title='+p+'></button>'}).join('')+'</div>'
}
function paintColourBox(){
  var b=$('cbox');if(!S.on){b.innerHTML='<small>Off. Your profile uses Discord&#39;s normal colours.</small>';return}
  b.innerHTML='<div class=lab>Quick pairs</div><div class=pairs>'+PAIRS.map(function(p,i){return '<button class="pair'+(S.c===p[0]&&S.a===p[1]?' on':'')+'" data-i='+i+' style="background:linear-gradient(135deg,'+p[0]+','+p[1]+')"></button>'}).join('')+'</div>'
  +colourRow('Profile colour (top)','c')+colourRow('Accent (bottom)','a')+'<div class=row><button class="ghost sm" id=swap>Swap colours</button></div>';
  ['c','a'].forEach(function(k){
    $('cp_'+k).oninput=function(){S[k]=this.value;paint()};
    $('hx_'+k).oninput=function(){var h=hex6(this.value);if(h){S[k]=h;paint()}}});
  b.querySelectorAll('.dot').forEach(function(d){d.onclick=function(){S[d.dataset.k]=d.dataset.v;paint(true)}});
  b.querySelectorAll('.pair').forEach(function(d){d.onclick=function(){var p=PAIRS[+d.dataset.i];S.c=p[0];S.a=p[1];paint(true)}});
  $('swap').onclick=function(){var t=S.c;S.c=S.a;S.a=t;paint(true)}
}
function paintBannerBox(){
  var b=$('bbox');
  b.innerHTML=(S.b?'<div class=thumb style="background-image:url('+esc(S.b)+')"></div><div class=row style="margin-top:10px"><button class="ghost sm" id=rep>Replace</button><button class="ghost sm" id=rem>Remove</button></div>':'<div class=drop id=dz>Drop an image here or click to choose</div>')
  +'<input type=file id=fl accept="image/png,image/jpeg,image/gif,image/webp" hidden>'
  +'<details><summary>Use a link instead</summary><div class=row style="margin-top:8px"><input id=lk class=grow placeholder="https://cdn.discordapp.com/..." value="'+esc(S.b)+'"></div><small>Links from cdn.discordapp.com, media.discordapp.net, i.imgur.com or i.ibb.co. Discord links expire, so uploading is safer.</small></details>';
  var fl=$('fl'),pick=function(){fl.click()};
  if($('dz')){$('dz').onclick=pick;$('dz').ondragover=function(e){e.preventDefault();this.classList.add('over')};$('dz').ondragleave=function(){this.classList.remove('over')};$('dz').ondrop=function(e){e.preventDefault();this.classList.remove('over');if(e.dataTransfer.files[0])up(e.dataTransfer.files[0])}}
  if($('rep'))$('rep').onclick=pick;if($('rem'))$('rem').onclick=function(){S.b='';paint(true)};
  fl.onchange=function(){if(fl.files[0])up(fl.files[0])};$('lk').onchange=function(){S.b=this.value.trim();paint(true)}
}
function paint(full){
  var pc=$('pc'),pb=$('pb');if(!pc)return;
  pc.style.setProperty('--p',S.on?S.c:'#2a2a30');pc.style.setProperty('--a',S.on?S.a:'#2a2a30');
  pb.style.backgroundImage=S.b?'url('+S.b+')':'none';pb.style.backgroundColor=S.on?S.c:'#3a3a42';
  var ae=document.activeElement;
  if(full||!ae||(ae.type!=='color'&&ae.type!=='text')){paintColourBox();paintBannerBox()}
  else['c','a'].forEach(function(k){if($('sw_'+k))$('sw_'+k).style.background=S[k];if($('cp_'+k)&&ae!==$('cp_'+k))$('cp_'+k).value=S[k];if($('hx_'+k)&&ae!==$('hx_'+k))$('hx_'+k).value=S[k].slice(1)});
  syncBar()
}
function up(file){
  if(file.size>2097152){toast('That image is over 2 MB','err');return}
  fileB64(file).then(function(d){return J('/me/banner','POST',{data:d})}).then(function(x){S.b=x.profile.banner;var o=JSON.parse(S.orig);o[2]=S.b;S.orig=JSON.stringify(o);paint(true);toast('Banner uploaded','ok')}).catch(function(e){toast(e.message,'err')})
}
$('save').onclick=function(){
  var body=S.on?{color:S.c,accent:S.a,banner:S.b}:{banner:S.b};$('save').disabled=true;
  fetch('/me/profile',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json().then(function(x){return{ok:r.ok,x:x}})})
  .then(function(o){$('save').disabled=false;if(o.ok){S.orig=snap();syncBar();toast('Saved. Others see it within a few minutes.','ok')}else toast(o.x.error||'Could not save','err')})
  .catch(function(){$('save').disabled=false;toast('Could not reach the server','err')})
};
$('reset').onclick=function(){var p=(U.profile||{});S.on=!!p.color;S.c=hex6(p.color)||'#6366f1';S.a=hex6(p.accent)||hex6(p.color)||'#a855f7';S.b=p.banner||'';S.orig=snap();render();toast('Changes discarded')};
document.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&e.key==='s'&&TAB==='profile'){e.preventDefault();if(!$('save').disabled&&dirty())$('save').click()}});
window.addEventListener('beforeunload',function(e){if(dirty()){e.preventDefault();e.returnValue=''}});

(async function(){
  try{
    var pr=await fetch('/me/profile');if(pr.status===401)return login('Log in with Discord to see your badges and style your profile.');
    U=await pr.json();var p=U.profile||{};S.on=!!p.color;S.c=hex6(p.color)||'#6366f1';S.a=hex6(p.accent)||hex6(p.color)||'#a855f7';S.b=p.banner||'';S.orig=snap();
    ACC=await J('/me/account');
    var h=location.hash.slice(1);if(h==='profile'||h==='badges'||(h==='slots'&&ACC.whitelisted))TAB=h;
    render()
  }catch(e){login('Could not reach the server.')}
})();
</script></body></html>
`);

server.listen(PORT, () => console.log(`Shutcord API on ${PUBLIC_URL} (port ${PORT}). Admin: ${PUBLIC_URL}/admin`));
