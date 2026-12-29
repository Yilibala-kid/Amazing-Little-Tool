// Bilibili Toolbox - reader screenshot helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const READER_BACKGROUND = '#0a0a0a';
    const MAX_OUTPUT_PIXELS = 16e6;

    function getOutputSize({ width, height }) {
        const scale = Math.min(window.devicePixelRatio || 1,
            Math.sqrt(MAX_OUTPUT_PIXELS / (width * height)), 8192 / Math.max(width, height));
        return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
    }

    function intersects(rect, image) {
        return rect.x < image.x + image.width && rect.x + rect.width > image.x &&
            rect.y < image.y + image.height && rect.y + rect.height > image.y;
    }

    async function loadExportImage(reader, src, task) {
        const signal = task.controller.signal;
        try {
            const response = await fetch(src, { signal });
            if (!response.ok) throw new Error('LOAD_FAILED');
            const blob = await response.blob();
            if (signal.aborted) return null;
            const url = URL.createObjectURL(blob);
            return await new Promise(resolve => {
                const image = new Image();
                let released = false;
                const release = () => {
                    if (released) return;
                    released = true;
                    Toolbox.releaseImage(image);
                    URL.revokeObjectURL(url);
                    signal.removeEventListener('abort', cancel);
                    task.cleanups.delete(release);
                };
                const cancel = () => { release(); resolve(null); };
                task.cleanups.add(release);
                signal.addEventListener('abort', cancel, { once: true });
                image.decoding = 'async';
                image.onload = async () => {
                    try { await image.decode?.(); } catch (_) {}
                    if (!released) resolve({ image, release });
                };
                image.onerror = cancel;
                image.src = url;
            });
        } catch (_) {
            if (signal.aborted) return null;
            const image = await reader.loadImage(src);
            return image && !signal.aborted ? { image, release() {} } : null;
        }
    }

    function getBounds(descriptors) {
        if (!descriptors.length) return null;
        const left = Math.min(...descriptors.map(item => item.x));
        const right = Math.max(...descriptors.map(item => item.x + item.width));
        const top = Math.min(...descriptors.map(item => item.y));
        const bottom = Math.max(...descriptors.map(item => item.y + item.height));
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    function drawImage(ctx, img, descriptor, selectionRect, rotation = 0, clarityFilter = 'none') {
        const x = descriptor.x - selectionRect.x;
        const y = descriptor.y - selectionRect.y;
        const swap = rotation === 90 || rotation === 270;
        const dw = swap ? descriptor.height : descriptor.width;
        const dh = swap ? descriptor.width : descriptor.height;

        ctx.save();
        ctx.filter = clarityFilter;
        ctx.translate(x + descriptor.width / 2, y + descriptor.height / 2);
        if (rotation) ctx.rotate(rotation * Math.PI / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
    }

    function canvasToBlob(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('EMPTY_BLOB')), 'image/png');
        });
    }

    function copyBlobToClipboard(blobPromise) {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
            throw new Error('CLIPBOARD_UNAVAILABLE');
        }
        // Start the write in the button's user gesture, while image decoding
        // and PNG encoding resolve the promised clipboard data.
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
    }

    function download(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        try {
            document.body.appendChild(link);
            link.click();
        } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    }

    function getFileName(currentIndex, count, now = new Date()) {
        const start = currentIndex + 1;
        const end = currentIndex + count;
        const range = count === 1 ? `${start}` : `${start}-${end}`;
        const stamp = now.toISOString().replace(/[:.]/g, '-');
        return `bilibili-reader-${range}-${stamp}.png`;
    }

    async function capture(reader, selectionRect, descriptors = reader.getVisibleImageDescriptors(), action = 'download') {
        if (!reader.isOpen || reader.screenshotTask) return false;
        if (descriptors.length === 0) {
            reader.showReaderMessage('\u5f53\u524d\u6ca1\u6709\u53ef\u622a\u56fe\u7684\u9875\u9762', true);
            return false;
        }

        const notify = (message, error = false) => {
            if (reader.isSelectingScreenshot) reader.setSelectionHint(message, error);
            else reader.showReaderMessage(message, error, 3000);
        };
        notify(action === 'copy' ? '正在复制…' : '正在生成 PNG…');

        const task = {
            controller: new AbortController(), cleanups: new Set(),
            cancel() {
                this.controller.abort();
                for (const release of this.cleanups) release();
            }
        };
        reader.screenshotTask = task;
        reader.updateSelectionActions?.();
        const signal = task.controller.signal;
        const rotation = reader.rotation;
        // Snapshot the selected clarity effect; colour/comfort filters stay display-only.
        let clarityFilter = 'none';
        const filename = getFileName(reader.currentIndex, reader.activePageCount);
        let renderError = null;
        try {
            clarityFilter = reader.snapshotClarityFilter?.(task) || reader.getReaderClarityFilterCss?.() || 'none';
            if (!selectionRect || !Number.isFinite(selectionRect.width) || !Number.isFinite(selectionRect.height)
                || selectionRect.width <= 0 || selectionRect.height <= 0) throw new Error('INVALID_BOUNDS');
            if (action !== 'copy' && action !== 'download') throw new Error('INVALID_ACTION');
            const blobPromise = (async () => {
                const images = descriptors.filter(image => intersects(selectionRect, image));
                if (!images.length) throw new Error('EMPTY_SELECTION');
                const outputCanvas = document.createElement('canvas');
                const releaseCanvas = () => {
                    outputCanvas.width = outputCanvas.height = 0;
                    task.cleanups.delete(releaseCanvas);
                };
                task.cleanups.add(releaseCanvas);
                Object.assign(outputCanvas, getOutputSize(selectionRect));

                const ctx = outputCanvas.getContext('2d');
                if (!ctx) throw new Error('CANVAS_CONTEXT_FAILED');
                ctx.scale(outputCanvas.width / selectionRect.width, outputCanvas.height / selectionRect.height);
                ctx.fillStyle = reader.getReaderBackgroundColor?.() || READER_BACKGROUND;
                ctx.fillRect(0, 0, selectionRect.width, selectionRect.height);

                // Export copies are decoded, drawn and released one at a time.
                for (const descriptor of images) {
                    const loaded = await loadExportImage(reader, descriptor.src, task);
                    if (signal.aborted) throw new Error('CANCELED');
                    if (!loaded) throw new Error('LOAD_FAILED');
                    try { drawImage(ctx, loaded.image, descriptor, selectionRect, rotation, clarityFilter); }
                    finally { loaded.release(); }
                }
                const blob = await canvasToBlob(outputCanvas);
                releaseCanvas();
                if (signal.aborted) throw new Error('CANCELED');
                return blob;
            })().catch(error => { renderError = error; throw error; });
            // Clipboard availability or permission can fail before the PNG is
            // ready; cancellation must not leave its promise unhandled.
            void blobPromise.catch(() => {});
            if (action === 'copy') {
                await copyBlobToClipboard(blobPromise);
            } else {
                const blob = await blobPromise;
                if (signal.aborted) return false;
                download(blob, filename);
            }
            if (signal.aborted) return false;
            notify(action === 'copy' ? '已复制到剪贴板' : '已开始下载 PNG');
            return true;
        } catch (_) {
            if (signal.aborted) return false;
            if (action === 'copy' && !renderError) {
                notify('无法复制，请检查剪贴板权限或点击下载', true);
            } else if (renderError?.message === 'EMPTY_SELECTION') {
                notify('选区没有覆盖图片，请重新框选', true);
            } else if (renderError?.name === 'SecurityError' || renderError?.message === 'EMPTY_BLOB') {
                notify('图片受跨域限制，无法合成截图', true);
            } else {
                notify('截图失败，请重试', true);
            }
            return false;
        } finally {
            task.cancel();
            if (reader.screenshotTask === task) reader.screenshotTask = null;
            reader.updateSelectionActions?.();
        }
    }

    Toolbox.readerScreenshot = {
        getOutputSize,
        intersects,
        getBounds,
        capture
    };
})();
