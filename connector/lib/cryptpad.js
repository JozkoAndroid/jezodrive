// SPDX-License-Identifier: AGPL-3.0-or-later
// Loads CryptPad's own client modules (src/common, node_modules) from the
// JezoDrive checkout this connector lives in, so pads are read and written
// with exactly the code the browser uses.
'use strict';
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const req = (p) => require(path.join(ROOT, p));

module.exports = {
    ROOT,
    Hash: req('src/common/common-hash.js'),
    UserObject: req('src/common/user-object.js'),
    Netflux: req('node_modules/netflux-websocket'),
    CPNetflux: req('node_modules/chainpad-netflux'),
    Listmap: req('node_modules/chainpad-listmap'),
    ChainPad: req('node_modules/chainpad'),
    Crypto: req('node_modules/chainpad-crypto'),
    marked: req('node_modules/marked'),
};
