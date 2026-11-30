// Bilibili Toolbox - URL change bridge
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const URL_CHANGE_EVENT = 'bilibili-toolbox:urlchange';
    let events = null;
    let lastUrl = null;

    function notifyUrlChange() {
        const url = window.location.href;
        if (!events || url === lastUrl) return;
        lastUrl = url;
        window.dispatchEvent(new Event(URL_CHANGE_EVENT));
    }

    function initUrlBridge() {
        if (events) return;
        events = Toolbox.createEventBag();
        lastUrl = window.location.href;

        for (const methodName of ['pushState', 'replaceState']) {
            const original = history[methodName];
            if (typeof original !== 'function') continue;

            const patched = function(...args) {
                const result = original.apply(this, args);
                notifyUrlChange();
                return result;
            };
            history[methodName] = patched;
            events.add(() => {
                if (history[methodName] === patched) history[methodName] = original;
            });
        }

        events.on(window, 'popstate', notifyUrlChange);
        events.on(window, 'hashchange', notifyUrlChange);
        // Native navigation events cross extension isolated worlds; patching
        // this world's history alone cannot observe the site's own SPA calls.
        if (window.navigation) events.on(window.navigation, 'currententrychange', notifyUrlChange);
    }

    function destroyUrlBridge() {
        events?.cleanup();
        events = null;
        lastUrl = null;
    }

    Toolbox.url = {
        URL_CHANGE_EVENT,
        init: initUrlBridge,
        destroy: destroyUrlBridge
    };
})();
