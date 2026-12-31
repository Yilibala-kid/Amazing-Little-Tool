// Offline interaction regression for the extension and the generated userscript.
const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowser, loadReader, mockStorage, createArtifacts } = require('./helpers.cjs');
const artifacts = createArtifacts('experience');

async function checkToolbars(overlay) {
    const layout = await overlay.evaluate(root => {
        const tools = root.querySelector('.comic-settings-controls');
        const top = tools.getBoundingClientRect();
        const bottom = root.querySelector('.comic-controls').getBoundingClientRect();
        const buttons = [...tools.children].map(b => b.getBoundingClientRect());
        return {
            vertical: buttons.length === 4 && buttons.every((b, i) => b.x === buttons[0].x && (!i || b.y >= buttons[i-1].bottom)),
            aligned: top.right === bottom.right && innerWidth - bottom.right <= 16,
            visible: top.y >= 0 && bottom.x >= 0 && bottom.bottom <= innerHeight && top.right <= innerWidth,
            separate: top.bottom < bottom.top,
            bottomRight: innerHeight - bottom.bottom <= 16
        };
    });
    assert.deepEqual(layout, { vertical: true, aligned: true, visible: true, separate: true, bottomRight: true });
}

async function checkCapture(page, overlay) {
    const controls = overlay.locator('.comic-controls, .comic-settings-controls');
    assert.equal(await controls.locator('input[type="range"]').count(), 0);
    assert.deepEqual(await controls.allTextContents(), ['', '']);
    const icons = controls.getByRole('button');
    assert.equal(await icons.count(), 11);
    assert.equal(await controls.locator('input, .comic-page-display').count(), 0);
    await checkToolbars(overlay);
    assert.ok(await icons.evaluateAll(buttons => buttons.every(button =>
        button.querySelectorAll('svg').length === 1 && button.title && button.getAttribute('aria-label') &&
        getComputedStyle(button, '::after').content === 'none')));
    const settings = overlay.getByRole('button', { name: '设置', exact: true });
    const button = await settings.boundingBox();
    const x = button.x + button.width * .55, y = button.y + button.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 65, y, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => getSelection().toString()), '', 'dragging from Settings cannot select its text');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
    await touch('touchStart', { x, y });
    await page.waitForTimeout(650);
    await touch('touchEnd');
    assert.equal(await page.evaluate(() => getSelection().toString()), '', 'long press cannot select button labels');
    const panel = overlay.locator('.comic-settings-panel');
    if (!await panel.isVisible()) await settings.tap();
    assert.deepEqual(await panel.locator('.comic-settings-group').allTextContents(), ['阅读与翻页', '画面与色彩']);
    assert.equal(await panel.locator('.comic-settings-header .comic-theme').count(), 3);
    await settings.tap();
    assert.equal(await settings.getAttribute('aria-expanded'), 'false');
    await overlay.getByRole('button', { name: '缩略图', exact: true }).tap();
    const field = overlay.locator('.comic-page-input');
    await field.fill('12');
    assert.equal(await field.evaluate(input => {
        input.select();
        return getComputedStyle(input).userSelect === 'text' && input.selectionEnd === 2;
    }), true);
    await page.keyboard.press('Enter');
    assert.equal(await field.evaluate(input => input.validity.customError), true);
    await page.keyboard.press('Escape');
    await overlay.getByRole('button', { name: '截图', exact: true }).tap();
    const box = overlay.locator('.comic-selection-box');
    const dimensions = overlay.locator('.comic-selection-size');
    await touch('touchStart', { x: 60, y: 220 });
    await touch('touchMove', { x: 260, y: 420 });
    await touch('touchEnd');
    assert.equal(await dimensions.textContent(), '200 × 200 px');
    const initial = await box.boundingBox();
    await page.touchscreen.tap(32, 530);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    assert.deepEqual(await box.boundingBox(), initial, 'taps and arrows leave the crop alone');
    await touch('touchStart', { x: 130, y: 300 });
    await touch('touchMove', { x: 170, y: 340 });
    await touch('touchCancel');
    assert.deepEqual(await box.boundingBox(), initial, 'cancelled drag restores the previous crop');
    await page.setViewportSize({ width: 312, height: 700 });
    await page.waitForFunction(() => document.querySelector('.comic-selection-box').offsetWidth === 160);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('.comic-selection-box').offsetWidth === 200);
    await page.mouse.move(30, 30);
    await page.mouse.down();
    await page.mouse.move(120, 90, { steps: 4 });
    await page.mouse.up();
    assert.ok(await overlay.locator('.comic-selection-copy').isDisabled(), 'empty margins cannot be exported');
    await page.keyboard.press('Escape');
    await cdp.detach();
}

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
        await page.locator('.comic-entry-btn').waitFor();
        const book = await page.locator('.comic-entry-btn').boundingBox();
        const star = await page.locator('#bilibili-fav-float-btn').boundingBox();
        assert.equal(book.y - star.y - star.height, 20, 'touch launchers keep a 20px gap');
        const overlay = page.locator('#comic-reader-overlay');
        const waitPage = text => page.waitForFunction(value =>
            document.querySelector('[aria-controls="comic-thumbnails-panel"]')?.getAttribute('aria-description') === value, text);
        const leave = overlay.getByRole('button', { name: '退出', exact: true });
        const retry = overlay.getByRole('button', { name: '重试', exact: true });
        await open();
        await retry.waitFor();
        await page.waitForTimeout(2600);
        assert.ok(await retry.isVisible(), 'the recovery action outlives the transient toast');
        assert.ok(await overlay.getByRole('button', { name: '截图', exact: true }).isDisabled());
        await capture('retry');
        failFirst = false;
        await retry.tap();
        await waitPage('1 / 6');
        assert.equal(await retry.isVisible(), false);
        assert.ok(await overlay.getByRole('button', { name: '截图', exact: true }).isEnabled());
        assert.equal(Math.round((await overlay.locator('.comic-img-container img').boundingBox()).width), 390);
        await capture('toolbars');
        await checkCapture(page, overlay);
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
            return buttons.length === 4 && buttons.every(b => b.getBoundingClientRect().top === buttons[0].getBoundingClientRect().top && b.offsetWidth >= 44);
        });
        await checkToolbars(overlay);
        await capture('toolbars-small');
        await page.setViewportSize({ width: 640, height: 280 });
        await checkToolbars(overlay);
        await page.setViewportSize({ width: 1000, height: 800 });
        await waitPage('2-3 / 6');
        await checkToolbars(overlay);
        await capture('toolbars-wide');
        await page.setViewportSize({ width: 390, height: 844 });
        await waitPage('2 / 6');
        await overlay.getByRole('button', { name: '设置', exact: true }).tap();
        const background = overlay.locator('[data-preference-key="backgroundMode"]');
        await background.tap();
        assert.equal(await background.getAttribute('aria-label'), '背景颜色：暖色');
        for (const theme of ['light', 'dark', 'paper']) {
            const button = overlay.locator('[data-theme="' + theme + '"]');
            await button.tap();
            assert.equal(await button.getAttribute('aria-pressed'), 'true');
            await page.waitForFunction(theme => document.documentElement.dataset.bprTheme === theme, theme);
            assert.equal(await overlay.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(239, 230, 213)');
            await waitPage('2 / 6');
        }
        await capture('paper-settings');
        await page.keyboard.press('Escape');
        const jump = overlay.getByRole('button', { name: '缩略图', exact: true });
        await jump.tap();
        await overlay.locator('.comic-page-input').fill('4');
        await page.keyboard.press('Enter');
        await waitPage('4 / 6');
        await overlay.getByRole('button', { name: '缩略图', exact: true }).tap();
        await overlay.locator('.comic-thumbnail-switch').tap();
        assert.ok(await overlay.locator('.comic-thumbnails-panel.is-film').isVisible());
        await overlay.locator('.comic-thumbnail[data-index="1"]').tap();
        await waitPage('2 / 6');
        assert.equal(await jump.getAttribute('title'), '缩略图导航（2 / 6）');
        await overlay.getByRole('button', { name: '设置', exact: true }).tap();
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
