// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// Slovak texts for JezoDrive features (formal "vy", like CryptPad's Slovak).
define(['/common/translations/messages.sk.js'], function (Messages) {
    Messages.jd_slideTooFull = "Na snímke {0} je priveľa obsahu, aj s menším písmom. Rozdeľte ju alebo ju skráťte.";
    Messages.jd_slidePreparingPrint = "Pripravujú sa interaktívne časti na tlač...";
    Messages.jd_slideDesign = "Dizajn";
    Messages.jd_slideTheme = "Téma prezentácie";
    Messages.jd_slideThemeHint = "Predvolená téma používa vaše farby textu a pozadia.";
    Messages.jd_slideLayout = "Rozloženie snímky {0}";
    Messages.jd_slideLayoutHint = "Stĺpce sa rozdelia tam, kde napíšete <!-- column -->. Obrázok vľavo a vpravo dá prvý obrázok na jednu stranu.";
    Messages.jd_theme_default = "Predvolená";
    Messages.jd_theme_paper = "Papier";
    Messages.jd_theme_midnight = "Polnoc";
    Messages.jd_theme_chalk = "Tabuľa";
    Messages.jd_theme_bold = "Výrazná";
    Messages.jd_layout_default = "Normálne";
    Messages.jd_layout_title = "Nadpis";
    Messages.jd_layout_columns = "Stĺpce";
    Messages.jd_layout_image_left = "Obrázok vľavo";
    Messages.jd_layout_image_right = "Obrázok vpravo";
    Messages.jd_slideFilmstrip = "Snímky";
    Messages.jd_slideEdit = "Upraviť";
    Messages.jd_slidePreview = "Náhľad";
    Messages.jd_slidePresent = "Prezentovať";
    Messages.jd_pdfSaving = "Ukladá sa…";
    Messages.jd_slideN = "Snímka {0}";

    // Studio drive
    Messages.jd_drive_continue = "Pokračujte tam, kde ste prestali";
    Messages.jd_drive_recentFiles = "Nedávne súbory";
    Messages.fm_rootName = "Moje súbory";

    Messages.jd_basedOn = "Založené na {0}";
    Messages.jd_aboutOffice = "Kancelárske editory sú založené na {0}, ktorý je založený na {1}. Licencie: {2}.";
    Messages.jd_officeSource = "zdrojový kód kancelárskych editorov";

    Messages.jd_upload = "Nahrať";

    // Every app: the File menu entry for PDF (customize/jd-print.js)
    Messages.printText = "Uložiť ako PDF alebo vytlačiť";
    Messages.jd_savePdf = "Uložiť ako PDF";

    // Settings (www/settings/inner.js)
    Messages.jd_settings_general = "Všeobecné";
    Messages.jd_settings_account = "Účet";
    Messages.jd_settings_documents = "Dokumenty";
    Messages.jd_settings_notifications = "Upozornenia";
    Messages.jd_settings_advanced = "Rozšírené";
    Messages.jd_settings_h_apps = "Aplikácie";
    Messages.jd_settings_h_security = "Zabezpečenie";
    Messages.jd_settings_h_danger = "";
    Messages.jd_settings_h_people = "Kontakty a profil";
    Messages.jd_settings_h_editing = "Editory";
    Messages.jd_settings_h_files = "Súbory";
    Messages.jd_settings_h_data = "Údaje";
    Messages.jd_settings_appsHint = "Otvárajte súbory Word, Excel, PowerPoint, PDF a textové súbory priamo z počítača alebo telefónu. Aplikácie sa aktualizujú samy.";
    Messages.jd_downloadWindows = "Stiahnuť pre Windows";
    Messages.jd_downloadAndroid = "Stiahnuť pre Android";
    Messages.jd_publicProfile = "Verejný profil";
    Messages.jd_themeAuto = "Automaticky";

    // JezoDrive: invite only (deploy-steps.sh closes registration)
    Messages.register_registrationIsClosed = "JezoDrive je len na pozvánku. Požiadaj toho, kto ho spravuje, o odkaz s pozvánkou.";

    Messages.jd_storageUsed = "Využité: {0}";

    // Loading screen footer, same words as the placeholder in pre-loading.js
    Messages.loading_encrypted = "End-to-end šifrované";

    // Kanban: one word for a column everywhere ("stĺpec", as in "Nový stĺpec");
    // CryptPad mixed nástenka, tabuľka and a misspelled "tabulu"
    Messages.kanban_editBoard = "Upraviť tento stĺpec";
    Messages.kanban_moveBoardRight = "Posunúť stĺpec doprava";
    Messages.kanban_moveBoardLeft = "Posunúť stĺpec doľava";

    Messages.jd_homeLine = "Dokumenty, tabuľky, prezentácie a formuláre, ktoré upravujete spoločne.";
    Messages.jd_homeFiles = "Moje súbory";
    // Markdown slides had the same name as PowerPoint presentations
    Messages.type.slide = "Markdown snímky";
    Messages.jd_contactLead = "Otázky k účtu alebo úložisku: obráťte sa na osobu, ktorá vás pozvala.";
    Messages.jd_contactSupportHint = "Pošlite správu administrátorom tohto servera.";
    Messages.jd_contactBugHint = "Niečo v JezoDrive nefunguje? Opíšte to na GitHube.";
    Messages.main_title = "JezoDrive";
    return Messages;
});
