// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive overrides of CryptPad's client settings.
// Defaults and documentation: www/common/application_config_internal.js

(() => {
const factory = (AppConfig) => {
    // Instance salt for password hashing. It is public by design (every
    // browser downloads this file); it only makes precomputed attacks
    // instance-specific. NEVER change it once accounts exist: all existing
    // logins would break.
    AppConfig.loginSalt = '821489b2c2db29ec797885831a1017a3';

    // Guests (no account) can open and edit shared documents, but cannot
    // create new ones. Uploads are already limited to registered users.
    AppConfig.disableAnonymousPadCreation = true;

    // "Source code" link (About box, page footers): our modified code, as the
    // AGPL asks for a changed version used over a network.
    AppConfig.source = 'https://github.com/JozkoAndroid/jezodrive';

    // Languages offered in Settings: English, German, Slovak
    AppConfig.availableLanguages = ['en', 'de', 'sk'];

    return AppConfig;
};


// Do not change code below
if (typeof(module) !== 'undefined' && module.exports) {
    module.exports = factory(
        require('../www/common/application_config_internal.js')
    );
} else if ((typeof(define) !== 'undefined' && define !== null) && (define.amd !== null)) {
    define(['/common/application_config_internal.js'], factory);
}

})();
