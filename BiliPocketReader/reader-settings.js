// Bilibili Toolbox - readerSettings
(function() {
    'use strict';

    const Toolbox = window.BilibiliToolbox;
    const readerPreferences = Toolbox.readerPreferences;
    const animations = Toolbox.animations;
    const READER_BACKGROUND_COLORS = Object.freeze({
        black: '#0a0a0a',
        darkGray: '#1f1f1f',
        lightGray: '#d8d8d8',
        white: '#ffffff'
    });
    const READER_BACKGROUND_LABELS = Object.freeze({
        black: '\u9ed1\u8272',
        darkGray: '\u6df1\u7070',
        lightGray: '\u6d45\u7070',
        white: '\u767d\u8272'
    });
    const READER_FILTER_CSS = Object.freeze({
        original: 'none',
        warm: 'sepia(.18) saturate(.9) brightness(.96)',
        grayscale: 'grayscale(1)'
    });
    const READER_FILTER_LABELS = Object.freeze({
        original: '\u539f\u56fe',
        warm: '\u6696\u8272\u62a4\u773c',
        grayscale: '\u9ed1\u767d'
    });
    function preferenceValue(reader, key) {
        return readerPreferences.normalizeValue(key, reader[key]);
    }

    function syncSettingButton(reader, button, text, title, mark) {
        if (!button) return;
        const value = preferenceValue(reader, button.dataset.preferenceKey);
        const caption = button.querySelector('.comic-setting-value');
        caption.textContent = text;
        if (mark) caption.dataset.mark = mark;
        button.dataset.value = String(value);
        button.setAttribute('aria-label', `${button.dataset.settingLabel}：${text}`);
        if (typeof value === 'boolean') button.setAttribute('aria-pressed', String(value));
        button.title = `${title}\n点击切换设置。`;
    }

    const methods = {
        savePreferences() {
            void readerPreferences.save(this).catch(() => {});
        },

        setPreference(key, value) {
            if (!Object.hasOwn(readerPreferences.definitions, key)) throw new Error('Unknown reader preference: ' + key);
            const definition = readerPreferences.definitions[key];
            const next = readerPreferences.normalizeValue(key, value);
            if (this[key] === next) return;
            this[key] = next;
            definition.sync.forEach(name => this[name]());
            this.savePreferences();
            definition.afterChange?.(this);
        },

        cyclePreference(key) {
            const { choices } = readerPreferences.definitions[key];
            const next = choices ? choices[(choices.indexOf(this[key]) + 1) % choices.length] : !this[key];
            this.setPreference(key, next);
        },

        refreshPageAnimation() {
            if (this.isOpen && this.currentIndex !== this.displayedIndex) {
                this.render(false);
                return;
            }
            animations.cancel(this.el.imgContainer);
            this.applyTransform?.();
            this.swipe?.reset();
            this.swipe?.schedule();
        },

        syncInterfaceTheme() {
            this.el.reader.dataset.bprTheme = this.interfaceTheme;
            for (const button of this.el.themes.children) {
                button.setAttribute('aria-pressed', String(button.dataset.theme === this.interfaceTheme));
            }
        },

        syncAnimationButton() {
            const mode = animations.normalizeAnimationMode(this.animationMode);
            const [text, title] = {
                smooth: ['平滑', '先淡出到背景色，再淡入下一页，配合短距离平移和细微缩放。'],
                fade: ['淡入', '当前页先淡出到阅读背景色，再淡入下一页。'],
                parallel: ['平行', '当前页与相邻页平行横移，触屏拖动时紧随手指。']
            }[mode];
            syncSettingButton(this, this.el.animationBtn, text, title);
            const toggle = this.el.transitionBtn;
            if (toggle) {
                const enabled = preferenceValue(this, 'transitionEnabled');
                toggle.textContent = enabled ? '跟手\n开' : '跟手\n关';
                toggle.setAttribute('aria-checked', String(enabled));
                toggle.title = '开启：滑动超过 24 像素后跟手过渡；关闭：松手后播放所选翻页动画。每次滑动最多翻一页。';
            }
        },

        syncDirectionButton() {
            const dir = preferenceValue(this, 'isRightToLeft');
            this.el.leftBtn.title = dir ? '下一页' : '上一页';
            this.el.rightBtn.title = dir ? '上一页' : '下一页';
            this.el.leftBtn.setAttribute('aria-label', this.el.leftBtn.title);
            this.el.rightBtn.setAttribute('aria-label', this.el.rightBtn.title);
            const text = dir ? '从右往左' : '从左往右';
            syncSettingButton(this, this.el.directionBtn, text, `阅读方向：${text}。`, dir ? '←' : '→');
        },

        syncViewModeButton() {
            const map = {
                adaptive: ['适应屏幕', '↔', '窄屏显示单图，宽屏显示双图。调整窗口大小时保留当前页。'],
                auto: ['自动', '1–2', '根据图片宽高自动选择单图或双图，宽图单独显示。'],
                single: ['单图', '▯', '每次显示一张漫画图片。'],
                double: ['双图', '▯▯', '每次尽量同时显示两张漫画图片。']
            };
            const [text, mark, title] = map[preferenceValue(this, 'viewMode')];
            syncSettingButton(this, this.el.viewModeBtn, text, title, mark);
        },

        syncImageRenderButton() {
            const sharp = preferenceValue(this, 'imageRenderMode') === 'sharp';
            const title = sharp
                ? '\u663e\u793a\u6a21\u5f0f\uff1a\u539f\u56fe\uff08\u4fdd\u7559\u81ea\u7136\u50cf\u7d20\uff0c\u53cc\u51fb 1:1 \u67e5\u770b\uff09'
                : '\u663e\u793a\u6a21\u5f0f\uff1a\u6d41\u7545\uff08\u6d4f\u89c8\u5668\u9002\u5c4f\u7f29\u653e\uff0c\u7ffb\u9875\u548c\u7f29\u653e\u66f4\u67d4\u548c\uff09';
            syncSettingButton(this, this.el.imageRenderBtn, sharp ? '原图' : '流畅', title);
        },

        syncBackgroundButton() {
            const mode = preferenceValue(this, 'backgroundMode');
            const label = this.usesPaperBackground() ? '暖纸' : READER_BACKGROUND_LABELS[mode];
            const button = this.el.backgroundBtn;
            if (button) button.style.backgroundColor = this.getReaderBackgroundColor();
            syncSettingButton(this, button, label, `背景颜色：${label}。`);
        },

        syncFilterControl() {
            const mode = preferenceValue(this, 'filterMode');
            syncSettingButton(this, this.el.filterBtn, READER_FILTER_LABELS[mode], '图像滤镜仅影响显示，不影响原图和截图。');
        },

        syncClarityControl() {
            const strength = preferenceValue(this, 'clarityStrength');
            const [text, mark] = { 0: ['关闭', '○○'], 40: ['轻度', '●○'], 100: ['较强', '●●'] }[strength];
            syncSettingButton(this, this.el.clarityBtn, text,
                '清晰度增强：关闭 / 轻度 / 较强。锐化文字和线条边缘，同时用于截图；出现白边或网点过重时可降低一档。', mark);
            const amount = strength * 0.003;
            this.el.clarityConvolution?.setAttribute('kernelMatrix',
                `0 ${-amount} 0 ${-amount} ${1 + 4 * amount} ${-amount} 0 ${-amount} 0`);
        },

        getReaderClarityFilterCss() {
            return this.clarityStrength > 0 && this.el.clarityFilter
                ? `url("#${this.el.clarityFilter.id}")` : 'none';
        },

        snapshotClarityFilter(task) {
            if (this.getReaderClarityFilterCss() === 'none') return 'none';
            // A URL alone is not a snapshot: changing the setting mutates its kernel.
            const filter = this.el.clarityFilter.cloneNode(true);
            filter.id += '-export';
            this.el.clarityFilter.parentNode.appendChild(filter);
            task.cleanups.add(() => filter.remove());
            return `url("#${filter.id}")`;
        },

        syncTapPageButton() {
            const enabled = preferenceValue(this, 'tapPageNavigation');
            const title = enabled
                ? '\u70b9\u51fb\u5c4f\u5e55\u5de6\u53f3\u533a\u57df\u7ffb\u9875\uff08\u6ed1\u52a8\u7ffb\u9875\u59cb\u7ec8\u5f00\u542f\uff09'
                : '\u70b9\u51fb\u5c4f\u5e55\u4e0d\u7ffb\u9875\uff08\u6ed1\u52a8\u7ffb\u9875\u59cb\u7ec8\u5f00\u542f\uff09';
            syncSettingButton(this, this.el.tapPageBtn, enabled ? '开启' : '关闭', `仅移动端：${title}`, enabled ? '✓' : '–');
        },

        syncRotateButton() {
            this.el.rotateBtn.title = this.rotation ? `旋转 90°（当前 ${this.rotation}°）` : '旋转 90°';
        },

        syncFullscreenButton() {
            const button = this.el.fullScreenBtn;
            if (!button) return;
            const fullscreen = Boolean(document.fullscreenElement);
            button.title = fullscreen ? '退出全屏' : '全屏';
            button.setAttribute('aria-label', button.title);
            button.replaceChildren(Toolbox.icon(fullscreen ? 'collapse' : 'expand'));
        },

        isSettingsPanelVisible() {
            return Boolean(this.el.settingsPanel?.classList.contains('show'));
        },

        toggleSettingsPanel() {
            if (this.isSettingsPanelVisible()) {
                this.hideSettingsPanel();
                return;
            }
            this.showControls();
            this.el.settingsPanel.classList.add('show');
            this.el.settingsPanel.setAttribute('aria-hidden', 'false');
            this.el.settingsBtn.classList.add('active');
            this.el.settingsBtn.setAttribute('aria-expanded', 'true');
        },

        hideSettingsPanel() {
            if (!this.el.settingsPanel) return;
            this.el.settingsPanel.classList.remove('show');
            this.el.settingsPanel.setAttribute('aria-hidden', 'true');
            this.el.settingsBtn?.classList.remove('active');
            this.el.settingsBtn?.setAttribute('aria-expanded', 'false');
            if (this.el.settingsPanel.contains(document.activeElement) && this.controlsVisible) {
                this.el.settingsBtn.focus({ preventScroll: true });
            }
        },

        handleSettingsOutsidePointerDown(e) {
            if (!this.isSettingsPanelVisible()) return;
            const target = e.target instanceof Element ? e.target : null;
            if (target && (this.el.settingsPanel.contains(target) || this.el.settingsBtn.contains(target))) return;
            this.hideSettingsPanel();
        },

        usesPaperBackground() {
            return this.interfaceTheme === 'paper' && this.backgroundMode === 'white';
        },

        getReaderBackgroundColor() {
            if (this.usesPaperBackground()) return '#efe6d5';
            return READER_BACKGROUND_COLORS[this.backgroundMode] || READER_BACKGROUND_COLORS.black;
        },

        applyReaderBackground() {
            if (this.el.reader) this.el.reader.style.background = this.getReaderBackgroundColor();
        },

        getReaderFilterCss() {
            const mode = preferenceValue(this, 'filterMode');
            return READER_FILTER_CSS[mode] || READER_FILTER_CSS.original;
        },

        applyReaderFilter() {
            if (this.el.reader) {
                const filters = [this.getReaderClarityFilterCss(), this.getReaderFilterCss()].filter(value => value !== 'none');
                this.el.reader.style.setProperty('--comic-image-filter', filters.join(' ') || 'none');
            }
        }
    };

    function attach(reader) {
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerSettings = { attach, methods };
})();
