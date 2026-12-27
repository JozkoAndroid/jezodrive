// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The texts of the TV pages. Document types use the site's own names.
define(['/customize/messages.js'], function (Messages) {
    var TEXT = {
        en: {
            starred: 'Starred', folders: 'Folders', emptyFolder: 'This folder is empty.', recent: 'Recent', older: 'Older documents',
            today: 'Today', yesterday: 'Yesterday',
            image: 'Picture', video: 'Video', audio: 'Sound', pdf: 'PDF', file: 'File',
            empty: 'No documents yet. Create one on your computer or phone and it shows up here.',
            offline: 'No connection to JezoDrive.', pressOk: 'Press OK to try again.',
            slow: 'This is taking longer than usual.',
            password: 'This document has a password. Open it on your computer or phone.',
            gone: 'This document cannot be opened. It may have been deleted.',
            unknown: 'The TV cannot show this kind of file. Open it on your computer or phone.',
            again: 'Try again', list: 'Back to the list',
            back: 'Back', toList: 'List', zoom: 'Zoom', nextSheet: 'Next sheet', play: 'Play or pause', turn: 'Turn the page'
        },
        de: {
            starred: 'Mit Stern', folders: 'Ordner', emptyFolder: 'Dieser Ordner ist leer.', recent: 'Zuletzt verwendet', older: 'Ältere Dokumente',
            today: 'Heute', yesterday: 'Gestern',
            image: 'Bild', video: 'Video', audio: 'Ton', pdf: 'PDF', file: 'Datei',
            empty: 'Noch keine Dokumente. Erstelle eins am Computer oder Handy, dann erscheint es hier.',
            offline: 'Keine Verbindung zu JezoDrive.', pressOk: 'Drücke OK für einen neuen Versuch.',
            slow: 'Das dauert länger als sonst.',
            password: 'Dieses Dokument hat ein Passwort. Öffne es am Computer oder Handy.',
            gone: 'Dieses Dokument lässt sich nicht öffnen. Vielleicht wurde es gelöscht.',
            unknown: 'Der Fernseher kann diese Datei nicht zeigen. Öffne sie am Computer oder Handy.',
            again: 'Nochmal versuchen', list: 'Zurück zur Liste',
            back: 'Zurück', toList: 'Liste', zoom: 'Zoom', nextSheet: 'Nächstes Blatt', play: 'Start oder Pause', turn: 'Blättern'
        },
        sk: {
            starred: 'S hviezdičkou', folders: 'Priečinky', emptyFolder: 'Tento priečinok je prázdny.', recent: 'Nedávne', older: 'Staršie dokumenty',
            today: 'Dnes', yesterday: 'Včera',
            image: 'Obrázok', video: 'Video', audio: 'Zvuk', pdf: 'PDF', file: 'Súbor',
            empty: 'Zatiaľ žiadne dokumenty. Vytvorte ho v počítači alebo mobile a zobrazí sa tu.',
            offline: 'JezoDrive je nedostupný.', pressOk: 'Stlačte OK a skúste to znova.',
            slow: 'Trvá to dlhšie ako zvyčajne.',
            password: 'Tento dokument má heslo. Otvorte ho v počítači alebo mobile.',
            gone: 'Tento dokument sa nedá otvoriť. Možno bol vymazaný.',
            unknown: 'Televízor nevie zobraziť tento súbor. Otvorte ho v počítači alebo mobile.',
            again: 'Skúsiť znova', list: 'Späť na zoznam',
            back: 'Späť', toList: 'Zoznam', zoom: 'Priblížiť', nextSheet: 'Ďalší hárok', play: 'Spustiť alebo pozastaviť', turn: 'Listovať'
        }
    };
    var lang = (Messages._languageUsed || 'en').slice(0, 2);
    var words = TEXT[lang] || TEXT.en;
    words.lang = TEXT[lang] ? lang : 'en';
    // "5 documents", in Slovak with three forms
    words.count = function (n) {
        var w = { en: ['Empty', 'document', 'documents'], de: ['Leer', 'Dokument', 'Dokumente'], sk: ['Prázdny', 'dokument', 'dokumentov'] }[words.lang];
        if (!n) { return w[0]; }
        return n + ' ' + (n === 1 ? w[1] : (words.lang === 'sk' && n < 5) ? 'dokumenty' : w[2]);
    };
    return words;
});
