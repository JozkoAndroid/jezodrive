// SPDX-License-Identifier: AGPL-3.0-or-later
// CryptPad puts "ver=<version>-<start time>" in the address of every file it
// lets browsers keep. So each restart made every device download everything
// again (8 to 11 s instead of 1 to 3 s). This makes it use JD_FRESH_KEY, a
// number made from the files themselves (deploy-steps.sh), when it is set.
// "Flush cache" in Admin still gives a new number, until the next restart.
// Safe to run again; a new cryptpad-server version is patched on install.
'use strict';
const fs = require('fs');
const path = require('path');

const dir = path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'node_modules/cryptpad-server/build');
const EDITS = [
    ['urlArgs: "ver=" + Env.version + cacheString()',
        'urlArgs: "ver=" + Env.version + (process.env.JD_FRESH_KEY && !Env.jdFlushed ? "-" + process.env.JD_FRESH_KEY : cacheString())'],
    ['FLUSH_CACHE: onFlushCache,',
        'FLUSH_CACHE: (Env, args, cb) => { Env.jdFlushed = true; onFlushCache(Env, args, cb); },'],
];

const front = path.join(dir, 'front.js'); // the process that answers /api/config
let code = fs.readFileSync(front, 'utf8');
let changed = 0;
let missing = 0;
EDITS.forEach(([from, to]) => {
    if (code.includes(to)) { return; }
    if (code.split(from).length !== 2) { missing++; return; }
    code = code.replace(from, () => to);
    changed++;
});
if (changed) { fs.writeFileSync(front, code); }
if (missing) {
    console.log('WARNING: cryptpad-server changed, browsers may download all files again after each restart (deploy/patch-server.js).');
} else {
    console.log(changed ? 'cryptpad-server patched' : 'cryptpad-server patch up to date');
}
