// Run with node tests/browser/reader.browser.cjs; Playwright must be resolvable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser, createArtifacts, loadReader, mockStorage } = require('./helpers.cjs');
const artifactDir = createArtifacts('reader');
const svg = number => '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="3600">' +
    '<rect width="2400" height="3600" fill="' + (number % 2 ? '#fcf3db' : '#e3edf5') + '"/>' +
    '<rect x="90" y="90" width="2220" height="3420" fill="none" stroke="#243346" stroke-width="8"/>' +
    Array.from({ length: 75 }, (_, i) => '<text x="150" y="' + (180 + i * 44) +
        '" font-family="sans-serif" font-size="28" fill="#18222f">PAGE ' + number +
        ' — Fine text ABCDEFG abcdefg 0123456789 — straight lines and curves</text>').join('') + '</svg>';
const html = '<!doctype html><meta charset="utf-8"><title>Reader regression</title><div class="article-content">' +
    Array.from({ length: 12 }, (_, i) => '<img width="200" height="300" src="https://i0.hdslb.com/bfs/article/page' +
        i + '.jpg@200w.webp">').join('') + '</div>';

(async () => {
    const browser = await launchBrowser();
    try {
        const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2 });
        const page = await context.newPage();
        const errors = [];
        let originals = 0, delayOriginals = false;
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', async route => {
            const url = route.request().url();
            if (url.includes('hdslb.com')) {
                if (!url.includes('@')) {
                    originals++;
                    if (delayOriginals) await new Promise(resolve => setTimeout(resolve, 200));
                }
                await route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
                    body: svg(Number(url.match(/page(\d+)/)?.[1] || 0)) }).catch(() => {});
            } else await route.fulfill({ contentType: 'text/html', body: html });
        });
        await page.goto('https://www.bilibili.com/read/cv1');
        await mockStorage(page);
        await page.evaluate(() => chrome.storage.local.set({
            'bilibiliToolboxSharedData.v1': { settings: { readerPreferences: { preloadPages: '2', imageMemoryPolicy: 'previous' } } }
        }));
        await page.evaluate(() => {
            const NativeImage = window.Image;
            window.trackedImages = [];
            window.preloadOverlap = false;
            window.Image = function(...args) {
                if (window.reader?.isPreparing && [...reader.imageCache.values()].some(entry => !entry.settled)) {
                    window.preloadOverlap = true;
                }
                const img = new NativeImage(...args);
                window.trackedImages.push(img);
                return img;
            };
        });
        await loadReader(page, { entry: true });
        await page.locator('.comic-entry-btn').waitFor();
        const entryBox = await page.locator('.comic-entry-btn').boundingBox();
        const starBox = await page.locator('#bilibili-fav-float-btn').boundingBox();
        assert.equal(entryBox.y - starBox.y - starBox.height, 20, 'space between the floating buttons');
        await page.waitForFunction(() => reader.imageCache.size === 12 &&
            [...reader.imageCache.values()].every(entry => entry.settled));
        assert.deepEqual(await page.evaluate(() => trackedImages.map(img => Number(img.src.match(/page(\d+)/)[1]))),
            Array.from({ length: 12 }, (_, i) => i), 'all entry preloading starts at page one and requests pages in order');
        assert.equal(await page.evaluate(() => trackedImages.every(img => !img.src.includes('@'))), true,
            'the default original-image mode warms full-resolution URLs');
        assert.equal(await page.evaluate(() => preloadOverlap), false, 'entry preload decodes one image before starting the next');
        assert.equal(await page.locator('#comic-reader-overlay').count(), 0, 'all entry warmup does not open the reader');
        await page.evaluate(async () => {
            reader.start();
            await reader.render(false);
        });
        assert.equal(await page.evaluate(() => trackedImages.length), 12, 'opening reuses the entire warmed article');
        assert.equal(await page.locator('.comic-img-container img').count(), 2, 'the default reader displays two pages');
        assert.equal(await page.locator('#comic-reader-overlay').evaluate(element => getComputedStyle(element).backgroundColor),
            'rgb(255, 255, 255)', 'the default reader background is white');
        await page.evaluate(() => reader.close());
        assert.equal(await page.locator('#comic-reader-overlay').count(), 0);
        assert.equal(await page.evaluate(() => reader.imageCache.size), 12, 'closing the overlay retains decoded images');
        assert.equal(await page.evaluate(() => trackedImages.every(img => !img.src.startsWith('data:'))), true);
        await page.evaluate(async () => { reader.start(); await reader.render(false); });
        assert.equal(await page.evaluate(() => trackedImages.length), 12, 'reopening reuses decoded images');
        await page.locator('#comic-reader-overlay').getByRole('button', { name: '设置', exact: true }).click();
        const settingButton = key => page.locator('.comic-setting-btn[data-preference-key="' + key + '"]');
        const chooseSetting = async (button, value) => {
            for (let i = 0; i < 5; i++) {
                if (await button.getAttribute('data-value') === value) return;
                await button.click();
            }
            assert.equal(await button.getAttribute('data-value'), value, 'setting cycle reaches the requested value');
        };
        const checkSettingsLayout = async () => {
            await page.waitForFunction(() => getComputedStyle(reader.el.settingsPanel).opacity === '1');
            const issues = await page.evaluate(() => {
                const panel = reader.el.settingsPanel;
                const panelRect = panel.getBoundingClientRect();
                const buttons = [...panel.querySelectorAll('.comic-setting-btn')];
                const issues = [];
                const inside = (rect, bounds) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
                    rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
                if (buttons.length !== 8) issues.push('all eight setting buttons must be present');
                if (!inside(panelRect, { left: 0, top: 0, right: innerWidth, bottom: innerHeight })) issues.push('panel outside viewport');
                if (panel.scrollHeight > panel.clientHeight + 1) issues.push('settings require scrolling');
                for (const button of buttons) {
                    const rect = button.getBoundingClientRect();
                    const key = button.dataset.preferenceKey;
                    if (!inside(rect, panelRect) || rect.height < 44) issues.push(key + ': button clipped or too small');
                    for (const selector of ['.comic-setting-label', '.comic-setting-value']) {
                        const span = button.querySelector(selector);
                        if (!span?.textContent.trim()) { issues.push(key + ': empty text'); continue; }
                        const range = document.createRange();
                        range.selectNodeContents(span);
                        if (!inside(span.getBoundingClientRect(), rect) || !inside(range.getBoundingClientRect(), rect)) {
                            issues.push(key + ': text or symbol clipped');
                        }
                    }
                }
                const toggle = reader.el.transitionBtn.getBoundingClientRect();
                if (toggle.width < 44 || toggle.height < 44 || !inside(toggle, panelRect) ||
                    toggle.left < reader.el.animationBtn.getBoundingClientRect().right) {
                    issues.push('transition switch clipped or too small');
                }
                return issues;
            });
            assert.deepEqual(issues, [], 'all settings and current values fit the viewport');
        };
        await checkSettingsLayout();
        const tapButton = settingButton('tapPageNavigation');
        assert.equal(await tapButton.getAttribute('aria-pressed'), 'true', 'tap navigation starts enabled');
        await tapButton.click();
        assert.equal(await tapButton.getAttribute('aria-pressed'), 'false', 'tap navigation can be disabled');
        await tapButton.click();
        assert.equal(await tapButton.getAttribute('aria-pressed'), 'true', 'tap navigation can be re-enabled');
        await settingButton('filterMode').focus();
        await page.keyboard.press('Enter');
        assert.equal(await settingButton('filterMode').getAttribute('data-value'), 'warm', 'Enter advances exactly one option');
        await page.keyboard.press('Space');
        assert.equal(await settingButton('filterMode').getAttribute('data-value'), 'grayscale', 'Space advances exactly one option');
        const backgroundButton = settingButton('backgroundMode');
        for (const [mode, color] of [
            ['black', 'rgb(10, 10, 10)'], ['darkGray', 'rgb(31, 31, 31)'],
            ['lightGray', 'rgb(216, 216, 216)'], ['white', 'rgb(255, 255, 255)'], ['warm', 'rgb(239, 230, 213)']
        ]) {
            await chooseSetting(backgroundButton, mode);
            await backgroundButton.hover();
            assert.equal(await backgroundButton.evaluate(element => getComputedStyle(element).backgroundColor), color);
            await page.mouse.move(4, 4);
            assert.equal(await backgroundButton.evaluate(element => getComputedStyle(element).backgroundColor), color);
            assert.equal(await page.locator('#comic-reader-overlay').evaluate(element => getComputedStyle(element).backgroundColor), color);
            const textColor = ['lightGray', 'white', 'warm'].includes(mode) ? 'rgb(32, 32, 36)' : 'rgb(245, 245, 246)';
            assert.equal(await backgroundButton.locator('.comic-setting-value').evaluate(element => getComputedStyle(element).color), textColor);
            assert.equal(await page.evaluate(() => BilibiliToolbox.readerPreferences.load().backgroundMode), mode);
        }
        await backgroundButton.focus();
        await page.keyboard.press('Enter');
        assert.equal(await backgroundButton.getAttribute('data-value'), 'black', 'Enter switches the background setting');
        await chooseSetting(backgroundButton, 'white');
        const viewButton = settingButton('viewMode');
        const directionButton = settingButton('isRightToLeft');
        const checkDirectionArrow = async rightToLeft => {
            const value = directionButton.locator('.comic-setting-value');
            assert.equal(await value.innerText(), rightToLeft ? '从右往左' : '从左往右');
            assert.equal(await value.evaluate(element => getComputedStyle(element, '::before').content),
                rightToLeft ? '"←"' : '"→"', 'the arrow follows reading direction');
        };
        await checkDirectionArrow(true);
        await directionButton.locator('.comic-setting-value').click({ position: { x: 2, y: 5 } });
        assert.equal(await directionButton.getAttribute('data-value'), 'false', 'clicking the arrow toggles direction once');
        await checkDirectionArrow(false);
        await directionButton.focus();
        await page.keyboard.press('Space');
        await checkDirectionArrow(true);
        await page.mouse.move(4, 4);
        const settingsIndex = await page.evaluate(() => reader.currentIndex);
        for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await page.keyboard.press(key);
        assert.equal(await page.evaluate(() => reader.currentIndex), settingsIndex, 'settings arrow keys do not turn pages');
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(() => reader.isSettingsPanelVisible()), false, 'Escape closes settings');
        assert.equal(await page.locator('#comic-reader-overlay').count(), 1, 'Escape leaves the reader open');
        await page.locator('#comic-reader-overlay').getByRole('button', { name: '设置', exact: true }).click();
        await checkSettingsLayout();
        await page.mouse.move(4, 4);
        await chooseSetting(settingButton('filterMode'), 'warm');
        await page.locator('.comic-settings-panel').screenshot({
            path: path.join(artifactDir, 'desktop-settings.png'), scale: 'css', animations: 'disabled'
        });
        await page.evaluate(async () => {
            reader.hideSettingsPanel();
            reader.viewMode = 'single';
            reader.animationMode = 'smooth';
            reader.syncViewModeButton();
            reader.syncAnimationButton();
            reader.currentIndex = 4;
            await reader.render(true, 4);
        });
        await page.waitForFunction(() => reader.displayedIndex === 4);
        assert.equal(await page.evaluate(() => reader.displayedIndex), 4);
        assert.equal(await page.evaluate(() => reader.imageCache.size), 12, 'earlier pages stay decoded after navigation');
        assert.equal(await page.evaluate(() => trackedImages.every(img => !img.src.startsWith('data:'))), true);
        assert.equal(await page.evaluate(() => /page4\.jpg(?:@|$)/.test(reader.el.imgContainer.firstChild.src) &&
            reader.el.imgContainer.firstChild.naturalWidth === 2400), true);
        await page.evaluate(() => reader.turnPage(null, -1));
        await page.waitForFunction(() => reader.displayedIndex === 3 &&
            reader.el.imgContainer?.querySelector('img')?.naturalWidth === 2400);
        assert.equal(await page.evaluate(() => /page3\.jpg(?:@|$)/.test(reader.el.imgContainer.firstChild.src)), true,
            'backward navigation displays a decoded predecessor');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => reader.resizeFrame === null);
        await page.evaluate(() => reader.toggleSettingsPanel());
        assert.notEqual(await page.evaluate(() => getComputedStyle(reader.el.settingsPanel).backgroundColor), 'rgba(0, 0, 0, 0)',
            'the settings panel has an opaque background for readable text');
        await checkSettingsLayout();
        const touchSession = await context.newCDPSession(page);
        await touchSession.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        const touchIndex = await page.evaluate(() => reader.currentIndex);
        for (const [key, selector, expected] of [
            ['backgroundMode', null, 'warm'], ['viewMode', null, 'double'],
            ['isRightToLeft', '.comic-setting-value', 'false']
        ]) {
            const button = settingButton(key);
            const target = selector ? button.locator(selector) : button;
            const rect = await target.boundingBox();
            await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart',
                touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }] });
            await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await page.waitForFunction(({ key, expected }) =>
                document.querySelector('.comic-setting-btn[data-preference-key="' + key + '"]').dataset.value === expected,
            { key, expected });
            assert.equal(await page.evaluate(() => reader.currentIndex), touchIndex, 'touching a setting never turns the page');
        }
        await touchSession.send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await touchSession.detach();
        await chooseSetting(backgroundButton, 'white');
        await chooseSetting(viewButton, 'single');
        await chooseSetting(directionButton, 'true');
        const beforeSwipe = await page.evaluate(() => [reader.currentIndex, reader.filterMode]);
        await settingButton('filterMode').evaluate(target => {
            const rect = target.getBoundingClientRect();
            const touch = x => new Touch({ identifier: 1, target, clientX: x, clientY: rect.top + 5 });
            const start = touch(rect.left + 100), end = touch(rect.left + 10);
            target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start] }));
            target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end] }));
            target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [end] }));
        });
        assert.deepEqual(await page.evaluate(() => [reader.currentIndex, reader.filterMode]), beforeSwipe,
            'swiping across a setting card does not navigate or change its setting');
        assert.equal(await page.evaluate(() => reader.swipe.gesture), null, 'interactive touches never start a page gesture');
        await page.mouse.move(4, 4);
        await page.screenshot({ path: path.join(artifactDir, 'mobile-settings.png') });
        await page.setViewportSize({ width: 320, height: 568 });
        await page.waitForFunction(() => reader.resizeFrame === null);
        await checkSettingsLayout();
        await page.mouse.move(4, 4);
        await page.screenshot({ path: path.join(artifactDir, 'narrow-settings.png') });
        await page.setViewportSize({ width: 640, height: 360 });
        await page.waitForFunction(() => reader.resizeFrame === null);
        await checkSettingsLayout();
        await page.mouse.move(4, 4);
        await page.screenshot({ path: path.join(artifactDir, 'landscape-settings.png') });
        const downloads = [];
        page.on('download', download => downloads.push(download));
        await page.evaluate(() => {
            reader.hideSettingsPanel();
            window.copiedScreenshots = [];
            window.screenshotShareCalls = 0;
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
                async write(items) {
                    for (const item of items) copiedScreenshots.push(await item.getType('image/png'));
                }
            } });
            Object.defineProperty(navigator, 'share', { configurable: true, value: () => { screenshotShareCalls++; } });
        });
        for (const viewport of [{ width: 1360, height: 900 }, { width: 390, height: 844 }, { width: 640, height: 360 }]) {
            await page.setViewportSize(viewport);
            await page.waitForFunction(() => reader.resizeFrame === null);
            await page.evaluate(() => reader.startScreenshotSelection());
            const toolbar = page.locator('.comic-selection-toolbar');
            const actions = toolbar.getByRole('button');
            assert.deepEqual(await actions.allTextContents(), ['', '', '', '']);
            assert.deepEqual(await actions.evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))),
                ['取消', '复制', '下载', '全图']);
            assert.equal(await toolbar.getByRole('button', { name: '复制', exact: true }).isDisabled(), true);
            assert.equal(await toolbar.getByRole('button', { name: '下载', exact: true }).isDisabled(), true);
            const outputCounts = [await page.evaluate(() => copiedScreenshots.length), downloads.length];
            await toolbar.getByRole('button', { name: '全图', exact: true }).click();
            assert.deepEqual(await page.evaluate(() => reader.normalizeSelectionRect()),
                await page.evaluate(() => BilibiliToolbox.readerScreenshot.getBounds(reader.getVisibleImageDescriptors())),
                'full image expands the crop to all displayed image bounds');
            assert.deepEqual([await page.evaluate(() => copiedScreenshots.length), downloads.length], outputCounts,
                'full image only changes the crop and performs no output');
            // Draw a crop covering the upper-right controls, as a real drag.
            await page.mouse.move(40, viewport.height - 24);
            await page.mouse.down();
            await page.mouse.move(viewport.width - 4, 4, { steps: 4 });
            await page.mouse.up();
            await page.evaluate(() => { reader.el.selectionBox.querySelector('[data-dir="ne"]').style.zIndex = '99999'; });
            assert.equal(await page.evaluate(() => {
                const buttons = [...reader.el.selectionToolbar.querySelectorAll('button')];
                let previousBottom = 0;
                return buttons.every(button => {
                    const rect = button.getBoundingClientRect();
                    const inBounds = rect.left >= 0 && rect.right <= innerWidth && rect.top >= previousBottom && rect.bottom <= innerHeight;
                    previousBottom = rect.bottom;
                    return inBounds && rect.height >= 44 &&
                        document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === button;
                });
            }), true, 'vertical screenshot buttons stay clickable above the crop and all resize handles');
            await page.screenshot({ path: path.join(artifactDir, 'screenshot-controls-' + viewport.width + '.png') });
            await toolbar.getByRole('button', { name: '复制', exact: true }).focus();
            await page.keyboard.press('Enter');
            await page.waitForFunction(count => copiedScreenshots.length === count && reader.screenshotTask === null, outputCounts[0] + 1);
            assert.equal(downloads.length, outputCounts[1], 'native Enter on Copy does not also trigger a download');
            assert.equal(await page.evaluate(() => copiedScreenshots.at(-1).type === 'image/png' && copiedScreenshots.at(-1).size > 0), true);
            const downloadEvent = page.waitForEvent('download');
            await toolbar.getByRole('button', { name: '下载', exact: true }).click();
            const downloaded = await downloadEvent;
            assert.equal(await downloaded.failure(), null);
            assert.match(downloaded.suggestedFilename(), /^bilibili-reader-.*\.png$/);
            assert.deepEqual([...fs.readFileSync(await downloaded.path()).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
            await page.waitForFunction(() => reader.screenshotTask === null);
            assert.equal(await page.evaluate(() => copiedScreenshots.length), outputCounts[0] + 1, 'Download does not copy');
            assert.equal(await page.evaluate(() => screenshotShareCalls), 0, 'explicit outputs never invoke system sharing');
            await toolbar.getByRole('button', { name: '取消', exact: true }).click();
            assert.equal(await page.evaluate(() => reader.isSelectingScreenshot), false);
        }
        await page.evaluate(() => reader.close(true));
        await page.setViewportSize({ width: 1360, height: 900 });
        await page.evaluate(() => { trackedImages.length = 0; });
        const open = async mode => {
            await page.evaluate(mode => {
                reader.imageRenderMode = 'sharp';
                reader.viewMode = mode;
                reader.animationMode = 'smooth';
                reader.start(); reader.start();
            }, mode);
            await page.waitForFunction(() => reader.el.imgContainer?.querySelector('img')?.naturalWidth > 0);
            assert.equal(await page.locator('#comic-reader-overlay').count(), 1);
        };
        const release = async () => {
            await page.evaluate(() => reader.close(true));
            assert.equal(await page.locator('#comic-reader-overlay').count(), 0);
            assert.equal(await page.evaluate(() => trackedImages.every(img => img.src.startsWith('data:image/gif'))), true);
            assert.equal(await page.evaluate(() => reader.imageCache.size), 0);
            await page.evaluate(() => { trackedImages.length = 0; });
        };
        await open('double');
        assert.ok(originals >= 2);
        await page.evaluate(async () => {
            for (const index of [2, 5, 8]) { reader.currentIndex = index; void reader.render(true, 1); }
            await reader.render(false);
        });
        assert.equal(await page.evaluate(() => reader.displayedIndex), 8);
        // Exercise single/double pages, both directions, rotation and high DPI.
        for (const mode of ['single', 'double']) {
            for (const animation of ['smooth', 'fade']) {
                for (const direction of [true, false]) {
                    await page.evaluate(async ({ mode, animation, direction }) => {
                        reader.viewMode = mode; reader.currentIndex = 0; reader.rotation = 0;
                        reader.animationMode = animation; reader.isRightToLeft = direction;
                        reader.updateDirection();
                        await reader.render(false);
                        reader.currentIndex = 2;
                        await reader.render(true, 2);
                    }, { mode, animation, direction });
                    await page.waitForFunction(() => reader.displayedIndex === 2 &&
                        !reader.el.imgContainer.getAnimations().some(animation => animation.playState === 'running'));
                    assert.equal(await page.locator('.comic-img-container img').count(), mode === 'single' ? 1 : 2);
                    assert.equal(await page.locator('.comic-img-container').evaluate(el => getComputedStyle(el).opacity), '1');
                    await page.screenshot({ path: path.join(artifactDir, mode + '-' + animation + '-' + direction + '.png') });
                }
            }
        }
        await page.evaluate(async () => { reader.rotation = 90; await reader.render(false); });
        await page.setViewportSize({ width: 900, height: 700 });
        await page.waitForFunction(() => reader.resizeFrame === null);
        await page.evaluate(async () => { reader.currentIndex = 2; await reader.render(true, 1); });
        await page.waitForFunction(() => reader.displayedIndex === 2);
        await page.evaluate(async () => { reader.currentIndex = 4; await reader.render(true, 1); });
        await release(); // Close during an active animation.
        delayOriginals = true;
        await page.evaluate(() => { reader.start(); reader.close(true); });
        await page.waitForTimeout(300);
        await release(); // Close during network/decode.
        delayOriginals = false;
        await page.setViewportSize({ width: 1360, height: 900 });
        await open('single');
        await page.evaluate(() => history.pushState({}, '', '/video/BV1'));
        await page.locator('.comic-entry-btn').waitFor({ state: 'detached' });
        await release();
        await page.evaluate(() => history.pushState({}, '', '/read/cv2'));
        await page.locator('.comic-entry-btn').waitFor();
        await open('single');
        await page.evaluate(() => dispatchEvent(new Event('pagehide')));
        await release();

        const cdp = await context.newCDPSession(page);
        async function memory() {
            await page.waitForTimeout(300); // Allow cancellation placeholders and events to settle.
            await cdp.send('HeapProfiler.collectGarbage');
            return cdp.send('Memory.getDOMCounters');
        }
        await open('single'); await release();
        const before = await memory();
        for (let i = 0; i < 10; i++) {
            await open(i % 2 ? 'double' : 'single');
            await page.evaluate(async () => { reader.currentIndex = 2; await reader.render(true, 1); });
            await release();
        }
        const after = await memory();
        assert.ok(after.nodes <= before.nodes + 12, JSON.stringify({ before, after }));
        assert.ok(after.jsEventListeners <= before.jsEventListeners + 2, JSON.stringify({ before, after }));
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ memory: { before, after }, screenshots: artifactDir }, null, 2));

        // Real DOM regression: disabled filters do not scan; mutations inspect only their outer card.
        await page.goto('https://space.bilibili.com/123/dynamic');
        await mockStorage(page);
        await loadReader(page, { entry: true });
        const star = page.locator('#bilibili-fav-float-btn');
        await star.hover();
        const favoritesPanel = page.locator('#bilibili-fav-panel');
        assert.equal(await favoritesPanel.evaluate(panel => panel.classList.contains('show')), true);
        assert.deepEqual(await page.evaluate(async () => {
            const { favorites, storage } = BilibiliToolbox;
            await favorites.addFavorite({ type: 'user', uid: '42', uname: 'One', face: 'https://www.bilibili.com/favicon.ico' });
            const list = document.querySelector('.bilibili-fav-list');
            const item = list.firstElementChild;
            await storage.setSetting('favoriteColumns', 5);
            return { sameItem: item?.classList.contains('bilibili-fav-item-link') && list.firstElementChild === item,
                columns: document.getElementById('bilibili-fav-panel').style.getPropertyValue('--bilibili-fav-columns') };
        }), { sameItem: true, columns: '5' }, 'changing columns leaves the existing favorite DOM in place');
        await star.click({ button: 'right' });
        const keyword = page.getByRole('searchbox', { name: '关键词筛选动态' });
        await keyword.waitFor({ state: 'visible' });
        assert.equal(await page.locator('.bilibili-toolbox-keyword-toggle').count(), 0);
        await page.evaluate(() => {
            document.querySelector('.article-content').innerHTML = Array.from({ length: 400 }, (_, i) =>
                '<div class="bili-dyn-list__item"><div class="bili-dyn-item">comic ' + i + '</div></div>').join('');
            const dom = BilibiliToolbox.bilibiliDom;
            window.dynamicScans = 0;
            const getCards = dom.getDynamicCards;
            dom.getDynamicCards = () => { dynamicScans++; return getCards(); };
        });
        await keyword.fill('comic');
        const result = await page.evaluate(async () => {
            const filter = BilibiliToolbox.dynamicFilter;
            const enabledScans = dynamicScans;
            const card = document.querySelector('.bili-dyn-item');
            card.firstChild.data = 'different text';
            await new Promise(resolve => setTimeout(resolve, 180));
            const incrementalScans = dynamicScans;
            const hidden = card.parentElement.classList.contains(filter.HIDDEN_FORWARD_CLASS);
            card.firstChild.data = 'comic restored';
            await new Promise(resolve => setTimeout(resolve, 180));
            const restored = !card.parentElement.classList.contains(filter.HIDDEN_FORWARD_CLASS);
            card.firstChild.data = 'filtered again';
            await new Promise(resolve => setTimeout(resolve, 180));
            return { enabledScans, incrementalScans, hidden, restored,
                hiddenBeforeClear: card.parentElement.classList.contains(filter.HIDDEN_FORWARD_CLASS) };
        });
        await keyword.fill('');
        const cleared = await page.evaluate(async () => {
            const filter = BilibiliToolbox.dynamicFilter;
            const classesCleared = !document.querySelector('.' + filter.FILTER_READY_CLASS);
            const stoppedScans = dynamicScans;
            document.querySelector('.bili-dyn-item').firstChild.data = 'after disable';
            await new Promise(resolve => setTimeout(resolve, 180));
            return { classesCleared, stoppedScans, finalScans: dynamicScans };
        });
        assert.equal(result.enabledScans, 1);
        assert.equal(result.incrementalScans, 1);
        assert.equal(result.hidden, true);
        assert.equal(result.restored, true);
        assert.equal(result.hiddenBeforeClear, true);
        assert.equal(cleared.classesCleared, true);
        assert.equal(cleared.finalScans, cleared.stoppedScans);
        assert.deepEqual(errors, []);
        console.log('Incremental dynamic filtering:', { ...result, ...cleared });
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
