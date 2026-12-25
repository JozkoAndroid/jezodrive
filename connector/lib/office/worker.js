// SPDX-License-Identifier: AGPL-3.0-or-later
// The Office engine process (index.js starts it). It stays for a few minutes
// after a call and keeps the last documents open, so the next call on the
// same document only replays what changed since. Jobs run one after another.
'use strict';
const Engine = require('./engine');

const docs = new Map(); // key -> open document
let ready = null; // an editor prepared while the document is still loading

const jobs = {
    boot: ({ app }) => { if (!ready || ready.app !== app) { ready = Engine.prepare(app); } },
    open: ({ key, app, bin, changes, keep }) => {
        docs.delete(key);
        while (docs.size >= Math.max(1, keep || 1)) { docs.delete(docs.keys().next().value); }
        const mine = ready;
        ready = null;
        docs.set(key, Engine.open(app, bin, changes, mine));
    },
    apply: ({ key, changes }) => docs.get(key).apply(changes),
    read: ({ key }) => docs.get(key).call('read'),
    looks: ({ key }) => docs.get(key).call('looks'),
    change: ({ key, arg }) => docs.get(key).call('change', arg),
    warm: ({ app }) => { if (!Engine.cached(app)) { Engine.open(app, null, []).call('read'); } },
};

process.on('message', (job) => {
    const out = { id: job.id };
    try {
        out.result = JSON.parse(JSON.stringify(jobs[job.op](job) || null));
    } catch (err) {
        out.error = String((err && err.message) || err);
        // a failed edit that changed nothing yet leaves the document usable
        out.clean = Boolean(err && err.clean);
        if (!out.clean) { docs.delete(job.key); }
    }
    process.send(out);
    if (job.op === 'read' || job.op === 'change' || job.op === 'warm') { setImmediate(Engine.saveCache); }
});
process.on('disconnect', () => process.exit(0));
