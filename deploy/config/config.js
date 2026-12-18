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

    inactiveTime: undefined, // default: 90 days
    archiveRetentionTime: undefined, // default: 15 days
    accountRetentionTime: undefined, // default: keep forever
    disableIntegratedEviction: undefined, // server.js treats undefined as "disabled"

    // Single-owner instance: allow bigger files (PDF, PPTX) and a large drive.
    // nginx allows request bodies up to 150 MB (deploy/nginx).
    maxUploadSize: 100 * 1024 * 1024,
    premiumUploadSize: undefined,
    // No quotas: 1 TB per account is "unlimited" here. The server disk fills
    // long before that; the site check warns at 85% (docs/STORAGE.md).
    // The storage line then shows only "X used" (common-ui-elements.js).
    defaultStorageLimit: 1024 * 1024 * 1024 * 1024,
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

    maxWorkers: {
        "core": 2,
        "storage": 2,
        "http": 2,
        "http-storage": 2,
    },
    maxJobs: {
        "core": 10,
        "storage": 10,
        "http": 10,
        "http-storage": 10,
    },

    installMethod: 'unspecified',
};
