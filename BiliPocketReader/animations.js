// Bilibili Toolbox - Animation Module
(function() {
    'use strict';

    const FADE_ANIMATION_DURATION = 200;
    const FADE_SETTLE_DURATION = 300;
    const FADE_SHIFT_DISTANCE = 60;
    const SMOOTH_SCALE_START = 0.95;
    const DEFAULT_ANIMATION_MODE = 'smooth';
    const ANIMATION_MODES = Object.freeze(['smooth', 'fade', 'parallel']);
    const activeTransitions = new WeakMap();
    const IMMEDIATE_RENDER_MODE = 'immediate';

    function cancelTransition(container, settle = false) {
        if (!container) return;
        activeTransitions.get(container)?.(settle);
        activeTransitions.delete(container);
        Object.assign(container.style, { transition: 'none', opacity: '1' });
    }

    function scheduleCommit(container, commit) {
        const timer = window.setTimeout(() => {
            activeTransitions.delete(container);
            commit();
        }, FADE_ANIMATION_DURATION);
        activeTransitions.set(container, settle => {
            window.clearTimeout(timer);
            if (settle) commit();
        });
    }

    function normalizeMode(animationMode) {
        return ANIMATION_MODES.includes(animationMode) ? animationMode : DEFAULT_ANIMATION_MODE;
    }

    function resolveRenderMode(animate, hasExistingImage, animationMode) {
        return animate && hasExistingImage ? normalizeMode(animationMode) : IMMEDIATE_RENDER_MODE;
    }

    function getBaseTransform(getTransform) {
        return typeof getTransform === 'function' ? getTransform() : 'scale(1) translate(0px,0px)';
    }

    function getShiftedTransform(getShiftedTransformFn, getTransform, screenTranslateX) {
        return typeof getShiftedTransformFn === 'function'
            ? getShiftedTransformFn(screenTranslateX)
            : `translateX(${screenTranslateX}px) ${getBaseTransform(getTransform)}`;
    }

    function withSubtleScale(transform, scale = SMOOTH_SCALE_START) {
        return `${transform} scale(${scale})`;
    }

    function playTransition(mode, imgContainer, direction, getTransform, getShiftedTransformFn, commit) {
        const smooth = mode === 'smooth';
        Object.assign(imgContainer.style, {
            transition: `${smooth ? `transform ${FADE_ANIMATION_DURATION}ms, ` : ''}opacity ${FADE_ANIMATION_DURATION}ms`,
            opacity: '0',
            filter: 'none'
        });
        if (smooth) imgContainer.style.transform = withSubtleScale(getShiftedTransform(getShiftedTransformFn, getTransform, direction * FADE_SHIFT_DISTANCE));
        scheduleCommit(imgContainer, () => commit(mode));
    }

    function runTransitionFlow(options) {
        const {
            animate, imgContainer, animationMode, direction, getTransform, getShiftedTransform, commit
        } = options;
        cancelTransition(imgContainer);
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const renderMode = resolveRenderMode(animate && !reduceMotion, Boolean(imgContainer.firstChild), animationMode);

        if (renderMode === 'smooth' || renderMode === 'fade') {
            playTransition(renderMode, imgContainer, direction, getTransform, getShiftedTransform, commit);
            return;
        }
        commit(IMMEDIATE_RENDER_MODE);
    }

    function finishAnimatedRender(imgContainer, animationMode, transitionDirection, applyTransform, getTransform, getShiftedTransformFn) {
        const smooth = animationMode === 'smooth';
        const animated = smooth || animationMode === 'fade';
        Object.assign(imgContainer.style, {
            transition: 'none', opacity: animated ? '0' : '1', filter: 'none',
            transform: smooth
                ? withSubtleScale(getShiftedTransform(getShiftedTransformFn, getTransform, -transitionDirection * FADE_SHIFT_DISTANCE))
                : getBaseTransform(getTransform)
        });
        if (animated) {
            imgContainer.getBoundingClientRect();
            Object.assign(imgContainer.style, {
                transition: (smooth ? 'transform ' + FADE_SETTLE_DURATION + 'ms ease-out, ' : '')
                    + 'opacity ' + FADE_SETTLE_DURATION + 'ms ease-out',
                opacity: '1', transform: getBaseTransform(getTransform)
            });
        }
        applyTransform();
    }

    const animationsApi = {
        FADE_ANIMATION_DURATION,
        FADE_SETTLE_DURATION,
        FADE_SHIFT_DISTANCE,
        DEFAULT_ANIMATION_MODE,
        ANIMATION_MODES,
        IMMEDIATE_RENDER_MODE,
        normalizeAnimationMode: normalizeMode,
        runTransition: runTransitionFlow,
        finishRender: finishAnimatedRender,
        cancel: cancelTransition
    };

    window.BilibiliToolbox.animations = animationsApi;
})();
