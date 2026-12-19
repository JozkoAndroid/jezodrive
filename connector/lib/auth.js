// SPDX-License-Identifier: AGPL-3.0-or-later
// Single-user OAuth 2.1 for the connector: Claude registers itself (dynamic
// client registration), the owner signs in once with the connector password,
// and Claude gets short-lived access tokens plus a refresh token.
'use strict';
const crypto = require('crypto');
const { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError } =
    require('@modelcontextprotocol/sdk/server/auth/errors.js');
const store = require('./store');

const ACCESS_TTL = 60 * 60;              // 1 hour
const REFRESH_TTL = 60 * 60 * 24 * 60;   // 60 days, renewed on every use
const CODE_TTL = 5 * 60;
const PENDING_TTL = 30 * 60;           // an open sign-in page
const REFRESH_GRACE = 2 * 60;          // an old refresh token after rotation
const MAX_CLIENTS = 50;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

const now = () => Math.floor(Date.now() / 1000);
const random = () => crypto.randomBytes(32).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('base64url');

// Claude (web, desktop, mobile) calls back on claude.ai or claude.com;
// Claude Code and other local clients call back on the loopback address.
const DEFAULT_REDIRECT_HOSTS = ['claude.ai', 'claude.com'];
const redirectAllowed = (uri, extraHosts) => {
    let u;
    try { u = new URL(uri); } catch (e) { return false; }
    if (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) { return true; }
    if (u.protocol !== 'https:') { return false; }
    return DEFAULT_REDIRECT_HOSTS.concat(extraHosts || []).includes(u.hostname);
};

// ---------- password (scrypt) ----------

const hashPassword = (pw) => {
    const salt = crypto.randomBytes(16);
    const key = crypto.scryptSync(String(pw), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return `scrypt$15$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
};

const checkPassword = (pw, stored) => {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') { return false; }
    const [, n, r, p, salt, key] = parts;
    const want = Buffer.from(key, 'base64url');
    const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64url'), want.length,
        { N: 1 << Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
    return crypto.timingSafeEqual(want, got);
};

// ---------- sign-in page ----------

// Same look as JezoDrive's own sign-in pages (customize/src/less2/include/
// jd-pages.less .jd_auth): fonts and logo come from the drive (same origin).
// The form posts here and the answer redirects to Claude: browsers check
// form-action on that redirect too, so Claude's origin must be allowed.
// The one inline script picks the theme chosen in JezoDrive (same origin, so
// the same localStorage); its hash is in the policy.
const THEME_SCRIPT = "try{var k='CRYPTPAD_STORE|colortheme',t=localStorage.getItem(k)||localStorage.getItem(k+'_default');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}";
const THEME_HASH = crypto.createHash('sha256').update(THEME_SCRIPT).digest('base64');
const pageCsp = (redirectUri) => `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${THEME_HASH}'; font-src 'self'; img-src 'self'; ` +
    `form-action 'self'${redirectUri ? ' ' + new URL(redirectUri).origin : ''}; frame-ancestors 'none'; base-uri 'none'`;

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// English, German (du) and Slovak (vy), like the drive.
const TEXT = {
    en: {
        title: 'Connect Claude to JezoDrive',
        lead: '{0} wants to read and change the documents in your Claude folder.',
        back: 'After you sign in you go back to {0}.',
        label: 'Connector password',
        hint: 'Not your JezoDrive password. Claude only gets your Claude folder, never your account.',
        button: 'Allow access',
        wrong: 'Wrong password.',
        locked: 'Too many wrong passwords. Wait 15 minutes.',
        noPassword: 'No connector password is set on the server yet.',
        expired: 'This sign-in page has expired. Start connecting again in Claude.',
        unknown: 'Claude is not registered here any more. Start connecting again in Claude.',
        anApp: 'An app',
    },
    de: {
        title: 'Claude mit JezoDrive verbinden',
        lead: '{0} möchte die Dokumente in deinem Claude-Ordner lesen und ändern.',
        back: 'Nach der Anmeldung geht es zurück zu {0}.',
        label: 'Connector-Passwort',
        hint: 'Nicht dein JezoDrive-Passwort. Claude bekommt nur deinen Claude-Ordner, nie dein Konto.',
        button: 'Zugriff erlauben',
        wrong: 'Falsches Passwort.',
        locked: 'Zu viele falsche Passwörter. Warte 15 Minuten.',
        noPassword: 'Auf dem Server ist noch kein Connector-Passwort gesetzt.',
        expired: 'Diese Anmeldeseite ist abgelaufen. Starte die Verbindung in Claude neu.',
        unknown: 'Claude ist hier nicht mehr angemeldet. Starte die Verbindung in Claude neu.',
        anApp: 'Eine App',
    },
    sk: {
        title: 'Pripojiť Claude k JezoDrive',
        lead: '{0} chce čítať a meniť dokumenty vo vašom priečinku Claude.',
        back: 'Po prihlásení sa vrátite na {0}.',
        label: 'Heslo konektora',
        hint: 'Nie je to vaše heslo do JezoDrive. Claude dostane len váš priečinok Claude, nikdy nie váš účet.',
        button: 'Povoliť prístup',
        wrong: 'Nesprávne heslo.',
        locked: 'Príliš veľa nesprávnych hesiel. Počkajte 15 minút.',
        noPassword: 'Na serveri ešte nie je nastavené heslo konektora.',
        expired: 'Táto prihlasovacia stránka vypršala. Začnite pripájanie v Claude znova.',
        unknown: 'Claude tu už nie je zaregistrovaný. Začnite pripájanie v Claude znova.',
        anApp: 'Aplikácia',
    },
};
// The first of en/de/sk in the browser's Accept-Language, else English.
const pickLang = (req) => {
    const header = String((req && req.headers && req.headers['accept-language']) || '');
    const langs = header.split(',').map((part) => {
        const [tag, q] = part.trim().split(';q=');
        return { l: tag.slice(0, 2).toLowerCase(), q: q === undefined ? 1 : Number(q) || 0 };
    }).sort((a, b) => b.q - a.q);
    const hit = langs.find((x) => TEXT[x.l]);
    return hit ? hit.l : 'en';
};
const fill = (str, value) => str.replace('{0}', value);

// The drive's fonts, the logo as a mask in the text colour, the Studio colours.
const STYLE = `
@font-face { font-family: 'Bricolage Grotesque'; font-weight: 500 700; font-display: swap; src: url("/customize/fonts/BricolageGrotesque-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C4, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: 'Bricolage Grotesque'; font-weight: 500 700; font-display: swap; src: url("/customize/fonts/BricolageGrotesque-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212; }
@font-face { font-family: 'Public Sans'; font-weight: 400 600; font-display: swap; src: url("/customize/fonts/PublicSans-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C4, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: 'Public Sans'; font-weight: 400 600; font-display: swap; src: url("/customize/fonts/PublicSans-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212; }
:root { color-scheme: light; --bg:#fbfaf5; --raise:#fff; --border:#dddbd2; --text:#1b1810; --muted:#5e5b50; --ink:#1b1810; --on-ink:#fbfaf5; --focus:#1b1810; --err:#a3241c; }
:root[data-theme="dark"] { color-scheme: dark; --bg:#12100c; --raise:#1b1914; --border:#38352c; --text:#edebe5; --muted:#a7a59a; --ink:#edebe5; --on-ink:#12100c; --focus:#edd13d; --err:#ff9e94; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; --bg:#12100c; --raise:#1b1914; --border:#38352c; --text:#edebe5; --muted:#a7a59a; --ink:#edebe5; --on-ink:#12100c; --focus:#edd13d; --err:#ff9e94; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--text); font: 16px/1.5 'Public Sans', system-ui, -apple-system, 'Segoe UI', sans-serif; }
main { width: 100%; max-width: 440px; margin: 0 auto; padding: 56px 16px 48px; }
.title { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 8px 0 20px; }
.logo { width: 48px; height: 48px; background-color: var(--ink); -webkit-mask: url("/customize/logo/favicon.svg") center / contain no-repeat; mask: url("/customize/logo/favicon.svg") center / contain no-repeat; }
h1 { margin: 0; font: 600 32px/1.15 'Bricolage Grotesque', system-ui, sans-serif; text-align: center; }
.card { padding: 24px; border: 1px solid var(--border); border-radius: 16px; background: var(--raise); }
.lead { margin: 0 0 16px; color: var(--muted); font-size: 15px; line-height: 1.45; }
label { display: block; margin: 0 0 6px; font-size: 14px; font-weight: 600; }
input { width: 100%; height: 44px; margin: 0; padding: 0 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; font-size: 16px; }
input:focus { border-color: var(--ink); outline: 2px solid var(--focus); outline-offset: 1px; }
.hint { margin: 8px 0 0; color: var(--muted); font-size: 14px; }
button { width: 100%; min-height: 48px; margin: 20px 0 0; padding: 0 16px; border: 0; border-radius: 10px; background: var(--ink); color: var(--on-ink); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { opacity: .9; }
button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.err { margin: 0 0 16px; color: var(--err); font-weight: 600; }
.note { margin: 16px 0 0; color: var(--muted); font-size: 14px; }
@media (max-width: 420px) { .card { padding: 20px 16px; } main { padding-top: 40px; } }
`;

// form: { action, pending, client, redirectHost } or null (message only)
const page = ({ lang = 'en', form, error }) => {
    const t = TEXT[lang] || TEXT.en;
    const body = form ? `<p class="lead">${esc(fill(t.lead, form.client || t.anApp))}</p>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}<form method="post" action="${esc(form.action)}">
<input type="hidden" name="pending" value="${esc(form.pending)}">
<label for="pw">${esc(t.label)}</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus aria-describedby="pw-hint">
<p class="hint" id="pw-hint">${esc(t.hint)}</p>
<button type="submit">${esc(t.button)}</button>
</form>` : `<p class="err" role="alert">${esc(error)}</p>`;
    return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(t.title)}</title>
<script>${THEME_SCRIPT}</script>
<style>${STYLE}</style></head>
<body><main>
<div class="title"><span class="logo" aria-hidden="true"></span><h1>${esc(t.title)}</h1></div>
<div class="card">
${body}
</div>
${form ? `<p class="note">${esc(fill(t.back, form.redirectHost))}</p>` : ''}
</main></body></html>`;
};

// ---------- provider ----------

class Provider {
    // file: path of the JSON state file; getConfig(): { passwordHash }
    constructor({ file, getConfig, loginPath, redirectHosts, log = () => {} }) {
        this.state = store.load(file, { clients: {}, tokens: {} });
        this.save = () => store.save(file, this.state);
        this.getConfig = getConfig;
        this.loginPath = loginPath;
        this.redirectHosts = redirectHosts || [];
        this.log = log;
        // Open sign-in pages and authorization codes live in the state file
        // (signed or hashed), so a restart of the connector (every deploy)
        // does not break a sign-in that is under way.
        if (!this.state.secret) { this.state.secret = random(); }
        if (!this.state.codes) { this.state.codes = {}; }
        this.save();
        this.used = new Map();    // sign-in pages already used, until they expire
        this.fails = [];          // timestamps of wrong passwords
        this.skipLocalPkceValidation = false;
    }

    get clientsStore() {
        return {
            getClient: (id) => this.state.clients[id],
            registerClient: (client) => {
                const uris = client.redirect_uris || [];
                if (!uris.length || !uris.every((u) => redirectAllowed(u, this.redirectHosts))) {
                    throw new InvalidClientMetadataError('This connector only accepts Claude and local (loopback) redirect addresses.');
                }
                const ids = Object.keys(this.state.clients);
                if (ids.length >= MAX_CLIENTS) {
                    // Forget the oldest client that holds no live token.
                    const live = new Set(Object.values(this.state.tokens).map((t) => t.clientId));
                    const old = ids.filter((id) => !live.has(id))
                        .sort((a, b) => this.state.clients[a].client_id_issued_at - this.state.clients[b].client_id_issued_at)[0];
                    if (!old) { throw new InvalidClientMetadataError('Too many connected clients. Disconnect one first.'); }
                    delete this.state.clients[old];
                }
                this.state.clients[client.client_id] = client;
                this.save();
                this.log('registered client', client.client_name || client.client_id);
                return client;
            },
        };
    }

    _sweep() {
        const t = now();
        for (const [k, exp] of this.used) { if (exp < t) { this.used.delete(k); } }
        let changed = false;
        for (const [k, v] of Object.entries(this.state.tokens)) {
            if (v.exp < t) { delete this.state.tokens[k]; changed = true; }
        }
        for (const [k, v] of Object.entries(this.state.codes)) {
            if (v.exp < t) { delete this.state.codes[k]; changed = true; }
        }
        if (changed) { this.save(); }
    }

    // The sign-in form carries its own request, signed with the state secret.
    _sign(data) {
        const body = Buffer.from(JSON.stringify(data)).toString('base64url');
        const mac = crypto.createHmac('sha256', this.state.secret).update(body).digest('base64url');
        return `${body}.${mac}`;
    }

    _unsign(token) {
        const [body, mac] = String(token || '').split('.');
        if (!body || !mac) { return null; }
        const want = crypto.createHmac('sha256', this.state.secret).update(body).digest();
        const got = Buffer.from(mac, 'base64url');
        if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) { return null; }
        try {
            const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
            return data && data.exp >= now() ? data : null;
        } catch (e) { return null; }
    }

    async authorize(client, params, res) {
        this._sweep();
        const pending = this._sign({
            id: random().slice(0, 16), clientId: client.client_id, exp: now() + PENDING_TTL,
            redirectUri: params.redirectUri, codeChallenge: params.codeChallenge, state: params.state,
            scopes: params.scopes || [], resource: params.resource ? params.resource.href : undefined,
        });
        const lang = pickLang(res.req);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Security-Policy', pageCsp(params.redirectUri));
        res.setHeader('X-Frame-Options', 'DENY');
        res.type('html').send(page({ lang, form: {
            action: this.loginPath, pending, client: client.client_name,
            redirectHost: new URL(params.redirectUri).host,
        } }));
    }

    // POST from the sign-in page.
    login(req, res) {
        this._sweep();
        const lang = pickLang(req);
        const t = TEXT[lang];
        const { pending, password } = req.body || {};
        const p = this._unsign(pending);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Security-Policy', pageCsp(p && p.redirectUri));
        res.setHeader('X-Frame-Options', 'DENY');
        if (!p || this.used.has(p.id)) { return void res.status(400).type('html').send(page({ lang, error: t.expired })); }
        const client = this.state.clients[p.clientId];
        if (!client) { return void res.status(400).type('html').send(page({ lang, error: t.unknown })); }
        const show = (error, status) => res.status(status).type('html').send(page({ lang, error, form: {
            action: this.loginPath, pending, client: client.client_name,
            redirectHost: new URL(p.redirectUri).host,
        } }));

        const ms = Date.now();
        this.fails = this.fails.filter((f) => ms - f < LOCK_MS);
        if (this.fails.length >= MAX_FAILS) { return void show(t.locked, 429); }
        const { passwordHash } = this.getConfig();
        if (!passwordHash) { return void show(t.noPassword, 503); }
        if (!checkPassword(password || '', passwordHash)) {
            this.fails.push(ms);
            this.log('wrong password');
            return void show(t.wrong, 401);
        }
        this.fails = [];
        this.used.set(p.id, p.exp);
        const code = random();
        this.state.codes[sha(code)] = {
            clientId: client.client_id, challenge: p.codeChallenge,
            redirectUri: p.redirectUri, resource: p.resource,
            scopes: p.scopes || [], exp: now() + CODE_TTL,
        };
        this.save();
        const back = new URL(p.redirectUri);
        back.searchParams.set('code', code);
        if (p.state !== undefined) { back.searchParams.set('state', p.state); }
        this.log('signed in', client.client_name || client.client_id);
        res.redirect(302, back.href);
    }

    async challengeForAuthorizationCode(client, code) {
        const c = this.state.codes[sha(code)];
        if (!c || c.clientId !== client.client_id || c.exp < now()) { throw new InvalidGrantError('Invalid or expired authorization code'); }
        return c.challenge;
    }

    _issue(clientId, scopes, resource) {
        const access = random();
        const refresh = random();
        const t = now();
        this.state.tokens[sha(access)] = { kind: 'access', clientId, scopes, resource, exp: t + ACCESS_TTL };
        this.state.tokens[sha(refresh)] = { kind: 'refresh', clientId, scopes, resource, exp: t + REFRESH_TTL };
        this.save();
        return { access_token: access, token_type: 'bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: (scopes || []).join(' ') || undefined };
    }

    async exchangeAuthorizationCode(client, code, verifier, redirectUri) {
        const key = sha(code);
        const c = this.state.codes[key];
        delete this.state.codes[key]; // single use (saved by _issue)
        if (!c || c.clientId !== client.client_id || c.exp < now()) { throw new InvalidGrantError('Invalid or expired authorization code'); }
        if (redirectUri && redirectUri !== c.redirectUri) { throw new InvalidGrantError('redirect_uri does not match'); }
        return this._issue(client.client_id, c.scopes, c.resource);
    }

    async exchangeRefreshToken(client, refreshToken) {
        this._sweep();
        const key = sha(refreshToken);
        const t = this.state.tokens[key];
        if (!t || t.kind !== 'refresh' || t.clientId !== client.client_id) { throw new InvalidGrantError('Invalid refresh token'); }
        // Rotate, but let the old token work for 2 more minutes: if the answer
        // to this request is lost (network, restart), Claude can ask again
        // instead of having to sign in again.
        if (!t.rotated) { t.rotated = true; t.exp = Math.min(t.exp, now() + REFRESH_GRACE); }
        return this._issue(client.client_id, t.scopes, t.resource);
    }

    async verifyAccessToken(token) {
        const t = this.state.tokens[sha(token)];
        if (!t || t.kind !== 'access' || t.exp < now()) { throw new InvalidTokenError('Invalid or expired token'); }
        return { token, clientId: t.clientId, scopes: t.scopes || [], expiresAt: t.exp, resource: t.resource ? new URL(t.resource) : undefined };
    }

    async revokeToken(client, { token }) {
        const key = sha(token);
        const t = this.state.tokens[key];
        if (t && t.clientId === client.client_id) { delete this.state.tokens[key]; this.save(); }
    }

    // Sign every client out (CLI: "jezodrive-connector sign-out").
    revokeAll() {
        this.state.tokens = {};
        this.state.clients = {};
        this.save();
    }
}

module.exports = { Provider, hashPassword, checkPassword, redirectAllowed };
