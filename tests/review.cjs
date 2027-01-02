// Invoked only by roundtrip.cjs after the database isolation check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const policy = require('../planner/network-policy.json');
module.exports = async (page, root) => {
    const getPlan = async id => (await page.request.get(root + '/plans/' + id)).json();
    const before = await getPlan(1);
    const frame = page.frameLocator('.toolSheet iframe');
    const open = async path => {
        await page.goto(root + path, {waitUntil:'domcontentloaded'});
        await page.locator('.top').waitFor();
    };
    const csv = async () => {
        const [file] = await Promise.all([page.waitForEvent('download'),page.locator('button.export').click()]);
        const [header,...rows] = fs.readFileSync(await file.path(),'utf8').trim().split(/\r?\n/);
        return {fields:header.slice(1,-1).split('","'), rows};
    };
    const token = await page.locator('meta[name=csrf-token]').getAttribute('content');
    const log = require('../planner/route-input.cjs')().defaultFreight;
    for (const [patch,field] of [
        [{config:{centralCapacity:2750}},'config.centralCapacity'],
        [{config:{direct:30,radius:10,supplyMax:200}},'config.direct'],
        [{config:{spacing:3}},'config'],
        [{log:{...log,mode:'sea'}},'log'],
        [{rates:[{kab:'Kab. Rote Ndao',district:'Loaholu',sat:null,log:{...log,mode:'air'}}]},'log'],
    ]) {
        const res = await page.request.post(root+'/plans', {
            headers: {Accept:'application/json','X-CSRF-TOKEN':token},
            data: {...before.settings,name:'Uji validasi',...patch},
        });
        assert.equal(res.status(),422);
        assert.ok((await res.json()).errors[field],field);
    }
    await open('/data?plan=1');
    const summary = await page.getByText('Parameter simulasi',{exact:true}).locator('..').innerText();
    assert.match(summary,/2\.000 porsi sekolah per SPPG/);
    assert.match(summary,/Radius satelit 6 km, SPPG 6 km/);
    await open('/peta?plan=1');
    const {fields, rows:locations}=await csv();
    const lat=fields.indexOf('Lintang');
    assert.ok(lat>=0);
    assert.equal(locations.length,before.list.length);
    assert.ok(locations.every((s,i)=>Number(s.split('","')[lat])===before.list[i].lat));
    await page.locator('.configure').click();
    await page.locator('.settingsMore').click();
    await frame.locator('[name=direct]').fill('3');
    await frame.locator('#restoreGeo').click();
    const config=await frame.locator('#nttForm').evaluate(form =>
        Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,+v])));
    assert.deepEqual(config,policy.defaults);
    await frame.locator('#nttForm button[type=submit]').click();
    await page.locator('.toolSheet').waitFor({state:'detached'});
    await page.getByText('Atur bobot',{exact:true}).click();
    await frame.locator('#weightPreview').waitFor();
    assert.ok((await frame.locator('#weightPreview').innerText()).includes(before.list[0].code));
    console.log('OK: API limits, current defaults, priority preview and numeric latitude',locations.length);
    await open('/anggaran?plan=1&kab=Kab.+Kupang&kec=Loaholu');
    await page.locator('.reportTools').click();
    await frame.getByText('Periksa wilayah',{exact:true}).waitFor({state:'attached'});
    assert.equal(await frame.locator('#freightForm').count(),0);
    for (const withKab of [true,false]) {
        await open('/anggaran?plan=1');
        if (withKab) await page.getByLabel('Kabupaten atau kota').selectOption('Kab. Rote Ndao');
        await page.getByLabel('Kecamatan',{exact:true}).selectOption('Loaholu');
        await page.locator('.reportTools').click();
        await frame.locator('#areaPrice').waitFor();
        assert.match(await frame.locator('.modal-head').innerText(),/Loaholu, Kab. Rote Ndao/);
        assert.equal(await frame.locator('input[name=mode]').count(),1);
        assert.equal(await frame.locator('input[name=mode]:checked').inputValue(),'auto');
        assert.match(await frame.locator('#freightPreview').innerText(),/4\.000\.000/);
        if(withKab) await frame.locator('#areaPrice').fill('975');
        else await frame.locator('#f-road').fill('475000');
        await frame.locator('#freightForm button[type=submit]').click();
        const [response] = await Promise.all([
            page.waitForResponse(r=>r.url()===root+'/plans' && r.request().method()==='POST'),
            frame.locator('#planForm button[type=submit]').click(),
        ]);
        assert.equal(response.status(),201);
        const {id} = await response.json();
        await page.waitForURL(u=>u.searchParams.get('plan')===String(id));
        await page.reload();
        await page.locator('.investment').waitFor();
        const d=await getPlan(id);
        assert.equal(d.settings.rates.length,1);
        assert.equal(d.settings.rates[0].district,'Loaholu');
        assert.equal(d.settings.rates[0].kab,'Kab. Rote Ndao');
        assert.equal(d.settings.log.road,500000);
        const changed=d.list.filter(r=>withKab?r.price===975:r.monthly===1900000);
        assert.ok(changed.length && changed.every(r=>r.kec==='Loaholu' && r.kab==='Kab. Rote Ndao'));
        console.log('OK: Loaholu',withKab?'with regency':'district only',changed.length,'local, 0 external');
    }
    const archive=await getPlan(2);
    await open('/anggaran?plan=2&kab=Kab.+Rote+Ndao&kec=Loaholu');
    await page.locator('.reportTools').click();
    await frame.getByText('Periksa wilayah',{exact:true}).waitFor({state:'attached'});
    assert.equal(await frame.locator('#freightForm').count(),0);
    await open('/peta?plan=2');
    await page.locator('.tabs button').nth(1).click();
    await page.getByLabel('Status layanan').selectOption('check');
    const {rows:held}=await csv();
    assert.equal(held.length,archive.schools.filter(s=>s.status==='check').length);
    assert.ok(held.length && held.every(line=>line.includes('"Sasaran belum dialokasikan"')));
    console.log('OK: archive CSV',held.length,'schools pending');
    await page.addInitScript(() => {
        const post = Worker.prototype.postMessage;
        window.legs = {};
        Worker.prototype.postMessage = function(message,...args) {
            if(message.legs) for(const {key,b} of message.legs) window.legs[key]=b;
            return post.call(this,message,...args);
        };
    });
    await open('/peta?plan=1');
    await page.locator('.tabs button').nth(1).click();
    const feet=before.schools.filter(s=>s.footJunction);
    for (const s of feet) {
        await page.fill('#query',s.id);
        await page.locator('.record').first().click();
        await page.locator('.mapInspector').getByText('Akses akhir').waitFor();
        const key=s.service+'/'+s.id;
        await page.waitForFunction(k=>window.legs[k],key);
        assert.deepEqual(await page.evaluate(k=>window.legs[k],key),s.footJunction);
        await page.keyboard.press('Escape');
    }
    assert.deepEqual((await getPlan(1)).totals,before.totals);
    console.log('OK: worker routes to junction for all',feet.length,'walk connections');
};
