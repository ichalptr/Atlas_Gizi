// Run against the local planner with its current allocation. All changes are browser-only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const origin = 'http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || '8130');

(async () => {
    const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER, args: ['--enable-unsafe-swiftshader'] });
    try {
        const page = await browser.newPage({
            viewport: { width: 1440, height: 900 },
            colorScheme: 'light',
            reducedMotion: 'reduce',
        });
        page.setDefaultTimeout(45000);
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const plan = await (await page.request.get(origin + '/plans/1')).json();
        const fmt = (n) => n.toLocaleString('id-ID');
        const at = (selector) => page.locator(selector);
        const screenshot = async (name) => {
            if (!process.env.ATLAS_SCREEN_DIR) return;
            await page.mouse.move(755, 159);
            await page.evaluate(() => document.fonts.ready);
            await page.waitForLoadState('networkidle');
            await page.waitForTimeout(1300);
            await page.screenshot({
                path: path.join(process.env.ATLAS_SCREEN_DIR, 'Atlas-' + name + '.png'),
            });
        };
        const visit = async (name) => {
            await page.goto(origin + '/' + name + '?plan=1');
            await at('.top').waitFor();
        };
        const count = async (n) => assert.equal(await at('#dir-tab-1 em').innerText(), fmt(n));
        const marks = () =>
            at('.marks').evaluate((c) => {
                // Reading the map directly can switch Chromium to software rendering mid-test.
                const copy = document.createElement('canvas');
                copy.width = c.width;
                copy.height = c.height;
                const g = copy.getContext('2d', {willReadFrequently:true});
                g.drawImage(c, 0, 0);
                const pixels = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer);
                return pixels.reduce((n, v) => n + Number(v !== 0), 0);
            });
        await visit('peta');
        await at('.marks').waitFor();
        // Compare two fully rendered states, including canvas text, even without screenshots.
        await page.waitForLoadState('networkidle');
        await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        await screenshot('Peta');
        const satellites = at('.legend button').filter({ hasText: 'Satelit baru' });
        const original = await marks();
        assert(original > 0);
        await satellites.click();
        assert.equal(await satellites.getAttribute('aria-pressed'), 'false');
        await count(plan.list.length);
        assert.notEqual(await marks(), original);
        await satellites.click();
        assert.equal(await marks(), original);
        await at('.themeSwitch').click();
        await at('.theme-dark').waitFor();
        await screenshot('Malam');
        await at('.layers').click();
        await screenshot('Lapisan');
        await at('.layers').click();
        await at('.record').first().click();
        await screenshot('Detail');
        await page.keyboard.press('Escape');
        await at('.metric-check').click();
        await count(plan.schools.filter((s) => s.status === 'check').length);
        assert.equal(await at('select[aria-label="Status layanan"]').inputValue(), 'check');
        await visit('peta');
        await at('.theme-dark').waitFor();
        await at('.themeSwitch').click();
        await at('.metric-sppg').click();
        await count(plan.list.filter((k) => k.type === 'sppg').length);
        await visit('peta');
        await at('.metric-sat').click();
        await count(plan.list.filter((k) => k.type === 'sat').length);
        await visit('analisis');
        await at('.coverageMode button').last().click();
        assert.match(await at('.coverageItem').first().innerText(), /% SD/);
        const priority = at('.legend button').filter({ hasText: 'Sangat tinggi' });
        await priority.click();
        assert.equal(await priority.getAttribute('aria-pressed'), 'false');
        await count(plan.list.length);
        await priority.click();
        await at('.coverageMode button').first().click();
        await screenshot('Analisis');
        await visit('anggaran');
        await at('.phaseTimeline input').press('Home');
        await count(plan.list.filter((k) => k.phase === 1).length);
        await at('.phaseTimeline input').press('ArrowRight');
        await count(plan.list.filter((k) => k.phase <= 2).length);
        assert.equal(await at('.phaseTimeline [aria-pressed=true]').innerText(), 'Fase 2');
        assert.match(await at('.groups [aria-pressed=true]').innerText(), /1–2/);
        await screenshot('Anggaran');
        await at('.themeSwitch').click();
        await screenshot('Fase');
        await at('.phaseTimeline header button').click();
        await count(plan.list.length);
        const district = plan.list.find((k) => k.phase === 1).kab;
        await at('.areaPath select').first().selectOption(district);
        await at('.phaseTimeline input').press('Home');
        await count(plan.list.filter((k) => k.kab === district && k.phase === 1).length);
        await at('.phaseRegion').click();
        await count(plan.list.length);
        await at('.budgetViews button').last().click();
        await at('.freight').waitFor();
        assert.equal(await at('.phaseTimeline').count(), 0);
        await screenshot('Logistik');
        await at('.themeSwitch').click();
        await visit('wilayah');
        await screenshot('Ikhtisar');
        await at('.reportPlots header').first().locator('button').last().click();
        assert.match(await at('.rankLink b').first().innerText(), /%/);
        await at('.reportPlots header').last().locator('button').last().click();
        assert.match(await at('.planPlot dd').first().innerText(), /Rp/);
        const region = await at('.rankLink span').first().innerText();
        await at('.rankLink').first().click();
        await at('.areaPath select').first().waitFor();
        assert.equal(await at('.areaPath select').first().inputValue(), region);
        await visit('data');
        await screenshot('Data');
        await page.setViewportSize({ width: 390, height: 844 });
        await visit('peta');
        await at('.marks').waitFor();
        await screenshot('Ponsel');
        for (const width of [320, 390, 768, 1024, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            await page.waitForTimeout(300);
            for (const selector of ['.top', '.mapTop', '.mapFrame']) {
                const overflow = await at(selector).evaluate((e) => e.scrollWidth - e.clientWidth);
                assert(overflow < 2, selector + ' exceeds ' + width + ' by ' + overflow);
            }
        }
        assert.deepEqual(errors, []);
        console.log(
            'OK: legend, indicators, themes, coverage, phase totals, logistics, regional links, responsive layout.',
        );
    } finally {
        await browser.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
