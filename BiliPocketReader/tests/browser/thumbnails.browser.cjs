// Run with Node and Playwright, optionally BPR_BROWSER_PATH for system Edge/Chrome.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser, createArtifacts, loadReader } = require('./helpers.cjs');
const artifacts = createArtifacts('thumbnails');
// A tap during inertial scrolling stops the fling instead of activating a button.
async function waitForScrollEnd(page) {
    await page.locator('.comic-thumbnails-grid').evaluate(grid => new Promise(resolve => {
        let previous, stable = 0;
        const check = () => {
            const offset = grid.scrollLeft + grid.scrollTop;
            stable = previous === offset ? stable + 1 : 0;
            previous = offset;
            if (stable >= 5) resolve();
            else requestAnimationFrame(check);
        };
        check();
    }));
}
const svg = number => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900">
    <rect width="600" height="900" fill="${number % 2 ? '#e3edf5' : '#fcf3db'}"/>
    <rect x="30" y="30" width="540" height="840" fill="none" stroke="#243346" stroke-width="5"/>
    <text x="300" y="450" text-anchor="middle" font-family="sans-serif" font-size="64">PAGE ${number + 1}</text></svg>`;
const html = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8">' +
    '<div class="article-content">' + Array.from({ length: 80 }, (_, i) =>
        `<img width="200" height="300" src="https://i0.hdslb.com/bfs/article/page${i}.jpg@200w.webp">`).join('') + '</div>';

(async () => {
    const browser = await launchBrowser();
    try {
        for (const mobile of [false, true]) {
            const context = await browser.newContext({ viewport: mobile ? { width: 393, height: 820 } : { width: 1360, height: 900 },
                hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
            const page = await context.newPage();
            const errors = [], thumbnailRequests = [];
            let failOriginal = false;
            page.on('pageerror', error => errors.push(error.message));
            await page.route('**/*', async route => {
                const url = route.request().url();
                if (!url.includes('hdslb.com')) return route.fulfill({ contentType: 'text/html', body: html });
                const index = Number(url.match(/page(\d+)/)[1]);
                if (url.includes('@240w.webp')) {
                    thumbnailRequests.push(index);
                    if (index === 42) return route.abort();
                }
                if (index === 69 && failOriginal && !url.includes('@')) return route.abort();
                await route.fulfill({ contentType: 'image/svg+xml', body: svg(index) });
            });
            await page.goto('https://www.bilibili.com/read/cv1');
            await loadReader(page);
            await page.evaluate(async () => {
                window.reader = new BilibiliToolbox.reader.BiliComicReader();
                reader.viewMode = 'double'; // Preserve explicit spread coverage on narrow screens.
                reader.animationMode = 'smooth';
                reader.start();
                await reader.render(false);
            });
            assert.equal(thumbnailRequests.length, 0, 'closed navigation makes no thumbnail requests');
            const controls = await page.evaluate(() => {
                reader.showControls();
                const thumbnail = reader.el.thumbnailsBtn.getBoundingClientRect();
                const reset = reader.el.resetViewBtn.getBoundingClientRect();
                return { beforeReset: reader.el.thumbnailsBtn.nextElementSibling === reader.el.resetViewBtn,
                    onLeft: thumbnail.right <= reset.left, sameRow: Math.abs(thumbnail.top - reset.top) < 1 };
            });
            assert.deepEqual(controls, { beforeReset: true, onLeft: true, sameRow: true }, 'thumbnails sit immediately left of Reset');
            assert.equal(await page.evaluate(() => getComputedStyle(reader.el.closeBtn.querySelector('svg')).stroke),
                'rgb(255, 146, 178)', 'the reader exit icon is pink');
            const open = () => page.evaluate(() => { reader.showControls(); reader.el.thumbnailsBtn.click(); });
            const checkOrder = async rtl => {
                const positions = await page.evaluate(() => {
                    const { thumbnailGrid: grid, thumbnailTotal: total } = reader.el;
                    const [first, second] = grid.children;
                    const title = total.previousElementSibling.getBoundingClientRect();
                    const label = total.getBoundingClientRect();
                    const header = total.closest('.comic-thumbnails-header');
                    return {
                        total: total.textContent, nextToTitle: label.left >= title.right && label.top < title.bottom,
                        fits: header.scrollWidth <= header.clientWidth,
                        rtl: first.offsetLeft > second.offsetLeft, sameRow: first.offsetTop === second.offsetTop
                    };
                });
                assert.deepEqual(positions, { total: '共80页', nextToTitle: true, fits: true, rtl, sameRow: true });
            };
            await open();
            await checkOrder(true);
            assert.equal(await page.locator('.comic-thumbnails-panel').evaluate(panel => panel.matches(':modal')), true);
            assert.equal(await page.locator('.comic-thumbnails-panel.is-film').count(), mobile ? 0 : 1);
            await page.waitForFunction(() => document.querySelectorAll('.comic-thumbnail img').length > 0);
            assert.equal(await page.locator('.comic-thumbnail').count(), 80);
            assert.equal(await page.locator('.comic-thumbnail.is-current').count(), 2, 'both spread pages are marked');
            assert.equal(await page.locator('.comic-thumbnail.is-current').first().getAttribute('data-index'), '0');
            assert.ok(thumbnailRequests.length < 40, 'only nearby rows load previews');
            await page.locator('.comic-thumbnail[data-index="40"]').click();
            await page.waitForFunction(() => reader.displayedIndex === 40);
            assert.equal(await page.locator('.comic-thumbnails-panel').isVisible(), false, 'choosing a page collapses navigation');
            assert.equal(await page.locator('.comic-thumbnail').count(), 0, 'closing releases thumbnail DOM');
            assert.equal(await page.evaluate(() => reader.thumbnailObserver), null);
            await open();
            await page.waitForFunction(() => document.querySelector('.comic-thumbnail[data-index="40"] img')?.complete);
            assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '40');
            assert.equal(await page.locator('.comic-thumbnail.is-current').first().getAttribute('data-index'), '40');
            const bounds = await page.locator('.comic-thumbnail[data-index="40"]').boundingBox();
            assert.ok(bounds.y > 0 && bounds.y + bounds.height < (mobile ? 820 : 900), 'opening scrolls to current page');
            assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
            await page.waitForFunction(() => document.querySelector('.comic-thumbnail[data-index="42"]')?.textContent.includes('预览不可用'));
            await page.screenshot({ path: path.join(artifacts, mobile ? 'mobile.png' : 'desktop.png') });
            if (!mobile) {
                await page.keyboard.press('ArrowLeft');
                assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '41');
                await page.keyboard.press('ArrowRight');
                assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '40');
                assert.ok(await page.evaluate(() => {
                    const grid = reader.el.thumbnailGrid;
                    const before = grid.scrollLeft;
                    grid.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
                    return grid.scrollLeft < before;
                }), 'wheel down advances the RTL strip');
                assert.equal(await page.evaluate(() => reader.displayedIndex), 40, 'navigation arrows do not turn reader pages');
                await page.keyboard.press('End');
                assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '79');
                assert.equal(await page.evaluate(() => {
                    reader.el.resetViewBtn.focus();
                    return document.activeElement.dataset.index;
                }), '79', 'reader controls outside the modal cannot receive page focus');
                await page.keyboard.press('Tab');
                assert.ok(await page.evaluate(() => document.activeElement === document.body ||
                    reader.el.thumbnailPanel.contains(document.activeElement)), 'tabbing cannot focus a reader control outside the modal');
                await page.locator('.comic-thumbnail[data-index="79"]').focus();
            } else {
                const grid = await page.locator('.comic-thumbnails-grid').boundingBox();
                const before = await page.locator('.comic-thumbnails-grid').evaluate(el => el.scrollTop);
                const cdp = await context.newCDPSession(page);
                const x = grid.x + grid.width / 2, y = grid.y + grid.height * .8;
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
                for (let i = 1; i <= 8; i++) {
                    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 22 }] });
                    await new Promise(resolve => setTimeout(resolve, 20));
                }
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                await page.waitForFunction(before => document.querySelector('.comic-thumbnails-grid').scrollTop > before + 20, before);
                assert.equal(await page.evaluate(() => reader.displayedIndex), 40, 'touch scrolling does not turn pages');
                await waitForScrollEnd(page);
                await page.locator('.comic-thumbnail-switch').tap();
                const strip = page.locator('.is-film .comic-thumbnails-grid');
                const area = await strip.boundingBox();
                const start = await strip.evaluate(el => el.scrollLeft);
                assert.ok(start < 0, 'switching to RTL film centers the selected page');
                const point = step => ({ x: area.x + area.width * .85 - step * 20, y: area.y + area.height / 2 });
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0)] });
                for (let i = 1; i <= 8; i++) {
                    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(i)] });
                }
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
                await page.waitForFunction(start => reader.el.thumbnailGrid.scrollLeft > start + 20, start);
                assert.equal(await page.evaluate(() => reader.displayedIndex), 40, 'film scrolling does not turn pages');
                await waitForScrollEnd(page);
                await page.locator('.comic-thumbnail-switch').tap();
            }
            await page.keyboard.press('Escape');
            assert.equal(await page.evaluate(() => reader.isOpen && !reader.isThumbnailsVisible()), true);
            assert.equal(await page.evaluate(() => document.activeElement === reader.el.thumbnailsBtn), true);
            await page.evaluate(() => reader.setPreference('isRightToLeft', false));
            await open();
            await checkOrder(false);
            await page.keyboard.press('ArrowRight');
            assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '41');
            await page.locator('.comic-thumbnail[data-index="42"]').click();
            await page.waitForFunction(() => reader.displayedIndex === 42);
            assert.equal(await page.evaluate(() => reader.activePageCount), 2, 'a failed preview remains navigable');
            failOriginal = true;
            await open();
            await page.locator('.comic-thumbnail[data-index="69"]').click();
            await page.waitForFunction(() => reader.el.toast.textContent.includes('图片加载失败'));
            assert.equal(await page.evaluate(() => reader.displayedIndex), 42, 'failed jumps retain the old spread');
            assert.equal(await page.locator('[aria-controls="comic-thumbnails-panel"]').getAttribute('aria-description'), '43-44 / 80');
            await open();
            assert.equal(await page.locator('.comic-thumbnail.is-current').first().getAttribute('data-index'), '42');
            await page.evaluate(() => reader.close(true));
            assert.equal(await page.locator('.comic-thumbnails-panel').count(), 0);
            assert.equal(await page.evaluate(() => reader.thumbnailObserver), null);
            assert.deepEqual(errors, []);
            console.log(`${mobile ? 'Mobile' : 'Desktop'} thumbnail navigation passed.`);
            await context.close();
        }
        console.log('Screenshots:', artifacts);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
