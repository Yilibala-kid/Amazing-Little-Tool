// Bilibili Toolbox - reader interaction bindings
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.animations) throw new Error('BilibiliToolbox: animations.js not loaded');
    if (!window.BilibiliToolbox?.readerPreferences) throw new Error('BilibiliToolbox: reader-preferences.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const definitions = Toolbox.readerPreferences.definitions;
    const SCALE_STEP = 0.1;

    function stop(handler) {
        return (event) => {
            event.stopPropagation();
            handler(event);
        };
    }

    function bindReaderInteractions(reader) {
        const on = (...args) => reader.eventBag.on(...args);
        const el = reader.el;

        [el.controls, el.settingsControls, el.settingsPanel].forEach(control => {
            on(control, 'mouseenter', () => reader.showControls());
            on(control, 'mouseleave', () => reader.scheduleHideControls());
        });
        on(el.reader, 'mouseleave', () => reader.scheduleHideControls());
        // Invisible toolbars cannot receive mouseenter. Wake from the canvas instead.
        on(el.reader, 'pointermove', event => {
            if (event.pointerType !== 'mouse' || reader.isDragging || reader.isSelectingScreenshot ||
                reader.controlsVisible || reader.isThumbnailsVisible()) return;
            reader.showControls();
            reader.scheduleHideControls();
        });
        on(el.settingsPanel, 'keydown', event => {
            if (event.key !== 'Escape') event.stopPropagation();
        });

        el.leftBtn.onclick = (event) => reader.turnFromSide(event, -1);
        el.rightBtn.onclick = (event) => reader.turnFromSide(event, 1);

        el.offsetIncBtn.onclick = (event) => reader.offsetPage(event, reader.isRightToLeft ? 1 : -1);
        el.offsetDecBtn.onclick = (event) => reader.offsetPage(event, reader.isRightToLeft ? -1 : 1);

        for (const [key, { button }] of Object.entries(definitions)) {
            if (button) el[button].onclick = stop(() => reader.cyclePreference(key));
        }
        for (const button of el.themes.children) {
            on(button, 'click', stop(() => reader.setPreference('interfaceTheme', button.dataset.theme)));
        }
        el.settingsBtn.onclick = stop(() => reader.toggleSettingsPanel());
        el.thumbnailsBtn.onclick = stop(() => reader.toggleThumbnails());

        el.resetViewBtn.onclick = stop(() => reader.resetTransform());
        el.screenshotBtn.onclick = stop(() => reader.startScreenshotSelection());
        el.fullScreenBtn.onclick = stop(() => reader.toggleFullscreen());

        el.rotateBtn.onclick = stop(() => {
            reader.rotation = (reader.rotation + 90) % 360;
            reader.syncRotateButton();
            reader.render(false);
        });

        el.closeBtn.onclick = () => reader.close();
        el.returnBtn.onclick = () => reader.close();
        el.retryBtn.onclick = () => reader.retryLoad();

        // Preview locally while scrubbing. Only a committed value starts an image load.
        on(el.pageSlider, 'input', () => {
            el.pageInfo.dataset.preview = '第 ' + el.pageSlider.value + ' 页';
            reader.paintPageSlider();
        });
        on(el.pageSlider, 'change', () => {
            delete el.pageInfo.dataset.preview;
            reader.jumpToImage(Number(el.pageSlider.value) - 1);
        });
        // Dragging back to the initial value does not fire change.
        on(el.pageSlider, 'pointerup', () => { delete el.pageInfo.dataset.preview; });
        on(el.pageSlider, 'pointercancel', () => reader.syncPageSlider(reader.displayedIndex, true));
        on(el.pageSlider, 'pointerdown', () => reader.showControls());
        on(el.pageSlider, 'keydown', event => {
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
                event.stopPropagation();
            }
        });
        on(el.pageInfo, 'click', (event) => {
            event.stopPropagation();
            reader.showPageInput();
        });
        on(el.pageInput, 'focus', () => el.pageInput.select());
        on(el.pageInput, 'keydown', (event) => {
            event.stopPropagation();
            if (event.key === 'Enter') {
                event.preventDefault();
                reader.jumpToPageFromInput();
                el.pageInput.blur();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                reader.hidePageInput();
                el.pageInput.blur();
            }
        });
        on(el.pageInput, 'blur', () => reader.jumpToPageFromInput());

        el.selectionCancelBtn.onclick = () => reader.cancelScreenshotSelection();
        el.selectionFullBtn.onclick = () => reader.selectFullScreenshot();
        el.selectionCopyBtn.onclick = () => { void reader.saveSelectionScreenshot('copy'); };
        el.selectionDownloadBtn.onclick = () => { void reader.saveSelectionScreenshot('download'); };
        on(el.selectionToolbar, 'keydown', event => {
            if (event.key !== 'Escape') event.stopPropagation();
        });
        on(el.selectionOverlay, 'pointerdown', reader.handleSelectionPointerDown);
        on(el.selectionOverlay, 'pointermove', reader.handleSelectionPointerMove);
        on(el.selectionOverlay, 'pointerup', reader.handleSelectionPointerUp);
        on(el.selectionOverlay, 'pointercancel', reader.handleSelectionPointerUp);
        on(el.reader, 'pointerdown', reader.handleSettingsOutsidePointerDown, true);

        on(el.imgContainer, 'wheel', (event) => {
            event.preventDefault();
            reader.animateTransform();
            reader.zoomAt(event.clientX, event.clientY, reader.scale + (event.deltaY > 0 ? -SCALE_STEP : SCALE_STEP));
        }, { passive: false });

        on(el.imgContainer, 'dblclick', (event) => {
            event.preventDefault();
            reader.toggleZoomAt(event.clientX, event.clientY);
        });

        on(el.imgContainer, 'mousedown', (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            reader.setTransformTransition('none');
            reader.isDragging = true;
            reader.initX = reader.translateX;
            reader.initY = reader.translateY;
            reader.startX = event.clientX;
            reader.startY = event.clientY;
            el.imgContainer.classList.add('is-grabbing');
        });

        on(el.imgContainer, 'mouseleave', () => {
            reader.isDragging = false;
            el.imgContainer.classList.remove('is-grabbing');
        });

        on(document, 'mousemove', reader.handleMouseMove);
        on(document, 'mouseup', reader.handleMouseUp);
        on(document, 'fullscreenchange', reader.handleFullscreenChange);
        on(window, 'keydown', reader.handleKeyDown);
        on(window, 'resize', reader.handleResize);

        on(el.reader, 'touchstart', reader.handleTouchStart, { passive: false });
        on(el.reader, 'touchmove', reader.handleTouchMove, { passive: false });
        on(el.reader, 'touchend', reader.handleTouchEnd, { passive: false });
        on(el.reader, 'touchcancel', reader.handleTouchEnd, { passive: false });
        reader.showControls();
    }

    Toolbox.readerInteractions = {
        bind: bindReaderInteractions
    };
})();
