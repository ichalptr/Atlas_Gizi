// Browser checks on the saved plan. No writes to plans or settings.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
    const browser = await chromium.launch({ channel: process.env.ATLAS_BROWSER, args: ['--enable-unsafe-swiftshader'] });
    try {
        const p = await browser.newPage({
            viewport: { width: 1440, height: 870 },
            reducedMotion: 'reduce',
        });
        p.setDefaultTimeout(45000);
        const errors = [],
            downloads = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('request', (r) => {
            if (r.url().includes('measure-ntt.bin')) downloads.push(r.url());
        });
        await p.goto('http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || 8127) + '/peta?plan=1');
        const tool = p.getByRole('button', { name: 'Ukur jarak', exact: true });
        const panel = p.locator('.measurePanel');
        const button = (name) => panel.getByRole('button', { name, exact: true });
        const choose = async (id) => {
            await p.fill('#query', id);
            await p.locator('.record').filter({ hasText: id }).first().click();
        };
        await tool.click();
        await p.locator('.tabs button').nth(1).click();
        await choose('50300310');
        await choose('50300310');
        assert.match(await panel.innerText(), /berbeda/);
        assert.equal(downloads.length, 0);
        await choose('50300314');
        await panel.locator('summary').waitFor();
        assert.deepEqual(await panel.locator('.measureValues strong').allTextContents(), [
            '3,54 km',
            '5,33 km',
            '18 mnt',
        ]);
        assert.match(await panel.innerText(), /97 m jalan kaki/);
        await panel.locator('summary').click();
        assert.match(await panel.locator('.measureBreakdown').innerText(), /5,43 km/);
        await panel.locator('summary').click();
        assert.equal(await p.locator('.mapInspector').count(), 0);
        await button('Tukar titik A dan B').click();
        await panel.locator('summary').waitFor();
        assert.match(await panel.locator('.measureStops span').first().innerText(), /50300314/);
        assert.equal(downloads.length, 1);
        await button('Ukur ulang').click();
        await p.waitForTimeout(600);

        // Click the visible school marker, then an arbitrary point on the map.
        const pos = await p.locator('.marks').evaluate((c) => {
            const ctx = c.getContext('2d'),
                im = ctx.getImageData(0, 0, c.width, c.height).data;
            const rect = c.getBoundingClientRect();
            for (let i = 0; i < im.length; i += 4) {
                if (im[i] === 25 && im[i + 1] === 128 && im[i + 2] === 56 && im[i + 3] === 255) {
                    return {
                        x: rect.left + ((i / 4) % c.width),
                        y: rect.top + Math.floor(i / 4 / c.width) + 4,
                    };
                }
            }
        });
        assert.ok(pos, 'School marker missing');
        await p.mouse.click(pos.x, pos.y);
        await panel.locator('.measureStops').waitFor();
        assert.match(await panel.innerText(), /50300314/);
        await p.mouse.click(pos.x + 65, pos.y + 16);
        await panel.locator('.measureValues').waitFor();
        assert.match(await panel.locator('.measureStops span').last().innerText(), /^-10\./);
        await p.keyboard.press('Escape');
        await panel.waitFor({ state: 'hidden' });
        assert.equal(await tool.getAttribute('aria-pressed'), 'false');
        await p.mouse.click(pos.x, pos.y);
        await p.locator('.mapInspector, dialog[open]').first().waitFor();
        await p.keyboard.press('Escape');
        await tool.click();
        await choose('50300310');
        await choose('50301474'); // SD Inpres Ekin I is too far from an eligible road
        await panel.locator('.measureWarning').waitFor();
        assert.match(await panel.innerText(), /250 m/);
        assert.equal(await panel.locator('.measureValues strong').last().innerText(), '—');
        for (const width of [768, 390, 360, 320]) {
            await p.setViewportSize({ width, height: 770 });
            await p.waitForTimeout(250);
            const rect = await panel.boundingBox();
            assert.ok(rect.x >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= 770);
            assert.ok(
                await p.locator('.viewTools').evaluate((el) => {
                    const mode = document.querySelector('.modeTools').getBoundingClientRect();
                    return [...el.children].every((button) => {
                        const r = button.getBoundingClientRect();
                        return r.right <= innerWidth && (r.x >= mode.right || r.y >= mode.bottom);
                    });
                }),
                'Overlapping toolbar at ' + width,
            );
        }
        await button('Tutup pengukuran').click();
        await p.setViewportSize({width:1440,height:870});
        await p.goto('http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || 8127) + '/peta?plan=1&kab=Kab.%20Kupang&kec=Semau');
        await tool.waitFor();
        // The location tab counts kitchens by host district. A fourth kitchen in
        // Semau Selatan also delivers meals to one of the nine schools in Semau.
        const plan=await (await p.request.get(new URL('/plans/1',p.url()).href)).json();
        const local=plan.list.filter(s=>s.kec==='Semau');
        const students=plan.schools.filter(s=>s.kec==='Semau');
        assert.equal(local.length,3);
        assert.equal(new Set(students.map(s=>s.service)).size,4);
        assert.ok(students.every(s=>s.service && s.travelMinutes<=20));
        assert.equal(await p.locator('.record').count(),local.length);
        for(const host of local)assert.equal(await p.locator('.record').filter({hasText:host.code+' '}).count(),1);
        await p.locator('.tabs button').nth(1).click();
        assert.equal(await p.locator('.record').count(), 9);
        await p.getByLabel('Status layanan').selectOption('check');
        assert.equal(await p.locator('.record').count(), 0);
        await p.goto('http://127.0.0.1:' + (process.env.ATLAS_TEST_PORT || 8127) + '/peta?plan=1&kab=Kab.%20Belu');
        await tool.waitFor();
        await p.locator('.tabs button').nth(1).click();
        await p.getByLabel('Status layanan').selectOption('check');
        await p.fill('#query','50301474');
        await p.locator('.record').first().click();
        await p.getByText(/Akses kendaraan belum terpetakan dalam 250 m/).first().waitFor();
        assert.deepEqual(errors, []);
        console.log(
            'Measurement: sidebar, road path, ETA, reverse, map picks, reset, Escape, no road and mobile passed',
        );
    } finally {
        await browser.close();
    }
})();
