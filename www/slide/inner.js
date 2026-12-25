// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define([
    'jquery',
    '/components/nthen/index.js',
    '/common/sframe-common.js',
    '/slide/slide.js',
    '/common/sframe-app-framework.js',
    '/common/sframe-common-codemirror.js',
    '/common/common-util.js',
    '/common/common-hash.js',
    '/common/common-interface.js',
    '/common/hyperscript.js',
    '/customize/messages.js',
    'cm/lib/codemirror',
    '/common/common-ui-elements.js',
    '/common/common-icons.js',
    '/common/jd-doc-embed.js',

    'css!/components/bootstrap/dist/css/bootstrap.min.css',
    'css!/customize/src/print-landscape.css',
    'less!/slide/app-slide.less',

    'css!cm/lib/codemirror.css',
    'css!cm/addon/dialog/dialog.css',
    'css!cm/addon/fold/foldgutter.css',

    'cm/mode/markdown/markdown',
    'cm/addon/mode/loadmode',
    'cm/mode/meta',
    'cm/addon/mode/overlay',
    'cm/addon/mode/multiplex',
    'cm/addon/mode/simple',
    'cm/addon/edit/closebrackets',
    'cm/addon/edit/matchbrackets',
    'cm/addon/edit/trailingspace',
    'cm/addon/selection/active-line',
    'cm/addon/search/search',
    'cm/addon/search/match-highlighter',
    'cm/addon/search/searchcursor',
    'cm/addon/dialog/dialog',
    'cm/addon/fold/foldcode',
    'cm/addon/fold/foldgutter',
    'cm/addon/fold/brace-fold',
    'cm/addon/fold/xml-fold',
    'cm/addon/fold/markdown-fold',
    'cm/addon/fold/comment-fold',
    'cm/addon/display/placeholder',

], function (
    $,
    nThen,
    SFCommon,
    Slide,
    Framework,
    SFCodeMirror,
    Util,
    Hash,
    UI,
    h,
    Messages,
    CMeditor,
    UIElements,
    Icons,
    DocEmbed)
{
    window.CodeMirror = CMeditor;

    var SLIDE_BACKCOLOR_ID = "cp-app-slide-toolbar-backcolor";
    var SLIDE_COLOR_ID = "cp-app-slide-toolbar-color";

    var mkLess = function (less) { 
        return (
            '#cp-app-slide-print .cp-app-slide-frame, ' +
            '#cp-app-slide-modal #cp-app-slide-modal-content .cp-app-slide-frame {\r\n' +
                less +
            '\r\n}'
        );
    };

    var mkSlidePreviewPane = function (framework, $contentContainer) {
        var $previewButton = framework._.sfCommon.createButton('preview', true)
            .addClass('jd-preview-toggle'); // JezoDrive: hidden on phones (mkPhoneMode)
        $previewButton.click(function () {
            var $c = $contentContainer;
            if ($c.hasClass('cp-app-slide-preview')) {
                framework._.sfCommon.setPadAttribute('previewMode', false, function (e) {
                    if (e) { return console.log(e); }
                });
                $previewButton.removeClass('cp-toolbar-button-active');
                return void $c.removeClass('cp-app-slide-preview');
            }
            framework._.sfCommon.setPadAttribute('previewMode', true, function (e) {
                if (e) { return console.log(e); }
            });
            $c.addClass('cp-app-slide-preview');
            $previewButton.addClass('cp-toolbar-button-active');
            Slide.updateFontSize();
        });
        framework._.toolbar.$bottomM.append($previewButton);

        framework._.sfCommon.getPadAttribute('previewMode', function (e, data) {
            if (e) { return void console.error(e); }
            if (data !== false && $previewButton) {
                $previewButton.click();
            }
        });
        return $previewButton; // JezoDrive: for mkPhoneMode
    };

    // JezoDrive Studio, phone (DESIGN.md, "Slide editor, phone"): the editor
    // opens on the preview, with Edit and Present at the bottom; Edit shows
    // the Markdown and Preview goes back. app-slide.less applies it below 600px.
    var mkPhoneMode = function ($root, editor, $previewButton, present) {
        var toggle = h('button.btn.btn-default.jd-phone-toggle');
        var presentBtn = h('button.btn.btn-primary', Messages.jd_slidePresent);
        $(presentBtn).click(present);
        var editing = function () {
            return $root.hasClass('jd-phone-edit') || !$root.hasClass('cp-app-slide-preview');
        };
        var render = function () {
            $(toggle).text(editing() ? Messages.jd_slidePreview : Messages.jd_slideEdit);
        };
        $(toggle).click(function () {
            if (editing()) {
                $root.removeClass('jd-phone-edit');
                if (!$root.hasClass('cp-app-slide-preview')) { $previewButton.click(); }
                Slide.updateFontSize();
            } else {
                $root.addClass('jd-phone-edit');
                editor.refresh();
            }
            render();
        });
        // the toolbar's preview switch also changes the mode
        new MutationObserver(render).observe($root[0], { attributes: true, attributeFilter: ['class'] });
        $root.append(h('div.jd-phone-actions', [ toggle, presentBtn ]));
        render();
    };

    var mkThemeButton = function (framework) {
        const $drawer = UIElements.createDropdown({
            text: Messages.toolbar_theme,
            options: [],
            common: framework._.sfCommon,
            iconCls: 'color-palette'
        });
        framework._.toolbar.$theme = $drawer.find('ul.cp-dropdown-content');
        // JezoDrive: one theme button. The theme chip opens the Design dialog,
        // which also offers this menu's entries: the menu is not put in the bar.
        $drawer.addClass('cp-toolbar-appmenu');
    };
    // JezoDrive: buttons of the hidden Theme menu, shown in the Design dialog
    var designExtras = [];

    var mkPrintButton = function (framework, editor, $content, $print) {
        var $printButton = framework._.sfCommon.createButton('print', true);
        // JezoDrive: the print copy is fitted like the screen (one 16:9 page
        // per slide) and its interactive embeds get time to load and draw.
        var prepared = false;
        var preparing = false;
        var copySlides = function () {
            var $copy = $('<div>').html($content.html());
            var frames = $copy.find('iframe.cp-jd-embed').removeAttr('loading').toArray();
            $print.empty().append($copy.contents());
            $print.addClass('cp-jd-measure');
            Slide.fitFrames($print.find('.cp-app-slide-frame'));
            $print.removeClass('cp-jd-measure');
            return frames;
        };
        var waitForEmbeds = function (frames, cb) {
            if (!frames.length) { return void cb(); }
            UI.log(Messages.jd_slidePreparingPrint);
            var start = Date.now();
            var check = function () {
                if (frames.every(function (f) { return f._jdDone; })) {
                    return void setTimeout(cb, 1000); // let charts finish animating
                }
                if (Date.now() - start > 8000) { return void cb(); }
                setTimeout(check, 150);
            };
            check();
        };
        $printButton.click(function () {
            if (preparing) { return; }
            preparing = true;
            Slide.update(editor.getValue(), true);
            waitForEmbeds(copySlides(), function () {
                preparing = false;
                prepared = true;
                window.focus();
                window.print();
                framework.feedback('PRINT_SLIDES');
            });
            UI.clearTooltipsDelay();
        });
        // Printing another way (Ctrl+P): copy without waiting for embeds
        window.addEventListener('beforeprint', function () {
            if (prepared) { return; }
            Slide.update(editor.getValue(), true);
            copySlides();
        });
        window.addEventListener('afterprint', function () {
            prepared = false;
            $print.find('iframe.cp-jd-embed').remove();
        });
        var $printEntry = UIElements.getEntryFromButton($printButton);
        framework._.toolbar.$drawer.append($printEntry);
    };

    // JezoDrive "Design" dialog: theme of the presentation and layout of the
    // slide with the cursor. Both are saved in the Markdown as comments
    // (see slide.js), so collaborators and Claude see and edit the same thing.
    var mkDesignButton = function (framework, editor, CodeMirror) {
        var FENCE = /^\s*(```|~~~)/;
        var SEPARATOR = /^\s*---\s*$/;
        var directiveRe = function (kind) {
            return new RegExp('^\\s*<!--\\s*' + kind + '\\s*:\\s*([a-z0-9-]+)\\s*-->\\s*$', 'i');
        };
        // The directive line between lines from and to, outside code blocks
        var findDirective = function (kind, from, to) {
            var re = directiveRe(kind);
            var inFence = false;
            for (var i = 0; i <= to; i++) {
                var line = editor.getLine(i);
                if (FENCE.test(line)) { inFence = !inFence; continue; }
                if (i < from || inFence) { continue; }
                var m = re.exec(line);
                if (m) { return { line: i, value: m[1].toLowerCase() }; }
            }
        };
        // Lines of the slide with the cursor (slides are split by "---" lines)
        var currentSlide = function () {
            var cur = editor.getCursor().line;
            var last = editor.lineCount() - 1;
            var res = { start: 0, end: last, index: 0 };
            for (var i = 1; i <= last; i++) {
                if (!SEPARATOR.test(editor.getLine(i))) { continue; }
                if (i <= cur) {
                    res.start = i + 1;
                    res.index++;
                } else {
                    res.end = i - 1;
                    break;
                }
            }
            return res;
        };
        var setDirective = function (kind, value, from, to) {
            var found = findDirective(kind, from, to);
            var text = value === 'default' ? '' : '<!-- ' + kind + ': ' + value + ' -->';
            if (found) {
                var lineEnd = { line: found.line, ch: editor.getLine(found.line).length };
                if (text) {
                    return void editor.replaceRange(text, { line: found.line, ch: 0 }, lineEnd);
                }
                var next = found.line < editor.lineCount() - 1 ? { line: found.line + 1, ch: 0 } : lineEnd;
                return void editor.replaceRange('', { line: found.line, ch: 0 }, next);
            }
            if (text) { editor.replaceRange(text + '\n', { line: from, ch: 0 }); }
        };

        var mkGroup = function (names, current, preview, label, onPick) {
            var buttons = names.map(function (name) {
                var btn = h('button.cp-jd-design-choice', {
                    type: 'button',
                    'aria-pressed': String(name === current)
                }, [preview(name), h('span', label(name))]);
                $(btn).click(function () {
                    $(buttons).attr('aria-pressed', 'false');
                    $(btn).attr('aria-pressed', 'true');
                    onPick(name);
                });
                return btn;
            });
            return h('div.cp-jd-design-group', buttons);
        };
        var open = function () {
            var slide = currentSlide();
            var last = editor.lineCount() - 1;
            var theme = (findDirective('theme', 0, last) || {}).value;
            if (Slide.THEMES.indexOf(theme) === -1) { theme = 'default'; }
            var layout = Slide.normalizeLayout((findDirective('layout', slide.start, slide.end) || {}).value);
            var themes = mkGroup(Slide.THEMES, theme, function (name) {
                return h('span.cp-jd-swatch.cp-jd-swatch-' + name, [h('b', 'Aa'), h('i')]);
            }, function (name) {
                return Messages['jd_theme_' + name];
            }, function (name) {
                setDirective('theme', name, 0, editor.lineCount() - 1);
            });
            var layouts = mkGroup(Slide.LAYOUTS, layout, function (name) {
                return h('span.cp-jd-schema.cp-jd-schema-' + name, [h('i'), h('i'), h('i')]);
            }, function (name) {
                return Messages['jd_layout_' + name.replace('-', '_')];
            }, function (name) {
                var s = currentSlide();
                setDirective('layout', name, s.start, s.end);
            });
            var modal;
            // Slide options, colours (Default theme only) and the editor's colours
            var more = designExtras.filter(function (x) {
                return !x.colour || theme === 'default';
            }).map(function (x) {
                var $icon = x.$button.find('svg,i,[data-lucide]').first();
                var btn = h('button.btn.btn-default.cp-jd-design-more', { type: 'button' }, [
                    $icon.length ? $icon.clone()[0] : undefined,
                    h('span', x.$button.text())
                ]);
                $(btn).click(function () {
                    $(modal).find('button.primary').click();
                    x.$button.click();
                });
                return btn;
            });
            var $cmTheme = CodeMirror && CodeMirror.$theme;
            if ($cmTheme && $cmTheme.$menu) {
                var current = $cmTheme.getValue();
                var select = h('select.cp-jd-design-select', { 'aria-label': Messages.code_editorTheme },
                    $cmTheme.$menu.find('a[data-value]').toArray().map(function (a) {
                        var v = String($(a).data('value'));
                        var o = h('option', { value: v }, $(a).text() || v);
                        if (v === current) { o.selected = true; }
                        return o;
                    }));
                $(select).on('change', function () {
                    var v = this.value;
                    $cmTheme.$menu.find('a[data-value]').filter(function () {
                        return String($(this).data('value')) === v;
                    }).closest('li').click();
                });
                more.push(h('label.cp-jd-design-editor', [ h('span', Messages.code_editorTheme), select ]));
            }
            var content = h('div.cp-jd-design', [
                h('h3', Messages.jd_slideTheme),
                themes,
                h('p.cp-jd-design-hint', Messages.jd_slideThemeHint),
                h('h3', Messages._getKey('jd_slideLayout', [slide.index + 1])),
                layouts,
                h('p.cp-jd-design-hint', Messages.jd_slideLayoutHint),
                more.length ? h('h3', Messages.jd_slideMore) : undefined,
                more.length ? h('div.cp-jd-design-extras', more) : undefined
            ]);
            modal = UI.dialog.customModal(content, {
                buttons: [{
                    className: 'primary',
                    name: Messages.filePicker_close,
                    onClick: function () {},
                    keys: [13, 27]
                }]
            });
            UI.openCustomModal(modal);
        };

        var $button = framework._.sfCommon.createButton(null, true, {
            icon: 'grid',
            title: Messages.jd_slideDesign,
            hiddenReadOnly: true,
            text: Messages.jd_slideDesign,
            name: 'design',
            callback: open
        });
        framework._.toolbar.$theme.prepend(UIElements.getEntryFromButton($button));

        // JezoDrive Studio theme chip: the deck's theme at a glance, opens
        // the same dialog (DESIGN.md, "Theme chip")
        var chipSwatch = h('span.cp-jd-design.jd-chip-swatch');
        var chipName = h('span.jd-chip-name');
        var chip = h('button.jd-theme-chip', {
            type: 'button',
            title: Messages.jd_slideTheme
        }, [ chipSwatch, chipName ]);
        $(chip).on('click', open);
        var drawChip = function (theme) {
            theme = Slide.THEMES.indexOf(theme) === -1 ? 'default' : theme;
            $(chipSwatch).empty().append(h('span.cp-jd-swatch.cp-jd-swatch-' + theme, [h('b', 'Aa'), h('i')]));
            $(chipName).text(Messages['jd_theme_' + theme]);
            $(chip).attr('aria-label', Messages.jd_slideTheme + ': ' + Messages['jd_theme_' + theme]);
        };
        drawChip(Slide.theme);
        Slide.onTheme(drawChip);
        framework._.toolbar.$bottomM.prepend(chip);
        framework.onEditableChange(function () {
            // not .toggle(): its inline display:block broke the chip's
            // inline-flex (swatch and name stacked)
            chip.style.display = (!framework.isLocked() && !framework.isReadOnly()) ? '' : 'none';
        });
        // Themes bring their own colours: hide the colour pickers meanwhile
        Slide.onTheme(function (theme) {
            framework._.toolbar.$theme.find('#' + SLIDE_COLOR_ID + ', #' + SLIDE_BACKCOLOR_ID)
                .toggleClass('cp-app-hidden', theme !== 'default');
        });
    };

    // Flag to check if a file from the filepicker is a mediatag for the slides or a background image
    var Background = {
    };

    var mkSlideOptionsButton = function (framework, slideOptions) {
        var metadataMgr = framework._.cpNfInner.metadataMgr;
        var updateSlideOptions = function (newOpt) {
            if (Util.sortify(newOpt) !== Util.sortify(slideOptions)) {
                $.extend(true, slideOptions, newOpt);
                // TODO: manage realtime + cursor in the "options" modal ??
                Slide.updateOptions();
            }
        };
        var updateLocalOptions = function (newOpt) {
            updateSlideOptions(newOpt);
            var metadata = JSON.parse(JSON.stringify(metadataMgr.getMetadata()));
            metadata.slideOptions = slideOptions;
            metadataMgr.updateMetadata(metadata);
            framework.localChange();
        };
        var common = framework._.sfCommon;
        var createPrintDialog = function (invalidStyle) {
            var slideOptionsTmp = {
                title: false,
                slide: false,
                date: false,
                background: false,
                transition: true,
                style: '',
                styleLess: ''
            };

            $.extend(true, slideOptionsTmp, slideOptions);
            var $container = $('<div class="alertify">');
            var $container2 = $('<div class="dialog">').appendTo($container);
            var $div = $('<div id="printOptions">').appendTo($container2);
            var $p = $('<p>', {'class': 'msg'}).appendTo($div);
            $('<b>').text(Messages.printOptions).appendTo($p);
            $p.append($('<br>'));
            // Slide number
            var cbox = UI.createCheckbox('cp-app-slide-options-number', Messages.printSlideNumber,
                                         slideOptionsTmp.slide);
            $(cbox).appendTo($p).find('input').on('change', function () {
                var c = this.checked;
                slideOptionsTmp.slide = c;
            }).css('width', 'auto');
            // Date
            var cboxDate = UI.createCheckbox('cp-app-slide-options-date', Messages.printDate,
                                         slideOptionsTmp.date);
            $(cboxDate).appendTo($p).find('input').on('change', function () {
                var c = this.checked;
                slideOptionsTmp.date = c;
            }).css('width', 'auto');
            // Title
            var cboxTitle = UI.createCheckbox('cp-app-slide-options-title', Messages.printTitle,
                                         slideOptionsTmp.title);
            $(cboxTitle).appendTo($p).find('input').on('change', function () {
                var c = this.checked;
                slideOptionsTmp.title = c;
            }).css('width', 'auto');
            // Transition
            var cboxTransition = UI.createCheckbox('cp-app-slide-options-transition', Messages.printTransition,
                                         slideOptionsTmp.transition);
            $(cboxTransition).appendTo($p).find('input').on('change', function () {
                var c = this.checked;
                slideOptionsTmp.transition = c;
            }).css('width', 'auto');
            $p.append($('<br>'));
            // Background image
            $('<label>', {'for': 'cp-app-slide-options-bg'}).text(Messages.printBackground)
                .appendTo($p);
            if (common.isLoggedIn()) {
                $p.append($('<br>'));
                $('<button>', {
                    title: Messages.filePickerButton,
                    'class': 'btn',
                    style: 'font-size: 17px',
                    id: 'cp-app-slide-options-bg'
                }).click(function () {
                    var pickerCfg = {
                        types: ['file'],
                        where: ['root'],
                        filter: {
                            fileType: ['image/']
                        }
                    };
                    common.openFilePicker(pickerCfg, function (data) {
                        if (data.type === 'file') {
                            data.mt = common.getMediaTag(data).outerHTML;
                            Background.todo(data);
                        }
                    });
                }).text(Messages.printBackgroundButton).appendTo($p);
                $p.append($('<br>'));
            }
            $p.append($('<br>'));
            var $bgValue = $('<div class="cp-background-selected">').appendTo($p);
            var refreshValue = function () {
                $bgValue.html('');
                if (slideOptionsTmp.background && slideOptionsTmp.background.name) {
                    $bgValue.append(Messages._getKey("printBackgroundValue", [Util.fixHTML(slideOptionsTmp.background.name)]));
                    $('<span>', {
                        title: Messages.printBackgroundRemove,
                        style: 'margin-left: 5px'
                    }, Icons.get('close')).click(function () {
                        slideOptionsTmp.background = false;
                        refreshValue();
                    }).appendTo($bgValue);
                } else {
                    $bgValue.append(Messages.printBackgroundNoValue);
                }
            };
            refreshValue();
            if (common.isLoggedIn()) {
                Background.todo = function (newData) {
                    slideOptionsTmp.background = newData;
                    refreshValue();
                };
            }
            $p.append($('<br>'));
            // CSS
            $('<label>', {'for': 'cp-app-slide-options-css'}).text(Messages.printCSS).appendTo($p);
            $p.append($('<br>'));
            var $textarea = $('<textarea>', {'id':'cp-app-slide-options-css'})
                .css({'width':'100%', 'height':'100px'}).appendTo($p)
                .on('keydown keyup', function (e) {
                    e.stopPropagation();
                });
            $textarea.val(invalidStyle || slideOptionsTmp.styleLess || slideOptionsTmp.style);
            window.setTimeout(function () { $textarea.focus(); }, 0);

            var lessPath = '/lib/less.min.js';
            require([lessPath], function () { });
            var parseLess = function (less, cb) {
                require([lessPath], function (Less) {
                    Less.render(less, {}, function(err, css) {
                        if (err) { return void cb(err); }
                        cb(undefined, css.css);
                    }, window.less);
                });
            };

            var h;
            var todo = function () {
                if ($textarea.val() !== slideOptionsTmp.styleLess) {
                    var less = slideOptionsTmp.styleLess = $textarea.val();
                    slideOptionsTmp.style = '';
                    parseLess(mkLess(less), function (err, css) {
                        if (err) {
                            UI.alert(
                                '<strong>' + Messages.slide_invalidLess + '</strong>' +
                                '<br>' +
                                '<pre class="cp-slide-css-error">' + Util.fixHTML(
                                    'Line: ' + (err.line - 1) + '\n' +
                                    err.extract[err.line - 1] + '\n' +
                                    new Array(err.column+1).join(' ') +
                                    '^--- ' + err.message
                                ) + '</pre>'
                                /*Messages.slide_badLess*/, function () {
                                $('body').append(createPrintDialog(less));
                            }, true);
                        } else {
                            slideOptionsTmp.style = css;
                            updateLocalOptions(slideOptionsTmp);
                        }
                    });
                } else {
                    updateLocalOptions(slideOptionsTmp);
                }
                $container.remove();
                UI.stopListening(h);
            };
            var todoCancel = function () {
                $container.remove();
                UI.stopListening(h);
            };

            h = UI.listenForKeys(todo, todoCancel);

            var $nav = $('<nav>').appendTo($div);
            $('<button>', {'class': 'btn cancel'}).text(Messages.cancelButton).appendTo($nav).click(todoCancel);
            $('<button>', {'class': 'btn primary'}).text(Messages.settings_save).appendTo($nav).click(todo);

            return $container;
        };

        var $optionsButton = framework._.sfCommon.createButton(null, true, {
            icon: 'apps-settings',
            title: Messages.slideOptionsTitle,
            hiddenReadOnly: true,
            text: Messages.slideOptionsText,
            name: 'options',
            callback: function () {
                $('body').append(createPrintDialog());
            }
        });
        var $options = UIElements.getEntryFromButton($optionsButton);
        framework._.toolbar.$theme.append($options);
        designExtras.push({ $button: $optionsButton });

        metadataMgr.onChange(function () {
            var md = metadataMgr.getMetadata();
            if (md.slideOptions) {
                updateLocalOptions(md.slideOptions);
            }
        });
    };

    var mkColorConfiguration = function (framework, $modal, slideOptions) {
        var textColor;
        var backColor;
        var metadataMgr = framework._.cpNfInner.metadataMgr;

        var updateColors = function (text, back) {
            if (text) {
                textColor = text;
                $modal.css('color', text);
                $modal.css('border-color', text);
                $('#' + SLIDE_COLOR_ID).find('svg').css('color', text);
                slideOptions.textColor = text;
            }
            if (back) {
                backColor = back;
                // JezoDrive: a slide with its own background keeps it
                $modal.find('.cp-app-slide-frame:not([style*="important"])').css('background-color', back);
                $('#' + SLIDE_BACKCOLOR_ID).find('svg').css('color', back).css('fill', back);
                slideOptions.bgColor = back;
            }
        };
        var updateLocalColors = function (text, back) {
            updateColors(text, back);
            var metadata = JSON.parse(JSON.stringify(metadataMgr.getMetadataLazy()));
            if (backColor) { metadata.backColor = backColor; }
            if (textColor) { metadata.color = textColor; }
            if (!metadata.title) { metadata.title = metadata.defaultTitle; }
            metadataMgr.updateMetadata(metadata);
            framework.localChange();
        };

        var $check = $("#cp-app-slide-colorpicker");
        var $backgroundPicker = $('<input>', { type: 'color', value: backColor })
            .css({ display: 'none', })
            .on('change', function() { updateLocalColors(undefined, this.value); });
        var $back = framework._.sfCommon.createButton(null, true, {
            icon: 'square',
            text: Messages.slide_backCol,
            title: Messages.backgroundButtonTitle,
            hiddenReadOnly: true,
            name: 'background',
            id: SLIDE_BACKCOLOR_ID
        }, function () {
            $backgroundPicker.val(backColor);
            $backgroundPicker.click();
        });
        var $backButton = UIElements.getEntryFromButton($back);

        var $foregroundPicker = $('<input>', { type: 'color', value: textColor })
            .css({ display: 'none', })
            .on('change', function() { updateLocalColors(this.value, undefined); });
        var $text = framework._.sfCommon.createButton(null, true, {
            icon: 'cursor',
            text: Messages.slide_textCol,
            title: Messages.colorButtonTitle,
            hiddenReadOnly: true,
            name: 'color',
            id: SLIDE_COLOR_ID
        }, function () {
            $foregroundPicker.val(textColor);
            $foregroundPicker.click();
        });

        var $textButton = UIElements.getEntryFromButton($text);
        var $testColor = $('<input>', { type: 'color', value: '!' });
        if ($testColor.attr('type') !== "color" || $testColor.val() === '!') { return; }

        $check.append($backgroundPicker);
        $check.append($foregroundPicker);

        framework._.toolbar.$theme.append($textButton).append($backButton);
        designExtras.push({ $button: $text, colour: true }, { $button: $back, colour: true });

        metadataMgr.onChange(function () {
            var md = metadataMgr.getMetadata();
            if (md.color || md.backColor) {
                updateLocalColors(md.color, md.backColor);
            }
        });

        return {
            updateLocalColors: updateLocalColors
        };
    };

    var mkFilePicker = function (framework, editor) {
        framework.setMediaTagEmbedder(function (mt) {
            editor.replaceSelection($(mt)[0].outerHTML);
        });
    };

    // JezoDrive: Embed puts a document from the drive on the slide (read
    // only, scrollable, refreshed every 30 seconds; jd-doc-embed.js)
    var mkDocEmbed = function (framework, editor) {
        var common = framework._.sfCommon;
        DocEmbed.attach(common);
        if (!common.isLoggedIn()) { return; }
        var $btn = $(h('button.cp-toolbar-jd-docembed', { title: Messages.jd_embed_title }, [
            Icons.get('jd-doc-embed'),
            h('span.cp-toolbar-name', Messages.jd_embed_button)
        ]));
        $btn.on('click', function () {
            common.jdQuickOpen({
                title: Messages.jd_embed_pick,
                types: ['pad', 'code', 'slide', 'kanban'],
                pick: function (url) {
                    var cur = editor.getCursor();
                    var prev = cur.line > 0 ? editor.getLine(cur.line - 1) : '';
                    var before = cur.ch > 0 ? '\n\n' : (prev.trim() ? '\n' : '');
                    editor.replaceSelection(before + '```embed 60\n' + url + '\n```\n');
                    editor.focus();
                }
            });
        });
        // placed after Insert by its CSS order (app-slide.less)
        framework._.toolbar.$bottomL.append($btn);
        var update = function () {
            $btn.toggle(!framework.isLocked() && !framework.isReadOnly());
        };
        framework.onEditableChange(update);
        update();
    };

    var mkMarkdownToolbar = function (framework, editor) {
        var $codeMirrorContainer = $('#cp-app-slide-editor-container');
        var markdownTb = framework._.sfCommon.createMarkdownToolbar(editor);
        $codeMirrorContainer.prepend(markdownTb.toolbar);
        framework._.toolbar.$bottomL.append(markdownTb.button);
    };

    var mkHelpMenu = function (framework) {
        var $codeMirrorContainer = $('#cp-app-slide-editor-container');
        var helpMenu = framework._.sfCommon.createHelpMenu(['text', 'slide']);
        var $helpMenuButton = UIElements.getEntryFromButton(helpMenu.button);
        $codeMirrorContainer.prepend(helpMenu.menu);
        framework._.toolbar.$drawer.append($helpMenuButton);
    };

    var activateLinks = function ($content, framework) {
        $content.click(function (e) {
            if (!e.target) { return; }
            var $t = $(e.target);
            if ($t.is('a') || $t.parents('a').length) {
                e.preventDefault();
                var $a = $t.is('a') ? $t : $t.parents('a').first();
                var href = $a.attr('href');
                framework._.sfCommon.openUnsafeURL(href);
            }
        });
    };

    /////////////////////////////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////////////////////////////


    // JezoDrive Studio (DESIGN.md, "Slide editor, desktop"): the preview
    // follows the cursor, the current slide's source lines are highlighted
    // and a filmstrip under the preview shows every slide.
    var SLIDE_SEPARATOR = /^\s*---\s*$/;
    // Line ranges of the slides, split like slide.js does: "---" lines
    var slideRanges = function (editor) {
        var last = editor.lineCount() - 1;
        var ranges = [{ start: 0, end: last }];
        for (var i = 1; i <= last; i++) {
            if (!SLIDE_SEPARATOR.test(editor.getLine(i))) { continue; }
            ranges[ranges.length - 1].end = i - 1;
            ranges.push({ start: i + 1, end: last });
        }
        return ranges;
    };
    var mkStudioEditor = function (framework, editor) {
        var $viewer = $('#cp-app-slide-editor .cp-app-slide-viewer');
        var strip = h('nav.jd-filmstrip', { 'aria-label': Messages.jd_slideFilmstrip });
        var $strip = $(strip).appendTo($viewer);
        // Space and arrows on a thumbnail must not also move the preview
        $strip.on('keyup', function (e) { e.stopPropagation(); });

        var marked = [];
        var highlight = function (range) {
            editor.operation(function () {
                marked.forEach(function (handle) {
                    editor.removeLineClass(handle, 'background', 'jd-cm-slide');
                });
                marked = [];
                if (!range) { return; }
                for (var i = range.start; i <= range.end; i++) {
                    marked.push(editor.addLineClass(i, 'background', 'jd-cm-slide'));
                }
            });
        };

        var markStrip = function () {
            var $items = $strip.children();
            $items.attr('aria-current', 'false');
            var $cur = $items.eq(Slide.index || 0).attr('aria-current', 'true');
            if ($cur[0] && $cur[0].scrollIntoView) {
                $cur[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
        };

        var current = -1;
        var sync = function () {
            var ranges = slideRanges(editor);
            var cur = editor.getCursor().line;
            var idx = 0;
            ranges.forEach(function (r, i) { if (i && r.start - 1 <= cur) { idx = i; } });
            highlight(ranges.length > 1 ? ranges[idx] : null);
            if (idx === current || Slide.shown) { return; }
            current = idx;
            if (idx < Slide.getNumberOfSlides() && idx !== Slide.index) {
                Slide.lastIndex = Slide.index;
                Slide.goTo(idx);
            }
            markStrip();
        };
        var syncSoon = Util.throttle(sync, 120);
        editor.on('cursorActivity', syncSoon);
        editor.on('change', syncSoon);

        var goToSlide = function (i) {
            var range = slideRanges(editor)[i];
            Slide.lastIndex = Slide.index;
            Slide.goTo(i);
            if (!range) { return void markStrip(); }
            var pos = { line: Math.min(range.start, editor.lineCount() - 1), ch: 0 };
            editor.setCursor(pos);
            editor.scrollIntoView(pos, 80);
        };

        var built = null;
        var buildStrip = function () {
            var $frames = $('#cp-app-slide-modal-content .cp-app-slide-frame');
            var key = Slide.content + '|' + $frames.length;
            if (key === built) { return void markStrip(); }
            built = key;
            var items = $frames.toArray().map(function (frame, i) {
                var copy = frame.cloneNode(true);
                // Live parts (interactive embeds, video) stay in the big slide
                $(copy).find('iframe, video, audio, object').replaceWith(function () {
                    return h('span.jd-strip-embed');
                });
                var title = $(frame).find('h1, h2, h3, h4, h5, h6').first().text().trim();
                var label = Messages._getKey('jd_slideN', [i + 1]);
                var item = h('button.jd-strip-item', {
                    type: 'button',
                    title: title || label,
                    'aria-label': title ? label + ': ' + title : label
                }, [
                    h('span.jd-strip-thumb', { 'aria-hidden': 'true' }, copy),
                    h('span.jd-strip-label', [ h('b', String(i + 1)), title ])
                ]);
                $(item).on('click', function () { goToSlide(i); });
                return item;
            });
            $strip.empty().append(items);
            markStrip();
        };
        Slide.onChange(function () {
            if (Slide.shown) { return; }
            buildStrip();
        });

        // JezoDrive: click a word on the slide to change it. The cursor goes
        // to that word in the Markdown (on a phone the editor opens), so
        // nobody has to find it in the source first.
        var wordAt = function (x, y) {
            var r = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y);
            var node = r && r.startContainer;
            if (!node || node.nodeType !== 3) { return null; }
            var t = node.textContent;
            var a = r.startOffset;
            var b = a;
            while (a > 0 && /\S/.test(t[a - 1])) { a--; }
            while (b < t.length && /\S/.test(t[b])) { b++; }
            var word = t.slice(a, b).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
            var block = node.parentElement.closest('li, p, h1, h2, h3, h4, h5, h6, td, th, blockquote, figcaption');
            return word ? { word: word, block: (block ? block.textContent : t).trim().slice(0, 20) } : null;
        };
        var jump = function (x, y, target) {
            if (Slide.shown || editor.getOption('readOnly')) { return; }
            if ($(target).closest('a, button, iframe, input, video, audio').length) { return; }
            var hit = wordAt(x, y);
            var range = slideRanges(editor)[Slide.index || 0];
            if (!hit || !range) { return; }
            var best = null;
            for (var i = range.start; i <= range.end; i++) {
                var line = editor.getLine(i);
                var ch = line.indexOf(hit.word);
                if (ch === -1) { continue; }
                var score = line.replace(/[*_`~]/g, '').indexOf(hit.block) !== -1 ? 2 : 1;
                if (!best || score > best.score) { best = { line: i, ch: ch, score: score }; }
            }
            if (!best) { return; }
            var $root = $('#cp-app-slide-editor');
            if ($root.find('.jd-phone-actions').is(':visible') && !$root.hasClass('jd-phone-edit') &&
                    $root.hasClass('cp-app-slide-preview')) {
                $root.find('.jd-phone-toggle').click(); // open the editor
            }
            editor.focus();
            editor.setSelection({ line: best.line, ch: best.ch + hit.word.length },
                { line: best.line, ch: best.ch });
            editor.scrollIntoView({ line: best.line, ch: best.ch }, 80);
        };
        var $preview = $('#cp-app-slide-modal-content');
        $preview.on('click', function (e) { jump(e.clientX, e.clientY, e.target); });
        // slide.js cancels touches here (swipes), so a tap sends no click
        var tap = null;
        $preview.on('touchstart', function (e) {
            var t = e.originalEvent.changedTouches[0];
            tap = { x: t.clientX, y: t.clientY, time: Date.now() };
        });
        $preview.on('touchend', function (e) {
            var t = e.originalEvent.changedTouches[0];
            if (!tap || Date.now() - tap.time > 600 ||
                    Math.abs(t.clientX - tap.x) > 10 || Math.abs(t.clientY - tap.y) > 10) { return; }
            tap = null;
            jump(t.clientX, t.clientY, e.target);
        });

        // JezoDrive: pictures written into the Markdown (data: links) show as
        // a small "image" chip instead of thousands of letters.
        var DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+\/=]{200,}/g;
        var foldData = function () {
            editor.operation(function () {
                editor.eachLine(function (handle) {
                    var text = handle.text;
                    if (text.length < 200 || text.indexOf('base64,') === -1) { return; }
                    var line = editor.getLineNumber(handle);
                    var m;
                    DATA_URI.lastIndex = 0;
                    while ((m = DATA_URI.exec(text))) {
                        var from = { line: line, ch: m.index };
                        var to = { line: line, ch: m.index + m[0].length };
                        var done = editor.findMarks(from, to).some(function (mk) { return mk.jdData; });
                        if (done) { continue; }
                        var chip = h('span.jd-cm-data', Messages._getKey('jd_slideDataImage',
                            [Math.max(1, Math.round(m[0].length * 0.75 / 1024))]));
                        var mark = editor.markText(from, to, {
                            replacedWith: chip, atomic: true, handleMouseEvents: true
                        });
                        mark.jdData = true;
                    }
                });
            });
        };
        editor.on('change', Util.throttle(foldData, 300));
        foldData();
    };

    var andThen2 = function (editor, CodeMirror, framework, isPresentMode) {

        var common = framework._.sfCommon;
        var privateData = common.getMetadataMgr().getPrivateData();

        var $contentContainer = $('#cp-app-slide-editor');
        $contentContainer.show();
        var $modal = $('#cp-app-slide-modal');
        var $content = $('#cp-app-slide-modal-content');
        var $print = $('#cp-app-slide-print');
        var slideOptions = {};

        var $toolbarDrawer = framework._.toolbar.$drawer;

        activateLinks($content, framework);
        Slide.setModal(framework._.sfCommon, $modal, $content, slideOptions, Messages.slideInitialState);
        mkMarkdownToolbar(framework, editor);
        mkThemeButton(framework);
        mkPrintButton(framework, editor, $content, $print);
        mkSlideOptionsButton(framework, slideOptions, $toolbarDrawer);
        var colors = mkColorConfiguration(framework, $modal, slideOptions);
        mkDesignButton(framework, editor, CodeMirror);
        mkFilePicker(framework, editor);
        mkDocEmbed(framework, editor);
        var $previewButton = mkSlidePreviewPane(framework, $contentContainer);
        mkStudioEditor(framework, editor);

        // JezoDrive auto-fit: tell the editor which slides are too full even
        // after shrinking their text (see Slide.fitSlides).
        var $fitWarning = $('<div>', {
            'class': 'cp-app-slide-fit-warning',
            role: 'status'
        }).hide().appendTo($contentContainer.find('.cp-app-slide-viewer'));
        Slide.onFit(function (over) {
            if (!over.length) { return void $fitWarning.hide(); }
            $fitWarning.text(Messages._getKey('jd_slideTooFull', [over.join(', ')])).show();
        });

        if (!privateData.isEmbed) {
            mkHelpMenu(framework);
        }

        CodeMirror.mkIndentSettings(framework._.cpNfInner.metadataMgr);
        CodeMirror.init(framework.localChange, framework._.title, framework._.toolbar);
        CodeMirror.configureTheme(common);

        var drawSlides = Util.throttle(function (content) {
            Slide.update(content);
        }, 400);

        framework.onContentUpdate(function (newContent) {
            CodeMirror.contentUpdate(newContent);
            drawSlides(newContent.content);
        });

        framework.setContentGetter(function () {
            CodeMirror.removeCursors();
            var content = CodeMirror.getContent();
            drawSlides(content.content);
            return content;
        });

        var cursorTo;
        var updateCursor = function () {
            if (cursorTo) { clearTimeout(cursorTo); }
            if (editor._noCursorUpdate) { return; }
            cursorTo = setTimeout(function () {
                framework.updateCursor();
            }, 500); // 500ms to make sure it is sent after chainpad sync
        };
        framework.onCursorUpdate(CodeMirror.setRemoteCursor);
        framework.setCursorGetter(CodeMirror.getCursor);
        editor.on('cursorActivity', updateCursor);

        framework.onEditableChange(function () {
            editor.setOption('readOnly', framework.isLocked() || framework.isReadOnly());
        });

        framework.setTitleRecommender(function () {
            console.log('titleRecommender');
            return CodeMirror.getHeadingText();
        });

        framework.onReady(function (newPad) {
            editor.focus();

            if (newPad) {
                var isDark = window.CryptPad_theme === "dark";
                if (isDark) {
                    colors.updateLocalColors('#FFF', '#000');
                } else {
                    colors.updateLocalColors('#000', '#FFF');
                }
            }

            CodeMirror.setMode('markdown', function () { });
            Slide.onChange(function (o, n, l) {
                var slideNumber = '';
                if (n !== null) {
                    if (Slide.shown) {
                        slideNumber = ' (' + (++n) + '/' + l + ')';
                    }
                }
                framework._.sfCommon.setTabTitle('{title}' + slideNumber);
            });
            Slide.update(editor.getValue());

            var fmConfig = {
                dropArea: $('.CodeMirror'),
                body: $('body'),
                onUploaded: function (ev, data) {
                    var parsed = Hash.parsePadUrl(data.url);
                    var secret = Hash.getSecrets('file', parsed.hash, data.password);
                    var fileHost = privateData.fileHost || privateData.origin;
                    var src = fileHost + Hash.getBlobPathFromHex(secret.channel);
                    var key = Hash.encodeBase64(secret.keys.cryptKey);
                    var mt = UI.mediaTag(src, key).outerHTML;
                    editor.replaceSelection(mt);
                }
            };
            common.createFileManager(fmConfig);
        });

        framework.onDefaultContentNeeded(function () {
            CodeMirror.contentUpdate({ content: '' });
        });

        Slide.setTitle(framework._.title);

        var enterPresentationMode = function () { Slide.show(true, editor.getValue()); };
        framework._.toolbar.$bottomM.append(
            framework._.sfCommon.createButton('present', true).addClass('jd-present')
                .click(enterPresentationMode)
        );
        mkPhoneMode($contentContainer, editor, $previewButton, enterPresentationMode);
        if (isPresentMode) { enterPresentationMode(); }

        editor.on('change', framework.localChange);

        framework.setFileExporter(".md", CodeMirror.fileExporter);
        framework.setFileImporter({}, CodeMirror.fileImporter);

        framework.start();
    };

    var getThumbnailContainer = function () {
        var $c = $('#cp-app-slide-editor');
        if ($c.hasClass('cp-app-slide-preview')) {
            return $('.cp-app-slide-frame').first()[0];
        }
    };

    var main = function () {
        var CodeMirror;
        var editor;
        var framework;

        nThen(function (waitFor) {
            Framework.create({
                toolbarContainer: '#cme_toolbox',
                contentContainer: '#cp-app-slide-editor',
                thumbnail: {
                    getContainer: getThumbnailContainer,
                    filter: function (el, before) {
                        var metadataMgr = framework._.cpNfInner.metadataMgr;
                        var metadata = metadataMgr.getMetadata();
                        if (before) {
                            $(el).css('background-color', metadata.backColor || '#000');
                            return;
                        }
                        $(el).css('background-color', '');
                    }
                },
                skipLink: '.CodeMirror',
            }, waitFor(function (fw) { framework = fw; }));

            nThen(function (waitFor) {
                $(waitFor());
            }).nThen(function () {
                CodeMirror = SFCodeMirror.create(null, CMeditor);
                $('.CodeMirror').addClass('fullPage');
                editor = CodeMirror.editor;
                $('#cp-app-slide-editor').hide();
            }).nThen(waitFor());

        }).nThen(function (/*waitFor*/) {
            framework._.sfCommon.isPresentUrl(function (err, val) {
                andThen2(editor, CodeMirror, framework, val);
            });
        });
    };
    main();
});
