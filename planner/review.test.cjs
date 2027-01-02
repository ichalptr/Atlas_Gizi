const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { gunzipSync } = require('node:zlib');
const { policy, effectiveConfig } = require('./network-settings.cjs');
const { schools, units, km } = require('./route-input.cjs')();
const { RoadNetwork } = require('../resources/js/measurement/route.ts');
const { schoolStatus, serviceLabel, download } = require('../resources/js/types.ts');
const read = file => fs.readFileSync(require.resolve(file), 'utf8');
const editor = new Function('workspace', read('../resources/studies/network.js') +
    '\nreturn { tariffScope, networkConfig, networkTariff };');
const solve = require('./service-network.cjs');
const d = solve({sat:900, hub:2400, profile:'Seimbang', transfers:[]});
const regions = Object.fromEntries(Object.entries(Object.groupBy(d.schools, s => s.kab))
    .map(([kab, rows]) => [kab, [...new Set(rows.map(r => r.kec))]]));
const {tariffScope, networkConfig} = editor({ policy });

test('Every district resolves exactly or requires its regency, never a wider scope', () => {
    for (const [kab, districts] of Object.entries(regions)) {
        for (const district of districts) {
            assert.deepEqual(tariffScope(regions, kab, district), {kab, district});
            const unique = Object.values(regions).filter(x => x.includes(district)).length === 1;
            assert.deepEqual(tariffScope(regions, '', district), unique ? {kab, district} : null);
        }
    }
    assert.deepEqual(tariffScope(regions, '', 'Loaholu'), {kab:'Kab. Rote Ndao', district:'Loaholu'});
    assert.equal(tariffScope(regions, 'Kab. Kupang', 'Loaholu'), null);
    assert.equal(tariffScope(regions, '', 'Tidak ditemukan'), null);
    assert.equal(tariffScope(regions, 'Tidak ditemukan', ''), null);
    assert.equal(tariffScope({A:['X'], B:['X']}, '', 'X'), null);
    assert.deepEqual(tariffScope(regions, '', ''), {kab:'', district:''});
});

test('Solver, saved projection and editor use the same effective limits', () => {
    assert.deepEqual(d.analysis.config, policy.defaults);
    assert.equal(d.analysis.capacity, policy.defaults.centralCapacity - policy.reserved);
    for (const config of [{}, policy.defaults, {centralCapacity:3000, radius:1.5, supplyMax:60},
        {centralCapacity:2750, direct:30, radius:10, supplyMax:200, spacing:10}]) {
        assert.deepEqual(networkConfig(config), effectiveConfig(config));
        assert.ok(!('spacing' in networkConfig(config)));
    }
    assert.deepEqual(networkConfig({direct:30, radius:10, supplyMax:200, centralCapacity:2750}),
        {...policy.defaults, supplyMax:60});
});

test('New automatic plans reject unsupported settings before allocation', () => {
    for (const config of [{centralCapacity:2750}, {radius:6.1}, {direct:30}, {supplyMax:61},
        {spacing:3}, {estimate:1.2}, {radius:0}, {estimate:10001}]) {
        assert.throws(() => solve({...d.settings, config}), /Parameter jaringan/);
    }
    for (const log of [{mode:'air',plusRoad:false}, {mode:'auto',plusRoad:true}]) {
        assert.throws(() => solve({...d.settings, log}), /moda otomatis/);
        assert.throws(() => solve({...d.settings, rates:[{log}]}), /moda otomatis/);
    }
    const rule = {kab:'Kab. Rote Ndao', district:'Loaholu', sat:975, log:null};
    assert.throws(() => solve({...d.settings, rates:[rule,rule]}), /ganda/);
    assert.throws(() => solve({...d.settings, rates:[{...rule,kab:'Kab. Kupang'}]}), /tidak ditemukan/);
});

test('Priority references stay on the host island, including sites without any existing SPPG', () => {
    const source = new Map(schools.map(s => [s.id, s]));
    for (const r of d.list) {
        const host = source.get(r.hostId);
        assert.ok(r.members.includes(r.hostId) && host.lat === r.lat && host.lon === r.lon);
        const distances = units.filter(u=>u.land===host.land).map(u=>km(host,u));
        assert.equal(r.priorityDistance, distances.length ? Math.min(...distances) : null);
        if (!distances.length) {
            assert.equal(r.level,'check');
            assert.equal(r.score,null);
            assert.equal(r.rank,null);
        } else assert.ok(Number.isFinite(r.score));
    }
    const basarani = d.list.find(r=>r.code==='K1327');
    assert.equal(basarani.phase,1);
    assert.equal(basarani.priorityDistance.toFixed(2),'13.31');
    assert.equal(d.list.find(r=>r.code==='B14179').level,'check');
});

test('A temporary service code cannot mark a held school as allocated', () => {
    const school = {service:'K855',status:'check'};
    assert.equal(schoolStatus(school), 'Sasaran belum dialokasikan');
    assert.equal(serviceLabel(school), 'Belum dialokasikan');
    assert.equal(schoolStatus({...school,status:'direct'}), 'Langsung dari SPPG');
    assert.equal(schoolStatus({...school,status:'plan',estimatedAccess:true}), 'Proyeksi akses');
});

test('CSV retains negative numbers and protects untrusted strings', async () => {
    const previous = global.document;
    let csv;
    global.document = {createElement:()=>({click(){ csv=fetch(this.href).then(r=>r.text()); }})};
    try {
        download('test', ['lat','label'], [[-8.2099,'-1+1'],[-9.4,'=2+2']]);
        const lines = (await csv).split('\r\n');
        assert.equal(lines[1], '"-8.2099","\'-1+1"');
        assert.equal(lines[2], '"-9.4","\'=2+2"');
    } finally { global.document = previous; }
});

test('Every walking leg joins a drivable road at the correct endpoint with the planned distance', () => {
    const bytes = gunzipSync(require('./source/measure-network.cjs')(require('./source/roads.json')));
    const roads = new RoadNetwork(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    const walking = d.schools.filter(s=>s.footJunction);
    assert.ok(walking.some(s=>s.footTrail) && walking.some(s=>s.footLine));
    for (const s of walking) {
        const origin = [...d.list,...d.units].find(r=>r.code===s.service);
        const { route } = roads.route([origin.lon,origin.lat],s.footJunction);
        assert.equal(Math.ceil(route.roadM), s.roadMeters - s.walkMeters, s.id);
        assert.ok(s.confirmSite && (s.footLine ?? s.footTrail).length >= 2);
        if (s.footTrail) assert.deepEqual(s.footTrail.at(-1),s.footJunction);
    }
});
