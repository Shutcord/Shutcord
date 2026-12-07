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

import ErrorBoundary from "@components/ErrorBoundary";
import { IconProps } from "@utils/types";
import { React, useEffect, useMemo, useRef, useState } from "@webpack/common";
import type { ComponentType } from "react";

import { LOGO_IMAGE } from "../../components/settings/tabs/shutcord/art";

export interface WindowTab {
    key: string;
    title: string;
    Component: ComponentType<{}>;
    Icon: ComponentType<IconProps>;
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
    const [q, setQ] = useState("");
    const bodyRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const go = (e: Event) => setKey((e as CustomEvent).detail ?? tabs[0].key);
        host.addEventListener("sc-sw-goto", go);
        return () => host.removeEventListener("sc-sw-goto", go);
    }, [host, tabs]);

    useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [key]);

    const shown = useMemo(() => {
        const s = q.trim().toLowerCase();
        return s ? tabs.filter(t => t.title.toLowerCase().includes(s)) : tabs;
    }, [tabs, q]);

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
                        placeholder="Search"
                        value={q}
                        onChange={e => setQ(e.currentTarget.value)}
                        onKeyDown={e => {
                            if (e.key === "Enter" && shown[0]) { setKey(shown[0].key); }
                        }}
                    />
                    <div className="list" role="tablist" aria-orientation="vertical">
                        {shown.map((t, i) => (
                            <button
                                key={t.key}
                                role="tab"
                                aria-selected={t.key === cur.key}
                                className={"tab" + (t.key === cur.key ? " on" : "")}
                                style={{ animationDelay: `${i * 18}ms` }}
                                onClick={() => setKey(t.key)}
                            >
                                <t.Icon width={20} height={20} />
                                {t.title}
                            </button>
                        ))}
                        {!shown.length && <div className="none">Nothing matches</div>}
                    </div>
                    <div className="foot">
                        <button className="back" onClick={() => onClose(false)}>Discord settings</button>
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
