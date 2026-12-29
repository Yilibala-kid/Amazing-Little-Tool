// Bilibili Toolbox - reader preferences
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.storage) throw new Error('BilibiliToolbox: storage-service.js not loaded');
    if (!window.BilibiliToolbox?.animations) throw new Error('BilibiliToolbox: animations.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const storage = Toolbox.storage;
    const MILD_CLARITY_STRENGTH = 40;
    const definitions = Object.freeze({
        interfaceTheme: {
            title: '界面主题', defaultValue: 'dark', choices: ['dark', 'light', 'paper'],
            sync: ['syncInterfaceTheme', 'syncBackgroundButton', 'applyReaderBackground']
        },
        imageRenderMode: {
            button: 'imageRenderBtn', title: '显示质量', defaultValue: 'sharp',
            choices: ['sharp', 'smooth'], sync: ['syncImageRenderButton'],
            afterChange: reader => reader.refreshImagesForRenderMode()
        },
        filterMode: {
            button: 'filterBtn', title: '图像滤镜', defaultValue: 'original',
            choices: ['original', 'warm', 'grayscale'], sync: ['syncFilterControl', 'applyReaderFilter']
        },
        clarityStrength: {
            button: 'clarityBtn', title: '清晰度增强', defaultValue: 0,
            choices: [0, MILD_CLARITY_STRENGTH, 100], sync: ['syncClarityControl', 'applyReaderFilter']
        },
        backgroundMode: {
            button: 'backgroundBtn', title: '背景颜色', defaultValue: 'white',
            choices: ['black', 'darkGray', 'lightGray', 'white'], sync: ['syncBackgroundButton', 'applyReaderBackground']
        },
        animationMode: {
            button: 'animationBtn', title: '翻页动画', defaultValue: Toolbox.animations.DEFAULT_ANIMATION_MODE,
            choices: Toolbox.animations.ANIMATION_MODES, sync: ['syncAnimationButton'],
            afterChange: reader => reader.refreshPageAnimation()
        },
        transitionEnabled: {
            button: 'transitionBtn', title: '过渡动画', defaultValue: true,
            sync: ['syncAnimationButton'], afterChange: reader => reader.refreshPageAnimation()
        },
        viewMode: {
            button: 'viewModeBtn', title: '显示张数', defaultValue: 'adaptive',
            choices: ['adaptive', 'single', 'double', 'auto'], sync: ['syncViewModeButton'],
            afterChange: reader => reader.render(false)
        },
        tapPageNavigation: {
            button: 'tapPageBtn', title: '点击翻页', defaultValue: true, sync: ['syncTapPageButton']
        },
        isRightToLeft: {
            button: 'directionBtn', title: '阅读方向', defaultValue: true, sync: ['updateDirection', 'syncDirectionButton']
        }
    });
    const DEFAULT_READER_PREFERENCES = Object.freeze(Object.fromEntries(
        Object.entries(definitions).map(([key, definition]) => [key, definition.defaultValue])
    ));

    function normalizeClarityStrength(value) {
        if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
        return definitions.clarityStrength.choices.reduce((nearest, strength) =>
            Math.abs(value - strength) < Math.abs(value - nearest) ? strength : nearest, 0);
    }

    function normalizeValue(key, value) {
        if (!Object.hasOwn(definitions, key)) return undefined;
        const definition = definitions[key];
        if (key === 'clarityStrength') return normalizeClarityStrength(value);
        if (!definition.choices) return typeof value === 'boolean' ? value : definition.defaultValue;
        return definition.choices.includes(value) ? value : definition.defaultValue;
    }

    function normalizePreferences(value = {}) {
        const input = value && typeof value === 'object' ? value : {};
        return Object.fromEntries(Object.keys(DEFAULT_READER_PREFERENCES).map(key => [
            key, normalizeValue(key, key === 'clarityStrength' && !Object.hasOwn(input, key)
                ? (input.clarityMode === 'mild' ? MILD_CLARITY_STRENGTH : 0) : input[key])
        ]));
    }

    function loadPreferences() {
        return normalizePreferences(storage.getSetting(Shared.TOOLBOX_SETTINGS.readerPreferences, DEFAULT_READER_PREFERENCES));
    }

    async function savePreferences(value) {
        await storage.setSetting(Shared.TOOLBOX_SETTINGS.readerPreferences, normalizePreferences(value));
    }

    Toolbox.readerPreferences = {
        definitions,
        DEFAULT_READER_PREFERENCES,
        normalizeValue,
        normalize: normalizePreferences,
        load: loadPreferences,
        save: savePreferences
    };
})();
