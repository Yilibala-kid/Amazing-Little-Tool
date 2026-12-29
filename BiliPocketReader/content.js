// Bilibili Toolbox - content entrypoint
(function() {
    'use strict';

    const Toolbox = window.BilibiliToolbox;
    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    for (const service of ['storage', 'favorites', 'comicImages', 'animations', 'reader',
        'pageInfo', 'url', 'spaceOpusTabs', 'dynamicFilter', 'settingsPopoverUi', 'favoritesUi']) {
        if (!Toolbox?.[service]) throw new Error(`BilibiliToolbox: ${service} service not loaded`);
    }
    const storage = Toolbox.storage;
    const settingKeys = window.Shared.TOOLBOX_SETTINGS;
    let toolboxData = window.Shared.createDefaultData();
    let events = null;
    let readerInstance = null;
    let readerPage = null;
    const getData = () => toolboxData;

    function applyTheme(data) {
        const theme = data.settings?.readerPreferences?.interfaceTheme;
        document.documentElement.dataset.bprTheme = ['paper', 'light'].includes(theme) ? theme : 'dark';
    }

    function syncAll(data, { favoritesChanged, changedSettings }) {
        toolboxData = data;
        if (changedSettings.has(settingKeys.readerPreferences)) applyTheme(data);
        const columnsChanged = changedSettings.has(settingKeys.favoriteColumns);
        if (columnsChanged || favoritesChanged) {
            Toolbox.favoritesUi.sync({ favoritesChanged, columnsChanged });
        }
        if (changedSettings.has(settingKeys.hideForwardDynamics)) {
            Toolbox.dynamicFilter.sync();
        } else if (columnsChanged) {
            Toolbox.settingsPopoverUi.render();
        }
    }

    async function init() {
        if (events) return;
        const lifetime = Toolbox.createEventBag();
        events = lifetime;
        const data = await storage.init();
        if (events !== lifetime) return;
        toolboxData = data;
        applyTheme(data);
        lifetime.add(storage.onChanged(syncAll));

        Toolbox.url.init();
        Toolbox.spaceOpusTabs.init();
        Toolbox.dynamicFilter.init({
            getData,
            renderSettings: () => Toolbox.settingsPopoverUi.render(),
            syncFloatButton: () => Toolbox.favoritesUi.syncFloatButton()
        });
        Toolbox.settingsPopoverUi.init({
            storage,
            favoritesService: Toolbox.favorites,
            dynamicFilter: Toolbox.dynamicFilter,
            getData,
            showMessage: (...args) => Toolbox.favoritesUi.showMessage(...args),
            eventBag: lifetime
        });
        Toolbox.favoritesUi.init({
            favoritesService: Toolbox.favorites,
            getData,
            pageInfo: Toolbox.pageInfo,
            dynamicFilter: Toolbox.dynamicFilter,
            settingsUi: Toolbox.settingsPopoverUi
        });
        lifetime.on(window, Toolbox.url.URL_CHANGE_EVENT, handleUrlChange);
        lifetime.on(window, 'pagehide', handlePageHide);
        lifetime.on(window, 'pageshow', handlePageShow);

        syncReaderPage();
    }

    function syncReaderPage() {
        const url = new URL(window.location.href);
        const page = Toolbox.reader.shouldInitComicReader() ? url.origin + url.pathname : null;
        if (page === readerPage) return;
        readerInstance?.destroy();
        readerInstance = null;
        readerPage = page;
        if (page) {
            readerInstance = new Toolbox.reader.BiliComicReader();
            readerInstance.init();
        }
    }

    function handlePageHide() {
        readerInstance?.close(true);
    }

    function handlePageShow(event) {
        if (event.persisted) readerInstance?.prepareImages();
    }

    function handleUrlChange() {
        syncReaderPage();
        Toolbox.spaceOpusTabs.sync();
        Toolbox.dynamicFilter.sync();
        Toolbox.favoritesUi.syncPageMode();
    }

    function destroy() {
        delete document.documentElement.dataset.bprTheme;
        events?.cleanup();
        events = null;
        readerInstance?.destroy();
        readerInstance = null;
        readerPage = null;
        Toolbox.spaceOpusTabs.destroy();
        Toolbox.settingsPopoverUi.destroy();
        Toolbox.favoritesUi.destroy();
        Toolbox.dynamicFilter.destroy();
        Toolbox.url.destroy();
        storage.destroy();
    }

    Toolbox.contentApp = {
        init,
        destroy,
        getData
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
