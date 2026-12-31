// Offline SPA navigation and native tab input for both builds.
const assert = require('node:assert/strict');
const { launchBrowser, loadReader, mockStorage } = require('./helpers.cjs');

async function check(browser, variant) {
    const page = await browser.newPage({ hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
        const group = `<div class="content-filter">
            <button class="content-tab active">全部图文</button>
            <button class="content-tab">专栏</button>
            <button class="content-tab"><span>动态</span></button>
        </div>`;
        await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: `
            <meta charset="utf-8">
            ${group}
            <div class="opus">
                <div hidden>${group}</div>
                <div class="opus-header__top" id="tabs">${group}</div>
            </div>` }));
        await page.goto('https://space.bilibili.com/42/upload/opus');
        await page.evaluate(() => {
            window.selections = [];
            document.addEventListener('click', event => {
                const tab = event.target.closest('.content-tab');
                if (!tab) return;
                selections.push([tab.closest('#tabs')?.id || 'other', tab.textContent]);
                tab.parentNode.querySelector('.active').classList.remove('active');
                tab.classList.add('active');
            });
        });
        await mockStorage(page, variant);
        await loadReader(page, { variant, entry: true });
        const selections = () => page.evaluate(() => window.selections);
        await page.evaluate(() => {
            BilibiliToolbox.spaceOpusTabs.selectNow();
            document.querySelector('.opus').insertAdjacentHTML('beforeend', '<div class="opus-body"></div>');
        });
        await page.waitForSelector('#tabs .content-tab:nth-child(2).active');
        assert.deepEqual(await selections(), [['tabs', '专栏']]);

        await page.locator('#tabs span').tap();
        await page.evaluate(() => history.replaceState({}, '', '?page=2'));
        await page.waitForTimeout(950);
        assert.deepEqual(await selections(), [['tabs', '专栏'], ['tabs', '动态']]);

        await page.evaluate(() => history.pushState({}, '', '/99/upload/opus'));
        await page.waitForSelector('#tabs .content-tab:nth-child(2).active');
        await page.locator('#tabs button').first().press('Enter');
        await page.waitForTimeout(950);
        assert.deepEqual((await selections()).slice(2), [['tabs', '专栏'], ['tabs', '全部图文']]);

        await page.evaluate(() => {
            history.pushState({}, '', '/99/dynamic');
            history.pushState({}, '', '/99/upload/opus');
            history.pushState({}, '', '/99/dynamic');
        });
        await page.waitForTimeout(100);
        assert.equal((await selections()).length, 4, 'leaving the route cancels queued clicks');
        assert.deepEqual(errors, []);
        console.log(variant + ': late body, scoped tabs, trusted input and SPA navigation passed');
    } finally { await page.close(); }
}

(async () => {
    const browser = await launchBrowser();
    try {
        for (const variant of ['extension', 'userscript']) await check(browser, variant);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
