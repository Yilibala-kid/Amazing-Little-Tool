// Bilibili Toolbox - Comic Reader
(function() {
    'use strict';

    // ============ 常量定义 ============
    const MOBILE_BREAKPOINT = 768;
    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');
    if (!window.BilibiliToolbox?.storage) throw new Error('BilibiliToolbox: storage-service.js not loaded');
    if (!window.BilibiliToolbox?.comicImages) throw new Error('BilibiliToolbox: comic-reader-images.js not loaded');
    if (!window.BilibiliToolbox?.animations) throw new Error('BilibiliToolbox: animations.js not loaded');
    if (!window.BilibiliToolbox?.readerPreferences) throw new Error('BilibiliToolbox: reader-preferences.js not loaded');
    if (!window.BilibiliToolbox?.readerScreenshot) throw new Error('BilibiliToolbox: reader-screenshot.js not loaded');
    if (!window.BilibiliToolbox?.readerTransform) throw new Error('BilibiliToolbox: reader-transform.js not loaded');
    if (!window.BilibiliToolbox?.readerSelection) throw new Error('BilibiliToolbox: reader-selection.js not loaded');
    if (!window.BilibiliToolbox?.readerDom) throw new Error('BilibiliToolbox: reader-dom.js not loaded');
    if (!window.BilibiliToolbox?.readerThumbnails) throw new Error('BilibiliToolbox: reader-thumbnails.js not loaded');
    if (!window.BilibiliToolbox?.readerSettings) throw new Error('BilibiliToolbox: reader-settings.js not loaded');
    if (!window.BilibiliToolbox?.readerTouch) throw new Error('BilibiliToolbox: reader-touch.js not loaded');
    if (!window.BilibiliToolbox?.ReaderSwipe) throw new Error('BilibiliToolbox: reader-swipe.js not loaded');
    if (!window.BilibiliToolbox?.readerPageGroups) throw new Error('BilibiliToolbox: comic-reader-page-groups.js not loaded');
    if (!window.BilibiliToolbox?.ReaderImageLoader) throw new Error('BilibiliToolbox: reader-image-loader.js not loaded');
    if (!window.BilibiliToolbox?.readerInteractions) throw new Error('BilibiliToolbox: comic-reader-interactions.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const Shared = window.Shared;
    const bilibiliDom = Toolbox.bilibiliDom;
    const animations = Toolbox.animations;
    const comicImages = Toolbox.comicImages;
    const readerPreferences = Toolbox.readerPreferences;
    const readerScreenshot = Toolbox.readerScreenshot;
    const readerTransform = Toolbox.readerTransform;
    const readerSelection = Toolbox.readerSelection;
    const readerDom = Toolbox.readerDom;
    const readerPageGroups = Toolbox.readerPageGroups;
    const readerInteractions = Toolbox.readerInteractions;
    // ============ 漫画模式功能 ============

    class BiliComicReader {
        constructor() {
            Object.assign(this, readerPreferences.load());
            // 状态管理
            this.imgList = [];
            this.currentIndex = 0;
            this.displayedIndex = 0;
            this.resumePage = null;
            this.loadTimer = null;
            this.renderViewMode = null;
            this.scale = 1;
            this.fitScale = 1;
            this.sharpDisplayFitRatio = 1;
            this.translateX = 0;
            this.translateY = 0;
            this.hideTimer = null;
            this.messageTimer = null;
            this.rotation = 0;
            this.activePageCount = 1;
            this.controlsVisible = true;
            this.isTouchDevice = Shared.isTouchLikeDevice();
            this.isSelectingScreenshot = false;
            this.selectionDrag = null;
            this.selectionStart = null;
            this.selectionCurrent = null;
            this.selectionWasControlsVisible = true;
            this.pageFlipToken = 0;
            this.transformTransitionTimer = null;
            this.isOpen = false;
            this.isPreparing = false;
            this.entryImageObserver = null;
            this.entryImageTimer = null;
            this.entryButton = null;
            this.screenshotTask = null;
            this.focusTimer = null;
            this.resizeFrame = null;

            // 拖拽状态
            this.isDragging = false;
            this.startX = 0;
            this.startY = 0;
            this.initX = 0;
            this.initY = 0;


            // DOM 元素引用
            this.el = {};
            this.imageLoader = new Toolbox.ReaderImageLoader(this);
            this.eventBag = null;

            readerTransform.attach(this);
            readerSelection.attach(this);
            readerDom.attach(this);
            Toolbox.readerThumbnails.attach(this);
            Toolbox.readerSettings.attach(this);
            Toolbox.readerTouch.attach(this);
            this.swipe = new Toolbox.ReaderSwipe(this);

            // Mixins bind their own methods; only core handlers need binding here.
            ['handleKeyDown', 'handleFullscreenChange', 'handleResize'].forEach(name => {
                this[name] = this[name].bind(this);
            });
        }

        // 1. 初始化入口按钮
        init() {
            if (this.entryButton) return;
            const entryBtn = document.createElement('button');
            this.entryButton = entryBtn;
            entryBtn.appendChild(Toolbox.icon('book'));
            entryBtn.title = '打开漫画阅读器';
            entryBtn.setAttribute('aria-label', '打开漫画阅读器');
            entryBtn.className = `comic-entry-btn${this.isTouchDevice ? ' comic-entry-btn-touch' : ''}`;
            document.body.appendChild(entryBtn);

            entryBtn.onclick = () => this.start();
            this.prepareImages();
        }

        // Some articles add more image URLs after the entry button appears.
        prepareImages() {
            if (this.isOpen || this.isPreparing) return;
            this.isPreparing = true;
            this.currentIndex = 0;
            this.displayedIndex = 0;
            const refresh = () => {
                this.entryImageTimer = null;
                if (!this.isPreparing) return;
                const images = this.collectReaderImages();
                if (images.length === this.imgList.length && images.every((src, i) => src === this.imgList[i])) return;
                this.imgList = images;
                this.preloadImages(0);
            };
            this.entryImageObserver = new MutationObserver(() => {
                if (this.entryImageTimer !== null) return;
                this.entryImageTimer = setTimeout(refresh, 50);
            });
            this.entryImageObserver.observe(document.body, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: comicImages.IMAGE_ATTRS
            });
            refresh();
        }

        stopPreparingImages() {
            this.isPreparing = false;
            this.entryImageObserver?.disconnect();
            this.entryImageObserver = null;
            clearTimeout(this.entryImageTimer);
            this.entryImageTimer = null;
        }

        // 2. 启动阅读器
        start() {
            if (this.isOpen || !shouldInitComicReader()) return;
            this.imgList = this.collectReaderImages();

            if (this.imgList.length === 0) return alert('\u672a\u627e\u5230\u6f2b\u753b\u56fe\u7247');

            this.isOpen = true;
            this.suppressRemainingTouch = false;
            this.singleTouchActive = false;
            this.stopPreparingImages();
            // Only a committed page can be resumed. The instance belongs to one article.
            const position = this.resumePage ? this.imgList.indexOf(this.resumePage.src) : -1;
            this.currentIndex = position >= 0 ? position : Math.min(this.resumePage?.index ?? 0, this.imgList.length - 1);
            this.displayedIndex = this.currentIndex;
            this.activePageCount = 1;
            this.isDragging = false;

            // 隐藏收藏夹悬浮按钮
            const favBtn = document.getElementById('bilibili-fav-float-btn');
            if (favBtn) favBtn.style.display = 'none';

            this.eventBag = Toolbox.createEventBag();
            this.createUI();
            this.bindEvents();
            this.el.reader.focus({ preventScroll: true });
            this.render();
        }

        collectReaderImages() {
            return comicImages.collectImages({ preserveBiliSuffix: this.imageRenderMode === 'smooth' });
        }

        refreshImagesForRenderMode() {
            if (!this.isOpen) return;
            const images = this.collectReaderImages();
            if (images.length === 0) return;
            this.imgList = images;
            this.currentIndex = Math.min(this.currentIndex, this.imgList.length - 1);
            this.render(false);
        }

        // Bind reader controls and input events.
        bindEvents() {
            readerInteractions.bind(this);
        }

        toggleFullscreen() {
            if (!this.el.reader?.requestFullscreen || document.fullscreenEnabled === false) {
                this.showReaderMessage('\u5f53\u524d\u6d4f\u89c8\u5668\u4e0d\u652f\u6301\u7f51\u9875\u5168\u5c4f', true, 2600);
                return;
            }
            if (!document.fullscreenElement) {
                this.el.reader.requestFullscreen().catch(() => {
                    this.showReaderMessage('\u5168\u5c4f\u5f00\u542f\u5931\u8d25\uff0c\u53ef\u80fd\u53d7\u6d4f\u89c8\u5668\u9650\u5236', true, 2600);
                });
            } else {
                document.exitFullscreen().catch(() => {
                    this.showReaderMessage('\u9000\u51fa\u5168\u5c4f\u5931\u8d25', true, 2200);
                });
            }
        }

        get effectiveViewMode() {
            if (this.viewMode !== 'adaptive') return this.viewMode;
            return window.innerWidth < MOBILE_BREAKPOINT ? 'single' : 'double';
        }

        applyResponsiveLayout() {
            this.el.reader.classList.toggle('reader-compact', window.innerWidth < MOBILE_BREAKPOINT || this.isTouchDevice);
            this.layoutCurrentImages();
            this.applyTransform();
        }

        setControlsVisible(visible) {
            this.controlsVisible = visible;
            for (const panel of [this.el.controls, this.el.settingsControls]) {
                if (!visible && panel.contains(document.activeElement)) this.el.reader.focus({ preventScroll: true });
                panel.inert = !visible;
                panel.classList.toggle('is-hidden', !visible);
            }
            if (!visible) {
                this.hideSettingsPanel();
                this.hideThumbnails();
            }
        }

        showControls() {
            if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
            if (!this.controlsVisible) this.setControlsVisible(true);
        }

        hideControls() {
            this.setControlsVisible(false);
        }

        scheduleHideControls() {
            if (this.isSettingsPanelVisible() || this.isThumbnailsVisible()) return;
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.hideTimer = setTimeout(() => {
                if (this.el.pageInfo.classList.contains('is-editing') ||
                    this.el.reader.querySelector('button:focus-visible, .comic-page-slider:is(:active, :focus-visible)') ||
                    this.isSettingsPanelVisible() || this.isThumbnailsVisible()) return;
                this.hideControls();
            }, this.isTouchDevice ? 1000 : 500);
        }

        showReaderMessage(text, isError = false, duration = 2200) {
            if (!this.el.toast) return;
            if (this.messageTimer) clearTimeout(this.messageTimer);
            this.el.toast.classList.toggle('is-error', isError);
            this.el.toast.classList.add('is-visible');
            this.el.toast.textContent = text;
            this.messageTimer = setTimeout(() => { this.el.toast.classList.remove('is-visible'); }, duration);
        }

        handleResize() {
            if (!this.isOpen || this.resizeFrame !== null) return;
            this.resizeFrame = window.requestAnimationFrame(() => {
                this.resizeFrame = null;
                if (!this.isOpen) return;
                animations.cancel(this.el.imgContainer, true);
                this.swipe?.reset();
                this.applyResponsiveLayout();
                if (this.viewMode === 'adaptive' && this.renderViewMode !== this.effectiveViewMode &&
                    !this.isSelectingScreenshot) {
                    this.render(false);
                    return;
                }
                this.swipe?.schedule();
            });
        }

        getVisibleImageDescriptors() {
            const readerRect = this.el.reader.getBoundingClientRect();
            return Array.from(this.el.imgContainer.querySelectorAll('img'))
                .map(img => {
                    const rect = img.getBoundingClientRect();
                    return { src: img.currentSrc || img.src, x: rect.left - readerRect.left, y: rect.top - readerRect.top, width: rect.width, height: rect.height };
                })
                .filter(item => item.src && item.width > 0 && item.height > 0);
        }

        async captureScreenshot(selectionRect, action = 'download') {
            return readerScreenshot.capture(this, selectionRect, this.getVisibleImageDescriptors(), action);
        }

        clearLoadPanel() {
            clearTimeout(this.loadTimer);
            this.loadTimer = null;
            if (this.el.loadPanel) this.el.loadPanel.hidden = true;
        }

        showLoadPanel(message, retry) {
            const { loadPanel, loadText, retryBtn } = this.el;
            loadText.textContent = message;
            retryBtn.hidden = !retry;
            loadPanel.hidden = false;
        }

        retryLoad() {
            if (!this.isOpen || this.el.loadPanel.hidden || this.el.retryBtn.hidden) return;
            // Don't rejoin a stalled request. Keep the decoded half of a spread.
            const count = this.effectiveViewMode === 'single' ? 1 : 2;
            for (const src of this.imgList.slice(this.currentIndex, this.currentIndex + count)) {
                const entry = this.imageCache.get(src);
                if (entry && !entry.settled) this.imageLoader.releaseCachedImage(src);
            }
            this.el.reader.focus({ preventScroll: true });
            this.render(false);
        }

        // Keep the current page visible until the next group is decoded.
        async render(animate = true, step = 0, prepared = null) {
            this.swipe?.reset();
            const container = this.el.imgContainer;
            if (!container) return;
            const renderIndex = this.currentIndex;
            const transitionToken = ++this.pageFlipToken;
            const isCurrent = () => transitionToken === this.pageFlipToken &&
                container === this.el.imgContainer && renderIndex === this.currentIndex;
            this.cancelPreload();
            animations.cancel(container);
            this.applyTransform();
            this.renderViewMode = this.effectiveViewMode;
            this.clearLoadPanel();
            if (!container.firstChild && this.el.loadPanel) {
                this.loadTimer = setTimeout(() => {
                    if (!isCurrent()) return;
                    this.showLoadPanel(`正在加载第 ${renderIndex + 1} 页，共 ${this.imgList.length} 页…`, false);
                    this.loadTimer = setTimeout(() => {
                        if (isCurrent()) this.showLoadPanel('加载时间较长，可以继续等待或重试', true);
                    }, 7700);
                }, 300);
            }
            const result = prepared || await this.loadImages(renderIndex, isCurrent);
            if (!isCurrent()) return;
            this.clearLoadPanel();
            if (!result) {
                this.syncPageSlider(this.displayedIndex);
                if (container.firstChild) {
                    this.currentIndex = this.displayedIndex;
                    this.showReaderMessage('图片加载失败，请重试', true);
                } else {
                    this.showLoadPanel(`第 ${renderIndex + 1} 页加载失败，请检查网络后重试`, true);
                }
                this.preloadImages();
                return;
            }
            if (animate && this.animationMode === 'parallel' && container.firstChild &&
                !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                await this.swipe.play(result, renderIndex, step, transitionToken);
                return;
            }
            const direction = step ? Math.sign(step) * (this.isRightToLeft ? 1 : -1) : 1;
            animations.runTransition({
                animate,
                imgContainer: container,
                animationMode: this.animationMode,
                direction,
                getTransform: () => this.getTransformStyle(),
                getShiftedTransform: (screenTranslateX) => this.getTransformStyle(screenTranslateX),
                commit: mode => {
                    if (isCurrent()) this.commitImages(result.images, mode, direction);
                }
            });
        }

        // 6. 智能图片加载逻辑（决定单双页）
        loadImages(renderIndex, isCurrent) {
            return readerPageGroups.loadVisibleImages({
                currentIndex: renderIndex,
                imgList: this.imgList,
                viewMode: this.effectiveViewMode,
                loadImage: (src) => isCurrent() ? this.loadImage(src) : Promise.resolve(null),
                isWideImage: (img) => this.isWideImage(img)
            });
        }

        get imageCache() { return this.imageLoader.imageCache; }
        loadImage(src, preload = false) { return this.imageLoader.loadImage(src, preload); }
        cancelPreload() { this.imageLoader.cancelPreload(); }
        preloadImages(delay) { this.imageLoader.preloadImages(delay); }

        isWideImage(img) {
            return readerPageGroups.isWideImage(img, this.rotation);
        }

        commitImages(images, animationMode, transitionDirection = 0) {
            const reopening = !this.el.imgContainer.firstChild && this.resumePage && this.currentIndex > 0 &&
                this.resumePage.src === this.imgList[this.currentIndex];
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.transformTransitionTimer = null;
            this.el.imgContainer.style.transition = 'none';
            this.scale = 1;
            this.translateX = this.translateY = 0;
            this.lastTapTime = 0;
            this.clearPendingTap();
            this.layoutCurrentImages(images);
            this.el.imgContainer.replaceChildren(...images);
            if (this.el.screenshotBtn) this.el.screenshotBtn.disabled = false;
            this.updatePageInfo(images.length);
            animations.finishRender(
                this.el.imgContainer,
                animationMode,
                transitionDirection,
                () => this.applyTransform(),
                () => this.getTransformStyle(),
                (screenTranslateX) => this.getTransformStyle(screenTranslateX)
            );
            this.displayedIndex = this.currentIndex;
            this.resumePage = { index: this.displayedIndex, src: this.imgList[this.displayedIndex] };
            if (reopening) this.showReaderMessage(`已回到第 ${this.displayedIndex + 1} 页`);
            this.syncThumbnailSelection();
            this.preloadImages();
            this.swipe?.schedule(animationMode === 'immediate' ? 120 : 550);
        }

        // 辅助：设置图片样式
        setupImg(img, { width, height }) {
            const rotated = this.rotation === 90 || this.rotation === 270;
            img.style.objectFit = 'contain';
            img.style.transformOrigin = 'center center';
            img.style.imageRendering = 'auto';

            img.style.width = `${rotated ? height : width}px`;
            img.style.height = `${rotated ? width : height}px`;
            img.style.maxWidth = 'none';
            img.style.maxHeight = 'none';

            // A rotated flex item still occupies its unrotated layout box.
            // Compensate so two sideways pages neither overlap nor escape the fit.
            const rotationMargin = rotated ? (width - height) / 2 : 0;
            img.style.margin = `${-rotationMargin}px ${rotationMargin}px`;

            img.style.transform = this.rotation ? `rotate(${this.rotation}deg)` : '';
        }

        turnFromSide(e, side) {
            return this.turnPage(e, this.isRightToLeft ? -side : side);
        }

        async turnPage(e, direction) {
            e?.stopPropagation?.();
            if (!this.canTurnPage(direction)) return;
            const requestIndex = this.currentIndex;
            const token = this.pageFlipToken;
            const nextIndex = direction < 0
                ? await this.getPreviousPageGroupIndex()
                : this.getNextPageGroupIndex();
            if (!this.isOpen || token !== this.pageFlipToken || requestIndex !== this.currentIndex) return;
            if (nextIndex !== requestIndex) this.jumpToImage(nextIndex);
        }

        offsetPage(e, step) {
            e?.stopPropagation?.();
            this.jumpToImage(this.currentIndex + step);
        }

        showPageInput() {
            if (!this.el.pageInfo || this.el.pageInfo.classList.contains('is-editing')) return;
            this.el.pageInfo.classList.add('is-editing');
            this.el.pageInput.value = '';
            this.el.pageRange.textContent = ` / ${this.imgList.length}`;
            clearTimeout(this.focusTimer);
            this.focusTimer = window.setTimeout(() => {
                this.focusTimer = null;
                this.el.pageInput?.focus();
            }, 0);
        }

        hidePageInput() {
            if (!this.el.pageInfo) return;
            this.el.pageInfo.classList.remove('is-editing');
            this.updatePageInfo(this.activePageCount);
        }

        jumpToPageFromInput() {
            if (!this.el.pageInfo?.classList.contains('is-editing')) return;
            const raw = this.el.pageInput?.value?.trim() || '';
            const total = this.imgList.length;
            const page = parseInt(raw, 10);
            if (!raw || !Number.isInteger(page) || String(page) !== raw || page < 1 || page > total) {
                if (raw) this.showReaderMessage(`\u8bf7\u8f93\u5165 1-${total} \u4e4b\u95f4\u7684\u6709\u6548\u6570\u5b57`, true);
                this.hidePageInput();
                return;
            }
            if (page === this.currentIndex + 1) {
                this.hidePageInput();
                return;
            }
            this.el.pageInfo.classList.remove('is-editing');
            this.jumpToImage(page - 1);
        }

        jumpToImage(index) {
            if (!this.isOpen || !Number.isInteger(index) || index < 0 || index >= this.imgList.length) return;
            if (index === this.currentIndex && this.el.imgContainer?.firstChild) return;
            const step = index - this.currentIndex;
            this.currentIndex = index;
            return this.render(true, step);
        }

        getNextPageGroupIndex() {
            return readerPageGroups.getNextIndex({
                currentIndex: this.currentIndex,
                total: this.imgList.length,
                step: this.activePageCount
            });
        }

        getPreviousPageGroupIndex() {
            const sources = this.imgList;
            return readerPageGroups.getPreviousIndex({
                currentIndex: this.currentIndex,
                viewMode: this.effectiveViewMode,
                loadImage: (imageIndex) => this.loadImage(sources[imageIndex]),
                isWideImage: (img) => this.isWideImage(img)
            });
        }

        canTurnPage(direction) {
            if (direction > 0) return this.currentIndex + this.activePageCount < this.imgList.length;
            if (direction < 0) return this.currentIndex > 0;
            return false;
        }

        paintPageSlider() {
            const { pageSlider } = this.el;
            const progress = (pageSlider.value - 1) / Math.max(1, pageSlider.max - 1);
            pageSlider.style.setProperty('--bpr-progress', progress * 100 + '%');
        }

        syncPageSlider(index, force = false) {
            const { pageSlider, pageInfo } = this.el;
            if (!pageSlider || (!force && pageSlider.matches(':active'))) return;
            delete pageInfo.dataset.preview;
            pageSlider.max = String(this.imgList.length);
            pageSlider.value = String(index + 1);
            this.paintPageSlider();
        }

        updatePageInfo(step) {
            this.activePageCount = step;
            this.syncPageSlider(this.currentIndex);
            const total = this.imgList.length;
            this.el.pageDisplay.textContent = step === 1
                ? `${this.currentIndex + 1} / ${total}`
                : `${this.currentIndex + 1}-${this.currentIndex + step} / ${total}`;
            this.el.pageInput.value = '';
            this.el.pageInput.max = String(total);
            this.el.pageRange.textContent = '';
        }

        updateDirection() {
            this.swipe?.reset();
            this.panGeometry = null;
            if (this.el.imgContainer) this.el.imgContainer.style.flexDirection = this.isRightToLeft ? 'row-reverse' : 'row';
            this.swipe?.schedule();
        }

        // 全局事件处理函数

        handleFullscreenChange() {
            this.syncFullscreenButton();
            this.handleResize();
        }

        handleKeyDown(e) {
            if (this.isThumbnailsVisible() || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            if (e.key === 'Tab') {
                if (!this.isSelectingScreenshot) this.showControls();
                const focusable = [...this.el.reader.querySelectorAll('button:enabled, input:enabled')]
                    .filter(node => !node.closest('[inert]') && node.getClientRects().length &&
                        getComputedStyle(node).visibility !== 'hidden');
                const edge = e.shiftKey ? focusable[0] : focusable.at(-1);
                if (document.activeElement === edge || document.activeElement === this.el.reader) {
                    e.preventDefault();
                    (e.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
                }
                return;
            }
            if (this.isSelectingScreenshot) {
                if (e.key === 'Escape') this.cancelScreenshotSelection();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    void this.saveSelectionScreenshot('download');
                }
                return;
            }
            if (e.key === 'Escape' && this.isSettingsPanelVisible()) {
                this.hideSettingsPanel();
                return;
            }
            if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') this.turnFromSide(e, -1);
            else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') this.turnFromSide(e, 1);
            else if (e.key.toLowerCase() === 's' && this.el.imgContainer.firstChild) this.startScreenshotSelection();
            else if (e.key === 'Escape') this.close();
        }

        // 清理并关闭
        close(forceRelease = false) {
            this.swipe?.reset();
            this.isOpen = false;
            this.clearLoadPanel();
            this.stopPreparingImages();
            if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
            this.resizeFrame = null;
            if (this.hideTimer) clearTimeout(this.hideTimer);
            if (this.messageTimer) clearTimeout(this.messageTimer);
            clearTimeout(this.focusTimer);
            this.hideTimer = this.messageTimer = this.focusTimer = null;
            this.clearPendingTap();
            this.pageFlipToken += 1;
            animations.cancel(this.el.imgContainer);
            this.screenshotTask?.cancel();
            this.screenshotTask = null;
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.transformTransitionTimer = null;
            this.cancelScreenshotSelection(false);
            this.hideSettingsPanel();
            this.hideThumbnails();

            if (this.eventBag) {
                this.eventBag.cleanup();
                this.eventBag = null;
            }

            if (this.el.reader) {
                for (const element of Object.values(this.el)) element.onclick = null;
                this.el.imgContainer?.replaceChildren();
                this.el.reader.remove();
                this.el = {};
                if (!forceRelease) this.entryButton?.focus({ preventScroll: true });
            }
            this.imageLoader.release(forceRelease);
            this.imgList = [];
            this.selectionStart = this.selectionCurrent = null;
            this.panGeometry = this.viewportRect = null;
            this.isDragging = false;

            // 显示收藏夹悬浮按钮
            const favBtn = document.getElementById('bilibili-fav-float-btn');
            if (favBtn) favBtn.style.display = '';
        }

        destroy() {
            this.close(true);
            this.resumePage = null;
            if (this.entryButton) {
                this.entryButton.onclick = null;
                this.entryButton.remove();
                this.entryButton = null;
            }
        }
    }


    // ============ 入口函数 ============
    // 检查 URL 是否匹配漫画模式
    function shouldInitComicReader() {
        return bilibiliDom.isComicReaderPage();
    }

    Toolbox.reader = {
        BiliComicReader,
        shouldInitComicReader
    };
})();
