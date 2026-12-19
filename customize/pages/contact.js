// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive contact page (replaces customize.dist/pages/contact.js, which
// sent people to CryptPad's own chat, forum and email). Questions go to the
// person who runs this server; bugs in JezoDrive go to its GitHub issues.
define([
    '/api/config',
    '/common/hyperscript.js',
    '/customize/messages.js',
    '/customize/pages.js',
    '/common/outer/local-store.js',
    '/common/common-icons.js'
], function (Config, h, Msg, Pages, LocalStore, Icons) {
    var ISSUES = 'https://github.com/JozkoAndroid/jezodrive/issues';

    var row = function (href, icon, title, hint, external) {
        var attr = { href: href };
        if (external) { attr.target = '_blank'; attr.rel = 'noopener noreferrer'; }
        return h('a.jd-contact-row', attr, [
            h('span.jd-contact-icon', Icons.get(icon)),
            h('span.jd-contact-text', [h('strong', title), h('span', hint)])
        ]);
    };

    return function () {
        document.title = Msg.contact;
        var adminEmail = Config.adminEmail && !/i\.did\.not\.read|cryptpad\.(fr|org)/.test(Config.adminEmail) && Config.adminEmail;
        var rows = [];
        if (Config.supportMailbox && LocalStore.isLoggedIn()) {
            rows.push(row('/support/', 'support', Msg.supportPage, Msg.jd_contactSupportHint));
        }
        if (adminEmail) {
            rows.push(row('mailto:' + adminEmail, 'mail', Msg.contact_email, adminEmail));
        }
        rows.push(row(ISSUES, 'alert', Msg.contact_bug, Msg.jd_contactBugHint, true));

        return h('div#cp-main', [
            Pages.infopageTopbar(),
            h('main.jd-contact', [
                h('h1', Msg.contact),
                h('p.jd-contact-lead', Msg.jd_contactLead),
                h('div.jd-contact-list', rows)
            ]),
            Pages.infopageFooter()
        ]);
    };
});
