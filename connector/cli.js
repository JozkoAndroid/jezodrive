#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Owner commands for the connector. On the server run them through the
// wrapper: sudo jezodrive-connector <command>
//   set-password   choose the password you type when Claude connects
//   set-folder     paste the edit link of your "Claude" shared folder
//   sign-out       disconnect every Claude client
//   status         show what is set up
// Secrets are typed here, on the server, never in a chat.
'use strict';
const readline = require('readline');
const { settings } = require('./server');
const { hashPassword } = require('./lib/auth');
const { Drive } = require('./lib/drive');
const store = require('./lib/store');

// Piped input (tests, scripts): one answer per line.
let piped;
const pipedLine = () => {
    if (!piped) {
        const lines = [];
        const waiting = [];
        let ended = false;
        const rl = readline.createInterface({ input: process.stdin });
        rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
        rl.on('close', () => { ended = true; while (waiting.length) { waiting.shift()(''); } });
        piped = () => new Promise((res) => (lines.length ? res(lines.shift()) : ended ? res('') : waiting.push(res)));
    }
    return piped();
};

const ask = (question, hidden) => new Promise((resolve) => {
    if (!process.stdin.isTTY) {
        process.stdout.write(question);
        pipedLine().then((l) => { process.stdout.write('\n'); resolve(l); });
        return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
        rl._writeToOutput = (str) => { if (str.includes(question)) { rl.output.write(question); } };
    }
    rl.question(question, (answer) => {
        rl.close();
        if (hidden) { process.stdout.write('\n'); }
        resolve(answer);
    });
});

const main = async () => {
    const s = settings();
    const cmd = process.argv[2];
    const config = store.load(s.configFile, {});

    if (cmd === 'set-password') {
        const a = await ask('New connector password (at least 12 characters, not shown): ', true);
        if (a.length < 12) { throw new Error('Too short: use at least 12 characters.'); }
        const b = await ask('Type it again: ', true);
        if (a !== b) { throw new Error('The two passwords are different. Nothing changed.'); }
        config.passwordHash = hashPassword(a);
        store.save(s.configFile, config);
        console.log('Password saved. Claude clients that are already connected stay connected (use sign-out to disconnect them).');
        return;
    }

    if (cmd === 'set-folder') {
        console.log('In JezoDrive: right-click your "Claude" shared folder > Share > Link > Edit, then Copy link.');
        const link = (await ask('Paste the folder link here (not shown): ', true)).trim();
        let url;
        try { url = new URL(link); } catch (e) { throw new Error('That is not a link. Nothing changed.'); }
        if (url.origin !== new URL(s.publicUrl).origin) { throw new Error(`The link must start with ${s.publicUrl}. Nothing changed.`); }
        if (!/^#\/\d+\/drive\/edit\//.test(url.hash)) {
            throw new Error('That is not an edit link to a shared folder (it should contain "/drive/edit/"). Nothing changed.');
        }
        process.stdout.write('Checking the folder... ');
        const drive = new Drive({ origin: s.publicUrl, wsUrl: s.wsUrl, folderLink: link });
        try {
            const docs = await drive.list();
            console.log(`OK, ${docs.length} document${docs.length === 1 ? '' : 's'} in it.`);
        } finally { drive.close(); }
        config.folderLink = link;
        store.save(s.configFile, config);
        console.log('Folder saved. Claude now works in this folder.');
        return;
    }

    if (cmd === 'sign-out') {
        store.save(s.stateFile, { clients: {}, tokens: {} });
        console.log('All Claude clients are signed out. Restart the connector to apply: sudo systemctl restart jezodrive-connector');
        return;
    }

    if (cmd === 'status') {
        const state = store.load(s.stateFile, { clients: {}, tokens: {} });
        const live = Object.values(state.tokens || {}).filter((t) => t.kind === 'refresh' && t.exp * 1000 > Date.now()).length;
        console.log(`Connector address (add this in Claude): ${s.publicUrl}/claude/mcp`);
        console.log(`Password: ${config.passwordHash ? 'set' : 'NOT SET (run set-password)'}`);
        console.log(`Claude folder: ${config.folderLink ? 'set' : 'NOT SET (run set-folder)'}`);
        console.log(`Connected clients: ${live}`);
        return;
    }

    console.log('Usage: jezodrive-connector set-password | set-folder | sign-out | status');
    process.exitCode = cmd ? 1 : 0;
};

main().then(() => process.exit(process.exitCode || 0), (e) => { console.error(e.message || e); process.exit(1); });
