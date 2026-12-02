/* -*- Mode: JS2; indent-tabs-mode: nil; js2-basic-offset: 4 -*- */
/* vim: set et ts=4 sw=4: */
/*
 * Copyright (c) 2026 Teddy Odhiambo Alem
 *
 * GNOME Maps is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by the
 * Free Software Foundation; either version 2 of the License, or (at your
 * option) any later version.
 *
 * GNOME Maps is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY
 * or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with GNOME Maps; if not, see <http://www.gnu.org/licenses/>.
 *
 * Author: Teddy Odhiambo Alem <oteddy18@gmail.com>
 */

import gettext from 'gettext';
import GLib from 'gi://GLib';

import * as Time from './time.js';
import * as Utils from './utils.js';
import OpeningHoursParser from './openinghours/opening_hours.js';

const _ = gettext.gettext;
const ngettext = gettext.ngettext;

const CLOSING_SOON_MINUTES = 60;

export const OpenState = {
    OPEN: 'open',
    CLOSING_SOON: 'closing-soon',
    CLOSED: 'closed',
    UNKNOWN: 'unknown',
};

function _getLocalDateTime(lat, lon) {
    if (lat !== undefined && lon !== undefined) {
        const tz = Utils.getTimeZoneForCoordinates(lat, lon);
        if (tz)
            return GLib.DateTime.new_now(tz);
    }

    return GLib.DateTime.new_now_local();
}

function _toWallClockJsDate(gdt) {
    return new Date(
        gdt.get_year(),
        gdt.get_month() - 1,
        gdt.get_day_of_month(),
        gdt.get_hour(),
        gdt.get_minute(),
        gdt.get_second()
    );
}

/**
 * Evaluates an OSM opening_hours string at the POI's local time.
 *
 * @param {string} openingHoursStr
 * @param {number} [lat]
 * @param {number} [lon]
 * @returns {{ state: string, label: string, sublabel: string | null } | null}
 */
export function evaluateOpeningHours(openingHoursStr, lat, lon, now = null) {
    if (!openingHoursStr)
        return null;

    try {
        let nominals = undefined;
        if (lat !== undefined && lon !== undefined) {
            const cc = Utils.getCountryCodeForCoordinates(lat, lon);
            nominals = {
                lat: String(lat),
                lon: String(lon),
                ...(cc ? { address: { country_code: cc.toLowerCase() } } : {}),
            };
        }

        const oh = new OpeningHoursParser(openingHoursStr, nominals, {
            tag_key: 'opening_hours',
        });

        const localGdt = now ?? _getLocalDateTime(lat, lon);
        const nowWallClock = _toWallClockJsDate(localGdt);

        if (oh.getUnknown(nowWallClock)) {
            const comment = oh.getComment(nowWallClock);
            return comment
                ? { state: OpenState.UNKNOWN, label: comment, sublabel: null }
                : null;
        }

        const isOpen = oh.getState(nowWallClock);
        const nextChange = oh.getNextChange(nowWallClock);

        if (!nextChange) {
            return {
                state: isOpen ? OpenState.OPEN : OpenState.CLOSED,
                label: isOpen ? _("Open") : _("Closed"),
                sublabel: null,
            };
        }

        const diffMinutes = Math.round((nextChange - nowWallClock) / 60000);
        const formattedTime = Time.formatTimeFromHoursAndMins(
            nextChange.getHours(),
            nextChange.getMinutes()
        );

        if (isOpen) {
            if (diffMinutes > 0 && diffMinutes <= CLOSING_SOON_MINUTES) {
                return {
                    state: OpenState.CLOSING_SOON,
                    /* Translators: %s is the number of minutes until closing */
                    label: ngettext("Closes in %s minute",
                                    "Closes in %s minutes",
                                    diffMinutes).format(diffMinutes.toLocaleString()),
                    sublabel: null,
                };
            }

            return {
                state: OpenState.OPEN,
                label: _("Open"),
                /* Translators: %s is the closing time, e.g. "17:00" */
                sublabel: _("Closes at %s").format(formattedTime),
            };
        } else {
            return {
                state: OpenState.CLOSED,
                label: _("Closed"),
                /* Translators: %s is the opening time, e.g. "09:00" */
                sublabel: _("Opens at %s").format(formattedTime),
            };
        }
    } catch (e) {
        Utils.debug(`Failed to evaluate opening_hours "${openingHoursStr}": ${e}`);
        return null;
    }
}
