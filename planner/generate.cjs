// The archived engine below replays explicit transfers tied to the old cluster IDs.
const fs = require('node:fs'),
    path = require('node:path'),
    assert = require('node:assert/strict');
const settings = {
    sat: 900,
    hub: 2400,
    profile: 'Seimbang',
    transfers: [],
    ...(process.argv[2] ? JSON.parse(fs.readFileSync(0, 'utf8')) : {}),
};
if (!settings.transfers.length && process.argv[2] !== '--legacy-json') {
    const replay = process.argv[2] === '--replay-json';
    const plan = require('./service-network.cjs')(settings, { replay });
    if (replay || process.argv[2] === '--json') process.stdout.write(JSON.stringify(plan));
    else {
        fs.writeFileSync(path.join(__dirname, '../storage/app/default.json'), JSON.stringify(plan));
        console.log(plan.totals, plan.analysis.direct, plan.analysis.rejected);
    }
    return;
}
const dir = path.join(__dirname, 'source');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const engine = ['roads', 'regional', 'priority', 'budget', 'remote', 'shared-sites', 'central-review']
    .map((f) => read(f + '.js'))
    .join('\n');
const {
    makeRoadIndex,
    regionalData,
    regionDefaults,
    locationPlan,
    appliedBudget,
    km,
    weightPresets,
    defaultFreight,
    modeName,
} = new Function(
    'atlasSiteCodes',
    "function shortUnit(u){return u.name.replace('SPPG Kupang Kupang Timur ','SPPG ')}\n" +
        engine +
        '\nreturn {makeRoadIndex,regionalData,regionDefaults,locationPlan,appliedBudget,km,weightPresets,defaultFreight,modeName}',
)(require('./source/cluster-ids.json'));
const { sample, network, verification } = require('./source/enrollment.cjs').currentData();
const roads = JSON.parse(read('roads.json'));
const freight = require('./source/freight-roads.cjs')(roads, network, sample);
const idx = makeRoadIndex(roads);
const schools = network.schools.concat(
    sample.map((s) => ({
        ...s,
        name: s.name.replace(/\s+/g, ' ').trim(),
        kab: 'Kab. Kupang',
        land: 'timor',
    })),
);
const d = regionalData({ schools, units: network.units }, { ...regionDefaults, ...settings.config });
const opt = {
    sat: settings.sat,
    hub: settings.hub,
    rates: settings.rates || [],
    log: settings.log || defaultFreight,
    transfers: settings.transfers,
};
const weights = settings.profile === 'Kustom' ? settings.custom : weightPresets[settings.profile];
const model = locationPlan(d, opt, weights, freight, idx);
const plan = appliedBudget(model, () => true);
const pos = (x) => ({ name: x.name, kab: x.kab, kec: x.district || x.kec, lat: x.lat, lon: x.lon });
const round = (n) => Math.round(n * 100) / 100;
const units = model.facilities.map((u) => ({
    ...pos(u),
    code: u.code,
    name: u.place || u.name,
    proposed: !!u.proposed,
    proxy: !!u.proxy,
    capacity: u.capacity,
    used: u.n,
    direct: u.directN,
    remaining: u.spare,
    satellites: u.codes,
}));
const list = plan.full.rows.map((r) => ({
    ...pos(r.site),
    code: r.code,
    name: r.transfer ? r.site.place : r.site.name,
    type: r.transfer ? 'alih' : r.direct ? 'sppg' : 'sat',
    source: r.original.code,
    transfer: r.transfer,
    phase: r.phase,
    level: r.level,
    score: r.score,
    rank: r.rank,
    price: r.rate.price,
    pupils: r.n,
    monthly: r.rate.monthly ?? null,
    kg: r.rate.kg ?? null,
    mode: r.direct ? null : modeName(r.rate.log),
    checkAccess: !r.direct && r.route?.mode === 'check',
    access: r.route?.reason,
    sourceDistance: r.direct ? null : round(km(r.site, r.original)),
    replaced: r.shared?.codes ?? r.group?.rows.map((o) => o.code),
    members: r.members.map((s) => s.id),
    shared: r.shared,
    note: r.reviewNote,
}));
const bySchool = new Map(list.flatMap((r) => r.members.map((id) => [id, r])));
const allSchools = d.schools.map((s) => {
    const r = bySchool.get(s.id),
        alloc = model.allocations.get(s.id);
    return {
        ...pos(s),
        id: s.id,
        students: s.students,
        estimated: !!s.estimated,
        semester: s.semester,
        confirmSite: s.statusPending || !!s.samePoint?.length || undefined,
        coLocated: s.samePoint?.length ? s.samePoint : undefined,
        service: r?.code || alloc?.provider?.code || alloc?.row?.code || null,
        status: r ? 'plan' : alloc?.provider ? 'direct' : 'check',
        distance: r ? round(km(s, r)) : alloc?.provider ? round(km(s, alloc.provider)) : null,
    };
});
const audit = model.execution.transfers.map((t) => ({
    key: t.key,
    code: t.project.code,
    name: t.project.site.name,
    kab: t.project.site.kab,
    n: t.project.n,
    active: t.active,
    strict: t.strict,
    reason: t.reason,
    max: t.max && round(t.max),
    overTime: t.overTime,
    overRadius: t.overRadius,
    move: t.move && {
        code: t.move.row.code,
        n: t.move.row.n,
        from: t.move.from.code,
        to: t.move.to.code,
    },
    parts: t.parts.map((p) => ({ code: p.code, n: p.n, spare: p.remaining, count: p.members.length })),
}));
assert.equal(bySchool.size, plan.schools.length);
assert.equal(allSchools.length, verification.active);
assert.equal(
    bySchool.size,
    list.reduce((n, r) => n + r.members.length, 0),
    'Satu NPSN mendapat dua layanan',
);
assert.equal(new Set(list.map((r) => r.code)).size, list.length);
assert.equal(new Set(units.map((r) => r.code)).size, units.length);
const population = new Map(allSchools.map((s) => [s.id, s.students]));
for (const r of list) {
    assert.ok(
        r.members.every((id) => population.has(id)),
        'NPSN tidak aktif ada di rencana ' + r.code,
    );
    assert.equal(
        r.pupils,
        r.members.reduce((n, id) => n + population.get(id), 0),
    );
}
assert.ok(units.every((u) => u.remaining >= 0 && u.used + u.remaining === u.capacity));
// Held satellites also reserve production even when they are not in the budget.
const loads = new Map();
for (const r of model.selected) {
    if (!r.link) continue;
    const supplier = r.link.unit;
    assert.ok(supplier.codes.includes(r.code));
    loads.set(supplier, (loads.get(supplier) || 0) + r.n);
}
for (const u of model.facilities) assert.equal(u.directN + (loads.get(u) || 0), u.n, u.code);
assert.equal(new Set(units.flatMap((u) => u.satellites)).size, model.selected.filter(r => r.link).length);
assert.ok(list.every((r) => r.type !== 'sat' || r.pupils <= 600));
assert.equal(
    audit.filter((t) => t.active).length,
    settings.transfers.length,
    'Pilihan alih tidak sesuai rencana',
);
const data = {
    plannerVersion: 'network-v3',
    optimization: model.execution.review.optimization,
    verification,
    inactiveSchools: require('./source/status.json').excluded,
    settings,
    list,
    units,
    schools: allSchools,
    audit,
    held: plan.held.length,
    weights,
    totals: {
        sat: plan.sat.length,
        sppg: plan.direct.filter((r) => !r.existing).length,
        sd: plan.schools.length,
        pupils: plan.pupils,
        cost: plan.cost,
    },
};
if (process.argv[2]) process.stdout.write(JSON.stringify(data));
else {
    assert.equal(
        data.totals.cost,
        list.reduce((n, r) => n + r.price, 0),
    );
    fs.writeFileSync(path.join(__dirname, '../storage/app/default.json'), JSON.stringify(data));
    console.log(
        data.totals,
        units.length,
        allSchools.length,
        list[0],
        units[0],
        audit.map((x) => [x.code, x.max]),
    );
}
