// Bilibili Toolbox - reader DOM creation
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const definitions = Toolbox.readerPreferences.definitions;
    let filterSequence = 0;

    function createImageFilter(svg, id) {
        const filter = document.createElementNS(svg.namespaceURI, 'filter');
        filter.id = id;
        filter.setAttribute('x', '0%');
        filter.setAttribute('y', '0%');
        filter.setAttribute('width', '100%');
        filter.setAttribute('height', '100%');
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        svg.appendChild(filter);
        return filter;
    }

    function createClarityFilter(reader, svg, id) {
        const filter = createImageFilter(svg, id);
        const convolution = document.createElementNS(svg.namespaceURI, 'feConvolveMatrix');
        // The strength control updates this unit-sum four-neighbour kernel.
        convolution.setAttribute('order', '3');
        convolution.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
        convolution.setAttribute('divisor', '1');
        convolution.setAttribute('edgeMode', 'duplicate');
        convolution.setAttribute('preserveAlpha', 'true');
        filter.appendChild(convolution);
        reader.el.clarityFilter = filter;
        reader.el.clarityConvolution = convolution;
    }

    function createImageFilters(reader) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.setAttribute('aria-hidden', 'true');
        svg.style.position = 'absolute';
        const sequence = ++filterSequence;
        createClarityFilter(reader, svg, `bpr-clarity-${sequence}`);
        reader.el.reader.appendChild(svg);
    }

    function createButton(text, title, className = 'comic-btn') {
        const btn = document.createElement('button');
        btn.innerText = text;
        btn.title = title;
        btn.className = className;
        return btn;
    }

    function createSettingsButton(title, preferenceKey) {
        const button = createButton('', '', 'comic-setting-btn');
        button.type = 'button';
        button.dataset.settingLabel = title;
        button.dataset.preferenceKey = preferenceKey;
        const label = document.createElement('span');
        label.className = 'comic-setting-label';
        label.textContent = title;
        const value = document.createElement('span');
        value.className = 'comic-setting-value';
        button.append(label, value);
        return button;
    }

    function createReaderUi(reader) {
        reader.el.reader = document.createElement('div');
        reader.el.reader.id = 'comic-reader-overlay';
        reader.el.reader.tabIndex = -1;
        reader.el.reader.setAttribute('role', 'dialog');
        reader.el.reader.setAttribute('aria-label', '漫画阅读器');
        createImageFilters(reader);

        reader.el.imgContainer = document.createElement('div');
        reader.el.imgContainer.className = 'comic-img-container';

        reader.el.controls = document.createElement('div');
        reader.el.controls.className = 'comic-controls';

        reader.el.settingsControls = document.createElement('div');
        reader.el.settingsControls.className = 'comic-settings-controls';

        reader.el.settingsPanel = document.createElement('div');
        reader.el.settingsPanel.className = 'comic-settings-panel';
        reader.el.settingsPanel.setAttribute('aria-hidden', 'true');
        reader.el.settingsPanel.setAttribute('role', 'dialog');
        reader.el.settingsPanel.setAttribute('aria-label', '阅读设置');

        const row = document.createElement('div');
        row.className = 'comic-reader-row';
        const secondRow = document.createElement('div');
        secondRow.className = 'comic-reader-row';

        const article = document.createElement('div');
        article.className = 'comic-article-title';
        const title = document.createElement('span');
        title.textContent = document.title?.replace(/\s*[-_–—]\s*哔哩哔哩.*$/, '') || 'BiliPocketReader';
        article.appendChild(title);
        reader.el.reader.appendChild(article);

        for (const [key, text, tooltip, icon] of [
            ['leftBtn', '', '向左翻页', 'left'],
            ['rightBtn', '', '向右翻页', 'right'],
            ['offsetIncBtn', '', '左移一页', 'back'],
            ['offsetDecBtn', '', '右移一页', 'forward'],
            ['resetViewBtn', '重置', '重置视图', 'reset'],
            ['screenshotBtn', '截图', '拖动选择截图范围', 'capture'],
            ['fullScreenBtn', '', '', null],
            ['rotateBtn', '', '', null],
            ['settingsBtn', '设置', '打开阅读器设置', 'settings'],
            ['thumbnailsBtn', '缩略图', '预览所有页面并跳转', 'grid'],
            ['closeBtn', '退出', '退出', 'exit']
        ]) {
            const button = createButton(text, tooltip);
            if (icon) button.appendChild(Toolbox.icon(icon));
            if (!text && tooltip) button.setAttribute('aria-label', tooltip);
            reader.el[key] = button;
        }
        reader.el.screenshotBtn.disabled = true;
        const settingsHeader = document.createElement('div');
        settingsHeader.className = 'comic-settings-header';
        const settingsTitle = document.createElement('h2');
        settingsTitle.className = 'comic-settings-heading';
        settingsTitle.textContent = '阅读设置';
        const themes = document.createElement('div');
        themes.className = 'comic-themes';
        themes.setAttribute('role', 'group');
        themes.setAttribute('aria-label', definitions.interfaceTheme.title);
        const themeNames = { dark: '深色', light: '浅色', paper: '暖纸' };
        for (const theme of definitions.interfaceTheme.choices) {
            const button = createButton(themeNames[theme], theme === 'paper' ? '白色背景随主题变为暖纸色' : themeNames[theme], 'comic-theme');
            button.dataset.theme = theme;
            themes.appendChild(button);
        }
        reader.el.themes = themes;
        settingsHeader.append(settingsTitle, themes);
        reader.el.settingsPanel.appendChild(settingsHeader);
        const createGroup = caption => {
            const label = document.createElement('h3');
            label.className = 'comic-settings-group';
            label.textContent = caption;
            const group = document.createElement('div');
            group.className = 'comic-settings-grid';
            reader.el.settingsPanel.append(label, group);
            return group;
        };
        const layout = createGroup('阅读与翻页');
        const picture = createGroup('画面与色彩');
        for (const [preferenceKey, { button, title }] of Object.entries(definitions)) {
            if (!button || preferenceKey === 'transitionEnabled') continue;
            const control = createSettingsButton(title, preferenceKey);
            reader.el[button] = control;
            if (preferenceKey === 'animationMode') {
                const card = document.createElement('div');
                card.className = 'comic-animation-card';
                const toggle = createButton('', '', 'comic-transition-toggle');
                toggle.type = 'button';
                toggle.setAttribute('role', 'switch');
                toggle.setAttribute('aria-label', definitions.transitionEnabled.title);
                reader.el[definitions.transitionEnabled.button] = toggle;
                card.append(control, toggle);
                layout.appendChild(card);
            } else if (['viewMode', 'tapPageNavigation', 'isRightToLeft'].includes(preferenceKey)) {
                layout.appendChild(control);
            } else picture.appendChild(control);
        }

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'comic-page-slider';
        slider.min = '1';
        slider.max = String(reader.imgList.length);
        slider.value = String(reader.currentIndex + 1);
        slider.setAttribute('aria-label', '阅读进度');
        reader.el.pageSlider = slider;

        reader.el.pageInfo = document.createElement('span');
        reader.el.pageInfo.className = 'comic-page-info';
        reader.el.pageInfo.title = '\u70b9\u51fb\u8f93\u5165\u9875\u7801';

        reader.el.pageDisplay = document.createElement('span');
        reader.el.pageDisplay.className = 'comic-page-display';

        reader.el.pageInput = document.createElement('input');
        reader.el.pageInput.className = 'comic-page-input';
        reader.el.pageInput.type = 'text';
        reader.el.pageInput.inputMode = 'numeric';
        reader.el.pageInput.pattern = '[0-9]*';
        reader.el.pageInput.autocomplete = 'off';
        reader.el.pageInput.spellcheck = false;
        reader.el.pageInput.title = '\u8f93\u5165\u9875\u7801\u540e\u56de\u8f66\u8df3\u8f6c';

        reader.el.pageRange = document.createElement('span');
        reader.el.pageRange.className = 'comic-page-range';
        reader.el.pageInfo.append(reader.el.pageDisplay, reader.el.pageInput, reader.el.pageRange);
        reader.el.thumbnailsBtn.type = 'button';
        reader.el.thumbnailsBtn.setAttribute('aria-expanded', 'false');
        reader.el.thumbnailsBtn.setAttribute('aria-controls', 'comic-thumbnails-panel');
        reader.el.thumbnailsBtn.setAttribute('aria-haspopup', 'dialog');

        reader.el.toast = document.createElement('div');
        reader.el.toast.className = 'comic-toast';
        reader.el.toast.setAttribute('role', 'status');

        const loadPanel = document.createElement('div');
        loadPanel.className = 'comic-load-panel';
        loadPanel.hidden = true;
        const loadText = document.createElement('span');
        loadText.setAttribute('role', 'status');
        const retryBtn = createButton('重试', '重新加载当前页');
        const returnBtn = createButton('返回原文', '关闭阅读器，返回原文');
        loadPanel.append(loadText, retryBtn, returnBtn);
        Object.assign(reader.el, { loadPanel, loadText, retryBtn, returnBtn });

        reader.el.selectionOverlay = document.createElement('div');
        reader.el.selectionOverlay.className = 'comic-selection-overlay';

        reader.el.selectionHint = document.createElement('div');
        reader.el.selectionHint.className = 'comic-selection-hint';
        reader.el.selectionHint.textContent = '拖动选择截图范围，再选择复制或下载；“全图”可扩展选区。';

        reader.el.selectionToolbar = document.createElement('div');
        reader.el.selectionToolbar.className = 'comic-selection-toolbar';

        [
            ['selectionCancelBtn', '取消', '取消截图并返回阅读', 'comic-selection-cancel'],
            ['selectionCopyBtn', '复制', '将当前选区复制到剪贴板', 'comic-selection-copy'],
            ['selectionDownloadBtn', '下载', '将当前选区保存为图片文件', 'comic-selection-download'],
            ['selectionFullBtn', '全图', '将选区扩展为当前漫画全图，然后选择复制或下载', 'comic-selection-full']
        ].forEach(([key, text, title, style]) => {
            reader.el[key] = createButton(text, title, `comic-selection-action ${style}`);
            reader.el[key].type = 'button';
        });

        reader.el.selectionBox = document.createElement('div');
        reader.el.selectionBox.className = 'comic-selection-box';

        const handleCursors = {
            nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize',
            e: 'ew-resize', se: 'nwse-resize', s: 'ns-resize',
            sw: 'nesw-resize', w: 'ew-resize'
        };
        for (const [dir, cursor] of Object.entries(handleCursors)) {
            const h = document.createElement('div');
            h.className = 'comic-sel-handle';
            h.dataset.dir = dir;
            h.style.cursor = cursor;
            h.style.left = dir.includes('w') ? '0%' : dir.includes('e') ? '100%' : '50%';
            h.style.top = dir.includes('n') ? '0%' : dir.includes('s') ? '100%' : '50%';
            reader.el.selectionBox.appendChild(h);
        }

        reader.el.selectionToolbar.append(reader.el.selectionCancelBtn, reader.el.selectionCopyBtn, reader.el.selectionDownloadBtn, reader.el.selectionFullBtn);
        reader.el.selectionOverlay.append(reader.el.selectionHint, reader.el.selectionToolbar, reader.el.selectionBox);

        row.append(reader.el.leftBtn, reader.el.offsetIncBtn, reader.el.pageInfo, slider, reader.el.offsetDecBtn, reader.el.rightBtn);
        secondRow.append(reader.el.thumbnailsBtn, reader.el.resetViewBtn, reader.el.fullScreenBtn);
        reader.el.controls.append(row, secondRow);

        reader.el.settingsControls.append(reader.el.screenshotBtn, reader.el.rotateBtn, reader.el.settingsBtn, reader.el.closeBtn);

        reader.el.reader.append(reader.el.imgContainer, loadPanel, reader.el.controls, reader.el.settingsControls, reader.el.settingsPanel, reader.el.toast, reader.el.selectionOverlay);

        document.body.appendChild(reader.el.reader);
        for (const name of new Set(Object.values(definitions).flatMap(definition => definition.sync))) {
            reader[name]();
        }
        reader.syncRotateButton();
        reader.syncFullscreenButton();
        reader.applyResponsiveLayout();
    }

    function attach(reader) {
        reader.createUI = () => createReaderUi(reader);
        return reader;
    }

    Toolbox.readerDom = {
        attach,
        create: createReaderUi
    };
})();
