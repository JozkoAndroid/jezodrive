// SPDX-License-Identifier: AGPL-3.0-or-later
// Loads CryptPad's own client modules (src/common, node_modules) from the
// JezoDrive checkout this connector lives in, so pads are read and written
// with exactly the code the browser uses. Three slow parts are swapped for
// fast ones with the same results: the cryptography (native code), the text
// comparison before a save, and deriving a link's keys over and over.
'use strict';
const path = require('path');
const FastCrypto = require('./fastcrypto');
const FastDiff = require('./fastdiff');

const ROOT = path.resolve(__dirname, '..', '..');
const req = (p) => require(path.join(ROOT, p));

// before the modules below load: they keep references to nacl's functions
let sodium = null;
try { sodium = req('node_modules/sodium-native'); } catch (e) { /* plain JavaScript */ }
const nativeCrypto = FastCrypto.install(req('node_modules/tweetnacl/nacl-fast'), req('node_modules/tweetnacl-util'), sodium);

const Hash = req('src/common/common-hash.js');
const getSecrets = Hash.getSecrets;
const secrets = new Map();
Hash.getSecrets = (type, hash, password) => {
    if (!hash) { return getSecrets(type, hash, password); } // makes new keys
    const key = JSON.stringify([type, hash, password]);
    let s = secrets.get(key);
    if (!s) {
        s = getSecrets(type, hash, password);
        if (secrets.size >= 500) { secrets.delete(secrets.keys().next().value); }
        secrets.set(key, s);
    }
    return Object.assign({}, s);
};

const ChainPad = req('node_modules/chainpad');

module.exports = {
    ROOT,
    nativeCrypto,
    Hash,
    UserObject: req('src/common/user-object.js'),
    Netflux: req('node_modules/netflux-websocket'),
    CPNetflux: req('node_modules/chainpad-netflux'),
    Listmap: req('node_modules/chainpad-listmap'),
    ChainPad: Object.assign({}, ChainPad, { create: (conf) => ChainPad.create(Object.assign({ diffFunction: FastDiff.diff }, conf)) }),
    Crypto: req('node_modules/chainpad-crypto'),
    marked: req('node_modules/marked'),
};
