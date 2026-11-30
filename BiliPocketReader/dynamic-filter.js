// Bilibili Toolbox - dynamic feed filtering
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;
    const TOOLBOX_SETTINGS = Shared.TOOLBOX_SETTINGS;
    const FORWARD_DYNAMIC_SELECTOR = [
        '.bili-dyn-content__forw__desc',
        '.bili-dyn-content__orig.reference',
        '.bili-dyn-content__orig__author',
        '.dyn-orig-author',
        '[class*="opus-module-top__forward"]',
        '[class*="module-top-forward"]'
    ].join(', ');
    const FORWARD_ACTION_SELECTORS = [
        '.module-author__action',
        '.bili-dyn-item__action',
        '.bili-dyn-title__action',
        '.bili-dyn-author__action',
        '.opus-module-author__action'
    ];
    const FILTER_ACTIVE_CLASS = 'bilibili-toolbox-dynamic-filter-active';
    const FILTER_READY_CLASS = 'bilibili-toolbox-dynamic-filter-ready';
    const HIDDEN_FORWARD_CLASS = 'bilibili-toolbox-hide-forward-dynamic';
    const FORWARD_TYPE_PATTERN = /(^|[\s:_-])(forward|repost)([\s:_-]|$)/i;
    let bindings = {};
    let observer = null;
    let pendingTimer = null;
    let activeFilter = null;
    const pendingCards = new Set();
    let keywordFilterText = '';

    function getDynamicCardElements() {
        const candidates = bilibiliDom.getDynamicCards();
        const set = new Set(candidates);
        return candidates.filter(card => {
            for (let parent = card.parentElement; parent; parent = parent.parentElement) {
                if (set.has(parent)) return false;
            }
            return true;
        });
    }

    function hasForwardActionText(card) {
        return FORWARD_ACTION_SELECTORS.some(selector => {
            const text = card.querySelector(selector)?.textContent?.replace(/\s+/g, '') || '';
            return text.includes('转发了');
        });
    }

    function isForwardDynamic(card) {
        const attrText = [
            card.dataset.type || card.getAttribute('data-type'),
            card.dataset.dynType || card.getAttribute('data-dyn-type')
        ].filter(Boolean).join(' ');

        return FORWARD_TYPE_PATTERN.test(attrText)
            || hasForwardActionText(card)
            || Boolean(card.querySelector(FORWARD_DYNAMIC_SELECTOR));
    }

    function normalizeDynamicText(value) {
        return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function setKeywordFilterText(text) {
        if (typeof text !== 'string' || text === keywordFilterText) return;
        keywordFilterText = text;
        syncDynamicFilter();
    }

    function clearDynamicFilterCardClasses() {
        document.querySelectorAll(`.${HIDDEN_FORWARD_CLASS}, .${FILTER_READY_CLASS}`).forEach(card => {
            card.classList.remove(HIDDEN_FORWARD_CLASS, FILTER_READY_CLASS);
        });
    }

    function markDynamicCardReady(card) {
        card.classList.add(FILTER_READY_CLASS);
        card.querySelectorAll(bilibiliDom.DYNAMIC_CARD_SELECTOR).forEach(child => child.classList.add(FILTER_READY_CLASS));
    }

    function applyDynamicFilter(cards) {
        const { hideForward: shouldHideForward, keyword } = activeFilter;
        for (const card of cards) {
            if (card.isConnected === false) continue;
            const hideForward = shouldHideForward && isForwardDynamic(card);
            // textContent includes hidden cards without asking for their layout.
            const hideKeyword = keyword !== '' && !normalizeDynamicText(card.textContent).includes(keyword);
            card.classList.toggle(HIDDEN_FORWARD_CLASS, hideForward || hideKeyword);
            markDynamicCardReady(card);
        }
    }

    function clearPendingCards() {
        clearTimeout(pendingTimer);
        pendingTimer = null;
        pendingCards.clear();
    }

    function queueCard(node) {
        const element = node?.nodeType === 1 ? node : node?.parentElement;
        let card = element?.closest?.(bilibiliDom.DYNAMIC_CARD_SELECTOR);
        if (!card) return;
        for (let parent = card.parentElement?.closest(bilibiliDom.DYNAMIC_CARD_SELECTOR); parent;
            parent = card.parentElement?.closest(bilibiliDom.DYNAMIC_CARD_SELECTOR)) card = parent;
        pendingCards.add(card);
    }

    function handleMutations(mutations) {
        if (!activeFilter) return;
        for (const mutation of mutations) {
            if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
                const relevantClasses = value => String(value || '').split(/\s+/)
                    .filter(name => name && name !== FILTER_READY_CLASS && name !== HIDDEN_FORWARD_CLASS).sort().join(' ');
                if (relevantClasses(mutation.oldValue) === relevantClasses(mutation.target.className)) continue;
            }
            queueCard(mutation.target);
            for (const node of mutation.addedNodes || []) {
                queueCard(node);
                node.querySelectorAll?.(bilibiliDom.DYNAMIC_CARD_SELECTOR).forEach(queueCard);
            }
        }
        if (pendingCards.size && pendingTimer === null) {
            pendingTimer = setTimeout(() => {
                pendingTimer = null;
                if (!bilibiliDom.isSpaceDynamicPage()) {
                    stopFiltering();
                    return;
                }
                const cards = [...pendingCards];
                pendingCards.clear();
                if (activeFilter) applyDynamicFilter(cards);
            }, 80);
        }
    }

    function stopFiltering() {
        if (!activeFilter) return;
        activeFilter = null;
        observer?.disconnect();
        observer = null;
        clearPendingCards();
        document.documentElement?.classList.remove(FILTER_ACTIVE_CLASS);
        clearDynamicFilterCardClasses();
    }

    function syncDynamicFilter() {
        bindings.renderSettings?.();
        bindings.syncFloatButton?.();
        const hideForward = Shared.getSettingValue(bindings.getData?.(), TOOLBOX_SETTINGS.hideForwardDynamics);
        const keyword = normalizeDynamicText(keywordFilterText);
        if (!bilibiliDom.isSpaceDynamicPage() || (!hideForward && !keyword)) {
            stopFiltering();
            return;
        }
        activeFilter = { hideForward, keyword };
        document.documentElement?.classList.add(FILTER_ACTIVE_CLASS);
        if (!observer && document.body) {
            observer = new MutationObserver(handleMutations);
            observer.observe(document.body, {
                childList: true, subtree: true, characterData: true,
                attributes: true, attributeOldValue: true, attributeFilter: ['class', 'data-type', 'data-dyn-type']
            });
        }
        clearPendingCards();
        applyDynamicFilter(getDynamicCardElements());
    }

    function initDynamicFilter(options = {}) {
        bindings = options;
        syncDynamicFilter();
    }

    function destroyDynamicFilter() {
        stopFiltering();
        keywordFilterText = '';
        bindings = {};
    }

    Toolbox.dynamicFilter = {
        init: initDynamicFilter,
        destroy: destroyDynamicFilter,
        sync: syncDynamicFilter,
        isSpaceDynamicPage: bilibiliDom.isSpaceDynamicPage,
        setKeywordFilterText,
        getKeywordFilterText: () => keywordFilterText,
        normalizeDynamicText,
        isForwardDynamic,
        FILTER_READY_CLASS,
        HIDDEN_FORWARD_CLASS
    };
})();
