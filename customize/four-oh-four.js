// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive copy of customize.dist/four-oh-four.js (404 and 500 pages):
// our wordmark already carries the name, so no "CryptPad" heading and no
// scrambled monospace text; the way back is a button.
define([
    'jquery',
    '/api/config',
    '/common/hyperscript.js',
    '/common/outer/local-store.js',
    '/customize/messages.js',

    'less!/customize/src/less2/pages/page-404.less',
], function ($, Config, h, LocalStore, Messages) {
    var urlArgs = Config.requireConf.urlArgs;
    document.title = 'JezoDrive';
    var img = h('img#cp-logo', {
        src: '/customize/CryptPad_logo_grey.svg?' + urlArgs,
        alt: 'JezoDrive'
    });

    var is500 = Boolean(document.querySelector('#five-hundred'));
    // Msg.fivehundred_internalServerError.four04_pageNotFound
    var message = h('p#cp-scramble', Messages[is500? 'fivehundred_internalServerError':'four04_pageNotFound']);
    var title = h('h1#cp-title', is500? "500":"404");

    var loggedIn = LocalStore.isLoggedIn();
    var link = h('a#cp-link', {
        href: loggedIn? '/drive/': '/',
    }, loggedIn? Messages.header_logoTitle: Messages.header_homeTitle);

    if (Config.httpUnsafeOrigin && Config.httpUnsafeOrigin !== window.location.origin
        && window.parent) {
        $(link).click(function (e) {
            e.preventDefault();
            window.parent.location = Config.httpUnsafeOrigin + $(link).attr('href').slice(1);
        });
    }

    document.body.appendChild(h('main#cp-main', [ img, title, message, link ]));
});
