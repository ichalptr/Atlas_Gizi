const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const status = require('./source/status.json');
const chooseShared = new Function(
    require('node:fs').readFileSync(require.resolve('./source/shared-sites.js'), 'utf8') +
        '\nreturn chooseSharedSites;',
)();
test('Dua gabungan terpisah bisa lebih hemat daripada opsi tunggal terbesar', () => {
    const supplier = { spare: 0 };
    const rows = ['A', 'B', 'C', 'D'].map(code => ({ code }));
    const pair = (i, j, saving) => ({
        rows: [rows[i], rows[j]], keep: rows[i], supplier, extra: 0, saving, worst: 15, mean: 12,
    });
    const result = chooseShared([pair(1, 2, 950), pair(0, 1, 900), pair(2, 3, 900)]);
    assert.equal(result.previous, 950);
    assert.equal(result.selected.reduce((s, o) => s + o.saving, 0), 1800);
    assert.equal(new Set(result.selected.flatMap(o => o.rows)).size, 4);
});
test('Dua kelompok berbeda tidak bisa memakai sisa kapasitas yang sama', () => {
    const supplier = { spare: 300 };
    const group = (saving, extra) => ({
        rows: [{}, {}], supplier, extra, saving, worst: 12, mean: 8,
    });
    const choices = chooseShared([group(950, 210), group(900, 150), group(850, 140)]);
    assert.deepEqual(choices.selected.map(o => o.extra), [150, 140]);
    assert.equal(choices.bounded, 0);
});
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
    const child = spawnSync(process.execPath, [require.resolve('./generate.cjs'), '--legacy-json'], {
        input: JSON.stringify(options),
        encoding: 'utf8',
        maxBuffer: 16 * 1024 ** 2,
        timeout: 90000,
    });
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout);
};
// Regression fixture for replays of the archived transfer model.
const data = run({});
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
    assert.equal(plan.optimization.original - plan.totals.sat, origins.length - shared.length);
    assert.equal(plan.optimization.saving, shared.reduce((n, r) => n + r.shared.saving, 0));
    assert(plan.optimization.saving >= plan.optimization.previous);
    for (const r of shared) {
        assert(r.shared.saving > 0);
        const inputs = r.shared.origins;
        assert.equal(inputs.reduce((n, o) => n + o.pupils, 0), r.pupils);
        assert.equal(inputs.reduce((n, o) => n + o.price, 0), r.price + r.shared.saving);
        assert.deepEqual(inputs.map(o => o.code), r.shared.codes);
        assert(plan.units.find(u => u.code === r.source).satellites.includes(r.code));
        if (inputs.some(o => o.source !== r.source)) {
            assert(!plan.units.find(u => u.code === r.source).proposed);
            assert.match(r.access, /terhubung/);
        }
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
        sat: 1072,
        sppg: 5,
        sd: 3135,
        pupils: 316805,
        cost: 976800,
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
    assert.deepEqual(alt.totals, { sat: 1070, sppg: 4, sd: 3135, pupils: 316805, cost: 972600 });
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
    assert.equal(data.list.filter((x) => x.shared).length, 66);
    assert(data.list.some((x) => x.shared?.codes.length === 3));
    assert.equal(data.optimization.previousCount, 1086);
    assert.equal(data.optimization.saving - data.optimization.previous, 12600);
    assert.deepEqual(pair.shared.codes.slice().sort(), ['K1321', 'K1373']);
    assert.equal(data.list.filter((r) => pair.shared.codes.includes(r.code)).length, 1);
});
test('Cakupan tetap dan perpindahan pasok hanya memakai sisa kapasitas', () => {
    const old = run({ config: { sharedSites: false } });
    assert.deepEqual(old.totals, {
        sat: 1139,
        sppg: 5,
        sd: 3135,
        pupils: 316805,
        cost: 1037100,
    });
    assert.deepEqual(
        old.units.map((u) => [u.code, u.direct]),
        data.units.map((u) => [u.code, u.direct]),
    );
    assert.deepEqual(
        old.schools.map((s) => [s.id, s.status]),
        data.schools.map((s) => [s.id, s.status]),
    );
    const after = new Map(data.list.flatMap((r) => r.members.map((id) => [id, r])));
    const incoming = new Map(), outgoing = new Map();
    for (const r of old.list) {
        const target = after.get(r.members[0]);
        if (target.source === r.source) continue;
        assert(target.shared && target.type === 'sat');
        incoming.set(target.source, (incoming.get(target.source) || 0) + r.pupils);
        outgoing.set(r.source, (outgoing.get(r.source) || 0) + r.pupils);
    }
    assert(incoming.size > 0);
    for (const u of old.units) {
        const n = incoming.get(u.code) || 0;
        assert(n <= u.remaining);
        assert.equal(data.units.find(x => x.code === u.code).used, u.used + n - (outgoing.get(u.code) || 0));
    }
    for (const r of old.list)
        for (const id of r.members) {
            assert.equal(after.get(id), after.get(r.members[0]));
            const target = after.get(id);
            if (target.shared) assert.equal(target.shared.origins.find(o=>o.code===r.code).source, r.source);
            else assert.equal(target.source, r.source);
            if (r.monthly !== null) assert.notEqual(after.get(id).monthly, null);
        }
    assert.equal(
        old.totals.cost - data.totals.cost,
        data.list.reduce((sum, r) => sum + (r.shared?.saving || 0), 0),
    );
});
