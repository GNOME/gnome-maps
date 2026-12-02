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
 * with GNOME Maps; if not, see <http://gnu.org>.
 *
 * Author: Teddy Odhiambo Alem <oteddy18@gmail.com>
 */

import 'gi://Adw?version=1';
import 'gi://Gdk?version=4.0';
import 'gi://GeocodeGlib?version=2.0';
import 'gi://Gtk?version=4.0';
import 'gi://GWeather?version=4.0';
import 'gi://Soup?version=3.0';
import GLib from 'gi://GLib';

const JsUnit = imports.jsUnit;

pkg.initGettext();
pkg.initFormat();

import * as Time from '../src/time.js';
import * as OpeningHours from '../src/openingHours.js';

Time._setIs12HourFunction(() => false);

// Kisumu, Kenya (UTC+3) and Tokyo, Japan (UTC+9)
const KISUMU_LAT = -0.0917;
const KISUMU_LON = 34.7680;
const TOKYO_LAT = 35.6895;
const TOKYO_LON = 139.6917;

function _makeDateTime(tzId, year, month, day, hour, minute) {
    const tz = GLib.TimeZone.new_identifier(tzId);
    return GLib.DateTime.new(tz, year, month, day, hour, minute, 0);
}

// 1. Null / empty / invalid input handling
JsUnit.assertNull(OpeningHours.evaluateOpeningHours(null, KISUMU_LAT, KISUMU_LON));
JsUnit.assertNull(OpeningHours.evaluateOpeningHours('', KISUMU_LAT, KISUMU_LON));
JsUnit.assertNull(OpeningHours.evaluateOpeningHours('invalid syntax ???', KISUMU_LAT, KISUMU_LON));

// 2. Standard open state (> 60 minutes before closing)
const monMorningKisumu = _makeDateTime('Africa/Nairobi', 2026, 11, 30, 10, 30);
const openResult = OpeningHours.evaluateOpeningHours(
    'Mo-Fr 08:00-17:00',
    KISUMU_LAT,
    KISUMU_LON,
    monMorningKisumu
);
JsUnit.assertNotNull(openResult);
JsUnit.assertEquals(OpeningHours.OpenState.OPEN, openResult.state);
JsUnit.assertEquals('Open', openResult.label);
JsUnit.assertEquals('Closes at 17:00', openResult.sublabel);

// 3. Closing soon state (<= 60 minutes before closing)
const monClosingSoon = _makeDateTime('Africa/Nairobi', 2026, 11, 30, 16, 35);
const closingSoonResult = OpeningHours.evaluateOpeningHours(
    'Mo-Fr 08:00-17:00',
    KISUMU_LAT,
    KISUMU_LON,
    monClosingSoon
);
JsUnit.assertNotNull(closingSoonResult);
JsUnit.assertEquals(OpeningHours.OpenState.CLOSING_SOON, closingSoonResult.state);
JsUnit.assertEquals('Closes in 25 minutes', closingSoonResult.label);
JsUnit.assertNull(closingSoonResult.sublabel);

// 4. Closed state with next opening time
const monEvening = _makeDateTime('Africa/Nairobi', 2026, 11, 30, 19, 0);
const closedResult = OpeningHours.evaluateOpeningHours(
    'Mo-Fr 08:00-17:00',
    KISUMU_LAT,
    KISUMU_LON,
    monEvening
);
JsUnit.assertNotNull(closedResult);
JsUnit.assertEquals(OpeningHours.OpenState.CLOSED, closedResult.state);
JsUnit.assertEquals('Closed', closedResult.label);
JsUnit.assertEquals('Opens at 08:00', closedResult.sublabel);

// 5. Cross-timezone check: 22:00 JST in Tokyo for a shop open 09:00-21:00
const tokyoNight = _makeDateTime('Asia/Tokyo', 2026, 11, 30, 22, 0);
const tokyoResult = OpeningHours.evaluateOpeningHours(
    'Mo-Su 09:00-21:00',
    TOKYO_LAT,
    TOKYO_LON,
    tokyoNight
);
JsUnit.assertNotNull(tokyoResult);
JsUnit.assertEquals(OpeningHours.OpenState.CLOSED, tokyoResult.state);

// 6. Overnight span crossing midnight (Fr-Sa 18:00-02:00 checked Saturday 01:15)
const satEarlyMorning = _makeDateTime('Africa/Nairobi', 2026, 12, 5, 1, 15);
const overnightResult = OpeningHours.evaluateOpeningHours(
    'Fr-Sa 18:00-02:00',
    KISUMU_LAT,
    KISUMU_LON,
    satEarlyMorning
);
JsUnit.assertNotNull(overnightResult);
JsUnit.assertEquals(OpeningHours.OpenState.CLOSING_SOON, overnightResult.state);
JsUnit.assertEquals('Closes in 45 minutes', overnightResult.label);

// 7. Overlapping rule precedence (Wednesday override: 10:00-14:00 instead of 08:00-17:00)
const wedAfternoon = _makeDateTime('Africa/Nairobi', 2026, 12, 2, 15, 0);
const overlapResult = OpeningHours.evaluateOpeningHours(
    'Mo-Fr 08:00-17:00; We 10:00-14:00',
    KISUMU_LAT,
    KISUMU_LON,
    wedAfternoon
);
JsUnit.assertNotNull(overlapResult);
JsUnit.assertEquals(OpeningHours.OpenState.CLOSED, overlapResult.state);

// 8. 24/7 always open (no next change time)
const alwaysOpenResult = OpeningHours.evaluateOpeningHours(
    '24/7',
    KISUMU_LAT,
    KISUMU_LON,
    monEvening
);
JsUnit.assertNotNull(alwaysOpenResult);
JsUnit.assertEquals(OpeningHours.OpenState.OPEN, alwaysOpenResult.state);
JsUnit.assertEquals('Open', alwaysOpenResult.label);
JsUnit.assertNull(alwaysOpenResult.sublabel);

// 9. Unknown / conditional state with comment
const unknownResult = OpeningHours.evaluateOpeningHours(
    '"by appointment"',
    KISUMU_LAT,
    KISUMU_LON,
    monMorningKisumu
);
JsUnit.assertNotNull(unknownResult);
JsUnit.assertEquals(OpeningHours.OpenState.UNKNOWN, unknownResult.state);
JsUnit.assertEquals('by appointment', unknownResult.label);
