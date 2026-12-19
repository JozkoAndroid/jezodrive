// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive home page (replaces customize.dist/pages/index.js). Only visitors
// who are not signed in see it: customize/pre-loading.js sends signed-in
// people to their drive before anything is drawn. One centred column on every
// screen: logo, name, one line, the "New document" card, "My files".
define([
    '/common/hyperscript.js',
    '/common/common-hash.js',
    '/common/common-constants.js',
    '/common/common-util.js',
    '/customize/messages.js',
    '/customize/application_config.js',
    '/common/outer/local-store.js',
    '/customize/pages.js',
    '/common/pad-types.js',
    '/common/common-icons.js'
], function (h, Hash, Constants, Util, Msg, AppConfig, LocalStore, Pages, PadTypes, Icons) {
    var isHidden = function (type) {
        // Early-access or premium apps this visitor may not use
        return !(Util.checkRestrictedApp(type, AppConfig, Constants.earlyAccessApps,
            LocalStore.getPremium(), LocalStore.isLoggedIn()) > 0);
    };
    var needsLogin = function (type) {
        if (LocalStore.isLoggedIn()) { return false; }
        return Array.isArray(AppConfig.registeredOnlyTypes) && AppConfig.registeredOnlyTypes.indexOf(type) !== -1;
    };

    var appLink = function (type) {
        var href = '/' + type + '/';
        var attr = { href: href };
        var cls = 'a.jd-home-app.cp-index-appitem';
        if (needsLogin(type)) {
            // Not for visitors: the login page opens the app afterwards
            attr = { href: Hash.getNewPadURL(Hash.hashToHref('', 'login'), { href: href }), title: Msg.mustLogin };
            cls += '.cp-app-disabled';
        }
        return h(cls, attr, [
            h('span.jd-home-app-icon.cp-callout-' + type, Icons.get(AppConfig.applicationsIcon[type])),
            h('span.jd-home-app-name', Msg.type[type])
        ]);
    };

    return function () {
        document.title = Msg.homePage;
        var apps = ['doc', 'sheet', 'presentation', 'pad', 'slide', 'code', 'kanban', 'form', 'diagram']
            .filter(function (t) { return PadTypes.isAvailable(t) && !isHidden(t); })
            .map(appLink);

        var notice;
        if (Pages.Instance.notice) {
            notice = h('div.alert.alert-info.jd-home-notice', Pages.setHTML(h('span'), Pages.Instance.notice));
        }

        return [
            h('div#cp-main.jd-home', [
                Pages.infopageTopbar(),
                notice,
                h('main.jd-home-main', [
                    h('div.jd-home-hero', [
                        // A mask in the theme's text colour, not an <img>: an image SVG
                        // follows the system's dark mode and went faint when the
                        // theme chosen here differed from it.
                        h('span.jd-home-logo', { 'aria-hidden': 'true' }),
                        h('h1.jd-home-title', Pages.Instance.name || 'JezoDrive'),
                        h('p.jd-home-line', Msg.jd_homeLine)
                    ]),
                    h('section.jd-home-card', { 'aria-labelledby': 'jd-home-new' }, [
                        h('h2#jd-home-new.jd-home-card-title', [Icons.get('add'), Msg.fm_newFile]),
                        h('div.jd-home-apps', apps)
                    ]),
                    h('a.jd-home-files', { href: '/drive/' }, [
                        Icons.get('drive'),
                        Msg.jd_homeFiles
                    ])
                ]),
                Pages.infopageFooter()
            ])
        ];
    };
});
