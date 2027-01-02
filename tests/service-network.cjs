// Read-only check of the Laravel projection, map and inspector. Uses the local default rates.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin='http://127.0.0.1:'+(process.env.ATLAS_TEST_PORT||8127);
(async()=>{
    const browser=await chromium.launch({channel:process.env.ATLAS_BROWSER,args:['--enable-unsafe-swiftshader']});
    try{
        const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        const data=await (await page.request.get(origin+'/plans/1')).json();
        assert.equal(data.plannerVersion,'network-v8');
        const semau=data.analysis.comparisons.find(c=>c.crossing);
        const site=data.list.find(r=>r.water&&r.members.length>1);
        assert.ok(site.via.length>2);
        const fmt=n=>n.toLocaleString('id-ID');
        const capture=async name=>{
            if(process.env.ATLAS_SCREEN_DIR){
                await page.evaluate(()=>document.fonts.ready);
                await page.screenshot({path:require('node:path').join(process.env.ATLAS_SCREEN_DIR,name+'.png')});
            }
        };
        await page.goto(origin+'/data?plan=1',{waitUntil:'domcontentloaded'});
        const {before,after}=data.analysis.projection.economy;
        assert.equal((before.present-after.present)/1e9,15.9);
        const [history]=await Promise.all([page.waitForEvent('download'),page.getByText('Unduh riwayat pengalihan (CSV)').click()]);
        const rows=require('node:fs').readFileSync(await history.path(),'utf8').trim().split('\n');
        assert.equal(rows.length, data.analysis.projection.economy.changes.length + 1);
        await page.goto(origin+'/analisis?plan=1',{waitUntil:'domcontentloaded'});
        await page.locator('.networkReview').waitFor();
        assert.equal(await page.locator('.economicReview').count(),0);
        assert.doesNotMatch(await page.locator('.networkReview').textContent(),/Hemat Rp|Unduh riwayat pengalihan/);
        await page.locator('.provinceReview summary').click();
        const scenarios=await page.locator('.provinceReview .costLine').allInnerTexts();
        assert.equal(scenarios.length,3);
        assert.ok((await page.locator('.networkTitle').innerText()).includes(fmt(data.analysis.projection.targetPupils)+' murid sasaran'));
        assert.ok(scenarios[0].includes(fmt(data.analysis.projection.baseDirect.pupils)+' murid'));
        assert.ok(scenarios[2].includes(fmt(data.analysis.projection.projected)+' proyeksi'));
        assert.ok(scenarios[2].includes(fmt(data.schools.length-data.held)+' SD'));
        await page.locator('.maplibregl-canvas').waitFor();
        await capture('atlas-ntt-pilihan');
        await page.goto(origin+'/analisis?plan=1&cari=Semau',{waitUntil:'domcontentloaded'});
        await page.locator('.marks').waitFor();
        await page.getByRole('button',{name:'Distribusi',exact:true}).click();
        await page.locator('.islandReview').getByText(/Selisih untuk SD/).waitFor();
        await capture('atlas-semau-final');
        await page.locator('.islandReview details summary').click();
        const comparison=await page.locator('.networkReview').innerText();
        assert.ok(comparison.includes(fmt(semau.selected.pupils)+' murid'));
        assert.ok(comparison.includes('Rp'+fmt(semau.crossing.drone)));
        await page.getByRole('tab',{name:/Daftar/}).click();
        await page.locator('.record').filter({hasText:site.code+' '}).first().click();
        await page.locator('.note').filter({hasText:'Bolok'}).first().waitFor();
        await Promise.all([
            page.waitForResponse(r=>r.url().includes('measure-ntt.bin')&&r.ok()),
            page.locator('.detailTabs button').last().click(),
        ]);
        assert.ok((await page.locator('table').last().innerText()).includes('mnt'));
        await page.goto(origin+'/peta?plan=1',{waitUntil:'domcontentloaded'});
        await page.fill('#query','B14815');
        await page.locator('.record').filter({hasText:'B14815'}).first().click();
        await page.getByText(/Rp660 juta lebih mahal/).first().waitFor();
        await page.getByText('Rp11.000.000/bulan',{exact:true}).first().waitFor();
        await capture('atlas-oesao-ekonomi');
        await page.keyboard.press('Escape');
        await page.fill('#query','');
        await page.locator('.configure').click();
        await page.fill('#discount','-1');
        assert.ok(await page.locator('.drawerActions button').last().isDisabled());
        await page.fill('#discount','8');
        await page.fill('#fixed','12000000');
        assert.ok(await page.locator('.drawerActions button').last().isEnabled());
        await page.locator('.pendingChanges button').click();
        assert.equal(await page.inputValue('#fixed'),'0');
        await page.keyboard.press('Escape');
        await page.locator('.tabs button').nth(1).click();
        const pahlelo=data.schools.find(s=>s.id==='69757506');
        assert.ok(pahlelo.service && pahlelo.kec==='Semau Selatan' && pahlelo.travelMinutes<=20);
        const jopu=data.schools.find(s=>s.id==='50305680');
        assert.ok(jopu.footLine && jopu.walkMeters === 322);
        for(const [npsn,match] of [['69757506',pahlelo.travelMinutes+' menit'],['50301479','15 menit'],['50301474','499 m'],['50305680',jopu.walkMeters+' m'],['69763277','11 menit']]){
            await page.fill('#query',npsn);
            await page.locator('.record').first().click();
            await page.locator('dd').filter({hasText:match}).first().waitFor();
            await page.keyboard.press('Escape');
        }
        await page.fill('#query','');
        await page.getByLabel('Status layanan').selectOption('check');
        await page.getByRole('tab',{name:new RegExp('Daftar.*'+data.held)}).waitFor();
        await page.getByLabel('Status layanan').selectOption('estimated');
        await page.getByRole('tab',{name:new RegExp('Daftar.*'+data.analysis.projection.projected)}).waitFor();
        const [exported]=await Promise.all([
            page.waitForEvent('download'),
            page.getByRole('button',{name:'Ekspor',exact:true}).click(),
        ]);
        const csv=require('node:fs').readFileSync(await exported.path(),'utf8');
        assert.ok(csv.includes('Status alokasi'));
        assert.equal(csv.split('Proyeksi akses').length-1,data.analysis.projection.projected);
        const estimate=data.schools.find(s=>s.estimatedAccess);
        await page.fill('#query',estimate.id);
        await page.locator('.record').first().click();
        await page.locator('dd').filter({hasText:'Proyeksi garis lurus'}).first().waitFor();
        await capture('atlas-proyeksi');
        await page.goto(origin+'/anggaran?plan=1',{waitUntil:'domcontentloaded'});
        await page.locator('.reportTools').filter({hasText:'Tarif wilayah'}).click();
        await page.frameLocator('iframe').getByText('Hari layanan',{exact:false}).first().waitFor();
        await page.setViewportSize({width:390,height:844});
        await page.goto(origin+'/analisis?plan=1&cari=Semau',{waitUntil:'domcontentloaded'});
        await page.locator('.modeTools .locate').click();
        await page.locator('.islandReview details summary').click();
        for(const width of [390,320,760]){
            await page.setViewportSize({width,height:844});
            const box=page.locator('.networkReview');
            await box.waitFor();
            assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),'Panel terlalu lebar pada '+width);
            if(width===390)await capture('atlas-semau-ponsel');
        }
        assert.deepEqual(errors,[]);
        console.log('OK: Semau, ferry, drone, route worker, service times, boundary holds, projections, exports, tariff panel.');
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
