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

// The emoji lives at the very start of the channel's topic as Discord's own emoji markup: <:name:id>.
// A zero-width space right after it means "show it after the channel name". Without it, it replaces the #.
// Everyone else just sees the emoji at the start of the topic.
const MARKER = /^\s*<(a?):(\w+):(\d{15,25})>(​)?\s*/;
const AFTER = "​";

const sheet = createSheet("sc-channel-emoji");
let observer: MutationObserver | undefined;
let frame = 0;

interface Parsed { animated: boolean; name: string; id: string; after: boolean; rest: string; }

function parse(topic?: string | null): Parsed | null {
    const m = topic?.match(MARKER);
    return m ? { animated: !!m[1], name: m[2], id: m[3], after: !!m[4], rest: (topic ?? "").slice(m[0].length) } : null;
}

const cdn = (id: string, animated: boolean) => `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;

function clean(row: Element) {
    row.querySelectorAll("img.sc-chemoji").forEach(i => i.remove());
    row.querySelectorAll("[data-sc-ch]").forEach(i => i.removeAttribute("data-sc-ch"));
}

function render() {
    frame = 0;
    document.querySelectorAll<HTMLElement>('[data-list-item-id^="channels___"]').forEach(row => {
        const channelId = row.dataset.listItemId!.split("___")[1];
        const e = parse(ChannelStore.getChannel(channelId)?.topic);
        const existing = row.querySelector<HTMLImageElement>("img.sc-chemoji");

        if (!e) {
            if (existing) clean(row);
            return;
        }

        const src = cdn(e.id, e.animated);
        const mode = e.after ? "after" : "icon";
        if (existing && existing.src === src && existing.dataset.mode === mode) return;
        if (existing) clean(row);

        const img = document.createElement("img");
        img.className = "sc-chemoji";
        img.src = src;
        img.alt = e.name;
        img.draggable = false;
        img.dataset.mode = mode;

        if (e.after) {
            const name = row.querySelector('[class*="name_"]');
            if (!name) return;
            img.style.marginLeft = "6px";
            name.after(img);
        } else {
            const icon = row.querySelector<SVGElement>("svg");
            if (!icon) return;
            icon.setAttribute("data-sc-ch", "");
            img.style.marginRight = "6px";
            icon.after(img);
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

    const [query, setQuery] = useState("");
    const [picked, setPicked] = useState<string | null>(current?.id ?? null);
    const [after, setAfter] = useState(current?.after ?? false);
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
            const marker = !remove && chosen ? `<${chosen.animated ? "a" : ""}:${chosen.name}:${chosen.id}>${after ? AFTER : ""}` : "";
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
                Pick a server emoji for #{channel?.name}. Shutcord users will see it in the channel list. Everyone else only sees it at the start of the topic.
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
                <Heading tag="h4">Where to put it</Heading>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <Button size="small" variant={after ? "secondary" : "primary"} onClick={() => setAfter(false)}>Instead of the #</Button>
                    <Button size="small" variant={after ? "primary" : "secondary"} onClick={() => setAfter(true)}>After the name</Button>
                </div>
            </div>

            {error && <Paragraph style={{ color: "var(--text-danger)" }}>{error}</Paragraph>}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                {current && <Button variant="dangerSecondary" disabled={busy} onClick={() => apply(true)}>Remove emoji</Button>}
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button disabled={busy || !chosen} onClick={() => apply(false)}>Save</Button>
            </div>
        </div>
    );
}

function openPicker(channelId: string) {
    const key = openModal(props => (
        <ErrorBoundary>
            <Modal {...props} size="md" title="Channel emoji">
                <EmojiPicker channelId={channelId} close={() => props.onClose?.()} />
            </Modal>
        </ErrorBoundary>
    ));
    void key;
}

export default definePlugin({
    name: "ShutcordChannelEmoji",
    description: "Put a server emoji on a channel. Right-click a channel, choose Channel emoji, pick the emoji and where it goes. Shutcord shows it in the channel list. Needs Manage Channels",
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
svg[data-sc-ch] { display: none !important; }
img.sc-chemoji { width: 18px; height: 18px; flex: none; object-fit: contain; vertical-align: middle; }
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
