// The map occupies the workspace. Opening or resizing a floating panel must not move any marker.
const { chromium } = require('playwright'),
    assert = require('node:assert/strict');
(async () => {
    const url = 'http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || '8130');
    const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        p.setDefaultTimeout(35000);
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        const table = p.locator('dialog.locationTable[open]'),
            button = p.locator('.openLocations');
        const columnPositions = () =>
            table.locator('thead th, footer button').evaluateAll((elements) =>
                elements.map((el) => {
                    const { x, width } = el.getBoundingClientRect();
                    return [x, width];
                }),
            );
        const nextPage = async () => {
            const before = await columnPositions();
            await table.locator('[aria-label="Halaman berikutnya"]').click();
            assert.deepEqual(await columnPositions(), before, 'Columns and arrows moved on pagination');
        };
        const wait = (ms) => p.waitForTimeout(ms);
        const camera = async () => {
            await wait(500);
            return p.locator('.marks').evaluate((c) => {
                const ctx = c.getContext('2d'),
                    pixels = new Uint32Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer);
                let fingerprint = 0;
                for (let i = 0; i < pixels.length; i++)
                    if (pixels[i]) fingerprint = (Math.imul(fingerprint, 31) + pixels[i] + i) | 0;
                return [
                    fingerprint,
                    c.width,
                    c.height,
                    document.querySelector('.maplibregl-ctrl-scale')?.textContent,
                ];
            });
        };
        await p.goto(url + '/peta?plan=1');
        await p.waitForSelector('.maplibregl-canvas');
        await wait(900);
        const view = await camera(),
            splitter = p.locator('.splitter');
        assert.notEqual(view[0], 0);
        const resize = async (key) => {
            await splitter.press(key);
            assert.deepEqual(await camera(), view);
            return Number(await splitter.getAttribute('aria-valuenow'));
        };
        const max = await resize('End'),
            min = await resize('Home');
        assert(max > min);
        await resize('Enter');
        console.log('Map stable', view, min, max);
        await button.click();
        assert.equal(await table.locator('tbody tr').count(), 50);
        await nextPage();
        assert.match(await table.locator('footer').innerText(), /51/);
        await table.locator('[aria-label="Perbesar tabel"]').click();
        assert((await table.boundingBox()).height > 800);
        await nextPage();
        await nextPage();
        await p.keyboard.press('Escape');
        assert.equal(await table.count(), 0);
        assert.deepEqual(await camera(), view);
        await p.locator('.expandMap').click();
        assert.deepEqual(await camera(), view);
        await p.keyboard.press('t');
        // The optimiser can retire individual sites between plan revisions.
        const plan = await (await p.request.get(url + '/plans/1')).json();
        const satellite = plan.list.find((site) => site.type === 'sat');
        assert.match(satellite.code, /^K\d+$/);
        await table.locator('input').fill(satellite.code);
        assert.equal(await table.locator('tbody tr').count(), 1);
        await table.locator('.tableFocus').click();
        assert.equal(await table.count(), 0);
        console.log('Focus', await p.locator('.focusLabel').innerText());
        assert.match(await p.locator('.focusLabel').innerText(), new RegExp('\\b' + satellite.code + '\\b'));
        await p.keyboard.press('Escape');
        await p.goto(url + '/peta?plan=1');
        await p.locator('.tabs button').nth(1).click();
        await button.click();
        await nextPage();
        const schoolColumns = await columnPositions();
        await table.locator('input').fill('50300846');
        assert.equal(await table.locator('tbody tr').count(), 0);
        assert.deepEqual(await columnPositions(), schoolColumns);
        assert.match(await table.locator('.omittedSchools').innerText(), /Merger/);
        await table.locator('input').fill('50300438');
        assert.equal(await table.locator('tbody tr').count(), 1);
        assert.match(await table.innerText(), /Lelogama/i);
        await table.locator('td button').first().click();
        const school = p.locator('dialog[open]:not(.locationTable)');
        await school.waitFor();
        assert.match(await school.innerText(), /Status ODS/);
        assert.match(await school.innerText(), /Aktif/);
        await p.keyboard.press('Escape');
        await p.fill('#query', '50305146');
        assert.match(await p.locator('.records .omittedSchools').innerText(), /Ganda/);
        assert.equal(await p.locator('.records .record').count(), 0);
        await p.locator('.tabs button').nth(2).click();
        await button.click();
        assert.match(await table.locator('thead').innerText(), /Kapasitas/i);
        await nextPage();
        await table.locator('[aria-label="Tutup tabel"]').click();
        for (const [route, label] of [
            ['/analisis?plan=1', 'Analisis'],
            ['/anggaran?plan=1', 'Anggaran'],
            ['/anggaran?plan=1&tab=logistik', 'Logistik'],
        ]) {
            await p.goto(url + route);
            await button.click();
            assert.match(await table.locator('h2').innerText(), new RegExp(label));
            await nextPage();
            await table.locator('[aria-label="Perbesar tabel"]').click();
            await p.keyboard.press('Escape');
        }
        await p.goto(url + '/data?plan=1');
        const audit = p.locator('a[href="/verifikasi-sd-ntt.csv"]');
        await audit.waitFor();
        const response = await p.request.get(await audit.evaluate((a) => a.href));
        assert.equal(response.status(), 200);
        const rows = (await response.text()).trim().split(/\r?\n/);
        assert.equal(rows.length, require('../planner/source/status.json').summary.checked + 1);
        assert.ok(rows.find((s) => s.includes('50300846')).includes('Dikecualikan'));
        await p.setViewportSize({ width: 390, height: 844 });
        await p.goto(url + '/peta?plan=1');
        await button.click();
        await table.locator('[aria-label="Perbesar tabel"]').click();
        await nextPage();
        const box = await table.boundingBox();
        assert(box.width <= 390 && box.height <= 844 && box.height >= 765);
        assert.deepEqual(errors, []);
        console.log('Location table, filters, keyboard, map links and narrow layout passed');
    } finally {
        await b.close();
    }
})().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
