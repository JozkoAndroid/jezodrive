// SPDX-FileCopyrightText: 2026 JezoDrive contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// English texts for JezoDrive features. Other languages fall back to these
// unless customize/translations/messages.{LANG}.js sets them.
define(['/common/translations/messages.js'], function (Messages) {
    Messages.jd_slideTooFull = "Too much content on slide {0}, even with smaller text. Split it or shorten it.";
    Messages.jd_slidePreparingPrint = "Preparing the interactive parts for printing...";
    Messages.jd_slideDesign = "Design";
    Messages.jd_slideTheme = "Theme of the presentation";
    Messages.jd_slideThemeHint = "Default uses your text and background colours.";
    Messages.jd_slideLayout = "Layout of slide {0}";
    Messages.jd_slideLayoutHint = "Columns split where you write <!-- column -->. Image left and right put the first image on one side.";
    Messages.jd_slideMore = "More";
    Messages.jd_theme_default = "Default";
    Messages.jd_theme_paper = "Paper";
    Messages.jd_theme_midnight = "Midnight";
    Messages.jd_theme_chalk = "Chalkboard";
    Messages.jd_theme_bold = "Bold";
    Messages.jd_layout_default = "Normal";
    Messages.jd_layout_title = "Title";
    Messages.jd_layout_columns = "Columns";
    Messages.jd_layout_image_left = "Image left";
    Messages.jd_layout_image_right = "Image right";
    Messages.jd_slideFilmstrip = "Slides";
    Messages.jd_slideEdit = "Edit";
    Messages.jd_slidePreview = "Preview";
    Messages.jd_slidePresent = "Present";
    Messages.jd_pdfSaving = "Saving…";
    Messages.jd_slideN = "Slide {0}";
    Messages.jd_slideDataImage = "image, {0} KB"; // a picture inside the Markdown

    // Studio drive (DESIGN.md, "Words")
    Messages.jd_drive_starred = "Starred";
    Messages.jd_drive_starHint = "Nothing starred yet. To keep a document here, open its menu (right-click, or press and hold on a phone) and choose Star.";
    // Loading watchdog (customize/loading.js)
    Messages.jd_loading_retrying = "Still loading. Trying again…";
    Messages.jd_loading_stuck = "Loading is stuck. Check your internet connection, then try again.";
    Messages.jd_loading_retry = "Try again";
    Messages.jd_loading_repair = "Repair and reload";
    Messages.jd_loading_repairHint = "Repair clears only the copy saved on this device. Your files stay safe on the server.";
    Messages.jd_more = "More"; // user menu: rarely used entries
    Messages.jd_star = "Star";
    Messages.jd_moveTo = "Move to…";
    Messages.jd_unstar = "Remove star";
    Messages.jd_starred = "Starred";
    Messages.jd_quick_placeholder = "Type a document name";
    Messages.jd_quick_title = "Open a document";
    Messages.jd_quick_hint = "Arrow keys choose, Enter opens, Esc closes";
    Messages.jd_quick_none = "No document matches";
    Messages.jd_quick_empty = "No documents in My files yet";
    Messages.jd_quick_menu = "Open a document";
    Messages.jd_embed_button = "Embed";
    Messages.jd_embed_title = "Show a document from your drive on the slide";
    Messages.jd_embed_pick = "Choose a document to show on the slide";
    Messages.jd_embed_open = "Open";
    Messages.jd_embed_refresh = "Refresh";
    Messages.jd_embed_cant = "This kind of document opens in its own app.";
    Messages.jd_embed_failed = "Document not available";
    Messages.jd_embed_failedHint = "It was deleted, is protected by a password, or this link has no access.";
    Messages.jd_embed_noView = "This document has no view-only link, so it cannot be shown in slides.";
    Messages.jd_embed_empty = "This document is empty.";
    Messages.jd_readable_title = "Readable copy for the backup";
    Messages.jd_readable_hint = "While JezoDrive is open on a computer, a readable copy of your drive (the same as the download above) is saved every hour, or once a day when it is over 100 MB. A few minutes later it is on MEGA in the folder “JezoDrive files”, where every file opens normally. Only the newest copy is kept.";
    Messages.jd_readable_last = "Last copy: {0}";
    Messages.jd_readable_none = "No copy yet.";
    Messages.jd_readable_now = "Make a copy now";
    Messages.jd_readable_working = "Making the copy. This can take a few minutes; keep this page open.";
    Messages.jd_readable_done = "Saved {2}: {0} files, {1}. It is on MEGA in a few minutes.";
    Messages.jd_readable_failed = "The copy could not be made ({0}).";
    Messages.jd_drive_recentFiles = "Recent files";
    Messages.fm_rootName = "My files";

    // About dialog (www/common/common-ui-elements.js)
    Messages.jd_basedOn = "Based on {0}";
    Messages.jd_aboutOffice = "The office editors are based on {0}, which is based on {1}. Licenses: {2}.";
    Messages.jd_officeSource = "source code of the office editors";

    Messages.jd_upload = "Upload";

    // Every app: the File menu entry for PDF (customize/jd-print.js)
    Messages.printText = "Save as PDF or print";
    Messages.jd_savePdf = "Save as PDF";

    // Settings (www/settings/inner.js)
    Messages.jd_settings_general = "General";
    Messages.jd_settings_account = "Account";
    Messages.jd_settings_documents = "Documents";
    Messages.jd_settings_notifications = "Notifications";
    Messages.jd_settings_advanced = "Advanced";
    Messages.jd_settings_h_apps = "Apps";
    Messages.jd_settings_h_security = "Security";
    Messages.jd_settings_h_danger = "";
    Messages.jd_settings_h_editing = "Editors";
    Messages.jd_settings_h_files = "Files";
    Messages.jd_settings_h_data = "Data";
    Messages.jd_settings_appsHint = "Open Word, Excel, PowerPoint, PDF and text files straight from your computer or phone. The apps keep themselves up to date.";
    Messages.jd_downloadWindows = "Download for Windows";
    Messages.jd_downloadAndroid = "Download for Android";
    Messages.jd_themeAuto = "Automatic";

    // JezoDrive: invite only (deploy-steps.sh closes registration)
    Messages.register_registrationIsClosed = "JezoDrive is invite only. Ask the person who runs it for an invitation link.";

    Messages.jd_storageUsed = "{0} used";

    // Loading screen footer, same words as the placeholder in pre-loading.js
    Messages.loading_encrypted = "End-to-end encrypted";

    Messages.jd_homeLine = "Documents, sheets, slides and forms you edit together.";
    Messages.jd_homeFiles = "My files";
    Messages.jd_contactLead = "Questions about your account or storage: ask the person who invited you.";
    Messages.jd_contactSupportHint = "Send a message to the administrators of this server.";
    Messages.jd_contactBugHint = "Something does not work in JezoDrive? Describe it on GitHub.";
    // Admin > Overview (customize/jd-admin-overview.js)
    Messages.jd_admin_overview = "Overview";
    Messages.jd_admin_space = "Space";
    Messages.jd_admin_spaceHint = "All accounts share {0}. The server status updates every 10 minutes.";
    Messages.jd_admin_given = "Given out as limits";
    Messages.jd_admin_usedAll = "Used by all accounts";
    Messages.jd_admin_ofTotal = "{0} of {1}";
    Messages.jd_admin_free = "{0} free of {1}";
    Messages.jd_admin_disk = "Server disk";
    Messages.jd_admin_mega = "MEGA backup space";
    Messages.jd_admin_backup = "Last backup";
    Messages.jd_admin_backupOff = "Backups are off";
    Messages.jd_admin_restoreTest = "Last test restore";
    Messages.jd_admin_purge = "Deleted items removed (after 14 days)";
    Messages.jd_admin_worked = "worked";
    Messages.jd_admin_failed = "failed";
    Messages.jd_admin_never = "not yet";
    Messages.jd_admin_unknown = "known after the next backup";
    Messages.jd_admin_noStatus = "Server status not available right now.";
    Messages.jd_admin_refresh = "Refresh";
    Messages.jd_admin_accounts = "Accounts";
    Messages.jd_admin_accountsHint = "Usage and limit of every account. The limits together must stay within {0}. A deleted account can be restored for 14 days.";
    Messages.jd_admin_name = "Name";
    Messages.jd_admin_used = "Used";
    Messages.jd_admin_limit = "Limit";
    Messages.jd_admin_youTag = "you";
    Messages.jd_admin_adminTag = "admin";
    Messages.jd_admin_deleted = "deleted";
    Messages.jd_admin_limitFor = "Limit for {0} in GB";
    Messages.jd_admin_save = "Save";
    Messages.jd_admin_badNumber = "Enter a number of GB, for example 2 or 0.5.";
    Messages.jd_admin_overTotal = "That would give out {0}, more than the {1} for everyone. Lower another limit first.";
    Messages.jd_admin_delete = "Delete";
    Messages.jd_admin_deleteConfirm = "Delete the account of {0}? Its documents go with it. You can restore it here for 14 days; after that it is gone for good.";
    Messages.jd_admin_deletedDone = "Account deleted. You can restore it here for 14 days.";
    Messages.jd_admin_restore = "Restore";
    Messages.jd_admin_default = "Limit for new accounts";
    Messages.jd_admin_defaultHint = "Every new account starts with this limit, and so does every account you have not given its own limit.";
    Messages.jd_admin_invite = "Invite someone";
    Messages.jd_admin_inviteHint = "Makes a sign-up link for one person. Send it to them yourself. Their account starts with the limit for new accounts.";
    Messages.jd_admin_inviteName = "Their name";
    Messages.jd_admin_inviteMake = "Make link";
    Messages.jd_admin_inviteNoName = "Enter their name first.";
    Messages.jd_admin_inviteFor = "Sign-up link for {0}:";
    Messages.jd_admin_inviteOnce = "Works once. Open links are listed in User directory.";
    Messages.jd_admin_copy = "Copy";
    Messages.jd_admin_cat_messages = "Messages to everyone";
    Messages.jd_admin_cat_advanced = "Advanced";
    Messages.jd_admin_h_admins = "Administrators";
    Messages.jd_admin_h_security = "Security";
    Messages.jd_admin_h_apps = "Apps";
    Messages.jd_admin_h_stats = "Statistics";
    Messages.jd_admin_h_trouble = "Troubleshooting";
    Messages.jd_admin_restoreDoc = "Restore a deleted document";
    Messages.jd_admin_restoreDocHint = "For 14 days after it was deleted. Paste its link below, press {0}, then {1}.";
    // Full storage: no "premium offer" here, the admin sets limits
    Messages.pinLimitReachedAlertNoAccounts = "You've reached your storage limit. Delete documents you no longer need and empty the trash, or ask the admin for more space.";
    // Whiteboard: pages, pen panel, thickness presets
    Messages.jd_wb_addPage = "Add page";
    Messages.jd_wb_page = "Page";
    Messages.jd_wb_pageN = "Page {0}";
    Messages.jd_wb_pen = "Pen: colour and thickness";
    Messages.jd_wb_size = "Thickness {0} px";
    Messages.jd_wb_clearConfirm = "Clear everything on this page? Undo brings it back.";
    // Version history bar (sframe-common-history.js)
    Messages.jd_hist_older = "Older";
    Messages.jd_hist_newer = "Newer";
    Messages.jd_hist_versions = "Versions of this document";
    Messages.jd_hist_current = "Current version";
    Messages.jd_hist_by = "by {0}";
    // Kanban, drive columns
    Messages.jd_moreOptions = "More options";
    Messages.jd_kb_addCard = "Add card";
    Messages.fm_numberOfFolders = "Folders";
    Messages.fm_numberOfFiles = "Files";
    Messages.main_title = "JezoDrive";
    return Messages;
});
