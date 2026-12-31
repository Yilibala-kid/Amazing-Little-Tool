const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const plain = value => JSON.parse(JSON.stringify(value));

function runFile(context, file) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
}

function createBaseContext(extra = {}) {
    const context = { console, ...extra };
    context.window = context;
    vm.createContext(context);
    return context;
}

class FakeClassList {
    constructor() {
        this.values = new Set();
    }

    add(...names) {
        names.forEach(name => this.values.add(name));
    }

    remove(...names) {
        names.forEach(name => this.values.delete(name));
    }

    contains(name) {
        return this.values.has(name);
    }

    toggle(name, force) {
        const enabled = force === undefined ? !this.values.has(name) : Boolean(force);
        if (enabled) this.values.add(name);
        else this.values.delete(name);
        return enabled;
    }
}

class FakeElement {
    constructor(tagName, ownerDocument) {
        this.tagName = tagName;
        this.ownerDocument = ownerDocument;
        this.children = [];
        this.listeners = {};
        this.selectorCache = {};
        this.style = {
            setProperty(name, value) {
                this[name] = String(value);
            }
        };
        this.classList = new FakeClassList();
        this.dataset = {};
        this.textContent = '';
        this.value = '';
        this.readOnly = false;
        this.id = '';
        this.className = '';
    }

    set innerHTML(value) {
        this._innerHTML = value;
        if (String(value).includes('bilibili-fav-list')) {
            this.selectorCache['.bilibili-fav-list'] = new FakeElement('div', this.ownerDocument);
        }
        if (String(value).includes('data-columns=')) {
            this.selectorCache['.bilibili-toolbox-favorite-columns button'] =
                [2, 3, 4, 5].map(columns => {
                    const button = new FakeElement('button', this.ownerDocument);
                    button.dataset.columns = String(columns);
                    return button;
                });
        }
    }

    get innerHTML() {
        return this._innerHTML || '';
    }

    appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        if (child.id) this.ownerDocument.elementsById[child.id] = child;
        return child;
    }

    remove() {
        if (!this.parentNode) return;
        this.parentNode.children = this.parentNode.children.filter(child => child !== this);
        if (this.id) delete this.ownerDocument.elementsById[this.id];
        this.parentNode = null;
    }

    addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
    }

    removeEventListener(type, handler) {
        this.listeners[type] = (this.listeners[type] || []).filter(item => item !== handler);
    }

    dispatch(type, event = {}) {
        (this.listeners[type] || []).forEach(handler => handler({ target: this, ...event }));
    }

    click() {
        this.dispatch('click');
    }

    focus() {
        this.focused = true;
    }

    blur() {
        this.focused = false;
    }

    select() {
        this.selected = true;
    }

    contains(target) {
        if (target === this) return true;
        return this.children.some(child => child.contains?.(target));
    }

    setAttribute(name, value) {
        this[name] = String(value);
    }

    getAttribute(name) {
        return this[name] || null;
    }

    getBoundingClientRect() {
        return {};
    }

    closest(selector) {
        if (selector === 'button[data-columns]' && this.tagName === 'button' && this.dataset.columns) {
            return this;
        }
        return null;
    }

    querySelector(selector) {
        if (!this.selectorCache[selector]) {
            this.selectorCache[selector] = new FakeElement(selector, this.ownerDocument);
        }
        return this.selectorCache[selector];
    }

    querySelectorAll(selector) {
        const cached = this.selectorCache[selector];
        return Array.isArray(cached) ? cached : [];
    }
}

function createFakeDocument() {
    const document = {
        elementsById: {},
        listeners: {},
        body: null,
        createElementNS(namespaceURI, tagName) {
            return Object.assign(this.createElement(tagName), { namespaceURI });
        },
        createElement(tagName) {
            return new FakeElement(tagName, document);
        },
        getElementById(id) {
            return document.elementsById[id] || null;
        },
        querySelector(selector) {
            if (selector.startsWith('#bilibili-toolbox-export-dialog')) {
                const dialog = document.getElementById('bilibili-toolbox-export-dialog');
                if (!dialog) return null;
                const [, childSelector] = selector.split(/\s+/, 2);
                return childSelector ? dialog.querySelector(childSelector) : dialog;
            }
            if (selector === '.bilibili-fav-list') {
                for (const element of Object.values(document.elementsById)) {
                    if (element.selectorCache[selector]) return element.selectorCache[selector];
                }
            }
            return null;
        },
        addEventListener(type, handler) {
            document.listeners[type] = document.listeners[type] || [];
            document.listeners[type].push(handler);
        },
        removeEventListener(type, handler) {
            document.listeners[type] = (document.listeners[type] || []).filter(item => item !== handler);
        }
    };
    document.body = new FakeElement('body', document);
    return document;
}

function loadDynamicFilterContext() {
    const context = createBaseContext();
    runFile(context, 'shared.js');
    runFile(context, 'bilibili-dom-adapter.js');
    runFile(context, 'dynamic-filter.js');
    return context;
}

function loadDynamicFilterObserverContext() {
    let observedOptions = null;
    const context = createBaseContext({
        location: { href: 'https://space.bilibili.com/123/dynamic' },
        document: {
            body: {},
            documentElement: { classList: new FakeClassList() },
            querySelectorAll() { return []; }
        },
        MutationObserver: class {
            constructor(callback) {
                this.callback = callback;
            }

            observe(target, options) {
                observedOptions = options;
            }

            disconnect() {}
        },
        setTimeout() { return 1; },
        clearTimeout() {}
    });
    runFile(context, 'shared.js');
    runFile(context, 'bilibili-dom-adapter.js');
    runFile(context, 'dynamic-filter.js');
    return { context, getObservedOptions: () => observedOptions };
}

function loadReaderPageGroupsContext() {
    const context = createBaseContext();
    runFile(context, 'shared.js');
    runFile(context, 'comic-reader-page-groups.js');
    return context;
}

function loadComicImagesContext(initialState = null) {
    const context = createBaseContext({
        __INITIAL_STATE__: initialState,
        document: {
            querySelectorAll() { return []; },
            querySelector() { return null; }
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'bilibili-dom-adapter.js');
    runFile(context, 'comic-reader-images.js');
    return context;
}

function createFakeImageNode({ attrs = {} } = {}) {
    return {
        classList: { contains() { return false; } },
        getAttribute(name) {
            return attrs[name] || null;
        },
        closest(selector) {
            return null;
        }
    };
}

function loadUrlBridgeContext() {
    const listeners = {};
    const location = { href: 'https://www.bilibili.com/' };
    const history = {
        pushCalls: 0,
        replaceCalls: 0,
        pushState(_state, _title, url) { this.pushCalls += 1; location.href = new URL(url, location.href).href; },
        replaceState(_state, _title, url) { this.replaceCalls += 1; location.href = new URL(url, location.href).href; }
    };
    const context = createBaseContext({
        history, location,
        Event: class {
            constructor(type) {
                this.type = type;
            }
        },
        dispatchEvent(event) {
            (listeners[event.type] || []).forEach(listener => listener(event));
        },
        addEventListener(type, listener) {
            listeners[type] = listeners[type] || [];
            listeners[type].push(listener);
        },
        removeEventListener(type, listener) {
            listeners[type] = (listeners[type] || []).filter(item => item !== listener);
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'content-url.js');
    return { context, history, listeners };
}

function createFakeSpaceTab(text, active = false) {
    const classList = new FakeClassList();
    if (active) classList.add('active');

    const tab = {
        textContent: text,
        className: active ? 'content-tab active' : 'content-tab',
        classList,
        clickCount: 0,
        setActive(enabled) {
            this.className = enabled ? 'content-tab active' : 'content-tab';
            this.classList.toggle('active', enabled);
        },
        getBoundingClientRect() {
            return { width: 80, height: 32 };
        },
        click() {
            this.clickCount += 1;
            this.setActive(true);
        }
    };
    return tab;
}

function loadSpaceOpusTabsContext(href, tabs, options = {}) {
    let nextTimerId = 1;
    let currentTime = options.now || 0;
    const timers = [];
    const clearedTimers = [];
    const clearedTimerIds = new Set();
    let observer = null;
    const opusBody = options.hasBody === false ? null : { className: 'opus-body' };
    const opus = { querySelector: selector => selector === '.opus-body' ? opusBody : null };
    const contentFilter = {
        closest: selector => selector === '.opus' ? opus : null,
        querySelectorAll: selector => selector === '.content-tab' ? tabs : [],
        matches: selector => selector.includes('.content-filter')
    };
    const listeners = new Map();
    const document = {
        body: {},
        addEventListener(type, handler) { listeners.set(type, handler); },
        removeEventListener(type, handler) {
            if (listeners.get(type) === handler) listeners.delete(type);
        },
        querySelectorAll(selector) {
            return selector === '.opus .content-filter' ? [contentFilter] : [];
        }
    };
    const context = createBaseContext({
        document,
        location: { href },
        Date: {
            now() {
                return currentTime;
            }
        },
        setTimeout(callback, delay) {
            const id = nextTimerId;
            nextTimerId += 1;
            timers.push({ id, callback, delay, dueAt: currentTime + delay });
            return id;
        },
        clearTimeout(id) {
            clearedTimers.push(id);
            clearedTimerIds.add(id);
        },
        MutationObserver: class {
            constructor(callback) {
                this.callback = callback;
                this.disconnected = false;
                observer = this;
            }

            observe(target, options) {
                this.target = target;
                this.options = options;
            }

            disconnect() {
                this.disconnected = true;
            }
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'bilibili-dom-adapter.js');
    runFile(context, 'space-opus-tabs.js');
    return {
        context,
        timers,
        clearedTimers,
        listeners,
        getObserver: () => observer,
        advance(ms) {
            currentTime += ms;
        },
        runDueTimers() {
            timers
                .filter(timer => !clearedTimerIds.has(timer.id) && timer.dueAt <= currentTime && !timer.ran)
                .forEach(timer => {
                    timer.ran = true;
                    timer.callback();
                });
        },
        triggerMutation(target = contentFilter) {
            observer?.callback?.([{ type: 'attributes', target }]);
        }
    };
}

function loadPageInfoContext(href) {
    const document = {
        title: 'Ottergeist\u7684\u4e2a\u4eba\u7a7a\u95f4',
        querySelector(selector) {
            if (selector === '.user-name, .user-name-shadow, .name') {
                return { textContent: 'Ottergeist' };
            }
            if (selector === '.user-face img, .avatar img, [class*="face"] img') {
                return { src: 'https://i.example/otter.jpg' };
            }
            return null;
        },
        querySelectorAll() {
            return [];
        }
    };
    const context = createBaseContext({
        document,
        location: { href }
    });
    runFile(context, 'shared.js');
    runFile(context, 'bilibili-dom-adapter.js');
    runFile(context, 'content-page-info.js');
    return context;
}

function createFakeCard({ dataset = {}, attrs = {}, actionText = '', hasForwardContent = false } = {}) {
    return {
        dataset,
        getAttribute(name) {
            return attrs[name] || null;
        },
        querySelector(selector) {
            if (selector === '.module-author__action' && actionText) {
                return { textContent: actionText };
            }
            if (selector.includes('bili-dyn-content__forw') && hasForwardContent) {
                return {};
            }
            return null;
        }
    };
}

{
    const { BilibiliToolbox } = loadDynamicFilterContext();
    const filter = BilibiliToolbox.dynamicFilter;

    assert.equal(filter.isSpaceDynamicPage('https://space.bilibili.com/123/dynamic'), true);
    assert.equal(filter.isSpaceDynamicPage('https://www.bilibili.com/video/BV1xx'), false);
    assert.equal(filter.normalizeDynamicText('  Hello\nWorld  '), 'hello world');
    assert.equal(filter.isForwardDynamic(createFakeCard({ dataset: { type: 'forward' } })), true);
    assert.equal(filter.isForwardDynamic(createFakeCard({ attrs: { 'data-dyn-type': 'repost' } })), true);
    assert.equal(filter.isForwardDynamic(createFakeCard({ actionText: '\u8f6c\u53d1\u4e86\u52a8\u6001' })), true);
    assert.equal(filter.isForwardDynamic(createFakeCard({ hasForwardContent: true })), true);
    assert.equal(filter.isForwardDynamic(createFakeCard()), false);
}

{
    const { context, getObservedOptions } = loadDynamicFilterObserverContext();
    context.BilibiliToolbox.dynamicFilter.init();

    assert.equal(getObservedOptions(), null, 'disabled filters do not observe the page');
    context.BilibiliToolbox.dynamicFilter.setKeywordFilterText('comic');
    assert.deepEqual(plain(getObservedOptions()), {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeOldValue: true, attributeFilter: ['class', 'data-type', 'data-dyn-type']
    });
}

{
    const { context, history } = loadUrlBridgeContext();
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    let changes = 0;
    context.addEventListener(context.BilibiliToolbox.url.URL_CHANGE_EVENT, () => { changes += 1; });

    context.BilibiliToolbox.url.init();
    history.pushState({}, '', '/a');
    history.replaceState({}, '', '/b');
    assert.equal(changes, 2);
    assert.notEqual(history.pushState, originalPush);
    assert.notEqual(history.replaceState, originalReplace);

    context.BilibiliToolbox.url.destroy();
    assert.equal(history.pushState, originalPush);
    assert.equal(history.replaceState, originalReplace);
}

{
    const { BilibiliToolbox } = loadComicImagesContext();
    const images = BilibiliToolbox.comicImages;
    const img = createFakeImageNode({
        attrs: {
            'data-original': '//i0.hdslb.com/bfs/new_dyn/original.png@1000w_1000h.webp',
            src: '//i0.hdslb.com/bfs/new_dyn/regular.png@4000w_4000h.webp'
        }
    });

    assert.equal(
        images.normalizeImageUrl('//i0.hdslb.com/bfs/new_dyn/page.png@1110w_1570h.webp'),
        'https://i0.hdslb.com/bfs/new_dyn/page.png'
    );
    assert.equal(
        images.normalizeImageUrl('//i0.hdslb.com/bfs/new_dyn/page.png@1110w_1570h.webp', { preserveBiliSuffix: true }),
        'https://i0.hdslb.com/bfs/new_dyn/page.png@1110w_1570h.webp'
    );
    assert.equal(
        images.getImageSource(img),
        'https://i0.hdslb.com/bfs/new_dyn/original.png'
    );
    assert.equal(
        images.getImageSource(img, { preserveBiliSuffix: true }),
        'https://i0.hdslb.com/bfs/new_dyn/original.png@1000w_1000h.webp'
    );
}

{
    const { BilibiliToolbox } = loadComicImagesContext();
    const images = BilibiliToolbox.comicImages;
    const img = createFakeImageNode({
        attrs: {
            srcset: '//i0.hdslb.com/bfs/new_dyn/source-large.png@1600w_1600h.webp 2x',
            currentSrc: '//i0.hdslb.com/bfs/new_dyn/current-medium.png@1200w_1200h.webp',
            src: '//i0.hdslb.com/bfs/new_dyn/regular.png@800w_800h.webp'
        }
    });

    assert.equal(
        images.getImageSource(img),
        'https://i0.hdslb.com/bfs/new_dyn/regular.png'
    );
}

{
    const state = {
        detail: {
            modules: [{
                module_top: {
                    display: {
                        album: {
                            pics: [
                                { url: '//i0.hdslb.com/bfs/new_dyn/page-one.png@400w_400h.webp' },
                                { url: '//i0.hdslb.com/bfs/new_dyn/page-two.png@2000w_2000h.webp' }
                            ]
                        }
                    }
                }
            }]
        }
    };
    const { BilibiliToolbox } = loadComicImagesContext(state);

    assert.deepEqual(plain(BilibiliToolbox.comicImages.collectDynamicImagesFromState()), [
        'https://i0.hdslb.com/bfs/new_dyn/page-one.png',
        'https://i0.hdslb.com/bfs/new_dyn/page-two.png'
    ]);
    assert.deepEqual(plain(BilibiliToolbox.comicImages.collectDynamicImagesFromState({ preserveBiliSuffix: true })), [
        'https://i0.hdslb.com/bfs/new_dyn/page-one.png@400w_400h.webp',
        'https://i0.hdslb.com/bfs/new_dyn/page-two.png@2000w_2000h.webp'
    ]);
}

{
    const { BilibiliToolbox } = loadComicImagesContext();
    let positionReads = 0;
    const imageAt = (path, top) => {
        const node = createFakeImageNode({ attrs: { 'data-original-src': 'https://i0.hdslb.com/' + path } });
        node.getBoundingClientRect = () => { positionReads++; return { top }; };
        return node;
    };
    BilibiliToolbox.bilibiliDom.getPrimaryImages = () => [
        imageAt('page-two.png', 200), imageAt('page-one.png', 100), imageAt('duplicate/page-two.png', 0)
    ];
    assert.deepEqual(plain(BilibiliToolbox.comicImages.collectImages()), [
        'https://i0.hdslb.com/page-one.png', 'https://i0.hdslb.com/page-two.png'
    ]);
    assert.equal(positionReads, 2, 'the original lazy image nodes provide one position per unique page');
}

// Opus 1269802777517752341 includes these credit avatars inside the article,
// without the avatar containers used by the existing DOM exclusions.
{
    const avatars = [
        'https://i0.hdslb.com/bfs/face/7e0680e4e28ef3c1266e75cb1df27bc1e4b6d4d2.jpg@40w_40h_1c.avif',
        '//i0.hdslb.com/bfs/face/9b408ecd85043418c52b9571abf126c5e1a66a62.jpg@40w_40h_1c.avif',
        'https://i1.hdslb.com/bfs/face/another-avatar.png'
    ];
    const pages = [
        'https://i0.hdslb.com/bfs/article/small-panel.png@40w_40h_1c.avif',
        'https://i0.hdslb.com/bfs/new_dyn/comic-page.jpg@1200w.webp'
    ];
    const nodes = [...avatars, ...pages].map((src, top) => {
        const node = createFakeImageNode({ attrs: { src } });
        node.getBoundingClientRect = () => ({ top });
        return node;
    });
    for (const preserveBiliSuffix of [false, true]) {
        const options = { preserveBiliSuffix };
        const expected = pages.map(src => preserveBiliSuffix ? src : src.split('@')[0]);
        const { BilibiliToolbox: toolbox } = loadComicImagesContext();
        toolbox.bilibiliDom.getPrimaryImages = () => nodes;
        assert.deepEqual(plain(toolbox.comicImages.collectImages(options)), expected,
            'inline credit avatars are excluded while even small comic panels remain');
        toolbox.bilibiliDom.getPrimaryImages = () => nodes.slice(0, avatars.length);
        toolbox.bilibiliDom.getFallbackImages = () => nodes;
        assert.deepEqual(plain(toolbox.comicImages.collectImages(options)), expected,
            'avatar-only primary content still permits fallback comic pages');

        const { BilibiliToolbox: stateToolbox } = loadComicImagesContext({ detail: { modules: [{
            module_top: { display: { album: { pics: [...avatars, ...pages].map(url => ({ url })) } } }
        }] } });
        assert.deepEqual(plain(stateToolbox.comicImages.collectDynamicImagesFromState(options)), expected);
        assert.deepEqual(plain(stateToolbox.comicImages.collectImages(options)), expected,
            'state-based image collection applies the same exclusions');
    }
    const { BilibiliToolbox: toolbox } = loadComicImagesContext({ detail: { modules: [{
        module_top: { display: { album: { pics: avatars.map(url => ({ url })) } } }
    }] } });
    toolbox.bilibiliDom.getPrimaryImages = () => nodes;
    assert.deepEqual(plain(toolbox.comicImages.collectImages()), pages.map(src => src.split('@')[0]),
        'avatar-only state must fall back to the article DOM');
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f'),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context } = loadSpaceOpusTabsContext(
        'https://space.bilibili.com/16290759/upload/opus',
        tabs,
        { hasBody: false }
    );

    context.BilibiliToolbox.spaceOpusTabs.init();

    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), false);
    assert.equal(tabs[1].clickCount, 0);
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f'),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context, runDueTimers } = loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/upload/opus', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();
    runDueTimers();
    assert.equal(tabs[1].clickCount, 1, 'ready tabs are selected without a fixed startup delay');
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f'),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context } = loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/dynamic', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();

    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), false);
    assert.equal(tabs[1].clickCount, 0);
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f')
    ];
    const { context, advance } = loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/upload/opus', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();
    advance(500);

    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), false);
    assert.equal(tabs[1].clickCount, 0);
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587'),
        createFakeSpaceTab('\u4e13\u680f', true),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context, advance, getObserver } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/upload/opus', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();
    advance(500);

    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), false);
    assert.equal(getObserver().disconnected, false);
    advance(1199);
    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), false);
    assert.equal(getObserver().disconnected, false);
    advance(1);
    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), true);
    assert.equal(getObserver().disconnected, true);
    assert.equal(tabs[1].clickCount, 0);
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f'),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context, advance, runDueTimers, triggerMutation, getObserver } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/upload/opus', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();
    advance(500);
    assert.equal(context.BilibiliToolbox.spaceOpusTabs.selectNow(), true);
    assert.equal(tabs[1].clickCount, 1);

    advance(800);
    runDueTimers();
    tabs[1].setActive(false);
    tabs[0].setActive(true);
    triggerMutation();
    advance(500);
    runDueTimers();

    assert.equal(tabs[1].clickCount, 2);
    assert.equal(getObserver().disconnected, false);
}

{
    const tabs = [
        createFakeSpaceTab('\u5168\u90e8\u56fe\u6587', true),
        createFakeSpaceTab('\u4e13\u680f'),
        createFakeSpaceTab('\u52a8\u6001')
    ];
    const { context, timers, clearedTimers, getObserver, triggerMutation } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/16290759/upload/opus', tabs);

    context.BilibiliToolbox.spaceOpusTabs.init();
    assert.equal(timers.length, 1, 'the first selection check uses only one timer');
    for (let i = 0; i < 20; i++) triggerMutation();
    assert.equal(timers.filter(timer => !clearedTimers.includes(timer.id)).length, 1,
        'a burst of mutations shares the pending selection check');

    context.BilibiliToolbox.spaceOpusTabs.destroy();

    assert.deepEqual(clearedTimers, timers.map(timer => timer.id));
    assert.equal(getObserver().disconnected, true);
}

{
    const tabs = [createFakeSpaceTab('全部图文', true), createFakeSpaceTab('专 栏')];
    const { context, runDueTimers, triggerMutation, timers, advance, listeners, getObserver } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/42/upload/opus', tabs);
    context.BilibiliToolbox.spaceOpusTabs.init();
    runDueTimers();
    const count = timers.length;
    triggerMutation({});
    assert.equal(timers.length, count, 'unrelated class changes do not schedule another check');
    tabs.push(createFakeSpaceTab('动态'));
    triggerMutation();
    runDueTimers();
    assert.equal(tabs[1].clickCount, 1, 'a late tab wakes the check immediately');
    tabs[1].setActive(false);
    triggerMutation();
    runDueTimers();
    assert.equal(tabs[1].clickCount, 1, 'the retry cooldown survives mutations');
    listeners.get('click')({ isTrusted: true, target: { closest: () => tabs[2] } });
    advance(1000);
    runDueTimers();
    assert.equal(tabs[1].clickCount, 1, 'manual selection cancels the pending retry');
    assert.equal(getObserver().disconnected, true);
    assert.equal(listeners.size, 0);
}

{
    const tabs = [createFakeSpaceTab('全部图文', true), createFakeSpaceTab('专栏'), createFakeSpaceTab('动态')];
    tabs[1].click = function() { this.clickCount++; };
    const { context, advance, runDueTimers, getObserver, listeners } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/42/upload/opus', tabs);
    context.BilibiliToolbox.spaceOpusTabs.init();
    for (let i = 0; i < 6; i++) {
        runDueTimers();
        advance(800);
    }
    assert.equal(tabs[1].clickCount, 3, 'a non-responsive tab has a bounded number of clicks');
    assert.equal(getObserver().disconnected, true);
    assert.equal(listeners.size, 0);
}

{
    const { context, advance, runDueTimers, getObserver, listeners } =
        loadSpaceOpusTabsContext('https://space.bilibili.com/42/upload/opus', []);
    context.BilibiliToolbox.spaceOpusTabs.init();
    advance(15000);
    runDueTimers();
    assert.equal(getObserver().disconnected, true, 'a missing tab group times out');
    assert.equal(listeners.size, 0);
}

{
    const { Shared } = loadDynamicFilterContext();

    assert.deepEqual(plain(Shared.FAVORITE_COLUMN_OPTIONS), [2, 3, 4, 5]);
    assert.equal(Shared.DEFAULT_FAVORITE_COLUMNS, 2);
    assert.equal(Shared.normalizeFavoriteColumns(2), 2);
    assert.equal(Shared.normalizeFavoriteColumns('3'), 3);
    assert.equal(Shared.normalizeFavoriteColumns(4), 4);
    assert.equal(Shared.normalizeFavoriteColumns(5), 5);
    assert.equal(Shared.normalizeFavoriteColumns(1), 2);
    assert.equal(Shared.normalizeFavoriteColumns(6), 2);
    assert.equal(Shared.normalizeFavoriteColumns('bad'), 2);
}

{
    const { BilibiliToolbox } = loadPageInfoContext('https://space.bilibili.com/41700837/upload/opus');
    assert.deepEqual(
        plain(BilibiliToolbox.pageInfo.getCurrentFavoriteData()),
        {
            type: 'opus',
            uid: '41700837',
            uname: 'Ottergeist',
            face: 'https://i.example/otter.jpg'
        }
    );
}

function loadSettingsPopoverDomContext(data) {
    const document = createFakeDocument();
    const context = createBaseContext({
        document,
        setTimeout() { return 1; },
        clearTimeout() {}
    });
    runFile(context, 'shared.js');
    runFile(context, 'favorites-text-dialog.js');
    runFile(context, 'settings-popover-ui.js');
    context.BilibiliToolbox.settingsPopoverUi.init({
        storage: { async setSetting() {} },
        favoritesService: {
            createExportText() { return ''; },
            normalizeImportedFavorites() { return []; },
            async importFavorites() { return { added: 0, updated: 0, skipped: 0 }; }
        },
        dynamicFilter: {
            isSpaceDynamicPage() { return true; },
            getKeywordFilterText: () => '',
            setKeywordFilterText() {}
        },
        getData: () => data,
        showMessage() {},
        eventBag: context.BilibiliToolbox.createEventBag()
    });
    return { context, document };
}

function loadFavoritesUiContext(data, keyword = '') {
    const document = createFakeDocument();
    const context = createBaseContext({
        document,
        location: { href: 'https://space.bilibili.com/123/dynamic' },
        navigator: {},
        matchMedia() { return { matches: true }; },
        setTimeout() { return 1; },
        clearTimeout() {},
        addEventListener() {},
        removeEventListener() {}
    });
    runFile(context, 'shared.js');
    context.BilibiliToolbox.url = { URL_CHANGE_EVENT: 'bilibili-toolbox-url-change' };
    context.BilibiliToolbox.settingsPopoverUi = {
        init() {},
        render() {},
        toggle() {},
        destroy() {}
    };
    runFile(context, 'favorites-ui.js');
    context.BilibiliToolbox.favoritesUi.init({
        storage: {},
        favoritesService: {},
        pageInfo: {},
        dynamicFilter: {
            init() {},
            sync() {},
            getKeywordFilterText() { return keyword; }
        },
        getData: () => data
    });
    return { context, document };
}

{
    const data = {
        ...loadDynamicFilterContext().Shared.createDefaultData(),
        settings: { favoriteColumns: 4 }
    };
    const { document } = loadSettingsPopoverDomContext(data);
    const panel = document.getElementById('bilibili-toolbox-settings-panel');
    const buttons = panel.querySelectorAll('.bilibili-toolbox-favorite-columns button');

    assert.equal(panel.innerHTML.includes('\u52a8\u6001\u8fc7\u6ee4\uff08\u5728\u52a8\u6001\u9875\u751f\u6548\uff09'), true);
    assert.equal(buttons.find(button => button.dataset.columns === '4').classList.contains('active'), true);
    assert.equal(buttons.find(button => button.dataset.columns === '4')['aria-pressed'], 'true');
    assert.equal(buttons.find(button => button.dataset.columns === '2').classList.contains('active'), false);
}

{
    const data = {
        ...loadDynamicFilterContext().Shared.createDefaultData(),
        settings: { favoriteColumns: 3 }
    };
    const { context, document } = loadFavoritesUiContext(data);
    const button = document.getElementById('bilibili-fav-float-btn');
    button.dispatch('mouseenter');

    const panel = document.getElementById('bilibili-fav-panel');
    assert.equal(panel.style['--bilibili-fav-columns'], '3');

    data.settings.favoriteColumns = 5;
    context.BilibiliToolbox.favoritesUi.sync({ favoritesChanged: false, columnsChanged: true });
    assert.equal(panel.style['--bilibili-fav-columns'], '5');
}

{
    const baseData = loadDynamicFilterContext().Shared.createDefaultData();
    const data = {
        ...baseData,
        favorites: [
            { type: 'readlist', id: '3001', title: 'First Readlist', cover: 'readlist.jpg' },
            { type: 'user', uid: '1001', uname: 'Second User', face: 'user.jpg' },
            { type: 'opus', uid: '2001', uname: 'Third Opus', face: 'opus.jpg' }
        ]
    };
    const { document } = loadFavoritesUiContext(data);
    document.getElementById('bilibili-fav-float-btn').dispatch('mouseenter');

    const html = document.querySelector('.bilibili-fav-list').innerHTML;
    assert.ok(html.indexOf('First Readlist') < html.indexOf('Second User'));
    assert.ok(html.indexOf('Second User') < html.indexOf('Third Opus'));
}

{
    const baseData = loadDynamicFilterContext().Shared.createDefaultData();
    const inactive = loadFavoritesUiContext({
        ...baseData,
        settings: { ...baseData.settings, hideForwardDynamics: false }
    });
    assert.equal(
        inactive.document.getElementById('bilibili-fav-float-btn').classList.contains('dynamic-filter-active'),
        false
    );

    const forwardEnabled = loadFavoritesUiContext({
        ...baseData,
        settings: { ...baseData.settings, hideForwardDynamics: true }
    });
    assert.equal(
        forwardEnabled.document.getElementById('bilibili-fav-float-btn').classList.contains('dynamic-filter-active'),
        true
    );

    const keywordEnabled = loadFavoritesUiContext({
        ...baseData,
        settings: { ...baseData.settings, hideForwardDynamics: false }
    }, 'comic');
    assert.equal(
        keywordEnabled.document.getElementById('bilibili-fav-float-btn').classList.contains('dynamic-filter-active'),
        true
    );
}

{
    const document = createFakeDocument();
    const context = createBaseContext({
        document,
        navigator: {
            clipboard: {
                async writeText() {},
                async readText() { return 'pasted'; }
            }
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'favorites-text-dialog.js');

    let confirmed = '';
    const dialog = context.BilibiliToolbox.favoritesTextDialog.show({
        title: 'Import',
        text: 'initial',
        confirmText: 'OK',
        onConfirm: ({ text, close }) => {
            confirmed = text;
            close();
        }
    });
    const textarea = dialog.querySelector('.bilibili-toolbox-export-text');
    textarea.value = 'changed';
    dialog.querySelector('.bilibili-toolbox-export-confirm').click();

    assert.equal(confirmed, 'changed');
    assert.equal(document.body.children.length, 0);
}

function loadReaderScreenshotContext() {
    const context = createBaseContext();
    runFile(context, 'shared.js');
    runFile(context, 'reader-screenshot.js');
    return context;
}

function loadReaderSelectionContext(readerRect = { width: 1000, height: 800 }) {
    const context = createBaseContext();
    runFile(context, 'shared.js');
    runFile(context, 'reader-screenshot.js');
    runFile(context, 'reader-selection.js');

    const selectionBox = {
        style: {},
        classList: new FakeClassList(),
        closest(selector) {
            return selector === '.comic-sel-handle' ? null : null;
        }
    };
    const selectionCopyBtn = {
        disabled: false,
        classList: new FakeClassList()
    };
    const selectionDownloadBtn = {
        disabled: false,
        classList: new FakeClassList()
    };
    const reader = {
        isSelectingScreenshot: true,
        selectionImages: [{ x: 0, y: 0, ...readerRect }],
        selectionDrag: null,
        selectionStart: { x: 100, y: 120 },
        selectionCurrent: { x: 300, y: 420 },
        el: {
            reader: {
                focus() {},
                getBoundingClientRect() {
                    return { left: 0, top: 0, ...readerRect };
                }
            },
            selectionBox,
            selectionOverlay: {
                style: {}, classList: new FakeClassList(),
                setPointerCapture() {},
                releasePointerCapture() {}
            },
            selectionCopyBtn,
            selectionDownloadBtn,
            selectionHint: { classList: new FakeClassList() },
            selectionStatus: { textContent: '' },
            selectionSize: { textContent: '' },
            selectionToolbar: { setAttribute() {} },
            selectionFullBtn: {}
        },
        showReaderMessage(message, isError) {
            this.lastMessage = { message, isError };
        },
        hideSettingsPanel() {},
        hideControls() {},
        showControls() {},
        captureScreenshot: async () => true
    };
    context.BilibiliToolbox.readerSelection.attach(reader);
    return { context, reader, selectionBox };
}

{
    const { BilibiliToolbox } = loadReaderScreenshotContext();
    const screenshot = BilibiliToolbox.readerScreenshot;

    assert.deepEqual(
        plain(screenshot.getBounds([
            { x: 10, y: 20, width: 100, height: 50 },
            { x: 90, y: 5, width: 40, height: 80 }
        ])),
        { x: 10, y: 5, width: 120, height: 80 }
    );
    assert.equal(screenshot.getBounds([]), null);
}

{
    const { reader, selectionBox } = loadReaderSelectionContext();
    const eventBase = {
        button: 0,
        pointerId: 1,
        target: selectionBox,
        preventDefault() {}
    };

    reader.handleSelectionPointerDown({ ...eventBase, clientX: 150, clientY: 180 });
    reader.handleSelectionPointerMove({ ...eventBase, clientX: 250, clientY: 280 });
    reader.handleSelectionPointerUp({ ...eventBase, clientX: 250, clientY: 280 });

    assert.deepEqual(plain(reader.normalizeSelectionRect()), {
        x: 200,
        y: 220,
        width: 200,
        height: 300
    });
}

function loadReaderTransformContext(readerRect = { width: 1200, height: 900 }, gap = 0) {
    const context = createBaseContext({
        getComputedStyle() {
            return { columnGap: String(gap), gap: String(gap) };
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'reader-transform.js');
    const reader = {
        imageRenderMode: 'sharp',
        rotation: 0,
        scale: 1,
        fitScale: 1,
        sharpDisplayFitRatio: 1,
        translateX: 0,
        translateY: 0,
        isTouchDevice: false,
        el: {
            reader: {
                getBoundingClientRect() {
                    return readerRect;
                }
            },
            imgContainer: {}
        },
        setupImg(img, displaySize) {
            img.appliedDisplaySize = displaySize;
        },
        clearPendingTap() {},
        syncRotateButton() {}
    };
    context.BilibiliToolbox.readerTransform.attach(reader);
    return { context, reader };
}

{
    const { reader } = loadReaderTransformContext();
    reader.sharpDisplayFitRatio = 0.75;
    const image = { naturalWidth: 400, naturalHeight: 300 };
    const preview = reader.getImageDisplayLayout([image]);
    assert.deepEqual(plain(preview.sizes), [{ width: 1200, height: 900 }]);
    assert.equal(preview.fitRatio, 3);
    assert.equal(reader.sharpDisplayFitRatio, 0.75, 'neighbor layout must not change the current zoom basis');
    reader.layoutCurrentImages([image]);
    assert.deepEqual(plain(image.appliedDisplaySize), { width: 1200, height: 900 });
    assert.equal(reader.sharpDisplayFitRatio, 3);
    assert.equal(reader.getRenderScale(), 1);
    assert.equal(reader.getMaxScale(), 3);
}

{
    const { reader } = loadReaderTransformContext();
    const largeImage = { naturalWidth: 2400, naturalHeight: 1800 };
    reader.layoutCurrentImages([largeImage]);
    assert.deepEqual(plain(largeImage.appliedDisplaySize), { width: 1200, height: 900 });
    assert.equal(reader.sharpDisplayFitRatio, 0.5);
    assert.equal(reader.getTransformStyle(), 'scale(1) translate(0px,0px)');
    assert.equal(reader.getMaxScale(), 4);
    assert.equal(reader.getDoubleClickScale(), 2);
    assert.equal(largeImage.appliedDisplaySize.width * reader.getRenderScale(reader.getDoubleClickScale()), largeImage.naturalWidth);
}

{
    const { reader } = loadReaderTransformContext();
    const images = [
        { naturalWidth: 1000, naturalHeight: 1000 },
        { naturalWidth: 500, naturalHeight: 500 }
    ];
    reader.layoutCurrentImages(images);
    assert.deepEqual(plain(images.map(img => img.appliedDisplaySize)), [
        { width: 600, height: 600 },
        { width: 600, height: 600 }
    ]);
}

{
    const { reader } = loadReaderTransformContext();
    reader.imageRenderMode = 'smooth';
    const images = [
        { naturalWidth: 1000, naturalHeight: 1000 },
        { naturalWidth: 500, naturalHeight: 500 }
    ];
    reader.layoutCurrentImages(images);
    assert.deepEqual(plain(images.map(img => img.appliedDisplaySize)), [
        { width: 600, height: 600 },
        { width: 600, height: 600 }
    ]);
    assert.equal(reader.getRenderScale(), 1);
}

{
    const { reader } = loadReaderTransformContext({ width: 1200, height: 900 }, 4);
    const images = [
        { naturalWidth: 2400, naturalHeight: 16000 },
        { naturalWidth: 1800, naturalHeight: 12000 }
    ];
    reader.layoutCurrentImages(images);
    assert.equal(reader.getRenderScale(), 1, 'large originals use viewport-sized layout at rest');
    assert.ok(images.every(img => img.appliedDisplaySize.height <= 900));
    assert.equal(reader.getBaseFitRatio(), 900 / 16000);
    assert.equal(reader.getDoubleClickScale(), 16000 / 900, 'native-resolution zoom is retained');
    reader.rotation = 90;
    reader.layoutCurrentImages(images);
    const sizes = images.map(img => img.appliedDisplaySize);
    assert.ok(Math.abs(sizes.reduce((sum, size) => sum + size.width, 4) - 1200) < 0.001,
        'rotated spread reserves an unscaled screen-space gap');
    assert.ok(Math.abs(reader.getRenderScale() - 1) < 0.001);
}

function loadReaderPreferencesContext() {
    const values = {};
    const storageListeners = new Set();
    const context = createBaseContext({
        chrome: {
            storage: {
                local: {
                    async get(keys) {
                        return Object.fromEntries(keys.map(key => [key, values[key]]));
                    },
                    async set(items) {
                        Object.assign(values, items);
                    }
                },
                onChanged: {
                    addListener(listener) {
                        storageListeners.add(listener);
                    },
                    removeListener(listener) {
                        storageListeners.delete(listener);
                    }
                }
            }
        }
    });
    runFile(context, 'shared.js');
    runFile(context, 'storage-service.js');
    runFile(context, 'animations.js');
    runFile(context, 'reader-preferences.js');
    return context;
}

function createFakeImageClass({ failLoad = false } = {}) {
    const created = [];
    class FakeImage {
        constructor() {
            this.naturalWidth = 1200;
            this.naturalHeight = 1800;
            created.push(this);
        }

        set src(value) {
            this._src = value;
            if (failLoad) this.onerror?.();
            else this.onload?.();
        }

        get src() {
            return this._src;
        }
        removeAttribute(name) { if (name === 'src') delete this._src; }
    }

    return { Image: FakeImage, created };
}

function loadComicReaderCoreContext(ImageClass, overrides = {}) {
    const context = createBaseContext({
        Image: ImageClass,
        document: createFakeDocument(),
        MutationObserver: overrides.MutationObserver || class { observe() {} disconnect() {} },
        clearTimeout() {},
        setTimeout: overrides.setTimeout || (() => 1)
    });
    runFile(context, 'shared.js');
    Object.assign(context.BilibiliToolbox, {
        bilibiliDom: { isComicReaderPage() { return true; } },
        storage: {},
        comicImages: overrides.comicImages || { collectImages() { return []; } },
        animations: { IMMEDIATE_RENDER_MODE: 'immediate' },
        readerPreferences: {
            normalize(value) { return value; },
            load() {
                return {
                    isRightToLeft: false,
                    viewMode: 'auto',
                    animationMode: 'smooth',
                    imageRenderMode: 'sharp',
                    backgroundMode: 'black',
                    filterMode: 'original',
                    tapPageNavigation: true
                };
            }
        },
        readerScreenshot: {},
        readerTransform: {
            attach(reader) {
                reader.handleMouseMove = function() {};
                reader.handleMouseUp = function() {};
                return reader;
            }
        },
        readerSelection: {
            attach(reader) {
                reader.handleSelectionPointerDown = function() {};
                reader.handleSelectionPointerMove = function() {};
                reader.handleSelectionPointerUp = function() {};
                reader.handleSettingsOutsidePointerDown = function() {};
                return reader;
            }
        },
        readerDom: { attach(reader) { return reader; } },
        readerPageGroups: {},
        readerInteractions: {}
    });
    runFile(context, 'reader-settings.js');
    runFile(context, 'reader-touch.js');
    runFile(context, 'reader-swipe.js');
    runFile(context, 'reader-image-loader.js');
    runFile(context, 'reader-thumbnails.js');
    runFile(context, 'comic-reader.js');
    const reader = new context.BilibiliToolbox.reader.BiliComicReader();
    reader.isOpen = true;
    return reader;
}

(async () => {
    {
        const { BilibiliToolbox } = loadReaderPageGroupsContext();
        const pageGroups = BilibiliToolbox.readerPageGroups;
        const tall = { naturalWidth: 800, naturalHeight: 1300 };
        const wide = { naturalWidth: 1300, naturalHeight: 800 };
        const imgList = ['tall-a', 'tall-b', 'wide-c'];
        const images = {
            'tall-a': tall,
            'tall-b': { naturalWidth: 900, naturalHeight: 1200 },
            'wide-c': wide
        };
        const loadImage = async (src) => images[src] || null;

        assert.equal(pageGroups.isWideImage(wide, 0), true);
        assert.equal(pageGroups.isWideImage(tall, 0), false);
        assert.equal(pageGroups.isWideImage(tall, 90), true);
        assert.equal(pageGroups.getNextIndex({ currentIndex: 0, total: 3, step: 2 }), 2);
        assert.equal(pageGroups.getNextIndex({ currentIndex: 2, total: 3, step: 2 }), 3);

        assert.deepEqual(
            plain(await pageGroups.loadVisibleImages({
                currentIndex: 0,
                imgList,
                viewMode: 'single',
                loadImage,
                isWideImage: pageGroups.isWideImage
            })),
            { images: [tall] }
        );
        assert.deepEqual(
            plain(await pageGroups.loadVisibleImages({
                currentIndex: 0,
                imgList,
                viewMode: 'double',
                loadImage,
                isWideImage: pageGroups.isWideImage
            })),
            { images: [tall, images['tall-b']] }
        );
        assert.deepEqual(
            plain(await pageGroups.loadVisibleImages({
                currentIndex: 2,
                imgList,
                viewMode: 'auto',
                loadImage,
                isWideImage: pageGroups.isWideImage
            })),
            { images: [wide] }
        );
        assert.deepEqual(
            plain(await pageGroups.loadVisibleImages({
                currentIndex: 1,
                imgList,
                viewMode: 'auto',
                loadImage,
                isWideImage: pageGroups.isWideImage
            })),
            { images: [images['tall-b']] }
        );

        assert.equal(await pageGroups.getPreviousIndex({
            currentIndex: 1,
            viewMode: 'auto',
            loadImage: async (index) => images[imgList[index]],
            isWideImage: pageGroups.isWideImage
        }), 0);
        assert.equal(await pageGroups.getPreviousIndex({
            currentIndex: 4,
            viewMode: 'single',
            loadImage: async () => null,
            isWideImage: pageGroups.isWideImage
        }), 3);
        assert.equal(await pageGroups.getPreviousIndex({
            currentIndex: 4,
            viewMode: 'double',
            loadImage: async () => null,
            isWideImage: pageGroups.isWideImage
        }), 2);
        assert.equal(await pageGroups.getPreviousIndex({
            currentIndex: 2,
            viewMode: 'auto',
            loadImage: async () => wide,
            isWideImage: pageGroups.isWideImage
        }), 1);
        assert.equal(await pageGroups.getPreviousIndex({
            currentIndex: 2,
            viewMode: 'auto',
            loadImage: async () => tall,
            isWideImage: pageGroups.isWideImage
        }), 0);
    }
    {
        const { Image, created } = createFakeImageClass({ failLoad: true });
        const reader = loadComicReaderCoreContext(Image);
        const img = await reader.loadImage('https://i0.hdslb.com/bfs/new_dyn/missing.png');

        assert.equal(img, null);
        assert.match(created[0].src, /^data:image\/gif/, 'failed images release their original source');
        assert.equal(reader.imageCache.has('https://i0.hdslb.com/bfs/new_dyn/missing.png'), false);
    }
    {
        const urls = ['p0', 'p1', 'p2', 'p3', 'p4'];
        const scheduled = [];
        const { Image, created } = createFakeImageClass();
        const reader = loadComicReaderCoreContext(Image, {
            comicImages: { collectImages() { return urls; } },
            setTimeout(fn) { scheduled.push(fn); return scheduled.length; }
        });

        reader.isOpen = false;
        reader.init();
        reader.init();

        assert.equal(created.length, 0, 'entry preloading starts on the next task');
        assert.equal(scheduled.length, 1, 'repeated init does not create another queue');
        assert.equal(reader.imgList.length, 5);
        assert.ok(reader.entryButton);
        reader.stopPreparingImages();
        reader.imageLoader.release(true);
    }
    {
        let receivedOptions = null;
        const { Image } = createFakeImageClass();
        const reader = loadComicReaderCoreContext(Image, {
            comicImages: {
                collectImages(options) {
                    receivedOptions = options;
                    return ['p0'];
                }
            }
        });

        reader.imageRenderMode = 'smooth';
        assert.deepEqual(reader.collectReaderImages(), ['p0']);
        assert.deepEqual(plain(receivedOptions), { preserveBiliSuffix: true });
    }
    {
        const { Image } = createFakeImageClass();
        const reader = loadComicReaderCoreContext(Image);
        const img = { style: {}, dataset: {} };

        reader.imageRenderMode = 'smooth';
        reader.rotation = 0;
        reader.setupImg(img, { width: 900, height: 1200 });

        assert.equal(img.style.width, '900px');
        assert.equal(img.style.height, '1200px');
        assert.equal(img.style.maxWidth, 'none');
        assert.equal(img.style.maxHeight, 'none');
        assert.equal(img.style.objectFit, 'contain');
    }
    const { BilibiliToolbox } = loadReaderPreferencesContext();
    const preferences = BilibiliToolbox.readerPreferences;
    const storage = BilibiliToolbox.storage;

    await storage.init();

    const custom = {
        isRightToLeft: false,
        viewMode: 'double',
        animationMode: 'fade',
        imageRenderMode: 'sharp',
        backgroundMode: 'white',
        filterMode: 'warm',
        tapPageNavigation: true
    };
    await preferences.save(custom);
    assert.deepEqual(plain(preferences.load()), { ...custom, interfaceTheme: 'dark', clarityStrength: 0, transitionEnabled: true });

    assert.deepEqual(
        plain(preferences.normalize({
            isRightToLeft: 'no',
            viewMode: 'unknown',
            animationMode: 'book',
            imageRenderMode: 'raw',
            backgroundMode: 'purple',
            filterMode: 'unknown',
            tapPageNavigation: 'yes'
        })),
        plain(preferences.DEFAULT_READER_PREFERENCES)
    );

    console.log('content module tests passed');
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
