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

// On failure print one short line for the journal; jezodrive-status copies it
// into the public /jd-status.json, so document and account ids are cut out.
const DATA = (config.config && config.config.basePath || '').replace(/\/data\/?$/, '');
const short = (err) => {
    const e = err || {};
    let text = [e.code, e.name, e.message || String(err)].filter(Boolean).join(' ');
    const at = String(e.stack || '').split('\n').find(l => /^\s+at /.test(l));
    if (at) { text += ' ' + at.trim(); }
    if (DATA) { text = text.split(DATA).join('DATA'); }
    // Ids are long or mix letters and digits; file and folder names do not.
    return text.replace(/[A-Za-z0-9+\/_=-]{12,}/g, t => t.split('/').map(p =>
        (p.length >= 24 || (p.length >= 12 && /\d/.test(p))) ? '[id]' : p).join('/')).slice(0, 300);
};
const fail = (tag, err) => {
    console.error('JD_PURGE_FAILED ' + tag + ': ' + short(err));
    process.exit(1);
};
process.on('uncaughtException', e => fail('uncaught', e));
process.on('unhandledRejection', e => fail('uncaught', e));
// A store that cannot open (e.g. a folder it may not write) never calls back.
setTimeout(() => fail('stuck', new Error('not done after 60 minutes')), (+process.env.JD_PURGE_LIMIT_MS || 60 * 60 * 1000));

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

// CryptPad's eviction opens its pin store without archivePath, so that
// archive defaults to ./data/archive: from the app folder, which is
// read-only for this job (EROFS). Run from the folder where ./data/archive
// is the configured archive.
const home = /^(.*)\/data\/archive\/?$/.exec(config.config.archivePath || '');
if (home && home[1]) { process.chdir(home[1]); }

Eviction.prepareEnv(config, (err, Env) => {
    if (err) { return void fail('prepare', err); }
    Env.DRY_RUN = dryRun;
    const days = Env.archiveRetentionTime;
    Eviction.archived(Env, (err2, report) => {
        if (err2) { return void fail('archived', err2); }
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
