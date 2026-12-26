// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Sign-in for the TV: two fields and one button, made for the remote control.
// OK never signs in before there is a password. Uses the site's own sign-in code.
define([
    '/customize/login.js',
    '/customize/messages.js',
    '/common/common-interface.js',
    '/common/outer/local-store.js',
    '/tv/leave.js'
], function (Login, Messages, UI, LocalStore, leave) {
    var OK = 13, UP = 38, DOWN = 40, BACK = 10009, ESC = 27, DONE = 65376; // DONE: on the TV keyboard
    var open = function () { window.location.replace('/tv/'); };
    if (LocalStore.isLoggedIn()) { return void open(); }

    var $ = function (id) { return document.getElementById(id); };
    var name = $('name'), pass = $('password'), button = $('go');
    var order = [name, pass, button];
    $('title').textContent = button.textContent = Messages.login_login;
    $('name-label').textContent = Messages.login_username;
    $('password-label').textContent = Messages.login_password;

    // A fresh focus opens the TV keyboard
    var focus = function (e) {
        if (document.activeElement === e) { e.blur(); }
        setTimeout(function () { e.focus(); }, 100);
    };
    var keyboardOpen = function () { return window.innerHeight < window.screen.height * 0.85; };
    var signIn = function () {
        if (!name.value) { return void focus(name); }
        if (!pass.value) { return void focus(pass); }
        document.activeElement.blur();
        Login.loginOrRegisterUI({
            uname: name.value,
            passwd: pass.value,
            onOTP: UI.getOTPScreen,
            cb: function () {
                LocalStore.clearLoginToken();
                open();
                return true; // no redirect by the site itself
            }
        });
    };

    var stop = function (e) { e.preventDefault(); e.stopImmediatePropagation(); };
    window.addEventListener('keydown', function (e) {
        var k = e.keyCode;
        var at = order.indexOf(document.activeElement);
        // A message ("wrong password"): OK or Back closes it
        var message = document.querySelector('.alertify button.ok');
        if (message) {
            if (k === OK || k === BACK || k === ESC) { stop(e); message.click(); }
            return;
        }
        // The site's loading or error screen: only Back does something
        var loading = document.querySelector('#cp-loading');
        if (loading && !loading.classList.contains('cp-loading-hidden')) {
            if (k === BACK || k === ESC) { stop(e); window.location.reload(); }
            return;
        }
        if (k === BACK || k === ESC) {
            stop(e);
            if (!keyboardOpen()) { leave(); }
        } else if (at === -1) {
            if (k === OK || k === UP || k === DOWN) { stop(e); focus(name); }
        } else if (k === DOWN || k === UP) {
            stop(e);
            var next = order[at + (k === DOWN ? 1 : -1)];
            if (next) { focus(next); }
        } else if (k === OK || k === DONE) {
            stop(e);
            if (k === OK && at < 2 && keyboardOpen()) { return; } // belongs to the keyboard
            if (at === 2 || (at === 1 && pass.value)) { return void signIn(); }
            if (order[at].value) { focus(pass); } else if (k === OK) { focus(order[at]); }
        }
    }, true);
    button.addEventListener('click', signIn);
    focus(name);
});
