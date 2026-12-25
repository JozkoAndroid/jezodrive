// SPDX-License-Identifier: AGPL-3.0-or-later
// CryptPad's client code encrypts and signs with tweetnacl, written in plain
// JavaScript. The server already has the same algorithms in native code
// (sodium-native, a dependency of cryptpad-server): use those where they give
// the same bytes. Without the native module everything works as before.
'use strict';
const crypto = require('crypto');

const install = (nacl, util, sodium) => {
    // text: the platform's own decoder (tweetnacl-util builds strings letter by letter)
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    util.encodeUTF8 = (arr) => utf8.decode(arr);
    nacl.hash = (msg) => new Uint8Array(crypto.createHash('sha512').update(msg).digest());
    if (!sodium) { return false; }
    const js = { secretbox: nacl.secretbox, open: nacl.secretbox.open, sign: nacl.sign, signOpen: nacl.sign.open, fromSeed: nacl.sign.keyPair.fromSeed };
    const u8 = (x, n) => x instanceof Uint8Array && (n === undefined || x.length === n);
    const secretbox = (msg, nonce, key) => {
        if (!u8(msg) || !u8(nonce, 24) || !u8(key, 32)) { return js.secretbox(msg, nonce, key); } // its own errors
        const out = new Uint8Array(msg.length + 16);
        sodium.crypto_secretbox_easy(out, msg, nonce, key);
        return out;
    };
    Object.assign(secretbox, js.secretbox);
    secretbox.open = (box, nonce, key) => {
        if (!u8(box) || !u8(nonce, 24) || !u8(key, 32)) { return js.open(box, nonce, key); }
        if (box.length < 16) { return null; }
        const out = new Uint8Array(box.length - 16);
        return sodium.crypto_secretbox_open_easy(out, box, nonce, key) ? out : null;
    };
    nacl.secretbox = secretbox;
    const sign = (msg, secretKey) => {
        if (!u8(msg) || !u8(secretKey, 64)) { return js.sign(msg, secretKey); }
        const out = new Uint8Array(msg.length + 64);
        sodium.crypto_sign(out, msg, secretKey);
        return out;
    };
    Object.assign(sign, js.sign);
    sign.open = (signed, publicKey) => {
        if (!u8(signed) || !u8(publicKey, 32)) { return js.signOpen(signed, publicKey); }
        if (signed.length < 64) { return null; }
        const out = new Uint8Array(signed.length - 64);
        return sodium.crypto_sign_open(out, signed, publicKey) ? out : null;
    };
    sign.keyPair.fromSeed = (seed) => {
        if (!u8(seed, 32)) { return js.fromSeed(seed); }
        const publicKey = new Uint8Array(32);
        const secretKey = new Uint8Array(64);
        sodium.crypto_sign_seed_keypair(publicKey, secretKey, seed);
        return { publicKey, secretKey };
    };
    nacl.sign = sign;
    return true;
};

module.exports = { install };
