// Bilibili Toolbox - comic reader image collection
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;
    const IMAGE_ATTRS = Object.freeze([
        'data-origin-src',
        'data-original',
        'data-original-src',
        'data-large-src',
        'data-url',
        'data-image',
        'data-src',
        'src'
    ]);
    const IMAGE_FILE_PATTERN = /\.(?:jpe?g|png|webp|gif|avif)(?:$|[?#])/i;

    function normalizeImageUrl(rawSrc, options = {}) {
        if (!rawSrc || typeof rawSrc !== 'string') return '';
        let src = rawSrc.trim().replace(/^["']|["']$/g, '');
        if (!src || src.includes('base64')) return '';
        src = bilibiliDom.normalizeProtocolUrl(src);
        if (src.startsWith('http:')) src = 'https:' + src.slice(5);
        if (!src.startsWith('http')) return '';

        // Bilibili image URLs often append resize/format directives after "@"
        // (for example @672w_378h_1c.webp). Removing them asks the CDN for the
        // original file instead of a thumbnail-sized derivative.
        if (!options.preserveBiliSuffix) src = src.replace(/@[^?#]*/, '');
        return src.startsWith('http') ? src : '';
    }

    function getImageIdentity(src) {
        const normalized = normalizeImageUrl(src);
        return normalized ? normalized.split(/[?#]/)[0].split('/').pop() : '';
    }

    function isLikelyImageUrl(src) {
        return IMAGE_FILE_PATTERN.test(src);
    }

    function isNoiseImageUrl(src) {
        // Inline credit avatars may have no avatar wrapper. Match the resource
        // path so original URLs and resized/AVIF variants are excluded alike.
        return /^https?:\/\/[^/]+\/bfs\/face\//i.test(src)
            || src.includes('emote')
            || src.includes('emoji')
            || src.includes('garb');
    }

    function getImageSource(img, options = {}) {
        for (const attr of IMAGE_ATTRS) {
            const value = img.getAttribute(attr);
            const src = normalizeImageUrl(value, options);
            if (src && isLikelyImageUrl(src)) return src;
        }
        return '';
    }

    function isNoiseImage(img, src) {
        return img.closest('.reply-item, .user-face, .avatar, .sub-reply-container, .v-popover')
            || img.classList.contains('emoji')
            || isNoiseImageUrl(src);
    }

    function collectDynamicImagesFromState(options = {}) {
        const modules = window.__INITIAL_STATE__?.detail?.modules;
        if (!Array.isArray(modules)) return [];

        return modules.flatMap(module => {
            const pics = module?.module_top?.display?.album?.pics;
            if (!Array.isArray(pics)) return [];
            return pics
                .map(pic => normalizeImageUrl(pic?.url || '', options))
                .filter(src => isLikelyImageUrl(src) && !isNoiseImageUrl(src));
        });
    }

    function collectDomImages(elements, options) {
        return elements.flatMap(element => {
            const src = getImageSource(element, options);
            return src && !isNoiseImage(element, src) ? [{ src, element }] : [];
        });
    }

    function collectImages(options = {}) {
        const stateImages = collectDynamicImagesFromState(options);
        let images = stateImages.length ? stateImages.map(src => ({ src }))
            : collectDomImages(bilibiliDom.getPrimaryImages(), options);
        // Only use the thumbnail strip when no full-page sources are available.
        if (!images.length) images = collectDomImages(bilibiliDom.getFallbackImages(), options);
        const seen = new Set();
        const unique = images.filter(({ src }) => {
            const fileName = getImageIdentity(src);
            if (!fileName || seen.has(fileName)) return false;
            seen.add(fileName);
            return true;
        });
        if (stateImages.length) return unique.map(({ src }) => src);
        return unique.map(({ src, element }) => ({ src, top: element.getBoundingClientRect().top }))
            .sort((a, b) => a.top - b.top).map(({ src }) => src);
    }

    Toolbox.comicImages = {
        normalizeImageUrl,
        IMAGE_ATTRS,
        getImageSource,
        collectDynamicImagesFromState,
        collectImages
    };
})();
