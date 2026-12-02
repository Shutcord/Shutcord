/*
 * Shutcord, a modification for Discord's desktop app
 * Copyright (c) 2026 Shutcord and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { createSheet } from "@utils/sheet";
import definePlugin from "@utils/types";
import { ChannelStore, Constants, EmojiStore, GuildChannelStore, Menu, Modal, openModal, PermissionsBits, PermissionStore, React, RestAPI, TextInput, useEffect, useMemo, useRef, useState } from "@webpack/common";

// What is stored: a display name for the channel, with server emojis inline as Discord's own markup:  «🔫 | general»
//  - channels with a topic (text, announcement, forum): at the start of the channel's own topic
//  - channels without one (voice, stage): as ‹channelId:«...»› at the start of the server's default text channel's topic
// Shutcord shows that display name in the channel list. Everyone else sees the plain channel name
// (the characters Discord allows from it) and the markup at the start of a topic.
const TOPIC_TYPES = [0, 5, 15, 16];
const EMOJI = /<(a?):(\w+):(\d{15,25})>/g;
const OWN = /^\s*(<a?:\w+:\d{15,25}>)?\s*(?:«([^»\n]{0,300})»)?\s*/;
const REG = /^\s*‹(\d{15,25}):(<a?:\w+:\d{15,25}>)?\s*(?:«([^»\n]{0,300})»)?›\s*/;

interface Topic { own: string; reg: Map<string, string>; rest: string; }
type Token = string | { id: string; name: string; animated: boolean; };

const sheet = createSheet("sc-channel-emoji");
let observer: MutationObserver | undefined;
let poll: ReturnType<typeof setInterval> | undefined;
let frame = 0;

const join = (emoji: string | undefined, label: string | undefined) => `${emoji ?? ""}${emoji && label ? " " : ""}${label ?? ""}`;

function parseTopic(topic?: string | null): Topic {
    const text = topic ?? "";
    const m = text.match(OWN)!;
    let pos = m[0].length;
    const reg = new Map<string, string>();
    for (;;) {
        const r = text.slice(pos).match(REG);
        if (!r) break;
        reg.set(r[1], join(r[2], r[3]));
        pos += r[0].length;
    }
    return { own: join(m[1], m[2]), reg, rest: text.slice(pos) };
}

const clean = (s: string) => s.replace(/[«»‹›\n]/g, "");

function buildTopic(t: Topic) {
    const parts: string[] = [];
    if (t.own) parts.push(`«${clean(t.own)}»`);
    for (const [id, text] of t.reg) if (text) parts.push(`‹${id}:«${clean(text)}»›`);
    if (t.rest) parts.push(t.rest);
    return parts.join(" ");
}

function registryChannel(guildId: string) {
    const c = GuildChannelStore.getDefaultChannel(guildId);
    return c && TOPIC_TYPES.includes(c.type) ? c : null;
}

function textFor(channel: any): string {
    if (!channel) return "";
    if (TOPIC_TYPES.includes(channel.type)) return parseTopic(channel.topic).own;
    const reg = channel.guild_id ? registryChannel(channel.guild_id) : null;
    return reg ? parseTopic(reg.topic).reg.get(channel.id) ?? "" : "";
}

const cdn = (id: string, animated: boolean) => `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;

function toTokens(text: string): Token[] {
    const out: Token[] = [];
    let last = 0;
    for (const m of text.matchAll(EMOJI)) {
        out.push(...[...text.slice(last, m.index)]);
        out.push({ animated: !!m[1], name: m[2], id: m[3] });
        last = m.index! + m[0].length;
    }
    out.push(...[...text.slice(last)]);
    return out;
}

const toText = (tokens: Token[]) => tokens.map(t => typeof t === "string" ? t : `<${t.animated ? "a" : ""}:${t.name}:${t.id}>`).join("");

// what Discord will accept as the real channel name
function realName(tokens: Token[], channel: any) {
    const raw = tokens.filter((t): t is string => typeof t === "string").join("").replace(/[<>@#:]/g, "");
    if (channel.type === 2 || channel.type === 13) return raw.replace(/\s+/g, " ").trim().slice(0, 100);
    return raw.toLowerCase().trim().replace(/\s+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
}

function clear(row: Element) {
    row.querySelectorAll("span.sc-chname").forEach(i => i.remove());
    row.querySelectorAll("[data-sc-ch]").forEach(i => i.removeAttribute("data-sc-ch"));
}

function fill(el: HTMLElement, tokens: Token[]) {
    let buffer = "";
    const flush = () => { if (buffer) { el.append(document.createTextNode(buffer)); buffer = ""; } };
    for (const t of tokens) {
        if (typeof t === "string") { buffer += t; continue; }
        flush();
        const img = document.createElement("img");
        img.className = "sc-chemoji";
        img.src = cdn(t.id, t.animated);
        img.alt = t.name;
        img.draggable = false;
        el.append(img);
    }
    flush();
}

function render() {
    frame = 0;
    document.querySelectorAll<HTMLElement>('[data-list-item-id^="channels___"]').forEach(row => {
        const channelId = row.dataset.listItemId!.split("___")[1];
        const channel = ChannelStore.getChannel(channelId);
        const text = textFor(channel);

        if (!text) {
            if (row.dataset.scKey != null) { clear(row); delete row.dataset.scKey; }
            return;
        }

        const key = `${text}|${channel?.name}`;
        if (row.dataset.scKey === key && row.querySelector("span.sc-chname")) return;

        clear(row);
        const name = row.querySelector<HTMLElement>('[class*="name_"]');
        if (!name) return;

        let tokens = toTokens(text);
        if (!tokens.some(t => typeof t === "string" && t.trim())) tokens = [...tokens, " ", ...[...(channel?.name ?? "")]];

        const span = document.createElement("span");
        span.className = "sc-chname " + name.className;
        fill(span, tokens);
        name.setAttribute("data-sc-ch", "");
        name.after(span);
        row.dataset.scKey = key;
    });
}

function schedule() {
    frame ||= requestAnimationFrame(render);
}

// the stores can still hold the old topic when the event arrives, so look again a moment later
function later() {
    schedule();
    setTimeout(schedule, 200);
    setTimeout(schedule, 1200);
}

function allEmojis() {
    const out: { id: string; name: string; animated: boolean; }[] = [];
    for (const g of Object.values(EmojiStore.getGuilds())) {
        for (const e of (g as any).emojis ?? []) out.push({ id: e.id, name: e.name, animated: !!e.animated });
    }
    return out;
}

const patch = (id: string, body: Record<string, unknown>) =>
    RestAPI.patch({ url: Constants.Endpoints.CHANNEL(id), body });

async function save(channel: any, text: string, newName: string) {
    const rename = newName && newName !== channel.name;

    if (TOPIC_TYPES.includes(channel.type)) {
        const t = parseTopic(channel.topic);
        t.own = text;
        const topic = buildTopic(t);
        if (topic.length > 1024) throw new Error("That does not fit in the channel topic (1024 characters).");
        const body: Record<string, unknown> = { topic };
        if (rename) body.name = newName;
        await patch(channel.id, body);
        return;
    }

    const reg = channel.guild_id ? registryChannel(channel.guild_id) : null;
    if (!reg) throw new Error("This server needs a text channel to keep the display name in.");
    const t = parseTopic(reg.topic);
    if (text) t.reg.set(channel.id, text); else t.reg.delete(channel.id);
    const topic = buildTopic(t);
    if (topic.length > 1024) throw new Error("There is no room left in the server's topic note for this.");
    await patch(reg.id, { topic });
    if (rename) await patch(channel.id, { name: newName });
}

function Composer({ channelId, close }: { channelId: string; close: () => void; }) {
    const channel = ChannelStore.getChannel(channelId);
    const existing = textFor(channel);
    const isVoice = channel?.type === 2 || channel?.type === 13;

    const [tokens, setTokens] = useState<Token[]>(() => toTokens(existing || (channel?.name ?? "")));
    const [caret, setCaret] = useState(tokens.length);
    const [drag, setDrag] = useState<number | null>(null);
    const [query, setQuery] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => { box.current?.focus(); }, []);

    const emojis = useMemo(allEmojis, []);
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase().replace(/:/g, "");
        return emojis.filter(e => !q || e.name.toLowerCase().includes(q)).slice(0, 240);
    }, [emojis, query]);

    const insert = (items: Token[]) => {
        setTokens(t => [...t.slice(0, caret), ...items, ...t.slice(caret)]);
        setCaret(c => c + items.length);
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "Backspace") {
            if (caret > 0) { setTokens(t => [...t.slice(0, caret - 1), ...t.slice(caret)]); setCaret(caret - 1); }
        } else if (e.key === "Delete") {
            setTokens(t => [...t.slice(0, caret), ...t.slice(caret + 1)]);
        } else if (e.key === "ArrowLeft") setCaret(Math.max(0, caret - 1));
        else if (e.key === "ArrowRight") setCaret(Math.min(tokens.length, caret + 1));
        else if (e.key === "Home") setCaret(0);
        else if (e.key === "End") setCaret(tokens.length);
        else if (e.key.length === 1) insert([e.key]);
        else return;
        e.preventDefault();
    };

    const onPaste = (e: React.ClipboardEvent) => {
        const text = e.clipboardData.getData("text").replace(/\n/g, " ");
        if (text) { insert([...text]); e.preventDefault(); }
    };

    const move = (from: number, to: number) => {
        setTokens(t => {
            const copy = [...t];
            const [item] = copy.splice(from, 1);
            copy.splice(to > from ? to - 1 : to, 0, item);
            return copy;
        });
        setCaret(to > from ? to : to + 1);
    };

    const slot = (i: number, e: React.MouseEvent | React.DragEvent) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        return e.clientX < r.left + r.width / 2 ? i : i + 1;
    };

    const name = realName(tokens, channel);
    const hasEmoji = tokens.some(t => typeof t !== "string");

    const apply = async (reset: boolean) => {
        setBusy(true);
        setError("");
        try {
            const text = reset || (!hasEmoji && name === channel.name && toText(tokens) === channel.name) ? "" : toText(tokens);
            await save(channel, text, reset ? "" : name || channel.name);
            close();
        } catch (e: any) {
            setError(e?.body?.message ?? e?.message ?? "That did not work. You need the Manage Channels permission here.");
            setBusy(false);
        }
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "8px 0 16px" }}>
            <Paragraph>
                Type the name the way you want it. Click an emoji below to add it, drag emojis to move them, and click between letters to place the cursor. Shutcord users see it exactly like this.
            </Paragraph>

            <div
                ref={box}
                className="sc-composer"
                tabIndex={0}
                onKeyDown={onKeyDown}
                onPaste={onPaste}
                onClick={e => { if (e.target === e.currentTarget) setCaret(tokens.length); }}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); if (drag != null) move(drag, tokens.length); setDrag(null); }}
            >
                <span className="sc-composer-icon">{isVoice ? "♪" : "#"}</span>
                {tokens.map((t, i) => (
                    <React.Fragment key={i}>
                        {caret === i && <span className="sc-caret" />}
                        {typeof t === "string"
                            ? <span className="sc-tok" onMouseDown={e => { e.preventDefault(); setCaret(slot(i, e)); box.current?.focus(); }}>{t === " " ? " " : t}</span>
                            : <img
                                className="sc-tok sc-chemoji"
                                src={cdn(t.id, t.animated)}
                                alt={t.name}
                                draggable
                                onMouseDown={e => { e.preventDefault(); setCaret(slot(i, e)); box.current?.focus(); }}
                                onDoubleClick={() => { setTokens(x => x.filter((_, j) => j !== i)); setCaret(c => Math.min(c, tokens.length - 1)); }}
                                onDragStart={() => setDrag(i)}
                                onDragEnd={() => setDrag(null)}
                                onDragOver={e => e.preventDefault()}
                                onDrop={e => { e.preventDefault(); e.stopPropagation(); if (drag != null) move(drag, slot(i, e)); setDrag(null); }}
                            />}
                    </React.Fragment>
                ))}
                {caret === tokens.length && <span className="sc-caret" />}
            </div>

            <Paragraph style={{ opacity: 0.7 }}>
                Everyone else sees: #{name || channel?.name}. Spaces, capitals and emojis only show for Shutcord users.
            </Paragraph>

            <TextInput placeholder="Search your server emojis" value={query} onChange={setQuery} />

            <div className="sc-chemoji-grid">
                {shown.length ? shown.map(e => (
                    <button
                        key={e.id}
                        type="button"
                        title={`:${e.name}:`}
                        className="sc-chemoji-cell"
                        onClick={() => { insert([{ id: e.id, name: e.name, animated: e.animated }]); box.current?.focus(); }}
                    >
                        <img src={cdn(e.id, e.animated)} alt={e.name} draggable={false} />
                    </button>
                )) : <Paragraph>No emojis found.</Paragraph>}
            </div>

            {error && <Paragraph style={{ color: "var(--text-danger)" }}>{error}</Paragraph>}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {existing && <Button variant="dangerSecondary" disabled={busy} onClick={() => apply(true)}>Reset</Button>}
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button disabled={busy || !tokens.length} onClick={() => apply(false)}>Save</Button>
            </div>
        </div>
    );
}

function openPicker(channelId: string) {
    openModal(props => (
        <ErrorBoundary>
            <Modal {...props} size="md" title="Channel name">
                <Composer channelId={channelId} close={() => props.onClose?.()} />
            </Modal>
        </ErrorBoundary>
    ));
}

export default definePlugin({
    name: "ShutcordChannelEmoji",
    description: "Style a channel's name with server emojis, spaces and symbols. Right-click a channel and choose Channel emoji. Shutcord users see the styled name, everyone else sees the plain channel name. Needs Manage Channels",
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],
    required: true,

    flux: {
        CHANNEL_UPDATE: later,
        GUILD_CREATE: later,
        CHANNEL_SELECT: later,
        CONNECTION_OPEN: later
    },

    contextMenus: {
        "channel-context"(children, props: any) {
            const channel = props?.channel;
            if (!channel?.guild_id || channel.type === 4) return;
            if (!PermissionStore.can(PermissionsBits.MANAGE_CHANNELS, channel)) return;
            children.push(
                <Menu.MenuItem
                    id="shutcord-channel-emoji"
                    label="Channel emoji"
                    action={() => openPicker(channel.id)}
                />
            );
        }
    },

    start() {
        sheet.set(`
[data-sc-ch] { display: none !important; }
span.sc-chname { display: inline-flex; align-items: center; min-width: 0; overflow: hidden; white-space: pre; text-overflow: ellipsis; }
img.sc-chemoji { width: 16px; height: 16px; margin: 0 2px; flex: none; object-fit: contain; vertical-align: middle; }
.sc-composer { display: flex; align-items: center; flex-wrap: wrap; min-height: 40px; padding: 6px 10px; border-radius: 8px; background: var(--background-mod-subtle); border: 1px solid var(--border-subtle, transparent); cursor: text; outline: none; white-space: pre; }
.sc-composer:focus { border-color: var(--text-default); }
.sc-composer-icon { margin-right: 8px; opacity: .6; font-size: 20px; }
.sc-composer .sc-tok { user-select: none; font-size: 16px; }
.sc-composer img.sc-chemoji { width: 22px; height: 22px; cursor: grab; }
.sc-caret { width: 2px; height: 20px; margin: 0 -1px; background: var(--text-default); animation: sc-blink 1s steps(1) infinite; }
@keyframes sc-blink { 50% { opacity: 0; } }
.sc-chemoji-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 6px; max-height: 200px; overflow-y: auto; padding: 4px; }
.sc-chemoji-cell { display: flex; align-items: center; justify-content: center; height: 40px; border: 1px solid transparent; border-radius: 8px; background: var(--background-mod-subtle); cursor: pointer; padding: 0; }
.sc-chemoji-cell:hover { background: var(--background-mod-normal); }
.sc-chemoji-cell img { width: 28px; height: 28px; object-fit: contain; }
`);
        observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true });
        poll = setInterval(schedule, 2500);
        schedule();
    },

    stop() {
        observer?.disconnect();
        observer = undefined;
        clearInterval(poll);
        poll = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        document.querySelectorAll('[data-list-item-id^="channels___"]').forEach(row => { clear(row); delete (row as HTMLElement).dataset.scKey; });
        sheet.clear();
    }
});
