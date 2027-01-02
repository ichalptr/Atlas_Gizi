// Read-only report and map regressions for the initial NTT plan. Start Laravel on port 8127.
const { chromium } = require('playwright'),
    assert = require('node:assert/strict');
const { list: planned } = require('../storage/app/default.json');
const satellites = planned.filter((r) => r.type === 'sat');
const charged = satellites.filter((r) => r.monthly != null);
const fmt = (n) => n.toLocaleString('id-ID');
const totals = (rows, key) => rows.reduce((sum, r) => sum + r[key], 0);
(async () => {
    const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        p.setDefaultTimeout(45000);
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        const url = 'http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || '8127');
        // The selected map point lies beyond the first 60 sidebar rows.
        await p.goto(url + '/analisis?plan=1&kab=Kab.+Kupang');
        await p.waitForSelector('.maplibregl-canvas');
        await p.locator('.segment button').first().click();
        await p.waitForTimeout(400);
        const list = p.getByRole('tab', { name: /Daftar/ }),
            summary = p.getByRole('tab', { name: /Ringkasan/ });
        await list.click();
        await p.locator('.record').filter({ hasText: 'K152 ·' }).first().click();
        await p.waitForTimeout(650); // Locate actual satellite markers in the map overlay.
        // Nunkurus now shares K389. Besleu is still beyond the first page and visible on the map.
        assert.ok(planned.filter(r => r.kab === 'Kab. Kupang').findIndex(r => r.code === 'K597') >= 60);
        await p.mouse.move(715,440);
        await p.mouse.wheel(0,160);
        await p.waitForTimeout(950);
        const marks = p.locator('.marks');
        const hits = await marks.evaluate((c) => {
            const ctx = c.getContext('2d'),
                pixels = ctx.getImageData(0, 0, c.width, c.height).data,
                result = [];
            for (let y = 15; y < c.height - 15; y++)
                for (let x = 15; x < c.width - 15; x++) {
                    const teal = (i) => pixels[i] === 0 && pixels[i + 1] === 125 && pixels[i + 2] === 121;
                    let a = 4 * (y * c.width + x),
                        jump = c.width * 20;
                    if (
                        pixels[a] === 255 &&
                        pixels[a + 1] === 255 &&
                        pixels[a + 2] === 255 &&
                        teal(a - 20) &&
                        teal(a + 20) &&
                        teal(a - jump) &&
                        teal(a + jump) &&
                        !result.some((t) => Math.hypot(x - t.x, y - t.y) < 10)
                    )
                        result.push({ x: x + 1, y: y + 1 });
                }
            return result;
        });
        const mapBox = await marks.boundingBox();
        for (const pt of hits) {
            const x = mapBox.x + pt.x,
                y = mapBox.y + pt.y;
            await p.mouse.move(x, y);
            await p.waitForTimeout(80);
            if (
                (await p.locator('.mapTip').count()) &&
                (await p.locator('.mapTip').innerText()).includes('K597')
            ) {
                await p.mouse.click(x, y);
                break;
            }
        }

        const selected = p.locator('.mapInspector[open]');
        const canvas = await p.locator('.maplibregl-canvas').elementHandle();
        const scale = await p.locator('.maplibregl-ctrl-scale').innerText();
        const checkMap = async () => {
            assert.equal(
                await canvas.evaluate((el) => el === document.querySelector('.maplibregl-canvas')),
                true,
            );
        };
        assert.match(await selected.innerText(), /K597/);
        assert.match(await p.locator('.records article.selected').innerText(), /K597/);
        assert.equal(await p.locator('.tray').count(), 0);
        await p.locator('.top nav a').nth(2).click();
        await p.waitForSelector('.groups.phases');
        await checkMap();
        assert.match(await selected.innerText(), /K597/);
        await p.locator('.top nav a').first().click();
        await p.waitForSelector('#query');
        await checkMap();
        assert.match(await selected.innerText(), /K597/);
        assert.equal(await p.locator('.maplibregl-ctrl-scale').innerText(), scale);
        await p.locator('.top nav a').nth(2).click();
        await p.waitForSelector('.groups.phases');
        await checkMap();
        await list.click();
        assert.match(await p.locator('.records article.selected').innerText(), /K597/);
        await summary.click();
        await p.keyboard.press('Escape');
        await p.selectOption('[aria-label="Kabupaten atau kota"]', '');
        await p.locator('.groups button').nth(2).click();
        async function checkExport(n, cost, first) {
            const [file] = await Promise.all([
                p.waitForEvent('download'),
                p.locator('button.export').click(),
            ]);
            const lines = require('node:fs')
                .readFileSync(await file.path(), 'utf8')
                .trim()
                .split(/\r?\n/)
                .slice(1);
            assert.equal(lines.length, n);
            let cumulative = 0;
            for (const line of lines) {
                const row = line.slice(1, -1).split('","');
                assert.ok(+row[5] >= first && +row[5] <= 2);
                cumulative += Number(row[10]);
                assert.equal(Number(row[11]), cumulative);
            }
            assert.equal(cumulative, cost);
            await file.delete();
        }
        const second = planned.filter((r) => r.phase === 2);
        assert.ok(second.length > 0);
        await checkExport(second.length, totals(second, 'price') * 1e6, 2);
        await p.selectOption('[aria-label="Cakupan fase"]', 'through');
        const previous = planned.filter((r) => r.phase <= 2);
        await checkExport(previous.length, totals(previous, 'price') * 1e6, 1);
        await p.selectOption('[aria-label="Kabupaten atau kota"]', 'Kab. Kupang');
        await p.selectOption('[aria-label="Kecamatan"]', 'Kupang Timur');
        await p.locator('.groups button').nth(2).click();
        const east = planned.filter((r) => r.kab === 'Kab. Kupang' && r.kec === 'Kupang Timur');
        const phaseTwo = east.filter((r) => r.phase === 2);
        await checkExport(phaseTwo.length, totals(phaseTwo, 'price') * 1e6, 2);
        await p.locator('.serviceTrigger').click();
        await p.locator('[data-service="sat"]').click();
        const sats = phaseTwo.filter((r) => r.type === 'sat');
        await checkExport(sats.length, totals(sats, 'price') * 1e6, 2);
        await p.fill('#lookup', 'K152');
        await checkExport(1, 900000000, 2);
        await list.click();
        await p.locator('.record').click();
        await p.locator('.mapInspector .detailTabs button').last().click();
        await p.locator('.mapInspector').getByRole('button', { name: 'Detail lengkap' }).click();
        await p.frameLocator('.toolSheet iframe').locator('#dlg[open]').waitFor();
        await p.getByLabel('Tutup panel').click();
        await checkMap();
        assert.equal(await p.inputValue('#lookup'), 'K152');
        assert.equal(
            await p.locator('.mapInspector .detailTabs button').last().getAttribute('aria-pressed'),
            'true',
        );
        await p.keyboard.press('Escape');
        assert.equal(await p.locator('.tray').count(), 0);
        await summary.click();
        await p.locator('.expandMap').click();
        assert.equal(await p.locator('.directory,.tray').count(), 0);
        await p.keyboard.press('Escape');
        await p.waitForSelector('.directory');
        await p.fill('#lookup', '00000000000');
        await p.waitForSelector('.reportEmpty');
        assert.equal(await p.locator('.maplibregl-canvas').count(), 1);
        await p.locator('.clearFilters').click();
        await p.getByRole('button', { name: 'Logistik', exact: true }).click();
        await checkMap();
        const freight = p.locator('.freight');
        const local = east.filter((r) => r.type === 'sat');
        const known = local.filter((r) => r.monthly != null);
        assert.ok(
            (await freight.innerText()).includes(known.length + ' dari ' + local.length + ' satelit'),
        );
        assert.ok((await freight.innerText()).includes('Rp' + fmt(totals(known, 'monthly'))));
        await p.selectOption('[aria-label="Kabupaten atau kota"]', '');
        const overview = await freight.innerText();
        assert.ok(overview.includes('Rp' + fmt(totals(charged, 'monthly'))), overview);
        assert.ok(overview.includes(fmt(charged.length) + ' dari ' + fmt(satellites.length)), overview);
        assert.ok(overview.includes(fmt(totals(satellites, 'kg')) + ' kg'), overview);
        await p.locator('.shippingFilter').getByText('Cek akses').click();
        assert.ok((await list.innerText()).includes(fmt(satellites.length - charged.length)));
        assert.match(await freight.locator('strong').innerText(), /Belum dihitung/);
        await list.click();
        assert.equal(await p.locator('.recordAmount strong.unpriced').count(), 60);
        await summary.click();
        await p.locator('.shippingFilter').getByText('Terhitung').click();
        assert.ok((await list.innerText()).includes(fmt(charged.length)));
        await p.selectOption('[aria-label="Kabupaten atau kota"]', 'Kab. Kupang');
        await p.selectOption('[aria-label="Kecamatan"]', 'Kupang Timur');
        await p.selectOption('[aria-label="Fase logistik"]', '2');
        await p.fill('#lookup', 'K152');
        assert.match(await freight.innerText(), /Rp2\.000\.000/);
        assert.match(await freight.innerText(), /1\.168 kg/);
        await checkExport(1, 900000000, 2);
        await freight.getByText('Tarif wilayah').click();
        const tariff = p.frameLocator('.toolSheet iframe');
        await tariff.locator('#areaPrice').waitFor();
        assert.match(await tariff.locator('#dlg').innerText(), /Kupang Timur/);
        await p.getByLabel('Tutup panel').click();
        await checkMap();
        assert.equal(await p.inputValue('#lookup'), 'K152');
        await p.selectOption('[aria-label="Kabupaten atau kota"]', '');
        await p.getByRole('button', { name: 'Pembangunan', exact: true }).click();
        await p.setViewportSize({ width: 390, height: 844 });
        await p.waitForSelector('.locate');
        await p.locator('.locate').click();
        await list.click();
        await p.locator('.record').first().click();
        await p.waitForSelector('.mapInspector[open]');
        await p.keyboard.press('Escape');
        assert.equal(await p.locator('.tray').count(), 0);
        await p.locator('.locate').click();
        await p.waitForSelector('#lookup');
        console.log(
            'Passed map and sidebar navigation, phase totals, CSV, integrated tools, monthly estimates, layout and mobile checks.',
        );
        assert.deepEqual(errors, []);
    } finally {
        await b.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
