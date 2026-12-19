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

    // Studio drive
    Messages.jd_drive_continue = "Mach weiter, wo du aufgehört hast";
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
    Messages.jd_settings_h_people = "Kontakte und Profil";
    Messages.jd_settings_h_editing = "Editoren";
    Messages.jd_settings_h_files = "Dateien";
    Messages.jd_settings_h_data = "Daten";
    Messages.jd_settings_appsHint = "Öffne Word-, Excel-, PowerPoint-, PDF- und Textdateien direkt vom Computer oder Handy. Die Apps halten sich selbst aktuell.";
    Messages.jd_downloadWindows = "Für Windows herunterladen";
    Messages.jd_downloadAndroid = "Für Android herunterladen";
    Messages.jd_publicProfile = "Öffentliches Profil";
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
    Messages.main_title = "JezoDrive";
    return Messages;
});
