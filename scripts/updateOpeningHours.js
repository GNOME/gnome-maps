#!/usr/bin/env -S gjs -m

/*
 * Copyright (C) 2026 Teddy Odhiambo Alem
 *
 * This library is free software; you can redistribute it and/or
 * modify it under the terms of the GNU Lesser General Public
 * License as published by the Free Software Foundation; either
 * version 2.1 of the License, or (at your option) any later version.
 *
 * This library is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with this library; if not, see <https://gnu.org>.
 */

/* Script to build and import opening_hours.js (and suncalc) from an upstream
 * checkout of https://github.com/opening-hours/opening_hours.js  */

import Gio from 'gi://Gio';

const HEADER = `/*
 * SPDX-FileCopyrightText: © 2012 Dmitry Marakasov <amdmi3@amdmi3.ru>
 * SPDX-FileCopyrightText: © 2013 Robin Schneider <ypid@riseup.net> and contributors
 * SPDX-License-Identifier: LGPL-3.0-only
 *
 * Original source: https://github.com/opening-hours/opening_hours.js
 * Changes for GNOME Maps:
 *  - Changed \`import { getTimes } from 'suncalc'\` to \`import { getTimes } from './suncalc.js'\`
 *    so GJS resolves it from the local GResource bundle.
 */

`;

const SUNCALC_HEADER = `/*
 * SPDX-FileCopyrightText: © 2011-2026 Volodymyr Agafonkin
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Original source: https://github.com/mourner/suncalc
 * Changes for GNOME Maps: None (copied verbatim from the upstream ES module).
 */

`;

function runCommand(cwd, command) {
    const launcher = Gio.SubprocessLauncher.new(0);
    launcher.set_cwd(cwd);
    const subprocess = launcher.spawnv(['sh', '-c', command]);
    if (!subprocess.wait_check(null))
        throw new Error(`Command failed in ${cwd}: ${command}`);
}

function readTextFile(path) {
    const file = Gio.File.new_for_path(path);
    if (!file.query_exists(null))
        throw new Error(`Required file not found: ${path}`);

    const [_ok, bytes] = file.load_contents(null);
    return new TextDecoder('utf-8').decode(bytes);
}

function getRepoRoot() {
    const scriptFile = Gio.File.new_for_uri(import.meta.url);
    return scriptFile.get_parent().get_parent();
}

function updateOpeningHours(repoPath) {
    // 1. Build upstream
    runCommand(repoPath, 'npm install && npm run build');

    // 2. Read & verify both files in memory BEFORE touching src/openinghours/
    let openingHoursContents = readTextFile(
        `${repoPath}/build/opening_hours.esm.mjs`
    );
    const suncalcContents = readTextFile(
        `${repoPath}/node_modules/suncalc/index.js`
    );

    const suncalcImportRegex = /from\s+['"]suncalc['"]/g;
    if (!suncalcImportRegex.test(openingHoursContents))
        throw new Error("Could not find 'suncalc' import in built opening_hours.esm.mjs");
    openingHoursContents = openingHoursContents.replace(
        suncalcImportRegex,
        "from './suncalc.js'"
    );

    // 3. Resolve <gnome-maps>/src/openinghours regardless of current working directory
    const repoRoot = getRepoRoot();
    const destDir = repoRoot.get_child('src').get_child('openinghours');
    if (!destDir.query_exists(null))
        destDir.make_directory_with_parents(null);

    destDir.get_child('opening_hours.js').replace_contents(
        HEADER + openingHoursContents,
        null,
        false,
        Gio.FileCreateFlags.NONE,
        null
    );

    destDir.get_child('suncalc.js').replace_contents(
        SUNCALC_HEADER + suncalcContents,
        null,
        false,
        Gio.FileCreateFlags.NONE,
        null
    );
}

function main(args) {
    if (args.length !== 1) {
        print('Usage: ./scripts/updateOpeningHours.js <path to opening_hours.js checkout>');
        return;
    }

    updateOpeningHours(args[0]);
    print(`Successfully updated src/openinghours/ from ${args[0]}`);
}

main(ARGV);
