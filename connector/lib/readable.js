// SPDX-License-Identifier: AGPL-3.0-or-later
// Readable copy of the owner's drive (docs/STORAGE.md). The owner's browser
// builds the same zip as Settings > Download my drive (the keys never leave
// it), signs it with the account key and posts it here. This unpacks it into
// <data>/readable/ (latest copy only) and the nightly backup copies that
// folder to MEGA (jezodrive-backups/readable/). Only the instance owner (the
// admin keys in /api/config) can upload.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { Unzip, UnzipInflate } = require('fflate');

const MAX_ZIP = 1024 ** 3;          // upload, 1 GiB (nginx allows the same)
const MAX_TOTAL = 4 * 1024 ** 3;    // unpacked
const MAX_FILES = 50000;
const WINDOW_MS = 15 * 60 * 1000;   // signed time must be this close to now
const CONFIG_TTL = 5 * 60 * 1000;

// Ed25519 (what CryptPad's nacl.sign uses) with Node's own crypto
const verify = (keyB64, message, sigB64) => {
    try {
        const raw = Buffer.from(String(keyB64), 'base64');
        const sig = Buffer.from(String(sigB64), 'base64');
        if (raw.length !== 32 || sig.length !== 64) { return false; }
        const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' });
        return crypto.verify(null, Buffer.from(message, 'utf8'), key, sig);
    } catch (e) { return false; }
};

// "a/b/c.md" from a zip entry name; null for folders and unsafe names
const safeName = (name) => {
    const n = String(name || '').replace(/\\/g, '/');
    if (!n || n.endsWith('/')) { return null; }
    const parts = n.split('/').filter((p) => p && p !== '.');
    if (!parts.length || parts.some((p) => p === '..' || p.includes('\0') || Buffer.byteLength(p) > 255)) { return null; }
    return parts.join('/');
};

// Streams the zip from disk, so memory stays small whatever its size.
const unpack = (zipFile, dest) => new Promise((resolve, reject) => {
    const uz = new Unzip();
    uz.register(UnzipInflate);
    const open = new Set();
    let files = 0;
    let bytes = 0;
    let failed = null;
    const fail = (e) => { if (!failed) { failed = e; } };
    uz.onfile = (f) => {
        if (failed) { return; }
        const rel = safeName(f.name);
        if (!rel) { return; }
        if (++files > MAX_FILES) { return void fail(new Error('too many files')); }
        const out = path.join(dest, rel);
        if (!out.startsWith(dest + path.sep)) { return void fail(new Error('bad name')); }
        fs.mkdirSync(path.dirname(out), { recursive: true });
        const fd = fs.openSync(out, 'w');
        open.add(fd);
        f.ondata = (err, chunk, final) => {
            if (err) { fail(err); }
            if (!failed && chunk && chunk.length) {
                bytes += chunk.length;
                if (bytes > MAX_TOTAL) { fail(new Error('too big')); } else { fs.writeSync(fd, chunk); }
            }
            if (final || err) { open.delete(fd); fs.closeSync(fd); }
        };
        f.start();
    };
    const done = () => {
        open.forEach((fd) => { try { fs.closeSync(fd); } catch (e) { /* closed */ } });
        if (failed) { reject(failed); } else { resolve({ files, bytes }); }
    };
    const rs = fs.createReadStream(zipFile, { highWaterMark: 256 * 1024 });
    rs.on('data', (c) => {
        try { uz.push(c); } catch (e) { fail(e); }
        if (failed) { rs.destroy(); done(); }
    });
    rs.on('end', () => {
        try { uz.push(new Uint8Array(0), true); } catch (e) { fail(e); }
        done();
    });
    rs.on('error', (e) => { fail(e); done(); });
});

const walk = async (dir, base = dir, out = []) => {
    let list = [];
    try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { return out; }
    for (const d of list) {
        const p = path.join(dir, d.name);
        if (d.isDirectory()) { await walk(p, base, out); } else if (d.isFile()) { out.push(path.relative(base, p)); }
    }
    return out;
};

const hashFile = (file) => new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
});

// Files whose content changed but not their size. MEGA keeps no times or
// hashes, so the backup's size-only sync would miss them: it uploads these
// again by name (jezodrive-backup, --files-from-raw).
const sameSizeChanges = async (oldDir, newDir) => {
    const changed = [];
    for (const rel of await walk(newDir)) {
        const a = path.join(oldDir, rel);
        const b = path.join(newDir, rel);
        let sa;
        try { sa = await fsp.stat(a); } catch (e) { continue; }
        const sb = await fsp.stat(b);
        if (sa.size === sb.size && sa.size > 0 && await hashFile(a) !== await hashFile(b)) { changed.push(rel); }
    }
    return changed;
};

const parseApiConfig = (text) => {
    const m = /return\s*(\{[\s\S]*\})\s*;?\s*\}\s*\)\s*;?\s*$/.exec(String(text));
    return m ? JSON.parse(m[1]) : {};
};

const createReadable = ({ dataDir, apiBase, log = () => {}, now = Date.now, fetchImpl = fetch }) => {
    const dir = path.join(dataDir, 'readable');
    const newDir = path.join(dataDir, 'readable.new');
    const oldDir = path.join(dataDir, 'readable.old');
    const zipFile = path.join(dataDir, 'readable-upload.zip');
    const statusFile = path.join(dataDir, 'readable.json');
    const changedFile = path.join(dataDir, 'readable-changed.txt');
    let busy = false;
    let cached = null;
    let cachedAt = 0;

    const readStatus = () => {
        try { return JSON.parse(fs.readFileSync(statusFile, 'utf8')); } catch (e) { return {}; }
    };
    const ownerKeys = async () => {
        if (!cached || now() - cachedAt > CONFIG_TTL) {
            const res = await fetchImpl(`${apiBase}/api/config`);
            cached = parseApiConfig(await res.text());
            cachedAt = now();
        }
        return Array.isArray(cached.adminKeys) ? cached.adminKeys : [];
    };
    const no = (res, code, error) => res.status(code).set('Cache-Control', 'no-store').json({ error });

    const status = (req, res) => {
        const s = readStatus();
        res.set('Cache-Control', 'no-store').json({ last: s.last || null });
    };

    const upload = async (req, res) => {
        const key = String(req.get('x-jd-key') || '');
        const time = Number(req.get('x-jd-time'));
        const size = Number(req.get('content-length'));
        let keys;
        try { keys = await ownerKeys(); } catch (e) { return no(res, 503, 'The server is not ready. Try again later.'); }
        if (!key || !keys.includes(key)) { return no(res, 403, 'Only the owner of this JezoDrive can do this.'); }
        if (!(Math.abs(now() - time) < WINDOW_MS) || time <= (readStatus().time || 0)) {
            return no(res, 403, 'The request is too old. Check the clock of this device.');
        }
        if (!(size > 0)) { return no(res, 411, 'Size missing.'); }
        if (size > MAX_ZIP) { return no(res, 413, 'The copy is larger than 1 GB.'); }
        // Checked before any byte is stored: only the owner can sign this
        if (!verify(key, `jd-readable-head:${time}:${size}`, req.get('x-jd-sighead'))) { return no(res, 403, 'Wrong signature.'); }
        if (busy) { return no(res, 409, 'A copy is being saved already.'); }
        busy = true;
        // Answered only when the lock is off again, so a retry right after works
        let answer;
        try {
            const h = crypto.createHash('sha256');
            let got = 0;
            const count = new Transform({
                transform(chunk, enc, cb) {
                    got += chunk.length;
                    if (got > size) { return cb(new Error('too big')); }
                    h.update(chunk);
                    cb(null, chunk);
                },
            });
            await pipeline(req, count, fs.createWriteStream(zipFile));
            if (got !== size || !verify(key, `jd-readable:${time}:${h.digest('hex')}`, req.get('x-jd-sig'))) {
                answer = () => no(res, 400, 'The copy did not arrive whole. Try again.');
                return;
            }
            await fsp.rm(newDir, { recursive: true, force: true });
            await fsp.mkdir(newDir, { recursive: true });
            const result = await unpack(zipFile, newDir);
            await fsp.rm(zipFile, { force: true });
            const changed = await sameSizeChanges(dir, newDir);
            if (changed.length) { await fsp.appendFile(changedFile, changed.join('\n') + '\n'); }
            await fsp.rm(oldDir, { recursive: true, force: true });
            if (fs.existsSync(dir)) { await fsp.rename(dir, oldDir); }
            await fsp.rename(newDir, dir);
            await fsp.rm(oldDir, { recursive: true, force: true });
            const failed = Math.max(0, Number(req.get('x-jd-failed')) || 0);
            const s = { last: new Date(now()).toISOString(), time, files: result.files, bytes: result.bytes, failed };
            await fsp.writeFile(statusFile, JSON.stringify(s) + '\n');
            log('readable copy saved', result.files, 'files', result.bytes, 'bytes');
            answer = () => res.set('Cache-Control', 'no-store').json({ ok: true, last: s.last, files: s.files, bytes: s.bytes });
        } catch (e) {
            log('readable copy failed', e && e.message);
            await fsp.rm(newDir, { recursive: true, force: true }).catch(() => {});
            answer = () => { if (!res.headersSent) { no(res, 500, 'The copy could not be saved.'); } };
        } finally {
            await fsp.rm(zipFile, { force: true }).catch(() => {});
            busy = false;
            if (answer) { answer(); }
        }
    };

    return { status, upload };
};

module.exports = { createReadable, verify, safeName, parseApiConfig };
