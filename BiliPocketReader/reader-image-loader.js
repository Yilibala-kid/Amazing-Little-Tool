// Bilibili Toolbox - article image cache and ordered preloading
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;

    class ReaderImageLoader {
        constructor(reader) {
            this.reader = reader;
            this.imageCache = new Map();
            this.preloadToken = 0;
            this.preloadTimer = null;
            this.preloadActive = null;
            this.preloadList = [];
            this.preloadIndex = 0;
        }

        loadImage(src, preload = false) {
            if (!(this.reader.isOpen || this.reader.isPreparing) || !src) return Promise.resolve(null);
            const cached = this.imageCache.get(src);
            if (cached) {
                if (!preload) cached.image.fetchPriority = 'high';
                // A browser may discard a cached original's decoded frame under
                // memory pressure. Prepare it again before touching the viewport.
                if (!preload && cached.settled) return this.prepareCachedFrame(cached);
                return cached.promise;
            }

            const img = new Image();
            const entry = { image: img, promise: null, settled: false, released: false };
            img.decoding = 'async';
            img.fetchPriority = preload ? 'low' : 'high';
            entry.promise = new Promise((resolve) => {
                entry.release = () => {
                    if (entry.released) return;
                    entry.released = true;
                    entry.releaseFrame?.();
                    // Detach first: browser image-loader bookkeeping can retain
                    // an image after cancellation; it must not retain the UI tree.
                    Toolbox.releaseImage(img);
                    resolve(null); // Also unblock a network/decode wait on close.
                };
                img.onload = async () => {
                    // onload can precede the first decoded frame of a large original.
                    try { await img.decode?.(); } catch (_) { /* onload already succeeded. */ }
                    if (entry.released) return;
                    entry.settled = true;
                    img.onload = img.onerror = null;
                    resolve(img);
                };
                img.onerror = () => {
                    if (this.imageCache.get(src) === entry) this.imageCache.delete(src);
                    entry.release();
                };
            });
            this.imageCache.set(src, entry);
            img.src = src;
            return entry.promise;
        }

        prepareCachedFrame(entry) {
            if (entry.framePromise) return entry.framePromise;
            entry.framePromise = new Promise(resolve => {
                entry.releaseFrame = () => resolve(null);
                Promise.resolve().then(() => entry.released ? null : entry.image.decode?.())
                    .catch(() => { /* A successfully loaded image remains usable. */ })
                    .then(() => resolve(entry.released ? null : entry.image));
            }).finally(() => {
                entry.framePromise = null;
                entry.releaseFrame = null;
            });
            return entry.framePromise;
        }

        releaseCachedImage(src) {
            const entry = this.imageCache.get(src);
            this.imageCache.delete(src);
            entry?.release();
        }

        cancelPreload() {
            this.preloadToken += 1;
            clearTimeout(this.preloadTimer);
            this.preloadTimer = null;
        }

        preloadImages(delay = 800) {
            this.cancelPreload();
            const { isOpen, isPreparing, imgList } = this.reader;
            if (!(isOpen || isPreparing) || !imgList.length) return;
            if (this.preloadList !== imgList) {
                if (imgList.length !== this.preloadList.length ||
                    !imgList.every((src, i) => src === this.preloadList[i])) {
                    this.preloadIndex = 0;
                }
                this.preloadList = imgList;
            }
            if (this.preloadIndex >= imgList.length) return;
            const token = this.preloadToken;
            let index = this.preloadIndex;
            const next = async () => {
                this.preloadTimer = null;
                // A previous navigation may still be decoding one background
                // image. Never start a second speculative decode alongside it.
                if (this.preloadActive) await this.preloadActive;
                if (token !== this.preloadToken) return;
                index = Math.max(index, this.preloadIndex);
                const start = index;
                while (index < imgList.length && this.imageCache.get(imgList[index])?.settled) index++;
                if (start === this.preloadIndex) this.preloadIndex = index;
                if (index >= imgList.length) return;
                // An unfinished foreground request also belongs to this ordered
                // queue: wait for its decode before advancing to the next page.
                const pending = this.loadImage(imgList[index], true);
                this.preloadActive = pending;
                const loaded = await pending;
                if (this.preloadActive === pending) this.preloadActive = null;
                // Retry an unsuccessful page on the next schedule. This pass can
                // still prepare every page after it.
                if (loaded && this.preloadList === imgList && this.preloadIndex === index) this.preloadIndex++;
                index++;
                if (token === this.preloadToken && index < imgList.length) {
                    this.preloadTimer = setTimeout(next, 120);
                }
            };
            // Let the visible page and its transition finish before background
            // decoding competes for memory bandwidth. Yield between originals.
            this.preloadTimer = setTimeout(next, delay);
        }

        release(all) {
            this.cancelPreload();
            for (const [src, entry] of this.imageCache) {
                if (all || !entry.settled) this.releaseCachedImage(src);
            }
            this.preloadActive = null;
            if (all) {
                this.preloadList = [];
                this.preloadIndex = 0;
            }
        }
    }
    Toolbox.ReaderImageLoader = ReaderImageLoader;
})();
