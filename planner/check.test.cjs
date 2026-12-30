const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const data = require('../storage/app/default.json');
const status = require('./source/status.json');
test('Status per NPSN mendahului perbedaan direktori dan riwayat survei', () => {
    const { schools } = require('./source/enrollment.cjs').sourceData();
    assert.equal(status.summary.checked, schools.length);
    assert.deepEqual(
        [...status.active, ...status.excluded.map((s) => s.id)].sort(),
        schools.map((s) => s.id).sort(),
    );
    assert.equal(status.excluded.find((s) => s.id === '50300846')?.status, 'Merger');
    assert.equal(status.excluded.find((s) => s.id === '50300404')?.status, 'Merger');
    assert.equal(status.excluded.find((s) => s.id === '50305146')?.status, 'Ganda');
    assert.ok(status.active.includes('50303067'));
    assert.ok(status.active.includes('50300438'));
    assert.deepEqual(data.verification, status.summary);
    assert.deepEqual(data.inactiveSchools, status.excluded);
    assert.equal(data.schools.find((s) => s.id === '50300438').confirmSite, true);
    assert.deepEqual(
        data.schools.filter((s) => s.estimated).map((s) => [s.id, s.students]),
        [['69895831', 200]],
    );
    assert.equal(status.excluded.find((s) => s.id === '50304232')?.status, 'Merger');
    assert.ok(!data.list.some((r) => r.code === 'B7'));
    assert.ok(!data.units.some((u) => u.code === 'B7'));
});
const run = (options) => {
    const child = spawnSync(process.execPath, [require.resolve('./generate.cjs'), '--json'], {
        input: JSON.stringify(options),
        encoding: 'utf8',
        maxBuffer: 16 * 1024 ** 2,
        timeout: 90000,
    });
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout);
};
function validate(plan) {
    assert.equal(plan.schools.length, status.summary.active);
    assert.deepEqual(plan.schools.map((s) => s.id).sort(), status.active);
    const omitted = new Set(status.excluded.map((s) => s.id));
    assert.ok(!plan.list.some((r) => r.members.some((id) => omitted.has(id))));
    assert.ok(!plan.audit.some((t) => t.key.split('|').some((id) => omitted.has(id))));
    assert.equal(plan.units.filter((x) => !x.proposed).length, 266);
    const ids = plan.list.flatMap((x) => x.members);
    assert.equal(ids.length, new Set(ids).size);
    assert.equal(ids.length, data.totals.sd);
    assert.equal(plan.totals.pupils, data.totals.pupils);
    const planned = plan.schools.filter((s) => s.status === 'plan');
    assert.deepEqual(ids.sort(), planned.map((x) => x.id).sort());
    assert.equal(
        plan.totals.pupils,
        planned.reduce((n, s) => n + s.students, 0),
    );
    assert.ok(plan.units.every((x) => x.used <= x.capacity && x.used + x.remaining === x.capacity));
    assert.ok(plan.list.every((x) => x.type !== 'sat' || x.pupils <= 600));
    const students = new Map(plan.schools.map((s) => [s.id, s]));
    const shared = plan.list.filter((x) => x.shared);
    const origins = shared.flatMap((r) => r.shared.codes);
    assert.equal(origins.length, new Set(origins).size);
    for (const r of shared) {
        assert(r.shared.saving > 0);
        assert.equal(r.type, 'sat');
        assert.ok(r.sourceDistance <= (plan.settings.config?.supplyMax ?? 40));
        assert.equal(
            r.pupils,
            r.members.reduce((v, id) => v + students.get(id).students, 0),
        );
        for (const id of r.members) {
            const s = students.get(id),
                t = r.shared.trips[id];
            assert.equal(s.service, r.code);
            assert(s.distance <= (plan.settings.config?.radius ?? 3));
            assert(t.minutes <= 20 && t.accessM <= 250 && t.roadKm >= 0);
            assert(Math.abs(t.minutes - Math.ceil(t.roadKm * 3 + t.accessM * 0.015)) <= 1);
            assert.deepEqual(t.path[0], [r.lon, r.lat]);
            const [lon, lat] = t.path.at(-1);
            assert(Math.hypot(s.lon - lon, s.lat - lat) < 0.0024);
        }
    }
    assert.equal(
        plan.totals.cost,
        plan.list.reduce((a, x) => a + x.price, 0),
    );
}
test('Proyeksi NTT menggabungkan pasangan yang terhubung jalan', () => {
    validate(data);
    assert.deepEqual(data.totals, {
        sat: 1086,
        sppg: 5,
        sd: 3135,
        pupils: 316805,
        cost: 989400,
    });
});
test('Pengalihan gabungan B3 dan B5 menjaga cakupan', () => {
    // A stored plan selects NPSN groups, not whatever proposal has the same ordinal today.
    const transfers = [
        '50300310|50300334|50300335|50300381|50300402|50300423|50309484|70004212',
        '50303739|50303855|50303904|50303905|50303913|50303923',
    ];
    const alt = run({ transfers });
    validate(alt);
    assert.deepEqual(
        alt.list
            .filter((r) => r.transfer)
            .flatMap((r) => r.members)
            .sort(),
        transfers.join('|').split('|').sort(),
    );
    assert.ok(alt.list.filter((r) => r.transfer).every((r) => r.price === 0));
    assert.deepEqual(alt.totals, { sat: 1084, sppg: 4, sd: 3135, pupils: 316805, cost: 985200 });
    assert.deepEqual(
        alt.audit
            .filter((x) => x.active)
            .map((x) => x.code)
            .sort(),
        ['B3', 'B5'],
    );
});
test('Perubahan tarif dan bobot menerapkan perhitungan baru', () => {
    const plan = run({ profile: 'Pemerataan', sat: 950, hub: 2500 });
    validate(plan);
    assert.deepEqual(plan.weights, [15, 15, 70]);
    assert.equal(plan.totals.cost, plan.totals.sat * 950 + plan.totals.sppg * 2500);
});
test('Wundut dan Loku Lalang berbagi satu titik, akses S74 tetap perlu verifikasi', () => {
    const pair = data.list.find((x) => x.members.includes('50303892'));
    assert.deepEqual(pair.members.slice().sort(), ['50303892', '50304221']);
    assert.equal(pair.pupils, 132);
    assert.equal(pair.source, 'S74');
    assert.equal(pair.monthly, null);
    assert.equal(data.list.filter((x) => x.shared).length, 53);
    assert.deepEqual(pair.shared.codes.slice().sort(), ['K1321', 'K1373']);
    assert.equal(data.list.filter((r) => pair.shared.codes.includes(r.code)).length, 1);
});
test('Tidak ada kehilangan cakupan atau pengalihan beban SPPG', () => {
    const old = run({ config: { sharedSites: false } });
    assert.deepEqual(old.totals, {
        sat: 1139,
        sppg: 5,
        sd: 3135,
        pupils: 316805,
        cost: 1037100,
    });
    assert.deepEqual(
        old.units.map((u) => [u.code, u.used, u.direct]),
        data.units.map((u) => [u.code, u.used, u.direct]),
    );
    assert.deepEqual(
        old.schools.map((s) => [s.id, s.status]),
        data.schools.map((s) => [s.id, s.status]),
    );
    const after = new Map(data.list.flatMap((r) => r.members.map((id) => [id, r])));
    for (const r of old.list)
        for (const id of r.members) {
            assert.equal(after.get(id).source, r.source);
            if (r.monthly !== null) assert.notEqual(after.get(id).monthly, null);
        }
    assert.equal(
        old.totals.cost - data.totals.cost,
        data.list.reduce((sum, r) => sum + (r.shared?.saving || 0), 0),
    );
});
