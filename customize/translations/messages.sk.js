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
    Messages.jd_slideMore = "Ďalšie";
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
    Messages.jd_slideDataImage = "obrázok, {0} KB"; // a picture inside the Markdown

    // Studio drive
    Messages.jd_drive_starred = "S hviezdičkou";
    Messages.jd_drive_starHint = "Zatiaľ nič s hviezdičkou. Ak chcete mať dokument tu, otvorte jeho ponuku (pravé kliknutie alebo na telefóne dlhé podržanie) a zvoľte „Označiť hviezdičkou“.";
    // Loading watchdog (customize/loading.js)
    Messages.jd_loading_retrying = "Stále sa načítava. Skúšame znova…";
    Messages.jd_loading_stuck = "Načítanie sa zaseklo. Skontrolujte pripojenie na internet a skúste to znova.";
    Messages.jd_loading_retry = "Skúsiť znova";
    Messages.jd_loading_repair = "Opraviť a načítať znova";
    Messages.jd_loading_repairHint = "Oprava vymaže iba kópiu uloženú v tomto zariadení. Vaše súbory zostanú v bezpečí na serveri.";
    Messages.jd_more = "Viac"; // user menu: rarely used entries
    Messages.jd_star = "Označiť hviezdičkou";
    Messages.jd_moveTo = "Presunúť do…";
    Messages.jd_unstar = "Odstrániť hviezdičku";
    Messages.jd_starred = "S hviezdičkou";
    Messages.jd_quick_placeholder = "Napíšte názov dokumentu";
    Messages.jd_quick_title = "Otvoriť dokument";
    Messages.jd_quick_hint = "Šípky vyberajú, Enter otvorí, Esc zavrie";
    Messages.jd_quick_none = "Žiadny dokument sa nezhoduje";
    Messages.jd_quick_empty = "V Mojich súboroch ešte nie sú dokumenty";
    Messages.jd_quick_menu = "Otvoriť dokument";
    Messages.jd_embed_button = "Vložiť dokument";
    Messages.jd_embed_title = "Zobraziť dokument z vášho úložiska na snímke";
    Messages.jd_embed_pick = "Vyberte dokument, ktorý sa zobrazí na snímke";
    Messages.jd_embed_open = "Otvoriť";
    Messages.jd_embed_refresh = "Obnoviť";
    Messages.jd_embed_cant = "Tento druh dokumentu sa otvára vo vlastnej aplikácii.";
    Messages.jd_embed_failed = "Dokument nie je dostupný";
    Messages.jd_embed_failedHint = "Bol zmazaný, je chránený heslom alebo tento odkaz nemá prístup.";
    Messages.jd_embed_noView = "Tento dokument nemá odkaz len na čítanie, preto ho nemožno zobraziť v snímkach.";
    Messages.jd_embed_empty = "Tento dokument je prázdny.";
    Messages.jd_readable_title = "Čitateľná kópia pre zálohu";
    Messages.jd_readable_hint = "Kým je JezoDrive otvorený na počítači, každú hodinu sa uloží čitateľná kópia vášho disku (rovnaká ako stiahnutie vyššie), pri viac ako 100 MB raz denne. O niekoľko minút je na MEGA v priečinku „JezoDrive files“, kde sa každý súbor otvorí normálne. Uchováva sa iba najnovšia kópia.";
    Messages.jd_readable_last = "Posledná kópia: {0}";
    Messages.jd_readable_none = "Zatiaľ žiadna kópia.";
    Messages.jd_readable_now = "Vytvoriť kópiu teraz";
    Messages.jd_readable_working = "Kópia sa vytvára. Môže to trvať niekoľko minút; nechajte túto stránku otvorenú.";
    Messages.jd_readable_done = "Uložené {2}: {0} súborov, {1}. Na MEGA bude o niekoľko minút.";
    Messages.jd_readable_failed = "Kópiu sa nepodarilo vytvoriť ({0}).";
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
    Messages.jd_settings_h_editing = "Editory";
    Messages.jd_settings_h_files = "Súbory";
    Messages.jd_settings_h_data = "Údaje";
    Messages.jd_settings_appsHint = "Otvárajte súbory Word, Excel, PowerPoint, PDF a textové súbory priamo z počítača alebo telefónu. Aplikácie sa aktualizujú samy.";
    Messages.jd_downloadWindows = "Stiahnuť pre Windows";
    Messages.jd_downloadAndroid = "Stiahnuť pre Android";
    Messages.jd_themeAuto = "Automaticky";

    // JezoDrive: invite only (deploy-steps.sh closes registration)
    Messages.register_registrationIsClosed = "JezoDrive je len na pozvánku. Požiadajte toho, kto ho spravuje, o odkaz s pozvánkou.";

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
    // Admin > Overview (customize/jd-admin-overview.js)
    Messages.jd_admin_overview = "Prehľad";
    Messages.jd_admin_space = "Miesto";
    Messages.jd_admin_spaceHint = "Všetky účty spolu majú {0}. Stav servera sa obnovuje každých 10 minút.";
    Messages.jd_admin_given = "Rozdelené ako limity";
    Messages.jd_admin_usedAll = "Zaberajú všetky účty";
    Messages.jd_admin_ofTotal = "{0} z {1}";
    Messages.jd_admin_free = "{0} voľných z {1}";
    Messages.jd_admin_disk = "Disk servera";
    Messages.jd_admin_mega = "Miesto zálohy na MEGA";
    Messages.jd_admin_backup = "Posledná záloha";
    Messages.jd_admin_backupOff = "Zálohy sú vypnuté";
    Messages.jd_admin_restoreTest = "Posledná skúšobná obnova";
    Messages.jd_admin_purge = "Odstránené vymazané (po 14 dňoch)";
    Messages.jd_admin_worked = "úspešná";
    Messages.jd_admin_failed = "zlyhala";
    Messages.jd_admin_never = "zatiaľ nie";
    Messages.jd_admin_unknown = "známe po ďalšej zálohe";
    Messages.jd_admin_noStatus = "Stav servera teraz nie je k dispozícii.";
    Messages.jd_admin_refresh = "Obnoviť";
    Messages.jd_admin_accounts = "Účty";
    Messages.jd_admin_accountsHint = "Využitie a limit každého účtu. Limity spolu musia zostať v rámci {0}. Vymazaný účet sa dá 14 dní obnoviť.";
    Messages.jd_admin_name = "Meno";
    Messages.jd_admin_used = "Zaberá";
    Messages.jd_admin_limit = "Limit";
    Messages.jd_admin_youTag = "vy";
    Messages.jd_admin_adminTag = "správca";
    Messages.jd_admin_deleted = "vymazaný";
    Messages.jd_admin_limitFor = "Limit pre {0} v GB";
    Messages.jd_admin_save = "Uložiť";
    Messages.jd_admin_badNumber = "Zadajte počet GB, napríklad 2 alebo 0,5.";
    Messages.jd_admin_overTotal = "Rozdelilo by sa {0}, viac ako {1} pre všetkých. Najprv znížte iný limit.";
    Messages.jd_admin_delete = "Vymazať";
    Messages.jd_admin_deleteConfirm = "Vymazať účet používateľa {0}? Vymažú sa aj jeho dokumenty. 14 dní ho tu môžete obnoviť, potom zmizne natrvalo.";
    Messages.jd_admin_deletedDone = "Účet vymazaný. 14 dní ho tu môžete obnoviť.";
    Messages.jd_admin_restore = "Obnoviť";
    Messages.jd_admin_default = "Limit pre nové účty";
    Messages.jd_admin_defaultHint = "Každý nový účet začína s týmto limitom, rovnako každý účet bez vlastného limitu.";
    Messages.jd_admin_invite = "Pozvať niekoho";
    Messages.jd_admin_inviteHint = "Vytvorí registračný odkaz pre jednu osobu. Pošlite jej ho sami. Jej účet začne s limitom pre nové účty.";
    Messages.jd_admin_inviteName = "Jej meno";
    Messages.jd_admin_inviteMake = "Vytvoriť odkaz";
    Messages.jd_admin_inviteNoName = "Najprv zadajte meno.";
    Messages.jd_admin_inviteFor = "Registračný odkaz pre {0}:";
    Messages.jd_admin_inviteOnce = "Funguje raz. Otvorené odkazy sú v časti Adresár používateľov.";
    Messages.jd_admin_copy = "Kopírovať";
    Messages.jd_admin_cat_messages = "Správy pre všetkých";
    Messages.jd_admin_cat_advanced = "Rozšírené";
    Messages.jd_admin_h_admins = "Správcovia";
    Messages.jd_admin_h_security = "Bezpečnosť";
    Messages.jd_admin_h_apps = "Aplikácie";
    Messages.jd_admin_h_stats = "Štatistiky";
    Messages.jd_admin_h_trouble = "Riešenie problémov";
    Messages.jd_admin_restoreDoc = "Obnoviť vymazaný dokument";
    Messages.jd_admin_restoreDocHint = "Do 14 dní od vymazania. Vložte nižšie jeho odkaz, stlačte {0} a potom {1}.";
    // Full storage: no "premium offer" here, the admin sets limits
    Messages.pinLimitReachedAlertNoAccounts = "Dosiahli ste limit úložiska. Vymažte dokumenty, ktoré už nepotrebujete, a vyprázdnite kôš, alebo požiadajte správcu o viac miesta.";
    // Tabuľa: strany, pero, hrúbky
    Messages.jd_wb_addPage = "Pridať stranu";
    Messages.jd_wb_page = "Strana";
    Messages.jd_wb_pageN = "Strana {0}";
    Messages.jd_wb_pen = "Pero: farba a hrúbka";
    Messages.jd_wb_size = "Hrúbka {0} px";
    Messages.jd_wb_clearConfirm = "Vymazať všetko na tejto strane? Krok späť to vráti.";
    // Version history bar (sframe-common-history.js)
    Messages.jd_hist_older = "Staršia";
    Messages.jd_hist_newer = "Novšia";
    Messages.jd_hist_versions = "Verzie tohto dokumentu";
    Messages.jd_hist_current = "Aktuálna verzia";
    Messages.jd_hist_by = "autor: {0}";
    // Kanban, drive columns
    Messages.jd_moreOptions = "Ďalšie možnosti";
    Messages.jd_kb_addCard = "Pridať kartu";
    Messages.fm_numberOfFolders = "Priečinky";
    Messages.fm_numberOfFiles = "Súbory";
    Messages.main_title = "JezoDrive";
    return Messages;
});
