// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define([
    'jquery',
    '/components/nthen/index.js',
    '/common/sframe-common.js',
    '/common/sframe-app-framework.js',
    '/common/common-util.js',
    '/common/common-hash.js',
    '/common/common-interface.js',
    '/common/common-thumbnail.js',
    '/common/hyperscript.js',
    '/customize/messages.js',
    '/whiteboard/colors.js',
    '/customize/application_config.js',
    '/components/chainpad/chainpad.dist.js',
    '/common/common-ui-elements.js',
    '/common/common-icons.js',

    '/lib/fabric.min.js',
    'less!/whiteboard/app-whiteboard.less'
], function (
    $,
    nThen,
    SFCommon,
    Framework,
    Util,
    Hash,
    UI,
    Thumb,
    h,
    Messages,
    Colors,
    AppConfig,
    ChainPad,
    UIElements,
    Icons)
{

    var APP = window.APP = {
        $: $
    };
    var Fabric = APP.Fabric = window.fabric;

    var mkControls = function (framework, canvas) {
        var $pickers = $('#cp-app-whiteboard-pickers');
        var $colors = $('#cp-app-whiteboard-colors');
        var $cursors = $('#cp-app-whiteboard-cursors');
        var $controls = $('#cp-app-whiteboard-controls');
        var $width = $('#cp-app-whiteboard-width');
        var $widthLabel = $('label[for="cp-app-whiteboard-width"]');
        var $opacity = $('#cp-app-whiteboard-opacity');
        var $opacityLabel = $('label[for="cp-app-whiteboard-opacity"]');
        var $type = $('.cp-whiteboard-type');
        var $brush = $('.cp-whiteboard-type .brush');
        var $move = $('.cp-whiteboard-type .move');
        var $undo = $('.cp-whiteboard-history .undo');
        var $redo = $('.cp-whiteboard-history .redo');
        var $text = $('.cp-whiteboard-text button');
        var $deleteButton = $('#cp-app-whiteboard-delete');

        var metadataMgr = framework._.cpNfInner.metadataMgr;

        var brush = {
            color: window.CryptPad_theme === "dark" ? '#FFFFFF' : '#000000',
            opacity: 1
        };

        var createCursor = function () {
            var w = canvas.freeDrawingBrush.width;
            var c = canvas.freeDrawingBrush.color;
            var size = w > 30 ? w+2 : w+32;
            $cursors.html('<canvas width="'+size+'" height="'+size+'"></canvas>');
            var $ccanvas = $cursors.find('canvas');
            var ccanvas = $ccanvas[0];

            var ctx = ccanvas.getContext('2d');
            var centerX = size / 2;
            var centerY = size / 2;
            var radius = w/2;

            ctx.beginPath();
            ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI, false);
            ctx.fillStyle = c;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = brush.color;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(size/2, 0); ctx.lineTo(size/2, 10);
            ctx.moveTo(size/2, size); ctx.lineTo(size/2, size-10);
            ctx.moveTo(0, size/2); ctx.lineTo(10, size/2);
            ctx.moveTo(size, size/2); ctx.lineTo(size-10, size/2);
            ctx.strokeStyle = window.CryptPad_theme === 'dark' ? '#FFFFFF' : '#000000';
            ctx.stroke();

            var img = ccanvas.toDataURL("image/png");
            $controls.find('.cp-app-whiteboard-selected > img').attr('src', img);
            // JezoDrive: the pen button shows the colour and thickness
            var d = Math.max(4, Math.min(w, 26));
            $controls.find('.jd-wb-pen-dot').css({ width: d + 'px', height: d + 'px', background: c });
            canvas.freeDrawingCursor = 'url('+img+') '+size/2+' '+size/2+', crosshair';
        };

        var updateBrushWidth = function () {
            var val = $width.val();
            canvas.freeDrawingBrush.width = Number(val);
            $widthLabel.text(Messages._getKey("canvas_widthLabel", ['']));
            $('#cp-app-whiteboard-width-val').text(val + 'px');
            $controls.find('.jd-wb-size').each(function () {
                $(this).toggleClass('btn-primary', this.getAttribute('data-size') === String(val));
            });
            createCursor();
        };
        updateBrushWidth();
        $width.on('change input', updateBrushWidth);
        // JezoDrive: thickness presets; the pen button opens the pen
        // settings above the bar
        $controls.find('.jd-wb-size').on('click', function () {
            $width.val(this.getAttribute('data-size'));
            updateBrushWidth();
        });
        // Two panels above the bar: pen settings, and on phones the page list
        var $pen = $controls.find('.jd-wb-pen');
        var $pageNow = $controls.find('.jd-wb-page-now');
        var isOpen = function () {
            return $controls.hasClass('jd-wb-style-open') || $controls.hasClass('jd-wb-pages-open');
        };
        var setPanel = APP.jdSetPanel = function (name) {
            $controls.toggleClass('jd-wb-style-open', name === 'pen');
            $controls.toggleClass('jd-wb-pages-open', name === 'pages');
            $pen.attr('aria-expanded', String(name === 'pen'));
            $pageNow.attr('aria-expanded', String(name === 'pages'));
        };
        $pen.on('click', function () {
            setPanel($controls.hasClass('jd-wb-style-open') ? null : 'pen');
        });
        $pageNow.on('click', function () {
            setPanel($controls.hasClass('jd-wb-pages-open') ? null : 'pages');
        });
        // A tap on the board closes them, without drawing a dot there
        var area = document.getElementById('cp-app-whiteboard-canvas-area');
        var closeOnTap = function (e) {
            if (!isOpen()) { return; }
            setPanel(null);
            e.stopPropagation();
            if (e.cancelable) { e.preventDefault(); }
        };
        if (area) {
            area.addEventListener('touchstart', closeOnTap, { capture: true, passive: false });
            area.addEventListener('mousedown', closeOnTap, true);
        }
        $(window).on('keydown', function (e) {
            if (e.key === 'Escape' && isOpen()) { setPanel(null); }
        });

        var updateBrushOpacity = function () {
            var val = $opacity.val();
            brush.opacity = Number(val);
            canvas.freeDrawingBrush.color = Colors.hex2rgba(brush.color, brush.opacity);
            $opacityLabel.text(Messages._getKey("canvas_opacityLabel", ['']));
            $('#cp-app-whiteboard-opacity-val').text((Number(val) * 100) + '%');
            createCursor();
        };
        updateBrushOpacity();
        $opacity.on('change', updateBrushOpacity);

        APP.draw = true;
        $brush.click(function () {
            if (APP.draw) { return; }
            canvas.discardActiveObject().renderAll();
            APP.draw = true;
            canvas.isDrawingMode = APP.draw;
            $type.find('button').removeClass('btn-primary');
            $brush.addClass('btn-primary');
            $deleteButton.prop('disabled', 'disabled');
        });
        $move.click(function () {
            if (!APP.draw) { return; }
            canvas.discardActiveObject().renderAll();
            APP.draw = false;
            canvas.isDrawingMode = APP.draw;
            $type.find('button').removeClass('btn-primary');
            $move.addClass('btn-primary');
            $deleteButton.prop('disabled', '');
        });

        $text.click(function () {
            $move.click();
            canvas.add(new Fabric.Textbox('My Text', {
                fill: brush.color,
                top: 5,
                left: 5
            }));
        });
        $undo.click(function () {
            if (typeof(APP.canvas.undo) !== "function") { return; }
            APP.canvas.undo();
            APP.onLocal();
        });
        $redo.click(function () {
            if (typeof(APP.canvas.undo) !== "function") { return; }
            APP.canvas.redo();
            APP.onLocal();
        });
        $('body').on('keydown', function (e) {
            if (e.which === 90 && e.ctrlKey) {
                $undo.click();
                return;
            }
            if (e.which === 89 && e.ctrlKey) {
                $redo.click();
                return;
            }
        });

        var deleteSelection = function () {
            if (APP.draw) { return; }
            /*
            if (canvas.getActiveObject()) {
                canvas.getActiveObject().remove();
            }*/
            if (canvas.getActiveObjects()) {
                canvas.getActiveObjects().forEach(function (el) {
                    APP.canvas.remove(el);
                });
                canvas.discardActiveObject();
            }
            canvas.renderAll();
            APP.onLocal();
        };
        $deleteButton.click(deleteSelection);
        $(window).on('keyup', function (e) {
            if (e.which === 46) { deleteSelection (); }
        });


        var pickColor = function (current, cb) {
            var $picker = $('<input>', {
                type: 'color',
                value: '#FFFFFF',
                })
            .on('change', function () {
                var color = this.value;
                cb(color);
            }).appendTo($pickers);
            setTimeout(function () {
                $picker.val(current);
                $picker.click();
            });
        };
        var setColor = function (c) {
            c = Colors.rgb2hex(c);
            brush.color = c;
            canvas.freeDrawingBrush.color = Colors.hex2rgba(brush.color, brush.opacity);
            if (!APP.draw) {
                var active = canvas.getActiveObject();
                if (active) {
                    var col = Colors.hex2rgba(brush.color, brush.opacity);
                    if (active.text) { active.set('fill', col); }
                    else { active.set('stroke', col); }
                    canvas.renderAll();
                    APP.onLocal();
                }
            }
            createCursor();
        };

        var palette = AppConfig.whiteboardPalette || [
            'red', 'blue', 'green', 'white', 'black', 'purple',
            'gray', 'beige', 'brown', 'cyan', 'darkcyan', 'gold', 'yellow', 'pink'
        ];
        $('.cp-app-whiteboard-palette-color').on('click', function () {
            var color = $(this).css('background-color');
            setColor(color);
        });

        var addColorToPalette = function (color, i) {
            if (framework.isReadOnly()) { return; }
            var $color = $('<span>', {
                'class': 'cp-app-whiteboard-palette-color',
            })
            .css({
                'background-color': color,
            })
            .click(function () {
                var c = Colors.rgb2hex($color.css('background-color'));
                setColor(c);
            })
            .on('dblclick', function (e) {
                e.preventDefault();
                if (framework.isLocked()) { return; }
                pickColor(Colors.rgb2hex($color.css('background-color')), function (c) {
                    $color.css({
                        'background-color': c,
                    });
                    palette.splice(i, 1, c);
                    APP.updateLocalPalette(palette);
                    setColor(c);
                });
            });

            $colors.append($color);
        };

        var first = true;
        var updatePalette = function (newPalette) {
            if (first || Util.sortify(palette) !== Util.sortify(newPalette)) {
                palette = newPalette;
                $colors.html('<div class="hidden">&nbsp;</div>');
                $colors.css('width', (palette.length * 20)+'px');
                palette.forEach(addColorToPalette);
                first = false;
            }
        };
        var updateLocalPalette = APP.updateLocalPalette = function (newPalette) {
            updatePalette(newPalette);
            var metadata = JSON.parse(JSON.stringify(metadataMgr.getMetadata()));
            metadata.palette = newPalette;
            metadataMgr.updateMetadata(metadata);
            APP.onLocal();
        };

        updateLocalPalette(palette);

        metadataMgr.onChange(function () {
            var md = metadataMgr.getMetadata();
            if (md.palette) {
                updatePalette(md.palette);
            }
        });

        return {
            palette: palette,
            updateLocalPalette: updateLocalPalette,
        };
    };

    var mkHelpMenu = function (framework) {
        var $appContainer = $('#cp-app-whiteboard-container');
        var helpMenu = framework._.sfCommon.createHelpMenu(['whiteboard']);
        var $helpMenuButton = UIElements.getEntryFromButton(helpMenu.button);
        $appContainer.prepend(helpMenu.menu);
        framework._.toolbar.$drawer.append($helpMenuButton);
    };

    // Start of the main loop
    var andThen2 = function (framework) {
        APP.framework = framework;
        var canvas = APP.canvas = new Fabric.Canvas('cp-app-whiteboard-canvas', {
            containerClass: 'cp-app-whiteboard-canvas-container'
        });
        var $canvas = $('canvas');
        var $canvasContainer = $('canvas').parents('.cp-app-whiteboard-canvas-container');
        var $container = $('#cp-app-whiteboard-container');
        $('#cp-app-whiteboard-canvas-area').show();
        $('#cp-app-whiteboard-controls').show();

        // Max for old macs: 2048×1464
        // Max for IE: 8192x8192
        var MAX = 8192;
        var onResize = APP.onResize = function () {
            var w = $container.width();
            var h = $container.height();
            canvas.forEachObject(function (obj) {
                var c = obj.getCoords();
                Object.keys(c).forEach(function (k) {
                    if (c[k].x > w) { w = c[k].x + 1; }
                    if (c[k].y > h) { h = c[k].y + 1; }
                });
            });
            w = Math.min(w, MAX);
            h = Math.min(h, MAX);
            canvas.setWidth(w);
            canvas.setHeight(h);
            canvas.calcOffset();
        };
        $(window).on('resize', onResize);

        var onLocal = APP.onLocal = function () {
            framework.localChange();
            APP.onResize();
        };

        var $controls = $('#cp-app-whiteboard-controls');
        var metadataMgr = framework._.cpNfInner.metadataMgr;

        var setEditable = function (bool) {
            // JezoDrive: viewers keep the bar for the page numbers only
            // (hidden when there is one page: rules in app-whiteboard.less)
            $controls.css('display', 'flex').toggleClass('jd-wb-readonly', !bool);

            canvas.isDrawingMode = bool ? APP.draw : false;
            if (!bool) {
                canvas.discardActiveObject();
                canvas.renderAll();
            }
            canvas.forEachObject(function (object) {
                object.selectable = bool;
            });
            $canvasContainer.find('canvas').css('border-color', bool? 'black': 'red');
        };

        var privateData = metadataMgr.getPrivateData();
        if (!privateData.isEmbed) {
            mkHelpMenu(framework);
        }

        mkControls(framework, canvas);

        // ---------------------------------------------
        // Whiteboard custom buttons
        // ---------------------------------------------

        var $drawer = framework._.toolbar.$drawer;

        APP.FM = framework._.sfCommon.createFileManager({});
        APP.upload = function (title) {
            var canvas = $canvas[0];
            APP.canvas.discardActiveObject().renderAll();
            canvas.toBlob(function (blob) {
                blob.name = title;
                APP.FM.handleFile(blob);
            });
        };
        var ONE_MB = 1 * 1024 * 1024; // 1 MB
        var MAX_IMAGE_SIZE = Math.ceil(ONE_MB / 3) * 4 + 23; // 23 is the length of "data:image/jpeg;base64,"
        var maxSizeStr = Util.bytesToMegabytes(ONE_MB);
        var addImageToCanvas = function (img) {
            if (img.src && img.src.length > MAX_IMAGE_SIZE) {
                UI.warn(Messages._getKey('upload_tooLargeBrief', [maxSizeStr]));
                return;
            }
            var w = img.width;
            var h = img.height;
            if (w<h) {
                img.width = img.width * (300/img.height);
                img.height = 300;
            } else {
                img.height = img.height * (300/img.width);
                img.width = 300;
            }
            var cImg = new Fabric.Image(img, { left:0, top:0, angle:0, });
            APP.canvas.add(cImg);
            onLocal();
        };

        // Embed image
        var onUpload = function (e) {
            var file = e.target.files[0];
            var reader = new FileReader();
            // 1 MB maximum
            if (file.size > MAX_IMAGE_SIZE) {
                UI.warn(Messages._getKey('upload_tooLargeBrief', [maxSizeStr]));
                return;
            }
            reader.onload = function () {
                var img = new Image();
                img.onload = function () {
                    addImageToCanvas(img);
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        };

        if (framework._.sfCommon.isLoggedIn()) {
            framework.setMediaTagEmbedder(function ($mt) {
                framework._.sfCommon.displayMediatagImage($mt, function (err, $image) {
                    // Convert src from blob URL to base64 data URL
                    Util.blobURLToImage($image.attr('src'), function (imgSrc) {
                        var img = new Image();
                        img.onload = function () { addImageToCanvas(img); };
                        img.src = imgSrc;
                    });
                });
            }, {
                fileType: ['image/']
            });

            // Export to drive as PNG
            var $saveToDriveButton = framework._.sfCommon.createButton('savetodrive', true, {
                callback: function () {
                    var defaultName = framework._.title.getTitle()
                                    || framework._.title.defaultTitle;
                    UI.prompt(Messages.exportPrompt, defaultName + '.png', function (name) {
                        if (name === null || !name.trim()) { return; }
                        APP.upload(name);
                    });
                }
            });
            var $saveToDrive = UIElements.getEntryFromButton($saveToDriveButton);
            $saveToDrive.appendTo($drawer);

        } else {
            framework._.sfCommon.createButton('', true, {
                title: Messages.canvas_imageEmbed,
                text: Messages.toolbar_insert,
                drawer: false,
                icon: 'file-image',
                name: 'mediatag'
            }).click(function () {
                $('<input>', {type:'file'}).on('change', onUpload).click();
            }).appendTo(framework._.toolbar.$bottomL);
        }

        if (framework.isReadOnly()) {
            setEditable(false);
        }

        // JezoDrive: Clear asks first (one tap wiped the board)
        $('#cp-app-whiteboard-clear').on('click', function () {
            UI.confirm(Messages.jd_wb_clearConfirm, function (yes) {
                if (!yes) { return; }
                canvas.clear();
                onLocal();
            });
        });

        // JezoDrive: pages. Page 1 stays in "content" (older copies, the
        // PNG export and the thumbnail read it), pages 2+ are in "jdPages".
        // Only the page on screen is in the canvas, so a board with many
        // pages stays as light as one screen.
        var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
        var emptyPage = function () { return { version: Fabric.version, objects: [] }; };
        var pagesData = [];
        var pageLoading = false;
        APP.page = 0;
        var $pageList = $controls.find('.jd-wb-page-list');
        var showPage;
        var renderPages = function () {
            $pageList.empty();
            var n = Math.max(pagesData.length, 1);
            $controls.toggleClass('jd-wb-one-page', n < 2);
            if (n < 2) { $controls.removeClass('jd-wb-pages-open'); return; }
            // Phones: one button "2/5" that opens the list
            var now = Messages._getKey('jd_wb_pageN', [APP.page + 1]);
            $controls.find('.jd-wb-page-now').text((APP.page + 1) + '/' + n)
                .attr({ title: now, 'aria-label': now });
            pagesData.forEach(function (p, i) {
                var label = Messages._getKey('jd_wb_pageN', [i + 1]);
                var $b = $(h('button.btn.jd-wb-page', { title: label, 'aria-label': label }, String(i + 1)));
                if (i === APP.page) { $b.addClass('btn-primary').attr('aria-current', 'page'); }
                $b.on('click', function () {
                    if (APP.jdSetPanel) { APP.jdSetPanel(null); }
                    showPage(i);
                });
                $pageList.append($b);
            });
            // Keep the current number visible in a row that scrolls sideways
            // (scrollIntoView would also scroll the page itself)
            var cur = $pageList.find('[aria-current]')[0];
            var row = cur && $(cur).parents('.jd-wb-page-list, .jd-wb-tools').filter(function () {
                return this.scrollWidth > this.clientWidth;
            })[0];
            if (row) {
                var r = cur.getBoundingClientRect(), rr = row.getBoundingClientRect();
                if (r.right > rr.right) { row.scrollLeft += r.right - rr.right + 44; }
                else if (r.left < rr.left) { row.scrollLeft -= rr.left - r.left + 8; }
            }
        };
        // The canvas holds the page on screen; copy it back before leaving it
        var keepCurrent = function () {
            if (pageLoading) { return; }
            pagesData[APP.page] = canvas.toDatalessJSON();
        };
        var isEmpty = function (p) { return !(p && Array.isArray(p.objects) && p.objects.length); };
        // newPage: another page, so undo starts empty (it must never bring
        // one page's drawing onto another)
        var loadPage = function (cb, newPage) {
            pageLoading = true;
            canvas.discardActiveObject();
            if (newPage) { canvas.historyProcessing = true; }
            canvas.loadFromJSON(clone(pagesData[APP.page] || emptyPage()), function () {
                pageLoading = false;
                if (newPage && typeof(canvas.clearHistory) === 'function') {
                    canvas.historyProcessing = false;
                    canvas.historyNextState = canvas._historyNext();
                    canvas.clearHistory();
                }
                // Viewers must not pick up (and move) what was just loaded
                if (framework.isLocked() || framework.isReadOnly()) {
                    canvas.forEachObject(function (o) { o.selectable = false; });
                }
                canvas.renderAll();
                onResize();
                if (cb) { cb(); }
            });
        };
        showPage = function (i, after) {
            if (pageLoading || i === APP.page || i < 0 || i >= pagesData.length) { return; }
            keepCurrent();
            // An empty page at the end goes away when you leave it: no
            // delete button needed for a page added by mistake
            var last = pagesData.length - 1;
            var dropped = APP.page === last && last > 0 && i < last && isEmpty(pagesData[last]);
            if (dropped) { pagesData.pop(); }
            APP.page = i;
            renderPages();
            loadPage(function () {
                $container.scrollTop(0).scrollLeft(0);
                if (dropped) { framework.localChange(); }
                if (after) { after(); }
            }, true);
        };
        $controls.find('.jd-wb-add-page').on('click', function () {
            if (pageLoading) { return; }
            keepCurrent();
            pagesData.push(emptyPage());
            showPage(pagesData.length - 1, function () { framework.localChange(); });
        });
        // A picture of every page, for printing
        var pageImage = function (json, w, ht) {
            return new Promise(function (resolve) {
                var sc = new Fabric.StaticCanvas(document.createElement('canvas'), {
                    width: w, height: ht, enableRetinaScaling: false
                });
                sc.loadFromJSON(clone(json || emptyPage()), function () {
                    var W = w, H = ht;
                    sc.forEachObject(function (o) {
                        var r = o.getBoundingRect(true, true);
                        W = Math.max(W, r.left + r.width);
                        H = Math.max(H, r.top + r.height);
                    });
                    sc.setWidth(Math.min(W, MAX));
                    sc.setHeight(Math.min(H, MAX));
                    sc.renderAll();
                    var url = sc.toDataURL({ format: 'png', multiplier: 2 });
                    sc.dispose();
                    resolve(url);
                });
            });
        };

        // ---------------------------------------------
        // End custom
        // ---------------------------------------------


        framework.onEditableChange(function () {
            var locked = framework.isLocked() || framework.isReadOnly();
            setEditable(!locked);
        });

        // JezoDrive: "Save as PDF or print": the drawing as one picture
        require(['/customize/jd-print.js'], function (Print) {
            Print.addButton(framework, function () {
                var md = framework._.cpNfInner.metadataMgr.getMetadataLazy();
                var title = md.title || md.defaultTitle;
                if (pagesData.length < 2) {
                    return Print.image(canvas.toDataURL({ format: 'png', multiplier: 2 }), title);
                }
                // JezoDrive: every page on its own sheet
                keepCurrent();
                var w = canvas.getWidth(), ht = canvas.getHeight();
                return Promise.all(pagesData.map(function (p) {
                    return pageImage(p, w, ht);
                })).then(function (srcs) { return Print.image(srcs, title); });
            }, 'PRINT_WHITEBOARD');
        });

        framework.setFileExporter('.png', function (cb) {
            $canvas[0].toBlob(function (blob) {
                cb(blob);
            });
        }, true);

        framework.setNormalizer(function (c) {
            return {
                content: c.content,
                jdPages: c.jdPages // JezoDrive: pages 2+
            };
        });

        var cleanHistory = function () {
            if (Array.isArray(canvas.historyUndo)) {
                canvas.historyUndo = canvas.historyUndo.slice(-100);
                canvas.historyRedo = canvas.historyRedo.slice(-100);
            }
        };

        framework.onContentUpdate(function (newContent, waitFor) {
            cleanHistory();
            // JezoDrive: all pages arrive; the one on screen is drawn
            pagesData = [newContent.content || emptyPage()].concat(
                Array.isArray(newContent.jdPages) ? newContent.jdPages : []);
            if (APP.page >= pagesData.length) { APP.page = pagesData.length - 1; }
            renderPages();
            loadPage(waitFor());
        });

        framework.setContentGetter(function () {
            cleanHistory();
            // JezoDrive: page 1 in "content", the others in "jdPages"
            keepCurrent();
            var out = { content: pagesData[0] || canvas.toDatalessJSON() };
            if (pagesData.length > 1) { out.jdPages = pagesData.slice(1); }
            return out;
        });

        framework.onReady(function () {
            var oldThumbnailState;
            var privateDat = metadataMgr.getPrivateData();
            if (!privateDat.thumbnails) { return; }
            var mkThumbnail = function () {
                if (framework.getState() !== 'READY') { return; }
                if (!framework._.cpNfInner.chainpad) { return; }
                var content = framework._.cpNfInner.chainpad.getUserDoc();
                if (content === oldThumbnailState) { return; }
                // JezoDrive: the drive's picture is page 1
                if (APP.page !== 0) { return; }
                var D = Thumb.getResizedDimensions($canvas[0], 'pad');
                Thumb.fromCanvas($canvas[0], D, function (err, b64) {
                    oldThumbnailState = content;
                    Thumb.setPadThumbnail(framework._.sfCommon, 'whiteboard', privateDat.channel, b64);
                });
            };
            window.setInterval(mkThumbnail, Thumb.UPDATE_INTERVAL);
            window.setTimeout(mkThumbnail, Thumb.UPDATE_FIRST);
        });

        canvas.on('mouse:up', onLocal);
        framework.start();
    };

    var initialContent = function () {
        return [
            h('div#cp-toolbar.cp-toolbar-container'),
            h('div#cp-app-whiteboard-canvas-area',
                h('div#cp-app-whiteboard-container',
                    h('canvas#cp-app-whiteboard-canvas', {
                    })
                )
            ),
            h('div#cp-app-whiteboard-controls', {
                style: {
                    display: 'block',
                }
            }, [
                // JezoDrive: the tools in one slim row; the pen settings
                // open above it from the pen button
                h('div.jd-wb-tools', [
                h('div.cp-whiteboard-type', [
                    h('button.btn.brush.btn-primary', {title: Messages.canvas_brush, 'aria-label': Messages.canvas_brush}, Icons.get('customize')),
                    h('button.btn.move', {title: Messages.canvas_select, 'aria-label': Messages.canvas_select}, Icons.get('select')),
                ]),
                h('div.cp-whiteboard-history', [
                    h('button.btn.undo', {title: Messages.undo, 'aria-label': Messages.undo}, Icons.get('undo')),
                    h('button.btn.redo', {title: Messages.redo, 'aria-label': Messages.redo}, Icons.get('redo')),
                ]),
                h('div.cp-whiteboard-text', [
                    h('button.btn', {
                            title: Messages.form_text_text,
                            'aria-label': Messages.form_text_text
                        }, Icons.get('type')),
                ]),
                h('button.btn#cp-app-whiteboard-delete', {
                    disabled: 'disabled',
                    title: Messages.canvas_delete,
                    'aria-label': Messages.canvas_delete
                }, Icons.get('trash-full')),
                // JezoDrive: pages; the numbers show once there are two
                h('div.jd-wb-pages', [
                    h('button.btn.jd-wb-page-now', { 'aria-expanded': 'false' }),
                    h('span.jd-wb-page-list'),
                    h('button.btn.jd-wb-add-page', {
                        title: Messages.jd_wb_addPage,
                        'aria-label': Messages.jd_wb_addPage
                    }, [Icons.get('add'), h('span.jd-wb-label', Messages.jd_wb_page)])
                ]),
                h('button.btn.jd-wb-pen', {
                    title: Messages.jd_wb_pen,
                    'aria-label': Messages.jd_wb_pen,
                    'aria-expanded': 'false'
                }, h('span.jd-wb-pen-dot')),
                ]),
                h('div.jd-wb-style', [
                // JezoDrive: Clear sits with the pen settings (rarely used)
                h('button#cp-app-whiteboard-clear.btn.btn-danger', [Icons.get ('clear-canvas'), h('span.jd-wb-label', Messages.canvas_clear)]), ' ',
                /*
                h('button#cp-app-whiteboard-toggledraw.btn.btn-secondary', Messages.canvas_disable),
                h('button#cp-app-whiteboard-toggledraw.btn.btn-secondary', Messages.canvas_disable),
                h('button#cp-app-whiteboard-delete.btn.btn-secondary', {
                    style: {
                        display: 'none',
                    }
                }, Messages.canvas_delete),*/
                h('div.cp-whiteboard-brush', [
                    // JezoDrive: thickness presets; 8 px to start (was 20)
                    h('div.jd-wb-sizes', [2, 4, 8, 16].map(function (n) {
                        return h('button.btn.jd-wb-size', {
                            'data-size': String(n),
                            title: Messages._getKey('jd_wb_size', [n]),
                            'aria-label': Messages._getKey('jd_wb_size', [n])
                        }, h('span', { style: { width: Math.max(n, 3) + 'px', height: Math.max(n, 3) + 'px' } }));
                    })),
                    h('div.cp-app-whiteboard-range-group', [
                        h('label', {
                            'for': 'cp-app-whiteboard-width'
                        }, Messages.canvas_width),
                        h('input#cp-app-whiteboard-width', {
                            type: 'range',
                            value: "8",
                            min: "1",
                            max: "100"
                        }),
                        h('span#cp-app-whiteboard-width-val', '8px')
                    ]),
                    h('div.cp-app-whiteboard-range-group', [
                        h('label', {
                            'for': 'cp-app-whiteboard-opacity',
                        }, Messages.canvas_opacity),
                        h('input#cp-app-whiteboard-opacity', {
                            type: 'range',
                            value: "1",
                            min: "0.1",
                            max: "1",
                            step: "0.1"
                        }),
                        h('span#cp-app-whiteboard-opacity-val', '100%')
                    ]),
                ]),
                h('div.cp-app-whiteboard-selected.cp-app-whiteboard-unselectable', [
                    h('img', {
                        title: Messages.canvas_currentBrush
                    })
                ]),
                UI.setHTML(h('div#cp-app-whiteboard-colors'), '&nbsp;'),
                ]),
            ]),
            h('div#cp-app-whiteboard-cursors', {
                style: {
                    display: 'none',
                    background: 'white',
                    'text-align': 'center',
                }
            }),
            h('div#cp-app-whiteboard-pickers'),
            h('div#cp-app-whiteboard-media-hidden')
        ];
    };

    var main = function () {
        // var framework;
        nThen(function (waitFor) {
            $(waitFor(function () {
                var $div = $('<div>').append(initialContent());
                $('body').append($div.html());
            }));
        }).nThen(function (waitFor) {
            require(['/lib/fabric-history.min.js'], waitFor());

            $('#cp-app-whiteboard-canvas-area').css('display', 'none');
            $('#cp-app-whiteboard-controls').css('display', 'none');
            // Framework initialization
            Framework.create({
                patchTransformer: ChainPad.NaiveJSONTransformer,
                toolbarContainer: '#cp-toolbar',
                contentContainer: '#cp-app-whiteboard-canvas-area',
                skipLink: '#cp-app-whiteboard-controls'
            }, waitFor(function (framework) {
                andThen2(framework);
            }));
        });
    };
    main();
});
