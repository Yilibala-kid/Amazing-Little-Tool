// Bilibili Toolbox - shared utilities
(function() {
    'use strict';

    const SHARED_STORAGE_KEY = 'bilibiliToolboxSharedData.v1';
    const USER_TYPE = 'user';
    const OPUS_TYPE = 'opus';
    const READLIST_TYPE = 'readlist';
    const FAVORITE_COLUMN_OPTIONS = Object.freeze([2, 3, 4, 5]);
    const DEFAULT_FAVORITE_COLUMNS = 2;
    const FALLBACK_IMAGE = 'https://www.bilibili.com/favicon.ico';
    const BILIBILI_SPACE_URL = 'https://space.bilibili.com/';
    const BILIBILI_READLIST_URL = 'https://www.bilibili.com/read/readlist/rl';
    const TOOLBOX_SETTINGS = Object.freeze({
        hideForwardDynamics: 'hideForwardDynamics',
        readerPreferences: 'readerPreferences',
        favoriteColumns: 'favoriteColumns'
    });
    const DEFAULT_SETTINGS = Object.freeze({
        hideForwardDynamics: false,
        favoriteColumns: DEFAULT_FAVORITE_COLUMNS,
        readerPreferences: {}
    });
    const UID_URL_PATTERNS = [
        [/space\.bilibili\.com\/(\d+)/, () => true],
        [/t\.bilibili\.com\/(\d+)/, uid => uid.length > 6]
    ];

    function normalizeObject(value) {
        return value && typeof value === 'object' ? value : {};
    }

    function createDefaultData() {
        return {
            favorites: [],
            settings: createDefaultSettings()
        };
    }

    function createDefaultSettings() {
        return {
            hideForwardDynamics: DEFAULT_SETTINGS.hideForwardDynamics,
            favoriteColumns: DEFAULT_SETTINGS.favoriteColumns,
            readerPreferences: { ...DEFAULT_SETTINGS.readerPreferences }
        };
    }

    function normalizeFavoriteId(value) {
        return typeof value === 'string' && /^\d+$/.test(value) ? value : '';
    }

    function normalizeFavorite(item) {
        const identity = getFavoriteIdentity(item);
        if (!identity) return null;

        if (identity.type === READLIST_TYPE) {
            return {
                type: READLIST_TYPE,
                id: identity.id,
                title: typeof item.title === 'string' ? item.title : '',
                cover: typeof item.cover === 'string' ? item.cover : ''
            };
        }

        return {
            type: identity.type,
            uid: identity.id,
            uname: typeof item.uname === 'string' ? item.uname : '',
            face: typeof item.face === 'string' ? item.face : ''
        };
    }

    function normalizeFavoriteList(favorites) {
        return Array.isArray(favorites)
            ? favorites.map(normalizeFavorite).filter(Boolean)
            : [];
    }

    function normalizeToolboxData(data) {
        const next = normalizeObject(data);
        return {
            favorites: normalizeFavoriteList(next.favorites),
            settings: normalizeSettings(next.settings)
        };
    }

    function normalizeFavoriteColumns(value) {
        const columns = Number(value);
        return FAVORITE_COLUMN_OPTIONS.includes(columns) ? columns : DEFAULT_FAVORITE_COLUMNS;
    }

    function normalizeSettings(settings) {
        const input = normalizeObject(settings);
        return {
            hideForwardDynamics: typeof input.hideForwardDynamics === 'boolean'
                ? input.hideForwardDynamics
                : DEFAULT_SETTINGS.hideForwardDynamics,
            favoriteColumns: normalizeFavoriteColumns(input.favoriteColumns),
            readerPreferences: normalizeObject(input.readerPreferences)
        };
    }

    function getSettingValue(data, key, fallback = false) {
        const settings = normalizeSettings(normalizeObject(data).settings);
        return Object.prototype.hasOwnProperty.call(settings, key)
            ? settings[key]
            : fallback;
    }

    function isReadlistFavorite(item) {
        return item?.type === READLIST_TYPE;
    }

    function isOpusFavorite(item) {
        return item?.type === OPUS_TYPE;
    }

    function getFavoriteIdentity(item) {
        if (!item || typeof item !== 'object') return null;
        if (item.type !== USER_TYPE && item.type !== OPUS_TYPE && item.type !== READLIST_TYPE) return null;
        const type = item.type;
        const id = normalizeFavoriteId(type === READLIST_TYPE ? item.id : item.uid);
        return id ? { type, id } : null;
    }

    function getFavoriteKey(item) {
        const identity = getFavoriteIdentity(item);
        return identity ? `${identity.type}:${identity.id}` : '';
    }

    function getFavoriteName(item) {
        return isReadlistFavorite(item)
            ? (item?.title || '\u4e13\u680f')
            : (item?.uname || '\u7528\u6237');
    }

    function getFavoriteImage(item) {
        return isReadlistFavorite(item)
            ? (item?.cover || FALLBACK_IMAGE)
            : (item?.face || FALLBACK_IMAGE);
    }

    function getFavoriteLink(item) {
        const identity = getFavoriteIdentity(item);
        if (!identity) return '#';
        if (identity.type === READLIST_TYPE) return `${BILIBILI_READLIST_URL}${identity.id}`;
        if (identity.type === OPUS_TYPE) return `${BILIBILI_SPACE_URL}${identity.id}/upload/opus`;
        return `${BILIBILI_SPACE_URL}${identity.id}/dynamic`;
    }

    function escapeHtml(str) {
        if (typeof str !== 'string') return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function extractUidFromUrl(url) {
        if (typeof url !== 'string') return null;
        for (const [pattern, isValid] of UID_URL_PATTERNS) {
            const match = url.match(pattern);
            if (match && isValid(match[1])) return match[1];
        }
        return null;
    }

    function isTouchLikeDevice() {
        const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
        const noHover = window.matchMedia?.('(hover: none)').matches;
        const nav = window.navigator || {};
        return Boolean(coarsePointer || noHover || nav.maxTouchPoints > 0);
    }

    const $ = (selector, fallback = '') => document.querySelector(selector)?.textContent.trim() || fallback;
    const $src = (selector) => document.querySelector(selector)?.src || '';

    const Toolbox = {};
    const EMPTY_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    Toolbox.releaseImage = image => {
        image.onload = image.onerror = null;
        image.remove?.();
        // Drop the original request/decoded frame without leaving a broken
        // image. Chromium can retain broken-image placeholder layout listeners.
        image.src = EMPTY_IMAGE;
    };
    function createEventBag() {
        const cleanupFns = [];
        return {
            on(target, type, handler, options) {
                target.addEventListener(type, handler, options);
                cleanupFns.push(() => target.removeEventListener(type, handler, options));
                return handler;
            },
            timer(timerId, clearFn = clearTimeout) {
                if (timerId) cleanupFns.push(() => clearFn(timerId));
                return timerId;
            },
            add(cleanup) {
                if (typeof cleanup === 'function') cleanupFns.push(cleanup);
                return cleanup;
            },
            cleanup() {
                while (cleanupFns.length) {
                    const cleanup = cleanupFns.pop();
                    try { cleanup(); } catch (_) {}
                }
            }
        };
    }

    window.BilibiliToolbox = Toolbox;
    Toolbox.settings = TOOLBOX_SETTINGS;
    // Static paths only. Keep article titles and other page data out of icon markup.
    const iconPaths = {
        book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M6 9l2 .4M18 9l-2 .4',
        star: 'M12 2l3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1Z',
        exit: 'M18 6 6 18M6 6l12 12',
        settings: 'M10.3 2h3.4l.6 2.4 1.5.6 2.2-1.2 2.2 2.2L19 8.2l.6 1.5 2.4.6v3.4l-2.4.6-.6 1.5 1.2 2.2-2.2 2.2-2.2-1.2-1.5.6-.6 2.4h-3.4l-.6-2.4-1.5-.6L6 20.2 3.8 18 5 15.8l-.6-1.5-2.4-.6v-3.4l2.4-.6L5 8.2 3.8 6 6 3.8 8.2 5l1.5-.6ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
        grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
        film: 'M2 5h20v14H2zM7 5v14M17 5v14M2 10h5m10 0h5M2 14h5m10 0h5',
        expand: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',
        collapse: 'M9 4v5H3m18 0h-6V4M3 15h6v5m6 0v-5h6',
        rotate: 'M20 4v6h-6m6 0a8 8 0 1 0-1 7',
        reset: 'M8 3H6a3 3 0 0 0-3 3v2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
        capture: 'M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 1 8 0 4 4 0 1 1-8 0',
        crop: 'M6 3v15h15M3 6h15v15',
        copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
        download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
        left: 'M11 5l-7 7 7 7M4 12h16',
        right: 'M13 5l7 7-7 7M20 12H4',
        back: 'M15 6l-6 6 6 6',
        forward: 'M9 6l6 6-6 6'
    };
    Toolbox.icon = name => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('class', 'bpr-icon');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', iconPaths[name]);
        svg.appendChild(path);
        return svg;
    };
    Toolbox.createEventBag = createEventBag;
    Toolbox.attachMethods = (target, methods) => {
        Object.entries(methods).forEach(([name, method]) => {
            target[name] = method.bind(target);
        });
        return target;
    };

    // Expose API for extension scripts.
    window.Shared = {
        SHARED_STORAGE_KEY,
        USER_TYPE,
        OPUS_TYPE,
        READLIST_TYPE,
        FAVORITE_COLUMN_OPTIONS,
        DEFAULT_FAVORITE_COLUMNS,
        FALLBACK_IMAGE,
        TOOLBOX_SETTINGS,
        DEFAULT_SETTINGS,
        createDefaultData,
        createDefaultSettings,
        normalizeFavorite,
        normalizeFavoriteList,
        normalizeToolboxData,
        normalizeFavoriteColumns,
        normalizeSettings,
        getSettingValue,
        isReadlistFavorite,
        isOpusFavorite,
        getFavoriteKey,
        getFavoriteName,
        getFavoriteImage,
        getFavoriteLink,
        escapeHtml,
        extractUidFromUrl,
        isTouchLikeDevice,
        $,
        $src
    };
})();
