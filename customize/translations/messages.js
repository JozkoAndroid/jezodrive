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

    // Studio drive (DESIGN.md, "Words")
    Messages.jd_drive_continue = "Pick up where you left off";
    Messages.jd_drive_recentFiles = "Recent files";
    Messages.fm_rootName = "My files";

    return Messages;
});
