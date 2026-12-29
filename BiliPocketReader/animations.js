// Bilibili Toolbox - Animation Module
(function() {
    'use strict';

    const FADE_ANIMATION_DURATION = 140;
    const FADE_SETTLE_DURATION = 210;
    const FADE_SHIFT_DISTANCE = 48;
    const EXIT_EASING = 'cubic-bezier(.35,0,.75,.55)';
    const ENTER_EASING = 'cubic-bezier(.2,.6,.35,1)';
    const SMOOTH_SCALE_START = 0.95;
    const DEFAULT_ANIMATION_MODE = 'smooth';
    const ANIMATION_MODES = Object.freeze(['smooth', 'fade', 'parallel']);
    const activeTransitions = new WeakMap();
    const IMMEDIATE_RENDER_MODE = 'immediate';

    function cancelTransition(container, settle = false) {
        if (!container) return;
        const active = activeTransitions.get(container);
        if (active) {
            activeTransitions.delete(container);
            active.player.onfinish = null;
            active.player.cancel();
        }
        Object.assign(container.style, { transition: 'none', opacity: '1' });
        if (settle) active?.commit?.(IMMEDIATE_RENDER_MODE);
    }

    // A newer request can take time to decode. Restore the outgoing page
    // smoothly while waiting, or let an existing entrance finish as usual.
    function prepareTransition(container) {
        const active = activeTransitions.get(container);
        if (!active) return cancelTransition(container);
        if (active.commit) {
            active.commit = null;
            if (active.player.currentTime > 0) active.player.reverse();
            else cancelTransition(container);
        }
    }

    function play(container, frames, duration, easing, mode, commit) {
        const player = container.animate(frames, { duration, easing, fill: 'both' });
        const active = { player, commit };
        activeTransitions.set(container, active);
        player.onfinish = () => {
            if (activeTransitions.get(container) !== active) return;
            cancelTransition(container);
            active.commit?.(mode);
        };
    }

    function normalizeMode(animationMode) {
        return ANIMATION_MODES.includes(animationMode) ? animationMode : DEFAULT_ANIMATION_MODE;
    }

    function edgeFrame(mode, direction, getShiftedTransform) {
        const frame = { opacity: 0 };
        if (mode === 'smooth') {
            const x = direction * FADE_SHIFT_DISTANCE;
            const transform = getShiftedTransform ? getShiftedTransform(x) : `translateX(${x}px)`;
            frame.transform = `${transform} scale(${SMOOTH_SCALE_START})`;
        }
        return frame;
    }

    function runTransitionFlow({ animate, imgContainer, animationMode, direction, getTransform, getShiftedTransform, commit }) {
        const mode = normalizeMode(animationMode);
        if (!animate || !imgContainer.firstChild || !imgContainer.animate || mode === 'parallel' ||
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            cancelTransition(imgContainer);
            commit(IMMEDIATE_RENDER_MODE);
            return;
        }

        const start = { opacity: 1 };
        if (mode === 'smooth') start.transform = getTransform?.() || 'none';
        // Only sample computed styles on interruption, never on a normal turn.
        if (activeTransitions.has(imgContainer)) {
            const current = getComputedStyle(imgContainer);
            start.opacity = Number(current.opacity);
            if (mode === 'smooth') start.transform = current.transform;
        }
        cancelTransition(imgContainer);
        const end = edgeFrame(mode, direction, getShiftedTransform);
        play(imgContainer, [start, end], FADE_ANIMATION_DURATION * start.opacity, EXIT_EASING, mode, commit);
    }

    function finishAnimatedRender(imgContainer, mode, direction, applyTransform, getTransform, getShiftedTransform) {
        cancelTransition(imgContainer);
        applyTransform();
        if (!imgContainer.animate || (mode !== 'smooth' && mode !== 'fade')) return;
        const start = edgeFrame(mode, -direction, getShiftedTransform);
        const end = { opacity: 1 };
        if (mode === 'smooth') end.transform = getTransform();
        play(imgContainer, [start, end], FADE_SETTLE_DURATION, ENTER_EASING, mode);
    }

    const animationsApi = {
        FADE_ANIMATION_DURATION,
        FADE_SETTLE_DURATION,
        FADE_SHIFT_DISTANCE,
        EXIT_EASING,
        ENTER_EASING,
        prepare: prepareTransition,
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
