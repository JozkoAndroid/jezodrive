// SPDX-License-Identifier: AGPL-3.0-or-later
// One short realtime session per read or write of a pad. Writes go through
// ChainPad with the same JSON-aware merge the browser apps use, so a write
// made while someone is typing merges instead of overwriting.
'use strict';
const { Hash, CPNetflux, ChainPad, Crypto } = require('./cryptpad');

const TIMEOUT = 20000;

const secretOf = (hash) => {
    const secret = Hash.getSecrets('pad', hash);
    if (!secret || !secret.channel || !secret.keys) { throw new Error('This link is not a valid document link.'); }
    return secret;
};

const canEdit = (hash) => Boolean(secretOf(hash).keys.signKey);

// Sends what is not sent yet and resolves as soon as the server has it.
// ChainPad's own onSettle only looks at random moments, up to 600 ms after
// the server's answer, and it also sends only then.
const settled = (chain, stopped = () => false) => new Promise((resolve) => {
    const look = () => {
        if (stopped()) { return; }
        if (chain.getAuthDoc() === chain.getUserDoc()) { return void resolve(); }
        try { chain.sync(); } catch (e) { /* its own timer sends it */ }
        setTimeout(look, 10);
    };
    look();
});

const CHANNEL_ERRORS = {
    EDELETED: 'This document was deleted.',
    EEXPIRED: 'This document has expired.',
    ERESTRICTED: 'This document is restricted to some users.',
};

// Channels whose last session is still leaving. Netflux hands a channel that
// is still joined to the next join, and the old session's leave then cuts
// the new one off (a read right after a write hung for 20 seconds).
const leaving = new Map();

const open = (network, hash, update) => new Promise((resolve, reject) => {
    const secret = secretOf(hash);
    const write = typeof update === 'function';
    if (write && !secret.keys.signKey) { return void reject(new Error('This is a view-only link: it cannot be changed.')); }
    let rt;
    let timer;
    let done = false;
    let sent = false;
    const finish = (err, doc) => {
        if (done) { return; }
        done = true;
        clearTimeout(timer);
        const left = new Promise((res) => setTimeout(() => {
            try { if (rt && rt.stop) { rt.stop(); } } catch (e) { /* already gone */ }
            res();
        }));
        leaving.set(secret.channel, left);
        left.then(() => { if (leaving.get(secret.channel) === left) { leaving.delete(secret.channel); } });
        if (err) { reject(err); } else { resolve(doc); }
    };
    timer = setTimeout(() => {
        // After the change went out it has most likely been stored: say so, so
        // Claude reads before retrying instead of saving (or creating) twice.
        const e = new Error(sent
            ? 'JezoDrive did not confirm the save within 20 seconds. It has probably been saved: read the document before trying again.'
            : 'JezoDrive did not answer within 20 seconds. Nothing was changed. Try again.');
        e.maybeSaved = sent;
        finish(e);
    }, TIMEOUT);
    rt = CPNetflux.start({
        network,
        channel: secret.channel,
        crypto: Crypto.createEncryptor(secret.keys),
        validateKey: secret.keys.validateKey || undefined,
        readOnly: !write,
        userName: 'claude',
        ChainPad,
        patchTransformer: ChainPad.SmartJSONTransformer,
        logLevel: 0,
        onReady(info) {
            const chain = info.realtime;
            const doc = chain.getUserDoc();
            if (!write) { return void finish(null, doc); }
            let next;
            try { next = update(doc); } catch (e) { return void finish(e); }
            if (typeof next !== 'string' || next === doc) { return void finish(null, doc); }
            chain.contentUpdate(next);
            sent = true;
            settled(chain, () => done).then(() => {
                const stored = chain.getAuthDoc();
                try { chain.abort(); } catch (e) { /* ignore */ }
                finish(null, stored);
            });
        },
        onChannelError(info) {
            const code = info && (info.error || info.type);
            finish(new Error(CHANNEL_ERRORS[code] || `JezoDrive refused this document (${code || 'unknown error'}).`));
        },
        onError(info) { finish(new Error(`Connection problem: ${(info && (info.error || info.type)) || 'unknown'}`)); },
    });
});

// update(docString) returns the new document string, or undefined to leave
// it unchanged. Resolves with the document as stored afterwards.
const session = (network, hash, update) => {
    const channel = secretOf(hash).channel;
    return (leaving.get(channel) || Promise.resolve()).then(() => open(network, hash, update));
};

const read = (network, hash) => session(network, hash);
const modify = (network, hash, update) => session(network, hash, update);

module.exports = { read, modify, settled, canEdit, secretOf };
