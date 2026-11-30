// Bilibili Toolbox - reader transform and image sizing helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const MIN_SCALE = 0.5;
    const MAX_SCALE = 3;
    const DOUBLE_CLICK_SCALE = 2;
    const MAX_RENDER_SCALE = 2;
    const PAN_EDGE_ALLOWANCE = 72;

    function fitToViewport(sizes, viewport, gap) {
        if (!viewport?.width || !viewport.height || !sizes.length) return 1;
        const width = sizes.reduce((sum, size) => sum + size.width, 0);
        const height = Math.max(...sizes.map(size => size.height));
        const ratio = Math.min(Math.max(1, viewport.width - gap) / width, viewport.height / height);
        return width && height && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    }

    const methods = {
        setTransformTransition(value) {
            if (!this.el.imgContainer) return;
            Toolbox.animations?.cancel(this.el.imgContainer, true);
            this.el.imgContainer.style.transition = value;
        },

        animateTransform(duration = 180) {
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.setTransformTransition(`transform ${duration}ms ease-out`);
            this.transformTransitionTimer = setTimeout(() => {
                this.transformTransitionTimer = null;
                this.setTransformTransition('none');
            }, duration);
        },

        getImageGap() {
            if (!this.el.imgContainer) return 0;
            const styles = window.getComputedStyle(this.el.imgContainer);
            const gap = parseFloat(styles.columnGap || styles.gap || '0');
            return Number.isFinite(gap) ? gap : 0;
        },

        getEffectiveImageSize(img) {
            const naturalWidth = img.naturalWidth || img.width || 0;
            const naturalHeight = img.naturalHeight || img.height || 0;
            const rotated = this.rotation === 90 || this.rotation === 270;
            return {
                width: rotated ? naturalHeight : naturalWidth,
                height: rotated ? naturalWidth : naturalHeight
            };
        },

        getImageDisplayLayout(images, viewport = this.el.reader?.getBoundingClientRect()) {
            const naturalSizes = images.map(img => this.getEffectiveImageSize(img));
            const height = Math.max(0, ...naturalSizes.map(size => size.height));
            const spread = naturalSizes.map(size => {
                if (!size.width || !size.height || size.height >= height) return size;
                return { width: size.width * (height / size.height), height };
            });
            const gap = images.length > 1 ? this.getImageGap() * (images.length - 1) : 0;
            const fitRatio = fitToViewport(spread, viewport, gap);

            // Keep layout/paint bounds near the viewport even for huge originals.
            // CSS sizing preserves the source pixels for zoom and screenshot export.
            const sizes = spread.map(size => ({
                width: Math.max(1, size.width * fitRatio),
                height: Math.max(1, size.height * fitRatio)
            }));
            return { sizes, fitRatio, gap };
        },

        layoutCurrentImages(images = Array.from(this.el.imgContainer?.querySelectorAll('img') || [])) {
            const viewport = this.el.reader?.getBoundingClientRect();
            const { sizes, fitRatio, gap } = this.getImageDisplayLayout(images, viewport);
            this.viewportRect = viewport;
            this.panGeometry = null;
            this.sharpDisplayFitRatio = fitRatio;
            this.fitScale = fitToViewport(sizes, viewport, gap);
            images.forEach((img, index) => this.setupImg(img, sizes[index]));
        },

        getRenderScale(scale = this.scale) {
            return Math.max(0.001, this.fitScale * scale);
        },

        getBaseFitRatio() {
            return this.sharpDisplayFitRatio || this.fitScale || 1;
        },

        getMaxScale() {
            const baseFitRatio = this.getBaseFitRatio();
            return Math.max(MAX_SCALE, MAX_RENDER_SCALE / baseFitRatio);
        },

        getDoubleClickScale() {
            const baseFitRatio = this.getBaseFitRatio();
            return Math.min(this.getMaxScale(), Math.max(DOUBLE_CLICK_SCALE, 1 / baseFitRatio));
        },

        getPanLimits() {
            if (!this.el.imgContainer || this.scale <= 1) return { maxX: 0, maxY: 0 };
            if (!this.panGeometry) {
                // Layout coordinates do not change while zooming or panning.
                // Read them once per page/resize, including rotated flex items,
                // rather than forcing style recalculation after every transform.
                const images = Array.from(this.el.imgContainer.querySelectorAll('img'));
                if (!images.length) return { maxX: 0, maxY: 0 };
                const sideways = this.rotation === 90 || this.rotation === 270;
                const rects = images.map(img => {
                    const width = sideways ? img.offsetHeight : img.offsetWidth;
                    const height = sideways ? img.offsetWidth : img.offsetHeight;
                    const x = img.offsetLeft + img.offsetWidth / 2;
                    const y = img.offsetTop + img.offsetHeight / 2;
                    return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
                });
                this.panGeometry = {
                    width: Math.max(...rects.map(rect => rect.right)) - Math.min(...rects.map(rect => rect.left)),
                    height: Math.max(...rects.map(rect => rect.bottom)) - Math.min(...rects.map(rect => rect.top))
                };
            }
            const viewport = this.viewportRect || this.el.reader.getBoundingClientRect();

            const renderScale = this.getRenderScale();
            const allowance = PAN_EDGE_ALLOWANCE / renderScale;
            return {
                maxX: Math.max(0, (this.panGeometry.width - viewport.width / renderScale) / 2) + allowance,
                maxY: Math.max(0, (this.panGeometry.height - viewport.height / renderScale) / 2) + allowance
            };
        },

        clampPanValue(value, limit) {
            return Math.max(-limit, Math.min(limit, value));
        },

        clampTransform() {
            const limits = this.getPanLimits();
            if (!limits.maxX && !limits.maxY) {
                this.translateX = 0;
                this.translateY = 0;
                return;
            }

            this.translateX = this.clampPanValue(this.translateX, limits.maxX);
            this.translateY = this.clampPanValue(this.translateY, limits.maxY);
        },

        zoomAt(clientX, clientY, nextScale) {
            if (!this.el.imgContainer) return;
            const clampedScale = Math.max(MIN_SCALE, Math.min(this.getMaxScale(), nextScale));
            const previousScale = this.scale || 1;
            if (Math.abs(clampedScale - previousScale) < 0.001) return;

            const rect = this.viewportRect || this.el.reader?.getBoundingClientRect()
                || this.el.imgContainer.getBoundingClientRect();
            const offsetX = clientX - (rect.left + rect.width / 2);
            const offsetY = clientY - (rect.top + rect.height / 2);
            const previousRenderScale = this.getRenderScale(previousScale);

            this.scale = clampedScale;
            const nextRenderScale = this.getRenderScale(clampedScale);
            this.translateX += offsetX * (1 / nextRenderScale - 1 / previousRenderScale);
            this.translateY += offsetY * (1 / nextRenderScale - 1 / previousRenderScale);
            this.applyTransform();
        },

        resetScaleAndPan() {
            this.scale = 1;
            this.translateX = this.translateY = 0;
            this.applyTransform();
        },

        toggleZoomAt(clientX, clientY) {
            this.animateTransform(220);
            if (Math.abs(this.scale - 1) < 0.05) this.zoomAt(clientX, clientY, this.getDoubleClickScale());
            else this.resetScaleAndPan();
        },

        resetTransform() {
            this.clearPendingTap();
            this.animateTransform(220);
            this.rotation = 0;
            this.lastTapTime = 0;
            this.twoFingerTapCandidate = false;
            this.lastTwoFingerTapTime = 0;
            this.lastTwoFingerTapCenterX = 0;
            this.lastTwoFingerTapCenterY = 0;
            this.syncRotateButton();
            this.layoutCurrentImages();
            this.resetScaleAndPan();
        },

        getTransformStyle(screenTranslateX = 0, screenTranslateY = 0) {
            const renderScale = this.getRenderScale();
            return `scale(${renderScale}) translate(${this.translateX + screenTranslateX / renderScale}px,${this.translateY + screenTranslateY / renderScale}px)`;
        },

        applyTransform() {
            this.clampTransform();
            if (this.el.imgContainer) this.el.imgContainer.style.transform = this.getTransformStyle();
        },

        handleMouseMove(e) {
            if (!this.isDragging) return;
            const renderScale = this.getRenderScale();
            this.translateX = this.initX + (e.clientX - this.startX) / renderScale;
            this.translateY = this.initY + (e.clientY - this.startY) / renderScale;
            this.applyTransform();
        },

        handleMouseUp() {
            if (!this.isDragging) return;
            this.isDragging = false;
            this.el.imgContainer.classList.remove('is-grabbing');
        }
    };

    function attach(reader) {
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerTransform = {
        attach,
        methods
    };
})();
