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
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { createSheet } from "@utils/sheet";
import definePlugin from "@utils/types";
import { ChannelStore, Constants, EmojiStore, GuildChannelStore, Menu, Modal, openModal, PermissionsBits, PermissionStore, React, RestAPI, TextInput, useMemo, useState } from "@webpack/common";

// Where it is stored:
//  - channels that have a topic (text, announcement, forum): at the start of the channel's own topic as <:name:id> «label»
//  - channels without one (voice, stage): as an entry ‹channelId:<:name:id> «label»› at the start of the server's default text channel's topic
// Shutcord shows the emoji in front of the channel name and the label as a small tag after it.
// Everyone else just sees that text at the start of a topic.
const TOPIC_TYPES = [0, 5, 15, 16];
const OWN = /^\s*(?:<(a?):(\w+):(\d{15,25})>)?\s*(?:«([^»\n]{0,100})»)?\s*/;
const REG = /^\s*‹(\d{15,25}):(?:<(a?):(\w+):(\d{15,25})>)?\s*(?:«([^»\n]{0,100})»)?›\s*/;

interface Entry { emoji: { animated: boolean; name: string; id: string; } | null; label: string; }
interface Topic { own: Entry | null; reg: Map<string, Entry>; rest: string; }

const sheet = createSheet("sc-channel-emoji");
let observer: MutationObserver | undefined;
let frame = 0;

const entryOf = (a: string, name: string, id: string, label?: string): Entry => ({
    emoji: id ? { animated: !!a, name, id } : null,
    label: label ?? ""
});

function parseTopic(topic?: string | null): Topic {
    const text = topic ?? "";
    const m = text.match(OWN)!;
    const own = m[0].trim() ? entryOf(m[1], m[2], m[3], m[4]) : null;
    let pos = m[0].length;
    const reg = new Map<string, Entry>();
    for (;;) {
        const r = text.slice(pos).match(REG);
        if (!r) break;
        reg.set(r[1], entryOf(r[2], r[3], r[4], r[5]));
        pos += r[0].length;
    }
    return { own, reg, rest: text.slice(pos) };
}

const marker = (e: Entry) => [
    e.emoji ? `<${e.emoji.animated ? "a" : ""}:${e.emoji.name}:${e.emoji.id}>` : "",
    e.label ? `«${e.label.replace(/[«»‹›\n]/g, "")}»` : ""
].filter(Boolean).join(" ");

function buildTopic(t: Topic) {
    const parts: string[] = [];
    if (t.own && (t.own.emoji || t.own.label)) parts.push(marker(t.own));
    for (const [id, e] of t.reg) if (e.emoji || e.label) parts.push(`‹${id}:${marker(e)}›`);
    if (t.rest) parts.push(t.rest);
    return parts.join(" ");
}

function registryChannel(guildId: string) {
    const c = GuildChannelStore.getDefaultChannel(guildId);
    return c && TOPIC_TYPES.includes(c.type) ? c : null;
}

function entryFor(channel: any): Entry | null {
    if (!channel) return null;
    if (TOPIC_TYPES.includes(channel.type)) return parseTopic(channel.topic).own;
    const reg = channel.guild_id ? registryChannel(channel.guild_id) : null;
    return reg ? parseTopic(reg.topic).reg.get(channel.id) ?? null : null;
}

const cdn = (id: string, animated: boolean) => `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;

function clean(row: Element) {
    row.querySelectorAll("img.sc-chemoji, span.sc-chlabel").forEach(i => i.remove());
}

function render() {
    frame = 0;
    document.querySelectorAll<HTMLElement>('[data-list-item-id^="channels___"]').forEach(row => {
        const channelId = row.dataset.listItemId!.split("___")[1];
        const e = entryFor(ChannelStore.getChannel(channelId));
        const key = e && (e.emoji || e.label) ? `${e.emoji?.id ?? ""}|${e.label}` : "";

        if (!key) {
            if (row.dataset.scKey) { clean(row); delete row.dataset.scKey; }
            return;
        }
        if (row.dataset.scKey === key && row.querySelector("img.sc-chemoji, span.sc-chlabel")) return;

        const name = row.querySelector<HTMLElement>('[class*="name_"]');
        if (!name) return;
        clean(row);
        row.dataset.scKey = key;

        if (e!.emoji) {
            const img = document.createElement("img");
            img.className = "sc-chemoji";
            img.src = cdn(e!.emoji.id, e!.emoji.animated);
            img.alt = e!.emoji.name;
            img.draggable = false;
            name.before(img);
        }
        if (e!.label) {
            const tag = document.createElement("span");
            tag.className = "sc-chlabel";
            tag.textContent = e!.label;
            name.after(tag);
        }
    });
}

function schedule() {
    frame ||= requestAnimationFrame(render);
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

async function saveEntry(channel: any, entry: Entry | null, newName: string) {
    if (TOPIC_TYPES.includes(channel.type)) {
        const t = parseTopic(channel.topic);
        t.own = entry;
        const topic = buildTopic(t);
        if (topic.length > 1024) throw new Error("That does not fit in the channel topic (1024 characters).");
        const body: Record<string, unknown> = { topic };
        if (newName && newName !== channel.name) body.name = newName;
        await patch(channel.id, body);
        return;
    }

    const reg = channel.guild_id ? registryChannel(channel.guild_id) : null;
    if (!reg) throw new Error("This server needs a text channel to keep the emoji in.");
    const t = parseTopic(reg.topic);
    if (entry && (entry.emoji || entry.label)) t.reg.set(channel.id, entry); else t.reg.delete(channel.id);
    const topic = buildTopic(t);
    if (topic.length > 1024) throw new Error("There is no room left in the server's topic note for this.");
    await patch(reg.id, { topic });
    if (newName && newName !== channel.name) await patch(channel.id, { name: newName });
}

function EmojiPicker({ channelId, close }: { channelId: string; close: () => void; }) {
    const channel = ChannelStore.getChannel(channelId);
    const current = entryFor(channel);

    const [query, setQuery] = useState("");
    const [picked, setPicked] = useState<string | null>(current?.emoji?.id ?? null);
    const [label, setLabel] = useState(current?.label ?? "");
    const [name, setName] = useState<string>(channel?.name ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const emojis = useMemo(allEmojis, []);
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase().replace(/:/g, "");
        return emojis.filter(e => !q || e.name.toLowerCase().includes(q)).slice(0, 240);
    }, [emojis, query]);
    const chosen = emojis.find(e => e.id === picked) ?? (current?.emoji && current.emoji.id === picked ? current.emoji : undefined);

    const apply = async (remove: boolean) => {
        setBusy(true);
        setError("");
        try {
            const entry: Entry | null = remove ? null : {
                emoji: chosen ? { animated: !!chosen.animated, name: chosen.name, id: chosen.id } : null,
                label: label.trim()
            };
            await saveEntry(channel, entry, remove ? "" : name.trim());
            close();
        } catch (e: any) {
            setError(e?.body?.message ?? e?.message ?? "That did not work. You need the Manage Channels permission here.");
            setBusy(false);
        }
    };

    const changed = !!chosen || !!label.trim() || (name.trim() && name.trim() !== channel?.name);

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "8px 0 16px" }}>
            <Paragraph>
                Give #{channel?.name} an emoji and a label. Every Shutcord user sees the emoji in front of the name and the label as a tag after it. Everyone else only sees them in a topic.
            </Paragraph>

            <TextInput placeholder="Search your server emojis" value={query} onChange={setQuery} />

            <div className="sc-chemoji-grid">
                {shown.length ? shown.map(e => (
                    <button
                        key={e.id}
                        type="button"
                        title={`:${e.name}:`}
                        className={"sc-chemoji-cell" + (e.id === picked ? " sc-selected" : "")}
                        onClick={() => setPicked(e.id === picked ? null : e.id)}
                    >
                        <img src={cdn(e.id, e.animated)} alt={e.name} draggable={false} />
                    </button>
                )) : <Paragraph>No emojis found.</Paragraph>}
            </div>

            <div>
                <Heading tag="h4">Label</Heading>
                <Paragraph style={{ margin: "4px 0 8px" }}>A short tag shown after the channel name, for Shutcord users. Optional.</Paragraph>
                <TextInput placeholder="Label" maxLength={100} value={label} onChange={setLabel} />
            </div>

            <div>
                <Heading tag="h4">Channel name</Heading>
                <Paragraph style={{ margin: "4px 0 8px" }}>Change this to rename the channel for everyone.</Paragraph>
                <TextInput maxLength={100} value={name} onChange={setName} />
            </div>

            {error && <Paragraph style={{ color: "var(--text-danger)" }}>{error}</Paragraph>}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {current && <Button variant="dangerSecondary" disabled={busy} onClick={() => apply(true)}>Remove</Button>}
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button disabled={busy || !changed} onClick={() => apply(false)}>Save</Button>
            </div>
        </div>
    );
}

function openPicker(channelId: string) {
    openModal(props => (
        <ErrorBoundary>
            <Modal {...props} size="md" title="Channel emoji and label">
                <EmojiPicker channelId={channelId} close={() => props.onClose?.()} />
            </Modal>
        </ErrorBoundary>
    ));
}

export default definePlugin({
    name: "ShutcordChannelEmoji",
    description: "Give a channel a server emoji and a text label, and rename it. Right-click a channel and choose Channel emoji. Every Shutcord user sees the emoji in front of the name and the label as a tag after it. Needs Manage Channels",
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],
    required: true,

    flux: {
        CHANNEL_UPDATE: schedule,
        GUILD_CREATE: schedule,
        CHANNEL_SELECT: schedule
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
img.sc-chemoji { width: 16px; height: 16px; margin-right: 5px; flex: none; object-fit: contain; vertical-align: middle; }
span.sc-chlabel { flex: none; margin-left: 6px; padding: 0 6px; border-radius: 6px; font-size: 10px; line-height: 16px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--text-muted); background: var(--background-mod-normal); }
.sc-chemoji-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 6px; max-height: 200px; overflow-y: auto; padding: 4px; }
.sc-chemoji-cell { display: flex; align-items: center; justify-content: center; height: 40px; border: 1px solid transparent; border-radius: 8px; background: var(--background-mod-subtle); cursor: pointer; padding: 0; }
.sc-chemoji-cell:hover { background: var(--background-mod-normal); }
.sc-chemoji-cell.sc-selected { border-color: var(--text-default); }
.sc-chemoji-cell img { width: 28px; height: 28px; object-fit: contain; }
`);
        observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true });
        schedule();
    },

    stop() {
        observer?.disconnect();
        observer = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        document.querySelectorAll('[data-list-item-id^="channels___"]').forEach(clean);
        sheet.clear();
    }
});
