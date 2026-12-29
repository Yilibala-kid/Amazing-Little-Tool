// Bilibili Toolbox - favorites floating entry and list UI
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const TOOLBOX_SETTINGS = Shared.TOOLBOX_SETTINGS;

    let dataProvider = () => Shared.createDefaultData();
    let favoritesService = null;
    let pageInfo = null;
    let dynamicFilter = null;
    let settingsUi = null;
    let eventBag = null;
    let isTouchDevice = false;
    let useHoverInteractions = false;
    let hoverState = { button: false, panel: false };
    let hideTimers = { panel: 0, videoButton: 0 };
    let messageTimer = 0;
    let managing = false;
    const undoStack = [];
    let undoTimer = 0;
    let undoBar = null;

    function setDataProvider(provider) {
        if (typeof provider === 'function') dataProvider = provider;
    }

    function getSettingValue(key, fallback = false) {
        return Shared.getSettingValue(dataProvider(), key, fallback);
    }

    function hidePanel(id) {
        document.getElementById(id)?.classList.remove('show');
        if (id === 'bilibili-fav-panel' && managing) setManaging(false);
    }

    function isPanelVisible(id) {
        return document.getElementById(id)?.classList.contains('show') || false;
    }

    function isSettingsPanelVisible() {
        return Boolean(settingsUi?.isVisible?.());
    }

    function settingsPanelContains(target) {
        return Boolean(settingsUi?.contains?.(target));
    }

    function hideSettingsPanel() {
        settingsUi?.hide?.();
    }

    function toggleSettingsPanel() {
        settingsUi?.toggle?.();
    }

    function clearHideTimer(name) {
        if (hideTimers[name]) clearTimeout(hideTimers[name]);
        hideTimers[name] = 0;
    }

    function isHoveringFavoritesArea() {
        return hoverState.button || hoverState.panel;
    }

    function setHoverState(area, active) {
        hoverState[area] = Boolean(active);
    }

    function resetHoverState() {
        hoverState = { button: false, panel: false };
    }

    function syncFloatBtnHideState() {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn) return;
        const hasKeyword = Boolean(dynamicFilter?.getKeywordFilterText().trim());
        btn.classList.toggle(
            'dynamic-filter-active',
            Boolean(getSettingValue(TOOLBOX_SETTINGS.hideForwardDynamics)) || hasKeyword
        );
    }

    function showMessage(text, isError = false, duration = 2200) {
        const msgEl = document.querySelector('.bilibili-fav-msg');
        if (!msgEl) return;
        if (messageTimer) clearTimeout(messageTimer);
        Object.assign(msgEl.style, { color: isError ? 'var(--error)' : 'var(--success)', display: 'block' });
        msgEl.textContent = text;
        messageTimer = setTimeout(() => { msgEl.style.display = 'none'; messageTimer = 0; }, duration);
    }

    function isVideoLikePage(url = window.location.href) {
        return /\/\/(?:www\.)?bilibili\.com\/video\//i.test(url)
            || /\/\/(?:www\.)?bilibili\.com\/bangumi\//i.test(url);
    }

    function supportsHoverPointer() {
        const matchMedia = window.matchMedia;
        if (typeof matchMedia !== 'function') return !isTouchDevice;
        return Boolean(matchMedia('(any-hover: hover)').matches || matchMedia('(hover: hover)').matches);
    }

    function setVideoFavoriteButtonVisible(visible) {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn?.classList.contains('bilibili-fav-video-hidden')) return;
        btn.classList.toggle('bilibili-fav-video-visible', Boolean(visible));
    }

    function scheduleHideVideoFavoriteButton() {
        clearHideTimer('videoButton');
        hideTimers.videoButton = setTimeout(() => {
            hideTimers.videoButton = 0;
            if (!isHoveringFavoritesArea() && !isPanelVisible('bilibili-fav-panel') && !isSettingsPanelVisible()) {
                setVideoFavoriteButtonVisible(false);
            }
        }, 220);
    }

    function scheduleHideFavoritesPanel() {
        clearHideTimer('panel');
        hideTimers.panel = setTimeout(() => {
            hideTimers.panel = 0;
            if (!isHoveringFavoritesArea()) {
                hidePanel('bilibili-fav-panel');
                scheduleHideVideoFavoriteButton();
            }
        }, 200);
    }

    function enterFavoritesArea(area) {
        setHoverState(area, true);
        clearHideTimer('panel');
        clearHideTimer('videoButton');
        setVideoFavoriteButtonVisible(true);
        showFavoritesPanel();
    }

    function leaveFavoritesArea(area) {
        setHoverState(area, false);
        scheduleHideFavoritesPanel();
    }

    function openToolboxSettings() {
        resetHoverState();
        clearHideTimer('panel');
        setVideoFavoriteButtonVisible(true);
        hidePanel('bilibili-fav-panel');
        toggleSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function updateVideoFavoriteButtonMode() {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn) return;

        const shouldHideOnVideoPage = isVideoLikePage() && useHoverInteractions;
        btn.classList.toggle('bilibili-fav-video-hidden', shouldHideOnVideoPage);
        if (shouldHideOnVideoPage) {
            setVideoFavoriteButtonVisible(false);
            return;
        }

        btn.classList.remove('bilibili-fav-video-visible');
    }

    function createFloatingButton() {
        if (document.getElementById('bilibili-fav-float-btn')) return;

        const btn = document.createElement('div');
        btn.id = 'bilibili-fav-float-btn';
        btn.appendChild(Toolbox.icon('star'));
        btn.title = useHoverInteractions
            ? '\u60ac\u505c\u67e5\u770b\u6536\u85cf\uff0c\u53f3\u952e\u6253\u5f00\u8bbe\u7f6e'
            : '\u70b9\u51fb\u6253\u5f00\u6536\u85cf\uff0c\u957f\u6309\u6253\u5f00\u8bbe\u7f6e';
        if (!useHoverInteractions && isTouchDevice) btn.classList.add('bilibili-fav-touch');
        document.body.appendChild(btn);

        let touchLongPressHandled = false;
        updateVideoFavoriteButtonMode();

        if (!useHoverInteractions) {
            let longPressTimer = 0;
            const clearLongPress = () => {
                if (longPressTimer) clearTimeout(longPressTimer);
                longPressTimer = 0;
            };
            eventBag.on(btn, 'touchstart', () => {
                touchLongPressHandled = false;
                clearLongPress();
                longPressTimer = setTimeout(() => {
                    touchLongPressHandled = true;
                    hidePanel('bilibili-fav-panel');
                    toggleSettingsPanel();
                }, 520);
            }, { passive: true });
            eventBag.on(btn, 'touchmove', clearLongPress, { passive: true });
            eventBag.on(btn, 'touchend', clearLongPress, { passive: true });
            eventBag.on(btn, 'touchcancel', clearLongPress, { passive: true });
            eventBag.on(btn, 'click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (touchLongPressHandled) {
                    touchLongPressHandled = false;
                    return;
                }
                if (document.getElementById('bilibili-fav-panel')?.classList.contains('show')) {
                    hidePanel('bilibili-fav-panel');
                } else {
                    showFavoritesPanel();
                }
            });
            eventBag.add(clearLongPress);
        } else {
            eventBag.on(btn, 'mouseenter', () => enterFavoritesArea('button'));
            eventBag.on(btn, 'mouseleave', () => leaveFavoritesArea('button'));
        }
        eventBag.on(btn, 'contextmenu', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (touchLongPressHandled) {
                touchLongPressHandled = false;
                return;
            }
            openToolboxSettings();
        });

        syncFloatBtnHideState();
    }

    function createFavoritesPanel() {
        const existing = document.getElementById('bilibili-fav-panel');
        if (existing) return existing;

        const panel = document.createElement('div');
        panel.id = 'bilibili-fav-panel';
        panel.innerHTML = `
            <div class="bilibili-fav-header">
                <span>\u6211\u7684\u6536\u85cf</span>
                <span class="bilibili-fav-header-actions">
                    <button type="button" class="bilibili-fav-manage" aria-pressed="false">管理</button>
                    <button class="bilibili-fav-control-btn">\u8bbe\u7f6e</button>
                    <button class="bilibili-fav-add-btn">+ \u6dfb\u52a0\u5f53\u524d</button>
                </span>
            </div>
            <div class="bilibili-fav-content"><div class="bilibili-fav-list"></div></div>
            <div class="bilibili-fav-msg"></div>
        `;
        document.body.appendChild(panel);

        if (useHoverInteractions) {
            eventBag.on(panel, 'mouseenter', () => {
                setHoverState('panel', true);
                clearHideTimer('panel');
                clearHideTimer('videoButton');
            });
            eventBag.on(panel, 'mouseleave', () => {
                leaveFavoritesArea('panel');
            });
        }
        eventBag.on(panel, 'click', (event) => {
            const del = event.target.closest('.bilibili-fav-delete');
            if (!managing || !del || del.disabled) return;
            event.preventDefault();
            event.stopPropagation();
            void deleteFavorite(del);
        });
        eventBag.on(panel.querySelector('.bilibili-fav-manage'), 'click', () => setManaging(!managing));
        eventBag.on(panel.querySelector('.bilibili-fav-add-btn'), 'click', addCurrent);
        eventBag.on(panel.querySelector('.bilibili-fav-control-btn'), 'click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openToolboxSettings();
        });
        return panel;
    }

    function showFavoritesPanel() {
        const wasCreated = !document.getElementById('bilibili-fav-panel');
        const panel = createFavoritesPanel();
        hideSettingsPanel();
        if (wasCreated) {
            syncFavoriteColumns();
            renderFavoriteList();
            panel.getBoundingClientRect?.();
        }
        panel.classList.add('show');
    }

    function getFavoriteDisplayData(item) {
        const isReadlist = Shared.isReadlistFavorite(item);
        const isOpus = Shared.isOpusFavorite(item);
        return {
            isReadlist,
            key: Shared.escapeHtml(Shared.getFavoriteKey(item)),
            link: Shared.escapeHtml(Shared.getFavoriteLink(item)),
            img: Shared.escapeHtml(Shared.getFavoriteImage(item)) || Shared.FALLBACK_IMAGE,
            imgClass: isReadlist
                ? 'bilibili-fav-avatar cover'
                : `bilibili-fav-avatar${isOpus ? ' square' : ''}`,
            name: Shared.escapeHtml(Shared.getFavoriteName(item))
        };
    }

    function syncFavoriteColumns() {
        const panel = document.getElementById('bilibili-fav-panel');
        if (!panel) return;
        const columns = getSettingValue(
            TOOLBOX_SETTINGS.favoriteColumns,
            Shared.DEFAULT_FAVORITE_COLUMNS
        );
        panel.style.setProperty('--bilibili-fav-columns', String(columns));
    }

    function setManaging(enabled) {
        managing = enabled;
        const button = document.getElementById('bilibili-fav-panel').querySelector('.bilibili-fav-manage');
        button.textContent = enabled ? '完成' : '管理';
        button.setAttribute('aria-pressed', String(enabled));
        renderFavoriteList();
    }

    function renderFavoriteList() {
        const listEl = document.querySelector('.bilibili-fav-list');
        if (!listEl) return;
        const favorites = dataProvider().favorites || [];
        if (favorites.length === 0) {
            listEl.innerHTML = '<div class="bilibili-fav-empty">暂无收藏<br>点击上方“添加当前”</div>';
            return;
        }

        listEl.innerHTML = favorites.map(item => {
            const { isReadlist, key, link, img, imgClass, name } = getFavoriteDisplayData(item);
            const card = `<div class="bilibili-fav-item"${isReadlist ? ' data-readlist="true"' : ''}>
                    <div class="bilibili-fav-item-info"><img src="${img}" alt="${name}" class="${imgClass}"><span class="bilibili-fav-name">${name}</span></div>
                </div>`;
            if (managing) return `<div class="bilibili-fav-managed-item">${card}
                <button type="button" class="bilibili-fav-delete" data-key="${key}" aria-label="移除 ${name}">移除</button>
            </div>`;
            return `<a href="${link}" target="_blank" rel="noopener noreferrer" class="bilibili-fav-item-link">${card}</a>`;
        }).join('');
    }

    async function addCurrent() {
        const item = pageInfo.getCurrentFavoriteData();
        if (!item) return showMessage('\u65e0\u6cd5\u83b7\u53d6\u5f53\u524d\u9875\u9762\u4fe1\u606f', true);

        let result;
        try { result = await favoritesService.addFavorite(item); }
        catch { return showMessage('保存失败，请重试', true); }
        if (!result.added) {
            return showMessage(
                result.reason === 'duplicate' ? '\u5df2\u5728\u6536\u85cf\u5217\u8868' : '\u65e0\u6cd5\u83b7\u53d6\u5f53\u524d\u9875\u9762\u4fe1\u606f',
                true
            );
        }

        showMessage('\u6dfb\u52a0\u6210\u529f');
    }

    function clearUndo() {
        clearTimeout(undoTimer);
        undoStack.length = 0;
        undoBar?.remove();
        undoBar = null;
    }

    function scheduleUndoExpiry() {
        clearTimeout(undoTimer);
        if (!undoBar || undoBar.matches(':hover, :focus-within') || undoBar.querySelector('button').disabled) return;
        undoTimer = setTimeout(clearUndo, 8000);
    }

    function showUndo(error = '') {
        if (!undoStack.length) return clearUndo();
        if (!undoBar) {
            undoBar = document.createElement('div');
            undoBar.className = 'bilibili-fav-undo';
            undoBar.innerHTML = '<span role="status"></span><button type="button">撤销</button>';
            undoBar.querySelector('button').onclick = undoLastRemoval;
            for (const type of ['mouseenter', 'focusin']) undoBar.addEventListener(type, () => clearTimeout(undoTimer));
            for (const type of ['mouseleave', 'focusout']) undoBar.addEventListener(type, scheduleUndoExpiry);
            document.body.appendChild(undoBar);
        }
        const name = Shared.getFavoriteName(undoStack.at(-1).item);
        undoBar.querySelector('span').textContent = error || `已移除「${name}」`;
        scheduleUndoExpiry();
    }

    async function undoLastRemoval() {
        const pending = undoStack.at(-1);
        const button = undoBar.querySelector('button');
        button.disabled = true;
        clearTimeout(undoTimer);
        try {
            await favoritesService.restoreFavorite(pending);
            const index = undoStack.indexOf(pending);
            if (index >= 0) undoStack.splice(index, 1);
            button.disabled = false;
            showUndo();
        } catch {
            button.disabled = false;
            showUndo('恢复失败，请重试');
        }
    }

    async function deleteFavorite(button) {
        const lifetime = eventBag;
        button.disabled = true;
        try {
            const result = await favoritesService.removeFavorite(button.dataset.key);
            if (eventBag !== lifetime) return;
            if (result.removed) {
                undoStack.push(result.undo);
                showUndo();
            } else renderFavoriteList();
        } catch {
            button.disabled = false;
            showMessage('移除失败，请重试', true);
        }
    }

    function handleDocumentPointerDown(event) {
        if (undoBar?.contains(event.target)) return;
        const favoritesPanel = document.getElementById('bilibili-fav-panel');
        const button = document.getElementById('bilibili-fav-float-btn');
        const favoritesVisible = favoritesPanel?.classList.contains('show');
        const controlsVisible = isSettingsPanelVisible();
        if (!favoritesVisible && !controlsVisible) return;
        if (favoritesPanel?.contains(event.target) || settingsPanelContains(event.target) || button?.contains(event.target)) return;
        if (!useHoverInteractions) hidePanel('bilibili-fav-panel');
        hideSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function handleDocumentKeyDown(event) {
        if (event.key !== 'Escape') return;
        hidePanel('bilibili-fav-panel');
        hideSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function syncFavoritesUi({ favoritesChanged = true, columnsChanged = true } = {}) {
        if (columnsChanged) syncFavoriteColumns();
        if (favoritesChanged) renderFavoriteList();
        syncFloatBtnHideState();
    }

    function initFavoritesUi(options) {
        favoritesService = options.favoritesService;
        pageInfo = options.pageInfo;
        dynamicFilter = options.dynamicFilter;
        settingsUi = options.settingsUi || null;
        setDataProvider(options.getData);
        eventBag = Toolbox.createEventBag();
        isTouchDevice = Shared.isTouchLikeDevice();
        useHoverInteractions = supportsHoverPointer();

        createFloatingButton();
        eventBag.on(document, 'mousedown', handleDocumentPointerDown, true);
        eventBag.on(document, 'pointerdown', handleDocumentPointerDown, true);
        eventBag.on(document, 'touchstart', handleDocumentPointerDown, true);
        eventBag.on(document, 'keydown', handleDocumentKeyDown);
        syncFavoritesUi();
    }

    function destroyFavoritesUi() {
        clearUndo();
        managing = false;
        if (messageTimer) clearTimeout(messageTimer);
        clearHideTimer('panel');
        clearHideTimer('videoButton');
        if (eventBag) eventBag.cleanup();
        eventBag = null;
        settingsUi = null;
        resetHoverState();
        messageTimer = 0;
        document.getElementById('bilibili-fav-panel')?.remove();
        document.getElementById('bilibili-fav-float-btn')?.remove();
        document.getElementById('bilibili-fav-hover-zone')?.remove();
    }

    Toolbox.favoritesUi = {
        init: initFavoritesUi,
        destroy: destroyFavoritesUi,
        sync: syncFavoritesUi,
        showMessage,
        syncFloatButton: syncFloatBtnHideState,
        syncPageMode: updateVideoFavoriteButtonMode
    };
})();
