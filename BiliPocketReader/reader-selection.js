// Bilibili Toolbox - reader screenshot selection helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const readerScreenshot = Toolbox.readerScreenshot;
    const MIN_SELECTION_SIZE = 8;

    const methods = {
        setSelectionHint(text) {
            this.el.selectionHint.textContent = text;
        },

        getReaderPoint(clientX, clientY) {
            const rect = this.el.reader.getBoundingClientRect();
            return {
                x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
                y: Math.max(0, Math.min(rect.height, clientY - rect.top))
            };
        },

        normalizeSelectionRect(start = this.selectionStart, end = this.selectionCurrent) {
            if (!start || !end) return null;
            return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
        },

        hasValidSelection(rect = this.normalizeSelectionRect()) {
            return Boolean(rect && rect.width >= MIN_SELECTION_SIZE && rect.height >= MIN_SELECTION_SIZE);
        },

        updateSelectionActions() {
            const enabled = this.hasValidSelection() && !this.screenshotTask;
            for (const button of [this.el.selectionCopyBtn, this.el.selectionDownloadBtn]) {
                if (!button) continue;
                button.disabled = !enabled;
            }
        },

        updateSelectionBox() {
            const rect = this.normalizeSelectionRect();
            const box = this.el.selectionBox;
            box.classList.toggle('has-valid-selection', this.hasValidSelection(rect));
            if (!rect) {
                box.style.display = 'none';
                return;
            }
            Object.assign(box.style, {
                display: 'block', left: `${rect.x}px`, top: `${rect.y}px`,
                width: `${rect.width}px`, height: `${rect.height}px`
            });
        },

        clearSelectionBox() {
            this.endSelectionDrag();
            this.selectionStart = null;
            this.selectionCurrent = null;
            this.updateSelectionBox();
            this.updateSelectionActions();
        },

        endSelectionDrag() {
            if (!this.selectionDrag) return;
            const { pointerId } = this.selectionDrag;
            this.selectionDrag = null;
            if (this.el.selectionOverlay.hasPointerCapture?.(pointerId)) {
                this.el.selectionOverlay.releasePointerCapture(pointerId);
            }
        },

        startScreenshotSelection() {
            if (this.isSelectingScreenshot) return;
            this.swipe?.reset();
            Toolbox.animations?.cancel(this.el.imgContainer, true);
            this.currentIndex = this.displayedIndex ?? this.currentIndex;
            this.applyTransform();
            this.isSelectingScreenshot = true;
            this.pageFlipToken += 1;
            this.selectionWasControlsVisible = this.controlsVisible;
            this.clearSelectionBox();
            this.hideSettingsPanel();
            this.el.selectionOverlay.style.display = 'block';
            this.setSelectionHint('\u62d6\u52a8\u9009\u62e9\u622a\u56fe\u8303\u56f4\uff0c\u5b8c\u6210\u540e\u70b9\u51fb\u590d\u5236\u6216\u4e0b\u8f7d');
            this.hideControls();
            if (this.hideTimer) clearTimeout(this.hideTimer);
        },

        cancelScreenshotSelection(restoreControls = true) {
            this.screenshotTask?.cancel();
            if (!this.isSelectingScreenshot) return;
            this.isSelectingScreenshot = false;
            this.clearSelectionBox();
            this.el.selectionOverlay.style.display = 'none';
            this.setSelectionHint('\u62d6\u52a8\u9009\u62e9\u622a\u56fe\u8303\u56f4\uff0c\u5b8c\u6210\u540e\u70b9\u51fb\u590d\u5236\u6216\u4e0b\u8f7d');
            if (restoreControls) {
                this.selectionWasControlsVisible ? this.showControls() : this.hideControls();
                if (this.viewMode === 'adaptive' && this.renderViewMode !== this.effectiveViewMode) this.render(false);
            }
        },

        handleSelectionPointerDown(e) {
            if (!this.isSelectingScreenshot || this.selectionDrag || e.button === 2 || e.target.closest?.('button')) return;
            const handle = e.target.closest?.('.comic-sel-handle');
            const rect = this.normalizeSelectionRect();
            const valid = this.hasValidSelection(rect);
            if (handle && !valid) return;
            e.preventDefault();

            const drag = { pointerId: e.pointerId, mode: 'create' };
            if (handle || (valid && e.target === this.el.selectionBox)) {
                this.selectionStart = { x: rect.x, y: rect.y };
                this.selectionCurrent = { x: rect.x + rect.width, y: rect.y + rect.height };
                if (handle) {
                    drag.mode = 'resize';
                    drag.direction = handle.dataset.dir;
                    this.setSelectionHint('拖动边角调整选区范围');
                } else {
                    drag.mode = 'move';
                    drag.start = this.getReaderPoint(e.clientX, e.clientY);
                    drag.rect = rect;
                    this.setSelectionHint('拖动选区移动截图范围');
                }
            } else {
                this.selectionStart = this.getReaderPoint(e.clientX, e.clientY);
                this.selectionCurrent = this.selectionStart;
                this.updateSelectionBox();
                this.updateSelectionActions();
                this.setSelectionHint('拖动选择截图范围，完成后拖动边角微调');
            }

            this.selectionDrag = drag;
            this.el.selectionOverlay.setPointerCapture?.(e.pointerId);
        },

        handleSelectionPointerMove(e) {
            const drag = this.selectionDrag;
            if (!this.isSelectingScreenshot || !drag || e.pointerId !== drag.pointerId) return;
            e.preventDefault();

            const pt = this.getReaderPoint(e.clientX, e.clientY);
            if (drag.mode === 'move') {
                const readerRect = this.el.reader.getBoundingClientRect();
                const dx = pt.x - drag.start.x;
                const dy = pt.y - drag.start.y;
                const rect = drag.rect;
                const x = Math.max(0, Math.min(readerRect.width - rect.width, rect.x + dx));
                const y = Math.max(0, Math.min(readerRect.height - rect.height, rect.y + dy));
                this.selectionStart = { x, y };
                this.selectionCurrent = { x: x + rect.width, y: y + rect.height };
            } else if (drag.mode === 'resize') {
                const direction = drag.direction;
                if (direction.includes('w')) this.selectionStart.x = Math.min(pt.x, this.selectionCurrent.x - MIN_SELECTION_SIZE);
                if (direction.includes('e')) this.selectionCurrent.x = Math.max(pt.x, this.selectionStart.x + MIN_SELECTION_SIZE);
                if (direction.includes('n')) this.selectionStart.y = Math.min(pt.y, this.selectionCurrent.y - MIN_SELECTION_SIZE);
                if (direction.includes('s')) this.selectionCurrent.y = Math.max(pt.y, this.selectionStart.y + MIN_SELECTION_SIZE);
            } else {
                this.selectionCurrent = pt;
            }

            this.updateSelectionBox();
            this.updateSelectionActions();
        },

        handleSelectionPointerUp(e) {
            if (!this.isSelectingScreenshot || !this.selectionDrag || e.pointerId !== this.selectionDrag.pointerId) return;
            e.preventDefault();
            this.endSelectionDrag();

            if (this.hasValidSelection()) {
                this.updateSelectionBox();
                this.updateSelectionActions();
                this.setSelectionHint('\u9009\u533a\u5df2\u5c31\u7eea\uff0c\u62d6\u52a8\u8fb9\u89d2\u5fae\u8c03\uff0c\u6216\u70b9\u51fb\u590d\u5236\u6216\u4e0b\u8f7d');
            } else {
                this.clearSelectionBox();
                this.setSelectionHint('\u9009\u533a\u592a\u5c0f\uff0c\u8bf7\u91cd\u65b0\u62d6\u52a8\u9009\u62e9');
            }
        },

        async saveSelectionScreenshot(action = 'download') {
            if (this.screenshotTask) return;
            if (!this.hasValidSelection()) {
                this.showReaderMessage('\u8bf7\u5148\u62d6\u52a8\u9009\u51fa\u622a\u56fe\u8303\u56f4', true);
                return;
            }

            let success;
            try {
                const capture = this.captureScreenshot(this.normalizeSelectionRect(), action);
                this.updateSelectionActions();
                success = await capture;
            } finally {
                this.updateSelectionActions();
            }
            if (success && this.isSelectingScreenshot) {
                this.updateSelectionBox();
                const result = action === 'copy' ? '\u5df2\u590d\u5236' : '\u5df2\u4e0b\u8f7d';
                this.setSelectionHint(`\u622a\u56fe${result}\uff0c\u53ef\u7ee7\u7eed\u8c03\u6574\u9009\u533a\u6216\u70b9\u51fb\u53d6\u6d88\u622a\u56fe\u9000\u51fa`);
            }
        },

        selectFullScreenshot() {
            const descriptors = this.getVisibleImageDescriptors();
            const rect = readerScreenshot.getBounds(descriptors);
            if (!rect) {
                this.showReaderMessage('\u5f53\u524d\u6ca1\u6709\u53ef\u622a\u56fe\u7684\u9875\u9762', true);
                return;
            }

            this.clearSelectionBox();
            this.selectionStart = { x: rect.x, y: rect.y };
            this.selectionCurrent = { x: rect.x + rect.width, y: rect.y + rect.height };
            this.updateSelectionBox();
            this.updateSelectionActions();
            this.setSelectionHint('\u5df2\u9009\u62e9\u6574\u5f20\u56fe\u7247\uff0c\u53ef\u8c03\u6574\u9009\u533a\u6216\u70b9\u51fb\u590d\u5236\u6216\u4e0b\u8f7d');
        }
    };

    function attach(reader) {
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerSelection = {
        attach,
        methods
    };
})();
