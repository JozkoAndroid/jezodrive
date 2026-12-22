// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// JezoDrive server config. Based on config/config.example.js (CryptPad 2026.10.2).
// Copied to config/config.js on every deploy. Domains and ports live in
// config/infra.js, which is generated from deploy/config/infra.js.template.
// Data lives outside the git checkout, in /var/lib/jezodrive, so a git
// operation in /opt/jezodrive can never touch it.

const DATA = '/var/lib/jezodrive';

module.exports = {
    otpSessionExpiration: undefined, // default: 7*24, in hours
    enforceMFA: undefined, // default: false
    logIP: undefined, // default: false

    // Admins are added through the /install/ link and the admin panel.
    adminKeys: [
    ],

    // Nothing is ever deleted for inactivity: the integrated eviction stays
    // off (server.js treats undefined as "disabled"), so inactiveTime and
    // accountRetentionTime are never used.
    inactiveTime: undefined,
    accountRetentionTime: undefined,
    disableIntegratedEviction: undefined,
    // A deleted document, file or account (emptied trash, "Delete for
    // everyone", Admin > Overview > Delete) waits in data/archive for 14 days
    // and can be restored (Admin > Overview). jezodrive-purge-deleted.timer
    // then removes it; the next backup removes it from MEGA (docs/STORAGE.md).
    archiveRetentionTime: 14,

    // Single-owner instance: allow bigger files (PDF, PPTX) and a large drive.
    // nginx allows request bodies up to 150 MB (deploy/nginx).
    maxUploadSize: 100 * 1024 * 1024,
    premiumUploadSize: undefined,
    // Storage limit of an account the admin has not given its own limit
    // (Admin > Overview sets each one; together they stay within the 15 GB
    // total in customize/application_config.js). docs/STORAGE.md explains
    // the numbers. A limit of 1 TB or more shows no bar, only "X used".
    defaultStorageLimit: 1024 * 1024 * 1024,
    // No "Donate" button under the storage bar (it opens CryptPad's donation
    // page, which confuses students; credit stays in the About page).
    removeDonateButton: true,

    filePath: DATA + '/datastore/',
    archivePath: DATA + '/data/archive',
    pinPath: DATA + '/data/pins',
    taskPath: DATA + '/data/tasks',
    blockPath: DATA + '/block',
    blobPath: DATA + '/blob',
    blobStagingPath: DATA + '/data/blobstage',
    decreePath: DATA + '/data/decrees',
    logPath: DATA + '/data/logs',
    // Not in config.example.js, but cryptpad-server reads them and would
    // otherwise default to ./data inside the code checkout.
    basePath: DATA + '/data',
    logoPath: DATA + '/data/logo',
    challengePath: DATA + '/data/challenges',

    logToStdout: false,
    logLevel: 'info',
    logFeedback: false,

    // One worker per pool (1 CPU; see config/infra.js.template). The server
    // reads "storage-http", not "http-storage" as in config.example.js.
    maxWorkers: {
        "core": 1,
        "storage": 1,
        "http": 1,
        "storage-http": 1,
    },
    maxJobs: {
        "core": 10,
        "storage": 10,
        "http": 10,
        "http-storage": 10,
    },

    installMethod: 'unspecified',
};
