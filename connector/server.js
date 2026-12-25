// SPDX-License-Identifier: AGPL-3.0-or-later
// JezoDrive connector for Claude: an MCP server (Streamable HTTP) with its
// own single-user OAuth sign-in. Runs next to CryptPad behind nginx:
//   /claude/mcp                MCP endpoint
//   /claude/oauth/*            OAuth endpoints and the sign-in page
//   /.well-known/oauth-*       discovery documents
'use strict';
const path = require('path');
const express = require('express');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { authorizationHandler } = require('@modelcontextprotocol/sdk/server/auth/handlers/authorize.js');
const { tokenHandler } = require('@modelcontextprotocol/sdk/server/auth/handlers/token.js');
const { clientRegistrationHandler } = require('@modelcontextprotocol/sdk/server/auth/handlers/register.js');
const { revocationHandler } = require('@modelcontextprotocol/sdk/server/auth/handlers/revoke.js');
const { metadataHandler } = require('@modelcontextprotocol/sdk/server/auth/handlers/metadata.js');
const { requireBearerAuth } = require('@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js');
const { Provider } = require('./lib/auth');
const Render = require('./lib/render');
const { Drive } = require('./lib/drive');
const { createServer } = require('./lib/tools');
const store = require('./lib/store');
const Office = require('./lib/office');
const { createReadable } = require('./lib/readable');

const settings = (env = process.env) => {
    const fallback = env.MAIN_DOMAIN ? `https://${env.MAIN_DOMAIN}` : '';
    const publicUrl = String(env.JD_PUBLIC_URL || fallback).replace(/\/+$/, '');
    if (!/^https?:\/\/[^/]+$/.test(publicUrl)) { throw new Error('Set JD_PUBLIC_URL to the site address, e.g. https://jezodrive.duckdns.org'); }
    const dataDir = env.JD_CONNECTOR_DATA || '/var/lib/jezodrive-connector';
    return {
        publicUrl,
        wsUrl: env.JD_WS_URL || 'ws://127.0.0.1:3000/cryptpad_websocket',
        // CryptPad's own HTTP server, for /api/config (the owner's key)
        apiBase: String(env.JD_API_BASE || (env.JD_WS_URL || 'ws://127.0.0.1:3000/cryptpad_websocket')
            .replace(/^ws(s?):/, 'http$1:').replace(/\/cryptpad_websocket\/?$/, '')).replace(/\/+$/, ''),
        dataDir,
        configFile: path.join(dataDir, 'config.json'),
        stateFile: path.join(dataDir, 'state.json'),
        host: env.JD_CONNECTOR_HOST || '127.0.0.1',
        port: Number(env.JD_CONNECTOR_PORT || 3100),
        redirectHosts: String(env.JD_REDIRECT_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean),
        render: {
            enabled: env.JD_RENDER !== 'off',
            // Diagram pictures need far less than the slide app. On a small
            // server (slides off) Chromium closes right after each picture.
            diagrams: env.JD_DIAGRAM_PICTURES !== 'off',
            small: env.JD_RENDER === 'off',
            chromiumPath: env.JD_CHROMIUM || undefined,
            // On the server, Chromium reaches the site through local nginx.
            hostsToLocal: env.JD_RENDER_LOCAL === 'on' ? [env.MAIN_DOMAIN, env.SANDBOX_DOMAIN, env.EMBED_DOMAIN].filter(Boolean) : [],
        },
    };
};

const createApp = (s, log = console.log) => {
    const getConfig = store.watched(s.configFile, {});
    let drive = null;
    let driveLink = null;
    const getDrive = () => {
        const link = getConfig().folderLink || null;
        if (!drive || link !== driveLink) {
            if (drive) { drive.close(); }
            drive = new Drive({ origin: s.publicUrl, wsUrl: s.wsUrl, folderLink: link, log });
            driveLink = link;
        }
        return drive;
    };

    const base = `${s.publicUrl}/claude`;
    const provider = new Provider({
        file: s.stateFile, getConfig, loginPath: '/claude/oauth/login', redirectHosts: s.redirectHosts, log,
    });
    const issuer = s.publicUrl; // no trailing slash, as RFC 8414 examples
    const oauthMetadata = {
        issuer,
        authorization_endpoint: `${base}/oauth/authorize`,
        token_endpoint: `${base}/oauth/token`,
        registration_endpoint: `${base}/oauth/register`,
        revocation_endpoint: `${base}/oauth/revoke`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['client_secret_post', 'none'],
        revocation_endpoint_auth_methods_supported: ['client_secret_post'],
    };
    const resourceMetadata = {
        resource: `${base}/mcp`,
        authorization_servers: [issuer],
        resource_name: 'JezoDrive',
    };
    const prmUrl = `${s.publicUrl}/.well-known/oauth-protected-resource/claude/mcp`;

    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', 'loopback');
    const publicHost = new URL(s.publicUrl).hostname;
    app.use((req, res, next) => {
        if (req.hostname !== publicHost) { return void res.status(404).end(); }
        next();
    });

    app.use('/.well-known/oauth-protected-resource/claude/mcp', metadataHandler(resourceMetadata));
    app.use('/.well-known/oauth-protected-resource', metadataHandler(resourceMetadata));
    app.use('/.well-known/oauth-authorization-server', metadataHandler(oauthMetadata));

    app.use('/claude/oauth/authorize', authorizationHandler({ provider }));
    app.use('/claude/oauth/token', tokenHandler({ provider }));
    app.use('/claude/oauth/register', clientRegistrationHandler({ clientsStore: provider.clientsStore }));
    app.use('/claude/oauth/revoke', revocationHandler({ provider }));
    app.post('/claude/oauth/login', express.urlencoded({ extended: false, limit: '8kb' }), (req, res) => provider.login(req, res));

    const bearer = requireBearerAuth({ verifier: provider, resourceMetadataUrl: prmUrl });
    app.post('/claude/mcp', bearer, express.json({ limit: '8mb' }), async (req, res) => {
        const server = createServer(getDrive, s.render);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on('close', () => { transport.close(); server.close(); });
        try {
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        } catch (e) {
            log('mcp error', e && e.message);
            if (!res.headersSent) { res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null }); }
        }
    });
    const notAllowed = (req, res) => res.status(405).set('Allow', 'POST')
        .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
    app.get('/claude/mcp', bearer, notAllowed);
    app.delete('/claude/mcp', bearer, notAllowed);

    app.get('/claude/health', (req, res) => {
        const c = getConfig();
        res.set('Cache-Control', 'no-store').json({ ok: true, password: Boolean(c.passwordHash), folder: Boolean(c.folderLink) });
    });

    // Deploy check for slide previews: starts Chromium inside this service's
    // sandbox and loads the site. Only for direct local calls (not via nginx).
    app.get('/claude/health/render', async (req, res) => {
        const local = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');
        if (!local || req.get('x-forwarded-for')) { return res.status(404).type('text').send('Not found'); }
        if (s.render.enabled === false && s.render.diagrams === false) { return res.json({ ok: true, render: 'off' }); }
        try {
            const out = Object.assign({ ok: true }, s.render.enabled === false ? { render: 'diagrams only' } : await Render.selfTest(`${s.publicUrl}/`, s.render));
            // and a diagram picture with draw.io's viewer (check_document)
            try {
                const xml = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="ok" style="rounded=1;" vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>';
                const pic = await Render.renderDiagram(xml, 1, s.render);
                out.diagram = pic.images.length ? 'ok' : 'no picture';
            } catch (e) { out.diagram = String(e.message).split('\n')[0]; }
            res.set('Cache-Control', 'no-store').json(out);
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message).split('\n')[0] });
        }
    });

    // Readable copy of the owner's drive for the MEGA backup (lib/readable.js).
    // The body is streamed to disk, so no body parser here.
    const readable = createReadable({ dataDir: s.dataDir, apiBase: s.apiBase, log });
    app.get('/claude/readable/status', readable.status);
    app.post('/claude/readable', readable.upload);

    app.use((req, res) => res.status(404).type('text').send('Not found'));
    return { app, provider, getDrive };
};

if (require.main === module) {
    const s = settings();
    const log = (...a) => console.log(new Date().toISOString(), ...a);
    const { app, getDrive } = createApp(s, log);
    // CryptPad's own workers use ports 3000-3041 (config/infra.js).
    app.listen(s.port, s.host, (err) => {
        if (err) { console.error(`Cannot listen on ${s.host}:${s.port}: ${err.message}`); process.exit(1); }
        log(`JezoDrive connector on http://${s.host}:${s.port}, public ${s.publicUrl}/claude/mcp`);
        // Ready before the first call: the connection and the folder, then the
        // Office editors' compiled code (only after an update of either).
        setTimeout(() => {
            getDrive().folder().catch(() => {})
                .then(() => Office.warmUp()).then(() => Office.release()).catch((e) => log('office warm-up', e.message));
        }, 5000).unref();
    });
    // Stop at once on systemctl stop/restart; close Chromium first if it runs.
    const stop = () => {
        setTimeout(() => process.exit(0), 3000).unref();
        Render.close().finally(() => process.exit(0));
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
}

module.exports = { createApp, settings };
