// Bilibili Toolbox - space opus tab selection
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;
    const OPUS_TAB_TEXT = '专栏';
    const REQUIRED_TAB_TEXTS = ['全部图文', OPUS_TAB_TEXT, '动态'];
    const DOM_STABLE_DELAY = 500;
    const CLICK_RETRY_DELAY = 800;
    const ACTIVE_STABLE_DELAY = 1200;
    const MAX_INTENT_DURATION = 15000;

    let intent = null;
    let tabObserver = null;
    let checkTimer = null;
    let checkDueAt = 0;

    function normalizeTabText(tab) {
        return String(tab.textContent || '').replace(/\s+/g, '');
    }

    function isActiveTab(tab) {
        return tab.classList?.contains('active') || /\bactive\b/.test(tab.className || '');
    }

    function isVisible(tab) {
        const rect = tab.getBoundingClientRect?.();
        return !rect || rect.width > 0 || rect.height > 0;
    }

    function isTabNode(node) {
        return node?.classList?.contains('content-filter') || node?.classList?.contains('content-tab')
            || node?.querySelector?.('.content-filter, .content-tab');
    }

    function isTabMutation(mutation) {
        const filter = bilibiliDom.getContentFilter();
        return !filter || mutation.target === filter || filter.contains?.(mutation.target) || isTabNode(mutation.target)
            || [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])].some(isTabNode);
    }

    function clearCheck() {
        if (checkTimer !== null) clearTimeout(checkTimer);
        checkTimer = null;
    }

    function stopWatching() {
        clearCheck();
        tabObserver?.disconnect();
        tabObserver = null;
    }

    function scheduleCheck(delay) {
        const now = Date.now();
        const due = Math.min(now + delay, intent.expiresAt);
        if (checkTimer !== null && checkDueAt <= due) return;
        clearCheck();
        checkDueAt = due;
        checkTimer = setTimeout(() => {
            checkTimer = null;
            selectOpusTabNow();
        }, Math.max(0, due - now));
    }

    function finishSelection() {
        intent.complete = true;
        stopWatching();
    }

    function selectOpusTabNow() {
        if (!intent || intent.complete) return false;
        if (bilibiliDom.getSpaceOpusUid() !== intent.uid) {
            destroySpaceOpusTabs();
            return false;
        }
        const now = Date.now();
        if (now >= intent.expiresAt) {
            finishSelection();
            return false;
        }

        const tabs = bilibiliDom.getContentTabs();
        const labels = tabs.map(normalizeTabText);
        const tab = tabs[labels.indexOf(OPUS_TAB_TEXT)];
        const stableIn = DOM_STABLE_DELAY - (now - intent.lastMutationAt);
        if (!tab?.click || !REQUIRED_TAB_TEXTS.every(text => labels.includes(text)) ||
            !bilibiliDom.getSpaceOpusBody() || stableIn > 0 || !isVisible(tab)) {
            intent.activeSince = null;
            scheduleCheck(stableIn > 0 ? stableIn : CLICK_RETRY_DELAY);
            return false;
        }

        if (!isActiveTab(tab)) {
            intent.activeSince = null;
            if (now < intent.retryClickAt) {
                scheduleCheck(intent.retryClickAt - now);
                return false;
            }
            intent.retryClickAt = now + CLICK_RETRY_DELAY;
            tab.click();
            scheduleCheck(CLICK_RETRY_DELAY);
            return true;
        }

        intent.activeSince ??= now;
        const verifyIn = ACTIVE_STABLE_DELAY - (now - intent.activeSince);
        if (verifyIn > 0) {
            scheduleCheck(verifyIn);
            return false;
        }
        finishSelection();
        return true;
    }

    function syncSpaceOpusTabs() {
        const uid = bilibiliDom.getSpaceOpusUid();
        if (uid === intent?.uid) return;
        destroySpaceOpusTabs();
        if (!uid) return;

        const now = Date.now();
        const selection = { uid, expiresAt: now + MAX_INTENT_DURATION, lastMutationAt: now,
            activeSince: null, retryClickAt: 0, complete: false };
        intent = selection;
        if (document.body && typeof MutationObserver === 'function') {
            tabObserver = new MutationObserver(mutations => {
                if (selection !== intent || selection.complete || (mutations?.length && !mutations.some(isTabMutation))) return;
                selection.lastMutationAt = Date.now();
                selection.activeSince = null;
                scheduleCheck(DOM_STABLE_DELAY);
            });
            tabObserver.observe(document.body, {
                childList: true, subtree: true, attributes: true, attributeFilter: ['class']
            });
        }
        scheduleCheck(600);
    }

    function destroySpaceOpusTabs() {
        stopWatching();
        intent = null;
    }

    Toolbox.spaceOpusTabs = {
        init: syncSpaceOpusTabs,
        sync: syncSpaceOpusTabs,
        destroy: destroySpaceOpusTabs,
        selectNow: selectOpusTabNow
    };
})();
