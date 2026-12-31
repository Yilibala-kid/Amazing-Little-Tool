// Bilibili Toolbox - space opus tab selection
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;
    const OPUS_TAB_TEXT = '专栏';
    const REQUIRED_TAB_TEXTS = ['全部图文', OPUS_TAB_TEXT, '动态'];
    const CLICK_RETRY_DELAY = 800;
    const MAX_CLICKS = 3;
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
        return tab.classList.contains('active') || /\bactive\b/.test(tab.className || '')
            || tab.getAttribute?.('aria-selected') === 'true';
    }

    function isVisible(tab) {
        const rect = tab.getBoundingClientRect?.();
        return (!rect || (rect.width > 0 && rect.height > 0))
            && tab.checkVisibility?.({ visibilityProperty: true }) !== false;
    }

    function findOpusTab() {
        for (const tabs of bilibiliDom.getSpaceOpusTabGroups()) {
            const labels = tabs.map(normalizeTabText);
            if (!REQUIRED_TAB_TEXTS.every(text => labels.includes(text))) continue;
            const tab = tabs[labels.indexOf(OPUS_TAB_TEXT)];
            if (tab.click && !tab.disabled && tab.getAttribute?.('aria-disabled') !== 'true' && isVisible(tab)) return tab;
        }
        return null;
    }

    function handleManualSelection(event) {
        // Native pointer and keyboard clicks take precedence over our synthetic click.
        if (event.isTrusted && bilibiliDom.isSpaceOpusTabTarget(event.target)) finishSelection();
    }

    function clearCheck() {
        if (checkTimer !== null) clearTimeout(checkTimer);
        checkTimer = null;
    }

    function stopWatching() {
        clearCheck();
        tabObserver?.disconnect();
        tabObserver = null;
        document.removeEventListener('pointerdown', handleManualSelection, true);
        document.removeEventListener('click', handleManualSelection, true);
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
        intent.activeTab = null;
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

        const tab = findOpusTab();
        if (!tab || !isActiveTab(tab)) {
            intent.activeTab = null;
            if (!tab || now < intent.retryClickAt) {
                scheduleCheck(tab ? intent.retryClickAt - now : CLICK_RETRY_DELAY);
                return false;
            }
            if (intent.clicks >= MAX_CLICKS) {
                finishSelection();
                return false;
            }
            intent.clicks++;
            intent.retryClickAt = now + CLICK_RETRY_DELAY;
            // The site's click handler can synchronously change the route and cancel this check.
            scheduleCheck(CLICK_RETRY_DELAY);
            tab.click();
            return true;
        }

        if (intent.activeTab !== tab) {
            intent.activeTab = tab;
            intent.activeSince = now;
        }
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
        if (uid === (intent?.uid || '')) return;
        destroySpaceOpusTabs();
        if (!uid) return;

        const now = Date.now();
        const selection = { uid, expiresAt: now + MAX_INTENT_DURATION, clicks: 0,
            activeTab: null, activeSince: 0, retryClickAt: 0, complete: false };
        intent = selection;
        document.addEventListener('pointerdown', handleManualSelection, true);
        document.addEventListener('click', handleManualSelection, true);
        if (document.body && typeof MutationObserver === 'function') {
            tabObserver = new MutationObserver(mutations => {
                if (selection !== intent || selection.complete) return;
                if (mutations.some(bilibiliDom.isSpaceOpusTabMutation)) scheduleCheck(0);
            });
            tabObserver.observe(document.body, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: ['class', 'aria-selected', 'disabled', 'aria-disabled', 'hidden']
            });
        }
        scheduleCheck(0);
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
