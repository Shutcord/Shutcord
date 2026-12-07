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

import { isPluginEnabled, plugins as allPlugins } from "@api/PluginManager";
import ErrorBoundary from "@components/ErrorBoundary";
import { openPluginModal } from "@components/settings/tabs/plugins/PluginModal";
import { openSettingsPage } from "@plugins/commandPalette/commands/openSettings";
import { LOGO_IMAGE } from "@components/settings/tabs/shutcord/art";
import { IconProps } from "@utils/types";
import { React, useEffect, useMemo, useRef, useState } from "@webpack/common";
import type { ComponentType } from "react";

export interface WindowTab {
    key: string;
    group: string;
    title: string;
    Component: ComponentType<{}>;
    Icon?: ComponentType<IconProps>;
    /** a link to one of Discord's own pages instead of a page of this window */
    route?: string;
}

const Close = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
);

export function SettingsWindow({ tabs, initial, onClose, host }: {
    tabs: WindowTab[];
    initial: string;
    onClose(also: boolean): void;
    host: HTMLElement;
}) {
    const [key, setKey] = useState(initial);
    const find = useRef<HTMLInputElement>(null);

    const go = (k: string) => {
        setKey(k);
        try { localStorage.setItem("sc-sw-last", k); } catch { /* storage can be unavailable */ }
    };
    const [q, setQ] = useState("");
    const bodyRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const h = (e: Event) => go((e as CustomEvent).detail ?? tabs[0].key);
        host.addEventListener("sc-sw-goto", h);
        return () => host.removeEventListener("sc-sw-goto", h);
    }, [host, tabs]);

    useEffect(() => {
        find.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement;
            const typing = t?.tagName === "INPUT" || t?.tagName === "TEXTAREA" || t?.isContentEditable;
            if (e.key === "/" && !typing) { e.preventDefault(); find.current?.focus(); }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); find.current?.focus(); find.current?.select(); }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [key]);

    const shown = useMemo(() => {
        const s = q.trim().toLowerCase();
        return s ? tabs.filter(t => t.title.toLowerCase().includes(s)) : tabs;
    }, [tabs, q]);

    const hits = useMemo(() => {
        const s = q.trim().toLowerCase();
        if (s.length < 2) return [];
        return Object.values(allPlugins)
            .filter(p => !p.hidden && (p.name.toLowerCase().includes(s) || p.description?.toLowerCase().includes(s)))
            .sort((a, b) => Number(b.name.toLowerCase().startsWith(s)) - Number(a.name.toLowerCase().startsWith(s)))
            .slice(0, 6);
    }, [q]);

    const arrows = (e: { key: string; preventDefault(): void }) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const i = shown.findIndex(t => t.key === key);
        const n = shown[(i + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length];
        if (n) go(n.key);
    };

    const cur = tabs.find(t => t.key === key) ?? tabs[0];
    const Page = cur.Component;

    return (
        <>
            <div style={{ position: "absolute", inset: 0 }} onMouseDown={() => onClose(true)} />
            <div className="w" role="dialog" aria-label="Shutcord settings">
                <aside className="side">
                    <div className="brand">
                        <img src={LOGO_IMAGE} alt="" />
                        <div>Shutcord<small>Settings</small></div>
                    </div>
                    <input
                        className="find"
                        type="text"
                        placeholder="Search tabs and plugins   /"
                        value={q}
                        onChange={e => setQ(e.currentTarget.value)}
                        ref={find}
                        onKeyDown={e => {
                            arrows(e);
                            if (e.key === "Enter" && shown[0]) go(shown[0].key);
                            if (e.key === "Escape" && q) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setQ(""); }
                        }}
                    />
                    <div className="list" role="tablist" aria-orientation="vertical">
                        {shown.map((t, i) => (
                            <React.Fragment key={t.key}>
                                {(i === 0 || shown[i - 1].group !== t.group) && !q && <div className="grp">{t.group}</div>}
                                <button
                                    role="tab"
                                    aria-selected={!t.route && t.key === cur.key}
                                    className={"tab" + (!t.route && t.key === cur.key ? " on" : "")}
                                    style={{ animationDelay: `${i * 18}ms` }}
                                    onClick={() => t.route ? openSettingsPage(t.route, t.title).then(ok => ok && onClose(false)) : go(t.key)}
                                    onKeyDown={arrows}
                                >
                                    {t.Icon ? <t.Icon width={20} height={20} /> : <span className="ico" />}
                                    {t.title}{t.route && <span className="ext">&#8599;</span>}
                                </button>
                            </React.Fragment>
                        ))}
                        {hits.length > 0 && <div className="grp">Plugins</div>}
                        {hits.map(p => (
                            <button key={p.name} className="tab hit" onClick={() => openPluginModal(p as any)} title={p.description}>
                                <span className={"dot" + (isPluginEnabled(p.name) ? " on" : "")} />
                                {p.name}
                            </button>
                        ))}
                        {!shown.length && !hits.length && <div className="none">Nothing matches</div>}
                    </div>
                    <div className="foot">
                        <button className="back" onClick={() => onClose(false)}>Discord settings</button>
                        <div className="ver">Esc to close · Ctrl+K to search</div>
                    </div>
                </aside>
                <section className="main">
                    <header className="head">
                        {cur.title}
                        <button className="x" aria-label="Close" onClick={() => onClose(true)}><Close /></button>
                    </header>
                    <div className="body" ref={bodyRef}>
                        <div className="page" key={cur.key}>
                            <ErrorBoundary noop={false}>
                                <Page />
                            </ErrorBoundary>
                        </div>
                    </div>
                </section>
            </div>
        </>
    );
}
