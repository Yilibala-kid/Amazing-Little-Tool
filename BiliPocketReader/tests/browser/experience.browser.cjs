// Offline regression for the six user-facing fixes, including the generated userscript.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser, loadReader, mockStorage, createArtifacts } = require('./helpers.cjs');
const artifacts = createArtifacts('experience');

async function check(browser, variant) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true,
        isMobile: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(6000);
    const errors = [];
    const capture = name => page.screenshot({ path: path.join(artifacts, variant + '-' + name + '.png') });
    page.on('pageerror', e => errors.push(e.message));
    let failFirst = true;
    const article = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<div class="article-content">' + Array.from({ length: 6 }, (_, i) =>
            '<img style="display:block;width:90px" src="https://i0.hdslb.com/bfs/article/p' + i + '.jpg@120w.webp">').join('') + '</div>';
    await page.route('**/*', route => {
        const url = route.request().url();
        if (!url.includes('hdslb.com')) return route.fulfill({ contentType: 'text/html', body: article });
        if (failFirst && url.endsWith('p0.jpg')) return route.abort();
        return route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800"><rect width="100%" height="100%" fill="tan"/></svg>' });
    });
    try {
        await page.goto('https://www.bilibili.com/read/cv1');
        await mockStorage(page, variant);
        await loadReader(page, { variant, entry: true });
        const open = () => page.tap('.comic-entry-btn');
        const overlay = page.locator('#comic-reader-overlay');
        const waitPage = text => page.waitForFunction(value =>
            document.querySelector('.comic-page-display')?.textContent === value, text);
        const leave = overlay.getByRole('button', { name: '退出', exact: true });
        const retry = overlay.getByRole('button', { name: '重试', exact: true });
        await open();
        await retry.waitFor();
        await page.waitForTimeout(2600);
        assert.ok(await retry.isVisible(), 'the recovery action outlives the transient toast');
        assert.ok(await overlay.getByText('截图', { exact: true }).isDisabled());
        await capture('retry');
        failFirst = false;
        await retry.tap();
        await waitPage('1 / 6');
        assert.equal(await retry.isVisible(), false);
        assert.ok(await overlay.getByText('截图', { exact: true }).isEnabled());
        assert.equal(Math.round((await overlay.locator('.comic-img-container img').boundingBox()).width), 390);
        const rect = await leave.boundingBox();
        await page.touchscreen.tap(195, 400);
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.comic-settings-controls')).opacity === '0');
        assert.equal(await page.evaluate(() => [...document.querySelectorAll('.is-hidden .comic-btn')].every(btn => {
            const r = btn.getBoundingClientRect();
            return !btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && btn.closest('[inert]');
        })), true);
        await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await page.waitForTimeout(350);
        assert.ok(await overlay.isVisible(), 'the old exit position is a canvas tap');
        await page.keyboard.press('ArrowLeft');
        await waitPage('2 / 6');
        await page.keyboard.press('Tab');
        await leave.waitFor();
        assert.ok(await overlay.evaluate(el => el.contains(document.activeElement)));
        await leave.tap();
        await open();
        await waitPage('2 / 6');
        await page.touchscreen.tap(195, 400);
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.comic-controls')).opacity === '0');
        await page.mouse.move(305, 700);
        await leave.waitFor();
        await page.setViewportSize({ width: 320, height: 568 });
        await page.waitForFunction(() => {
            const buttons = [...document.querySelectorAll('.comic-reader-row:first-child button')];
            return buttons.length === 4 && buttons.every(b => b.offsetTop === buttons[0].offsetTop && b.offsetWidth >= 44);
        });
        await page.setViewportSize({ width: 1000, height: 800 });
        await waitPage('2-3 / 6');
        await page.setViewportSize({ width: 390, height: 844 });
        await waitPage('2 / 6');
        await overlay.locator('.comic-settings-controls').getByText('设置', { exact: true }).tap();
        for (const theme of ['light', 'dark', 'paper']) {
            const button = overlay.locator('[data-theme="' + theme + '"]');
            await button.tap();
            assert.equal(await button.getAttribute('aria-pressed'), 'true');
            await page.waitForFunction(theme => document.documentElement.dataset.bprTheme === theme, theme);
            assert.equal(await overlay.evaluate(el => getComputedStyle(el).backgroundColor),
                theme === 'paper' ? 'rgb(239, 230, 213)' : 'rgb(255, 255, 255)');
            await waitPage('2 / 6');
        }
        await capture('paper-settings');
        await page.keyboard.press('Escape');
        const slider = overlay.getByRole('slider', { name: '阅读进度' });
        const bar = await slider.boundingBox();
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, fraction) => cdp.send('Input.dispatchTouchEvent', { type,
            touchPoints: fraction == null ? [] : [{ x: bar.x + 7 + (bar.width - 14) * fraction, y: bar.y + bar.height / 2 }] });
        await touch('touchStart', .2);
        await touch('touchMove', .4);
        await touch('touchMove', .8);
        assert.equal(await slider.inputValue(), '5');
        assert.equal(await overlay.locator('.comic-page-display').textContent(), '2 / 6', 'scrubbing only previews the page');
        await touch('touchEnd');
        await waitPage('5 / 6');
        await slider.focus();
        await page.keyboard.press('ArrowLeft');
        await waitPage('4 / 6');
        await overlay.getByText('缩略图', { exact: true }).tap();
        await overlay.locator('.comic-thumbnail-switch').tap();
        assert.ok(await overlay.locator('.comic-thumbnails-panel.is-film').isVisible());
        await overlay.locator('.comic-thumbnail[data-index="1"]').tap();
        await waitPage('2 / 6');
        assert.equal(await slider.inputValue(), '2');
        await overlay.locator('.comic-settings-controls').getByText('设置', { exact: true }).tap();
        const mode = overlay.locator('[data-preference-key="viewMode"]');
        await mode.tap(); // adaptive -> single
        await mode.tap(); // single -> double
        await waitPage('2-3 / 6');
        await page.keyboard.press('Escape');
        await leave.tap();
        await open();
        await waitPage('2-3 / 6');
        await leave.tap();
        await page.evaluate(async () => {
            const { favorites, storage } = BilibiliToolbox;
            await storage.setSetting('favoriteColumns', 5);
            await favorites.importFavorites(Array.from({ length: 10 }, (_, i) => ({
                type: 'user', uid: String(i + 1), uname: '作者' + i, face: 'https://i0.hdslb.com/bfs/article/p1.jpg'
            })));
        });
        await page.tap('#bilibili-fav-float-btn');
        const panel = page.locator('#bilibili-fav-panel');
        const list = panel.locator('.bilibili-fav-content');
        await panel.waitFor();
        assert.ok(await list.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
        assert.equal(await panel.locator('.bilibili-fav-delete:visible').count(), 0);
        await panel.getByText('管理', { exact: true }).tap();
        assert.equal(await panel.locator('a').count(), 0);
        const del = panel.locator('.bilibili-fav-delete').nth(1);
        assert.ok((await del.boundingBox()).height >= 44);
        await del.tap();
        const undo = page.getByRole('button', { name: '撤销', exact: true });
        await undo.waitFor();
        assert.equal(await panel.locator('.bilibili-fav-item').count(), 9);
        await del.tap();
        await page.waitForFunction(() => document.querySelectorAll('.bilibili-fav-item').length === 8);
        await capture('manage');
        await undo.tap();
        await page.waitForFunction(() => document.querySelectorAll('.bilibili-fav-item').length === 9);
        await page.touchscreen.tap(5, 5);
        await undo.tap();
        await page.tap('#bilibili-fav-float-btn');
        await panel.waitFor();
        await page.waitForFunction(() => document.querySelectorAll('.bilibili-fav-item').length === 10);
        assert.match(await panel.locator('.bilibili-fav-item-link').nth(1).getAttribute('href'), /\/2\/dynamic$/);
        await panel.locator('.bilibili-fav-control-btn').tap();
        await page.setViewportSize({ width: 640, height: 360 });
        const settings = page.locator('#bilibili-toolbox-settings-panel');
        await settings.waitFor();
        const bounds = await settings.boundingBox();
        assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 360);
        assert.ok(await settings.locator('.bilibili-toolbox-control-content').evaluate(el =>
            el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1));
        await settings.getByRole('searchbox').tap();
        await capture('landscape');
        await settings.getByText('导入收藏', { exact: true }).tap();
        await page.locator('.bilibili-toolbox-export-confirm').tap();
        await page.locator('.bilibili-toolbox-export-close').tap();
        await page.keyboard.press('Escape');
        await page.evaluate(() => history.pushState({}, '', '/read/cv2'));
        await open();
        await waitPage('1-2 / 6');
        assert.equal(await overlay.getAttribute('data-bpr-theme'), 'paper', 'new reader restores theme');
        assert.deepEqual(errors, []);
        console.log(variant + ': recovery, hidden controls, resume, responsive paging, undo and landscape passed');
    } finally { await page.close(); }
}

(async () => {
    const browser = await launchBrowser();
    try {
        for (const variant of ['extension', 'userscript']) await check(browser, variant);
        console.log('Screenshots:', artifacts);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
