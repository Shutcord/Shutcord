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
import { ChannelStore, Constants, EmojiStore, Menu, Modal, openModal, PermissionsBits, PermissionStore, React, RestAPI, TextInput, useMemo, useState } from "@webpack/common";

// The emoji and the label live at the very start of the channel's topic: <:name:id> «label».
// The emoji is Discord's own markup. Shutcord shows the emoji instead of the # and the label instead of the channel name.
// Everyone else just sees that text at the start of the topic.
const MARKER = /^\s*(?:<(a?):(\w+):(\d{15,25})>)?\s*(?:«([^»\n]{1,100})»)?\s*/;

const sheet = createSheet("sc-channel-emoji");
let observer: MutationObserver | undefined;
let frame = 0;

interface Parsed { emoji: { animated: boolean; name: string; id: string; } | null; label: string; rest: string; }

function parse(topic?: string | null): Parsed | null {
    const m = topic?.match(MARKER);
    if (!m || !m[0].trim()) return null;
    return {
        emoji: m[3] ? { animated: !!m[1], name: m[2], id: m[3] } : null,
        label: m[4] ?? "",
        rest: (topic ?? "").slice(m[0].length)
    };
}

const cdn = (id: string, animated: boolean) => `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;

function clean(row: Element) {
    row.querySelectorAll("img.sc-chemoji, span.sc-chlabel").forEach(i => i.remove());
    row.querySelectorAll("[data-sc-ch]").forEach(i => i.removeAttribute("data-sc-ch"));
}

function render() {
    frame = 0;
    document.querySelectorAll<HTMLElement>('[data-list-item-id^="channels___"]').forEach(row => {
        const channelId = row.dataset.listItemId!.split("___")[1];
        const e = parse(ChannelStore.getChannel(channelId)?.topic);
        const key = e ? `${e.emoji?.id ?? ""}|${e.label}` : "";

        if (!e) {
            if (row.dataset.scKey) { clean(row); delete row.dataset.scKey; }
            return;
        }
        if (row.dataset.scKey === key && row.querySelector("img.sc-chemoji, span.sc-chlabel")) return;
        clean(row);
        row.dataset.scKey = key;

        if (e.emoji) {
            const icon = row.querySelector<SVGElement>("svg");
            if (icon) {
                const img = document.createElement("img");
                img.className = "sc-chemoji";
                img.src = cdn(e.emoji.id, e.emoji.animated);
                img.alt = e.emoji.name;
                img.draggable = false;
                icon.setAttribute("data-sc-ch", "");
                icon.after(img);
            }
        }

        if (e.label) {
            const name = row.querySelector<HTMLElement>('[class*="name_"]');
            if (name) {
                const span = document.createElement("span");
                span.className = "sc-chlabel " + name.className;
                span.textContent = e.label;
                name.setAttribute("data-sc-ch", "");
                name.after(span);
            }
        }
    });
}

function schedule() {
    frame ||= requestAnimationFrame(render);
}

function allEmojis() {
    const out: { id: string; name: string; animated: boolean; guild: string; }[] = [];
    for (const [guild, g] of Object.entries(EmojiStore.getGuilds())) {
        for (const e of (g as any).emojis ?? []) out.push({ id: e.id, name: e.name, animated: !!e.animated, guild });
    }
    return out;
}

async function save(channelId: string, topic: string) {
    await RestAPI.patch({ url: Constants.Endpoints.CHANNEL(channelId), body: { topic } });
}

function EmojiPicker({ channelId, close }: { channelId: string; close: () => void; }) {
    const channel = ChannelStore.getChannel(channelId);
    const current = parse(channel?.topic);
    const rest = current ? current.rest : channel?.topic ?? "";
    const channelName: string = channel?.name ?? "";

    const [query, setQuery] = useState("");
    const [picked, setPicked] = useState<string | null>(current?.emoji?.id ?? null);
    const [label, setLabel] = useState(current?.label ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const emojis = useMemo(allEmojis, []);
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase().replace(/:/g, "");
        return emojis.filter(e => !q || e.name.toLowerCase().includes(q)).slice(0, 240);
    }, [emojis, query]);
    const chosen = emojis.find(e => e.id === picked);

    const apply = async (remove: boolean) => {
        setBusy(true);
        setError("");
        try {
            const parts: string[] = [];
            if (!remove && chosen) parts.push(`<${chosen.animated ? "a" : ""}:${chosen.name}:${chosen.id}>`);
            if (!remove && label.trim()) parts.push(`«${label.trim().replace(/[«»\n]/g, "")}»`);
            const marker = parts.join(" ");
            await save(channelId, marker ? (rest ? `${marker} ${rest}` : marker) : rest);
            close();
        } catch {
            setError("Discord refused that. You need the Manage Channels permission here.");
            setBusy(false);
        }
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "8px 0 16px" }}>
            <Paragraph>
                Give #{channelName} an emoji and a label. Every Shutcord user sees them in the channel list. Everyone else only sees them at the start of the topic.
            </Paragraph>

            <TextInput placeholder="Search your server emojis" value={query} onChange={setQuery} />

            <div className="sc-chemoji-grid">
                {shown.length ? shown.map(e => (
                    <button
                        key={e.id}
                        type="button"
                        title={`:${e.name}:`}
                        className={"sc-chemoji-cell" + (e.id === picked ? " sc-selected" : "")}
                        onClick={() => setPicked(e.id)}
                    >
                        <img src={cdn(e.id, e.animated)} alt={e.name} draggable={false} />
                    </button>
                )) : <Paragraph>No emojis found.</Paragraph>}
            </div>

            <div>
                <Heading tag="h4">Label</Heading>
                <Paragraph style={{ margin: "4px 0 8px" }}>
                    Shown in the channel list instead of the name, for Shutcord users. The real channel name stays #{channelName}. Leave empty to keep the name.
                </Paragraph>
                <TextInput placeholder={channelName} maxLength={100} value={label} onChange={setLabel} />
            </div>

            {error && <Paragraph style={{ color: "var(--text-danger)" }}>{error}</Paragraph>}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {current && <Button variant="dangerSecondary" disabled={busy} onClick={() => apply(true)}>Remove</Button>}
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button disabled={busy || (!chosen && !label.trim())} onClick={() => apply(false)}>Save</Button>
            </div>
        </div>
    );
}

function openPicker(channelId: string) {
    const key = openModal(props => (
        <ErrorBoundary>
            <Modal {...props} size="md" title="Channel emoji and label">
                <EmojiPicker channelId={channelId} close={() => props.onClose?.()} />
            </Modal>
        </ErrorBoundary>
    ));
    void key;
}

export default definePlugin({
    name: "ShutcordChannelEmoji",
    description: "Give a channel a server emoji and a text label. Right-click a channel and choose Channel emoji. Every Shutcord user sees the emoji instead of the # and the label instead of the name. Needs Manage Channels",
    required: true,
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],

    flux: {
        CHANNEL_UPDATE: schedule,
        GUILD_CREATE: schedule,
        CHANNEL_SELECT: schedule
    },

    contextMenus: {
        "channel-context"(children, props: any) {
            const channel = props?.channel;
            if (!channel?.guild_id || channel.isCategory?.() || channel.type === 4) return;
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
img.sc-chemoji { width: 18px; height: 18px; margin-right: 6px; flex: none; object-fit: contain; vertical-align: middle; }
.sc-chemoji-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 6px; max-height: 240px; overflow-y: auto; padding: 4px; }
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
