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

import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { Devs } from "@utils/constants";
import { createSheet } from "@utils/sheet";
import definePlugin from "@utils/types";
import { ChannelStore, Constants, EmojiStore, RestAPI } from "@webpack/common";

// A channel's emoji lives at the very start of its topic, as Discord's own emoji markup: <:name:id>.
// Shutcord shows it in place of the # in the channel list. Everyone else just sees the emoji in the topic.
const MARKER = /^\s*<(a?):(\w+):(\d{15,25})>\s*/;

const sheet = createSheet("sc-channel-emoji");
let observer: MutationObserver | undefined;
let frame = 0;

function parse(topic?: string | null) {
    const m = topic?.match(MARKER);
    return m ? { animated: !!m[1], name: m[2], id: m[3], rest: (topic ?? "").slice(m[0].length) } : null;
}

function url(id: string, animated: boolean) {
    return `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=48&quality=lossless`;
}

function render() {
    frame = 0;
    document.querySelectorAll<HTMLElement>('[data-list-item-id^="channels___"]').forEach(row => {
        const channelId = row.dataset.listItemId!.split("___")[1];
        const e = parse(ChannelStore.getChannel(channelId)?.topic);
        const existing = row.querySelector<HTMLImageElement>("img.sc-chemoji");

        if (!e) {
            if (existing) {
                existing.previousElementSibling?.removeAttribute("data-sc-ch");
                existing.remove();
            }
            return;
        }

        const src = url(e.id, e.animated);
        if (existing) {
            if (existing.src !== src) existing.src = src;
            return;
        }

        const icon = row.querySelector<SVGElement>('[class*="icon_"] svg, svg');
        if (!icon) return;
        const img = document.createElement("img");
        img.className = "sc-chemoji";
        img.src = src;
        img.alt = e.name;
        img.draggable = false;
        icon.after(img);
        icon.setAttribute("data-sc-ch", "");
    });
}

function schedule() {
    frame ||= requestAnimationFrame(render);
}

function findEmoji(input: string) {
    const raw = input.trim();
    const markup = raw.match(/<(a?):(\w+):(\d{15,25})>/);
    if (markup) return `<${markup[1]}:${markup[2]}:${markup[3]}>`;

    const name = raw.replace(/^:|:$/g, "").toLowerCase();
    for (const guild of Object.values(EmojiStore.getGuilds())) {
        const hit = guild.emojis?.find((e: any) => e.name?.toLowerCase() === name);
        if (hit) return `<${hit.animated ? "a" : ""}:${hit.name}:${hit.id}>`;
    }
    return null;
}

export default definePlugin({
    name: "ShutcordChannelEmoji",
    description: "Put a server emoji on a channel: /channelemoji :name: puts it in front of the channel's topic and Shutcord shows it instead of the # in the channel list. Needs Manage Channels. Non-Shutcord users only see the emoji at the start of the topic",
    tags: ["Appearance", "Servers"],
    authors: [Devs.Shutcord],

    flux: {
        CHANNEL_UPDATE: schedule,
        GUILD_CREATE: schedule,
        CHANNEL_SELECT: schedule
    },

    commands: [
        {
            name: "channelemoji",
            description: "Set a server emoji on this channel, shown in the channel list for Shutcord users. Use none to remove it",
            inputType: ApplicationCommandInputType.BUILT_IN,
            options: [
                { name: "emoji", description: "An emoji name like :blobcat:, pasted emoji, or none", type: ApplicationCommandOptionType.STRING, required: true }
            ],
            async execute(args, ctx) {
                const input = findOption<string>(args, "emoji", "");
                const channel = ChannelStore.getChannel(ctx.channel.id);
                const current = parse(channel?.topic);
                const rest = current ? current.rest : channel?.topic ?? "";

                let topic: string;
                if (/^(none|remove|off)$/i.test(input.trim())) {
                    topic = rest;
                } else {
                    const markup = findEmoji(input);
                    if (!markup) return void sendBotMessage(ctx.channel.id, { content: `I could not find an emoji called ${input}. Use one from a server you are in, or paste it.` });
                    topic = rest ? `${markup} ${rest}` : markup;
                }

                try {
                    await RestAPI.patch({ url: Constants.Endpoints.CHANNEL(ctx.channel.id), body: { topic } });
                    sendBotMessage(ctx.channel.id, { content: "Done. Shutcord users will see it in the channel list." });
                } catch {
                    sendBotMessage(ctx.channel.id, { content: "Discord refused that. You need the Manage Channels permission here." });
                }
            }
        }
    ],

    start() {
        sheet.set('svg[data-sc-ch] { display: none !important; } img.sc-chemoji { width: 18px; height: 18px; margin: 0 6px 0 0; flex: none; object-fit: contain; vertical-align: middle; }');
        observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true });
        schedule();
    },

    stop() {
        observer?.disconnect();
        observer = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        document.querySelectorAll("img.sc-chemoji").forEach(i => {
            i.previousElementSibling?.removeAttribute("data-sc-ch");
            i.remove();
        });
        sheet.clear();
    }
});
