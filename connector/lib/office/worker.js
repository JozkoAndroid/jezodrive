// SPDX-License-Identifier: AGPL-3.0-or-later
// Child process for one Office engine call (index.js forks it). Exits when
// done, so the engine's memory goes back to the server.
'use strict';
const Engine = require('./engine');

process.once('message', (job) => {
    const reply = (msg) => process.send(msg, () => process.exit(0));
    try {
        const e = Engine.open(job.app, job.bin, job.changes);
        const result = job.op === 'read' ? e.call('read') : e.call('change', job.arg);
        reply({ result: JSON.parse(JSON.stringify(result)) });
    } catch (err) {
        reply({ error: String((err && err.message) || err) });
    }
});
