// SPDX-License-Identifier: AGPL-3.0-or-later
// Single-user OAuth 2.1 for the connector: Claude registers itself (dynamic
// client registration), the owner signs in once with the connector password,
// and Claude gets short-lived access tokens plus a refresh token.
'use strict';
const crypto = require('crypto');
const { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError, InvalidRequestError } =
    require('@modelcontextprotocol/sdk/server/auth/errors.js');
const store = require('./store');

const ACCESS_TTL = 60 * 60;              // 1 hour
const REFRESH_TTL = 60 * 60 * 24 * 60;   // 60 days, renewed on every use
const CODE_TTL = 5 * 60;
const PENDING_TTL = 15 * 60;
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

// The form posts here and the answer redirects to Claude: browsers check
// form-action on that redirect too, so Claude's origin must be allowed.
const pageCsp = (redirectUri) => `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(redirectUri).origin}; frame-ancestors 'none'; base-uri 'none'`;

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const page = ({ action, pending, client, redirectHost, error }) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Connect Claude to JezoDrive</title>
<style>
:root { color-scheme: light dark; --fg:#1d1f23; --bg:#f4f5f7; --card:#fff; --line:#d5d8de; --accent:#2346d8; --err:#b3261e; }
@media (prefers-color-scheme: dark) { :root { --fg:#e8eaee; --bg:#14161a; --card:#1d2026; --line:#353a44; --accent:#8fa6ff; --err:#ffb4ab; } }
* { box-sizing: border-box; }
body { margin:0; min-height:100vh; display:grid; place-items:center; background:var(--bg); color:var(--fg);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; padding:24px; }
main { width:100%; max-width:380px; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:28px; }
h1 { font-size:1.25rem; margin:0 0 8px; }
p { margin:0 0 16px; }
.who { font-size:.9rem; opacity:.8; }
label { display:block; font-weight:600; margin-bottom:6px; }
input { width:100%; font:inherit; padding:10px 12px; border:1px solid var(--line); border-radius:6px; background:transparent; color:inherit; }
input:focus-visible, button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
button { margin-top:16px; width:100%; font:inherit; font-weight:600; padding:10px; border:0; border-radius:6px; background:var(--accent); color:#fff; cursor:pointer; }
@media (prefers-color-scheme: dark) { button { color:#0b1020; } }
.err { color:var(--err); font-weight:600; }
</style></head>
<body><main>
<h1>Connect Claude to JezoDrive</h1>
<p>${esc(client)} wants to read and write the documents in your Claude folder.</p>
<p class="who">After you sign in you go back to <strong>${esc(redirectHost)}</strong>.</p>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="${esc(action)}">
<input type="hidden" name="pending" value="${esc(pending)}">
<label for="pw">Connector password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Allow access</button>
</form>
</main></body></html>`;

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
        this.pending = new Map(); // sign-in forms that are open
        this.codes = new Map();   // authorization codes, by hash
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
        for (const [k, v] of this.pending) { if (v.exp < t) { this.pending.delete(k); } }
        for (const [k, v] of this.codes) { if (v.exp < t) { this.codes.delete(k); } }
        let changed = false;
        for (const [k, v] of Object.entries(this.state.tokens)) {
            if (v.exp < t) { delete this.state.tokens[k]; changed = true; }
        }
        if (changed) { this.save(); }
    }

    async authorize(client, params, res) {
        this._sweep();
        if (this.pending.size > 100) { throw new InvalidRequestError('Too many open sign-in pages. Try again later.'); }
        const id = random();
        this.pending.set(id, { clientId: client.client_id, params, exp: now() + PENDING_TTL });
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Security-Policy', pageCsp(params.redirectUri));
        res.setHeader('X-Frame-Options', 'DENY');
        res.type('html').send(page({
            action: this.loginPath, pending: id,
            client: client.client_name || 'An app',
            redirectHost: new URL(params.redirectUri).host,
        }));
    }

    // POST from the sign-in page.
    login(req, res) {
        this._sweep();
        const { pending: id, password } = req.body || {};
        const p = id && this.pending.get(String(id));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Security-Policy', p ? pageCsp(p.params.redirectUri) : "default-src 'none'");
        if (!p) { return void res.status(400).type('text').send('This sign-in page has expired. Start connecting again from Claude.'); }
        const client = this.state.clients[p.clientId];
        if (!client) { return void res.status(400).type('text').send('Unknown client. Start connecting again from Claude.'); }
        const show = (error, status) => res.status(status).type('html').send(page({
            action: this.loginPath, pending: id, client: client.client_name || 'An app',
            redirectHost: new URL(p.params.redirectUri).host, error,
        }));

        const t = Date.now();
        this.fails = this.fails.filter((f) => t - f < LOCK_MS);
        if (this.fails.length >= MAX_FAILS) { return void show('Too many wrong passwords. Wait 15 minutes.', 429); }
        const { passwordHash } = this.getConfig();
        if (!passwordHash) { return void show('No connector password is set on the server yet.', 503); }
        if (!checkPassword(password || '', passwordHash)) {
            this.fails.push(t);
            this.log('wrong password');
            return void show('Wrong password.', 401);
        }
        this.fails = [];
        this.pending.delete(String(id));
        const code = random();
        this.codes.set(sha(code), {
            clientId: client.client_id, challenge: p.params.codeChallenge,
            redirectUri: p.params.redirectUri, resource: p.params.resource && p.params.resource.href,
            scopes: p.params.scopes || [], exp: now() + CODE_TTL,
        });
        const back = new URL(p.params.redirectUri);
        back.searchParams.set('code', code);
        if (p.params.state !== undefined) { back.searchParams.set('state', p.params.state); }
        this.log('signed in', client.client_name || client.client_id);
        res.redirect(302, back.href);
    }

    async challengeForAuthorizationCode(client, code) {
        const c = this.codes.get(sha(code));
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
        const c = this.codes.get(key);
        this.codes.delete(key); // single use
        if (!c || c.clientId !== client.client_id || c.exp < now()) { throw new InvalidGrantError('Invalid or expired authorization code'); }
        if (redirectUri && redirectUri !== c.redirectUri) { throw new InvalidGrantError('redirect_uri does not match'); }
        return this._issue(client.client_id, c.scopes, c.resource);
    }

    async exchangeRefreshToken(client, refreshToken) {
        this._sweep();
        const key = sha(refreshToken);
        const t = this.state.tokens[key];
        if (!t || t.kind !== 'refresh' || t.clientId !== client.client_id) { throw new InvalidGrantError('Invalid refresh token'); }
        delete this.state.tokens[key]; // rotate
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
