// SPDX-License-Identifier: AGPL-3.0-or-later
// Small JSON files, written atomically and readable only by their owner.
'use strict';
const fs = require('fs');
const path = require('path');

const load = (file, fallback) => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
        if (e.code !== 'ENOENT') { console.error(`Cannot read ${file}: ${e.message}`); }
        return JSON.parse(JSON.stringify(fallback));
    }
};

const save = (file, data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
};

// Re-reads the file only when it changed on disk.
const watched = (file, fallback) => {
    let mtime = -1;
    let value = fallback;
    return () => {
        let m = 0;
        try { m = fs.statSync(file).mtimeMs; } catch (e) { m = 0; }
        if (m !== mtime) { mtime = m; value = load(file, fallback); }
        return value;
    };
};

module.exports = { load, save, watched };
