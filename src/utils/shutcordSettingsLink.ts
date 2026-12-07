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

/** The custom Shutcord settings window registers itself here so plugin buttons can open it without importing it. */
let opener: ((tab?: string) => boolean) | null = null;

export function setSettingsOpener(fn: ((tab?: string) => boolean) | null) {
    opener = fn;
}

/** Opens a page of the custom settings window. False when the window is not available or switched off. */
export function openShutcordTab(tab?: string) {
    return opener ? opener(tab) : false;
}

/** Opens the Shutcord Rebrand pages in the custom settings window. */
export function openRebrandSettings(tab = "rebrand") {
    return openShutcordTab(tab);
}
