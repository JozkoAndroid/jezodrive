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

const waitSync = (chain, cb) => setTimeout(() => {
    if (chain.getAuthDoc() === chain.getUserDoc()) { return void cb(); }
    chain.onSettle(cb);
}, 0);

const CHANNEL_ERRORS = {
    EDELETED: 'This document was deleted.',
    EEXPIRED: 'This document has expired.',
    ERESTRICTED: 'This document is restricted to some users.',
};

// update(docString) returns the new document string, or undefined to leave
// it unchanged. Resolves with the document as stored afterwards.
const session = (network, hash, update) => new Promise((resolve, reject) => {
    const secret = secretOf(hash);
    const write = typeof update === 'function';
    if (write && !secret.keys.signKey) { return void reject(new Error('This is a view-only link: it cannot be changed.')); }
    let rt;
    let timer;
    let done = false;
    const finish = (err, doc) => {
        if (done) { return; }
        done = true;
        clearTimeout(timer);
        setTimeout(() => { try { if (rt && rt.stop) { rt.stop(); } } catch (e) { /* already gone */ } });
        if (err) { reject(err); } else { resolve(doc); }
    };
    timer = setTimeout(() => finish(new Error('JezoDrive did not answer in time. Try again.')), TIMEOUT);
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
            waitSync(chain, () => {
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

const read = (network, hash) => session(network, hash);
const modify = (network, hash, update) => session(network, hash, update);

module.exports = { read, modify, canEdit, secretOf };
