// Run with Node 22, Playwright + Chromium installed. Always test writes on an isolated local DB.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path'),
    fs = require('node:fs'),
    net = require('node:net');
const base = path.resolve(__dirname, '..');
async function test() {
    const server = net.createServer();
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const addr = '127.0.0.1:' + server.address().port;
    await new Promise((ok) => server.close(ok));
    const root = 'http://' + addr;
    const tmp = fs.mkdtempSync(path.join(base, 'storage', 'roundtrip-'));
    const db = path.join(tmp, 'isolated.sqlite');
    fs.copyFileSync(path.join(base, 'database/database.sqlite'), db);
    const env = {
        ...process.env,
        DB_CONNECTION: 'sqlite',
        DB_DATABASE: db,
        APP_ENV: 'testing',
        CACHE_STORE: 'array',
    };
    execFileSync(
        'php',
        [
            '-r',
            '(new PDO("sqlite:".getenv("DB_DATABASE")))->exec("UPDATE atlas_plans SET name = 123456 WHERE id=1");',
        ],
        { env },
    );
    const child = spawn(
        'php',
        ['-S', addr, '../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php'],
        {
            cwd: path.join(base, 'public'),
            env,
            windowsHide: true,
            stdio: 'ignore',
        },
    );
    let b;
    try {
        if (process.argv.includes('--browser-suite')) {
            for (const file of ['service-network', 'interface', 'measure']) {
                execFileSync(process.execPath, [path.join(__dirname, file + '.cjs')], {
                    env: { ...env, ATLAS_TEST_PORT: addr.split(':')[1] }, stdio: 'inherit', windowsHide: true,
                });
            }
            return;
        }
        b = await chromium.launch({ channel: process.env.ATLAS_BROWSER, args: ['--enable-unsafe-swiftshader'] });
        const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const errors = [];
        p.on('pageerror', (e) => {
            console.log(e.message);
            errors.push(e.message);
        });
        p.on('response', async (r) => {
            if (r.status() >= 400)
                console.log(r.status(), r.url(), (await r.text().catch(() => '')).slice(0, 300));
        });
        p.setDefaultTimeout(70000);
        await p.goto(root + '/kajian/tarif?plan=1&kab=Kab.+Kupang&kec=Kupang+Timur');
        await p.waitForSelector('#areaPrice');
        assert.equal(
            await p.evaluate(() => workspace.plans.find((p) => p.id === 1).name),
            '123456',
            'test DB not isolated',
        );
        if (process.argv.includes('--review')) {
            await require('./review.cjs')(p, root);
            assert.deepEqual(errors, []);
            return;
        }
        await p.fill('#areaPrice', '975');
        await p.fill('#fWeight', '11.5');
        await p.locator('#freightForm').evaluate((f) => f.requestSubmit());
        await p.waitForSelector('#dlg:not([open])', { state: 'attached' });
        await p.locator('[data-page=analysis]').click();
        await p.locator('#editWeights').evaluate((b) => b.click());
        await p.locator('#weightForm input').first().fill('72');
        await p.locator('#weightForm').evaluate((f) => f.requestSubmit());
        await p.locator('#regionalParams').evaluate((b) => b.click());
        assert.deepEqual(await p.locator('[name=centralCapacity] option').evaluateAll(items=>items.map(o=>o.value)), ['2500','3000']);
        await p.selectOption('[name=centralCapacity]', '3000');
        await p.locator('#nttForm').evaluate((f) => f.requestSubmit());
        await p.locator('#planLibrary').click();
        const result = p.waitForResponse(
            (r) => r.url().endsWith('/plans') && r.request().method() === 'POST',
        );
        await p.locator('#planForm button[type=submit]').click();
        const res = await result;
        assert.equal(res.status(), 201);
        // The iframe or document can unload as soon as the POST succeeds.
        await p.waitForURL(u=>u.pathname==='/analisis' && u.searchParams.has('plan'));
        const id = Number(new URL(p.url()).searchParams.get('plan'));
        assert.ok(Number.isSafeInteger(id) && id>1);
        await p.waitForSelector('.groups');
        const plan = await (await p.request.get(root + '/plans/' + id)).json();
        assert.deepEqual(plan.weights, [72, 33, 33]);
        assert.equal(plan.settings.rates[0].log.kgPer100, 11.5);
        assert.equal(plan.settings.rates[0].district, 'Kupang Timur');
        assert.equal(plan.settings.config.centralCapacity, 3000);
        assert.ok(plan.units.every(u=>u.capacity === 2500));
        assert.ok(plan.list.some((r) => r.kec === 'Kupang Timur' && r.price === 975));
        const audit = require('../planner/source/status.json');
        assert.equal(plan.schools.length, audit.summary.active);
        assert.deepEqual(plan.schools.map(s=>s.id).sort(), audit.active);
        assert.deepEqual(plan.verification, audit.summary);
        await p.goto(root + '/kajian/bobot?panel=1&plan=' + id);
        await p.waitForSelector('#weightForm');
        const rows = await p.evaluate(() =>
            workspace.network.sites.map(r => [r.code, r.pupils, r.phase, r.price, r.monthly]),
        );
        assert.deepEqual(
            rows,
            plan.list.map((r) => [r.code, r.pupils, r.phase, r.price, r.monthly]),
        );
        const preview = await p.evaluate(() => rankNetwork(priorityBase(networkPriorityRows()), weights)
            .map(p => [p.r.code, p.rank, p.level, p.score]));
        assert.deepEqual(preview, plan.list.map(r => [r.code, r.rank, r.level, r.score]));
        console.log('Matched', rows.length, 'sites, pupils, phases, investment and monthly logistics');
        await p.goto(root + '/peta?plan=' + id);
        await p.locator('.configure').click();
        await p.fill('#sat', '930');
        const post = p.waitForResponse(
            (r) => r.url().endsWith('/plans') && r.request().method() === 'POST',
        );
        await p.locator('.drawerActions .cds--btn--primary').click();
        const response = await post;
        assert.ok(response.status() === 302 || response.status() === 303);
        await p.waitForURL((u) => u.searchParams.get('plan') == String(id + 1));
        const copy = await (await p.request.get(root + '/plans/' + (id + 1))).json();
        assert.equal(copy.settings.sat, 930);
        assert.deepEqual(copy.settings.rates, plan.settings.rates);
        assert.deepEqual(copy.weights, plan.weights);
        console.log('React saved new base cost, preserving local rates and custom weights');
        // Apply a local freight rate inside the React workspace, saving only in the isolated DB.
        await p.goto(root + '/anggaran?plan=1&kab=Kab.+Kupang&kec=Kupang+Timur');
        await p.locator('.budgetViews button').last().click();
        await p.locator('.freight').getByText('Tarif wilayah').click();
        const tariff = p.frameLocator('.toolSheet iframe');
        await tariff.locator('#f-road').fill('475000');
        await tariff.locator('#freightForm').evaluate((f) => f.requestSubmit());
        await tariff.locator('#planForm').waitFor();
        assert.equal(await tariff.locator('#planChoice,#planForm [name=name]').count(), 0);
        await tariff.locator('#planForm button[type=submit]').click();
        await p.waitForURL(
            (u) => u.pathname === '/anggaran' && u.searchParams.get('plan') === String(id + 2),
        );
        const updated = await (await p.request.get(root + '/plans/' + (id + 2))).json();
        const local = updated.list.filter(r=>r.type==='sat' && r.kec==='Kupang Timur');
        assert.ok(local.length && local.every(r=>r.monthly===1900000));
        assert.ok(updated.list.filter(r=>r.type==='sat' && r.kec!=='Kupang Timur' && !r.water).every(r=>r.monthly===2000000));
        assert.equal(await p.locator('[aria-label="Kecamatan"]').inputValue(), 'Kupang Timur');
        await p.locator('.freight').waitFor();
        await p.goto(root + '/peta');
        await p.locator('.mapTotals .metric-check').waitFor();
        assert.equal(await p.locator('#app').evaluate(el => JSON.parse(el.dataset.page).props.id), id + 2);
        console.log('Monthly freight updated in a separate plan within Anggaran');
        assert.deepEqual(errors, []);
    } finally {
        if (b) await b.close();
        child.kill();
        await new Promise((ok) => setTimeout(ok, 250));
        if (fs.existsSync(db)) fs.unlinkSync(db);
        fs.rmdirSync(tmp);
    }
}
test().catch((e) => {
    console.error(e.stack?.slice(0, 780));
    process.exitCode = 1;
});
