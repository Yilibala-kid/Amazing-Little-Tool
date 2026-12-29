// Bilibili Toolbox - shared storage service
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const Shared = window.Shared;
    const settingKeys = Object.values(Shared.TOOLBOX_SETTINGS);

    let cache = snapshot(Shared.createDefaultData());
    let lastPublished = cache;
    let initialized = false;
    const changeListeners = new Set();
    let mutationQueue = Promise.resolve();

    function enqueueMutation(operation) {
        const result = mutationQueue.then(operation);
        mutationQueue = result.catch(() => {});
        return result;
    }

    function snapshot(value) {
        const data = Shared.normalizeToolboxData(value);
        return {
            data,
            favorites: JSON.stringify(data.favorites),
            settings: { ...data.settings, readerPreferences: JSON.stringify(data.settings.readerPreferences) }
        };
    }

    async function read() {
        const before = lastPublished;
        const result = await chrome.storage.local.get([Shared.SHARED_STORAGE_KEY]);
        if (lastPublished === before) cache = snapshot(result[Shared.SHARED_STORAGE_KEY]);
        return cache.data;
    }

    async function persist(data) {
        const next = snapshot(data);
        if (next.favorites === cache.favorites &&
            settingKeys.every(key => next.settings[key] === cache.settings[key])) return cache.data;
        const before = lastPublished;
        await chrome.storage.local.set({ [Shared.SHARED_STORAGE_KEY]: next.data });
        // onChanged may already have delivered this value while set was pending.
        if (lastPublished === before) publish(next);
        return cache.data;
    }

    function write(data) {
        return update(() => data);
    }

    function publish(next) {
        const favoritesChanged = lastPublished.favorites !== next.favorites;
        const changedSettings = new Set(settingKeys.filter(key => lastPublished.settings[key] !== next.settings[key]));
        cache = next;
        if (favoritesChanged || changedSettings.size) {
            lastPublished = next;
            changeListeners.forEach(listener => listener(next.data, { favoritesChanged, changedSettings }));
        }
    }

    function update(mutator) {
        return enqueueMutation(async () => {
            const current = await read();
            const next = typeof mutator === 'function' ? await mutator(current) : mutator;
            return persist(next);
        });
    }

    async function setSetting(key, value) {
        return update(current => ({
            ...current,
            settings: { ...current.settings, [key]: value }
        }));
    }

    function getSetting(key, fallback = false) {
        return Object.prototype.hasOwnProperty.call(cache.data.settings, key)
            ? cache.data.settings[key]
            : fallback;
    }

    function onChanged(listener) {
        changeListeners.add(listener);
        return () => changeListeners.delete(listener);
    }

    function handleExtensionStorageChange(changes, areaName) {
        const change = changes[Shared.SHARED_STORAGE_KEY];
        if (areaName === 'local' && change) publish(snapshot(change.newValue));
    }

    async function init() {
        if (!initialized) {
            chrome.storage.onChanged.addListener(handleExtensionStorageChange);
            initialized = true;
        }

        const data = await read();
        lastPublished = cache;
        return data;
    }

    function destroy() {
        if (initialized) chrome.storage.onChanged.removeListener(handleExtensionStorageChange);
        initialized = false;
        changeListeners.clear();
    }

    function parseFavoriteBlockContent(content) {
        if (typeof content !== 'string') return null;

        const parts = content.match(/^\s*<([^<>]*)>\s*<([^<>]*)>\s*<([^<>]*)>\s*$/);
        if (!parts) return null;

        const [, keyRaw, nameRaw, imageRaw] = parts;
        const key = keyRaw.trim();
        const name = nameRaw.replace(/\s+/g, ' ').trim();
        const image = imageRaw.replace(/\s+/g, '').trim();
        const match = key.match(/^(user|opus|readlist):(\d+)$/);
        if (!match) return null;
        if (!name || !image) return null;

        const type = match[1].toLowerCase();
        const isReadlist = type === window.Shared.READLIST_TYPE;
        return {
            type: isReadlist ? window.Shared.READLIST_TYPE : type,
            [isReadlist ? 'id' : 'uid']: match[2],
            [isReadlist ? 'title' : 'uname']: name,
            [isReadlist ? 'cover' : 'face']: image
        };
    }

    function parseFavoriteText(text) {
        const favorites = [];
        const pattern = /\[([\s\S]*?)\]/g;
        let match;

        while ((match = pattern.exec(text)) !== null) {
            const favorite = parseFavoriteBlockContent(match[1]);
            if (favorite) favorites.push(favorite);
        }

        return favorites;
    }

    function normalizeImportedFavorites(data) {
        if (typeof data === 'string') {
            return window.Shared.normalizeFavoriteList(parseFavoriteText(data));
        }

        return window.Shared.normalizeFavoriteList(data);
    }

    function mergeFavorites(existing, imported) {
        const result = [...existing];
        const indexes = new Map(result.map((item, index) => [window.Shared.getFavoriteKey(item), index]));
        let added = 0;
        let updated = 0;

        imported.forEach(item => {
            const key = window.Shared.getFavoriteKey(item);
            if (!key) return;
            const index = indexes.get(key);
            if (index !== undefined) {
                const merged = { ...result[index], ...item };
                if (JSON.stringify(merged) !== JSON.stringify(result[index])) {
                    result[index] = merged;
                    updated += 1;
                }
                return;
            }
            indexes.set(key, result.length);
            result.push(item);
            added += 1;
        });

        return { result, added, updated, skipped: imported.length - added - updated };
    }

    async function addFavorite(item) {
        const current = await read();
        const normalized = window.Shared.normalizeFavorite(item);
        const key = window.Shared.getFavoriteKey(normalized);
        if (!key) return { data: current, added: false, reason: 'invalid' };
        if (current.favorites.some(existing => window.Shared.getFavoriteKey(existing) === key)) {
            return { data: current, added: false, reason: 'duplicate' };
        }

        const data = await persist({ ...current, favorites: [...current.favorites, normalized] });
        return { data, added: true, key };
    }

    async function removeFavorite(favoriteKey) {
        const current = await read();
        const index = current.favorites.findIndex(item => Shared.getFavoriteKey(item) === favoriteKey);
        if (index < 0) return { data: current, removed: false };
        const favorites = current.favorites.filter(item => window.Shared.getFavoriteKey(item) !== favoriteKey);
        const data = await persist({ ...current, favorites });
        return { data, removed: true, undo: { item: current.favorites[index], index } };
    }

    function restoreFavorite({ item, index }) {
        return update(current => {
            const key = Shared.getFavoriteKey(item);
            if (!key || current.favorites.some(entry => Shared.getFavoriteKey(entry) === key)) return current;
            const favorites = [...current.favorites];
            favorites.splice(index, 0, item);
            return { ...current, favorites };
        });
    }

    async function importFavorites(imported) {
        const current = await read();
        const normalized = normalizeImportedFavorites(imported);
        const merged = mergeFavorites(current.favorites, normalized);
        const data = merged.added || merged.updated
            ? await persist({ ...current, favorites: merged.result })
            : current;
        return { ...merged, data };
    }

    function cleanExportName(value) {
        return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    }

    function cleanExportImage(value) {
        return typeof value === 'string' ? value.replace(/\s+/g, '').trim() : '';
    }

    function createExportText(data = cache.data) {
        return window.Shared.normalizeToolboxData(data).favorites
            .map(item => {
                const key = window.Shared.getFavoriteKey(item);
                if (!key) return '';
                const name = cleanExportName(window.Shared.getFavoriteName(item));
                const image = cleanExportImage(window.Shared.getFavoriteImage(item));
                return name && image ? `[<${key}><${name}><${image}>]` : '';
            })
            .filter(Boolean)
            .join('\n');
    }

    const storageApi = {
        init,
        destroy,
        read,
        write,
        update,
        setSetting,
        getSetting,
        onChanged
    };

    Toolbox.storage = storageApi;
    Toolbox.favorites = {
        addFavorite: item => enqueueMutation(() => addFavorite(item)),
        removeFavorite: key => enqueueMutation(() => removeFavorite(key)),
        restoreFavorite,
        importFavorites: items => enqueueMutation(() => importFavorites(items)),
        normalizeImportedFavorites,
        createExportText
    };
})();
