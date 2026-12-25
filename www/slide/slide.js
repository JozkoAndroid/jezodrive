// SPDX-FileCopyrightText: 2023 XWiki CryptPad Team <contact@cryptpad.org> and contributors
//
// SPDX-License-Identifier: AGPL-3.0-or-later

define([
    'jquery',
    '/common/diffMarked.js',
],function ($, DiffMd) {

    var Slide = {
        index: 0,
        lastIndex: 0,
        content: [],
        changeHandlers: [],
    };
    var ifrw;
    var $modal;
    var $content;
    var options;
    var separator = '<hr data-pewpew="pezpez">';
    var separatorReg = /<hr data\-pewpew="pezpez">/g;
    var slideClass = 'cp-app-slide-frame';
    var Title;
    var Common;

    Slide.onChange = function (f) {
        if (typeof(f) === 'function') {
            Slide.changeHandlers.push(f);
        }
    };

    var getNumberOfSlides = Slide.getNumberOfSlides = function () {
        return $content.find('.' + slideClass).length;
    };

    var change = function (oldIndex, newIndex) {
        if (Slide.changeHandlers.length) {
            Slide.changeHandlers.some(function (f) {
                f(oldIndex, newIndex, getNumberOfSlides());
            });
        }
    };

    var updateFontSize = function () {
        // 20vh
        // 20 * 16 / 9vw
        var wbase = 20;
        var vh = 20;
        var $elem = $(window);
        // JezoDrive Studio: in the editor the preview frame is sized by CSS
        // (app-slide.less); text is 11.25% of its width, as when presenting.
        var frame = !Slide.shown && $content.find('.' + slideClass)[0];
        if (frame && frame.offsetWidth) {
            $content.css('font-size', (frame.offsetWidth * 0.1125) + 'px');
            return;
        }
        if (!Slide.shown) {
            wbase = 10;
            vh *= $content.height()/$(window).height();
            $elem = $content;
        }
        if ($elem.width() > 16/9*$elem.height()) {
            $content.css('font-size', vh+'vh');
            // $print.css('font-size', '20vh');
            return;
        }
        $content.css('font-size', (wbase*9/16)+'vw');
        // $print.css('font-size', (20*9/16)+'vw');
    };

    // JezoDrive auto-fit: shrink each slide's text until it fits its frame,
    // down to MIN_FIT of the normal size. A slide that still overflows gets
    // the cp-app-slide-overflow class and is reported to onFit handlers.
    var MIN_FIT = 0.5;
    var fitHandlers = [];
    Slide.overflowing = [];
    Slide.onFit = function (f) {
        if (typeof(f) === 'function') { fitHandlers.push(f); }
    };
    var fits = function (el) {
        return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    };
    // true: fits (maybe shrunk), false: too full even at MIN_FIT, null: hidden
    var fitSlide = function (el) {
        if (!el.clientHeight) { return null; }
        el.style.fontSize = '';
        if (fits(el)) { return true; }
        var lo = MIN_FIT, hi = 1;
        el.style.fontSize = (lo * 100) + '%';
        if (!fits(el)) { return false; }
        for (var k = 0; k < 7; k++) {
            var mid = (lo + hi) / 2;
            el.style.fontSize = (mid * 100) + '%';
            if (fits(el)) { lo = mid; } else { hi = mid; }
        }
        el.style.fontSize = (lo * 100) + '%';
        return true;
    };
    // Fit slides outside the editor view (the print copy): no reporting.
    Slide.fitFrames = function ($frames) {
        $frames.each(function (i, el) {
            $(el).toggleClass('cp-app-slide-overflow', fitSlide(el) === false);
        });
    };
    var lastFontSize;
    var sizeKey = function () {
        return $content.css('font-size') + '|' + $content.width() + 'x' + $content.height();
    };
    var fitSlides = Slide.fitSlides = function () {
        if (!$content) { return; }
        lastFontSize = sizeKey(); // the size this check is valid for
        var over = [];
        var measured = false;
        $content.find('.' + slideClass).each(function (i, el) {
            var res = fitSlide(el);
            if (res === null) { return; }
            measured = true;
            $(el).toggleClass('cp-app-slide-overflow', !res);
            if (!res) { over.push(i + 1); }
        });
        if (!measured) { return; }
        Slide.overflowing = over;
        fitHandlers.forEach(function (f) { f(over); });
    };
    var fitTo;
    var scheduleFit = Slide.scheduleFit = function () {
        clearTimeout(fitTo);
        fitTo = setTimeout(fitSlides, 60);
    };
    var updateFontSizeAndFit = Slide.updateFontSize = function () {
        updateFontSize();
        if (sizeKey() !== lastFontSize) { scheduleFit(); }
    };

    /*  JezoDrive themes and layouts, written as HTML comments in the Markdown
        so that people and Claude set them the same way:
            <!-- theme: paper -->       once, anywhere: the whole presentation
            <!-- layout: columns -->    in a slide: title, columns, image-left, image-right
            <!-- column -->            in a slide: the next column starts here
            <!-- style: background-color:#123; color:#fff -->   in a slide: its own look
        Comments inside code blocks are escaped by Markdown, so only real
        comments in the rendered HTML count. */
    var THEMES = Slide.THEMES = ['default', 'paper', 'midnight', 'chalk', 'bold'];
    var LAYOUTS = Slide.LAYOUTS = ['default', 'title', 'columns', 'image-left', 'image-right'];
    var LAYOUT_ALIASES = {
        'two-columns': 'columns',
        'three-columns': 'columns',
        'section': 'title',
        'center': 'title'
    };
    Slide.normalizeLayout = function (name) {
        name = String(name || '').toLowerCase();
        name = LAYOUT_ALIASES[name] || name;
        return LAYOUTS.indexOf(name) > 0 ? name : 'default';
    };
    var DIRECTIVE = /^\s*(theme|layout)\s*:\s*([a-z0-9-]+)\s*$/i;
    var COLUMN = /^\s*column\s*$/i;
    // Only looks, never addresses: no url(), nothing that leaves the frame
    var STYLE = /^\s*style\s*:([\s\S]*)$/i;
    var STYLE_PROPS = ['background', 'background-color', 'color', 'font-family', 'text-align'];
    var slideStyle = function (text) {
        return String(text).split(';').map(function (p) {
            var i = p.indexOf(':');
            var name = p.slice(0, i).trim().toLowerCase();
            var value = p.slice(i + 1).trim();
            if (i < 1 || STYLE_PROPS.indexOf(name) === -1 || !/^[#\w\s.,%()'-]+$/.test(value) || /url|image-set|expression/i.test(value)) { return ''; }
            return name + ':' + value.replace(/'/g, '') + ' !important';
        }).filter(Boolean).join(';');
    };
    var THEME_IN_HTML = /<!--\s*theme\s*:\s*([a-z0-9-]+)\s*-->/i;
    var MEDIA = 'img, media-tag, iframe, svg, video, pre.mermaid';

    Slide.theme = 'default';
    var themeHandlers = [];
    Slide.onTheme = function (f) {
        if (typeof(f) === 'function') { themeHandlers.push(f); }
    };
    var setTheme = function (html) {
        var m = THEME_IN_HTML.exec(html || '');
        var theme = m ? m[1].toLowerCase() : 'default';
        if (THEMES.indexOf(theme) === -1) { theme = 'default'; }
        if (theme === Slide.theme) { return; }
        var $viewer = $modal.closest('.cp-app-slide-viewer');
        $viewer.removeClass('cp-jd-theme-' + Slide.theme).addClass('cp-jd-theme-' + theme);
        Slide.theme = theme;
        themeHandlers.forEach(function (f) { f(theme); });
    };

    var isBlank = function (n) {
        return n.nodeType === 3 && !n.data.trim();
    };
    var isMedia = function (n) {
        if (n.nodeType !== 1) { return false; }
        if (n.matches(MEDIA)) { return true; }
        // a paragraph or link holding only an image
        return !n.textContent.trim() && !!n.querySelector(MEDIA);
    };
    var box = function (doc, cls, nodes) {
        var div = doc.createElement('div');
        div.className = 'cp-jd-box ' + cls;
        nodes.forEach(function (n) { div.appendChild(n); });
        return div;
    };
    // Split the blocks of one slide into its layout. Returns the new HTML and
    // the layout name ('' for a normal slide).
    var layoutSlide = function (html) {
        if (html.indexOf('<!--') === -1) { return { html: html, layout: '', style: '' }; }
        var style = '';
        // A template parses without loading images or frames
        var tpl = document.createElement('template');
        tpl.innerHTML = html;
        var root = tpl.content;
        var doc = root.ownerDocument;
        var layout = '';
        var parts = [[]];
        Array.prototype.slice.call(root.childNodes).forEach(function (n) {
            if (n.nodeType === 8) {
                var m = DIRECTIVE.exec(n.data);
                if (m && m[1].toLowerCase() === 'layout') {
                    var name = Slide.normalizeLayout(m[2]);
                    if (name !== 'default') { layout = name; }
                }
                var s = STYLE.exec(n.data);
                if (s) { style = slideStyle(s[1]); }
                if (m || s || COLUMN.test(n.data)) {
                    if (!m && !s) { parts.push([]); }
                    root.removeChild(n);
                    return;
                }
            }
            parts[parts.length - 1].push(n);
        });
        if (!layout && parts.length > 1) { layout = 'columns'; }
        var all = [].concat.apply([], parts);
        var blocks = function (list) {
            return list.filter(function (n) { return !isBlank(n) && n.nodeType !== 8; });
        };

        if (layout === 'columns') {
            // Headings at the top of the slide stay above the columns
            var head = [];
            var first = parts[0];
            while (first.length && (isBlank(first[0]) || /^H[1-6]$/.test(first[0].nodeName))) {
                head.push(first.shift());
            }
            if (parts.length === 1) {
                // No <!-- column --> markers: split the blocks in two halves
                var b = blocks(first);
                var half = Math.ceil(b.length / 2);
                parts = [b.slice(0, half), b.slice(half)];
            }
            var cols = parts.map(function (list) { return box(doc, 'cp-jd-col', list); });
            head.forEach(function (n) { root.appendChild(n); });
            root.appendChild(box(doc, 'cp-jd-cols', cols));
        } else if (layout === 'image-left' || layout === 'image-right') {
            var media = blocks(all).filter(isMedia)[0];
            if (media) {
                var text = all.filter(function (n) { return n !== media; });
                var mediaBox = box(doc, 'cp-jd-media', [media]);
                var textBox = box(doc, 'cp-jd-text', text);
                root.appendChild(box(doc, 'cp-jd-split', layout === 'image-left' ?
                    [mediaBox, textBox] : [textBox, mediaBox]));
            }
        } else if (layout === 'title') {
            root.appendChild(box(doc, 'cp-jd-center', all));
        }
        return { html: tpl.innerHTML, layout: layout, style: style };
    };

    var goTo = Slide.goTo = function (i) {
        i = i || 0;
        Slide.index = i;
        $content.find('.cp-app-slide-container').first().css('margin-left', -(i*100)+'%');
        updateFontSizeAndFit();
        change(Slide.lastIndex, Slide.index);
        $modal.find('#cp-app-slide-modal-left > span').css({
            opacity: Slide.index === 0? 0: 1
        });
        $modal.find('#cp-app-slide-modal-right > span').css({
            opacity: Slide.index === (getNumberOfSlides() -1)? 0: 1
        });
    };
    var draw = Slide.draw =  function (i) {
        if (typeof(Slide.content) !== 'string') { return; }

        var c = Slide.content;

        if (c === '') {
            var $empty = $('<img>', {
                src: '/customize/CryptPad_logo_grey.svg',
                alt: '',
                class: 'cp-app-code-preview-empty'
            });
            $content.html('').append($empty);
            $content.addClass('cp-app-slide-isempty');
            setTheme('');
            return;
            //c = $('<div>').append($empty).html();
        }
        $content.removeClass('cp-app-slide-isempty');

        var mediatagBg = '';
        if (options.background && options.background.mt) {
            mediatagBg = options.background.mt;
        }
        var bgColor = '';
        if (options.bgColor && !mediatagBg) {
            bgColor = 'background-color:'+options.bgColor+';';
        }
        var rendered = DiffMd.render(c);
        setTheme(rendered);
        var m = rendered.split(separatorReg).map(function (slide) {
            var res = layoutSlide(slide);
            var cls = slideClass + (res.layout ? ' cp-jd-layout-' + res.layout : '') + (/(^|;)color:/.test(res.style) ? ' cp-jd-own-color' : '') + (/font-family:|text-align:/.test(res.style) ? ' cp-jd-own-text' : '');
            var css = bgColor + res.style;
            return '<span class="cp-app-slide-container">' + mediatagBg +
                '<span class="' + cls + '"' + (css ? ' style="' + css + '"' : '') + '>' + res.html + '</span></span>';
        }).join('');

        try { DiffMd.apply(m, $content, Common); } catch (e) { return console.error(e); }
        // Fit in the same task as the redraw so an overflowing slide never
        // paints at full size first; images and diagrams refit when ready.
        // The text size first: without a slide on screen (first draw, empty
        // document) it was the one for presenting, four times too large.
        updateFontSize();
        fitSlides();

        var length = getNumberOfSlides();
        $modal.find('style.cp-app-slide-style').remove();
        if (options.style) {
            $modal.prepend($('<style>', {'class': 'cp-app-slide-style'}).text(options.style));
        }
        $content.find('.cp-app-slide-frame').each(function (i, el) {
            if (options.slide) {
                $('<div>', {'class': 'cp-app-slide-number'}).text((i+1)+'/'+length).appendTo($(el));
            }
            if (options.date) {
                $('<div>', {'class': 'cp-app-slide-date'}).text(new Date().toLocaleDateString()).appendTo($(el));
            }
            if (options.title) {
                $('<div>', {'class': 'cp-app-slide-title'}).text(Title.title).appendTo($(el));
            }
        });
        $content.removeClass('cp-app-slide-transition');
        if (options.transition || typeof(options.transition) === "undefined") {
            $content.addClass('cp-app-slide-transition');
        }
        //$content.find('.' + slideClass).hide();
        //$content.find('.' + slideClass + ':eq( ' + i + ' )').show();
        //$content.css('margin-left', -(i*100)+'vw');
        goTo(Math.min(i, getNumberOfSlides() - 1));
    };

    Slide.updateOptions = function () {
        draw(Slide.index);
    };

    var show = Slide.show = function (bool, content) {
        Slide.shown = bool;
        if (bool) {
            Slide.update(content);
            Slide.draw(Slide.index);
            $modal.addClass('cp-app-slide-shown');

            $('textarea').blur();
            $(ifrw).focus();

            change(null, Slide.index);
            Common.setPresentUrl(true);
            updateFontSizeAndFit();
            return;
        }
        if (Slide.isEmbed) { return; }
        Common.setTabTitle(); // Remove the slide number from the title
        Common.setPresentUrl(false);
        change(Slide.index, null);
        $modal.removeClass('cp-app-slide-shown');
        updateFontSizeAndFit();
    };

    Slide.update = function (content, force) {
        updateFontSize();
        if (!content) { content = ''; }
        var old = Slide.content;
        Slide.content = content.replace(/\n\s*\-\-\-\s*\n/g, '\n\n'+separator+'\n\n');
        if (force || old !== Slide.content) {
            draw(Slide.index);
            return;
        }
        change(Slide.lastIndex, Slide.index);
    };

    DiffMd.onPluginLoaded(function () {
        Slide.update(Slide.content, true);
    });

    Slide.left = function () {
        console.log('left');
        Slide.lastIndex = Slide.index;

        var i = Slide.index = Math.max(0, Slide.index - 1);
        Slide.goTo(i);
    };

    Slide.right = function () {
        console.log('right');
        Slide.lastIndex = Slide.index;

        var i = Slide.index = Math.min(getNumberOfSlides() -1, Slide.index + 1);
        Slide.goTo(i);
    };

    Slide.first = function () {
        console.log('first');
        Slide.lastIndex = Slide.index;

        var i = Slide.index = 0;
        Slide.goTo(i);
    };

    Slide.last = function () {
        console.log('end');
        Slide.lastIndex = Slide.index;

        var i = Slide.index = getNumberOfSlides() - 1;
        Slide.goTo(i);
    };

    var addEvent = function () {
        console.log($modal);
        var icon_to;
        var mousemove = function () {
            var $buttons = $modal.find('.cp-app-slide-modal-button');
            $buttons.show();
            if (icon_to) { window.clearTimeout(icon_to); }
            icon_to = window.setTimeout(function() {
                $buttons.fadeOut();
            }, 1000);
        };
        
        $modal.mousemove(mousemove);
        $modal.on('touchstart', mousemove);
        $modal.on('touchend', mousemove);
        $modal.on('touchcancel', mousemove);
        $modal.on('touchmove', mousemove);

        $modal.find('#cp-app-slide-modal-exit').click(function () {
            var ev = $.Event("keyup");
            ev.which = 27;
            $modal.trigger(ev);
        });
        $modal.find('#cp-app-slide-modal-left').click(function () {
            var ev = $.Event("keyup");
            ev.which = 37;
            $modal.trigger(ev);
        });
        $modal.find('#cp-app-slide-modal-right').click(function () {
            console.log('right');
            var ev = $.Event("keyup");
            ev.which = 39;
            $modal.trigger(ev);
        });

        $('.CodeMirror').keyup(function (e) { e.stopPropagation(); });
        $(ifrw).on('keyup', function (e) {
            //if (!Slide.shown) { return; }
            if (e.ctrlKey) { return; }
            switch(e.which) {
                case 33: // pageup
                case 38: // up
                case 37: // left
                    Slide.left();
                    break;
                case 34: // pagedown
                case 32: // space
                case 40: // down
                case 39: // right
                    Slide.right();
                    break;
                case 36: // home
                    Slide.first();
                    break;
                case 35: // end
                    Slide.last();
                    break;
                case 27: // esc
                    show(false);
                    break;
                default:
                    console.log(e.which);
            }
        });
    };

    // Swipe
    var addSwipeEvents = function () {
        var touch = {
            maxTime: 2000,
            minXDist: 150,
            maxYDist: 100
        };

        var resetSwipe = function () {
            touch.x = 0;
            touch.y = 0;
            touch.time = 0;
        };

        $content.on('touchstart', function (e) {
            e.preventDefault();
            resetSwipe();
            var t = e.originalEvent.changedTouches[0];
            touch.x = t.pageX;
            touch.y = t.pageY;
            touch.time = new Date().getTime();
        });

        $content.on('touchend', function (e) {
            e.preventDefault();
            var t = e.originalEvent.changedTouches[0];
            var xDist = t.pageX - touch.x;
            var yDist = t.pageY - touch.y;
            var time = new Date().getTime() - touch.time;
            if (time <= touch.maxTime && Math.abs(xDist) >= touch.minXDist && Math.abs(yDist) <= touch.maxYDist) {
                if (xDist < 0) {
                    Slide.right();
                    return;
                }
                Slide.left();
            }
        });

        $content.on('touchmove', function (e){
            e.preventDefault();
        });
    };


    Slide.setModal = function (common, $m, $c, opt, ph) {
        Common = common;
        $modal = Slide.$modal = $m;
        $content = Slide.$content = $c;
        ifrw = Slide.ifrw = window;
        Slide.placeholder = ph;
        options = Slide.options = opt;
        addEvent();
        addSwipeEvents();
        $(window).resize(updateFontSizeAndFit);
        // The preview also changes size when side panels open or close
        if (window.ResizeObserver) {
            new ResizeObserver(function () { updateFontSizeAndFit(); }).observe($m[0]);
        }
        // Images and diagrams finish after draw(): fit again when they do.
        $content[0].addEventListener('load', scheduleFit, true);
        new MutationObserver(scheduleFit).observe($content[0], { childList: true, subtree: true });
        Slide.isEmbed = common.getMetadataMgr().getPrivateData().isEmbed;
        if (Slide.isEmbed) {
            $modal.find('#cp-app-slide-modal-exit').remove();
        }
    };

    Slide.setTitle = function (titleObj) {
        Title = titleObj;
        Title.onTitleChange(function () { draw(Slide.index); });
    };

    return Slide;
});
