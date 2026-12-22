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

    // Storage for all accounts together (Admin > Overview keeps the sum of
    // the limits within it). MEGA's free 20 GB holds one copy of the data
    // plus 14 days of changes, so the data itself must stay well below
    // 20 GB (docs/STORAGE.md, docs/QUESTIONS.md).
    AppConfig.jdTotalStorage = 15 * 1024 * 1024 * 1024;

    // Apps that can be opened. Removed (December 2026): Contacts, and with
    // it the document chat and friend requests. Calendar is switched off in
    // src/common/common-constants.js and src/worker/async-store.js. Teams
    // stays reachable only for accounts that already belong to a team
    // (common-ui-elements.js). Default list: application_config_internal.js
    AppConfig.availablePadTypes = ['drive', 'teams', 'sheet', 'doc', 'presentation', 'pad', 'kanban',
        'code', 'form', 'poll', 'whiteboard', 'file', 'slide', 'convert', 'diagram'];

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
