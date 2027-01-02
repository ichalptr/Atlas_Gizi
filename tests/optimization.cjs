const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
    const origin = 'http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || 8130);
    const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await browser.newPage({
            viewport: { width: 1440, height: 860 },
            reducedMotion: 'reduce',
        });
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(origin + '/peta?plan=' + (process.env.ATLAS_PLAN || 1));
        const d = await (await p.request.get(origin + '/plans/' + (process.env.ATLAS_PLAN || 1))).json();
        const shared = d.list.filter((r) => r.shared);
        const different = shared.filter((r) => r.shared.origins.some((o) => o.source !== r.source));
        const schools = d.schools.filter((s) => s.status === 'check');
        const access = d.list.filter((r) => r.checkAccess);
        const open = () => p.locator('.serviceTrigger').click();
        const action = (key) => p.locator('[data-service="' + key + '"]');
        const left = p.locator('#dir-tab-1 em');
        const fmt = (n) => n.toLocaleString('id-ID');
        await p.locator('.record').first().hover();
        await p.locator('.mapBeacon b').waitFor();
        assert.equal(await p.locator('.mapBeacon b').innerText(), d.list[0].code);
        await p.locator('.serviceTrigger').click();
        assert.equal(await p.locator('[data-service="cross"] b').innerText(), fmt(different.length));
        await p.keyboard.press('End');
        await p.keyboard.press('Enter');
        await p.locator('.resultBar').waitFor();
        assert.equal(await left.innerText(), fmt(shared.filter(r => r.checkAccess).length));
        await p.locator('.resultBar button').click();
        await p.locator('.configure').click();
        assert.equal(await p.locator('.drawerActions button').last().isDisabled(), true);
        const cost = await p.locator('.pricePreview strong').innerText();
        await p.fill('#sat', String(d.settings.sat + 1));
        assert.notEqual(await p.locator('.pricePreview strong').innerText(), cost);
        await p.getByRole('button', { name: 'Pemerataan', exact: true }).click();
        assert.equal(await p.locator('.weightPreview b').last().innerText(), '70%');
        await p.locator('.pendingChanges button').click();
        assert.equal(await p.locator('.pricePreview strong').innerText(), cost);
        await p.keyboard.press('Escape');
        const totals = p.getByRole('group', { name: 'Ringkasan NTT' });
        assert.deepEqual(await totals.locator('b').allTextContents(), [
            fmt(d.totals.sat), fmt(d.totals.sd), fmt(d.totals.pupils),
        ]);
        assert.equal(await p.locator('.autoTrigger, dialog.optimization, button.mapTotals').count(), 0);
        assert.equal(await totals.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');
        await open();
        await action('cross').click();
        assert.equal(await left.innerText(), fmt(different.length));
        assert.match(await p.locator('.minis').first().innerText(), /S\d+ → S\d+/);
        const merged = different.find((r) => r.shared.codes.some((code) => code !== r.code));
        const alias = merged.shared.codes.find((code) => code !== merged.code);
        await p.fill('#query', alias);
        assert.equal(await left.innerText(), '1');
        assert.equal(await p.locator('.record .codeLabel').first().innerText(), merged.code);
        await p.locator('.record').first().click();
        await p.locator('.originList summary').click();
        assert.ok((await p.locator('.originList').innerText()).includes(alias));
        await p.locator('.sharedSite').click();
        await p.locator('.mapInspector tbody tr').first().waitFor();
        await p.keyboard.press('Escape');
        await p.fill('#query', '');
        await open();
        await action('access').click();
        assert.equal(await left.innerText(), fmt(access.length));
        await p.locator('.tabs button').nth(1).click();
        await p.selectOption('[aria-label="Status layanan"]', 'check');
        assert.equal(await left.innerText(), fmt(schools.length));
        await p.selectOption('[aria-label="Status layanan"]', '');
        assert.equal(await left.innerText(), fmt(d.schools.length));
        await p.locator('.tabs button').first().click();
        const region = different[0].kab;
        await p.selectOption('[aria-label="Kabupaten atau kota"]', region);
        await open();
        assert.equal(
            await action('cross').locator('b').innerText(),
            fmt(different.filter((r) => r.kab === region).length),
        );
        await action('shared').click();
        assert.equal(await left.innerText(), fmt(shared.filter((r) => r.kab === region).length));
        for (const width of [1920, 1280, 1100, 1024, 930, 768, 390, 320]) {
            await p.setViewportSize({ width, height: 800 });
            const header = await p.locator('.top').evaluate((el) => [el.clientWidth, el.scrollWidth]);
            assert.equal(header[0], header[1], 'Header overflows at ' + width);
        }
        await p.locator('.locate').click();
        await open();
        const menu = p.locator('.serviceMenu[open]');
        assert.ok((await menu.boundingBox()).width <= 320);
        await p.keyboard.press('Escape');
        await menu.waitFor({ state: 'detached' });
        if (d.audit.some((t) => t.active && !t.strict)) {
            await p.setViewportSize({ width: 1440, height: 860 });
            const late = d.audit.reduce((n,t) => n + (t.active ? t.overTime || 0 : 0), 0);
            if (late) assert.match(await p.locator('.archiveNotice').innerText(), new RegExp(late + ' SD'));
            await p.locator('.archiveNotice a').click();
            await p.locator('.archiveNotice').waitFor({ state: 'detached' });
            assert.equal(new URL(p.url()).searchParams.get('kab'), region);
            assert.ok(!new URL(p.url()).searchParams.has('plan'));
        }
        assert.deepEqual(errors, []);
        console.log(
            'Map summary, regional scope, verification filters and mobile passed',
        );
    } finally {
        await browser.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
