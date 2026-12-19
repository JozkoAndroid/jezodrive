// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Removes what was deleted more than archiveRetentionTime days ago (14 in
// deploy/config/config.js): run daily by jezodrive-purge-deleted.timer.
// CryptPad's own scripts/evict-archived.js removes archived documents and
// files; deleted accounts also leave their login block and pin list in the
// archive, which it keeps: those go here too. Nothing that is not deleted is
// touched (inactive documents stay forever).
// Prints one JSON line with counts only.

const Fs = require('node:fs');
const Path = require('node:path');
const Eviction = require('cryptpad-server/build/eviction');
const config = require('../lib/load-config');
config.myId = 'eviction';

const dryRun = process.argv.includes('--dry-run');

// Files under dir whose ctime (the time they were moved to the archive) is
// older than cutoff.
const removeOld = (dir, cutoff) => {
    let removed = 0;
    const walk = (d) => {
        let list;
        try { list = Fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
        list.forEach(ent => {
            const p = Path.join(d, ent.name);
            if (ent.isDirectory()) { return void walk(p); }
            let st;
            try { st = Fs.statSync(p); } catch (e) { return; }
            if (st.ctimeMs > cutoff) { return; }
            if (!dryRun) {
                try { Fs.unlinkSync(p); } catch (e) { return; }
            }
            removed++;
        });
    };
    walk(dir);
    return removed;
};

Eviction.prepareEnv(config, (err, Env) => {
    if (err) {
        console.error('EVICTION_PREPARE_ENV_ERROR', err);
        process.exit(1);
    }
    Env.DRY_RUN = dryRun;
    const days = Env.archiveRetentionTime;
    Eviction.archived(Env, (err2, report) => {
        if (err2) {
            console.error('EVICT_ARCHIVED_ERROR', err2);
            process.exit(1);
        }
        const cutoff = Date.now() - days * 24 * 3600 * 1000;
        const archive = Env.paths.archive;
        const out = Object.assign({ days, dryRun }, report || {}, {
            archivedLoginsRemoved: removeOld(Path.join(archive, 'block'), cutoff),
            archivedPinListsRemoved: removeOld(Path.join(archive, 'pins'), cutoff),
        });
        delete out.launchTime;
        console.log(JSON.stringify(out));
        Env.Log.info('JD_PURGE_DELETED', out, () => process.exit(0));
    });
});
