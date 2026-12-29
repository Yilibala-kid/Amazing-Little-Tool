// Bilibili Toolbox - reader screenshot selection helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const readerScreenshot = Toolbox.readerScreenshot;
    const MIN_SELECTION_SIZE = 8;

    const START_HINT = '拖动框选，或点击「全图」';
    const READY_HINT = '拖动选区或边角调整';

    const methods = {
        setSelectionHint(text, error = false) {
            this.el.selectionHint.classList.toggle('is-error', error);
            this.el.selectionStatus.textContent = text;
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

        overlapsImage(rect) {
            return this.selectionImages.some(image => readerScreenshot.intersects(rect, image));
        },

        updateSelectionActions() {
            if (!this.isSelectingScreenshot) return;
            const rect = this.normalizeSelectionRect();
            const locked = Boolean(this.screenshotTask || this.selectionDrag);
            const enabled = !locked && this.hasValidSelection(rect) && this.overlapsImage(rect);
            this.el.selectionCopyBtn.disabled = this.el.selectionDownloadBtn.disabled = !enabled;
            this.el.selectionFullBtn.disabled = locked;
            this.el.selectionToolbar.setAttribute('aria-busy', String(Boolean(this.screenshotTask)));
        },

        setSelectionRect(rect) {
            this.selectionStart = rect ? { x: rect.x, y: rect.y } : null;
            this.selectionCurrent = rect ? { x: rect.x + rect.width, y: rect.y + rect.height } : null;
            this.updateSelectionBox();
            this.updateSelectionActions();
        },

        updateSelectionBox() {
            const rect = this.normalizeSelectionRect();
            const box = this.el.selectionBox;
            const valid = this.hasValidSelection(rect);
            box.classList.toggle('has-valid-selection', valid);
            if (valid) {
                const { width, height } = readerScreenshot.getOutputSize(rect);
                this.el.selectionSize.textContent = `${width} × ${height} px`;
            } else this.el.selectionSize.textContent = '';
            if (!rect) {
                box.style.display = 'none';
                return;
            }
            Object.assign(box.style, {
                display: 'block', left: `${rect.x}px`, top: `${rect.y}px`,
                width: `${rect.width}px`, height: `${rect.height}px`
            });
        },

        // Map a crop to the same part of the image after a viewport resize.
        realignSelection() {
            const old = readerScreenshot.getBounds(this.selectionImages);
            const rect = this.selectionDrag ? this.selectionDrag.previous : this.normalizeSelectionRect();
            this.endSelectionDrag();
            this.selectionImages = this.getVisibleImageDescriptors();
            const next = readerScreenshot.getBounds(this.selectionImages);
            if (!rect || !old || !next) {
                this.setSelectionRect(null);
                this.setSelectionHint(START_HINT);
                return;
            }
            const sx = next.width / old.width, sy = next.height / old.height;
            const adjusted = {
                x: next.x + (rect.x - old.x) * sx, y: next.y + (rect.y - old.y) * sy,
                width: rect.width * sx, height: rect.height * sy
            };
            this.setSelectionRect(this.hasValidSelection(adjusted) ? adjusted : null);
            if (!this.screenshotTask) {
                if (this.hasValidSelection()) this.showSelectionState();
                else this.setSelectionHint(START_HINT);
            }
        },

        moveSelection(rect, dx, dy) {
            const bounds = this.el.reader.getBoundingClientRect();
            const clamp = (value, space) => Math.max(Math.min(0, space), Math.min(Math.max(0, space), value));
            const x = clamp(rect.x + dx, bounds.width - rect.width);
            const y = clamp(rect.y + dy, bounds.height - rect.height);
            this.setSelectionRect({ ...rect, x, y });
        },

        showSelectionState() {
            if (this.overlapsImage(this.normalizeSelectionRect())) this.setSelectionHint(READY_HINT);
            else this.setSelectionHint('选区未覆盖图片', true);
        },

        endSelectionDrag() {
            if (!this.selectionDrag) return;
            const { pointerId } = this.selectionDrag;
            this.selectionDrag = null;
            this.el.selectionOverlay.classList.remove('is-dragging');
            if (this.el.selectionOverlay.hasPointerCapture?.(pointerId)) {
                this.el.selectionOverlay.releasePointerCapture(pointerId);
            }
        },

        startScreenshotSelection() {
            if (this.isSelectingScreenshot) return;
            this.swipe?.reset();
            this.setTransformTransition('none');
            this.clearPendingTap();
            this.currentIndex = this.displayedIndex ?? this.currentIndex;
            this.applyTransform();
            this.selectionImages = this.getVisibleImageDescriptors();
            this.isSelectingScreenshot = true;
            this.pageFlipToken += 1;
            this.selectionWasControlsVisible = this.controlsVisible;
            this.setSelectionRect(null);
            this.hideSettingsPanel();
            this.el.toast.classList.remove('is-visible');
            this.el.selectionOverlay.style.display = 'block';
            this.setSelectionHint(START_HINT);
            this.hideControls();
            if (this.hideTimer) clearTimeout(this.hideTimer);
        },

        cancelScreenshotSelection(restoreControls = true) {
            if (!this.isSelectingScreenshot) return;
            this.isSelectingScreenshot = false;
            this.screenshotTask?.cancel();
            this.screenshotTask = null;
            this.endSelectionDrag();
            this.setSelectionRect(null);
            this.selectionImages = null;
            this.el.selectionOverlay.style.display = 'none';
            if (restoreControls) {
                this.selectionWasControlsVisible ? this.showControls() : this.hideControls();
                this.el.reader.focus({ preventScroll: true });
                if (this.viewMode === 'adaptive' && this.renderViewMode !== this.effectiveViewMode) this.render(false);
            }
        },

        handleSelectionPointerDown(e) {
            if (!this.isSelectingScreenshot || this.screenshotTask || this.selectionDrag || e.button !== 0 ||
                e.target.closest?.('.comic-selection-toolbar')) return;
            const handle = e.target.closest?.('.comic-sel-handle');
            const rect = this.normalizeSelectionRect();
            const valid = this.hasValidSelection(rect);
            if (handle && !valid) return;
            e.preventDefault();

            const drag = { pointerId: e.pointerId, mode: 'create', previous: rect };
            this.el.reader.focus({ preventScroll: true });
            if (handle || (valid && e.target === this.el.selectionBox)) {
                this.selectionStart = { x: rect.x, y: rect.y };
                this.selectionCurrent = { x: rect.x + rect.width, y: rect.y + rect.height };
                if (handle) {
                    drag.mode = 'resize';
                    drag.direction = handle.dataset.dir;
                    // Keep the grabbed edge anchored even when a finger lands off-centre.
                    const pt = this.getReaderPoint(e.clientX, e.clientY);
                    drag.offsetX = pt.x - (drag.direction.includes('w') ? rect.x : rect.x + rect.width);
                    drag.offsetY = pt.y - (drag.direction.includes('n') ? rect.y : rect.y + rect.height);
                    this.setSelectionHint('拖动边角调整选区范围');
                } else {
                    drag.mode = 'move';
                    drag.start = this.getReaderPoint(e.clientX, e.clientY);
                    this.setSelectionHint('拖动选区移动截图范围');
                }
            } else {
                this.selectionStart = this.getReaderPoint(e.clientX, e.clientY);
                this.selectionCurrent = this.selectionStart;
                this.updateSelectionBox();
                this.setSelectionHint('正在框选');
            }

            this.selectionDrag = drag;
            this.el.selectionOverlay.classList.add('is-dragging');
            this.updateSelectionActions();
            this.el.selectionOverlay.setPointerCapture?.(e.pointerId);
        },

        handleSelectionPointerMove(e) {
            const drag = this.selectionDrag;
            if (!this.isSelectingScreenshot || !drag || e.pointerId !== drag.pointerId) return;
            e.preventDefault();

            const pt = this.getReaderPoint(e.clientX - (drag.offsetX || 0), e.clientY - (drag.offsetY || 0));
            if (drag.mode === 'move') {
                this.moveSelection(drag.previous, pt.x - drag.start.x, pt.y - drag.start.y);
                return;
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
        },

        handleSelectionPointerUp(e) {
            if (!this.isSelectingScreenshot || !this.selectionDrag || e.pointerId !== this.selectionDrag.pointerId) return;
            const { previous } = this.selectionDrag;
            const cancelled = e.type === 'pointercancel' || e.type === 'lostpointercapture';
            if (!cancelled) this.handleSelectionPointerMove(e);
            this.endSelectionDrag();
            if (cancelled || !this.hasValidSelection()) {
                this.setSelectionRect(previous);
                if (previous) this.showSelectionState();
                else this.setSelectionHint(cancelled ? START_HINT : '选区太小，请重新框选', !cancelled);
                return;
            }
            this.updateSelectionActions();
            this.showSelectionState();
        },

        async saveSelectionScreenshot(action = 'download') {
            if (this.screenshotTask || this.selectionDrag || !this.isSelectingScreenshot) return;
            const rect = this.normalizeSelectionRect();
            if (!this.hasValidSelection(rect)) return this.setSelectionHint(START_HINT);
            if (!this.overlapsImage(rect)) return this.showSelectionState();
            await this.captureScreenshot(rect, action);
        },

        selectFullScreenshot() {
            if (this.screenshotTask || this.selectionDrag || !this.isSelectingScreenshot) return;
            this.selectionImages = this.getVisibleImageDescriptors();
            const rect = readerScreenshot.getBounds(this.selectionImages);
            if (!rect) return this.setSelectionHint('当前没有可截图的页面', true);
            this.setSelectionRect(rect);
            this.setSelectionHint('已选中全图');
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
