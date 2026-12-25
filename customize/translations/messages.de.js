// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define(['/common/translations/messages.de.js'], function (Messages) {
    Messages.jd_slideTooFull = "Zu viel Inhalt auf Folie {0}, auch mit kleinerer Schrift. Teile sie auf oder kürze sie.";
    Messages.jd_slidePreparingPrint = "Die interaktiven Teile werden für den Druck vorbereitet...";
    Messages.jd_slideDesign = "Design";
    Messages.jd_slideTheme = "Design der Präsentation";
    Messages.jd_slideThemeHint = "Standard verwendet deine Text- und Hintergrundfarben.";
    Messages.jd_slideLayout = "Layout von Folie {0}";
    Messages.jd_slideLayoutHint = "Spalten werden dort geteilt, wo <!-- column --> steht. Bild links und rechts setzen das erste Bild auf eine Seite.";
    Messages.jd_slideMore = "Mehr";
    Messages.jd_theme_default = "Standard";
    Messages.jd_theme_paper = "Papier";
    Messages.jd_theme_midnight = "Mitternacht";
    Messages.jd_theme_chalk = "Tafel";
    Messages.jd_theme_bold = "Kräftig";
    Messages.jd_layout_default = "Normal";
    Messages.jd_layout_title = "Titel";
    Messages.jd_layout_columns = "Spalten";
    Messages.jd_layout_image_left = "Bild links";
    Messages.jd_layout_image_right = "Bild rechts";
    Messages.jd_slideFilmstrip = "Folien";
    Messages.jd_slideEdit = "Bearbeiten";
    Messages.jd_slidePreview = "Vorschau";
    Messages.jd_slidePresent = "Präsentieren";
    Messages.jd_pdfSaving = "Speichern…";
    Messages.jd_slideN = "Folie {0}";
    Messages.jd_slideDataImage = "Bild, {0} KB"; // a picture inside the Markdown

    // Studio drive
    Messages.jd_drive_starred = "Mit Stern";
    Messages.jd_drive_starHint = "Noch nichts mit Stern. Damit ein Dokument hier bleibt, öffne sein Menü (Rechtsklick oder auf dem Handy lange drücken) und wähle „Mit Stern markieren“.";
    // Loading watchdog (customize/loading.js)
    Messages.jd_loading_retrying = "Lädt noch. Neuer Versuch…";
    Messages.jd_loading_stuck = "Das Laden hängt. Prüfe deine Internetverbindung und versuche es erneut.";
    Messages.jd_loading_retry = "Erneut versuchen";
    Messages.jd_loading_repair = "Reparieren und neu laden";
    Messages.jd_loading_repairHint = "Reparieren löscht nur die Kopie auf diesem Gerät. Deine Dateien bleiben sicher auf dem Server.";
    Messages.jd_more = "Mehr"; // user menu: rarely used entries
    Messages.jd_star = "Mit Stern markieren";
    Messages.jd_moveTo = "Verschieben nach…";
    Messages.jd_unstar = "Stern entfernen";
    Messages.jd_starred = "Mit Stern";
    Messages.jd_quick_placeholder = "Dokumentname eingeben";
    Messages.jd_quick_title = "Dokument öffnen";
    Messages.jd_quick_hint = "Pfeiltasten wählen, Enter öffnet, Esc schließt";
    Messages.jd_quick_none = "Kein Dokument passt";
    Messages.jd_quick_empty = "Noch keine Dokumente in Meine Dateien";
    Messages.jd_quick_menu = "Dokument öffnen";
    Messages.jd_embed_button = "Einbetten";
    Messages.jd_embed_title = "Ein Dokument aus deinem Drive auf der Folie zeigen";
    Messages.jd_embed_pick = "Wähle ein Dokument für die Folie";
    Messages.jd_embed_open = "Öffnen";
    Messages.jd_embed_refresh = "Aktualisieren";
    Messages.jd_embed_cant = "Diese Art von Dokument öffnet sich in ihrer eigenen App.";
    Messages.jd_embed_failed = "Dokument nicht verfügbar";
    Messages.jd_embed_failedHint = "Es wurde gelöscht, ist mit einem Passwort geschützt, oder dieser Link hat keinen Zugriff.";
    Messages.jd_embed_noView = "Dieses Dokument hat keinen Nur-Lesen-Link und kann nicht in Folien gezeigt werden.";
    Messages.jd_embed_empty = "Dieses Dokument ist leer.";
    Messages.jd_readable_title = "Lesbare Kopie für die Sicherung";
    Messages.jd_readable_hint = "Solange JezoDrive auf einem Computer offen ist, wird jede Stunde eine lesbare Kopie deines Drives (wie der Download oben) gespeichert, über 100 MB einmal am Tag. Wenige Minuten später liegt sie auf MEGA im Ordner „JezoDrive files“, wo sich jede Datei normal öffnen lässt. Nur die neueste Kopie wird behalten.";
    Messages.jd_readable_last = "Letzte Kopie: {0}";
    Messages.jd_readable_none = "Noch keine Kopie.";
    Messages.jd_readable_now = "Jetzt eine Kopie erstellen";
    Messages.jd_readable_working = "Die Kopie wird erstellt. Das kann ein paar Minuten dauern; lass diese Seite offen.";
    Messages.jd_readable_done = "Gespeichert {2}: {0} Dateien, {1}. In wenigen Minuten ist sie auf MEGA.";
    Messages.jd_readable_failed = "Die Kopie konnte nicht erstellt werden ({0}).";
    Messages.jd_drive_recentFiles = "Zuletzt verwendet";
    Messages.fm_rootName = "Meine Dateien";

    Messages.jd_basedOn = "Basiert auf {0}";
    Messages.jd_aboutOffice = "Die Office-Editoren basieren auf {0}, das auf {1} basiert. Lizenzen: {2}.";
    Messages.jd_officeSource = "Quellcode der Office-Editoren";

    Messages.jd_upload = "Hochladen";

    // Every app: the File menu entry for PDF (customize/jd-print.js)
    Messages.printText = "Als PDF speichern oder drucken";
    Messages.jd_savePdf = "Als PDF speichern";

    // Settings (www/settings/inner.js)
    Messages.jd_settings_general = "Allgemein";
    Messages.jd_settings_account = "Account"; // CryptPad's German strings say "Account"
    Messages.jd_settings_documents = "Dokumente";
    Messages.jd_settings_notifications = "Benachrichtigungen";
    Messages.jd_settings_advanced = "Erweitert";
    Messages.jd_settings_h_apps = "Apps";
    Messages.jd_settings_h_security = "Sicherheit";
    Messages.jd_settings_h_danger = "";
    Messages.jd_settings_h_editing = "Editoren";
    Messages.jd_settings_h_files = "Dateien";
    Messages.jd_settings_h_data = "Daten";
    Messages.jd_settings_appsHint = "Öffne Word-, Excel-, PowerPoint-, PDF- und Textdateien direkt vom Computer oder Handy. Die Apps halten sich selbst aktuell.";
    Messages.jd_downloadWindows = "Für Windows herunterladen";
    Messages.jd_downloadAndroid = "Für Android herunterladen";
    Messages.jd_themeAuto = "Automatisch";

    // JezoDrive: invite only (deploy-steps.sh closes registration)
    Messages.register_registrationIsClosed = "JezoDrive ist nur auf Einladung. Bitte die Person, die es betreibt, um einen Einladungslink.";

    Messages.jd_storageUsed = "{0} belegt";

    // Loading screen footer, same words as the placeholder in pre-loading.js
    Messages.loading_encrypted = "Ende-zu-Ende-verschlüsselt";

    Messages.jd_homeLine = "Dokumente, Tabellen, Folien und Formulare gemeinsam bearbeiten.";
    Messages.jd_homeFiles = "Meine Dateien";
    Messages.jd_contactLead = "Fragen zu deinem Konto oder Speicher: Frag die Person, die dich eingeladen hat.";
    Messages.jd_contactSupportHint = "Eine Nachricht an die Administratoren dieses Servers senden.";
    Messages.jd_contactBugHint = "Funktioniert etwas in JezoDrive nicht? Beschreib es auf GitHub.";
    // Admin > Overview (customize/jd-admin-overview.js)
    Messages.jd_admin_overview = "Übersicht";
    Messages.jd_admin_space = "Speicher";
    Messages.jd_admin_spaceHint = "Alle Konten teilen sich {0}. Der Serverstatus wird alle 10 Minuten aktualisiert.";
    Messages.jd_admin_given = "Als Limits vergeben";
    Messages.jd_admin_usedAll = "Von allen Konten belegt";
    Messages.jd_admin_ofTotal = "{0} von {1}";
    Messages.jd_admin_free = "{0} frei von {1}";
    Messages.jd_admin_disk = "Server-Festplatte";
    Messages.jd_admin_mega = "MEGA-Sicherungsspeicher";
    Messages.jd_admin_backup = "Letzte Sicherung";
    Messages.jd_admin_backupOff = "Sicherungen sind aus";
    Messages.jd_admin_restoreTest = "Letzte Test-Wiederherstellung";
    Messages.jd_admin_purge = "Gelöschtes entfernt (nach 14 Tagen)";
    Messages.jd_admin_worked = "erfolgreich";
    Messages.jd_admin_failed = "fehlgeschlagen";
    Messages.jd_admin_never = "noch nicht";
    Messages.jd_admin_unknown = "nach der nächsten Sicherung bekannt";
    Messages.jd_admin_noStatus = "Serverstatus gerade nicht verfügbar.";
    Messages.jd_admin_refresh = "Aktualisieren";
    Messages.jd_admin_accounts = "Konten";
    Messages.jd_admin_accountsHint = "Belegung und Limit jedes Kontos. Die Limits zusammen müssen innerhalb von {0} bleiben. Ein gelöschtes Konto lässt sich 14 Tage lang wiederherstellen.";
    Messages.jd_admin_name = "Name";
    Messages.jd_admin_used = "Belegt";
    Messages.jd_admin_limit = "Limit";
    Messages.jd_admin_youTag = "du";
    Messages.jd_admin_adminTag = "Admin";
    Messages.jd_admin_deleted = "gelöscht";
    Messages.jd_admin_limitFor = "Limit für {0} in GB";
    Messages.jd_admin_save = "Speichern";
    Messages.jd_admin_badNumber = "Gib eine Zahl in GB ein, zum Beispiel 2 oder 0,5.";
    Messages.jd_admin_overTotal = "Damit wären {0} vergeben, mehr als die {1} für alle. Senke zuerst ein anderes Limit.";
    Messages.jd_admin_delete = "Löschen";
    Messages.jd_admin_deleteConfirm = "Konto von {0} löschen? Seine Dokumente werden mitgelöscht. 14 Tage lang kannst du es hier wiederherstellen, danach ist es endgültig weg.";
    Messages.jd_admin_deletedDone = "Konto gelöscht. 14 Tage lang kannst du es hier wiederherstellen.";
    Messages.jd_admin_restore = "Wiederherstellen";
    Messages.jd_admin_default = "Limit für neue Konten";
    Messages.jd_admin_defaultHint = "Jedes neue Konto beginnt mit diesem Limit, ebenso jedes Konto ohne eigenes Limit.";
    Messages.jd_admin_invite = "Jemanden einladen";
    Messages.jd_admin_inviteHint = "Erstellt einen Anmeldelink für eine Person. Schick ihn ihr selbst. Ihr Konto beginnt mit dem Limit für neue Konten.";
    Messages.jd_admin_inviteName = "Name der Person";
    Messages.jd_admin_inviteMake = "Link erstellen";
    Messages.jd_admin_inviteNoName = "Gib zuerst den Namen ein.";
    Messages.jd_admin_inviteFor = "Anmeldelink für {0}:";
    Messages.jd_admin_inviteOnce = "Funktioniert einmal. Offene Links stehen unter Benutzerverzeichnis.";
    Messages.jd_admin_copy = "Kopieren";
    Messages.jd_admin_cat_messages = "Nachrichten an alle";
    Messages.jd_admin_cat_advanced = "Erweitert";
    Messages.jd_admin_h_admins = "Administratoren";
    Messages.jd_admin_h_security = "Sicherheit";
    Messages.jd_admin_h_apps = "Apps";
    Messages.jd_admin_h_stats = "Statistiken";
    Messages.jd_admin_h_trouble = "Fehlersuche";
    Messages.jd_admin_restoreDoc = "Gelöschtes Dokument wiederherstellen";
    Messages.jd_admin_restoreDocHint = "Bis 14 Tage nach dem Löschen. Füge unten den Link ein, drücke {0} und dann {1}.";
    // Full storage: no "premium offer" here, the admin sets limits
    Messages.pinLimitReachedAlertNoAccounts = "Du hast deine Speicherplatzbegrenzung erreicht. Lösche Dokumente, die du nicht mehr brauchst, und leere den Papierkorb, oder bitte den Admin um mehr Platz.";
    // Whiteboard: Seiten, Stift-Feld, Stärken
    Messages.jd_wb_addPage = "Seite hinzufügen";
    Messages.jd_wb_page = "Seite";
    Messages.jd_wb_pageN = "Seite {0}";
    Messages.jd_wb_pen = "Stift: Farbe und Stärke";
    Messages.jd_wb_size = "Stärke {0} px";
    Messages.jd_wb_clearConfirm = "Alles auf dieser Seite löschen? Rückgängig holt es zurück.";
    // Version history bar (sframe-common-history.js)
    Messages.jd_hist_older = "Älter";
    Messages.jd_hist_newer = "Neuer";
    Messages.jd_hist_versions = "Versionen dieses Dokuments";
    Messages.jd_hist_current = "Aktuelle Version";
    Messages.jd_hist_by = "von {0}";
    // Kanban, drive columns
    Messages.jd_moreOptions = "Weitere Optionen";
    Messages.jd_kb_addCard = "Karte hinzufügen";
    Messages.fm_numberOfFolders = "Ordner";
    Messages.fm_numberOfFiles = "Dateien";
    Messages.main_title = "JezoDrive";
    return Messages;
});
