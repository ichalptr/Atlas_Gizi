// Browser regression tests for the distribution and the Blade workspace. Read-only on plan 1.
const { chromium } = require('playwright'),
    assert = require('node:assert/strict');
const data = require('../storage/app/default.json');
(async () => {
    const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const errors = [];
        p.on('pageerror', (e) => {
            console.error(e.message);
            errors.push(e.message);
        });
        p.setDefaultTimeout(80000);
        const url = 'http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || '8127');
        await p.goto(url + '/peta?plan=1');
        await p.waitForSelector('.maplibregl-canvas');
        const summary = p.getByRole('tab', { name: 'Ringkasan' }),
            list = p.getByRole('tab', { name: /Daftar/ });
        const sideFocus = p.locator('.cross').first();
        assert.equal(await p.locator('.tray,.recommendAction').count(), 0);
        assert.equal(await p.getByText(/Uji alih|Tabel lokasi|Rekomendasi SPPG/).count(), 0);
        await p.waitForSelector('.records');
        assert.equal(await p.locator('.stats').count(), 0);
        await sideFocus.click();
        assert.equal(await sideFocus.getAttribute('aria-pressed'), 'true');
        assert.match(await p.locator('.focusLabel').innerText(), /K58/);
        assert.equal(await p.locator('dialog[open]').count(), 0);
        await summary.click();
        assert.equal(await summary.getAttribute('aria-selected'), 'true');
        assert.equal(await p.locator('.record').count(), 0);

        assert.ok(
            (await p.locator('.stats').innerText()).includes(data.totals.pupils.toLocaleString('id-ID')),
        );
        await list.click();
        assert.equal(await sideFocus.getAttribute('aria-pressed'), 'true');
        await sideFocus.click();
        assert.equal(await sideFocus.getAttribute('aria-pressed'), 'false');
        assert.equal(await p.locator('.focusLabel,dialog[open]').count(), 0);
        assert.equal(await list.getAttribute('aria-selected'), 'true');
        await summary.click();
        await p.locator('.tabs button').nth(1).click();
        assert.equal(await p.locator('.record').count(), 0);
        assert.match(await p.locator('.directorySummary').innerText(), /Layanan sekolah/);
        await p.locator('.tabs button').nth(2).click();
        assert.match(await p.locator('.directorySummary').innerText(), /Porsi per hari/);
        assert.equal(await p.locator('.record').count(), 0);
        await list.click();
        assert.equal(await p.locator('.tray').count(), 0);
        assert.equal(await p.locator('.stats, .rowLocation').count(), 0);
        await p.locator('.tabs button').first().click();
        await list.press('ArrowLeft');
        assert.equal(await summary.getAttribute('aria-selected'), 'true');
        await p.selectOption('[aria-label="Kabupaten atau kota"]', 'Kab. Kupang');
        await p.selectOption('[aria-label="Kecamatan"]', 'Kupang Timur');
        await p.waitForTimeout(1200);
        const metrics = await p.locator('.stats').innerText();
        // Read the actual brown canvas labels, not the brown swatch in the legend.
        const label = async () =>
            p.locator('.marks').evaluate((c) => {
                const image = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                const isBrown = (i) => image[i] === 128 && image[i + 1] === 84 && image[i + 2] === 24;
                for (let y = 24; y < c.height; y++)
                    for (let x = 0; x < c.width - 34; x++) {
                        const i = 4 * (y * c.width + x);
                        if (
                            isBrown(i) &&
                            isBrown(i + 120) &&
                            isBrown(i + 56) &&
                            isBrown(i + 80) &&
                            !isBrown(i - 4 * c.width)
                        ) {
                            for (const dx of [17, 18, 19, 20, 23, 24, 25, 26, 27, 28]) {
                                const mid = i + dx * 4 - 11 * c.width * 4;
                                if (isBrown(mid - 24) && isBrown(mid + 24))
                                    return { x: x + dx, y: y - 11 };
                            }
                        }
                    }
                return null;
            });
        const pt = await label();
        assert.ok(pt, 'No existing SPPG labels in distribution');
        const rect = await p.locator('.marks').boundingBox();
        await p.mouse.move(rect.x + pt.x, rect.y + pt.y);
        await p.waitForSelector('.mapTip');
        assert.match(await p.locator('.mapTip').innerText(), /SPPG eksisting/);
        await p.mouse.click(rect.x + pt.x, rect.y + pt.y);
        await p.waitForSelector('dialog[open]');
        assert.match(await p.locator('dialog').innerText(), /Acuan desa/);
        await p.keyboard.press('Escape');
        await p.locator('.layers').click();
        await p.locator('label[for=existing]').click();
        await p.waitForTimeout(200);
        assert.equal(await label(), null);
        assert.equal(await p.locator('.stats').innerText(), metrics);
        await p.locator('label[for=existing]').click();
        await p.waitForTimeout(200);
        assert.ok(await label());
        await p.locator('.layers').click();
        await p.locator('.tabs button').nth(2).click();
        await list.click();
        await p.fill('#query', 'S255');
        assert.equal(await p.locator('.record').count(), 1);
        await p.fill('#query', 'S261');
        await p.locator('.record').click();
        assert.match(await p.locator('dialog').innerText(), /S262/);
        await p.keyboard.press('Escape');
        await p.selectOption('[aria-label="Kabupaten atau kota"]', '');
        await p.selectOption('[aria-label="Jenis SPPG"]', 'existing');
        assert.match(await list.innerText(), /266/);
        await p.selectOption('[aria-label="Jenis SPPG"]', 'new');
        assert.equal(await p.locator('.record').count(), data.totals.sppg);
        console.log(
            'Distribution, SPPG layers, hover, shared reference, independent investment and filters passed',
        );
        await p.locator('.tabs button').first().click();
        const divider = p.locator('.splitter');
        const dirWidth = async () => Number(await divider.getAttribute('aria-valuenow'));
        const initialWidth = await dirWidth();
        await divider.press('ArrowRight');
        assert.equal(await dirWidth(), initialWidth + 24);
        await divider.press('Enter');
        assert.equal(await dirWidth(), initialWidth);
        await p.locator('.expandMap').click();
        assert.equal(await p.locator('.directory,.tray').count(), 0);
        await p.keyboard.press('Escape');
        await p.fill('#query', 'K152');
        await p.locator('.record').first().click();
        const inspector = p.locator('.mapInspector[open]');
        const network = inspector.locator('.detailTabs button').last();
        await network.click();
        assert.equal(await inspector.locator('tbody tr').count(), 4);
        await inspector.locator('tbody button').first().click();
        await inspector.locator('.drawerActions button').first().click();
        assert.equal(await network.getAttribute('aria-pressed'), 'true');
        assert.equal(
            await p.locator('.studyBtn,.activePlan,[aria-label="Rencana tersimpan"]').count(),
            0,
        );
        const currentUrl = p.url();
        await inspector.getByRole('button', { name: 'Detail lengkap' }).click();
        const tool = p.frameLocator('iframe[title="Detail lokasi"]');
        await tool.locator('#dlg[open]').waitFor();
        assert.match(await tool.locator('#dlg').innerText(), /K152/);
        assert.equal(await tool.locator('.appbar').isVisible(), false);
        await tool.locator('#dlg').press('Escape');
        await p.locator('.toolSheet').waitFor({ state: 'detached' });
        assert.equal(p.url(), currentUrl);
        assert.equal(await p.locator('#query').inputValue(), 'K152');
        assert.equal(await network.getAttribute('aria-pressed'), 'true');
        await p.locator('.configure').click();
        await p.locator('.settingsBody').waitFor();
        assert.equal(await p.getByLabel('Rencana aktif').count(), 0);
        assert.equal(await p.locator('#planName').count(), 0);
        await p.keyboard.press('Escape');
        if (await inspector.isVisible()) await p.keyboard.press('Escape');
        await p.fill('#query', 'K1321');
        assert.equal(await p.locator('.record').count(), 1);
        assert.match(await p.locator('.record').innerText(), /Wundut/i);
        await p.locator('.record').click();
        await p.locator('.sharedSite').click();
        assert.equal(await inspector.locator('tbody tr').count(), 2);
        assert.match(await inspector.innerText(), /18 mnt/);
        assert.deepEqual(await inspector.locator('th').allTextContents(), [
            'Nama sekolah',
            'Murid',
            'Rute estimasi',
        ]);
        await p.keyboard.press('Escape');
        await p.fill('#query', '');
        await p.locator('.serviceTrigger').click();
        await p.locator('[data-service="shared"]').click();
        assert.ok((await list.innerText()).includes(String(data.list.filter((x) => x.shared).length)));
        assert.deepEqual(errors, []);
        await p.keyboard.press('Escape');
        assert.deepEqual(errors, []);
    } finally {
        await b.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
