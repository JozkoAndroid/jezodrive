// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end check against a running JezoDrive + connector:
//   JD_PUBLIC_URL=http://localhost:8080 JD_TEST_PASSWORD=... node test/e2e.js
// Walks the same steps Claude does: discovery, registration, sign-in,
// token, MCP calls, refresh. Creates a few test documents in the folder.
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { auth } = require('@modelcontextprotocol/sdk/client/auth.js');

const BASE = process.env.JD_PUBLIC_URL;
const PASSWORD = process.env.JD_TEST_PASSWORD;
const REDIRECT = 'http://127.0.0.1:33418/callback';
const b64url = (b) => b.toString('base64url');
let passed = 0;
const step = async (name, fn) => {
    try { await fn(); passed++; console.log(`PASS ${name}`); } catch (e) { console.log(`FAIL ${name}: ${e.stack || e}`); process.exitCode = 1; throw e; }
};
const form = (o) => new URLSearchParams(o).toString();

(async () => {
    let prm; let asm; let client; let tokens; let mcp;
    await step('unauthenticated MCP call is refused with discovery hint', async () => {
        const r = await fetch(`${BASE}/claude/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        assert.strictEqual(r.status, 401);
        assert.match(r.headers.get('www-authenticate'), /resource_metadata="[^"]+oauth-protected-resource\/claude\/mcp"/);
    });
    await step('discovery documents', async () => {
        prm = await (await fetch(`${BASE}/.well-known/oauth-protected-resource/claude/mcp`)).json();
        assert.strictEqual(prm.resource, `${BASE}/claude/mcp`);
        asm = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
        assert.strictEqual(asm.issuer, prm.authorization_servers[0]);
        assert.deepStrictEqual(asm.code_challenge_methods_supported, ['S256']);
    });
    await step('registration rejects a foreign redirect address', async () => {
        const r = await fetch(asm.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ client_name: 'Evil', redirect_uris: ['https://evil.example/cb'], token_endpoint_auth_method: 'none' }) });
        assert.strictEqual(r.status, 400);
    });
    await step('registration of a loopback client', async () => {
        const r = await fetch(asm.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ client_name: 'E2E test', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none',
                grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
        assert.strictEqual(r.status, 201);
        client = await r.json();
        assert.ok(client.client_id);
    });
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    let code;
    await step('sign-in page, wrong then right password', async () => {
        const url = new URL(asm.authorization_endpoint);
        Object.entries({ response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT, code_challenge: challenge,
            code_challenge_method: 'S256', state: 'st8', resource: prm.resource }).forEach(([k, v]) => url.searchParams.set(k, v));
        const pageRes = await fetch(url);
        // browsers check form-action on the redirect back to the client
        assert.ok(pageRes.headers.get('content-security-policy').includes(`form-action 'self' ${new URL(REDIRECT).origin}`));
        const page = await pageRes.text();
        assert.match(page, /E2E test/);
        assert.match(page, /127\.0\.0\.1:33418/);
        const pending = /name="pending" value="([^"]+)"/.exec(page)[1];
        const action = new URL(/action="([^"]+)"/.exec(page)[1], BASE).href;
        const bad = await fetch(action, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form({ pending, password: 'wrong password!' }) });
        assert.strictEqual(bad.status, 401);
        const good = await fetch(action, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form({ pending, password: PASSWORD }) });
        assert.strictEqual(good.status, 302);
        const back = new URL(good.headers.get('location'));
        assert.strictEqual(`${back.origin}${back.pathname}`, REDIRECT);
        assert.strictEqual(back.searchParams.get('state'), 'st8');
        code = back.searchParams.get('code');
        assert.ok(code);
    });
    await step('code for tokens (PKCE), code is single-use', async () => {
        const body = form({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: client.client_id, redirect_uri: REDIRECT, resource: prm.resource });
        const r = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
        tokens = await r.json();
        assert.strictEqual(r.status, 200, JSON.stringify(tokens));
        assert.ok(tokens.access_token && tokens.refresh_token);
        const again = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
        assert.strictEqual(again.status, 400);
    });
    const connect = async (token) => {
        const c = new Client({ name: 'e2e', version: '1.0.0' });
        await c.connect(new StreamableHTTPClientTransport(new URL(prm.resource), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
        return c;
    };
    const call = async (name, args) => {
        const r = await mcp.callTool({ name, arguments: args });
        const text = r.content.map((c) => c.text).join('');
        if (r.isError) { const e = new Error(text); e.toolError = true; throw e; }
        return text;
    };
    await step('MCP: tools and instructions', async () => {
        mcp = await connect(tokens.access_token);
        const { tools } = await mcp.listTools();
        assert.deepStrictEqual(tools.map((t) => t.name).sort(), ['check_document', 'create_document', 'edit_document', 'list_documents', 'read_document']);
        assert.match(mcp.getInstructions(), /Claude" folder/);
    });
    let id;
    const stamp = Date.now().toString(36);
    await step('MCP: create, list, read', async () => {
        const out = await call('create_document', { type: 'slides', title: `E2E deck ${stamp}`, text: '# Hello\n\n- one\n\n---\n\n# Two', folder: 'E2E' });
        id = /id (\d+)/.exec(out)[1];
        assert.match(out, /Edit link: http/);
        assert.match(out, /Slide check: 2 slides, no problems\./);
        assert.match(await call('list_documents', { query: stamp }), new RegExp(`${id} \\| slides \\| E2E deck`));
        const read = await call('read_document', { document: id });
        assert.match(read, /---\n# Hello\n\n- one\n\n---\n\n# Two$/);
        // by title, without list_documents
        assert.strictEqual(await call('read_document', { document: `E2E deck ${stamp}` }), read);
        await assert.rejects(call('read_document', { document: 'no such title anywhere' }), /No document called/);
    });
    await step('MCP: edit, errors, write, search inside', async () => {
        assert.match(await call('edit_document', { document: id, edits: [{ old_text: '- one', new_text: '- one\n- two' }] }), /Saved 1 edit[\s\S]*Slide check: 2 slides, no problems/);
        await assert.rejects(call('edit_document', { document: id }), /either edits/);
        assert.match(await call('read_document', { document: id }), /- one\n- two/);
        await assert.rejects(call('edit_document', { document: id, edits: [{ old_text: 'missing text', new_text: 'x' }] }), /not found/);
        await assert.rejects(call('read_document', { document: 'https://evil.example/pad/#/2/pad/edit/abc/' }), /Only links from/);
        await call('edit_document', { document: id, text: `# Rewritten ${stamp}\n\nunique-marker-${stamp}` });
        assert.match(await call('list_documents', { query: `unique-marker-${stamp}`, search_text: true }), /unique-marker/);
        assert.match(await call('read_document', { document: 'slides guide' }), /JezoDrive slide format/);
        assert.match(await call('check_document', { document: id }), /1 slide\. Guide check: no problems\./);
        assert.match(await call('edit_document', { document: id, text: '<!-- theme: neon -->\n# A\n\n---\n\nno heading here' }), /Slide check, 2 problems/);
        assert.match(await call('check_document', { document: id }), /unknown theme "neon"[\s\S]*Slide 2: has no "# " heading/);
    });
    if (process.env.JD_RENDER !== 'off') {
        await step('MCP: check_document renders, measures and pictures slides', async () => {
            const long = Array.from({ length: 16 }, (_, i) => `- Point ${i + 1} with quite a few words in it`).join('\n');
            await call('edit_document', { document: id, text: `# Short\n\n---\n\n# Long\n\n${long}\n\n---\n\n# Embed\n\n\`\`\`embed 40\n<p id="p">ok</p><script>nope();</script>\n\`\`\`` });
            const r = await mcp.callTool({ name: 'check_document', arguments: { document: id, pictures: true, slides: [1, 2] } });
            const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
            assert.ok(!r.isError, text);
            assert.match(text, /Slide 2: (text shrunk to \d+%|DOES NOT FIT)/);
            assert.doesNotMatch(text, /Slide 1: (text shrunk|DOES NOT FIT)/);
            assert.match(text, /Script errors: .*nope/);
            const images = r.content.filter((c) => c.type === 'image');
            assert.strictEqual(images.length, 2);
            assert.strictEqual(images[0].mimeType, 'image/jpeg');
            assert.ok(Buffer.from(images[0].data, 'base64').length > 2000);
        });
        await step('MCP: diagrams answer with the quick check; check_document draws them', async () => {
            const title = `E2E diagram ${stamp}`;
            assert.match(await call('create_document', { type: 'diagram', title, text: '# Plan\n- Sell\n  - Price\n- Design' }), /Diagram check: 4 boxes, 3 lines, no problems\./);
            assert.match(await call('edit_document', { document: title, edits: [{ old_text: 'Price', new_text: 'Price list for every class, with the discount for the first fifteen packs' }] }), /Diagram check: 4 boxes/);
            const r = await mcp.callTool({ name: 'check_document', arguments: { document: title } });
            assert.ok(!r.isError, JSON.stringify(r.content).slice(0, 300));
            const images = r.content.filter((c) => c.type === 'image');
            assert.strictEqual(images.length, 1);
            assert.ok(Buffer.from(images[0].data, 'base64').length > 5000);
        });
    }
    if (process.env.JD_TEST_FILE) {
        // An uploaded file in the folder (upload one by hand first), e.g. JD_TEST_FILE=notes.docx
        await step('MCP: read an uploaded file', async () => {
            const list = await call('list_documents', { query: process.env.JD_TEST_FILE });
            const m = /^(\d+) \| uploaded file \|/m.exec(list);
            assert.ok(m, list);
            const r = await mcp.callTool({ name: 'read_document', arguments: { document: m[1] } });
            assert.ok(!r.isError, JSON.stringify(r.content).slice(0, 300));
            assert.ok(r.content.some((c) => (c.type === 'text' && c.text.length > 50) || c.type === 'image'));
        });
    }
    await step('refresh token rotates (the old one still works for 2 minutes)', async () => {
        const r = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id }) });
        const t2 = await r.json();
        assert.strictEqual(r.status, 200, JSON.stringify(t2));
        const reuse = await fetch(asm.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: client.client_id }) });
        // A lost answer must not sign Claude out: the old token works once more.
        assert.strictEqual(reuse.status, 200);
        await mcp.close();
        mcp = await connect(t2.access_token);
        assert.match(await call('list_documents', {}), /E2E deck/);
        await mcp.close();
    });
    await step('SDK OAuth client (what Claude Code uses) discovers and signs in', async () => {
        const mem = {};
        let authUrl;
        const provider = {
            get redirectUrl() { return REDIRECT; },
            get clientMetadata() { return { client_name: 'SDK flow', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }; },
            clientInformation: () => mem.client, saveClientInformation: (c) => { mem.client = c; },
            tokens: () => mem.tokens, saveTokens: (t) => { mem.tokens = t; },
            redirectToAuthorization: (u) => { authUrl = u; },
            saveCodeVerifier: (v) => { mem.verifier = v; }, codeVerifier: () => mem.verifier,
        };
        assert.strictEqual(await auth(provider, { serverUrl: `${BASE}/claude/mcp` }), 'REDIRECT');
        const page = await (await fetch(authUrl)).text();
        const pending = /name="pending" value="([^"]+)"/.exec(page)[1];
        const r = await fetch(new URL(/action="([^"]+)"/.exec(page)[1], BASE), { method: 'POST', redirect: 'manual',
            headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form({ pending, password: PASSWORD }) });
        const sdkCode = new URL(r.headers.get('location')).searchParams.get('code');
        assert.strictEqual(await auth(provider, { serverUrl: `${BASE}/claude/mcp`, authorizationCode: sdkCode }), 'AUTHORIZED');
        mcp = await connect(mem.tokens.access_token);
        assert.match(await call('list_documents', {}), /E2E deck/);
        await mcp.close();
    });
    console.log(`\n${passed} passed`);
})().catch(() => { process.exitCode = 1; });
