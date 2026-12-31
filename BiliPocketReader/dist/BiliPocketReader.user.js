// ==UserScript==
// @name         BiliPocketReader
// @namespace    https://local/bilibili-toolbox
// @version      1.1.5
// @description  B站漫画模式阅读器 + 收藏夹快捷跳转
// @match        *://bilibili.com/*
// @match        *://*.bilibili.com/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// ==/UserScript==

(function() {
    'use strict';

    const changeListeners = new Set();

    async function readValue(key) {
        return GM.getValue(key);
    }

    async function writeValue(key, value) {
        await GM.setValue(key, value);
    }

    function normalizeGetKeys(keys) {
        if (Array.isArray(keys)) return keys.map(key => [key, undefined]);
        if (typeof keys === 'string') return [[keys, undefined]];
        if (keys && typeof keys === 'object') return Object.entries(keys);
        return [];
    }

    const chromeShim = window.chrome || {};
    chromeShim.storage = chromeShim.storage || {};
    chromeShim.storage.local = chromeShim.storage.local || {
        async get(keys) {
            const result = {};
            for (const [key, fallback] of normalizeGetKeys(keys)) {
                const value = await readValue(key);
                result[key] = value === undefined ? fallback : value;
            }
            return result;
        },
        async set(items) {
            const changes = {};
            for (const [key, newValue] of Object.entries(items || {})) {
                const oldValue = await readValue(key);
                await writeValue(key, newValue);
                changes[key] = { oldValue, newValue };
            }
            changeListeners.forEach(listener => listener(changes, 'local'));
        }
    };
    chromeShim.storage.onChanged = chromeShim.storage.onChanged || {
        addListener(listener) { changeListeners.add(listener); },
        removeListener(listener) { changeListeners.delete(listener); }
    };
    window.chrome = chromeShim;

    const css = "/* ===== content-base.css ===== */\n/* Keep the palette local to the reader and toolbox, including top-layer dialogs. */\r\n:where(#comic-reader-overlay, .comic-entry-btn, #bilibili-fav-float-btn, #bilibili-fav-panel,\r\n       #bilibili-toolbox-settings-panel, .bilibili-fav-undo, .bilibili-toolbox-export-dialog) {\r\n    --acc: #ff92b2;\r\n    --acc-hover: #ffabc3;\r\n    --acc-ink: #361325;\r\n    --bg-deepest: #19191e;\r\n    --bg-surface: #323238;\r\n    --bg-elevated: #29292f;\r\n    --bg-overlay: #242429;\r\n    --text-primary: #ffffff;\r\n    --text-secondary: #c9c8d1;\r\n    --text-muted: #acabb7;\r\n    --border-subtle: #ffffff20;\r\n    --border-strong: #ffffff42;\r\n    --error: #ff919c;\r\n    --success: #85dfba;\r\n    --shadow-heavy: 0 10px 32px #0e0d172b, 0 2px 6px #08071414;\r\n    --shadow-card: 0 3px 10px #140d201a;\r\n    --shadow-float: 0 4px 16px color-mix(in srgb, var(--acc) 32%, transparent);\r\n    --tint: color-mix(in srgb, var(--acc) 13%, transparent);\r\n    --radius-sm: 8px;\r\n    --radius-md: 12px;\r\n    --radius-lg: 18px;\r\n    --radius-pill: 999px;\r\n    --font: -apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei UI\", sans-serif;\r\n    color-scheme: dark;\r\n}\r\n\r\n:where(#comic-reader-overlay[data-bpr-theme=\"light\"]),\r\n:root[data-bpr-theme=\"light\"] :where(.comic-entry-btn, #bilibili-fav-float-btn, #bilibili-fav-panel,\r\n       #bilibili-toolbox-settings-panel, .bilibili-fav-undo, .bilibili-toolbox-export-dialog) {\r\n    --acc: #bf3262;\r\n    --acc-hover: #a52050;\r\n    --acc-ink: #fff;\r\n    --bg-deepest: #f1edf1;\r\n    --bg-surface: #f8f5f7;\r\n    --bg-elevated: #fff;\r\n    --bg-overlay: #fff;\r\n    --text-primary: #29232c;\r\n    --text-secondary: #625965;\r\n    --text-muted: #786c77;\r\n    --border-subtle: #4c264219;\r\n    --border-strong: #4c264249;\r\n    --error: #b82142;\r\n    --success: #13674a;\r\n    color-scheme: light;\r\n}\r\n\r\n:where(#comic-reader-overlay[data-bpr-theme=\"paper\"]),\r\n:root[data-bpr-theme=\"paper\"] :where(.comic-entry-btn, #bilibili-fav-float-btn, #bilibili-fav-panel,\r\n       #bilibili-toolbox-settings-panel, .bilibili-fav-undo, .bilibili-toolbox-export-dialog) {\r\n    --acc: #a04422;\r\n    --acc-hover: #833416;\r\n    --acc-ink: #fff8ef;\r\n    --bg-deepest: #ede2cf;\r\n    --bg-surface: #f5ecdd;\r\n    --bg-elevated: #fffaf1;\r\n    --bg-overlay: #fffaf1;\r\n    --text-primary: #392e26;\r\n    --text-secondary: #665442;\r\n    --text-muted: #796653;\r\n    --border-subtle: #67442629;\r\n    --border-strong: #67442659;\r\n    --error: #a92332;\r\n    --success: #346032;\r\n    color-scheme: light;\r\n}\r\n\r\n/* Dragging or long-pressing controls should not start a text selection. */\r\n#comic-reader-overlay, #comic-reader-overlay *, .comic-entry-btn,\r\n#bilibili-fav-float-btn, #bilibili-fav-panel, #bilibili-toolbox-settings-panel,\r\n.bilibili-toolbox-export-dialog button, .bilibili-fav-undo button {\r\n    -webkit-user-select: none;\r\n    user-select: none;\r\n    -webkit-touch-callout: none;\r\n}\r\n#comic-reader-overlay .comic-page-input,\r\n#bilibili-toolbox-settings-panel .bilibili-toolbox-keyword-input,\r\n.bilibili-toolbox-export-dialog textarea {\r\n    -webkit-user-select: text;\r\n    user-select: text;\r\n    -webkit-touch-callout: default;\r\n}\r\n\r\n.bpr-icon {\r\n    display: block;\r\n    flex: none;\r\n    width: 18px;\r\n    height: 18px;\r\n    order: -1;\r\n    stroke: currentColor;\r\n    stroke-width: 1.75;\r\n    stroke-linecap: round;\r\n    stroke-linejoin: round;\r\n    fill: none;\r\n    pointer-events: none;\r\n}\r\n\n/* ===== content-toolbox.css ===== */\n/* ===== Floating star button ===== */\r\n#bilibili-fav-float-btn {\r\n    position: fixed;\r\n    bottom: 80px;\r\n    right: 20px;\r\n    width: 50px;\r\n    height: 50px;\r\n    background: var(--bg-elevated);\r\n    border: 1px solid var(--border-subtle);\r\n    box-sizing: border-box;\r\n    color: var(--acc);\r\n    border-radius: 16px;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    font-size: 24px;\r\n    cursor: pointer;\r\n    box-shadow: var(--shadow-heavy);\r\n    z-index: 999999;\r\n    transition: transform 0.2s, box-shadow 0.2s, opacity 0.3s, visibility 0.3s;\r\n    line-height: 1;\r\n    text-align: center;\r\n}\r\n\r\n#bilibili-fav-float-btn:hover {\r\n    transform: translateY(-2px);\r\n    box-shadow: var(--shadow-float);\r\n}\r\n\r\n#bilibili-fav-float-btn.dynamic-filter-active {\r\n    border-radius: var(--radius-sm);\r\n}\r\n\r\n#bilibili-fav-float-btn.bilibili-fav-video-hidden {\r\n    opacity: 0;\r\n}\r\n\r\n#bilibili-fav-float-btn.bilibili-fav-video-visible {\r\n    opacity: 1;\r\n}\r\n\r\n/* ===== Shared panel base ===== */\r\n#bilibili-fav-panel,\r\n#bilibili-toolbox-settings-panel {\r\n    position: fixed;\r\n    bottom: 140px;\r\n    right: 20px;\r\n    width: 280px;\r\n    box-sizing: border-box;\r\n    display: flex;\r\n    flex-direction: column;\r\n    max-width: calc(100vw - 32px);\r\n    max-height: calc(100dvh - 152px);\r\n    overflow-y: auto;\r\n    overscroll-behavior: contain;\r\n    background: var(--bg-overlay);\r\n    border-radius: var(--radius-lg);\r\n    box-shadow: var(--shadow-heavy);\r\n    z-index: 1000000;\r\n    opacity: 0;\r\n    visibility: hidden;\r\n    transition: opacity 0.2s, transform 0.2s, visibility 0.2s;\r\n    font-family: var(--font);\r\n    transform: translateY(10px);\r\n    color: var(--text-primary);\r\n    border: 1px solid var(--border-subtle);\r\n}\r\n\r\n#bilibili-fav-panel {\r\n    --bilibili-fav-columns: 2;\r\n    --bilibili-fav-item-width: 130px;\r\n    --bilibili-fav-list-gap: 6px;\r\n    --bilibili-fav-list-padding-x: 10px;\r\n    width: calc(\r\n        var(--bilibili-fav-columns) * var(--bilibili-fav-item-width)\r\n        + (var(--bilibili-fav-columns) - 1) * var(--bilibili-fav-list-gap)\r\n        + var(--bilibili-fav-list-padding-x) * 2\r\n        + 2px\r\n    );\r\n}\r\n\r\n#bilibili-toolbox-settings-panel {\r\n    width: 320px;\r\n    z-index: 1000001;\r\n}\r\n\r\n#bilibili-fav-panel.show,\r\n#bilibili-toolbox-settings-panel.show {\r\n    opacity: 1;\r\n    visibility: visible;\r\n    transform: translateY(0);\r\n}\r\n\r\n/* ===== Panel header ===== */\r\n.bilibili-fav-header {\r\n    display: flex;\r\n    flex: none;\r\n    flex-wrap: wrap;\r\n    gap: 4px;\r\n    justify-content: space-between;\r\n    align-items: center;\r\n    padding: 10px 16px;\r\n    border-bottom: 1px solid var(--border-subtle);\r\n    background: var(--bg-elevated);\r\n    color: var(--text-primary);\r\n    border-radius: var(--radius-lg) var(--radius-lg) 0 0;\r\n    font-weight: 600;\r\n    font-size: 14px;\r\n    letter-spacing: 0.3px;\r\n}\r\n\r\n.bilibili-fav-header-actions {\r\n    display: flex;\r\n    align-items: center;\r\n    gap: 6px;\r\n}\r\n\r\n/* ===== Panel content ===== */\r\n.bilibili-fav-content { max-height: 400px; overflow: auto; }\r\n\r\n.bilibili-fav-list {\r\n    padding: 8px var(--bilibili-fav-list-padding-x);\r\n    display: grid;\r\n    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--bilibili-fav-item-width)), 1fr));\r\n    gap: var(--bilibili-fav-list-gap);\r\n}\r\n\r\n.bilibili-fav-content::-webkit-scrollbar { width: 5px; }\r\n.bilibili-fav-content::-webkit-scrollbar-track { background: transparent; }\r\n.bilibili-fav-content::-webkit-scrollbar-thumb { background: var(--border-subtle); border-radius: 3px; }\r\n.bilibili-fav-content::-webkit-scrollbar-thumb:hover { background: var(--border-strong); }\r\n\r\n/* ===== Toolbox settings content ===== */\r\n.bilibili-toolbox-control-content {\r\n    min-height: 0;\r\n    overflow-y: auto;\r\n    overscroll-behavior: contain;\r\n    padding: 14px;\r\n    display: flex;\r\n    flex-direction: column;\r\n    gap: 14px;\r\n}\r\n\r\n.bilibili-toolbox-control-section {\r\n    display: flex;\r\n    flex: none;\r\n    flex-direction: column;\r\n    gap: 10px;\r\n}\r\n\r\n.bilibili-toolbox-section-title {\r\n    display: flex;\r\n    align-items: center;\r\n    gap: 10px;\r\n    font: 600 13px/1.35 var(--font);\r\n    color: var(--text-secondary);\r\n}\r\n.bilibili-toolbox-section-title::after {\r\n    content: \"\";\r\n    flex: 1;\r\n    height: 1px;\r\n    background: var(--border-subtle);\r\n}\r\n\r\n.bilibili-toolbox-control-row {\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: space-between;\r\n    gap: 12px;\r\n    padding: 12px 14px;\r\n    border-radius: var(--radius-md);\r\n    background: var(--bg-surface);\r\n    cursor: pointer;\r\n    border: 1px solid var(--border-subtle);\r\n}\r\n\r\n.bilibili-toolbox-control-row-stack {\r\n    align-items: stretch;\r\n    cursor: default;\r\n    flex-direction: column;\r\n    gap: 10px;\r\n}\r\n\r\n.bilibili-toolbox-control-copy {\r\n    display: flex;\r\n    flex-direction: column;\r\n    gap: 4px;\r\n    min-width: 0;\r\n}\r\n\r\n.bilibili-toolbox-control-title {\r\n    font-size: 14px;\r\n    font-weight: 600;\r\n    color: var(--text-primary);\r\n}\r\n\r\n.bilibili-toolbox-control-desc {\r\n    font-size: 12px;\r\n    color: var(--text-secondary);\r\n    line-height: 1.4;\r\n}\r\n\r\n.bilibili-toolbox-segmented {\r\n    display: grid;\r\n    grid-template-columns: repeat(4, minmax(0, 1fr));\r\n    gap: 4px;\r\n    padding: 3px;\r\n    border-radius: var(--radius-md);\r\n    background: var(--bg-deepest);\r\n    border: 1px solid var(--border-subtle);\r\n}\r\n\r\n.bilibili-toolbox-segmented button {\r\n    min-height: 30px;\r\n    padding: 0;\r\n    color: var(--text-secondary);\r\n    background: transparent;\r\n    border: none;\r\n    border-radius: var(--radius-sm);\r\n    cursor: pointer;\r\n    font: 600 13px/1 var(--font);\r\n}\r\n\r\n.bilibili-toolbox-segmented button:hover {\r\n    color: var(--text-primary);\r\n    background: var(--tint);\r\n}\r\n\r\n.bilibili-toolbox-segmented button.active {\r\n    color: var(--acc-ink);\r\n    background: var(--acc);\r\n}\r\n\r\n.bilibili-toolbox-keyword-input {\r\n    width: 100%;\r\n    min-height: 38px;\r\n    padding: 0 12px;\r\n    box-sizing: border-box;\r\n    color: var(--text-primary);\r\n    background: var(--bg-deepest);\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-md);\r\n    font-family: var(--font);\r\n    font-size: 13px;\r\n    outline: none;\r\n    transition: border-color 0.2s, box-shadow 0.2s, opacity 0.2s;\r\n}\r\n\r\n.bilibili-toolbox-keyword-input::placeholder {\r\n    color: var(--text-muted);\r\n}\r\n\r\n.bilibili-toolbox-keyword-input:focus {\r\n    border-color: var(--acc);\r\n    box-shadow: 0 0 0 2px rgba(251, 114, 153, 0.18);\r\n}\r\n\r\n/* ===== Toggle switch ===== */\r\n.bilibili-toolbox-switch {\r\n    position: relative;\r\n    width: 46px;\r\n    height: 28px;\r\n    flex-shrink: 0;\r\n}\r\n\r\n.bilibili-toolbox-switch input {\r\n    position: absolute;\r\n    inset: 0;\r\n    opacity: 0;\r\n    cursor: pointer;\r\n    margin: 0;\r\n}\r\n\r\n.bilibili-toolbox-switch-slider {\r\n    position: absolute;\r\n    inset: 0;\r\n    border-radius: var(--radius-pill);\r\n    background: var(--border-strong);\r\n    transition: background 0.2s;\r\n}\r\n\r\n.bilibili-toolbox-switch-slider::before {\r\n    content: \"\";\r\n    position: absolute;\r\n    top: 3px;\r\n    left: 3px;\r\n    width: 22px;\r\n    height: 22px;\r\n    border-radius: 50%;\r\n    background: #fff;\r\n    transition: transform 0.2s;\r\n    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);\r\n}\r\n\r\n.bilibili-toolbox-switch input:checked + .bilibili-toolbox-switch-slider {\r\n    background: var(--acc);\r\n}\r\n\r\n.bilibili-toolbox-switch input:checked + .bilibili-toolbox-switch-slider::before {\r\n    transform: translateX(18px);\r\n}\r\n\r\n/* ===== Empty state ===== */\r\n.bilibili-fav-empty { grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 40px 20px; font-size: 14px; }\r\n\r\n/* ===== Toast message ===== */\r\n.bilibili-fav-msg { padding: 8px; text-align: center; font-size: 12px; display: none; }\r\n\r\n/* ===== Pill buttons (global) ===== */\r\n.bilibili-fav-add-btn,\r\n.bilibili-fav-control-btn,\r\n.bilibili-toolbox-export-btn,\r\n.bilibili-toolbox-import-btn {\r\n    padding: 10px 0;\r\n    font-size: 13px;\r\n    font-weight: 600;\r\n    border: none;\r\n    border-radius: var(--radius-pill);\r\n    cursor: pointer;\r\n    transition: color .16s, background .16s;\r\n    color: var(--text-primary);\r\n    letter-spacing: 0.3px;\r\n    flex: 1;\r\n}\r\n\r\n.bilibili-fav-add-btn {\r\n    padding: 8px 16px;\r\n    flex: none;\r\n}\r\n\r\n.bilibili-fav-control-btn {\r\n    display: none;\r\n    padding: 8px 12px;\r\n    flex: none;\r\n}\r\n\r\n.bilibili-fav-manage {\r\n    padding: 8px;\r\n    border: 0;\r\n    border-radius: var(--radius-pill);\r\n    color: var(--text-primary);\r\n    background: transparent;\r\n    cursor: pointer;\r\n    font: 600 13px/1 var(--font);\r\n}\r\n.bilibili-fav-manage:hover, .bilibili-fav-manage[aria-pressed=\"true\"] { background: var(--tint); color: var(--acc); }\r\n\r\n/* Primary pill — accent fill */\r\n.bilibili-fav-add-btn,\r\n.bilibili-fav-control-btn,\r\n.bilibili-toolbox-export-btn {\r\n    background: var(--acc);\r\n    color: var(--acc-ink);\r\n}\r\n\r\n.bilibili-fav-add-btn:hover,\r\n.bilibili-fav-control-btn:hover,\r\n.bilibili-toolbox-export-btn:hover {\r\n    background: var(--acc-hover);\r\n}\r\n\r\n/* Secondary pill — dark fill */\r\n.bilibili-toolbox-import-btn {\r\n    background: var(--bg-elevated);\r\n    border: 1px solid var(--border-strong);\r\n}\r\n\r\n.bilibili-toolbox-import-btn:hover {\r\n    background: var(--tint);\r\n}\r\n\r\n/* ===== Button group layout ===== */\r\n.bilibili-toolbox-control-actions {\r\n    display: flex;\r\n    flex: none;\r\n    gap: 8px;\r\n    padding: 0 16px 16px;\r\n}\r\n\r\n/* ===== Export text document ===== */\r\n.bilibili-toolbox-export-dialog {\r\n    position: fixed;\r\n    inset: 0;\r\n    z-index: 1000002;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    padding: 16px;\r\n    background: rgba(0, 0, 0, 0.72);\r\n}\r\n\r\n.bilibili-toolbox-export-document {\r\n    display: flex;\r\n    width: min(640px, 100%);\r\n    max-height: min(720px, 86vh);\r\n    max-height: min(720px, calc(100dvh - 36px));\r\n    flex-direction: column;\r\n    overflow: hidden;\r\n    background: var(--bg-elevated);\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-md);\r\n    box-shadow: var(--shadow-heavy);\r\n}\r\n\r\n.bilibili-toolbox-export-header {\r\n    display: flex;\r\n    min-height: 44px;\r\n    align-items: center;\r\n    justify-content: space-between;\r\n    padding: 0 14px;\r\n    color: var(--text-primary);\r\n    font-size: 14px;\r\n    font-weight: 600;\r\n    border-bottom: 1px solid var(--border-subtle);\r\n}\r\n\r\n.bilibili-toolbox-export-close {\r\n    display: inline-flex;\r\n    width: 30px;\r\n    height: 30px;\r\n    align-items: center;\r\n    justify-content: center;\r\n    padding: 0;\r\n    color: var(--text-secondary);\r\n    background: transparent;\r\n    border: none;\r\n    border-radius: 50%;\r\n    cursor: pointer;\r\n    font-size: 22px;\r\n    line-height: 1;\r\n}\r\n\r\n.bilibili-toolbox-export-close:hover {\r\n    color: var(--text-primary);\r\n    background: var(--tint);\r\n}\r\n\r\n.bilibili-toolbox-export-text {\r\n    width: 100%;\r\n    height: min(560px, 72vh);\r\n    min-height: 0;\r\n    padding: 14px;\r\n    resize: vertical;\r\n    box-sizing: border-box;\r\n    color: var(--text-primary);\r\n    background: var(--bg-deepest);\r\n    border: none;\r\n    outline: none;\r\n    font-family: Consolas, \"Courier New\", monospace;\r\n    font-size: 13px;\r\n    line-height: 1.5;\r\n}\r\n\r\n.bilibili-toolbox-export-footer {\r\n    display: flex;\r\n    min-height: 52px;\r\n    align-items: center;\r\n    justify-content: space-between;\r\n    gap: 12px;\r\n    padding: 8px 12px;\r\n    border-top: 1px solid var(--border-subtle);\r\n}\r\n\r\n.bilibili-toolbox-export-status {\r\n    color: var(--text-secondary);\r\n    font-size: 12px;\r\n    line-height: 1.4;\r\n}\r\n\r\n.bilibili-toolbox-export-status.is-error {\r\n    color: var(--error);\r\n}\r\n\r\n.bilibili-toolbox-export-actions {\r\n    display: flex;\r\n    flex-shrink: 0;\r\n    align-items: center;\r\n    gap: 8px;\r\n}\r\n\r\n.bilibili-toolbox-export-clipboard,\r\n.bilibili-toolbox-export-confirm {\r\n    flex-shrink: 0;\r\n    padding: 8px 18px;\r\n    color: var(--acc-ink);\r\n    background: var(--acc);\r\n    border: none;\r\n    border-radius: var(--radius-pill);\r\n    cursor: pointer;\r\n    font-size: 13px;\r\n    font-weight: 600;\r\n}\r\n\r\n.bilibili-toolbox-export-clipboard:hover,\r\n.bilibili-toolbox-export-confirm:hover {\r\n    background: var(--acc-hover);\r\n}\r\n\r\n/* ===== Favorite list items ===== */\r\n.bilibili-fav-item-link {\r\n    display: block;\r\n    text-decoration: none;\r\n    color: inherit;\r\n    width: 100%;\r\n    min-width: 0;\r\n    position: relative;\r\n}\r\n\r\n.bilibili-fav-item {\r\n    display: flex;\r\n    flex-direction: column;\r\n    align-items: center;\r\n    padding: 8px 6px 10px;\r\n    border-radius: var(--radius-md);\r\n    transition: background .16s, transform .16s, box-shadow .16s;\r\n    text-align: center;\r\n    position: relative;\r\n    overflow: hidden;\r\n    height: 88px;\r\n    box-sizing: border-box;\r\n    background: var(--bg-surface);\r\n}\r\n\r\n.bilibili-fav-item[data-readlist=\"true\"] { padding: 0; }\r\n\r\n.bilibili-fav-item-link:is(:hover, :focus-visible) .bilibili-fav-item {\r\n    transform: translateY(-2px);\r\n    background: var(--tint);\r\n    box-shadow: var(--shadow-card);\r\n}\r\n\r\n.bilibili-fav-item-info {\r\n    display: flex;\r\n    flex-direction: column;\r\n    align-items: center;\r\n    width: 100%;\r\n    height: 100%;\r\n    position: relative;\r\n    z-index: 1;\r\n}\r\n\r\n.bilibili-fav-item[data-readlist=\"true\"] .bilibili-fav-item-info {\r\n    padding: 0;\r\n    overflow: hidden;\r\n    border-radius: inherit;\r\n}\r\n\r\n/* ===== Avatar — round, no border ===== */\r\n.bilibili-fav-avatar {\r\n    width: 44px;\r\n    height: 44px;\r\n    border-radius: 50%;\r\n    object-fit: cover;\r\n    position: relative;\r\n    z-index: 1;\r\n    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);\r\n}\r\n\r\n.bilibili-fav-avatar.square {\r\n    border-radius: var(--radius-md);\r\n}\r\n\r\n.bilibili-fav-avatar.cover {\r\n    display: block;\r\n    width: 100%;\r\n    height: 100%;\r\n    border-radius: var(--radius-md);\r\n    box-shadow: none;\r\n    position: absolute;\r\n    inset: 0;\r\n}\r\n\r\n/* ===== Name label ===== */\r\n.bilibili-fav-name {\r\n    font-size: 12px;\r\n    color: var(--text-primary);\r\n    font-weight: 500;\r\n    max-width: 100%;\r\n    overflow: hidden;\r\n    text-overflow: ellipsis;\r\n    white-space: nowrap;\r\n    position: relative;\r\n    z-index: 1;\r\n    margin-top: 6px;\r\n}\r\n\r\n.bilibili-fav-item[data-readlist=\"true\"] .bilibili-fav-name {\r\n    position: absolute;\r\n    bottom: 0;\r\n    left: 0;\r\n    right: 0;\r\n    color: #fff;\r\n    background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));\r\n    padding: 20px 8px 8px;\r\n    border-radius: 0 0 var(--radius-md) var(--radius-md);\r\n    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);\r\n    font-weight: 600;\r\n}\r\n\r\n/* The remove action exists only in management mode, outside the card link. */\r\n.bilibili-fav-managed-item { min-width: 0; }\r\n.bilibili-fav-delete {\r\n    width: 100%;\r\n    min-height: 44px;\r\n    font-size: 14px;\r\n    color: var(--error);\r\n    background: var(--bg-elevated);\r\n    border: none;\r\n    border-radius: var(--radius-md);\r\n    cursor: pointer;\r\n}\r\n.bilibili-fav-delete:hover { background: var(--bg-deepest); }\r\n\r\n.bilibili-fav-undo {\r\n    position: fixed;\r\n    z-index: 1000001;\r\n    bottom: max(12px, env(safe-area-inset-bottom));\r\n    right: max(88px, calc(env(safe-area-inset-right) + 76px));\r\n    max-width: calc(100vw - 126px);\r\n    display: flex;\r\n    align-items: center;\r\n    padding: 4px 8px 4px 14px;\r\n    color: var(--text-primary);\r\n    background: var(--bg-elevated);\r\n    border-radius: var(--radius-md);\r\n    box-shadow: var(--shadow-heavy);\r\n    font: 14px/1.4 var(--font);\r\n}\r\n.bilibili-fav-undo span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\r\n.bilibili-fav-undo button {\r\n    flex: none;\r\n    min-width: 54px;\r\n    min-height: 44px;\r\n    color: var(--acc-hover);\r\n    border: none;\r\n    background: transparent;\r\n    font-weight: 600;\r\n    cursor: pointer;\r\n}\r\n\r\n/* ===== Dynamic filter visibility ===== */\r\n.bilibili-toolbox-dynamic-filter-active .bili-dyn-list__item:not(.bilibili-toolbox-dynamic-filter-ready),\r\n.bilibili-toolbox-dynamic-filter-active .bili-dyn-item:not(.bilibili-toolbox-dynamic-filter-ready),\r\n.bilibili-toolbox-dynamic-filter-active .bili-opus-view:not(.bilibili-toolbox-dynamic-filter-ready),\r\n.bilibili-toolbox-hide-forward-dynamic { display: none !important; }\r\n\r\n/* ══════════════════════════════════════ */\r\n\n/* ===== content-reader.css ===== */\n/* Reader chrome floats above the full-viewport image layer. */\r\n.comic-entry-btn {\r\n    position: fixed;\r\n    bottom: max(16px, env(safe-area-inset-bottom));\r\n    right: 20px;\r\n    z-index: 9999;\r\n    display: grid;\r\n    place-items: center;\r\n    width: 50px;\r\n    height: 50px;\r\n    padding: 0;\r\n    cursor: pointer;\r\n    background: var(--acc);\r\n    color: var(--acc-ink);\r\n    border: none;\r\n    border-radius: 16px;\r\n    box-shadow: var(--shadow-float);\r\n    transition: transform .16s ease;\r\n}\r\n.comic-entry-btn-touch { right: max(16px, env(safe-area-inset-right)); width: 54px; }\r\n.comic-entry-btn:hover { transform: translateY(-2px); }\r\n.comic-entry-btn .bpr-icon, #bilibili-fav-float-btn .bpr-icon { width: 24px; height: 24px; }\r\n\r\n#comic-reader-overlay {\r\n    position: fixed;\r\n    font: 14px/1.5 var(--font);\r\n    inset: 0;\r\n    background: var(--bg-deepest);\r\n    z-index: 10000;\r\n    display: flex;\r\n    flex-direction: column;\r\n    align-items: center;\r\n    justify-content: center;\r\n    overflow: hidden;\r\n    touch-action: none;\r\n    overscroll-behavior: none;\r\n    isolation: isolate;\r\n}\r\n\r\n.comic-page-stage {\r\n    position: absolute;\r\n    inset: 0;\r\n    overflow: hidden;\r\n    pointer-events: none;\r\n}\r\n.comic-page-current { pointer-events: auto; }\r\n.comic-page-neighbor { visibility: hidden; }\r\n.comic-page-loading {\r\n    position: absolute;\r\n    inset: 0;\r\n    display: grid;\r\n    place-items: center;\r\n    color: var(--text-primary);\r\n    font-size: 14px;\r\n}\r\n\r\n.comic-img-container,\r\n.comic-swipe-images {\r\n    position: absolute;\r\n    inset: 0;\r\n    z-index: 0;\r\n    display: flex;\r\n    width: 100%;\r\n    height: 100%;\r\n    align-items: center;\r\n    justify-content: center;\r\n    gap: 4px;\r\n    padding: 0;\r\n    margin: 0;\r\n    cursor: grab;\r\n    touch-action: none;\r\n    transform-origin: center center;\r\n    min-width: 0;\r\n    min-height: 0;\r\n}\r\n\r\n.comic-img-container.is-grabbing,\r\n.comic-img-container.is-grabbing img { cursor: grabbing; }\r\n\r\n.comic-img-container img,\r\n.comic-swipe-images img {\r\n    filter: var(--comic-image-filter, none);\r\n}\r\n\r\n/* Floating toolbars */\r\n.comic-controls, .comic-settings-controls, .comic-article-title {\r\n    box-sizing: border-box;\r\n    position: fixed;\r\n    display: flex;\r\n    align-items: center;\r\n    background: var(--bg-elevated);\r\n    padding: 5px;\r\n    border-radius: var(--radius-lg);\r\n    border: 1px solid var(--border-subtle);\r\n    color: var(--text-primary);\r\n    z-index: 10001;\r\n    transition: opacity .2s;\r\n    box-shadow: var(--shadow-heavy);\r\n}\r\n.comic-controls.is-hidden, .comic-settings-controls.is-hidden,\r\n#comic-reader-overlay:has(.comic-controls.is-hidden) .comic-article-title {\r\n    opacity: 0;\r\n    pointer-events: none;\r\n    visibility: hidden;\r\n    transition: opacity .2s, visibility 0s .2s;\r\n}\r\n.comic-settings-controls, .comic-article-title { top: max(16px, env(safe-area-inset-top)); }\r\n.comic-controls, .comic-settings-controls { right: max(16px, env(safe-area-inset-right)); }\r\n.comic-settings-controls { flex-direction: column; }\r\n.comic-article-title {\r\n    left: max(16px, env(safe-area-inset-left));\r\n    max-width: min(42vw, 520px);\r\n    padding: 12px 16px;\r\n    font: 600 14px/1.5 var(--font);\r\n    pointer-events: none;\r\n}\r\n.comic-article-title span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\r\n.comic-controls {\r\n    bottom: max(16px, env(safe-area-inset-bottom));\r\n    width: max-content;\r\n}\r\n.comic-reader-row { display: flex; align-items: center; justify-content: center; }\r\n.comic-reader-row + .comic-reader-row::before {\r\n    content: \"\";\r\n    height: 22px;\r\n    margin: 0 7px;\r\n    border-left: 1px solid var(--border-subtle);\r\n}\r\n.comic-load-panel:not([hidden]) {\r\n    position: absolute;\r\n    top: 50%;\r\n    left: 50%;\r\n    transform: translate(-50%, -50%);\r\n    z-index: 10001;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    flex-wrap: wrap;\r\n    gap: 10px;\r\n    width: max-content;\r\n    max-width: calc(100% - 32px);\r\n    box-sizing: border-box;\r\n    padding: 16px;\r\n    border-radius: var(--radius-lg);\r\n    color: var(--text-primary);\r\n    background: var(--bg-overlay);\r\n    font: 14px/1.5 var(--font);\r\n    text-align: center;\r\n}\r\n.comic-load-panel span { width: 100%; }\r\n.comic-load-panel button:not([hidden]) { min-height: 44px; }\r\n.comic-load-panel button:first-of-type { background: var(--acc); color: var(--acc-ink); }\r\n#comic-reader-overlay .comic-load-panel [hidden],\r\n#comic-reader-overlay .comic-load-panel[hidden] { display: none; }\r\n#comic-reader-overlay:focus { outline: none; }\r\n\r\n.comic-settings-panel {\r\n    box-sizing: border-box;\r\n    position: fixed;\r\n    left: 50%;\r\n    top: 50%;\r\n    z-index: 10002;\r\n    width: min(426px, calc(100vw - 24px));\r\n    max-height: calc(100dvh - 24px);\r\n    overflow-y: auto;\r\n    overscroll-behavior: contain;\r\n    padding: 20px;\r\n    color: var(--text-primary);\r\n    background: var(--bg-overlay);\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: 22px;\r\n    box-shadow: var(--shadow-heavy);\r\n    transform: translate(-50%, -50%);\r\n    opacity: 0;\r\n    visibility: hidden;\r\n}\r\n.comic-settings-panel.show { opacity: 1; visibility: visible; }\r\n.comic-settings-header, .comic-themes {\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: space-between;\r\n    gap: 4px;\r\n}\r\n.comic-settings-heading { color: inherit; margin: 0; font: 600 18px/1.4 var(--font); }\r\n.comic-themes { background: var(--bg-deepest); padding: 3px; border-radius: 14px; }\r\n.comic-theme {\r\n    border: none;\r\n    border-radius: 11px;\r\n    min-width: 46px;\r\n    min-height: 44px;\r\n    background: transparent;\r\n    color: var(--text-secondary);\r\n    font: 500 13px/1 var(--font);\r\n    padding: 0 10px;\r\n    cursor: pointer;\r\n}\r\n.comic-theme[aria-pressed=\"true\"] { color: var(--acc-ink); background: var(--acc); font-weight: 600; }\r\n.comic-settings-group {\r\n    display: flex;\r\n    align-items: center;\r\n    gap: 8px;\r\n    font: 600 13px/1.35 var(--font);\r\n    margin: 17px 0 8px;\r\n    color: var(--text-primary);\r\n}\r\n.comic-settings-group::before { content: \"\"; width: 3px; height: 12px; border-radius: 3px; background: var(--acc); }\r\n.comic-settings-grid {\r\n    display: grid;\r\n    grid-template-columns: repeat(2, minmax(0, 1fr));\r\n    gap: 8px;\r\n}\r\n.comic-setting-btn, .comic-transition-toggle {\r\n    box-sizing: border-box;\r\n    min-width: 0;\r\n    min-height: 44px;\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-md);\r\n    background: var(--bg-surface);\r\n    color: var(--text-primary);\r\n    font-family: var(--font);\r\n    cursor: pointer;\r\n    touch-action: manipulation;\r\n    transition: border-color .15s;\r\n}\r\n.comic-setting-btn {\r\n    display: flex;\r\n    flex-direction: column;\r\n    align-items: flex-start;\r\n    justify-content: center;\r\n    gap: 3px;\r\n    padding: 11px 14px;\r\n    text-align: left;\r\n}\r\n.comic-setting-label { font-size: 12px; line-height: 1.3; opacity: .8; white-space: nowrap; }\r\n.comic-setting-value { font-size: 15px; font-weight: 600; line-height: 1.35; white-space: nowrap; }\r\n.comic-setting-value[data-mark]::before { content: attr(data-mark); margin-right: .4em; }\r\n.comic-setting-btn[data-value=\"black\"], .comic-setting-btn[data-value=\"darkGray\"] { color: #f5f5f6; }\r\n.comic-setting-btn:is([data-value=\"white\"], [data-value=\"lightGray\"], [data-value=\"warm\"]) { color: #202024; }\r\n.comic-setting-btn[data-preference-key=\"filterMode\"][data-value=\"warm\"] { background: #f3d9b6; color: #382a1b; }\r\n.comic-setting-btn[data-value=\"grayscale\"] { background: #595959; color: white; }\r\n.comic-animation-card { display: flex; gap: 2px; }\r\n.comic-animation-card \u003e .comic-setting-btn { flex: 1; border-radius: 12px 4px 4px 12px; }\r\n.comic-transition-toggle {\r\n    flex: 0 0 46px;\r\n    padding: 2px;\r\n    border-radius: 4px 12px 12px 4px;\r\n    font-size: 12px;\r\n    line-height: 1.55;\r\n    white-space: pre-line;\r\n}\r\n.comic-transition-toggle[aria-checked=\"true\"],\r\n.comic-setting-btn[data-preference-key=\"tapPageNavigation\"][aria-pressed=\"true\"] .comic-setting-value { color: var(--acc); }\r\n.comic-transition-toggle[aria-checked=\"true\"] { background: var(--tint); font-weight: 600; }\r\n@media (hover: hover) {\r\n    .comic-setting-btn:hover, .comic-transition-toggle:hover { border-color: var(--acc); }\r\n}\r\n#comic-reader-overlay :is(button, input):focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }\r\n@media (max-width: 420px), (max-height: 520px) {\r\n    .comic-settings-panel { padding: 12px; }\r\n    .comic-settings-grid { gap: 6px; }\r\n    .comic-setting-btn { padding: 7px 9px; }\r\n    .comic-settings-group { margin: 10px 0 6px; }\r\n    .comic-theme { padding: 0 7px; }\r\n}\r\n@media (max-height: 480px) and (min-width: 540px) {\r\n    .comic-settings-panel { width: min(720px, calc(100vw - 24px)); }\r\n    .comic-settings-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }\r\n    .comic-setting-btn { padding: 6px; }\r\n}\r\n\r\n/* Thumbnail navigation stays separate from the full-size image cache. */\r\n#comic-reader-overlay.thumbnails-open { touch-action: pan-y; }\r\n.comic-thumbnails-panel:not([open]) { display: none; }\r\n.comic-thumbnails-panel {\r\n    position: fixed;\r\n    inset: 0;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    width: 100%;\r\n    height: 100%;\r\n    max-width: none;\r\n    max-height: none;\r\n    margin: 0;\r\n    padding: 12px;\r\n    box-sizing: border-box;\r\n    border: 0;\r\n    background: transparent;\r\n    touch-action: pan-y;\r\n}\r\n.comic-thumbnails-panel::backdrop { background: rgba(0, 0, 0, .55); }\r\n.comic-thumbnails-dialog {\r\n    box-sizing: border-box;\r\n    display: flex;\r\n    flex-direction: column;\r\n    width: min(720px, 100%);\r\n    max-height: 80%;\r\n    padding: 18px;\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-lg);\r\n    background: var(--bg-elevated);\r\n    color: var(--text-primary);\r\n    box-shadow: var(--shadow-heavy);\r\n}\r\n.comic-thumbnails-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }\r\n.comic-thumbnails-heading { display: flex; align-items: baseline; gap: 8px; margin-right: auto; white-space: nowrap; }\r\n.comic-thumbnails-header h2 { margin: 0; font: 600 16px/1.4 var(--font); color: inherit; }\r\n.comic-thumbnails-total { color: var(--text-secondary); font: 400 13px/1.4 var(--font); }\r\n.comic-thumbnails-grid {\r\n    position: relative;\r\n    display: grid;\r\n    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));\r\n    gap: 10px;\r\n    min-height: 0;\r\n    overflow-y: auto;\r\n    overscroll-behavior: contain;\r\n    touch-action: pan-y;\r\n    padding: 4px;\r\n    scrollbar-gutter: stable;\r\n}\r\n.comic-thumbnail {\r\n    display: flex;\r\n    flex-direction: column;\r\n    gap: 6px;\r\n    min-width: 0;\r\n    padding: 6px;\r\n    border: 2px solid transparent;\r\n    border-radius: 10px;\r\n    background: var(--bg-surface);\r\n    color: var(--text-primary);\r\n    cursor: pointer;\r\n    font: inherit;\r\n    touch-action: pan-y;\r\n}\r\n.comic-thumbnail-preview {\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    width: 100%;\r\n    height: 132px;\r\n    overflow: hidden;\r\n    border-radius: 4px;\r\n    background: var(--bg-deepest);\r\n    color: var(--text-secondary);\r\n    font-size: 12px;\r\n}\r\n.comic-thumbnail-preview img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }\r\n.comic-thumbnail-number { font-size: 13px; line-height: 20px; }\r\n.comic-thumbnail:hover { background: var(--tint); }\r\n.comic-thumbnail.is-current { border-color: var(--acc); background: var(--tint); }\r\n.comic-thumbnail.is-current .comic-thumbnail-number { color: var(--acc-hover); font-weight: 700; }\r\n.comic-thumbnail:focus-visible { outline: 2px solid var(--text-primary); outline-offset: 1px; }\r\n@media (max-width: 480px) {\r\n    .comic-thumbnails-dialog { padding: 12px; max-height: 90%; }\r\n    .comic-thumbnails-header { gap: 6px; }\r\n    .comic-thumbnails-header .comic-btn { padding-inline: 6px; }\r\n    .comic-thumbnails-header h2 { font-size: 15px; }\r\n    .comic-thumbnails-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }\r\n    .comic-thumbnail-preview { height: 110px; }\r\n}\r\n@media (max-width: 370px) {\r\n    .comic-thumbnails-header { flex-wrap: wrap; }\r\n    .comic-thumbnails-heading { flex-basis: 100%; }\r\n}\r\n\r\n/* The dialog retains keyboard focus and the same on-demand cards in either layout. */\r\n#comic-reader-overlay.thumbnails-open:has(.is-film),\r\n.comic-thumbnails-panel.is-film, .is-film .comic-thumbnails-grid,\r\n.is-film .comic-thumbnail { touch-action: pan-x; }\r\n.comic-thumbnails-panel.is-film { align-items: flex-end; }\r\n.comic-thumbnails-panel.is-film::backdrop { background: linear-gradient(transparent 45%, #0c091b61); }\r\n.is-film .comic-thumbnails-dialog { width: min(900px, 100%); padding: 8px 14px 12px; max-height: 100%; }\r\n.is-film .comic-thumbnails-grid {\r\n    grid-template-columns: none;\r\n    grid-auto-flow: column;\r\n    grid-auto-columns: 96px;\r\n    gap: 8px;\r\n    overflow-x: auto;\r\n    overflow-y: hidden;\r\n    scrollbar-gutter: auto;\r\n    scrollbar-width: thin;\r\n    scrollbar-color: var(--border-strong) transparent;\r\n    padding-bottom: 8px;\r\n}\r\n.is-film .comic-thumbnail { padding: 3px; gap: 1px; }\r\n.is-film .comic-thumbnail-preview { height: clamp(60px, 14dvh, 108px); }\r\n#comic-reader-overlay .comic-thumbnail-preview img { cursor: inherit; box-shadow: none; }\r\n\r\n.comic-page-input {\r\n    box-sizing: border-box;\r\n    width: 54px;\r\n    height: 40px;\r\n    padding: 0 3px;\r\n    color: var(--text-primary);\r\n    background: var(--bg-deepest);\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-md);\r\n    font: 16px/1 var(--font);\r\n    text-align: center;\r\n}\r\n.comic-page-input:focus { outline: 2px solid var(--acc); }\r\n\r\n.comic-btn {\r\n    box-sizing: border-box;\r\n    display: inline-flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    gap: 6px;\r\n    min-width: 44px;\r\n    min-height: 44px;\r\n    padding: 0 12px;\r\n    cursor: pointer;\r\n    background: transparent;\r\n    color: var(--text-primary);\r\n    border: none;\r\n    border-radius: 12px;\r\n    font: 500 14px/1.3 var(--font);\r\n    white-space: nowrap;\r\n    transition: background .15s, color .15s;\r\n}\r\n.comic-controls .comic-btn, .comic-settings-controls .comic-btn {\r\n    width: 44px;\r\n    padding: 0;\r\n}\r\n.comic-controls .bpr-icon, .comic-settings-controls .bpr-icon, .comic-selection-action .bpr-icon {\r\n    width: 20px;\r\n    height: 20px;\r\n}\r\n.comic-reader-row:first-child \u003e .comic-btn:is(:first-child, :last-child) { color: var(--acc); }\r\n.comic-reader-exit .bpr-icon { color: #ff92b2; }\r\n#comic-reader-overlay:is([data-bpr-theme=\"light\"], [data-bpr-theme=\"paper\"]) .comic-reader-exit .bpr-icon { color: #d53270; }\r\n@media (hover: hover) {\r\n    .comic-btn:enabled:hover, .comic-theme[aria-pressed=\"false\"]:hover { background: var(--tint); color: var(--acc); }\r\n}\r\n.comic-btn:disabled { opacity: .5; cursor: default; }\r\n.comic-btn.active { background: var(--tint); color: var(--acc); }\r\n.comic-btn:active { background: var(--border-subtle); }\r\n\r\n/* ===== Reader toast ===== */\r\n.comic-toast {\r\n    position: fixed;\r\n    left: 50%;\r\n    transform: translateX(-50%);\r\n    padding: 8px 16px;\r\n    border-radius: var(--radius-pill);\r\n    font-size: 13px;\r\n    font-weight: 500;\r\n    color: var(--text-primary);\r\n    z-index: 10004;\r\n    opacity: 0;\r\n    transition: opacity 0.2s;\r\n    pointer-events: none;\r\n    background: var(--bg-overlay);\r\n    border: 1px solid var(--border-subtle);\r\n    box-shadow: var(--shadow-card);\r\n    top: 18px;\r\n}\r\n\r\n.comic-toast.is-visible { opacity: 1; }\r\n\r\n.comic-toast.is-error { color: white; background: rgba(180, 40, 40, 0.94); }\r\n\r\n/* ===== Reader images ===== */\r\n#comic-reader-overlay img {\r\n    cursor: grab;\r\n    display: block;\r\n    max-width: none;\r\n    max-height: none;\r\n    object-fit: contain;\r\n    box-shadow: 0 0 18px #100f191a;\r\n    touch-action: none;\r\n    user-select: none;\r\n    -webkit-user-drag: none;\r\n    flex-shrink: 0;\r\n}\r\n\r\n/* Screenshot chrome stays outside the exported canvas. */\r\n.comic-selection-overlay {\r\n    position: fixed;\r\n    inset: 0;\r\n    z-index: 10003;\r\n    display: none;\r\n    overflow: hidden;\r\n    cursor: crosshair;\r\n    touch-action: none;\r\n    isolation: isolate;\r\n}\r\n.comic-selection-overlay:not(:has(.has-valid-selection)) { background: #08071226; }\r\n.comic-selection-hint, .comic-selection-toolbar {\r\n    position: absolute;\r\n    box-sizing: border-box;\r\n    display: flex;\r\n    background: var(--bg-elevated);\r\n    color: var(--text-primary);\r\n    border: 1px solid var(--border-subtle);\r\n    border-radius: var(--radius-lg);\r\n    box-shadow: var(--shadow-heavy);\r\n    z-index: 4;\r\n}\r\n.comic-selection-hint {\r\n    bottom: max(18px, env(safe-area-inset-bottom));\r\n    left: 50%;\r\n    transform: translateX(-50%);\r\n    width: max-content;\r\n    max-width: calc(100% - 24px);\r\n    align-items: center;\r\n    flex-wrap: wrap;\r\n    justify-content: center;\r\n    gap: 6px 10px;\r\n    padding: 12px 18px;\r\n    font: 500 13px/1.5 var(--font);\r\n    text-align: center;\r\n    pointer-events: none;\r\n}\r\n.comic-selection-hint .bpr-icon, .comic-selection-size { color: var(--acc); }\r\n.comic-selection-size {\r\n    font-weight: 600;\r\n    font-variant-numeric: tabular-nums;\r\n    padding-right: 10px;\r\n    border-right: 1px solid var(--border-strong);\r\n}\r\n.comic-selection-size:empty { display: none; }\r\n.comic-selection-hint.is-error [role=\"status\"] { color: var(--error); }\r\n.comic-selection-toolbar {\r\n    top: max(16px, env(safe-area-inset-top));\r\n    right: max(16px, env(safe-area-inset-right));\r\n    flex-direction: column;\r\n    max-height: calc(100dvh - 32px);\r\n    overflow-y: auto;\r\n    padding: 6px;\r\n    gap: 4px;\r\n    cursor: default;\r\n}\r\n.comic-selection-action {\r\n    box-sizing: border-box;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    width: 44px;\r\n    min-height: 44px;\r\n    flex-shrink: 0;\r\n    padding: 0;\r\n    border: none;\r\n    border-radius: var(--radius-md);\r\n    color: var(--text-primary);\r\n    background: transparent;\r\n    font: 500 14px/1.3 var(--font);\r\n    cursor: pointer;\r\n}\r\n.comic-selection-copy:enabled { background: var(--acc); color: var(--acc-ink); font-weight: 600; }\r\n.comic-selection-download:enabled { background: var(--tint); color: var(--acc); }\r\n.comic-selection-action:disabled { color: var(--text-muted); opacity: .68; cursor: not-allowed; }\r\n.comic-selection-action:enabled:hover { box-shadow: inset 0 0 0 1px var(--acc); }\r\n.comic-selection-toolbar[aria-busy=\"true\"] { cursor: progress; }\r\n.comic-selection-overlay.is-dragging .comic-selection-toolbar { opacity: .2; pointer-events: none; }\r\n.comic-selection-box {\r\n    position: absolute;\r\n    box-sizing: border-box;\r\n    z-index: 1;\r\n    display: none;\r\n    outline: 2px solid var(--acc);\r\n    cursor: move;\r\n    pointer-events: auto;\r\n}\r\n.comic-selection-box.has-valid-selection { box-shadow: 0 0 0 100vmax #08071399; }\r\n/* Rule of thirds while dragging, unobstructed preview on release. */\r\n.is-dragging .comic-selection-box.has-valid-selection::before {\r\n    content: \"\";\r\n    position: absolute;\r\n    inset: 0;\r\n    pointer-events: none;\r\n    background:\r\n        linear-gradient(to right, transparent calc(100% - 1px), #ffffff85 0) 0 0 / 33.333% 100%,\r\n        linear-gradient(to bottom, transparent calc(100% - 1px), #ffffff85 0) 0 0 / 100% 33.333%;\r\n}\r\n@media (max-width: 520px), (max-height: 420px) {\r\n    .comic-selection-toolbar { top: max(8px, env(safe-area-inset-top)); right: max(8px, env(safe-area-inset-right)); padding: 4px; gap: 2px; }\r\n    .comic-selection-hint { bottom: max(10px, env(safe-area-inset-bottom)); font-size: 12px; padding: 10px 12px; }\r\n}\r\n@media (max-height: 284px) {\r\n    .comic-selection-hint { left: 8px; transform: none; max-width: calc(100% - 112px); }\r\n}\r\n\r\n.comic-sel-handle {\r\n    position: absolute;\r\n    width: 28px;\r\n    height: 28px;\r\n    pointer-events: auto;\r\n    display: none;\r\n    z-index: 2;\r\n    transform: translate(-50%,-50%);\r\n    touch-action: none;\r\n}\r\n.comic-selection-box.has-valid-selection .comic-sel-handle { display: block; }\r\n\r\n.comic-sel-handle::after {\r\n    content: \"\";\r\n    position: absolute;\r\n    left: 50%;\r\n    top: 50%;\r\n    box-sizing: border-box;\r\n    width: 13px;\r\n    height: 13px;\r\n    background: var(--acc);\r\n    border: 2px solid #fff;\r\n    border-radius: 50%;\r\n    box-shadow: 0 1px 4px rgba(0,0,0,0.4);\r\n    transform: translate(-50%,-50%);\r\n}\r\n\r\n.comic-sel-handle:is([data-dir=\"n\"], [data-dir=\"s\"])::after { width: 24px; height: 8px; border-radius: 5px; }\r\n.comic-sel-handle:is([data-dir=\"e\"], [data-dir=\"w\"])::after { height: 24px; width: 8px; border-radius: 5px; }\r\n\r\n.comic-sel-handle[data-dir=\"n\"],\r\n.comic-sel-handle[data-dir=\"s\"] {\r\n    width: max(28px, calc(100% - 40px));\r\n}\r\n\r\n.comic-sel-handle[data-dir=\"e\"],\r\n.comic-sel-handle[data-dir=\"w\"] {\r\n    height: max(28px, calc(100% - 40px));\r\n}\r\n\r\n.comic-sel-handle[data-dir=\"nw\"],\r\n.comic-sel-handle[data-dir=\"ne\"],\r\n.comic-sel-handle[data-dir=\"se\"],\r\n.comic-sel-handle[data-dir=\"sw\"] {\r\n    width: 34px;\r\n    height: 34px;\r\n    z-index: 3;\r\n}\r\n\r\n@media (hover: none), (pointer: coarse) {\r\n    .comic-sel-handle { width: 36px; height: 36px; }\r\n    .comic-sel-handle[data-dir=\"n\"], .comic-sel-handle[data-dir=\"s\"] {\r\n        width: max(36px, calc(100% - 48px));\r\n    }\r\n    .comic-sel-handle[data-dir=\"e\"], .comic-sel-handle[data-dir=\"w\"] {\r\n        height: max(36px, calc(100% - 48px));\r\n    }\r\n    .comic-sel-handle[data-dir=\"nw\"], .comic-sel-handle[data-dir=\"ne\"],\r\n    .comic-sel-handle[data-dir=\"se\"], .comic-sel-handle[data-dir=\"sw\"] {\r\n        width: 44px;\r\n        height: 44px;\r\n    }\r\n}\r\n\r\n@media (max-width: 799px) {\r\n    .comic-article-title { display: none; }\r\n    .comic-controls { bottom: max(8px, env(safe-area-inset-bottom)); }\r\n    .comic-settings-controls { top: max(8px, env(safe-area-inset-top)); }\r\n    .comic-controls, .comic-settings-controls { right: max(8px, env(safe-area-inset-right)); }\r\n}\r\n@media (max-width: 400px) {\r\n    .comic-controls { padding: 4px; }\r\n    .comic-reader-row + .comic-reader-row::before { margin: 0 4px; }\r\n}\r\n@media (max-width: 346px) {\r\n    .comic-controls { flex-direction: column; }\r\n    .comic-reader-row + .comic-reader-row { width: 100%; border-top: 1px solid var(--border-subtle); }\r\n    .comic-reader-row + .comic-reader-row::before { display: none; }\r\n    .comic-reader-row + .comic-reader-row button { flex: 1; }\r\n}\r\n@media (max-width: 370px) {\r\n    .comic-btn { padding-inline: 5px; font-size: 13px; }\r\n    .comic-thumbnails-header { gap: 4px; }\r\n    .comic-thumbnails-dialog { padding: 12px; }\r\n}\r\n@media (max-height: 320px) {\r\n    .comic-settings-controls {\r\n        max-height: calc(100dvh - max(16px, env(safe-area-inset-top)) - max(16px, env(safe-area-inset-bottom)) - 64px);\r\n        overflow-y: auto;\r\n    }\r\n}\r\n@media (max-height: 320px) and (max-width: 346px) {\r\n    .comic-settings-controls { max-height: calc(100dvh - 132px); }\r\n}\r\n\r\n@media (prefers-reduced-motion: reduce) {\r\n    #comic-reader-overlay :is(.comic-controls, .comic-settings-controls, .comic-article-title, .comic-btn),\r\n    .comic-entry-btn, #bilibili-fav-float-btn, .bilibili-fav-item { transition: none; }\r\n}\r\n\r\n#comic-reader-overlay.reader-compact .comic-toast {\r\n    top: 12px;\r\n    max-width: calc(100vw - 24px);\r\n}\r\n\n/* ===== content-responsive.css ===== */\n@media (hover: none), (pointer: coarse) {\r\n    #bilibili-fav-float-btn.bilibili-fav-touch {\r\n        bottom: max(76px, env(safe-area-inset-bottom));\r\n        right: max(16px, env(safe-area-inset-right));\r\n        width: 54px;\r\n        height: 54px;\r\n        font-size: 24px;\r\n        opacity: 1 !important;\r\n        visibility: visible !important;\r\n    }\r\n\r\n    #bilibili-fav-panel,\r\n    #bilibili-toolbox-settings-panel {\r\n        right: max(12px, env(safe-area-inset-right));\r\n        bottom: max(140px, calc(env(safe-area-inset-bottom) + 84px));\r\n        max-width: calc(100vw - 24px);\r\n        max-height: min(calc(100dvh - 152px), 560px);\r\n    }\r\n\r\n    .bilibili-fav-header {\r\n        gap: 4px;\r\n        padding: 8px;\r\n    }\r\n\r\n    .bilibili-fav-header-actions {\r\n        gap: 4px;\r\n        flex-shrink: 0;\r\n    }\r\n    .bilibili-fav-manage, .bilibili-fav-add-btn, .bilibili-fav-control-btn {\r\n        min-width: 44px;\r\n        min-height: 44px;\r\n        padding-inline: 7px;\r\n    }\r\n\r\n    .bilibili-fav-control-btn {\r\n        display: inline-flex;\r\n        align-items: center;\r\n        justify-content: center;\r\n    }\r\n\r\n    .bilibili-toolbox-export-btn,\r\n    .bilibili-toolbox-import-btn {\r\n        min-height: 44px;\r\n    }\r\n\r\n    .bilibili-fav-content {\r\n        max-height: min(52vh, 420px);\r\n    }\r\n\r\n    .bilibili-fav-item-link {\r\n        touch-action: manipulation;\r\n    }\r\n}\r\n\r\n/* Leave 20px between the two 50px launchers, including the bottom safe area. */\r\nbody:has(\u003e .comic-entry-btn) \u003e #bilibili-fav-float-btn {\r\n    bottom: calc(max(16px, env(safe-area-inset-bottom)) + 70px);\r\n}\r\n@media (min-height: 561px) {\r\n    body:has(\u003e .comic-entry-btn) \u003e :is(#bilibili-fav-panel, #bilibili-toolbox-settings-panel) {\r\n        --panel-bottom: calc(max(16px, env(safe-area-inset-bottom)) + 134px);\r\n        bottom: var(--panel-bottom);\r\n        max-height: min(calc(100dvh - var(--panel-bottom) - 12px), 560px);\r\n    }\r\n}\r\n@media (max-height: 560px) {\r\n    #bilibili-fav-panel, #bilibili-toolbox-settings-panel {\r\n        bottom: max(10px, env(safe-area-inset-bottom));\r\n        right: calc(84px + env(safe-area-inset-right));\r\n        max-height: calc(100dvh - 20px - env(safe-area-inset-bottom) - env(safe-area-inset-top));\r\n        max-width: calc(100vw - 96px - env(safe-area-inset-right) - env(safe-area-inset-left));\r\n    }\r\n    .bilibili-toolbox-control-actions { padding: 8px 12px; }\r\n    .bilibili-toolbox-control-content { padding: 10px 12px; }\r\n    .bilibili-fav-content { max-height: none; }\r\n    .bilibili-fav-header-actions { flex-wrap: wrap; max-width: 100%; }\r\n    .bilibili-fav-undo { bottom: auto; top: 10px; }\r\n    body:has(.bilibili-fav-undo) #bilibili-fav-panel {\r\n        max-height: calc(100dvh - 80px - env(safe-area-inset-bottom));\r\n    }\r\n}\r\n\r\n@media (max-height: 560px) and (min-width: 568px) {\r\n    #bilibili-toolbox-settings-panel { width: 544px; }\r\n    .bilibili-toolbox-control-content {\r\n        display: grid;\r\n        grid-template-columns: repeat(2, minmax(0, 1fr));\r\n    }\r\n    .bilibili-toolbox-control-section { min-width: 0; }\r\n    .bilibili-toolbox-keyword-input { min-width: 0; }\r\n}\r\n\n";
    function injectStyle() {
        if (document.getElementById('bilibili-toolbox-userscript-style')) return;
        const style = document.createElement('style');
        style.id = 'bilibili-toolbox-userscript-style';
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }
    if (document.documentElement) injectStyle();
    else document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
})();
// ===== shared.js =====
// Bilibili Toolbox - shared utilities
(function() {
    'use strict';

    const SHARED_STORAGE_KEY = 'bilibiliToolboxSharedData.v1';
    const USER_TYPE = 'user';
    const OPUS_TYPE = 'opus';
    const READLIST_TYPE = 'readlist';
    const FAVORITE_COLUMN_OPTIONS = Object.freeze([2, 3, 4, 5]);
    const DEFAULT_FAVORITE_COLUMNS = 2;
    const FALLBACK_IMAGE = 'https://www.bilibili.com/favicon.ico';
    const BILIBILI_SPACE_URL = 'https://space.bilibili.com/';
    const BILIBILI_READLIST_URL = 'https://www.bilibili.com/read/readlist/rl';
    const TOOLBOX_SETTINGS = Object.freeze({
        hideForwardDynamics: 'hideForwardDynamics',
        readerPreferences: 'readerPreferences',
        favoriteColumns: 'favoriteColumns'
    });
    const DEFAULT_SETTINGS = Object.freeze({
        hideForwardDynamics: false,
        favoriteColumns: DEFAULT_FAVORITE_COLUMNS,
        readerPreferences: {}
    });
    const UID_URL_PATTERNS = [
        [/space\.bilibili\.com\/(\d+)/, () => true],
        [/t\.bilibili\.com\/(\d+)/, uid => uid.length > 6]
    ];

    function normalizeObject(value) {
        return value && typeof value === 'object' ? value : {};
    }

    function createDefaultData() {
        return {
            favorites: [],
            settings: createDefaultSettings()
        };
    }

    function createDefaultSettings() {
        return {
            hideForwardDynamics: DEFAULT_SETTINGS.hideForwardDynamics,
            favoriteColumns: DEFAULT_SETTINGS.favoriteColumns,
            readerPreferences: { ...DEFAULT_SETTINGS.readerPreferences }
        };
    }

    function normalizeFavoriteId(value) {
        return typeof value === 'string' && /^\d+$/.test(value) ? value : '';
    }

    function normalizeFavorite(item) {
        const identity = getFavoriteIdentity(item);
        if (!identity) return null;

        if (identity.type === READLIST_TYPE) {
            return {
                type: READLIST_TYPE,
                id: identity.id,
                title: typeof item.title === 'string' ? item.title : '',
                cover: typeof item.cover === 'string' ? item.cover : ''
            };
        }

        return {
            type: identity.type,
            uid: identity.id,
            uname: typeof item.uname === 'string' ? item.uname : '',
            face: typeof item.face === 'string' ? item.face : ''
        };
    }

    function normalizeFavoriteList(favorites) {
        return Array.isArray(favorites)
            ? favorites.map(normalizeFavorite).filter(Boolean)
            : [];
    }

    function normalizeToolboxData(data) {
        const next = normalizeObject(data);
        return {
            favorites: normalizeFavoriteList(next.favorites),
            settings: normalizeSettings(next.settings)
        };
    }

    function normalizeFavoriteColumns(value) {
        const columns = Number(value);
        return FAVORITE_COLUMN_OPTIONS.includes(columns) ? columns : DEFAULT_FAVORITE_COLUMNS;
    }

    function normalizeSettings(settings) {
        const input = normalizeObject(settings);
        return {
            hideForwardDynamics: typeof input.hideForwardDynamics === 'boolean'
                ? input.hideForwardDynamics
                : DEFAULT_SETTINGS.hideForwardDynamics,
            favoriteColumns: normalizeFavoriteColumns(input.favoriteColumns),
            readerPreferences: normalizeObject(input.readerPreferences)
        };
    }

    function getSettingValue(data, key, fallback = false) {
        const settings = normalizeSettings(normalizeObject(data).settings);
        return Object.prototype.hasOwnProperty.call(settings, key)
            ? settings[key]
            : fallback;
    }

    function isReadlistFavorite(item) {
        return item?.type === READLIST_TYPE;
    }

    function isOpusFavorite(item) {
        return item?.type === OPUS_TYPE;
    }

    function getFavoriteIdentity(item) {
        if (!item || typeof item !== 'object') return null;
        if (item.type !== USER_TYPE && item.type !== OPUS_TYPE && item.type !== READLIST_TYPE) return null;
        const type = item.type;
        const id = normalizeFavoriteId(type === READLIST_TYPE ? item.id : item.uid);
        return id ? { type, id } : null;
    }

    function getFavoriteKey(item) {
        const identity = getFavoriteIdentity(item);
        return identity ? `${identity.type}:${identity.id}` : '';
    }

    function getFavoriteName(item) {
        return isReadlistFavorite(item)
            ? (item?.title || '\u4e13\u680f')
            : (item?.uname || '\u7528\u6237');
    }

    function getFavoriteImage(item) {
        return isReadlistFavorite(item)
            ? (item?.cover || FALLBACK_IMAGE)
            : (item?.face || FALLBACK_IMAGE);
    }

    function getFavoriteLink(item) {
        const identity = getFavoriteIdentity(item);
        if (!identity) return '#';
        if (identity.type === READLIST_TYPE) return `${BILIBILI_READLIST_URL}${identity.id}`;
        if (identity.type === OPUS_TYPE) return `${BILIBILI_SPACE_URL}${identity.id}/upload/opus`;
        return `${BILIBILI_SPACE_URL}${identity.id}/dynamic`;
    }

    function escapeHtml(str) {
        if (typeof str !== 'string') return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function extractUidFromUrl(url) {
        if (typeof url !== 'string') return null;
        for (const [pattern, isValid] of UID_URL_PATTERNS) {
            const match = url.match(pattern);
            if (match && isValid(match[1])) return match[1];
        }
        return null;
    }

    function isTouchLikeDevice() {
        const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
        const noHover = window.matchMedia?.('(hover: none)').matches;
        const nav = window.navigator || {};
        return Boolean(coarsePointer || noHover || nav.maxTouchPoints > 0);
    }

    const $ = (selector, fallback = '') => document.querySelector(selector)?.textContent.trim() || fallback;
    const $src = (selector) => document.querySelector(selector)?.src || '';

    const Toolbox = {};
    const EMPTY_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    Toolbox.releaseImage = image => {
        image.onload = image.onerror = null;
        image.remove?.();
        // Drop the original request/decoded frame without leaving a broken
        // image. Chromium can retain broken-image placeholder layout listeners.
        image.src = EMPTY_IMAGE;
    };
    function createEventBag() {
        const cleanupFns = [];
        return {
            on(target, type, handler, options) {
                target.addEventListener(type, handler, options);
                cleanupFns.push(() => target.removeEventListener(type, handler, options));
                return handler;
            },
            timer(timerId, clearFn = clearTimeout) {
                if (timerId) cleanupFns.push(() => clearFn(timerId));
                return timerId;
            },
            add(cleanup) {
                if (typeof cleanup === 'function') cleanupFns.push(cleanup);
                return cleanup;
            },
            cleanup() {
                while (cleanupFns.length) {
                    const cleanup = cleanupFns.pop();
                    try { cleanup(); } catch (_) {}
                }
            }
        };
    }

    window.BilibiliToolbox = Toolbox;
    Toolbox.settings = TOOLBOX_SETTINGS;
    // Static paths only. Keep article titles and other page data out of icon markup.
    const iconPaths = {
        book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M6 9l2 .4M18 9l-2 .4',
        star: 'M12 2l3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1Z',
        exit: 'M18 6 6 18M6 6l12 12',
        settings: 'M10.3 2h3.4l.6 2.4 1.5.6 2.2-1.2 2.2 2.2L19 8.2l.6 1.5 2.4.6v3.4l-2.4.6-.6 1.5 1.2 2.2-2.2 2.2-2.2-1.2-1.5.6-.6 2.4h-3.4l-.6-2.4-1.5-.6L6 20.2 3.8 18 5 15.8l-.6-1.5-2.4-.6v-3.4l2.4-.6L5 8.2 3.8 6 6 3.8 8.2 5l1.5-.6ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
        grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
        film: 'M2 5h20v14H2zM7 5v14M17 5v14M2 10h5m10 0h5M2 14h5m10 0h5',
        expand: 'M3 9V4h6m6 0h6v5m0 6v5h-6m-6 0H3v-5',
        collapse: 'M9 4v5H3m18 0h-6V4M3 15h6v5m6 0v-5h6',
        rotate: 'M20 4v6h-6m6 0a8 8 0 1 0-1 7',
        reset: 'M8 3H6a3 3 0 0 0-3 3v2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
        capture: 'M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 1 8 0 4 4 0 1 1-8 0',
        crop: 'M6 3v15h15M3 6h15v15',
        copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
        download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
        left: 'M11 5l-7 7 7 7M4 12h16',
        right: 'M13 5l7 7-7 7M20 12H4',
        back: 'M15 6l-6 6 6 6',
        forward: 'M9 6l6 6-6 6'
    };
    Toolbox.icon = name => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('class', 'bpr-icon');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', iconPaths[name]);
        svg.appendChild(path);
        return svg;
    };
    Toolbox.createEventBag = createEventBag;
    Toolbox.attachMethods = (target, methods) => {
        Object.entries(methods).forEach(([name, method]) => {
            target[name] = method.bind(target);
        });
        return target;
    };

    // Expose API for extension scripts.
    window.Shared = {
        SHARED_STORAGE_KEY,
        USER_TYPE,
        OPUS_TYPE,
        READLIST_TYPE,
        FAVORITE_COLUMN_OPTIONS,
        DEFAULT_FAVORITE_COLUMNS,
        FALLBACK_IMAGE,
        TOOLBOX_SETTINGS,
        DEFAULT_SETTINGS,
        createDefaultData,
        createDefaultSettings,
        normalizeFavorite,
        normalizeFavoriteList,
        normalizeToolboxData,
        normalizeFavoriteColumns,
        normalizeSettings,
        getSettingValue,
        isReadlistFavorite,
        isOpusFavorite,
        getFavoriteKey,
        getFavoriteName,
        getFavoriteImage,
        getFavoriteLink,
        escapeHtml,
        extractUidFromUrl,
        isTouchLikeDevice,
        $,
        $src
    };
})();

// ===== storage-service.js =====
// Bilibili Toolbox - shared storage service
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const Shared = window.Shared;
    const settingKeys = Object.values(Shared.TOOLBOX_SETTINGS);

    let cache = snapshot(Shared.createDefaultData());
    let lastPublished = cache;
    let initialized = false;
    const changeListeners = new Set();
    let mutationQueue = Promise.resolve();

    function enqueueMutation(operation) {
        const result = mutationQueue.then(operation);
        mutationQueue = result.catch(() => {});
        return result;
    }

    function snapshot(value) {
        const data = Shared.normalizeToolboxData(value);
        return {
            data,
            favorites: JSON.stringify(data.favorites),
            settings: { ...data.settings, readerPreferences: JSON.stringify(data.settings.readerPreferences) }
        };
    }

    async function read() {
        const before = lastPublished;
        const result = await chrome.storage.local.get([Shared.SHARED_STORAGE_KEY]);
        if (lastPublished === before) cache = snapshot(result[Shared.SHARED_STORAGE_KEY]);
        return cache.data;
    }

    async function persist(data) {
        const next = snapshot(data);
        if (next.favorites === cache.favorites &&
            settingKeys.every(key => next.settings[key] === cache.settings[key])) return cache.data;
        const before = lastPublished;
        await chrome.storage.local.set({ [Shared.SHARED_STORAGE_KEY]: next.data });
        // onChanged may already have delivered this value while set was pending.
        if (lastPublished === before) publish(next);
        return cache.data;
    }

    function write(data) {
        return update(() => data);
    }

    function publish(next) {
        const favoritesChanged = lastPublished.favorites !== next.favorites;
        const changedSettings = new Set(settingKeys.filter(key => lastPublished.settings[key] !== next.settings[key]));
        cache = next;
        if (favoritesChanged || changedSettings.size) {
            lastPublished = next;
            changeListeners.forEach(listener => listener(next.data, { favoritesChanged, changedSettings }));
        }
    }

    function update(mutator) {
        return enqueueMutation(async () => {
            const current = await read();
            const next = typeof mutator === 'function' ? await mutator(current) : mutator;
            return persist(next);
        });
    }

    async function setSetting(key, value) {
        return update(current => ({
            ...current,
            settings: { ...current.settings, [key]: value }
        }));
    }

    function getSetting(key, fallback = false) {
        return Object.prototype.hasOwnProperty.call(cache.data.settings, key)
            ? cache.data.settings[key]
            : fallback;
    }

    function onChanged(listener) {
        changeListeners.add(listener);
        return () => changeListeners.delete(listener);
    }

    function handleExtensionStorageChange(changes, areaName) {
        const change = changes[Shared.SHARED_STORAGE_KEY];
        if (areaName === 'local' && change) publish(snapshot(change.newValue));
    }

    async function init() {
        if (!initialized) {
            chrome.storage.onChanged.addListener(handleExtensionStorageChange);
            initialized = true;
        }

        const data = await read();
        lastPublished = cache;
        return data;
    }

    function destroy() {
        if (initialized) chrome.storage.onChanged.removeListener(handleExtensionStorageChange);
        initialized = false;
        changeListeners.clear();
    }

    function parseFavoriteBlockContent(content) {
        if (typeof content !== 'string') return null;

        const parts = content.match(/^\s*<([^<>]*)>\s*<([^<>]*)>\s*<([^<>]*)>\s*$/);
        if (!parts) return null;

        const [, keyRaw, nameRaw, imageRaw] = parts;
        const key = keyRaw.trim();
        const name = nameRaw.replace(/\s+/g, ' ').trim();
        const image = imageRaw.replace(/\s+/g, '').trim();
        const match = key.match(/^(user|opus|readlist):(\d+)$/);
        if (!match) return null;
        if (!name || !image) return null;

        const type = match[1].toLowerCase();
        const isReadlist = type === window.Shared.READLIST_TYPE;
        return {
            type: isReadlist ? window.Shared.READLIST_TYPE : type,
            [isReadlist ? 'id' : 'uid']: match[2],
            [isReadlist ? 'title' : 'uname']: name,
            [isReadlist ? 'cover' : 'face']: image
        };
    }

    function parseFavoriteText(text) {
        const favorites = [];
        const pattern = /\[([\s\S]*?)\]/g;
        let match;

        while ((match = pattern.exec(text)) !== null) {
            const favorite = parseFavoriteBlockContent(match[1]);
            if (favorite) favorites.push(favorite);
        }

        return favorites;
    }

    function normalizeImportedFavorites(data) {
        if (typeof data === 'string') {
            return window.Shared.normalizeFavoriteList(parseFavoriteText(data));
        }

        return window.Shared.normalizeFavoriteList(data);
    }

    function mergeFavorites(existing, imported) {
        const result = [...existing];
        const indexes = new Map(result.map((item, index) => [window.Shared.getFavoriteKey(item), index]));
        let added = 0;
        let updated = 0;

        imported.forEach(item => {
            const key = window.Shared.getFavoriteKey(item);
            if (!key) return;
            const index = indexes.get(key);
            if (index !== undefined) {
                const merged = { ...result[index], ...item };
                if (JSON.stringify(merged) !== JSON.stringify(result[index])) {
                    result[index] = merged;
                    updated += 1;
                }
                return;
            }
            indexes.set(key, result.length);
            result.push(item);
            added += 1;
        });

        return { result, added, updated, skipped: imported.length - added - updated };
    }

    async function addFavorite(item) {
        const current = await read();
        const normalized = window.Shared.normalizeFavorite(item);
        const key = window.Shared.getFavoriteKey(normalized);
        if (!key) return { data: current, added: false, reason: 'invalid' };
        if (current.favorites.some(existing => window.Shared.getFavoriteKey(existing) === key)) {
            return { data: current, added: false, reason: 'duplicate' };
        }

        const data = await persist({ ...current, favorites: [...current.favorites, normalized] });
        return { data, added: true, key };
    }

    async function removeFavorite(favoriteKey) {
        const current = await read();
        const index = current.favorites.findIndex(item => Shared.getFavoriteKey(item) === favoriteKey);
        if (index < 0) return { data: current, removed: false };
        const favorites = current.favorites.filter(item => window.Shared.getFavoriteKey(item) !== favoriteKey);
        const data = await persist({ ...current, favorites });
        return { data, removed: true, undo: { item: current.favorites[index], index } };
    }

    function restoreFavorite({ item, index }) {
        return update(current => {
            const key = Shared.getFavoriteKey(item);
            if (!key || current.favorites.some(entry => Shared.getFavoriteKey(entry) === key)) return current;
            const favorites = [...current.favorites];
            favorites.splice(index, 0, item);
            return { ...current, favorites };
        });
    }

    async function importFavorites(imported) {
        const current = await read();
        const normalized = normalizeImportedFavorites(imported);
        const merged = mergeFavorites(current.favorites, normalized);
        const data = merged.added || merged.updated
            ? await persist({ ...current, favorites: merged.result })
            : current;
        return { ...merged, data };
    }

    function cleanExportName(value) {
        return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    }

    function cleanExportImage(value) {
        return typeof value === 'string' ? value.replace(/\s+/g, '').trim() : '';
    }

    function createExportText(data = cache.data) {
        return window.Shared.normalizeToolboxData(data).favorites
            .map(item => {
                const key = window.Shared.getFavoriteKey(item);
                if (!key) return '';
                const name = cleanExportName(window.Shared.getFavoriteName(item));
                const image = cleanExportImage(window.Shared.getFavoriteImage(item));
                return name && image ? `[<${key}><${name}><${image}>]` : '';
            })
            .filter(Boolean)
            .join('\n');
    }

    const storageApi = {
        init,
        destroy,
        read,
        write,
        update,
        setSetting,
        getSetting,
        onChanged
    };

    Toolbox.storage = storageApi;
    Toolbox.favorites = {
        addFavorite: item => enqueueMutation(() => addFavorite(item)),
        removeFavorite: key => enqueueMutation(() => removeFavorite(key)),
        restoreFavorite,
        importFavorites: items => enqueueMutation(() => importFavorites(items)),
        normalizeImportedFavorites,
        createExportText
    };
})();

// ===== bilibili-dom-adapter.js =====
// Bilibili Toolbox - Bilibili DOM and URL adapter
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const COMIC_URL_PATTERNS = Object.freeze([
        'bilibili.com/read/',
        'bilibili.com/opus/',
        't.bilibili.com/'
    ]);
    const ARTICLE_URL_PATTERN = /^https?:\/\/(?:www\.|m\.)?bilibili\.com\/read\/(?:cv\d+|mobile|native)(?:[/?#]|$)/i;
    const SPACE_OPUS_URL_PATTERN = /^https?:\/\/space\.bilibili\.com\/(\d+)\/upload\/opus(?:[/?#]|$)/i;
    const SPACE_DYNAMIC_URL_PATTERN = /^https?:\/\/space\.bilibili\.com\/\d+\/dynamic(?:[/?#]|$)/i;
    const CONTENT_FILTER_SELECTOR = '.opus .content-filter';
    const OPUS_TAB_NODES = '.content-filter, .content-tab, .opus-body';
    const DYNAMIC_CARD_SELECTOR = '.bili-dyn-list__item, .bili-dyn-item, .bili-opus-view';
    const PRIMARY_IMAGE_SELECTOR = `
        .opus-module-content img,
        .article-content img,
        .bili-rich-text img,
        .opus-read-content img,
        .horizontal-scroll-album__pic__img img
    `;
    const FALLBACK_IMAGE_SELECTOR = `
        .horizontal-scroll-album__indicator__thumbnail img
    `;
    const ARTICLE_AUTHOR_LINK_SELECTORS = Object.freeze([
        '.article-author a[href*="space"]',
        '.article-info a[href*="space"]',
        '.author-info a[href*="space"]',
        '.up-info a[href*="space"]',
        '.opus-module-author a[href*="space"]',
        '[class*="author"] a[href*="space"]',
        '[class*="up"] a[href*="space"]',
        'a[href*="space.bilibili.com/"]',
        'a[href*="/space/"]'
    ]);
    const AUTHOR_SCOPE_SELECTOR = '.article-author, .article-info, .author-info, .up-info, [class*="author"], [class*="up"]';
    const USER_NAME_SELECTOR = '.user-name, .user-name-shadow, .name';
    const USER_FACE_SELECTOR = '.user-face img, .avatar img, [class*="face"] img';

    function queryAll(selector, root = document) {
        return Array.from(root?.querySelectorAll?.(selector) || []);
    }

    function query(selector, root = document) {
        return root?.querySelector?.(selector) || null;
    }

    function normalizeProtocolUrl(src) {
        if (!src || typeof src !== 'string') return '';
        if (src.startsWith('//')) return `https:${src}`;
        return src;
    }

    function isComicReaderPage(url = window.location.href) {
        return COMIC_URL_PATTERNS.some(pattern => url.includes(pattern));
    }

    function isArticlePage(url = window.location.href) {
        return ARTICLE_URL_PATTERN.test(url);
    }

    function isSpaceOpusUploadPage(url = window.location.href) {
        return SPACE_OPUS_URL_PATTERN.test(url);
    }

    function getSpaceOpusUid(url = window.location.href) {
        return url.match(SPACE_OPUS_URL_PATTERN)?.[1] || '';
    }

    function isSpaceDynamicPage(url = window.location.href) {
        return SPACE_DYNAMIC_URL_PATTERN.test(url);
    }

    function extractUidFromAuthorLink(link) {
        const href = link?.getAttribute?.('href') || link?.href || '';
        return href.match(/space\.bilibili\.com\/(\d+)/)?.[1]
            || href.match(/\/space\/(\d+)/)?.[1]
            || null;
    }

    function getArticleAuthorLink() {
        return ARTICLE_AUTHOR_LINK_SELECTORS
            .flatMap(selector => queryAll(selector))
            .find(link => extractUidFromAuthorLink(link)) || null;
    }

    function getSpaceOpusTabGroups() {
        return queryAll(CONTENT_FILTER_SELECTOR)
            .filter(filter => query('.opus-body', filter.closest('.opus')))
            .map(filter => queryAll('.content-tab', filter));
    }

    function isSpaceOpusTabTarget(target) {
        return Boolean(target?.closest?.(`${CONTENT_FILTER_SELECTOR} .content-tab`));
    }

    function isSpaceOpusTabMutation({ target, type, addedNodes, removedNodes }) {
        if (target.matches?.(OPUS_TAB_NODES)) return true;
        if (type !== 'childList') return false;
        const affectsTabs = node => node.matches?.(OPUS_TAB_NODES) || node.querySelector?.(OPUS_TAB_NODES);
        return [...addedNodes, ...removedNodes].some(affectsTabs);
    }

    function getDynamicCards() {
        return queryAll(DYNAMIC_CARD_SELECTOR);
    }

    function getPrimaryImages() {
        return queryAll(PRIMARY_IMAGE_SELECTOR);
    }

    function getFallbackImages() {
        return queryAll(FALLBACK_IMAGE_SELECTOR);
    }

    Toolbox.bilibiliDom = {
        COMIC_URL_PATTERNS,
        DYNAMIC_CARD_SELECTOR,
        AUTHOR_SCOPE_SELECTOR,
        USER_NAME_SELECTOR,
        USER_FACE_SELECTOR,
        query,
        queryAll,
        normalizeProtocolUrl,
        isComicReaderPage,
        isArticlePage,
        isSpaceOpusUploadPage,
        getSpaceOpusUid,
        isSpaceDynamicPage,
        extractUidFromAuthorLink,
        getArticleAuthorLink,
        getSpaceOpusTabGroups,
        isSpaceOpusTabTarget,
        isSpaceOpusTabMutation,
        getDynamicCards,
        getPrimaryImages,
        getFallbackImages
    };
})();

// ===== animations.js =====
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

// ===== comic-reader-images.js =====
// Bilibili Toolbox - comic reader image collection
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;
    const IMAGE_ATTRS = Object.freeze([
        'data-origin-src',
        'data-original',
        'data-original-src',
        'data-large-src',
        'data-url',
        'data-image',
        'data-src',
        'src'
    ]);
    const IMAGE_FILE_PATTERN = /\.(?:jpe?g|png|webp|gif|avif)(?:$|[?#])/i;

    function normalizeImageUrl(rawSrc, options = {}) {
        if (!rawSrc || typeof rawSrc !== 'string') return '';
        let src = rawSrc.trim().replace(/^["']|["']$/g, '');
        if (!src || src.includes('base64')) return '';
        src = bilibiliDom.normalizeProtocolUrl(src);
        if (src.startsWith('http:')) src = 'https:' + src.slice(5);
        if (!src.startsWith('http')) return '';

        // Bilibili image URLs often append resize/format directives after "@"
        // (for example @672w_378h_1c.webp). Removing them asks the CDN for the
        // original file instead of a thumbnail-sized derivative.
        if (!options.preserveBiliSuffix) src = src.replace(/@[^?#]*/, '');
        return src.startsWith('http') ? src : '';
    }

    function getImageIdentity(src) {
        const normalized = normalizeImageUrl(src);
        return normalized ? normalized.split(/[?#]/)[0].split('/').pop() : '';
    }

    function isLikelyImageUrl(src) {
        return IMAGE_FILE_PATTERN.test(src);
    }

    function isNoiseImageUrl(src) {
        // Inline credit avatars may have no avatar wrapper. Match the resource
        // path so original URLs and resized/AVIF variants are excluded alike.
        return /^https?:\/\/[^/]+\/bfs\/face\//i.test(src)
            || src.includes('emote')
            || src.includes('emoji')
            || src.includes('garb');
    }

    function getImageSource(img, options = {}) {
        for (const attr of IMAGE_ATTRS) {
            const value = img.getAttribute(attr);
            const src = normalizeImageUrl(value, options);
            if (src && isLikelyImageUrl(src)) return src;
        }
        return '';
    }

    function isNoiseImage(img, src) {
        return img.closest('.reply-item, .user-face, .avatar, .sub-reply-container, .v-popover')
            || img.classList.contains('emoji')
            || isNoiseImageUrl(src);
    }

    function collectDynamicImagesFromState(options = {}) {
        const modules = window.__INITIAL_STATE__?.detail?.modules;
        if (!Array.isArray(modules)) return [];

        return modules.flatMap(module => {
            const pics = module?.module_top?.display?.album?.pics;
            if (!Array.isArray(pics)) return [];
            return pics
                .map(pic => normalizeImageUrl(pic?.url || '', options))
                .filter(src => isLikelyImageUrl(src) && !isNoiseImageUrl(src));
        });
    }

    function collectDomImages(elements, options) {
        return elements.flatMap(element => {
            const src = getImageSource(element, options);
            return src && !isNoiseImage(element, src) ? [{ src, element }] : [];
        });
    }

    function collectImages(options = {}) {
        const stateImages = collectDynamicImagesFromState(options);
        let images = stateImages.length ? stateImages.map(src => ({ src }))
            : collectDomImages(bilibiliDom.getPrimaryImages(), options);
        // Only use the thumbnail strip when no full-page sources are available.
        if (!images.length) images = collectDomImages(bilibiliDom.getFallbackImages(), options);
        const seen = new Set();
        const unique = images.filter(({ src }) => {
            const fileName = getImageIdentity(src);
            if (!fileName || seen.has(fileName)) return false;
            seen.add(fileName);
            return true;
        });
        if (stateImages.length) return unique.map(({ src }) => src);
        return unique.map(({ src, element }) => ({ src, top: element.getBoundingClientRect().top }))
            .sort((a, b) => a.top - b.top).map(({ src }) => src);
    }

    Toolbox.comicImages = {
        normalizeImageUrl,
        IMAGE_ATTRS,
        getImageSource,
        collectDynamicImagesFromState,
        collectImages
    };
})();

// ===== reader-preferences.js =====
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
            sync: ['syncInterfaceTheme']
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
            choices: ['black', 'darkGray', 'lightGray', 'white', 'warm'], sync: ['syncBackgroundButton', 'applyReaderBackground']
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

// ===== reader-screenshot.js =====
// Bilibili Toolbox - reader screenshot helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const READER_BACKGROUND = '#0a0a0a';
    const MAX_OUTPUT_PIXELS = 16e6;

    function getOutputSize({ width, height }) {
        const scale = Math.min(window.devicePixelRatio || 1,
            Math.sqrt(MAX_OUTPUT_PIXELS / (width * height)), 8192 / Math.max(width, height));
        return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
    }

    function intersects(rect, image) {
        return rect.x < image.x + image.width && rect.x + rect.width > image.x &&
            rect.y < image.y + image.height && rect.y + rect.height > image.y;
    }

    async function loadExportImage(reader, src, task) {
        const signal = task.controller.signal;
        try {
            const response = await fetch(src, { signal });
            if (!response.ok) throw new Error('LOAD_FAILED');
            const blob = await response.blob();
            if (signal.aborted) return null;
            const url = URL.createObjectURL(blob);
            return await new Promise(resolve => {
                const image = new Image();
                let released = false;
                const release = () => {
                    if (released) return;
                    released = true;
                    Toolbox.releaseImage(image);
                    URL.revokeObjectURL(url);
                    signal.removeEventListener('abort', cancel);
                    task.cleanups.delete(release);
                };
                const cancel = () => { release(); resolve(null); };
                task.cleanups.add(release);
                signal.addEventListener('abort', cancel, { once: true });
                image.decoding = 'async';
                image.onload = async () => {
                    try { await image.decode?.(); } catch (_) {}
                    if (!released) resolve({ image, release });
                };
                image.onerror = cancel;
                image.src = url;
            });
        } catch (_) {
            if (signal.aborted) return null;
            const image = await reader.loadImage(src);
            return image && !signal.aborted ? { image, release() {} } : null;
        }
    }

    function getBounds(descriptors) {
        if (!descriptors.length) return null;
        const left = Math.min(...descriptors.map(item => item.x));
        const right = Math.max(...descriptors.map(item => item.x + item.width));
        const top = Math.min(...descriptors.map(item => item.y));
        const bottom = Math.max(...descriptors.map(item => item.y + item.height));
        return { x: left, y: top, width: right - left, height: bottom - top };
    }

    function drawImage(ctx, img, descriptor, selectionRect, rotation = 0, clarityFilter = 'none') {
        const x = descriptor.x - selectionRect.x;
        const y = descriptor.y - selectionRect.y;
        const swap = rotation === 90 || rotation === 270;
        const dw = swap ? descriptor.height : descriptor.width;
        const dh = swap ? descriptor.width : descriptor.height;

        ctx.save();
        ctx.filter = clarityFilter;
        ctx.translate(x + descriptor.width / 2, y + descriptor.height / 2);
        if (rotation) ctx.rotate(rotation * Math.PI / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
    }

    function canvasToBlob(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('EMPTY_BLOB')), 'image/png');
        });
    }

    function copyBlobToClipboard(blobPromise) {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
            throw new Error('CLIPBOARD_UNAVAILABLE');
        }
        // Start the write in the button's user gesture, while image decoding
        // and PNG encoding resolve the promised clipboard data.
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
    }

    function download(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        try {
            document.body.appendChild(link);
            link.click();
        } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    }

    function getFileName(currentIndex, count, now = new Date()) {
        const start = currentIndex + 1;
        const end = currentIndex + count;
        const range = count === 1 ? `${start}` : `${start}-${end}`;
        const stamp = now.toISOString().replace(/[:.]/g, '-');
        return `bilibili-reader-${range}-${stamp}.png`;
    }

    async function capture(reader, selectionRect, descriptors = reader.getVisibleImageDescriptors(), action = 'download') {
        if (!reader.isOpen || reader.screenshotTask) return false;
        if (descriptors.length === 0) {
            reader.showReaderMessage('\u5f53\u524d\u6ca1\u6709\u53ef\u622a\u56fe\u7684\u9875\u9762', true);
            return false;
        }

        const notify = (message, error = false) => {
            if (reader.isSelectingScreenshot) reader.setSelectionHint(message, error);
            else reader.showReaderMessage(message, error, 3000);
        };
        notify(action === 'copy' ? '正在复制…' : '正在生成 PNG…');

        const task = {
            controller: new AbortController(), cleanups: new Set(),
            cancel() {
                this.controller.abort();
                for (const release of this.cleanups) release();
            }
        };
        reader.screenshotTask = task;
        reader.updateSelectionActions?.();
        const signal = task.controller.signal;
        const rotation = reader.rotation;
        // Snapshot the selected clarity effect; colour/comfort filters stay display-only.
        let clarityFilter = 'none';
        const filename = getFileName(reader.currentIndex, reader.activePageCount);
        let renderError = null;
        try {
            clarityFilter = reader.snapshotClarityFilter?.(task) || reader.getReaderClarityFilterCss?.() || 'none';
            if (!selectionRect || !Number.isFinite(selectionRect.width) || !Number.isFinite(selectionRect.height)
                || selectionRect.width <= 0 || selectionRect.height <= 0) throw new Error('INVALID_BOUNDS');
            if (action !== 'copy' && action !== 'download') throw new Error('INVALID_ACTION');
            const blobPromise = (async () => {
                const images = descriptors.filter(image => intersects(selectionRect, image));
                if (!images.length) throw new Error('EMPTY_SELECTION');
                const outputCanvas = document.createElement('canvas');
                const releaseCanvas = () => {
                    outputCanvas.width = outputCanvas.height = 0;
                    task.cleanups.delete(releaseCanvas);
                };
                task.cleanups.add(releaseCanvas);
                Object.assign(outputCanvas, getOutputSize(selectionRect));

                const ctx = outputCanvas.getContext('2d');
                if (!ctx) throw new Error('CANVAS_CONTEXT_FAILED');
                ctx.scale(outputCanvas.width / selectionRect.width, outputCanvas.height / selectionRect.height);
                ctx.fillStyle = reader.getReaderBackgroundColor?.() || READER_BACKGROUND;
                ctx.fillRect(0, 0, selectionRect.width, selectionRect.height);

                // Export copies are decoded, drawn and released one at a time.
                for (const descriptor of images) {
                    const loaded = await loadExportImage(reader, descriptor.src, task);
                    if (signal.aborted) throw new Error('CANCELED');
                    if (!loaded) throw new Error('LOAD_FAILED');
                    try { drawImage(ctx, loaded.image, descriptor, selectionRect, rotation, clarityFilter); }
                    finally { loaded.release(); }
                }
                const blob = await canvasToBlob(outputCanvas);
                releaseCanvas();
                if (signal.aborted) throw new Error('CANCELED');
                return blob;
            })().catch(error => { renderError = error; throw error; });
            // Clipboard availability or permission can fail before the PNG is
            // ready; cancellation must not leave its promise unhandled.
            void blobPromise.catch(() => {});
            if (action === 'copy') {
                await copyBlobToClipboard(blobPromise);
            } else {
                const blob = await blobPromise;
                if (signal.aborted) return false;
                download(blob, filename);
            }
            if (signal.aborted) return false;
            notify(action === 'copy' ? '已复制到剪贴板' : '已开始下载 PNG');
            return true;
        } catch (_) {
            if (signal.aborted) return false;
            if (action === 'copy' && !renderError) {
                notify('无法复制，请检查剪贴板权限或点击下载', true);
            } else if (renderError?.message === 'EMPTY_SELECTION') {
                notify('选区没有覆盖图片，请重新框选', true);
            } else if (renderError?.name === 'SecurityError' || renderError?.message === 'EMPTY_BLOB') {
                notify('图片受跨域限制，无法合成截图', true);
            } else {
                notify('截图失败，请重试', true);
            }
            return false;
        } finally {
            task.cancel();
            if (reader.screenshotTask === task) reader.screenshotTask = null;
            reader.updateSelectionActions?.();
        }
    }

    Toolbox.readerScreenshot = {
        getOutputSize,
        intersects,
        getBounds,
        capture
    };
})();

// ===== reader-transform.js =====
// Bilibili Toolbox - reader transform and image sizing helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const MIN_SCALE = 0.5;
    const MAX_SCALE = 3;
    const DOUBLE_CLICK_SCALE = 2;
    const MAX_RENDER_SCALE = 2;
    const PAN_EDGE_ALLOWANCE = 72;

    function fitToViewport(sizes, viewport, gap) {
        if (!viewport?.width || !viewport.height || !sizes.length) return 1;
        const width = sizes.reduce((sum, size) => sum + size.width, 0);
        const height = Math.max(...sizes.map(size => size.height));
        const ratio = Math.min(Math.max(1, viewport.width - gap) / width, viewport.height / height);
        return width && height && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    }

    const methods = {
        setTransformTransition(value) {
            if (!this.el.imgContainer) return;
            Toolbox.animations?.cancel(this.el.imgContainer, true);
            this.el.imgContainer.style.transition = value;
        },

        animateTransform(duration = 180) {
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.setTransformTransition(`transform ${duration}ms ease-out`);
            this.transformTransitionTimer = setTimeout(() => {
                this.transformTransitionTimer = null;
                this.setTransformTransition('none');
            }, duration);
        },

        getImageGap() {
            if (!this.el.imgContainer) return 0;
            const styles = window.getComputedStyle(this.el.imgContainer);
            const gap = parseFloat(styles.columnGap || styles.gap || '0');
            return Number.isFinite(gap) ? gap : 0;
        },

        getEffectiveImageSize(img) {
            const naturalWidth = img.naturalWidth || img.width || 0;
            const naturalHeight = img.naturalHeight || img.height || 0;
            const rotated = this.rotation === 90 || this.rotation === 270;
            return {
                width: rotated ? naturalHeight : naturalWidth,
                height: rotated ? naturalWidth : naturalHeight
            };
        },

        getImageDisplayLayout(images, viewport = this.el.reader?.getBoundingClientRect()) {
            const naturalSizes = images.map(img => this.getEffectiveImageSize(img));
            const height = Math.max(0, ...naturalSizes.map(size => size.height));
            const spread = naturalSizes.map(size => {
                if (!size.width || !size.height || size.height >= height) return size;
                return { width: size.width * (height / size.height), height };
            });
            const gap = images.length > 1 ? this.getImageGap() * (images.length - 1) : 0;
            const fitRatio = fitToViewport(spread, viewport, gap);

            // Keep layout/paint bounds near the viewport even for huge originals.
            // CSS sizing preserves the source pixels for zoom and screenshot export.
            const sizes = spread.map(size => ({
                width: Math.max(1, size.width * fitRatio),
                height: Math.max(1, size.height * fitRatio)
            }));
            return { sizes, fitRatio, gap };
        },

        layoutCurrentImages(images = Array.from(this.el.imgContainer?.querySelectorAll('img') || [])) {
            const viewport = this.el.reader?.getBoundingClientRect();
            const { sizes, fitRatio, gap } = this.getImageDisplayLayout(images, viewport);
            this.viewportRect = viewport;
            this.panGeometry = null;
            this.sharpDisplayFitRatio = fitRatio;
            this.fitScale = fitToViewport(sizes, viewport, gap);
            images.forEach((img, index) => this.setupImg(img, sizes[index]));
        },

        getRenderScale(scale = this.scale) {
            return Math.max(0.001, this.fitScale * scale);
        },

        getBaseFitRatio() {
            return this.sharpDisplayFitRatio || this.fitScale || 1;
        },

        getMaxScale() {
            const baseFitRatio = this.getBaseFitRatio();
            return Math.max(MAX_SCALE, MAX_RENDER_SCALE / baseFitRatio);
        },

        getDoubleClickScale() {
            const baseFitRatio = this.getBaseFitRatio();
            return Math.min(this.getMaxScale(), Math.max(DOUBLE_CLICK_SCALE, 1 / baseFitRatio));
        },

        getPanLimits() {
            if (!this.el.imgContainer || this.scale <= 1) return { maxX: 0, maxY: 0 };
            if (!this.panGeometry) {
                // Layout coordinates do not change while zooming or panning.
                // Read them once per page/resize, including rotated flex items,
                // rather than forcing style recalculation after every transform.
                const images = Array.from(this.el.imgContainer.querySelectorAll('img'));
                if (!images.length) return { maxX: 0, maxY: 0 };
                const sideways = this.rotation === 90 || this.rotation === 270;
                const rects = images.map(img => {
                    const width = sideways ? img.offsetHeight : img.offsetWidth;
                    const height = sideways ? img.offsetWidth : img.offsetHeight;
                    const x = img.offsetLeft + img.offsetWidth / 2;
                    const y = img.offsetTop + img.offsetHeight / 2;
                    return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
                });
                this.panGeometry = {
                    width: Math.max(...rects.map(rect => rect.right)) - Math.min(...rects.map(rect => rect.left)),
                    height: Math.max(...rects.map(rect => rect.bottom)) - Math.min(...rects.map(rect => rect.top))
                };
            }
            const viewport = this.viewportRect || this.el.reader.getBoundingClientRect();

            const renderScale = this.getRenderScale();
            const allowance = PAN_EDGE_ALLOWANCE / renderScale;
            return {
                maxX: Math.max(0, (this.panGeometry.width - viewport.width / renderScale) / 2) + allowance,
                maxY: Math.max(0, (this.panGeometry.height - viewport.height / renderScale) / 2) + allowance
            };
        },

        clampPanValue(value, limit) {
            return Math.max(-limit, Math.min(limit, value));
        },

        clampTransform() {
            const limits = this.getPanLimits();
            if (!limits.maxX && !limits.maxY) {
                this.translateX = 0;
                this.translateY = 0;
                return;
            }

            this.translateX = this.clampPanValue(this.translateX, limits.maxX);
            this.translateY = this.clampPanValue(this.translateY, limits.maxY);
        },

        zoomAt(clientX, clientY, nextScale) {
            if (!this.el.imgContainer) return;
            const clampedScale = Math.max(MIN_SCALE, Math.min(this.getMaxScale(), nextScale));
            const previousScale = this.scale || 1;
            if (Math.abs(clampedScale - previousScale) < 0.001) return;

            const rect = this.viewportRect || this.el.reader?.getBoundingClientRect()
                || this.el.imgContainer.getBoundingClientRect();
            const offsetX = clientX - (rect.left + rect.width / 2);
            const offsetY = clientY - (rect.top + rect.height / 2);
            const previousRenderScale = this.getRenderScale(previousScale);

            this.scale = clampedScale;
            const nextRenderScale = this.getRenderScale(clampedScale);
            this.translateX += offsetX * (1 / nextRenderScale - 1 / previousRenderScale);
            this.translateY += offsetY * (1 / nextRenderScale - 1 / previousRenderScale);
            this.applyTransform();
        },

        resetScaleAndPan() {
            this.scale = 1;
            this.translateX = this.translateY = 0;
            this.applyTransform();
        },

        toggleZoomAt(clientX, clientY) {
            this.animateTransform(220);
            if (Math.abs(this.scale - 1) < 0.05) this.zoomAt(clientX, clientY, this.getDoubleClickScale());
            else this.resetScaleAndPan();
        },

        resetTransform() {
            this.clearPendingTap();
            this.animateTransform(220);
            this.rotation = 0;
            this.lastTapTime = 0;
            this.twoFingerTapCandidate = false;
            this.lastTwoFingerTapTime = 0;
            this.lastTwoFingerTapCenterX = 0;
            this.lastTwoFingerTapCenterY = 0;
            this.syncRotateButton();
            this.layoutCurrentImages();
            this.resetScaleAndPan();
        },

        getTransformStyle(screenTranslateX = 0, screenTranslateY = 0) {
            const renderScale = this.getRenderScale();
            return `scale(${renderScale}) translate(${this.translateX + screenTranslateX / renderScale}px,${this.translateY + screenTranslateY / renderScale}px)`;
        },

        applyTransform() {
            this.clampTransform();
            if (this.el.imgContainer) this.el.imgContainer.style.transform = this.getTransformStyle();
        },

        handleMouseMove(e) {
            if (!this.isDragging) return;
            const renderScale = this.getRenderScale();
            this.translateX = this.initX + (e.clientX - this.startX) / renderScale;
            this.translateY = this.initY + (e.clientY - this.startY) / renderScale;
            this.applyTransform();
        },

        handleMouseUp() {
            if (!this.isDragging) return;
            this.isDragging = false;
            this.el.imgContainer.classList.remove('is-grabbing');
        }
    };

    function attach(reader) {
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerTransform = {
        attach,
        methods
    };
})();

// ===== reader-selection.js =====
// Bilibili Toolbox - reader screenshot selection helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const readerScreenshot = Toolbox.readerScreenshot;
    const MIN_SELECTION_SIZE = 8;

    const START_HINT = '拖动框选，或点击「全图」';
    const READY_HINT = '拖动选区或边角调整';

    const methods = {
        setSelectionHint(text, error = false) {
            this.el.selectionHint.classList.toggle('is-error', error);
            this.el.selectionStatus.textContent = text;
        },

        getReaderPoint(clientX, clientY) {
            const rect = this.el.reader.getBoundingClientRect();
            return {
                x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
                y: Math.max(0, Math.min(rect.height, clientY - rect.top))
            };
        },

        normalizeSelectionRect(start = this.selectionStart, end = this.selectionCurrent) {
            if (!start || !end) return null;
            return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
        },

        hasValidSelection(rect = this.normalizeSelectionRect()) {
            return Boolean(rect && rect.width >= MIN_SELECTION_SIZE && rect.height >= MIN_SELECTION_SIZE);
        },

        overlapsImage(rect) {
            return this.selectionImages.some(image => readerScreenshot.intersects(rect, image));
        },

        updateSelectionActions() {
            if (!this.isSelectingScreenshot) return;
            const rect = this.normalizeSelectionRect();
            const locked = Boolean(this.screenshotTask || this.selectionDrag);
            const enabled = !locked && this.hasValidSelection(rect) && this.overlapsImage(rect);
            this.el.selectionCopyBtn.disabled = this.el.selectionDownloadBtn.disabled = !enabled;
            this.el.selectionFullBtn.disabled = locked;
            this.el.selectionToolbar.setAttribute('aria-busy', String(Boolean(this.screenshotTask)));
        },

        setSelectionRect(rect) {
            this.selectionStart = rect ? { x: rect.x, y: rect.y } : null;
            this.selectionCurrent = rect ? { x: rect.x + rect.width, y: rect.y + rect.height } : null;
            this.updateSelectionBox();
            this.updateSelectionActions();
        },

        updateSelectionBox() {
            const rect = this.normalizeSelectionRect();
            const box = this.el.selectionBox;
            const valid = this.hasValidSelection(rect);
            box.classList.toggle('has-valid-selection', valid);
            if (valid) {
                const { width, height } = readerScreenshot.getOutputSize(rect);
                this.el.selectionSize.textContent = `${width} × ${height} px`;
            } else this.el.selectionSize.textContent = '';
            if (!rect) {
                box.style.display = 'none';
                return;
            }
            Object.assign(box.style, {
                display: 'block', left: `${rect.x}px`, top: `${rect.y}px`,
                width: `${rect.width}px`, height: `${rect.height}px`
            });
        },

        // Map a crop to the same part of the image after a viewport resize.
        realignSelection() {
            const old = readerScreenshot.getBounds(this.selectionImages);
            const rect = this.selectionDrag ? this.selectionDrag.previous : this.normalizeSelectionRect();
            this.endSelectionDrag();
            this.selectionImages = this.getVisibleImageDescriptors();
            const next = readerScreenshot.getBounds(this.selectionImages);
            if (!rect || !old || !next) {
                this.setSelectionRect(null);
                this.setSelectionHint(START_HINT);
                return;
            }
            const sx = next.width / old.width, sy = next.height / old.height;
            const adjusted = {
                x: next.x + (rect.x - old.x) * sx, y: next.y + (rect.y - old.y) * sy,
                width: rect.width * sx, height: rect.height * sy
            };
            this.setSelectionRect(this.hasValidSelection(adjusted) ? adjusted : null);
            if (!this.screenshotTask) {
                if (this.hasValidSelection()) this.showSelectionState();
                else this.setSelectionHint(START_HINT);
            }
        },

        moveSelection(rect, dx, dy) {
            const bounds = this.el.reader.getBoundingClientRect();
            const clamp = (value, space) => Math.max(Math.min(0, space), Math.min(Math.max(0, space), value));
            const x = clamp(rect.x + dx, bounds.width - rect.width);
            const y = clamp(rect.y + dy, bounds.height - rect.height);
            this.setSelectionRect({ ...rect, x, y });
        },

        showSelectionState() {
            if (this.overlapsImage(this.normalizeSelectionRect())) this.setSelectionHint(READY_HINT);
            else this.setSelectionHint('选区未覆盖图片', true);
        },

        endSelectionDrag() {
            if (!this.selectionDrag) return;
            const { pointerId } = this.selectionDrag;
            this.selectionDrag = null;
            this.el.selectionOverlay.classList.remove('is-dragging');
            if (this.el.selectionOverlay.hasPointerCapture?.(pointerId)) {
                this.el.selectionOverlay.releasePointerCapture(pointerId);
            }
        },

        startScreenshotSelection() {
            if (this.isSelectingScreenshot) return;
            this.swipe?.reset();
            this.setTransformTransition('none');
            this.clearPendingTap();
            this.currentIndex = this.displayedIndex ?? this.currentIndex;
            this.applyTransform();
            this.selectionImages = this.getVisibleImageDescriptors();
            this.isSelectingScreenshot = true;
            this.pageFlipToken += 1;
            this.selectionWasControlsVisible = this.controlsVisible;
            this.setSelectionRect(null);
            this.hideSettingsPanel();
            this.el.toast.classList.remove('is-visible');
            this.el.selectionOverlay.style.display = 'block';
            this.setSelectionHint(START_HINT);
            this.hideControls();
            if (this.hideTimer) clearTimeout(this.hideTimer);
        },

        cancelScreenshotSelection(restoreControls = true) {
            if (!this.isSelectingScreenshot) return;
            this.isSelectingScreenshot = false;
            this.screenshotTask?.cancel();
            this.screenshotTask = null;
            this.endSelectionDrag();
            this.setSelectionRect(null);
            this.selectionImages = null;
            this.el.selectionOverlay.style.display = 'none';
            if (restoreControls) {
                this.selectionWasControlsVisible ? this.showControls() : this.hideControls();
                this.el.reader.focus({ preventScroll: true });
                if (this.viewMode === 'adaptive' && this.renderViewMode !== this.effectiveViewMode) this.render(false);
            }
        },

        handleSelectionPointerDown(e) {
            if (!this.isSelectingScreenshot || this.screenshotTask || this.selectionDrag || e.button !== 0 ||
                e.target.closest?.('.comic-selection-toolbar')) return;
            const handle = e.target.closest?.('.comic-sel-handle');
            const rect = this.normalizeSelectionRect();
            const valid = this.hasValidSelection(rect);
            if (handle && !valid) return;
            e.preventDefault();

            const drag = { pointerId: e.pointerId, mode: 'create', previous: rect };
            this.el.reader.focus({ preventScroll: true });
            if (handle || (valid && e.target === this.el.selectionBox)) {
                this.selectionStart = { x: rect.x, y: rect.y };
                this.selectionCurrent = { x: rect.x + rect.width, y: rect.y + rect.height };
                if (handle) {
                    drag.mode = 'resize';
                    drag.direction = handle.dataset.dir;
                    // Keep the grabbed edge anchored even when a finger lands off-centre.
                    const pt = this.getReaderPoint(e.clientX, e.clientY);
                    drag.offsetX = pt.x - (drag.direction.includes('w') ? rect.x : rect.x + rect.width);
                    drag.offsetY = pt.y - (drag.direction.includes('n') ? rect.y : rect.y + rect.height);
                    this.setSelectionHint('拖动边角调整选区范围');
                } else {
                    drag.mode = 'move';
                    drag.start = this.getReaderPoint(e.clientX, e.clientY);
                    this.setSelectionHint('拖动选区移动截图范围');
                }
            } else {
                this.selectionStart = this.getReaderPoint(e.clientX, e.clientY);
                this.selectionCurrent = this.selectionStart;
                this.updateSelectionBox();
                this.setSelectionHint('正在框选');
            }

            this.selectionDrag = drag;
            this.el.selectionOverlay.classList.add('is-dragging');
            this.updateSelectionActions();
            this.el.selectionOverlay.setPointerCapture?.(e.pointerId);
        },

        handleSelectionPointerMove(e) {
            const drag = this.selectionDrag;
            if (!this.isSelectingScreenshot || !drag || e.pointerId !== drag.pointerId) return;
            e.preventDefault();

            const pt = this.getReaderPoint(e.clientX - (drag.offsetX || 0), e.clientY - (drag.offsetY || 0));
            if (drag.mode === 'move') {
                this.moveSelection(drag.previous, pt.x - drag.start.x, pt.y - drag.start.y);
                return;
            } else if (drag.mode === 'resize') {
                const direction = drag.direction;
                if (direction.includes('w')) this.selectionStart.x = Math.min(pt.x, this.selectionCurrent.x - MIN_SELECTION_SIZE);
                if (direction.includes('e')) this.selectionCurrent.x = Math.max(pt.x, this.selectionStart.x + MIN_SELECTION_SIZE);
                if (direction.includes('n')) this.selectionStart.y = Math.min(pt.y, this.selectionCurrent.y - MIN_SELECTION_SIZE);
                if (direction.includes('s')) this.selectionCurrent.y = Math.max(pt.y, this.selectionStart.y + MIN_SELECTION_SIZE);
            } else {
                this.selectionCurrent = pt;
            }

            this.updateSelectionBox();
        },

        handleSelectionPointerUp(e) {
            if (!this.isSelectingScreenshot || !this.selectionDrag || e.pointerId !== this.selectionDrag.pointerId) return;
            const { previous } = this.selectionDrag;
            const cancelled = e.type === 'pointercancel' || e.type === 'lostpointercapture';
            if (!cancelled) this.handleSelectionPointerMove(e);
            this.endSelectionDrag();
            if (cancelled || !this.hasValidSelection()) {
                this.setSelectionRect(previous);
                if (previous) this.showSelectionState();
                else this.setSelectionHint(cancelled ? START_HINT : '选区太小，请重新框选', !cancelled);
                return;
            }
            this.updateSelectionActions();
            this.showSelectionState();
        },

        async saveSelectionScreenshot(action = 'download') {
            if (this.screenshotTask || this.selectionDrag || !this.isSelectingScreenshot) return;
            const rect = this.normalizeSelectionRect();
            if (!this.hasValidSelection(rect)) return this.setSelectionHint(START_HINT);
            if (!this.overlapsImage(rect)) return this.showSelectionState();
            await this.captureScreenshot(rect, action);
        },

        selectFullScreenshot() {
            if (this.screenshotTask || this.selectionDrag || !this.isSelectingScreenshot) return;
            this.selectionImages = this.getVisibleImageDescriptors();
            const rect = readerScreenshot.getBounds(this.selectionImages);
            if (!rect) return this.setSelectionHint('当前没有可截图的页面', true);
            this.setSelectionRect(rect);
            this.setSelectionHint('已选中全图');
        }
    };

    function attach(reader) {
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerSelection = {
        attach,
        methods
    };
})();

// ===== reader-dom.js =====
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

    function createIconButton(label, icon, tooltip = label, className = 'comic-btn') {
        const button = createButton('', tooltip, className);
        button.type = 'button';
        button.setAttribute('aria-label', label);
        button.appendChild(Toolbox.icon(icon));
        return button;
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

        for (const [key, label, icon, tooltip] of [
            ['leftBtn', '向左翻页', 'left'],
            ['rightBtn', '向右翻页', 'right'],
            ['offsetIncBtn', '左移一页', 'back'],
            ['offsetDecBtn', '右移一页', 'forward'],
            ['resetViewBtn', '重置', 'reset', '重置视图'],
            ['screenshotBtn', '截图', 'capture', '截图（S）'],
            ['fullScreenBtn', '全屏', 'expand'],
            ['rotateBtn', '旋转', 'rotate'],
            ['settingsBtn', '设置', 'settings', '阅读设置'],
            ['thumbnailsBtn', '缩略图', 'grid', '缩略图导航'],
            ['closeBtn', '退出', 'exit', '退出阅读器（Esc）']
        ]) {
            reader.el[key] = createIconButton(label, icon, tooltip);
        }
        reader.el.closeBtn.classList.add('comic-reader-exit');
        reader.el.screenshotBtn.disabled = true;
        reader.el.settingsBtn.setAttribute('aria-expanded', 'false');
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
            const button = createButton(themeNames[theme], themeNames[theme], 'comic-theme');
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
        reader.el.selectionSize = document.createElement('span');
        reader.el.selectionSize.className = 'comic-selection-size';
        reader.el.selectionStatus = document.createElement('span');
        reader.el.selectionStatus.setAttribute('role', 'status');
        reader.el.selectionHint.append(Toolbox.icon('crop'), reader.el.selectionSize, reader.el.selectionStatus);

        reader.el.selectionToolbar = document.createElement('div');
        reader.el.selectionToolbar.className = 'comic-selection-toolbar';
        reader.el.selectionToolbar.setAttribute('role', 'group');
        reader.el.selectionToolbar.setAttribute('aria-label', '截图操作');

        [
            ['selectionCancelBtn', '取消', '退出截图（Esc）', 'exit'],
            ['selectionCopyBtn', '复制', '复制选区到剪贴板', 'copy'],
            ['selectionDownloadBtn', '下载', '将选区保存为 PNG', 'download'],
            ['selectionFullBtn', '全图', '选中当前图片的完整范围', 'expand']
        ].forEach(([key, label, title, icon]) => {
            reader.el[key] = createIconButton(label, icon, title, `comic-selection-action comic-selection-${icon}`);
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

        row.append(reader.el.leftBtn, reader.el.offsetIncBtn, reader.el.offsetDecBtn, reader.el.rightBtn);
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

// ===== reader-thumbnails.js =====
// Bilibili Toolbox - on-demand thumbnail navigation
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;

    function thumbnailSource(src) {
        try {
            const url = new URL(src);
            if (/(^|\.)hdslb\.com$/i.test(url.hostname)) {
                url.pathname = url.pathname.replace(/@.*$/, '') + '@240w.webp';
            }
            return url.href;
        } catch (_) { return src; }
    }

    function releaseThumbnail(card) {
        const image = card.querySelector('img');
        if (image) Toolbox.releaseImage(image);
    }

    function loadThumbnail(card, src) {
        if (card.querySelector('img')) return;
        const preview = card.querySelector('.comic-thumbnail-preview');
        preview.textContent = '';
        const image = document.createElement('img');
        image.alt = '';
        image.decoding = 'async';
        image.loading = 'lazy';
        image.draggable = false;
        image.onerror = () => {
            Toolbox.releaseImage(image);
            preview.textContent = '预览不可用';
        };
        preview.appendChild(image);
        image.src = thumbnailSource(src);
    }

    const methods = {
        isThumbnailsVisible() {
            return Boolean(this.el.thumbnailPanel?.open);
        },

        createThumbnailPanel() {
            const panel = document.createElement('dialog');
            panel.className = 'comic-thumbnails-panel';
            panel.id = 'comic-thumbnails-panel';
            panel.setAttribute('aria-label', '缩略图导航');
            const dialog = document.createElement('div');
            dialog.className = 'comic-thumbnails-dialog';
            const header = document.createElement('div');
            header.className = 'comic-thumbnails-header';
            const heading = document.createElement('div');
            heading.className = 'comic-thumbnails-heading';
            const title = document.createElement('h2');
            title.textContent = '缩略图导航';
            const thumbnailTotal = document.createElement('span');
            thumbnailTotal.className = 'comic-thumbnails-total';
            heading.append(title, thumbnailTotal);
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'comic-btn';
            close.textContent = '关闭';
            close.setAttribute('aria-label', '关闭缩略图导航');
            const grid = document.createElement('div');
            grid.className = 'comic-thumbnails-grid';
            const switchView = document.createElement('button');
            switchView.type = 'button';
            switchView.className = 'comic-btn comic-thumbnail-switch';
            // Opening the dialog must not summon the on-screen keyboard.
            switchView.autofocus = true;
            const pageInput = document.createElement('input');
            pageInput.className = 'comic-page-input';
            pageInput.inputMode = 'numeric';
            pageInput.enterKeyHint = 'go';
            pageInput.autocomplete = 'off';
            pageInput.placeholder = '页码';
            pageInput.title = '输入页码后回车跳转';
            pageInput.setAttribute('aria-label', '输入页码');
            header.append(heading, pageInput, switchView, close);
            dialog.append(header, grid);
            panel.appendChild(dialog);
            this.el.reader.appendChild(panel);
            Object.assign(this.el, { thumbnailPanel: panel, thumbnailGrid: grid, thumbnailTotal, pageInput });
            const on = (...args) => this.eventBag.on(...args);
            on(pageInput, 'focus', () => pageInput.select());
            on(pageInput, 'input', () => pageInput.setCustomValidity(''));
            on(pageInput, 'keydown', event => {
                if (event.key !== 'Enter' || event.isComposing) return;
                event.preventDefault();
                const raw = pageInput.value.trim();
                const page = Number(raw);
                if (!/^[1-9]\d*$/.test(raw) || page > this.imgList.length) {
                    pageInput.setCustomValidity(`请输入 1 到 ${this.imgList.length} 之间的页码`);
                    pageInput.reportValidity();
                    return;
                }
                this.hideThumbnails(true);
                this.jumpToImage(page - 1);
            });
            const setFilm = enabled => {
                this.thumbnailFilm = enabled;
                panel.classList.toggle('is-film', enabled);
                switchView.textContent = enabled ? '网格' : '胶片';
                switchView.title = enabled ? '切换到纵向网格' : '切换到横向胶片';
                switchView.appendChild(Toolbox.icon(enabled ? 'grid' : 'film'));
            };
            setFilm(this.thumbnailFilm ?? window.innerWidth >= 768);
            on(switchView, 'click', () => {
                setFilm(!this.thumbnailFilm);
                this.centerThumbnail();
            });
            on(grid, 'wheel', event => {
                if (!this.thumbnailFilm || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
                event.preventDefault();
                const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? grid.clientWidth : 1;
                grid.scrollLeft += event.deltaY * unit * (grid.dir === 'rtl' ? -1 : 1);
            }, { passive: false });
            on(close, 'click', () => this.hideThumbnails(true));
            on(panel, 'cancel', event => {
                event.preventDefault();
                this.hideThumbnails(true);
            });
            on(panel, 'click', event => {
                event.stopPropagation();
                if (event.target === panel) this.hideThumbnails(true);
            });
            // Keep scrolling and gestures inside the navigator out of reader controls.
            for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'pointerdown']) {
                on(panel, type, event => event.stopPropagation(), { passive: true });
            }
            on(grid, 'click', event => {
                const card = event.target.closest('.comic-thumbnail');
                if (!card || !grid.contains(card)) return;
                const index = Number(card.dataset.index);
                this.hideThumbnails(true);
                this.jumpToImage(index);
            });
            on(panel, 'keydown', event => {
                event.stopPropagation();
                const cards = Array.from(grid.children);
                const index = cards.indexOf(document.activeElement);
                let next = null;
                if (index >= 0) {
                    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        const forward = (event.key === 'ArrowLeft') === (grid.dir === 'rtl');
                        next = Math.max(0, Math.min(cards.length - 1, index + (forward ? 1 : -1)));
                    }
                    if (event.key === 'Home') next = 0;
                    if (event.key === 'End') next = cards.length - 1;
                }
                if (next !== null) {
                    event.preventDefault();
                    cards[next].focus();
                }
            });
        },

        centerThumbnail(focus = false) {
            const grid = this.el.thumbnailGrid;
            const current = grid.children[this.displayedIndex] || grid.firstElementChild;
            if (!current) return;
            if (focus) current.focus({ preventScroll: true });
            grid.scrollLeft = current.offsetLeft - (grid.clientWidth - current.offsetWidth) / 2;
            grid.scrollTop = current.offsetTop - (grid.clientHeight - current.offsetHeight) / 2;
        },

        toggleThumbnails() {
            if (this.isThumbnailsVisible()) { this.hideThumbnails(true); return; }
            if (!this.isOpen || this.isSelectingScreenshot || !this.imgList.length) return;
            this.hideSettingsPanel();
            this.clearPendingTap();
            this.showControls();
            if (!this.el.thumbnailPanel) this.createThumbnailPanel();
            const { thumbnailPanel: panel, thumbnailGrid: grid, thumbnailTotal, pageInput } = this.el;
            thumbnailTotal.textContent = `共${this.imgList.length}页`;
            // Keep indices, focus order and lazy loading in page order in either layout.
            grid.dir = this.isRightToLeft ? 'rtl' : 'ltr';
            pageInput.value = '';
            pageInput.setCustomValidity('');
            pageInput.setAttribute('aria-label', `输入页码，共 ${this.imgList.length} 页`);
            const fragment = document.createDocumentFragment();
            this.imgList.forEach((_src, index) => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'comic-thumbnail';
                card.dataset.index = String(index);
                card.setAttribute('aria-label', `第 ${index + 1} 页`);
                const preview = document.createElement('span');
                preview.className = 'comic-thumbnail-preview';
                const label = document.createElement('span');
                label.className = 'comic-thumbnail-number';
                label.textContent = String(index + 1);
                card.append(preview, label);
                fragment.appendChild(card);
            });
            grid.replaceChildren(fragment);
            this.el.reader.classList.add('thumbnails-open');
            panel.showModal();
            this.el.thumbnailsBtn.setAttribute('aria-expanded', 'true');
            this.syncThumbnailSelection();
            this.centerThumbnail(true);
            if (typeof IntersectionObserver === 'function') {
                this.thumbnailObserver = new IntersectionObserver(entries => {
                    if (!this.isThumbnailsVisible()) return;
                    for (const entry of entries) {
                        if (!grid.contains(entry.target)) continue;
                        if (entry.isIntersecting) loadThumbnail(entry.target, this.imgList[Number(entry.target.dataset.index)]);
                        else releaseThumbnail(entry.target);
                    }
                }, { root: grid, rootMargin: '160px 96px' });
                for (const card of grid.children) this.thumbnailObserver.observe(card);
            } else {
                // Native lazy loading is the fallback for browsers without observers.
                for (const card of grid.children) loadThumbnail(card, this.imgList[Number(card.dataset.index)]);
            }
        },

        syncThumbnailSelection() {
            if (!this.isThumbnailsVisible()) return;
            const start = this.displayedIndex;
            for (const card of this.el.thumbnailGrid.children) {
                const index = Number(card.dataset.index);
                const selected = index >= start && index < start + this.activePageCount;
                card.classList.toggle('is-current', selected);
                card.setAttribute('aria-current', selected ? 'page' : 'false');
                card.setAttribute('aria-label', `第 ${index + 1} 页${selected ? '，当前显示' : ''}`);
            }
        },

        hideThumbnails(restoreFocus = false) {
            this.thumbnailObserver?.disconnect();
            this.thumbnailObserver = null;
            if (!this.el.thumbnailPanel) return;
            if (this.el.thumbnailPanel.open) this.el.thumbnailPanel.close();
            this.el.reader.classList.remove('thumbnails-open');
            this.el.thumbnailsBtn.setAttribute('aria-expanded', 'false');
            for (const card of this.el.thumbnailGrid.children) releaseThumbnail(card);
            this.el.thumbnailGrid.replaceChildren();
            if (restoreFocus) {
                this.showControls();
                this.el.thumbnailsBtn.focus({ preventScroll: true });
            }
        }
    };

    Toolbox.readerThumbnails = { attach: reader => Toolbox.attachMethods(reader, methods) };
})();

// ===== reader-settings.js =====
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
        white: '#ffffff',
        warm: '#efe6d5'
    });
    const READER_BACKGROUND_LABELS = Object.freeze({
        black: '\u9ed1\u8272',
        darkGray: '\u6df1\u7070',
        lightGray: '\u6d45\u7070',
        white: '\u767d\u8272',
        warm: '暖色'
    });
    const READER_FILTER_CSS = Object.freeze({
        original: 'none',
        warm: 'sepia(.18) saturate(.9) brightness(.96)',
        grayscale: 'grayscale(1)'
    });
    const READER_FILTER_LABELS = Object.freeze({
        original: '无',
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
            const label = READER_BACKGROUND_LABELS[mode];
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

        getReaderBackgroundColor() {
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

// ===== reader-touch.js =====
// Bilibili Toolbox - readerTouch
(function() {
    'use strict';

    const Toolbox = window.BilibiliToolbox;
    const MIN_SCALE = 0.5;
    const SWIPE_THRESHOLD = 80;
    const TAP_DELAY = 220;
    const DOUBLE_TAP_DELAY = 300;
    const TAP_ZONE_RATIO = 0.28;

    const INITIAL_TOUCH_STATE = Object.freeze({
        touchStartX: 0,
        touchStartY: 0,
        touchEndX: 0,
        touchEndY: 0,
        touchStartTime: 0,
        touchStartedOnInteractive: false,
        singleTouchActive: false,
        pendingTapTimer: null,
        lastTapTime: 0,
        lastTapX: 0,
        lastTapY: 0,
        suppressRemainingTouch: false,
        isTwoFingerGesturing: false,
        initialPinchDistance: 0,
        initialScale: 1,
        initialCenterX: 0,
        initialCenterY: 0,
        twoFingerTapCandidate: false,
        twoFingerTapStartTime: 0,
        twoFingerTapCenterX: 0,
        twoFingerTapCenterY: 0,
        lastTwoFingerTapTime: 0,
        lastTwoFingerTapCenterX: 0,
        lastTwoFingerTapCenterY: 0
    });

    const methods = {
        isInteractiveTouchTarget(target) {
            const el = target instanceof Element ? target : null;
            return el?.closest('button, a, input, textarea, select')
                || this.el.controls.contains(el)
                || this.el.settingsControls.contains(el)
                || this.el.settingsPanel.contains(el)
                || this.el.loadPanel?.contains(el)
                || this.el.thumbnailPanel?.contains(el);
        },

        handleTapNavigation(clientX) {
            if (!this.isTouchDevice || !this.el.reader) {
                this.controlsVisible ? this.hideControls() : this.showControls();
                return;
            }

            const rect = this.el.reader.getBoundingClientRect();
            const x = clientX - rect.left;
            if (this.tapPageNavigation && x < rect.width * TAP_ZONE_RATIO) {
                this.turnFromSide(null, -1);
                return;
            }
            if (this.tapPageNavigation && x > rect.width * (1 - TAP_ZONE_RATIO)) {
                this.turnFromSide(null, 1);
                return;
            }

            this.controlsVisible ? this.hideControls() : this.showControls();
        },

        clearPendingTap() {
            if (!this.pendingTapTimer) return;
            clearTimeout(this.pendingTapTimer);
            this.pendingTapTimer = null;
        },

        handleSingleFingerTap(clientX, clientY) {
            const now = Date.now();
            const isDoubleTap = now - this.lastTapTime < DOUBLE_TAP_DELAY
                && Math.abs(clientX - this.lastTapX) < 36
                && Math.abs(clientY - this.lastTapY) < 36;

            this.clearPendingTap();
            if (isDoubleTap) {
                this.lastTapTime = 0;
                this.lastTapX = 0;
                this.lastTapY = 0;
                this.toggleZoomAt(clientX, clientY);
                return;
            }

            this.lastTapTime = now;
            this.lastTapX = clientX;
            this.lastTapY = clientY;
            this.pendingTapTimer = setTimeout(() => {
                this.pendingTapTimer = null;
                this.handleTapNavigation(clientX);
            }, TAP_DELAY);
        },

        handleTouchStart(e) {
            if (this.isSelectingScreenshot || this.suppressRemainingTouch) return;
            if (e.touches.length > 2) {
                this.singleTouchActive = false;
                this.swipe?.reset();
                this.clearPendingTap();
                this.isTwoFingerGesturing = false;
                this.twoFingerTapCandidate = false;
                this.suppressRemainingTouch = true;
                return;
            }
            if (e.touches.length === 2) {
                this.singleTouchActive = false;
                this.swipe?.reset(false);
                if (this.isInteractiveTouchTarget(e.target)) {
                    this.suppressRemainingTouch = true;
                    return;
                }
                // 双指缩放开启
                e.preventDefault();
                this.clearPendingTap();
                this.setTransformTransition('none');
                this.isTwoFingerGesturing = true;
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                this.initialPinchDistance = Math.hypot(dx, dy);
                this.initialScale = this.scale;
                this.initialCenterX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                this.initialCenterY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                this.twoFingerTapCandidate = true;
                this.twoFingerTapStartTime = Date.now();
                this.twoFingerTapCenterX = this.initialCenterX;
                this.twoFingerTapCenterY = this.initialCenterY;
                return;
            }

            if (e.touches.length === 1) {
                if (this.singleTouchActive) return;
                this.singleTouchActive = true;
                this.touchStartX = e.touches[0].clientX;
                this.touchStartY = e.touches[0].clientY;
                this.touchEndX = this.touchStartX;
                this.touchEndY = this.touchStartY;
                this.touchStartTime = Date.now();
                this.touchStartedOnInteractive = this.isInteractiveTouchTarget(e.target);
                this.initX = this.translateX;
                this.initY = this.translateY;
                if (this.touchStartedOnInteractive) {
                    this.showControls();
                } else {
                    this.swipe?.start(e);
                }
            }
        },

        handleTouchMove(e) {
            if (this.isSelectingScreenshot || this.suppressRemainingTouch) return;
            if (e.touches.length === 1 && !this.singleTouchActive) return;
            if (e.touches.length === 2 && this.isTwoFingerGesturing) {
                // 双指缩放中
                e.preventDefault();
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const currentDistance = Math.hypot(dx, dy);

                const scaleFactor = currentDistance / this.initialPinchDistance;
                this.scale = Math.max(MIN_SCALE, Math.min(this.getMaxScale(), this.initialScale * scaleFactor));

                const currentCenterX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const currentCenterY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                if (Math.abs(currentDistance - this.initialPinchDistance) > 8
                    || Math.abs(currentCenterX - this.twoFingerTapCenterX) > 8
                    || Math.abs(currentCenterY - this.twoFingerTapCenterY) > 8) {
                    this.twoFingerTapCandidate = false;
                }
                const renderScale = this.getRenderScale();
                this.translateX += (currentCenterX - this.initialCenterX) / renderScale;
                this.translateY += (currentCenterY - this.initialCenterY) / renderScale;
                this.initialCenterX = currentCenterX;
                this.initialCenterY = currentCenterY;

                this.applyTransform();
                return;
            }

            if (e.touches.length === 1) {
                this.touchEndX = e.touches[0].clientX;
                this.touchEndY = e.touches[0].clientY;

                const moveX = this.touchEndX - this.touchStartX;
                const moveY = this.touchEndY - this.touchStartY;
                const deltaX = Math.abs(moveX);
                const deltaY = Math.abs(moveY);

                if (!this.touchStartedOnInteractive) {
                    if (this.swipe?.move(e)) return;
                    if (deltaX > 4 || deltaY > 4) {
                        e.preventDefault();
                        this.setTransformTransition('none');
                        const renderScale = this.getRenderScale();
                        const limits = this.getPanLimits();
                        this.translateX = this.clampPanValue(this.initX + moveX / renderScale, limits.maxX);
                        this.translateY = this.clampPanValue(this.initY + moveY / renderScale, limits.maxY);
                        this.applyTransform();
                    }
                    return;
                }

                if (deltaX > 10 && deltaX > deltaY) e.preventDefault();
            }
        },

        handleTouchEnd(e) {
            if (this.isSelectingScreenshot || this.suppressRemainingTouch) {
                this.singleTouchActive = false;
                if (!e.touches.length) {
                    this.suppressRemainingTouch = false;
                    this.isTwoFingerGesturing = false;
                    this.twoFingerTapCandidate = false;
                }
                return;
            }
            if (e.type === 'touchcancel') {
                this.singleTouchActive = false;
                this.swipe?.end(e);
                this.clearPendingTap();
                this.isTwoFingerGesturing = false;
                this.twoFingerTapCandidate = false;
                return;
            }

            if (this.isTwoFingerGesturing) {
                this.suppressRemainingTouch = e.touches.length > 0;
                const isTwoFingerTap = this.twoFingerTapCandidate
                    && Date.now() - this.twoFingerTapStartTime < 300;
                this.isTwoFingerGesturing = false;
                this.twoFingerTapCandidate = false;
                if (isTwoFingerTap) {
                    const now = Date.now();
                    const isDoubleTwoFingerTap = now - this.lastTwoFingerTapTime < 320
                        && Math.abs(this.twoFingerTapCenterX - this.lastTwoFingerTapCenterX) < 40
                        && Math.abs(this.twoFingerTapCenterY - this.lastTwoFingerTapCenterY) < 40;

                    if (isDoubleTwoFingerTap) {
                        this.lastTwoFingerTapTime = 0;
                        this.lastTwoFingerTapCenterX = 0;
                        this.lastTwoFingerTapCenterY = 0;
                        this.resetTransform();
                    } else {
                        this.lastTwoFingerTapTime = now;
                        this.lastTwoFingerTapCenterX = this.twoFingerTapCenterX;
                        this.lastTwoFingerTapCenterY = this.twoFingerTapCenterY;
                    }
                }
                return;
            }

            if (e.touches.length || !this.singleTouchActive) return;
            this.singleTouchActive = false;
            if (this.swipe?.end(e)) return;

            if (this.touchStartedOnInteractive) {
                this.clearPendingTap();
                return;
            }

            const deltaX = this.touchEndX - this.touchStartX;
            const deltaY = this.touchEndY - this.touchStartY;
            const isTap = Math.abs(deltaX) < 10 && Math.abs(deltaY) < 10 && Date.now() - this.touchStartTime < 300;
            if (Math.abs(this.translateX - this.initX) > 0.5 || Math.abs(this.translateY - this.initY) > 0.5) return;

            if (isTap) {
                e.preventDefault();
                this.handleSingleFingerTap(this.touchEndX, this.touchEndY);
                return;
            }

            this.clearPendingTap();
            // A pending foreground render can temporarily prevent the swipe
            // engine from starting. Preserve navigation in that case only.
            if (Math.abs(deltaX) >= SWIPE_THRESHOLD && Math.abs(deltaX) > Math.abs(deltaY)) {
                this.turnFromSide(null, deltaX > 0 ? -1 : 1);
            }
        }
    };

    function attach(reader) {
        Object.assign(reader, INITIAL_TOUCH_STATE);
        return Toolbox.attachMethods(reader, methods);
    }

    Toolbox.readerTouch = { attach, methods };
})();

// ===== reader-swipe.js =====
// Direct-manipulation page turns. Image zoom stays on the inner container;
// only these viewport-sized stages move during a swipe.
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;
    const AXIS_SLOP = 10;
    const DRAG_THRESHOLD = 24;
    const TURN_DISTANCE = 80; // CSS pixels, independent of viewport width/density
    const BLEND_DISTANCE = 240;
    const FLICK_SPEED = 0.5; // CSS pixels per millisecond
    const now = () => performance.now();
    const animationMode = reader => Toolbox.animations.normalizeAnimationMode(reader.animationMode);
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function releaseDecision(offset, velocity) {
        const sign = Math.sign(offset);
        const reversing = Math.abs(velocity) >= FLICK_SPEED && Math.sign(velocity) !== sign;
        return sign && !reversing && (Math.abs(offset) >= TURN_DISTANCE
            || (Math.abs(offset) >= 32 && Math.abs(velocity) >= FLICK_SPEED));
    }

    class ReaderSwipe {
        constructor(reader) {
            this.reader = reader;
            this.epoch = 0;
            this.motion = 0;
            this.slots = new Map();
            this.offset = 0;
            this.frame = null;
            this.players = [];
            this.prepareTimer = null;
            this.preparing = false;
            this.gesture = null;
        }

        ensureStage() {
            const r = this.reader;
            if (!r.el.pageStage) {
                const stage = document.createElement('div');
                stage.className = 'comic-page-stage comic-page-current';
                r.el.imgContainer.before(stage);
                stage.appendChild(r.el.imgContainer);
                r.el.pageStage = stage;
            }
            return r.el.pageStage;
        }

        setStageStyle(property, value) {
            if (this.reader.el.pageStage) this.reader.el.pageStage.style[property] = value;
            for (const { stage } of this.slots.values()) if (stage) stage.style[property] = value;
        }

        get hasVisuals() {
            return this.reader.transitionEnabled !== false || this.programmatic;
        }

        cancelMotion() {
            ++this.motion;
            for (const player of this.players) {
                player.onfinish = null;
                player.cancel();
            }
            this.players.length = 0;
            if (this.frame !== null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.animating = this.waiting = false;
        }

        reset(suppressTouch = true) {
            if (this.gesture && suppressTouch) this.reader.suppressRemainingTouch = true;
            ++this.epoch;
            this.cancelMotion();
            clearTimeout(this.prepareTimer);
            this.prepareTimer = null;
            this.preparing = false;
            this.gesture = null;
            this.offset = 0;
            this.visualSign = 0;
            this.programmatic = false;
            if (this.reader.el.pageStage) Object.assign(this.reader.el.pageStage.style,
                { transform: '', opacity: '', transition: '', willChange: '' });
            for (const slot of this.slots.values()) {
                slot.stage?.querySelectorAll('img').forEach(img => img.remove());
                slot.stage?.remove();
            }
            this.slots.clear();
        }

        schedule(delay = 120) {
            const r = this.reader;
            if (!r.isTouchDevice || !r.isOpen || !r.el.imgContainer?.firstChild) return;
            if (this.preparing || [-1, 1].every(direction =>
                !r.canTurnPage(direction) || this.slots.has(direction))) return;
            clearTimeout(this.prepareTimer);
            const epoch = this.epoch;
            this.prepareTimer = setTimeout(() => {
                this.prepareTimer = null;
                if (epoch !== this.epoch || !r.isOpen) return;
                this.preparing = true;
                // Decode the next group first, then the predecessor, yielding to
                // foreground rendering rather than decoding four originals at once.
                this.prepare(1).then(() => {
                    if (epoch === this.epoch) return this.prepare(-1);
                }).finally(() => {
                    if (epoch !== this.epoch) return;
                    this.preparing = false;
                });
            }, delay);
        }

        prepare(direction) {
            const r = this.reader;
            if (!r.isOpen || !r.canTurnPage(direction)) return Promise.resolve(null);
            const cached = this.slots.get(direction);
            if (cached) return cached.promise;
            const epoch = this.epoch;
            const slot = this.createSlot(direction);
            const { hint } = slot;
            slot.promise = (async () => {
                const target = direction < 0 ? await r.getPreviousPageGroupIndex()
                    : r.getNextPageGroupIndex();
                if (epoch !== this.epoch) return null;
                const result = await Toolbox.readerPageGroups.loadVisibleImages({
                    currentIndex: target, imgList: r.imgList, viewMode: r.effectiveViewMode,
                    loadImage: src => epoch === this.epoch ? r.loadImage(src) : Promise.resolve(null),
                    isWideImage: img => r.isWideImage(img)
                });
                if (epoch !== this.epoch || !result) return null;
                return this.fillSlot(slot, result, target, epoch);
            })().catch(() => null).then(ready => {
                if (!ready && epoch === this.epoch && hint) hint.textContent = '图片加载失败';
                return ready;
            });
            return slot.promise;
        }

        createSlot(direction) {
            const slot = { stage: null, hint: null, result: null };
            this.slots.set(direction, slot);
            if (!this.hasVisuals) return slot;
            const stage = document.createElement('div');
            stage.className = 'comic-page-stage comic-page-neighbor';
            stage.setAttribute('aria-hidden', 'true');
            const hint = document.createElement('span');
            hint.className = 'comic-page-loading';
            hint.textContent = '图片加载中…';
            stage.appendChild(hint);
            this.ensureStage().before(stage);
            Object.assign(slot, { stage, hint });
            this.write(this.offset);
            return slot;
        }

        async prepareDisplayImages(images, preserveParents = true) {
            // Previews preserve visible nodes; direct commits only clone repeats
            // within the destination spread, so one node can occupy both pages.
            const used = new Set(), clones = [];
            const prepared = images.map(img => {
                const duplicate = (preserveParents && img.parentElement) || used.has(img);
                used.add(img);
                if (!duplicate) return img;
                const clone = img.cloneNode(false);
                clones.push(clone);
                return clone;
            });
            await Promise.all(clones.map(img => img.decode().catch(() => {})));
            return prepared;
        }

        async fillSlot(slot, result, target, epoch) {
            const r = this.reader;
            if (!slot.stage) {
                slot.result = { ...result, index: target };
                return slot;
            }
            result.images = await this.prepareDisplayImages(result.images);
            if (epoch !== this.epoch) return null;
            const content = document.createElement('div');
            content.className = 'comic-swipe-images';
            content.style.flexDirection = r.isRightToLeft ? 'row-reverse' : 'row';
            const { sizes } = r.getImageDisplayLayout(result.images);
            result.images.forEach((img, i) => r.setupImg(img, sizes[i]));
            content.append(...result.images);
            slot.stage.replaceChildren(content);
            slot.result = { ...result, index: target };
            return slot;
        }

        async play(result, index, step, token) {
            const r = this.reader;
            const epoch = this.epoch;
            this.programmatic = true;
            this.width = r.viewportRect?.width || r.el.reader.clientWidth;
            const direction = Math.sign(step || index - r.displayedIndex) || 1;
            const slot = this.createSlot(direction);
            slot.promise = this.fillSlot(slot, result, index, epoch);
            await slot.promise;
            if (epoch !== this.epoch || token !== r.pageFlipToken || !r.isOpen) return;
            const side = direction * (r.isRightToLeft ? 1 : -1);
            this.animateTo(side * this.width, 0, () => this.commit(slot));
        }

        async commit(slot) {
            const r = this.reader;
            const result = slot.result;
            if (!slot.stage && new Set(result.images).size !== result.images.length) {
                const epoch = this.epoch;
                const motion = this.motion;
                const images = await this.prepareDisplayImages(result.images, false);
                if (epoch !== this.epoch || motion !== this.motion || !r.isOpen) return;
                result.images = images;
            }
            if (!slot.stage) {
                const step = result.index - r.displayedIndex;
                r.currentIndex = result.index;
                return r.render(true, step, result);
            }
            r.currentIndex = result.index;
            if (!this.programmatic) ++r.pageFlipToken;
            // Detach the preview before committing; commitImages schedules its
            // replacement once, with the new cache protections in place.
            this.reset();
            r.commitImages(result.images, 'immediate');
        }

        direction(offset) {
            return (offset > 0) !== this.reader.isRightToLeft ? -1 : 1;
        }

        get travelDistance() {
            return animationMode(this.reader) === 'parallel' ? this.width : BLEND_DISTANCE;
        }

        write(offset) {
            this.offset = offset;
            const stage = this.reader.el.pageStage;
            if (!stage) return;
            if (!this.hasVisuals) {
                stage.style.opacity = '1';
                stage.style.transform = 'none';
                for (const { stage: neighbor } of this.slots.values()) if (neighbor) neighbor.style.visibility = 'hidden';
                return;
            }
            const width = this.width || this.reader.viewportRect?.width || this.reader.el.reader.clientWidth;
            const mode = animationMode(this.reader);
            if (offset) this.visualSign = Math.sign(offset);
            const sign = this.visualSign || 0;
            const selected = this.direction(sign);
            // At article boundaries every style uses the same resistant nudge.
            const blend = mode !== 'parallel' && this.slots.has(selected);
            const progress = Math.min(1, Math.abs(offset) / this.travelDistance);
            // The two opacity ranges never overlap: halfway through the turn,
            // both stages are transparent and the selected reader background shows.
            const outgoing = Math.min(1, progress * 2);
            const incoming = Math.max(0, progress * 2 - 1);
            const shift = Toolbox.animations.FADE_SHIFT_DISTANCE;
            const active = this.gesture?.axis === 'x' || this.animating || this.waiting;
            stage.style.opacity = String(blend ? 1 - outgoing : 1);
            stage.style.transform = !blend ? `translate3d(${offset}px,0,0)`
                : mode === 'smooth' ? `translate3d(${sign * shift * outgoing}px,0,0) scale(${1 - 0.05 * outgoing})`
                : 'translate3d(0px,0,0)';
            for (const [direction, slot] of this.slots) {
                slot.stage.style.visibility = active && (!blend || (direction === selected && (progress > 0 || this.animating))) ? 'visible' : 'hidden';
                if (blend && direction !== selected) continue;
                const side = direction * (this.reader.isRightToLeft ? -1 : 1);
                slot.stage.style.opacity = String(blend ? incoming : 1);
                slot.stage.style.transform = !blend ? `translate3d(${offset + side * width}px,0,0)`
                    : mode === 'smooth' ? `translate3d(${-sign * shift * (1 - incoming)}px,0,0) scale(${0.95 + 0.05 * incoming})`
                    : 'translate3d(0px,0,0)';
            }
        }

        stopMotion(freeze = false) {
            if (freeze && this.animating) {
                const styles = getComputedStyle(this.reader.el.pageStage);
                if (animationMode(this.reader) === 'parallel' || !this.slots.has(this.direction(this.visualSign || this.offset))) {
                    this.offset = styles.transform === 'none' ? 0 : new DOMMatrixReadOnly(styles.transform).m41;
                } else {
                    const opacity = Number(styles.opacity);
                    const slot = this.slots.get(this.direction(this.visualSign));
                    const progress = opacity > 0 ? (1 - opacity) / 2
                        : (1 + Number(getComputedStyle(slot.stage).opacity)) / 2;
                    this.offset = this.visualSign * this.travelDistance * progress;
                }
            }
            this.cancelMotion();
            this.setStageStyle('transition', 'none');
            this.write(this.offset);
        }

        start(e) {
            const r = this.reader;
            if (this.programmatic) {
                r.currentIndex = r.displayedIndex;
                ++r.pageFlipToken;
                if (r.transitionEnabled === false) this.reset(false);
                else this.programmatic = false;
            }
            if (!r.el.imgContainer?.firstChild || r.currentIndex !== r.displayedIndex) return;
            if (r.transitionEnabled !== false) this.ensureStage();
            this.stopMotion(true);
            this.width = r.viewportRect?.width || r.el.reader.clientWidth;
            const touch = e.touches[0];
            const interrupted = Math.abs(this.offset) > 1;
            this.gesture = { x: touch.clientX, y: touch.clientY, origin: this.offset,
                distance: this.offset, offset: this.offset,
                deadZone: interrupted ? 0 : DRAG_THRESHOLD, axis: interrupted ? 'x' : null,
                samples: [{ x: touch.clientX, time: now() }] };
            // Keep the caught neighbor visible even while the finger is still.
            if (interrupted) this.write(this.offset);
            this.schedule(0);
        }

        move(e) {
            const g = this.gesture;
            if (!g) return false;
            const r = this.reader;
            const touch = e.touches[0];
            let dx = touch.clientX - g.x;
            const dy = touch.clientY - g.y;
            if (!g.axis) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_SLOP) return true;
                if (Math.abs(dy) > Math.abs(dx) * 1.2) g.axis = 'y';
                else if (Math.abs(dx) > Math.abs(dy) * 1.2) {
                    if (r.scale > 1.01) {
                        const scale = r.getRenderScale();
                        const limits = r.getPanLimits();
                        const nextX = r.initX + dx / scale;
                        const clampedX = r.clampPanValue(nextX, limits.maxX);
                        const excess = (nextX - clampedX) * scale;
                        if (Math.abs(excess) < AXIS_SLOP) return false;
                        r.translateX = clampedX;
                        r.translateY = r.clampPanValue(r.initY + dy / scale, limits.maxY);
                        r.applyTransform();
                        g.x = touch.clientX - excess;
                        dx = touch.clientX - g.x;
                    }
                    g.axis = 'x';
                    r.clearPendingTap();
                    r.cancelPreload();
                    r.setTransformTransition('none');
                    if (r.transitionEnabled !== false) this.setStageStyle('willChange', 'transform, opacity');
                } else return true;
            }
            if (g.axis === 'y') return r.scale <= 1.01;
            e.preventDefault();
            const distance = g.origin + dx;
            g.distance = distance;
            const raw = Math.sign(distance) * Math.max(0, Math.abs(distance) - g.deadZone) || 0;
            const direction = this.direction(raw);
            const canTurn = r.canTurnPage(direction);
            if (canTurn && !this.slots.has(direction)) this.prepare(direction);
            const offset = canTurn ? clamp(raw, -this.travelDistance, this.travelDistance)
                : Math.sign(raw) * 72 * (1 - Math.exp(-Math.abs(raw) / 180));
            const time = now();
            g.samples.push({ x: touch.clientX, time });
            g.samples = g.samples.filter(sample => time - sample.time <= 100);
            g.offset = offset;
            if (r.transitionEnabled === false) {
                this.offset = offset;
                return true;
            }
            if (this.frame === null) this.frame = requestAnimationFrame(() => {
                this.frame = null;
                this.write(g.offset);
            });
            return true;
        }

        animateTo(target, velocity, done) {
            this.stopMotion();
            const start = this.offset;
            const distance = Math.abs(target - start);
            const stage = this.reader.el.pageStage;
            if (!this.hasVisuals || !distance || !stage?.animate ||
                matchMedia('(prefers-reduced-motion: reduce)').matches) {
                this.write(target);
                done();
                return;
            }

            const sign = Math.sign(start || target);
            const neighbor = this.slots.get(this.direction(sign))?.stage;
            const blend = animationMode(this.reader) !== 'parallel' && neighbor;
            const middle = sign * BLEND_DISTANCE / 2;
            const crosses = blend && (start - middle) * (target - middle) < 0;
            const speed = 1 + Math.min(.35, Math.abs(velocity) * .15);
            const { FADE_ANIMATION_DURATION, FADE_SETTLE_DURATION, EXIT_EASING, ENTER_EASING } = Toolbox.animations;
            const motion = this.motion;
            this.animating = true;
            this.visualSign = sign;

            // Reuse the drag geometry for both tracks. Only read inline values,
            // so the browser can composite the entire release without a layout
            // flush, JS timers or a second animation at the midpoint.
            const tracks = [stage, neighbor].filter(Boolean).map(element => ({ element, frames: [] }));
            const sample = (position, offset, easing = 'linear') => {
                this.write(position);
                for (const { element, frames } of tracks) {
                    const { opacity, transform } = element.style;
                    frames.push({ opacity, transform, offset, easing });
                }
            };

            let duration;
            if (crosses) {
                const exit = Math.max(30, FADE_ANIMATION_DURATION * Math.abs(start - middle) / Math.abs(middle) / speed);
                const hold = 17;
                duration = exit + hold + FADE_SETTLE_DURATION / speed;
                sample(start, 0, EXIT_EASING);
                sample(middle, exit / duration);
                sample(middle, (exit + hold) / duration, ENTER_EASING);
            } else {
                const fraction = Math.min(1, distance / (blend ? Math.abs(middle) : this.width));
                const full = blend ? FADE_SETTLE_DURATION : 220;
                duration = Math.max(80, full * Math.sqrt(fraction) / speed);
                sample(start, 0, this.programmatic ? 'cubic-bezier(.3,0,.25,1)' : ENTER_EASING);
            }
            sample(target, 1);
            for (const { element, frames } of tracks) {
                this.players.push(element.animate(frames, { duration, fill: 'both' }));
            }
            this.players[0].onfinish = () => {
                if (motion !== this.motion) return;
                this.cancelMotion();
                done();
            };
        }

        end(e) {
            const g = this.gesture;
            if (!g) return false;
            if (e.type === 'touchcancel') {
                this.gesture = null;
                this.animateTo(0, 0, () => this.rest());
                return true;
            }
            if (g.axis !== 'x') {
                this.gesture = null;
                return g.axis === 'y' && this.reader.scale <= 1.01;
            }
            const finalTouch = e.changedTouches?.[0];
            if (finalTouch && finalTouch.clientX !== g.samples[g.samples.length - 1]?.x) {
                this.move({ touches: [finalTouch], preventDefault() {} });
            }
            e.preventDefault();
            if (this.frame !== null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.write(g.offset);
            const samples = g.samples.filter(sample => now() - sample.time <= 100);
            const first = samples[0], last = samples[samples.length - 1];
            const velocity = samples.length > 1 && last.time > first.time ? (last.x - first.x) / (last.time - first.time) : 0;
            const direction = this.direction(this.offset);
            const commit = this.reader.canTurnPage(direction) && releaseDecision(g.distance, velocity);
            this.gesture = null;
            this.reader.clearPendingTap();
            if (commit) void this.finishTurn(direction, velocity);
            else this.animateTo(0, velocity, () => this.rest());
            return true;
        }

        async finishTurn(direction, velocity) {
            let slot = this.slots.get(direction);
            if (!slot?.result) {
                const epoch = this.epoch, motion = this.motion;
                this.waiting = true;
                this.write(this.offset);
                slot = await this.prepare(direction);
                if (epoch !== this.epoch || motion !== this.motion || this.gesture) return;
            }
            if (!slot) {
                this.reader.showReaderMessage('图片加载失败，请重试', true);
                this.animateTo(0, 0, () => { this.reset(); this.schedule(); });
            } else if (!slot.stage) {
                await this.commit(slot);
            } else {
                this.animateTo(Math.sign(this.offset) * this.travelDistance, velocity, () => this.commit(slot));
            }
        }

        rest() {
            this.stopMotion();
            this.write(0);
            this.setStageStyle('willChange', '');
            this.reader.preloadImages();
        }
    }

    Toolbox.ReaderSwipe = ReaderSwipe;
    Toolbox.swipeReleaseDecision = releaseDecision;
})();

// ===== comic-reader-page-groups.js =====
// Bilibili Toolbox - reader page grouping helpers
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;

    function isWideImage(img, rotation = 0) {
        const isRotated90or270 = rotation === 90 || rotation === 270;
        const width = isRotated90or270 ? img.naturalHeight : img.naturalWidth;
        const height = isRotated90or270 ? img.naturalWidth : img.naturalHeight;
        return width > height * 1.2;
    }

    function getNextIndex({ currentIndex, total, step }) {
        const nextIndex = currentIndex + step;
        if (nextIndex >= 0 && nextIndex < total) return nextIndex;
        return currentIndex + Math.sign(step);
    }

    async function getPreviousIndex({ currentIndex, viewMode, loadImage, isWideImage: isWideImageForReader }) {
        const prevIndex = currentIndex - 1;
        if (prevIndex <= 0) return Math.max(0, prevIndex);
        if (viewMode === 'single') return prevIndex;
        if (viewMode === 'double') return Math.max(0, currentIndex - 2);

        const prevImg = await loadImage(prevIndex);
        if (prevImg && isWideImageForReader(prevImg)) return prevIndex;
        return Math.max(0, currentIndex - 2);
    }

    async function loadVisibleImages({ currentIndex, imgList, viewMode, loadImage, isWideImage: isWideImageForReader }) {
        const first = loadImage(imgList[currentIndex]);
        // Explicit double-page mode already needs both images; do not make the
        // second original wait for the first one's network and decode work.
        const second = viewMode === 'double' && currentIndex + 1 < imgList.length
            ? loadImage(imgList[currentIndex + 1]) : null;
        const img1 = await first;
        if (!img1) return null;

        const canUseDoubleMode = viewMode === 'double' || (viewMode === 'auto' && !isWideImageForReader(img1));
        if (!canUseDoubleMode || currentIndex + 1 >= imgList.length) {
            return { images: [img1] };
        }

        const img2 = await (second || loadImage(imgList[currentIndex + 1]));
        if (!img2) return { images: [img1] };

        const images = viewMode === 'auto' && isWideImageForReader(img2) ? [img1] : [img1, img2];
        return { images };
    }

    Toolbox.readerPageGroups = {
        isWideImage,
        getNextIndex,
        getPreviousIndex,
        loadVisibleImages
    };
})();

// ===== comic-reader-interactions.js =====
// Bilibili Toolbox - reader interaction bindings
(function() {
    'use strict';

    if (!window.BilibiliToolbox?.animations) throw new Error('BilibiliToolbox: animations.js not loaded');
    if (!window.BilibiliToolbox?.readerPreferences) throw new Error('BilibiliToolbox: reader-preferences.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const definitions = Toolbox.readerPreferences.definitions;
    const SCALE_STEP = 0.1;

    function stop(handler) {
        return (event) => {
            event.stopPropagation();
            handler(event);
        };
    }

    function bindReaderInteractions(reader) {
        const on = (...args) => reader.eventBag.on(...args);
        const el = reader.el;

        [el.controls, el.settingsControls, el.settingsPanel].forEach(control => {
            on(control, 'mouseenter', () => reader.showControls());
            on(control, 'mouseleave', () => reader.scheduleHideControls());
        });
        on(el.reader, 'mouseleave', () => reader.scheduleHideControls());
        // Invisible toolbars cannot receive mouseenter. Wake from the canvas instead.
        on(el.reader, 'pointermove', event => {
            if (event.pointerType !== 'mouse' || reader.isDragging || reader.isSelectingScreenshot ||
                reader.controlsVisible || reader.isThumbnailsVisible()) return;
            reader.showControls();
            reader.scheduleHideControls();
        });
        on(el.settingsPanel, 'keydown', event => {
            if (event.key !== 'Escape') event.stopPropagation();
        });

        el.leftBtn.onclick = (event) => reader.turnFromSide(event, -1);
        el.rightBtn.onclick = (event) => reader.turnFromSide(event, 1);

        el.offsetIncBtn.onclick = (event) => reader.offsetPage(event, reader.isRightToLeft ? 1 : -1);
        el.offsetDecBtn.onclick = (event) => reader.offsetPage(event, reader.isRightToLeft ? -1 : 1);

        for (const [key, { button }] of Object.entries(definitions)) {
            if (button) el[button].onclick = stop(() => reader.cyclePreference(key));
        }
        for (const button of el.themes.children) {
            on(button, 'click', stop(() => reader.setPreference('interfaceTheme', button.dataset.theme)));
        }
        el.settingsBtn.onclick = stop(() => reader.toggleSettingsPanel());
        el.thumbnailsBtn.onclick = stop(() => reader.toggleThumbnails());

        el.resetViewBtn.onclick = stop(() => reader.resetTransform());
        el.screenshotBtn.onclick = stop(() => reader.startScreenshotSelection());
        el.fullScreenBtn.onclick = stop(() => reader.toggleFullscreen());

        el.rotateBtn.onclick = stop(() => {
            reader.rotation = (reader.rotation + 90) % 360;
            reader.syncRotateButton();
            reader.render(false);
        });

        el.closeBtn.onclick = () => reader.close();
        el.returnBtn.onclick = () => reader.close();
        el.retryBtn.onclick = () => reader.retryLoad();

        el.selectionCancelBtn.onclick = () => reader.cancelScreenshotSelection();
        el.selectionFullBtn.onclick = () => reader.selectFullScreenshot();
        el.selectionCopyBtn.onclick = () => { void reader.saveSelectionScreenshot('copy'); };
        el.selectionDownloadBtn.onclick = () => { void reader.saveSelectionScreenshot('download'); };
        on(el.selectionToolbar, 'keydown', event => {
            if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation();
        });
        on(el.selectionOverlay, 'pointerdown', reader.handleSelectionPointerDown);
        on(el.selectionOverlay, 'pointermove', reader.handleSelectionPointerMove);
        on(el.selectionOverlay, 'pointerup', reader.handleSelectionPointerUp);
        on(el.selectionOverlay, 'pointercancel', reader.handleSelectionPointerUp);
        on(el.selectionOverlay, 'lostpointercapture', reader.handleSelectionPointerUp);
        on(el.reader, 'pointerdown', reader.handleSettingsOutsidePointerDown, true);

        on(el.imgContainer, 'wheel', (event) => {
            event.preventDefault();
            reader.animateTransform();
            reader.zoomAt(event.clientX, event.clientY, reader.scale + (event.deltaY > 0 ? -SCALE_STEP : SCALE_STEP));
        }, { passive: false });

        on(el.imgContainer, 'dblclick', (event) => {
            event.preventDefault();
            reader.toggleZoomAt(event.clientX, event.clientY);
        });

        on(el.imgContainer, 'mousedown', (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            reader.setTransformTransition('none');
            reader.isDragging = true;
            reader.initX = reader.translateX;
            reader.initY = reader.translateY;
            reader.startX = event.clientX;
            reader.startY = event.clientY;
            el.imgContainer.classList.add('is-grabbing');
        });

        on(el.imgContainer, 'mouseleave', () => {
            reader.isDragging = false;
            el.imgContainer.classList.remove('is-grabbing');
        });

        on(document, 'mousemove', reader.handleMouseMove);
        on(document, 'mouseup', reader.handleMouseUp);
        on(document, 'fullscreenchange', reader.handleFullscreenChange);
        on(window, 'keydown', reader.handleKeyDown);
        on(window, 'resize', reader.handleResize);

        on(el.reader, 'touchstart', reader.handleTouchStart, { passive: false });
        on(el.reader, 'touchmove', reader.handleTouchMove, { passive: false });
        on(el.reader, 'touchend', reader.handleTouchEnd, { passive: false });
        on(el.reader, 'touchcancel', reader.handleTouchEnd, { passive: false });
        reader.showControls();
    }

    Toolbox.readerInteractions = {
        bind: bindReaderInteractions
    };
})();

// ===== reader-image-loader.js =====
// Bilibili Toolbox - article image cache and ordered preloading
(function() {
    'use strict';
    const Toolbox = window.BilibiliToolbox;

    class ReaderImageLoader {
        constructor(reader) {
            this.reader = reader;
            this.imageCache = new Map();
            this.preloadToken = 0;
            this.preloadTimer = null;
            this.preloadActive = null;
            this.preloadList = [];
            this.preloadIndex = 0;
        }

        loadImage(src, preload = false) {
            if (!(this.reader.isOpen || this.reader.isPreparing) || !src) return Promise.resolve(null);
            const cached = this.imageCache.get(src);
            if (cached) {
                if (!preload) cached.image.fetchPriority = 'high';
                // A browser may discard a cached original's decoded frame under
                // memory pressure. Prepare it again before touching the viewport.
                if (!preload && cached.settled) return this.prepareCachedFrame(cached);
                return cached.promise;
            }

            const img = new Image();
            const entry = { image: img, promise: null, settled: false, released: false };
            img.decoding = 'async';
            img.fetchPriority = preload ? 'low' : 'high';
            entry.promise = new Promise((resolve) => {
                entry.release = () => {
                    if (entry.released) return;
                    entry.released = true;
                    entry.releaseFrame?.();
                    // Detach first: browser image-loader bookkeeping can retain
                    // an image after cancellation; it must not retain the UI tree.
                    Toolbox.releaseImage(img);
                    resolve(null); // Also unblock a network/decode wait on close.
                };
                img.onload = async () => {
                    // onload can precede the first decoded frame of a large original.
                    try { await img.decode?.(); } catch (_) { /* onload already succeeded. */ }
                    if (entry.released) return;
                    entry.settled = true;
                    img.onload = img.onerror = null;
                    resolve(img);
                };
                img.onerror = () => {
                    if (this.imageCache.get(src) === entry) this.imageCache.delete(src);
                    entry.release();
                };
            });
            this.imageCache.set(src, entry);
            img.src = src;
            return entry.promise;
        }

        prepareCachedFrame(entry) {
            if (entry.framePromise) return entry.framePromise;
            entry.framePromise = new Promise(resolve => {
                entry.releaseFrame = () => resolve(null);
                Promise.resolve().then(() => entry.released ? null : entry.image.decode?.())
                    .catch(() => { /* A successfully loaded image remains usable. */ })
                    .then(() => resolve(entry.released ? null : entry.image));
            }).finally(() => {
                entry.framePromise = null;
                entry.releaseFrame = null;
            });
            return entry.framePromise;
        }

        releaseCachedImage(src) {
            const entry = this.imageCache.get(src);
            this.imageCache.delete(src);
            entry?.release();
        }

        cancelPreload() {
            this.preloadToken += 1;
            clearTimeout(this.preloadTimer);
            this.preloadTimer = null;
        }

        preloadImages(delay = 800) {
            this.cancelPreload();
            const { isOpen, isPreparing, imgList } = this.reader;
            if (!(isOpen || isPreparing) || !imgList.length) return;
            if (this.preloadList !== imgList) {
                if (imgList.length !== this.preloadList.length ||
                    !imgList.every((src, i) => src === this.preloadList[i])) {
                    this.preloadIndex = 0;
                }
                this.preloadList = imgList;
            }
            if (this.preloadIndex >= imgList.length) return;
            const token = this.preloadToken;
            let index = this.preloadIndex;
            const next = async () => {
                this.preloadTimer = null;
                // A previous navigation may still be decoding one background
                // image. Never start a second speculative decode alongside it.
                if (this.preloadActive) await this.preloadActive;
                if (token !== this.preloadToken) return;
                index = Math.max(index, this.preloadIndex);
                const start = index;
                while (index < imgList.length && this.imageCache.get(imgList[index])?.settled) index++;
                if (start === this.preloadIndex) this.preloadIndex = index;
                if (index >= imgList.length) return;
                // An unfinished foreground request also belongs to this ordered
                // queue: wait for its decode before advancing to the next page.
                const pending = this.loadImage(imgList[index], true);
                this.preloadActive = pending;
                const loaded = await pending;
                if (this.preloadActive === pending) this.preloadActive = null;
                // Retry an unsuccessful page on the next schedule. This pass can
                // still prepare every page after it.
                if (loaded && this.preloadList === imgList && this.preloadIndex === index) this.preloadIndex++;
                index++;
                if (token === this.preloadToken && index < imgList.length) {
                    this.preloadTimer = setTimeout(next, 120);
                }
            };
            // Let the visible page and its transition finish before background
            // decoding competes for memory bandwidth. Yield between originals.
            this.preloadTimer = setTimeout(next, delay);
        }

        release(all) {
            this.cancelPreload();
            for (const [src, entry] of this.imageCache) {
                if (all || !entry.settled) this.releaseCachedImage(src);
            }
            this.preloadActive = null;
            if (all) {
                this.preloadList = [];
                this.preloadIndex = 0;
            }
        }
    }
    Toolbox.ReaderImageLoader = ReaderImageLoader;
})();

// ===== comic-reader.js =====
// Bilibili Toolbox - Comic Reader
(function() {
    'use strict';

    // ============ 常量定义 ============
    const MOBILE_BREAKPOINT = 768;
    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');
    if (!window.BilibiliToolbox?.storage) throw new Error('BilibiliToolbox: storage-service.js not loaded');
    if (!window.BilibiliToolbox?.comicImages) throw new Error('BilibiliToolbox: comic-reader-images.js not loaded');
    if (!window.BilibiliToolbox?.animations) throw new Error('BilibiliToolbox: animations.js not loaded');
    if (!window.BilibiliToolbox?.readerPreferences) throw new Error('BilibiliToolbox: reader-preferences.js not loaded');
    if (!window.BilibiliToolbox?.readerScreenshot) throw new Error('BilibiliToolbox: reader-screenshot.js not loaded');
    if (!window.BilibiliToolbox?.readerTransform) throw new Error('BilibiliToolbox: reader-transform.js not loaded');
    if (!window.BilibiliToolbox?.readerSelection) throw new Error('BilibiliToolbox: reader-selection.js not loaded');
    if (!window.BilibiliToolbox?.readerDom) throw new Error('BilibiliToolbox: reader-dom.js not loaded');
    if (!window.BilibiliToolbox?.readerThumbnails) throw new Error('BilibiliToolbox: reader-thumbnails.js not loaded');
    if (!window.BilibiliToolbox?.readerSettings) throw new Error('BilibiliToolbox: reader-settings.js not loaded');
    if (!window.BilibiliToolbox?.readerTouch) throw new Error('BilibiliToolbox: reader-touch.js not loaded');
    if (!window.BilibiliToolbox?.ReaderSwipe) throw new Error('BilibiliToolbox: reader-swipe.js not loaded');
    if (!window.BilibiliToolbox?.readerPageGroups) throw new Error('BilibiliToolbox: comic-reader-page-groups.js not loaded');
    if (!window.BilibiliToolbox?.ReaderImageLoader) throw new Error('BilibiliToolbox: reader-image-loader.js not loaded');
    if (!window.BilibiliToolbox?.readerInteractions) throw new Error('BilibiliToolbox: comic-reader-interactions.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    const Shared = window.Shared;
    const bilibiliDom = Toolbox.bilibiliDom;
    const animations = Toolbox.animations;
    const comicImages = Toolbox.comicImages;
    const readerPreferences = Toolbox.readerPreferences;
    const readerScreenshot = Toolbox.readerScreenshot;
    const readerTransform = Toolbox.readerTransform;
    const readerSelection = Toolbox.readerSelection;
    const readerDom = Toolbox.readerDom;
    const readerPageGroups = Toolbox.readerPageGroups;
    const readerInteractions = Toolbox.readerInteractions;
    // ============ 漫画模式功能 ============

    class BiliComicReader {
        constructor() {
            Object.assign(this, readerPreferences.load());
            // 状态管理
            this.imgList = [];
            this.currentIndex = 0;
            this.displayedIndex = 0;
            this.resumePage = null;
            this.loadTimer = null;
            this.renderViewMode = null;
            this.scale = 1;
            this.fitScale = 1;
            this.sharpDisplayFitRatio = 1;
            this.translateX = 0;
            this.translateY = 0;
            this.hideTimer = null;
            this.messageTimer = null;
            this.rotation = 0;
            this.activePageCount = 1;
            this.controlsVisible = true;
            this.isTouchDevice = Shared.isTouchLikeDevice();
            this.isSelectingScreenshot = false;
            this.selectionDrag = null;
            this.selectionStart = null;
            this.selectionCurrent = null;
            this.selectionWasControlsVisible = true;
            this.pageFlipToken = 0;
            this.transformTransitionTimer = null;
            this.isOpen = false;
            this.isPreparing = false;
            this.entryImageObserver = null;
            this.entryImageTimer = null;
            this.entryButton = null;
            this.screenshotTask = null;
            this.resizeFrame = null;

            // 拖拽状态
            this.isDragging = false;
            this.startX = 0;
            this.startY = 0;
            this.initX = 0;
            this.initY = 0;


            // DOM 元素引用
            this.el = {};
            this.imageLoader = new Toolbox.ReaderImageLoader(this);
            this.eventBag = null;

            readerTransform.attach(this);
            readerSelection.attach(this);
            readerDom.attach(this);
            Toolbox.readerThumbnails.attach(this);
            Toolbox.readerSettings.attach(this);
            Toolbox.readerTouch.attach(this);
            this.swipe = new Toolbox.ReaderSwipe(this);

            // Mixins bind their own methods; only core handlers need binding here.
            ['handleKeyDown', 'handleFullscreenChange', 'handleResize'].forEach(name => {
                this[name] = this[name].bind(this);
            });
        }

        // 1. 初始化入口按钮
        init() {
            if (this.entryButton) return;
            const entryBtn = document.createElement('button');
            this.entryButton = entryBtn;
            entryBtn.appendChild(Toolbox.icon('book'));
            entryBtn.title = '打开漫画阅读器';
            entryBtn.setAttribute('aria-label', '打开漫画阅读器');
            entryBtn.className = `comic-entry-btn${this.isTouchDevice ? ' comic-entry-btn-touch' : ''}`;
            document.body.appendChild(entryBtn);

            entryBtn.onclick = () => this.start();
            this.prepareImages();
        }

        // Some articles add more image URLs after the entry button appears.
        prepareImages() {
            if (this.isOpen || this.isPreparing) return;
            this.isPreparing = true;
            this.currentIndex = 0;
            this.displayedIndex = 0;
            const refresh = () => {
                this.entryImageTimer = null;
                if (!this.isPreparing) return;
                const images = this.collectReaderImages();
                if (images.length === this.imgList.length && images.every((src, i) => src === this.imgList[i])) return;
                this.imgList = images;
                this.preloadImages(0);
            };
            this.entryImageObserver = new MutationObserver(() => {
                if (this.entryImageTimer !== null) return;
                this.entryImageTimer = setTimeout(refresh, 50);
            });
            this.entryImageObserver.observe(document.body, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: comicImages.IMAGE_ATTRS
            });
            refresh();
        }

        stopPreparingImages() {
            this.isPreparing = false;
            this.entryImageObserver?.disconnect();
            this.entryImageObserver = null;
            clearTimeout(this.entryImageTimer);
            this.entryImageTimer = null;
        }

        // 2. 启动阅读器
        start() {
            if (this.isOpen || !shouldInitComicReader()) return;
            this.imgList = this.collectReaderImages();

            if (this.imgList.length === 0) return alert('\u672a\u627e\u5230\u6f2b\u753b\u56fe\u7247');

            this.isOpen = true;
            this.suppressRemainingTouch = false;
            this.singleTouchActive = false;
            this.stopPreparingImages();
            // Only a committed page can be resumed. The instance belongs to one article.
            const position = this.resumePage ? this.imgList.indexOf(this.resumePage.src) : -1;
            this.currentIndex = position >= 0 ? position : Math.min(this.resumePage?.index ?? 0, this.imgList.length - 1);
            this.displayedIndex = this.currentIndex;
            this.activePageCount = 1;
            this.isDragging = false;

            // 隐藏收藏夹悬浮按钮
            const favBtn = document.getElementById('bilibili-fav-float-btn');
            if (favBtn) favBtn.style.display = 'none';

            this.eventBag = Toolbox.createEventBag();
            this.createUI();
            this.bindEvents();
            this.el.reader.focus({ preventScroll: true });
            this.render();
        }

        collectReaderImages() {
            return comicImages.collectImages({ preserveBiliSuffix: this.imageRenderMode === 'smooth' });
        }

        refreshImagesForRenderMode() {
            if (!this.isOpen) return;
            const images = this.collectReaderImages();
            if (images.length === 0) return;
            this.imgList = images;
            this.currentIndex = Math.min(this.currentIndex, this.imgList.length - 1);
            this.render(false);
        }

        // Bind reader controls and input events.
        bindEvents() {
            readerInteractions.bind(this);
        }

        toggleFullscreen() {
            if (!this.el.reader?.requestFullscreen || document.fullscreenEnabled === false) {
                this.showReaderMessage('\u5f53\u524d\u6d4f\u89c8\u5668\u4e0d\u652f\u6301\u7f51\u9875\u5168\u5c4f', true, 2600);
                return;
            }
            if (!document.fullscreenElement) {
                this.el.reader.requestFullscreen().catch(() => {
                    this.showReaderMessage('\u5168\u5c4f\u5f00\u542f\u5931\u8d25\uff0c\u53ef\u80fd\u53d7\u6d4f\u89c8\u5668\u9650\u5236', true, 2600);
                });
            } else {
                document.exitFullscreen().catch(() => {
                    this.showReaderMessage('\u9000\u51fa\u5168\u5c4f\u5931\u8d25', true, 2200);
                });
            }
        }

        get effectiveViewMode() {
            if (this.viewMode !== 'adaptive') return this.viewMode;
            return window.innerWidth < MOBILE_BREAKPOINT ? 'single' : 'double';
        }

        applyResponsiveLayout() {
            this.el.reader.classList.toggle('reader-compact', window.innerWidth < MOBILE_BREAKPOINT || this.isTouchDevice);
            this.layoutCurrentImages();
            this.applyTransform();
        }

        setControlsVisible(visible) {
            this.controlsVisible = visible;
            for (const panel of [this.el.controls, this.el.settingsControls]) {
                if (!visible && panel.contains(document.activeElement)) this.el.reader.focus({ preventScroll: true });
                panel.inert = !visible;
                panel.classList.toggle('is-hidden', !visible);
            }
            if (!visible) {
                this.hideSettingsPanel();
                this.hideThumbnails();
            }
        }

        showControls() {
            if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = null; }
            if (!this.controlsVisible) this.setControlsVisible(true);
        }

        hideControls() {
            this.setControlsVisible(false);
        }

        scheduleHideControls() {
            if (this.isSettingsPanelVisible() || this.isThumbnailsVisible()) return;
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.hideTimer = setTimeout(() => {
                if (this.el.reader.querySelector('button:focus-visible') ||
                    this.isSettingsPanelVisible() || this.isThumbnailsVisible()) return;
                this.hideControls();
            }, this.isTouchDevice ? 1000 : 500);
        }

        showReaderMessage(text, isError = false, duration = 2200) {
            if (!this.el.toast) return;
            if (this.messageTimer) clearTimeout(this.messageTimer);
            this.el.toast.classList.toggle('is-error', isError);
            this.el.toast.classList.add('is-visible');
            this.el.toast.textContent = text;
            this.messageTimer = setTimeout(() => { this.el.toast.classList.remove('is-visible'); }, duration);
        }

        handleResize() {
            if (!this.isOpen || this.resizeFrame !== null) return;
            this.resizeFrame = window.requestAnimationFrame(() => {
                this.resizeFrame = null;
                if (!this.isOpen) return;
                animations.cancel(this.el.imgContainer, true);
                this.swipe?.reset();
                this.applyResponsiveLayout();
                if (this.isSelectingScreenshot) {
                    this.realignSelection();
                    return;
                }
                if (this.viewMode === 'adaptive' && this.renderViewMode !== this.effectiveViewMode) {
                    this.render(false);
                    return;
                }
                this.swipe?.schedule();
            });
        }

        getVisibleImageDescriptors() {
            const readerRect = this.el.reader.getBoundingClientRect();
            return Array.from(this.el.imgContainer.querySelectorAll('img'))
                .map(img => {
                    const rect = img.getBoundingClientRect();
                    return { src: img.currentSrc || img.src, x: rect.left - readerRect.left, y: rect.top - readerRect.top, width: rect.width, height: rect.height };
                })
                .filter(item => item.src && item.width > 0 && item.height > 0);
        }

        async captureScreenshot(selectionRect, action = 'download') {
            return readerScreenshot.capture(this, selectionRect, this.getVisibleImageDescriptors(), action);
        }

        clearLoadPanel() {
            clearTimeout(this.loadTimer);
            this.loadTimer = null;
            if (this.el.loadPanel) this.el.loadPanel.hidden = true;
        }

        showLoadPanel(message, retry) {
            const { loadPanel, loadText, retryBtn } = this.el;
            loadText.textContent = message;
            retryBtn.hidden = !retry;
            loadPanel.hidden = false;
        }

        retryLoad() {
            if (!this.isOpen || this.el.loadPanel.hidden || this.el.retryBtn.hidden) return;
            // Don't rejoin a stalled request. Keep the decoded half of a spread.
            const count = this.effectiveViewMode === 'single' ? 1 : 2;
            for (const src of this.imgList.slice(this.currentIndex, this.currentIndex + count)) {
                const entry = this.imageCache.get(src);
                if (entry && !entry.settled) this.imageLoader.releaseCachedImage(src);
            }
            this.el.reader.focus({ preventScroll: true });
            this.render(false);
        }

        // Keep the current page visible until the next group is decoded.
        async render(animate = true, step = 0, prepared = null) {
            this.swipe?.reset();
            const container = this.el.imgContainer;
            if (!container) return;
            const renderIndex = this.currentIndex;
            const transitionToken = ++this.pageFlipToken;
            const isCurrent = () => transitionToken === this.pageFlipToken &&
                container === this.el.imgContainer && renderIndex === this.currentIndex;
            this.cancelPreload();
            if (animate && this.animationMode !== 'parallel') animations.prepare(container);
            else animations.cancel(container);
            this.applyTransform();
            this.renderViewMode = this.effectiveViewMode;
            this.clearLoadPanel();
            if (!container.firstChild && this.el.loadPanel) {
                this.loadTimer = setTimeout(() => {
                    if (!isCurrent()) return;
                    this.showLoadPanel(`正在加载第 ${renderIndex + 1} 页，共 ${this.imgList.length} 页…`, false);
                    this.loadTimer = setTimeout(() => {
                        if (isCurrent()) this.showLoadPanel('加载时间较长，可以继续等待或重试', true);
                    }, 7700);
                }, 300);
            }
            const result = prepared || await this.loadImages(renderIndex, isCurrent);
            if (!isCurrent()) return;
            this.clearLoadPanel();
            if (!result) {
                if (container.firstChild) {
                    this.currentIndex = this.displayedIndex;
                    this.showReaderMessage('图片加载失败，请重试', true);
                } else {
                    this.showLoadPanel(`第 ${renderIndex + 1} 页加载失败，请检查网络后重试`, true);
                }
                this.preloadImages();
                return;
            }
            if (animate && this.animationMode === 'parallel' && container.firstChild &&
                !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                await this.swipe.play(result, renderIndex, step, transitionToken);
                return;
            }
            const direction = step ? Math.sign(step) * (this.isRightToLeft ? 1 : -1) : 1;
            animations.runTransition({
                animate,
                imgContainer: container,
                animationMode: this.animationMode,
                direction,
                getTransform: () => this.getTransformStyle(),
                getShiftedTransform: (screenTranslateX) => this.getTransformStyle(screenTranslateX),
                commit: mode => {
                    if (isCurrent()) this.commitImages(result.images, mode, direction);
                }
            });
        }

        // 6. 智能图片加载逻辑（决定单双页）
        loadImages(renderIndex, isCurrent) {
            return readerPageGroups.loadVisibleImages({
                currentIndex: renderIndex,
                imgList: this.imgList,
                viewMode: this.effectiveViewMode,
                loadImage: (src) => isCurrent() ? this.loadImage(src) : Promise.resolve(null),
                isWideImage: (img) => this.isWideImage(img)
            });
        }

        get imageCache() { return this.imageLoader.imageCache; }
        loadImage(src, preload = false) { return this.imageLoader.loadImage(src, preload); }
        cancelPreload() { this.imageLoader.cancelPreload(); }
        preloadImages(delay) { this.imageLoader.preloadImages(delay); }

        isWideImage(img) {
            return readerPageGroups.isWideImage(img, this.rotation);
        }

        commitImages(images, animationMode, transitionDirection = 0) {
            const reopening = !this.el.imgContainer.firstChild && this.resumePage && this.currentIndex > 0 &&
                this.resumePage.src === this.imgList[this.currentIndex];
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.transformTransitionTimer = null;
            this.el.imgContainer.style.transition = 'none';
            this.scale = 1;
            this.translateX = this.translateY = 0;
            this.lastTapTime = 0;
            this.clearPendingTap();
            this.layoutCurrentImages(images);
            this.el.imgContainer.replaceChildren(...images);
            if (this.el.screenshotBtn) this.el.screenshotBtn.disabled = false;
            this.updatePageInfo(images.length);
            animations.finishRender(
                this.el.imgContainer,
                animationMode,
                transitionDirection,
                () => this.applyTransform(),
                () => this.getTransformStyle(),
                (screenTranslateX) => this.getTransformStyle(screenTranslateX)
            );
            this.displayedIndex = this.currentIndex;
            this.resumePage = { index: this.displayedIndex, src: this.imgList[this.displayedIndex] };
            if (reopening) this.showReaderMessage(`已回到第 ${this.displayedIndex + 1} 页`);
            this.syncThumbnailSelection();
            this.preloadImages();
            this.swipe?.schedule(animationMode === 'immediate' ? 120 : animations.FADE_SETTLE_DURATION + 50);
        }

        // 辅助：设置图片样式
        setupImg(img, { width, height }) {
            const rotated = this.rotation === 90 || this.rotation === 270;
            img.style.objectFit = 'contain';
            img.style.transformOrigin = 'center center';
            img.style.imageRendering = 'auto';

            img.style.width = `${rotated ? height : width}px`;
            img.style.height = `${rotated ? width : height}px`;
            img.style.maxWidth = 'none';
            img.style.maxHeight = 'none';

            // A rotated flex item still occupies its unrotated layout box.
            // Compensate so two sideways pages neither overlap nor escape the fit.
            const rotationMargin = rotated ? (width - height) / 2 : 0;
            img.style.margin = `${-rotationMargin}px ${rotationMargin}px`;

            img.style.transform = this.rotation ? `rotate(${this.rotation}deg)` : '';
        }

        turnFromSide(e, side) {
            return this.turnPage(e, this.isRightToLeft ? -side : side);
        }

        async turnPage(e, direction) {
            e?.stopPropagation?.();
            if (!this.canTurnPage(direction)) return;
            const requestIndex = this.currentIndex;
            const token = this.pageFlipToken;
            const nextIndex = direction < 0
                ? await this.getPreviousPageGroupIndex()
                : this.getNextPageGroupIndex();
            if (!this.isOpen || token !== this.pageFlipToken || requestIndex !== this.currentIndex) return;
            if (nextIndex !== requestIndex) this.jumpToImage(nextIndex);
        }

        offsetPage(e, step) {
            e?.stopPropagation?.();
            this.jumpToImage(this.currentIndex + step);
        }

        jumpToImage(index) {
            if (!this.isOpen || !Number.isInteger(index) || index < 0 || index >= this.imgList.length) return;
            if (index === this.currentIndex && this.el.imgContainer?.firstChild) return;
            const step = index - this.currentIndex;
            this.currentIndex = index;
            return this.render(true, step);
        }

        getNextPageGroupIndex() {
            return readerPageGroups.getNextIndex({
                currentIndex: this.currentIndex,
                total: this.imgList.length,
                step: this.activePageCount
            });
        }

        getPreviousPageGroupIndex() {
            const sources = this.imgList;
            return readerPageGroups.getPreviousIndex({
                currentIndex: this.currentIndex,
                viewMode: this.effectiveViewMode,
                loadImage: (imageIndex) => this.loadImage(sources[imageIndex]),
                isWideImage: (img) => this.isWideImage(img)
            });
        }

        canTurnPage(direction) {
            if (direction > 0) return this.currentIndex + this.activePageCount < this.imgList.length;
            if (direction < 0) return this.currentIndex > 0;
            return false;
        }

        updatePageInfo(step) {
            this.activePageCount = step;
            const total = this.imgList.length;
            const range = step === 1
                ? `${this.currentIndex + 1} / ${total}`
                : `${this.currentIndex + 1}-${this.currentIndex + step} / ${total}`;
            this.el.thumbnailsBtn.title = `缩略图导航（${range}）`;
            this.el.thumbnailsBtn.setAttribute('aria-description', range);
        }

        updateDirection() {
            this.swipe?.reset();
            this.panGeometry = null;
            if (this.el.imgContainer) this.el.imgContainer.style.flexDirection = this.isRightToLeft ? 'row-reverse' : 'row';
            this.swipe?.schedule();
        }

        // 全局事件处理函数

        handleFullscreenChange() {
            this.syncFullscreenButton();
            this.handleResize();
        }

        handleKeyDown(e) {
            if (this.isThumbnailsVisible() || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
            if (e.key === 'Tab') {
                if (!this.isSelectingScreenshot) this.showControls();
                const focusable = [...this.el.reader.querySelectorAll('button:enabled, input:enabled')]
                    .filter(node => !node.closest('[inert]') && node.getClientRects().length &&
                        getComputedStyle(node).visibility !== 'hidden');
                const edge = e.shiftKey ? focusable[0] : focusable.at(-1);
                if (document.activeElement === edge || document.activeElement === this.el.reader) {
                    e.preventDefault();
                    (e.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
                }
                return;
            }
            if (this.isSelectingScreenshot) {
                if (e.key === 'Escape') this.cancelScreenshotSelection();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    void this.saveSelectionScreenshot('download');
                }
                return;
            }
            if (e.key === 'Escape' && this.isSettingsPanelVisible()) {
                this.hideSettingsPanel();
                return;
            }
            if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') this.turnFromSide(e, -1);
            else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') this.turnFromSide(e, 1);
            else if (e.key.toLowerCase() === 's' && this.el.imgContainer.firstChild) this.startScreenshotSelection();
            else if (e.key === 'Escape') this.close();
        }

        // 清理并关闭
        close(forceRelease = false) {
            this.swipe?.reset();
            this.isOpen = false;
            this.clearLoadPanel();
            this.stopPreparingImages();
            if (this.resizeFrame !== null) window.cancelAnimationFrame(this.resizeFrame);
            this.resizeFrame = null;
            if (this.hideTimer) clearTimeout(this.hideTimer);
            if (this.messageTimer) clearTimeout(this.messageTimer);
            this.hideTimer = this.messageTimer = null;
            this.clearPendingTap();
            this.pageFlipToken += 1;
            animations.cancel(this.el.imgContainer);
            this.screenshotTask?.cancel();
            this.screenshotTask = null;
            if (this.transformTransitionTimer) clearTimeout(this.transformTransitionTimer);
            this.transformTransitionTimer = null;
            this.cancelScreenshotSelection(false);
            this.hideSettingsPanel();
            this.hideThumbnails();

            if (this.eventBag) {
                this.eventBag.cleanup();
                this.eventBag = null;
            }

            if (this.el.reader) {
                for (const element of Object.values(this.el)) element.onclick = null;
                this.el.imgContainer?.replaceChildren();
                this.el.reader.remove();
                this.el = {};
                if (!forceRelease) this.entryButton?.focus({ preventScroll: true });
            }
            this.imageLoader.release(forceRelease);
            this.imgList = [];
            this.selectionStart = this.selectionCurrent = null;
            this.panGeometry = this.viewportRect = null;
            this.isDragging = false;

            // 显示收藏夹悬浮按钮
            const favBtn = document.getElementById('bilibili-fav-float-btn');
            if (favBtn) favBtn.style.display = '';
        }

        destroy() {
            this.close(true);
            this.resumePage = null;
            if (this.entryButton) {
                this.entryButton.onclick = null;
                this.entryButton.remove();
                this.entryButton = null;
            }
        }
    }


    // ============ 入口函数 ============
    // 检查 URL 是否匹配漫画模式
    function shouldInitComicReader() {
        return bilibiliDom.isComicReaderPage();
    }

    Toolbox.reader = {
        BiliComicReader,
        shouldInitComicReader
    };
})();

// ===== content-page-info.js =====
// Bilibili Toolbox - page information extraction
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.bilibiliDom) throw new Error('BilibiliToolbox: bilibili-dom-adapter.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const bilibiliDom = Toolbox.bilibiliDom;

    function extractUserNameFromMeta() {
        const title = document.title || '';
        const keywords = document.querySelector('meta[name="keywords"]')?.content || '';
        const description = document.querySelector('meta[name="description"]')?.content || '';
        const profileSuffixPattern = '(?:\\u7684)?\\u4e2a\\u4eba(?:\\u52a8\\u6001|\\u7a7a\\u95f4|\\u4e3b\\u9875)';

        return (
            title.match(new RegExp(`^(.+?)${profileSuffixPattern}`))?.[1]
            || keywords.match(new RegExp(`^(.+?)${profileSuffixPattern}`))?.[1]
            || description.match(/\u54d4\u54e9\u54d4\u54e9(.+?)\u7684\u4e2a\u4eba(?:\u52a8\u6001|\u7a7a\u95f4)/)?.[1]
            || description.match(/\u5173\u6ce8(.+?)\u8d26\u53f7/)?.[1]
            || ''
        ).trim();
    }

    function normalizeImageUrl(src) {
        if (!src || typeof src !== 'string') return '';
        return bilibiliDom.normalizeProtocolUrl(src);
    }

    function getArticleAuthorInfo(url = window.location.href) {
        if (!bilibiliDom.isArticlePage(url)) return null;

        const link = bilibiliDom.getArticleAuthorLink();
        const uid = bilibiliDom.extractUidFromAuthorLink(link)
            || document.querySelector('[data-mid]')?.getAttribute('data-mid');
        if (!uid) return null;

        const scope = link?.closest?.(bilibiliDom.AUTHOR_SCOPE_SELECTOR)
            || document;
        const uname = link?.textContent?.trim()
            || scope.querySelector('.user-name, .name, [class*="name"]')?.textContent?.trim()
            || document.querySelector('[data-mid]')?.getAttribute('data-uname')
            || extractUserNameFromMeta()
            || '\u7528\u6237';
        const face = normalizeImageUrl(
            scope.querySelector('img')?.getAttribute('data-src')
            || scope.querySelector('img')?.getAttribute('src')
            || document.querySelector('[data-mid]')?.getAttribute('data-face')
            || ''
        );

        return { type: Shared.USER_TYPE, uid, uname, face };
    }

    function getCurrentPageInfo() {
        const url = window.location.href;
        const readlistMatch = url.match(/readlist\/rl(\d+)/);
        if (readlistMatch) {
            const title = Shared.$('.read-list-title, .title, h1', '\u4e13\u680f');
            const cover = Shared.$src('.read-list-cover img, .cover-img img, .banner-image img, [class*="cover"] img');
            return { type: Shared.READLIST_TYPE, id: readlistMatch[1], title, cover };
        }

        const opusUid = bilibiliDom.getSpaceOpusUid(url);
        if (opusUid) return { type: Shared.OPUS_TYPE, uid: opusUid };

        const uid = Shared.extractUidFromUrl(url);
        if (uid) return { type: Shared.USER_TYPE, uid };

        const articleAuthor = getArticleAuthorInfo(url);
        if (articleAuthor) return articleAuthor;

        const pageUid = document.querySelector('[data-mid]')?.getAttribute('data-mid')
            || document.querySelector(bilibiliDom.USER_NAME_SELECTOR)?.closest('a')?.href?.match(/space\.bilibili\.com\/(\d+)/)?.[1];

        return pageUid ? { type: Shared.USER_TYPE, uid: pageUid } : null;
    }

    function extractPageInfoForFavorite(pageInfo) {
        if (!pageInfo) return null;

        if (Shared.isReadlistFavorite(pageInfo)) {
            return {
                type: Shared.READLIST_TYPE,
                id: pageInfo.id,
                title: pageInfo.title || '\u4e13\u680f',
                cover: pageInfo.cover || Shared.FALLBACK_IMAGE
            };
        }

        const uname = pageInfo.uname
            || document.querySelector(bilibiliDom.USER_NAME_SELECTOR)?.textContent?.trim()
            || document.querySelector('[data-mid]')?.getAttribute('data-uname')
            || extractUserNameFromMeta()
            || '\u7528\u6237';
        const face = pageInfo.face
            || document.querySelector(bilibiliDom.USER_FACE_SELECTOR)?.src
            || document.querySelector('[data-mid]')?.getAttribute('data-face')
            || '';

        return {
            type: pageInfo.type === Shared.OPUS_TYPE ? Shared.OPUS_TYPE : Shared.USER_TYPE,
            uid: pageInfo.uid,
            uname,
            face
        };
    }

    Toolbox.pageInfo = {
        getCurrentPageInfo,
        extractPageInfoForFavorite,
        getCurrentFavoriteData: () => extractPageInfoForFavorite(getCurrentPageInfo())
    };
})();

// ===== content-url.js =====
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

// ===== space-opus-tabs.js =====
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

// ===== dynamic-filter.js =====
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

// ===== favorites-text-dialog.js =====
// Bilibili Toolbox - favorites import/export text dialog
(function() {
    'use strict';

    if (!window.BilibiliToolbox) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Toolbox = window.BilibiliToolbox;
    let activeClose = null;

    function closeFavoritesTextDialog() {
        if (activeClose) {
            activeClose();
            return;
        }
        document.querySelector('#bilibili-toolbox-export-dialog .bilibili-toolbox-export-close')?.click();
    }

    function showFavoritesTextDialog({ title, text = '', readOnly = false, clipboardAction = '', confirmText = '', onConfirm = null }) {
        closeFavoritesTextDialog();
        const dialog = document.createElement('div');
        dialog.id = 'bilibili-toolbox-export-dialog';
        dialog.className = 'bilibili-toolbox-export-dialog';
        dialog.innerHTML = `
            <div class="bilibili-toolbox-export-document" role="dialog" aria-modal="true" aria-labelledby="bilibili-toolbox-export-title">
                <div class="bilibili-toolbox-export-header">
                    <span id="bilibili-toolbox-export-title"></span>
                    <button class="bilibili-toolbox-export-close" type="button" aria-label="\u5173\u95ed">&times;</button>
                </div>
                <textarea class="bilibili-toolbox-export-text" aria-label="\u6536\u85cf\u6587\u672c" spellcheck="false"></textarea>
                ${clipboardAction || onConfirm ? `
                    <div class="bilibili-toolbox-export-footer">
                        <span class="bilibili-toolbox-export-status" role="status"></span>
                        <div class="bilibili-toolbox-export-actions">
                            ${clipboardAction ? '<button class="bilibili-toolbox-export-clipboard" type="button"></button>' : ''}
                            ${onConfirm ? '<button class="bilibili-toolbox-export-confirm" type="button"></button>' : ''}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;

        const handleKeyDown = event => {
            if (event.key === 'Escape') closeDialog();
        };
        const closeDialog = () => {
            document.removeEventListener('keydown', handleKeyDown);
            dialog.remove();
            if (activeClose === closeDialog) activeClose = null;
        };
        activeClose = closeDialog;

        dialog.querySelector('.bilibili-toolbox-export-close').addEventListener('click', closeDialog);
        dialog.addEventListener('click', event => {
            if (event.target === dialog) closeDialog();
        });
        document.addEventListener('keydown', handleKeyDown);
        document.body.appendChild(dialog);

        dialog.querySelector('#bilibili-toolbox-export-title').textContent = title;
        const textarea = dialog.querySelector('.bilibili-toolbox-export-text');
        textarea.value = text;
        textarea.readOnly = readOnly;
        const status = dialog.querySelector('.bilibili-toolbox-export-status');
        const setStatus = (message, isError = false) => {
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('is-error', isError);
        };

        if (clipboardAction) {
            const clipboard = dialog.querySelector('.bilibili-toolbox-export-clipboard');
            clipboard.textContent = clipboardAction === 'copy' ? '\u4e00\u952e\u590d\u5236' : '\u4e00\u952e\u7c98\u8d34';
            clipboard.addEventListener('click', async () => {
                try {
                    if (clipboardAction === 'copy') {
                        await navigator.clipboard.writeText(textarea.value);
                        setStatus('\u5df2\u590d\u5236\u5230\u526a\u8d34\u677f');
                    } else {
                        textarea.value = await navigator.clipboard.readText();
                        textarea.focus();
                        setStatus('\u5df2\u7c98\u8d34\u526a\u8d34\u677f\u5185\u5bb9');
                    }
                } catch (_) {
                    textarea.focus();
                    if (clipboardAction === 'copy') textarea.select();
                    setStatus(
                        clipboardAction === 'copy'
                            ? '\u65e0\u6cd5\u8bbf\u95ee\u526a\u8d34\u677f\uff0c\u8bf7\u6309 Ctrl+C \u624b\u52a8\u590d\u5236'
                            : '\u65e0\u6cd5\u8bbf\u95ee\u526a\u8d34\u677f\uff0c\u8bf7\u6309 Ctrl+V \u624b\u52a8\u7c98\u8d34',
                        true
                    );
                }
            });
        }

        if (onConfirm) {
            const confirm = dialog.querySelector('.bilibili-toolbox-export-confirm');
            confirm.textContent = confirmText;
            confirm.addEventListener('click', () => onConfirm({ text: textarea.value, close: closeDialog, setStatus }));
        }

        textarea.focus();
        if (readOnly) textarea.select();
        return dialog;
    }

    Toolbox.favoritesTextDialog = {
        show: showFavoritesTextDialog,
        close: closeFavoritesTextDialog
    };
})();

// ===== settings-popover-ui.js =====
// Bilibili Toolbox - settings popover UI
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    if (!window.BilibiliToolbox?.favoritesTextDialog) throw new Error('BilibiliToolbox: favorites-text-dialog.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const TOOLBOX_SETTINGS = Shared.TOOLBOX_SETTINGS;

    let dataProvider = () => Shared.createDefaultData();
    let storage = null;
    let favoritesService = null;
    let dynamicFilter = null;
    let eventBag = null;
    let showMessage = () => {};

    function getSettingValue(key, fallback = false) {
        return Shared.getSettingValue(dataProvider(), key, fallback);
    }

    function hidePanel(id) {
        document.getElementById(id)?.classList.remove('show');
    }

    function exportFavorites() {
        const data = Shared.normalizeToolboxData(dataProvider());
        if (!data.favorites.length) {
            showMessage('\u6682\u65e0\u53ef\u5bfc\u51fa\u7684\u6536\u85cf', true);
            return;
        }

        Toolbox.favoritesTextDialog.show({
            title: '\u5bfc\u51fa\u6536\u85cf\u6587\u672c',
            text: favoritesService.createExportText(data),
            readOnly: true,
            clipboardAction: 'copy'
        });
    }

    function importFavorites() {
        Toolbox.favoritesTextDialog.show({
            title: '\u5bfc\u5165\u6536\u85cf\u6587\u672c',
            clipboardAction: 'paste',
            confirmText: '\u5bfc\u5165',
            onConfirm: async ({ text, close, setStatus }) => {
                const imported = favoritesService.normalizeImportedFavorites(text);

                if (!imported?.length) {
                    setStatus('\u672a\u8bfb\u53d6\u5230\u6709\u6548\u6536\u85cf', true);
                    return;
                }

                try {
                    const result = await favoritesService.importFavorites(imported);
                    close();
                    showMessage(`\u5bfc\u5165 ${result.added} \u6761\uff0c\u66f4\u65b0 ${result.updated} \u6761\uff0c\u8df3\u8fc7 ${result.skipped} \u6761`);
                } catch (_) {
                    setStatus('\u5bfc\u5165\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5', true);
                }
            }
        });
    }

    function createSettingsPopoverPanel() {
        if (document.getElementById('bilibili-toolbox-settings-panel')) return;

        const panel = document.createElement('div');
        panel.id = 'bilibili-toolbox-settings-panel';
        panel.innerHTML = `
            <div class="bilibili-fav-header"><span>\u5de5\u5177\u7bb1\u8bbe\u7f6e</span></div>
            <div class="bilibili-toolbox-control-content">
                <section class="bilibili-toolbox-control-section">
                    <div class="bilibili-toolbox-section-title">\u6536\u85cf\u663e\u793a</div>
                    <div class="bilibili-toolbox-control-row bilibili-toolbox-control-row-stack">
                        <span class="bilibili-toolbox-control-copy">
                            <span class="bilibili-toolbox-control-title">每行最多显示</span>
                            <span class="bilibili-toolbox-control-desc">屏幕较窄时自动减少列数</span>
                        </span>
                        <span class="bilibili-toolbox-segmented bilibili-toolbox-favorite-columns" role="group" aria-label="每行最多显示的收藏数">
                            ${Shared.FAVORITE_COLUMN_OPTIONS.map(columns => `<button type="button" data-columns="${columns}">${columns}</button>`).join('')}
                        </span>
                    </div>
                </section>
                <section class="bilibili-toolbox-control-section">
                    <div class="bilibili-toolbox-section-title">\u52a8\u6001\u8fc7\u6ee4\uff08\u5728\u52a8\u6001\u9875\u751f\u6548\uff09</div>
                    <label class="bilibili-toolbox-control-row">
                        <span class="bilibili-toolbox-control-copy">
                            <span class="bilibili-toolbox-control-title">\u9690\u85cf\u8f6c\u53d1\u52a8\u6001</span>
                        </span>
                        <span class="bilibili-toolbox-switch">
                            <input type="checkbox" class="bilibili-toolbox-forward-toggle">
                            <span class="bilibili-toolbox-switch-slider"></span>
                        </span>
                    </label>
                    <input type="search" class="bilibili-toolbox-keyword-input" aria-label="关键词筛选动态"
                        placeholder="输入关键词筛选，清空恢复" autocomplete="off" spellcheck="false">
                </section>
            </div>
            <div class="bilibili-toolbox-control-actions">
                <button class="bilibili-toolbox-export-btn">\u5bfc\u51fa\u6536\u85cf</button>
                <button class="bilibili-toolbox-import-btn">\u5bfc\u5165\u6536\u85cf</button>
            </div>
        `;
        document.body.appendChild(panel);

        eventBag.on(panel.querySelector('.bilibili-toolbox-forward-toggle'), 'change', async (event) => {
            await storage.setSetting(TOOLBOX_SETTINGS.hideForwardDynamics, Boolean(event.target.checked));
        });
        eventBag.on(panel.querySelector('.bilibili-toolbox-keyword-input'), 'input', (event) => {
            dynamicFilter.setKeywordFilterText(event.target.value);
        });
        eventBag.on(panel.querySelector('.bilibili-toolbox-favorite-columns'), 'click', async (event) => {
            const button = event.target.closest('button[data-columns]');
            if (!button) return;
            const columns = Shared.normalizeFavoriteColumns(button.dataset.columns);
            await storage.setSetting(TOOLBOX_SETTINGS.favoriteColumns, columns);
        });
        eventBag.on(panel.querySelector('.bilibili-toolbox-export-btn'), 'click', exportFavorites);
        eventBag.on(panel.querySelector('.bilibili-toolbox-import-btn'), 'click', importFavorites);

        renderSettingsPopoverPanel();
    }

    function isSettingsPopoverPanelVisible() {
        return document.getElementById('bilibili-toolbox-settings-panel')?.classList.contains('show');
    }

    function getSettingsPopoverPanel() {
        return document.getElementById('bilibili-toolbox-settings-panel');
    }

    function renderSettingsPopoverPanel() {
        const panel = document.getElementById('bilibili-toolbox-settings-panel');
        if (!panel || !dynamicFilter) return;

        const forwardEnabled = Boolean(getSettingValue(TOOLBOX_SETTINGS.hideForwardDynamics));
        const favoriteColumns = getSettingValue(
            TOOLBOX_SETTINGS.favoriteColumns,
            Shared.DEFAULT_FAVORITE_COLUMNS
        );
        const keyword = dynamicFilter.getKeywordFilterText();
        const keywordInput = panel.querySelector('.bilibili-toolbox-keyword-input');
        panel.querySelector('.bilibili-toolbox-forward-toggle').checked = forwardEnabled;
        panel.querySelectorAll('.bilibili-toolbox-favorite-columns button').forEach(button => {
            const active = Number(button.dataset.columns) === favoriteColumns;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
        if (keywordInput.value !== keyword) keywordInput.value = keyword;
    }

    function showSettingsPopoverPanel() {
        createSettingsPopoverPanel();
        hidePanel('bilibili-fav-panel');
        document.getElementById('bilibili-toolbox-settings-panel')?.classList.add('show');
        renderSettingsPopoverPanel();
    }

    function toggleSettingsPopoverPanel() {
        if (isSettingsPopoverPanelVisible()) {
            hidePanel('bilibili-toolbox-settings-panel');
            return;
        }
        showSettingsPopoverPanel();
    }

    function initSettingsPopoverUi(options) {
        storage = options.storage;
        favoritesService = options.favoritesService;
        dynamicFilter = options.dynamicFilter;
        eventBag = options.eventBag;
        showMessage = options.showMessage || showMessage;
        dataProvider = typeof options.getData === 'function' ? options.getData : dataProvider;
        createSettingsPopoverPanel();
    }

    function destroySettingsPopoverUi() {
        Toolbox.favoritesTextDialog.close();
        document.getElementById('bilibili-toolbox-settings-panel')?.remove();
        storage = null;
        favoritesService = null;
        dynamicFilter = null;
        eventBag = null;
        showMessage = () => {};
        dataProvider = () => Shared.createDefaultData();
    }

    Toolbox.settingsPopoverUi = {
        init: initSettingsPopoverUi,
        render: renderSettingsPopoverPanel,
        toggle: toggleSettingsPopoverPanel,
        hide: () => hidePanel('bilibili-toolbox-settings-panel'),
        isVisible: isSettingsPopoverPanelVisible,
        contains: target => Boolean(getSettingsPopoverPanel()?.contains(target)),
        destroy: destroySettingsPopoverUi
    };
})();

// ===== favorites-ui.js =====
// Bilibili Toolbox - favorites floating entry and list UI
(function() {
    'use strict';

    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');

    const Shared = window.Shared;
    const Toolbox = window.BilibiliToolbox;
    const TOOLBOX_SETTINGS = Shared.TOOLBOX_SETTINGS;

    let dataProvider = () => Shared.createDefaultData();
    let favoritesService = null;
    let pageInfo = null;
    let dynamicFilter = null;
    let settingsUi = null;
    let eventBag = null;
    let isTouchDevice = false;
    let useHoverInteractions = false;
    let hoverState = { button: false, panel: false };
    let hideTimers = { panel: 0, videoButton: 0 };
    let messageTimer = 0;
    let managing = false;
    const undoStack = [];
    let undoTimer = 0;
    let undoBar = null;

    function setDataProvider(provider) {
        if (typeof provider === 'function') dataProvider = provider;
    }

    function getSettingValue(key, fallback = false) {
        return Shared.getSettingValue(dataProvider(), key, fallback);
    }

    function hidePanel(id) {
        document.getElementById(id)?.classList.remove('show');
        if (id === 'bilibili-fav-panel' && managing) setManaging(false);
    }

    function isPanelVisible(id) {
        return document.getElementById(id)?.classList.contains('show') || false;
    }

    function isSettingsPanelVisible() {
        return Boolean(settingsUi?.isVisible?.());
    }

    function settingsPanelContains(target) {
        return Boolean(settingsUi?.contains?.(target));
    }

    function hideSettingsPanel() {
        settingsUi?.hide?.();
    }

    function toggleSettingsPanel() {
        settingsUi?.toggle?.();
    }

    function clearHideTimer(name) {
        if (hideTimers[name]) clearTimeout(hideTimers[name]);
        hideTimers[name] = 0;
    }

    function isHoveringFavoritesArea() {
        return hoverState.button || hoverState.panel;
    }

    function setHoverState(area, active) {
        hoverState[area] = Boolean(active);
    }

    function resetHoverState() {
        hoverState = { button: false, panel: false };
    }

    function syncFloatBtnHideState() {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn) return;
        const hasKeyword = Boolean(dynamicFilter?.getKeywordFilterText().trim());
        btn.classList.toggle(
            'dynamic-filter-active',
            Boolean(getSettingValue(TOOLBOX_SETTINGS.hideForwardDynamics)) || hasKeyword
        );
    }

    function showMessage(text, isError = false, duration = 2200) {
        const msgEl = document.querySelector('.bilibili-fav-msg');
        if (!msgEl) return;
        if (messageTimer) clearTimeout(messageTimer);
        Object.assign(msgEl.style, { color: isError ? 'var(--error)' : 'var(--success)', display: 'block' });
        msgEl.textContent = text;
        messageTimer = setTimeout(() => { msgEl.style.display = 'none'; messageTimer = 0; }, duration);
    }

    function isVideoLikePage(url = window.location.href) {
        return /\/\/(?:www\.)?bilibili\.com\/video\//i.test(url)
            || /\/\/(?:www\.)?bilibili\.com\/bangumi\//i.test(url);
    }

    function supportsHoverPointer() {
        const matchMedia = window.matchMedia;
        if (typeof matchMedia !== 'function') return !isTouchDevice;
        return Boolean(matchMedia('(any-hover: hover)').matches || matchMedia('(hover: hover)').matches);
    }

    function setVideoFavoriteButtonVisible(visible) {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn?.classList.contains('bilibili-fav-video-hidden')) return;
        btn.classList.toggle('bilibili-fav-video-visible', Boolean(visible));
    }

    function scheduleHideVideoFavoriteButton() {
        clearHideTimer('videoButton');
        hideTimers.videoButton = setTimeout(() => {
            hideTimers.videoButton = 0;
            if (!isHoveringFavoritesArea() && !isPanelVisible('bilibili-fav-panel') && !isSettingsPanelVisible()) {
                setVideoFavoriteButtonVisible(false);
            }
        }, 220);
    }

    function scheduleHideFavoritesPanel() {
        clearHideTimer('panel');
        hideTimers.panel = setTimeout(() => {
            hideTimers.panel = 0;
            if (!isHoveringFavoritesArea()) {
                hidePanel('bilibili-fav-panel');
                scheduleHideVideoFavoriteButton();
            }
        }, 200);
    }

    function enterFavoritesArea(area) {
        setHoverState(area, true);
        clearHideTimer('panel');
        clearHideTimer('videoButton');
        setVideoFavoriteButtonVisible(true);
        showFavoritesPanel();
    }

    function leaveFavoritesArea(area) {
        setHoverState(area, false);
        scheduleHideFavoritesPanel();
    }

    function openToolboxSettings() {
        resetHoverState();
        clearHideTimer('panel');
        setVideoFavoriteButtonVisible(true);
        hidePanel('bilibili-fav-panel');
        toggleSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function updateVideoFavoriteButtonMode() {
        const btn = document.getElementById('bilibili-fav-float-btn');
        if (!btn) return;

        const shouldHideOnVideoPage = isVideoLikePage() && useHoverInteractions;
        btn.classList.toggle('bilibili-fav-video-hidden', shouldHideOnVideoPage);
        if (shouldHideOnVideoPage) {
            setVideoFavoriteButtonVisible(false);
            return;
        }

        btn.classList.remove('bilibili-fav-video-visible');
    }

    function createFloatingButton() {
        if (document.getElementById('bilibili-fav-float-btn')) return;

        const btn = document.createElement('div');
        btn.id = 'bilibili-fav-float-btn';
        btn.appendChild(Toolbox.icon('star'));
        btn.title = useHoverInteractions
            ? '\u60ac\u505c\u67e5\u770b\u6536\u85cf\uff0c\u53f3\u952e\u6253\u5f00\u8bbe\u7f6e'
            : '\u70b9\u51fb\u6253\u5f00\u6536\u85cf\uff0c\u957f\u6309\u6253\u5f00\u8bbe\u7f6e';
        if (!useHoverInteractions && isTouchDevice) btn.classList.add('bilibili-fav-touch');
        document.body.appendChild(btn);

        let touchLongPressHandled = false;
        updateVideoFavoriteButtonMode();

        if (!useHoverInteractions) {
            let longPressTimer = 0;
            const clearLongPress = () => {
                if (longPressTimer) clearTimeout(longPressTimer);
                longPressTimer = 0;
            };
            eventBag.on(btn, 'touchstart', () => {
                touchLongPressHandled = false;
                clearLongPress();
                longPressTimer = setTimeout(() => {
                    touchLongPressHandled = true;
                    hidePanel('bilibili-fav-panel');
                    toggleSettingsPanel();
                }, 520);
            }, { passive: true });
            eventBag.on(btn, 'touchmove', clearLongPress, { passive: true });
            eventBag.on(btn, 'touchend', clearLongPress, { passive: true });
            eventBag.on(btn, 'touchcancel', clearLongPress, { passive: true });
            eventBag.on(btn, 'click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (touchLongPressHandled) {
                    touchLongPressHandled = false;
                    return;
                }
                if (document.getElementById('bilibili-fav-panel')?.classList.contains('show')) {
                    hidePanel('bilibili-fav-panel');
                } else {
                    showFavoritesPanel();
                }
            });
            eventBag.add(clearLongPress);
        } else {
            eventBag.on(btn, 'mouseenter', () => enterFavoritesArea('button'));
            eventBag.on(btn, 'mouseleave', () => leaveFavoritesArea('button'));
        }
        eventBag.on(btn, 'contextmenu', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (touchLongPressHandled) {
                touchLongPressHandled = false;
                return;
            }
            openToolboxSettings();
        });

        syncFloatBtnHideState();
    }

    function createFavoritesPanel() {
        const existing = document.getElementById('bilibili-fav-panel');
        if (existing) return existing;

        const panel = document.createElement('div');
        panel.id = 'bilibili-fav-panel';
        panel.innerHTML = `
            <div class="bilibili-fav-header">
                <span>\u6211\u7684\u6536\u85cf</span>
                <span class="bilibili-fav-header-actions">
                    <button type="button" class="bilibili-fav-manage" aria-pressed="false">管理</button>
                    <button class="bilibili-fav-control-btn">\u8bbe\u7f6e</button>
                    <button class="bilibili-fav-add-btn">+ \u6dfb\u52a0\u5f53\u524d</button>
                </span>
            </div>
            <div class="bilibili-fav-content"><div class="bilibili-fav-list"></div></div>
            <div class="bilibili-fav-msg"></div>
        `;
        document.body.appendChild(panel);

        if (useHoverInteractions) {
            eventBag.on(panel, 'mouseenter', () => {
                setHoverState('panel', true);
                clearHideTimer('panel');
                clearHideTimer('videoButton');
            });
            eventBag.on(panel, 'mouseleave', () => {
                leaveFavoritesArea('panel');
            });
        }
        eventBag.on(panel, 'click', (event) => {
            const del = event.target.closest('.bilibili-fav-delete');
            if (!managing || !del || del.disabled) return;
            event.preventDefault();
            event.stopPropagation();
            void deleteFavorite(del);
        });
        eventBag.on(panel.querySelector('.bilibili-fav-manage'), 'click', () => setManaging(!managing));
        eventBag.on(panel.querySelector('.bilibili-fav-add-btn'), 'click', addCurrent);
        eventBag.on(panel.querySelector('.bilibili-fav-control-btn'), 'click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openToolboxSettings();
        });
        return panel;
    }

    function showFavoritesPanel() {
        const wasCreated = !document.getElementById('bilibili-fav-panel');
        const panel = createFavoritesPanel();
        hideSettingsPanel();
        if (wasCreated) {
            syncFavoriteColumns();
            renderFavoriteList();
            panel.getBoundingClientRect?.();
        }
        panel.classList.add('show');
    }

    function getFavoriteDisplayData(item) {
        const isReadlist = Shared.isReadlistFavorite(item);
        const isOpus = Shared.isOpusFavorite(item);
        return {
            isReadlist,
            key: Shared.escapeHtml(Shared.getFavoriteKey(item)),
            link: Shared.escapeHtml(Shared.getFavoriteLink(item)),
            img: Shared.escapeHtml(Shared.getFavoriteImage(item)) || Shared.FALLBACK_IMAGE,
            imgClass: isReadlist
                ? 'bilibili-fav-avatar cover'
                : `bilibili-fav-avatar${isOpus ? ' square' : ''}`,
            name: Shared.escapeHtml(Shared.getFavoriteName(item))
        };
    }

    function syncFavoriteColumns() {
        const panel = document.getElementById('bilibili-fav-panel');
        if (!panel) return;
        const columns = getSettingValue(
            TOOLBOX_SETTINGS.favoriteColumns,
            Shared.DEFAULT_FAVORITE_COLUMNS
        );
        panel.style.setProperty('--bilibili-fav-columns', String(columns));
    }

    function setManaging(enabled) {
        managing = enabled;
        const button = document.getElementById('bilibili-fav-panel').querySelector('.bilibili-fav-manage');
        button.textContent = enabled ? '完成' : '管理';
        button.setAttribute('aria-pressed', String(enabled));
        renderFavoriteList();
    }

    function renderFavoriteList() {
        const listEl = document.querySelector('.bilibili-fav-list');
        if (!listEl) return;
        const favorites = dataProvider().favorites || [];
        if (favorites.length === 0) {
            listEl.innerHTML = '<div class="bilibili-fav-empty">暂无收藏<br>点击上方“添加当前”</div>';
            return;
        }

        listEl.innerHTML = favorites.map(item => {
            const { isReadlist, key, link, img, imgClass, name } = getFavoriteDisplayData(item);
            const card = `<div class="bilibili-fav-item"${isReadlist ? ' data-readlist="true"' : ''}>
                    <div class="bilibili-fav-item-info"><img src="${img}" alt="${name}" class="${imgClass}"><span class="bilibili-fav-name">${name}</span></div>
                </div>`;
            if (managing) return `<div class="bilibili-fav-managed-item">${card}
                <button type="button" class="bilibili-fav-delete" data-key="${key}" aria-label="移除 ${name}">移除</button>
            </div>`;
            return `<a href="${link}" target="_blank" rel="noopener noreferrer" class="bilibili-fav-item-link">${card}</a>`;
        }).join('');
    }

    async function addCurrent() {
        const item = pageInfo.getCurrentFavoriteData();
        if (!item) return showMessage('\u65e0\u6cd5\u83b7\u53d6\u5f53\u524d\u9875\u9762\u4fe1\u606f', true);

        let result;
        try { result = await favoritesService.addFavorite(item); }
        catch { return showMessage('保存失败，请重试', true); }
        if (!result.added) {
            return showMessage(
                result.reason === 'duplicate' ? '\u5df2\u5728\u6536\u85cf\u5217\u8868' : '\u65e0\u6cd5\u83b7\u53d6\u5f53\u524d\u9875\u9762\u4fe1\u606f',
                true
            );
        }

        showMessage('\u6dfb\u52a0\u6210\u529f');
    }

    function clearUndo() {
        clearTimeout(undoTimer);
        undoStack.length = 0;
        undoBar?.remove();
        undoBar = null;
    }

    function scheduleUndoExpiry() {
        clearTimeout(undoTimer);
        if (!undoBar || undoBar.matches(':hover, :focus-within') || undoBar.querySelector('button').disabled) return;
        undoTimer = setTimeout(clearUndo, 8000);
    }

    function showUndo(error = '') {
        if (!undoStack.length) return clearUndo();
        if (!undoBar) {
            undoBar = document.createElement('div');
            undoBar.className = 'bilibili-fav-undo';
            undoBar.innerHTML = '<span role="status"></span><button type="button">撤销</button>';
            undoBar.querySelector('button').onclick = undoLastRemoval;
            for (const type of ['mouseenter', 'focusin']) undoBar.addEventListener(type, () => clearTimeout(undoTimer));
            for (const type of ['mouseleave', 'focusout']) undoBar.addEventListener(type, scheduleUndoExpiry);
            document.body.appendChild(undoBar);
        }
        const name = Shared.getFavoriteName(undoStack.at(-1).item);
        undoBar.querySelector('span').textContent = error || `已移除「${name}」`;
        scheduleUndoExpiry();
    }

    async function undoLastRemoval() {
        const pending = undoStack.at(-1);
        const button = undoBar.querySelector('button');
        button.disabled = true;
        clearTimeout(undoTimer);
        try {
            await favoritesService.restoreFavorite(pending);
            const index = undoStack.indexOf(pending);
            if (index >= 0) undoStack.splice(index, 1);
            button.disabled = false;
            showUndo();
        } catch {
            button.disabled = false;
            showUndo('恢复失败，请重试');
        }
    }

    async function deleteFavorite(button) {
        const lifetime = eventBag;
        button.disabled = true;
        try {
            const result = await favoritesService.removeFavorite(button.dataset.key);
            if (eventBag !== lifetime) return;
            if (result.removed) {
                undoStack.push(result.undo);
                showUndo();
            } else renderFavoriteList();
        } catch {
            button.disabled = false;
            showMessage('移除失败，请重试', true);
        }
    }

    function handleDocumentPointerDown(event) {
        if (undoBar?.contains(event.target)) return;
        const favoritesPanel = document.getElementById('bilibili-fav-panel');
        const button = document.getElementById('bilibili-fav-float-btn');
        const favoritesVisible = favoritesPanel?.classList.contains('show');
        const controlsVisible = isSettingsPanelVisible();
        if (!favoritesVisible && !controlsVisible) return;
        if (favoritesPanel?.contains(event.target) || settingsPanelContains(event.target) || button?.contains(event.target)) return;
        if (!useHoverInteractions) hidePanel('bilibili-fav-panel');
        hideSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function handleDocumentKeyDown(event) {
        if (event.key !== 'Escape') return;
        hidePanel('bilibili-fav-panel');
        hideSettingsPanel();
        scheduleHideVideoFavoriteButton();
    }

    function syncFavoritesUi({ favoritesChanged = true, columnsChanged = true } = {}) {
        if (columnsChanged) syncFavoriteColumns();
        if (favoritesChanged) renderFavoriteList();
        syncFloatBtnHideState();
    }

    function initFavoritesUi(options) {
        favoritesService = options.favoritesService;
        pageInfo = options.pageInfo;
        dynamicFilter = options.dynamicFilter;
        settingsUi = options.settingsUi || null;
        setDataProvider(options.getData);
        eventBag = Toolbox.createEventBag();
        isTouchDevice = Shared.isTouchLikeDevice();
        useHoverInteractions = supportsHoverPointer();

        createFloatingButton();
        eventBag.on(document, 'mousedown', handleDocumentPointerDown, true);
        eventBag.on(document, 'pointerdown', handleDocumentPointerDown, true);
        eventBag.on(document, 'touchstart', handleDocumentPointerDown, true);
        eventBag.on(document, 'keydown', handleDocumentKeyDown);
        syncFavoritesUi();
    }

    function destroyFavoritesUi() {
        clearUndo();
        managing = false;
        if (messageTimer) clearTimeout(messageTimer);
        clearHideTimer('panel');
        clearHideTimer('videoButton');
        if (eventBag) eventBag.cleanup();
        eventBag = null;
        settingsUi = null;
        resetHoverState();
        messageTimer = 0;
        document.getElementById('bilibili-fav-panel')?.remove();
        document.getElementById('bilibili-fav-float-btn')?.remove();
        document.getElementById('bilibili-fav-hover-zone')?.remove();
    }

    Toolbox.favoritesUi = {
        init: initFavoritesUi,
        destroy: destroyFavoritesUi,
        sync: syncFavoritesUi,
        showMessage,
        syncFloatButton: syncFloatBtnHideState,
        syncPageMode: updateVideoFavoriteButtonMode
    };
})();

// ===== content.js =====
// Bilibili Toolbox - content entrypoint
(function() {
    'use strict';

    const Toolbox = window.BilibiliToolbox;
    if (!window.Shared) throw new Error('BilibiliToolbox: shared.js not loaded');
    for (const service of ['storage', 'favorites', 'comicImages', 'animations', 'reader',
        'pageInfo', 'url', 'spaceOpusTabs', 'dynamicFilter', 'settingsPopoverUi', 'favoritesUi']) {
        if (!Toolbox?.[service]) throw new Error(`BilibiliToolbox: ${service} service not loaded`);
    }
    const storage = Toolbox.storage;
    const settingKeys = window.Shared.TOOLBOX_SETTINGS;
    let toolboxData = window.Shared.createDefaultData();
    let events = null;
    let readerInstance = null;
    let readerPage = null;
    const getData = () => toolboxData;

    function applyTheme(data) {
        const theme = data.settings?.readerPreferences?.interfaceTheme;
        document.documentElement.dataset.bprTheme = ['paper', 'light'].includes(theme) ? theme : 'dark';
    }

    function syncAll(data, { favoritesChanged, changedSettings }) {
        toolboxData = data;
        if (changedSettings.has(settingKeys.readerPreferences)) applyTheme(data);
        const columnsChanged = changedSettings.has(settingKeys.favoriteColumns);
        if (columnsChanged || favoritesChanged) {
            Toolbox.favoritesUi.sync({ favoritesChanged, columnsChanged });
        }
        if (changedSettings.has(settingKeys.hideForwardDynamics)) {
            Toolbox.dynamicFilter.sync();
        } else if (columnsChanged) {
            Toolbox.settingsPopoverUi.render();
        }
    }

    async function init() {
        if (events) return;
        const lifetime = Toolbox.createEventBag();
        events = lifetime;
        const data = await storage.init();
        if (events !== lifetime) return;
        toolboxData = data;
        applyTheme(data);
        lifetime.add(storage.onChanged(syncAll));

        Toolbox.url.init();
        Toolbox.spaceOpusTabs.init();
        Toolbox.dynamicFilter.init({
            getData,
            renderSettings: () => Toolbox.settingsPopoverUi.render(),
            syncFloatButton: () => Toolbox.favoritesUi.syncFloatButton()
        });
        Toolbox.settingsPopoverUi.init({
            storage,
            favoritesService: Toolbox.favorites,
            dynamicFilter: Toolbox.dynamicFilter,
            getData,
            showMessage: (...args) => Toolbox.favoritesUi.showMessage(...args),
            eventBag: lifetime
        });
        Toolbox.favoritesUi.init({
            favoritesService: Toolbox.favorites,
            getData,
            pageInfo: Toolbox.pageInfo,
            dynamicFilter: Toolbox.dynamicFilter,
            settingsUi: Toolbox.settingsPopoverUi
        });
        lifetime.on(window, Toolbox.url.URL_CHANGE_EVENT, handleUrlChange);
        lifetime.on(window, 'pagehide', handlePageHide);
        lifetime.on(window, 'pageshow', handlePageShow);

        syncReaderPage();
    }

    function syncReaderPage() {
        const url = new URL(window.location.href);
        const page = Toolbox.reader.shouldInitComicReader() ? url.origin + url.pathname : null;
        if (page === readerPage) return;
        readerInstance?.destroy();
        readerInstance = null;
        readerPage = page;
        if (page) {
            readerInstance = new Toolbox.reader.BiliComicReader();
            readerInstance.init();
        }
    }

    function handlePageHide() {
        readerInstance?.close(true);
    }

    function handlePageShow(event) {
        if (event.persisted) readerInstance?.prepareImages();
    }

    function handleUrlChange() {
        syncReaderPage();
        Toolbox.spaceOpusTabs.sync();
        Toolbox.dynamicFilter.sync();
        Toolbox.favoritesUi.syncPageMode();
    }

    function destroy() {
        delete document.documentElement.dataset.bprTheme;
        events?.cleanup();
        events = null;
        readerInstance?.destroy();
        readerInstance = null;
        readerPage = null;
        Toolbox.spaceOpusTabs.destroy();
        Toolbox.settingsPopoverUi.destroy();
        Toolbox.favoritesUi.destroy();
        Toolbox.dynamicFilter.destroy();
        Toolbox.url.destroy();
        storage.destroy();
    }

    Toolbox.contentApp = {
        init,
        destroy,
        getData
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
