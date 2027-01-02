const test = require('node:test');
const assert = require('node:assert/strict');
const solve = require('./service-network.cjs');
const { defaultFreight, schools, ports } = require('./route-input.cjs')();
const settings = { sat: 900, hub: 2400, profile: 'Seimbang', transfers: [] };
const plan = solve(settings);
const previous = solve(settings, { economic: false });
const baseline = solve(settings, { baseline: true });
const sum = (list, value) => list.reduce((n, x) => n + value(x), 0);
const semau = (d) => d.analysis.comparisons.find((c) => c.crossing);
function check(d) {
    const codes = new Map(d.list.map((r) => [r.code, r]));
    const units = new Map(d.units.map((u) => [u.code, u]));
    const children = d.list.flatMap((r) => r.members);
    assert.equal(new Set(children).size, children.length);
    assert.equal(codes.size, d.list.length);
    assert.equal(d.schools.length, schools.length);
    assert.deepEqual(d.schools.map((s) => s.id).sort(), require('./source/status.json').active);
    assert.equal(new Set(d.schools.map((s) => s.kab)).size, 22);
    const assignments = new Map();
    for (const s of d.schools) {
        if (s.status === 'check') {
            assert.ok(!s.service && s.reason && !children.includes(s.id));
            continue;
        }
        assert.ok(s.travelMinutes <= 20 && s.distance <= 6);
        if (s.estimatedAccess) {
            assert.ok(s.confirmSite && s.walkMeters == null && s.roadMeters == null && !s.footLine);
        } else assert.ok(s.walkMeters <= 500);
        if (s.status === 'direct') assert.ok(!units.get(s.service).proposed);
        else assert.ok(codes.get(s.service).members.includes(s.id));
        assignments.set(s.service, (assignments.get(s.service) || 0) + s.students);
    }
    for (const r of d.list) {
        assert.equal(r.pupils, assignments.get(r.code));
        assert.ok(
            r.members.length &&
                r.members.some((id) =>
                    d.schools.some((s) => s.id === id && s.lat === r.lat && s.lon === r.lon),
                ),
        );
        if (r.type === 'sat') {
            assert.ok(r.pupils <= 600 && r.monthly > 0 && r.kg > 0);
            const u = units.get(r.source);
            assert.ok(u.satellites.includes(r.code));
            if (u.proposed) assert.ok(codes.get(u.code).phase <= r.phase);
        }
    }
    for (const u of d.units) {
        assert.equal(u.direct, assignments.get(u.code) || 0);
        assert.equal(u.used, u.direct + sum(u.satellites, (c) => codes.get(c).pupils));
        assert.ok(u.remaining >= 0 && u.capacity === u.used + u.remaining);
    }
    assert.equal(
        sum(d.units, (u) => u.used),
        sum(d.schools, (s) => (s.status === 'check' ? 0 : s.students)),
    );
    assert.equal(
        d.totals.cost,
        sum(d.list, (r) => r.price),
    );
    assert.equal(
        d.analysis.monthly,
        sum(d.list, (r) => r.monthly || 0),
    );
    assert.equal(d.analysis.direct + d.held + d.totals.sd, d.schools.length);
    assert.equal(
        sum(d.analysis.comparisons, (c) => c.selected.total),
        d.totals.cost * 1e6 + d.analysis.monthly * 60,
    );
    for (const c of d.analysis.comparisons)
        for (const alt of [c.satellite, c.local]) {
            assert.ok(c.selected.pupils >= alt.pupils);
            if (alt.same) assert.ok(c.selected.total <= alt.total);
        }
}
test('All NTT schools accounted for once, including supplies by new kitchens', () => check(plan));
test('v7 saves investment on exactly the mapped NPSNs and only uses spare capacity for projections', () => {
    const plan = previous;
    check(baseline);
    const ids = (d) =>
        d.schools
            .filter((s) => s.service && !s.estimatedAccess)
            .map((s) => s.id)
            .sort();
    assert.deepEqual(ids(plan), ids(baseline));
    const p = plan.analysis.projection;
    assert.equal(p.before.sd, 4098);
    assert.equal(p.before.total, baseline.totals.cost * 1e6 + baseline.analysis.monthly * 60);
    assert.equal(p.before.total - p.mapped.total, 14280000000);
    assert.equal(p.mapped.total, plan.totals.cost * 1e6 + plan.analysis.monthly * 60);
    assert.equal(p.mapped.sat, 995);
    const projected = plan.schools.filter((s) => s.estimatedAccess);
    assert.equal(projected.length, 185);
    assert.equal(projected.length, p.projected);
    assert.equal(
        sum(projected, (s) => s.students),
        15103,
    );
    assert.equal(p.targetPupils, 591298);
    assert.equal(plan.held, 565);
    const fatunake = plan.schools.find((s) => s.id === '50307051');
    assert.ok(fatunake.estimatedAccess && fatunake.travelMinutes <= 20);
    assert.notEqual(
        fatunake.service,
        'K10288',
        'Known 34-minute approach overrides straight-line estimate',
    );
    assert.equal(p.screened, baseline.schools.filter((s) => s.reviewKey === 'road').length);
});
test('v8 reconciles every economic change against the v7 assignments, including suppliers', () => {
    const e = plan.analysis.projection.economy;
    assert.equal(e.before.present, previous.totals.cost * 1e6 + previous.analysis.monthly * 60);
    assert.equal(e.after.present, plan.totals.cost * 1e6 + plan.analysis.monthly * 60);
    assert.equal(e.before.present - e.after.present, 15900000000);
    assert.equal(sum(e.changes, c => c.saving), e.before.present - e.after.present);
    const services = new Map(previous.schools.map(s => [s.id,s.service]));
    const supplies = new Map(previous.list.filter(s => s.type === 'sat').map(s => [s.code,s.source]));
    for (const c of e.changes) {
        assert.ok(c.saving > 0);
        for (const id of c.removed) supplies.delete(id);
        for (const x of c.assignments) {
            assert.ok(c.removed.includes(services.get(x.id)));
            services.set(x.id,x.to);
        }
        for (const x of c.supplies) supplies.set(x.satellite,x.to);
    }
    assert.deepEqual(services, new Map(plan.schools.map(s => [s.id,s.service])));
    assert.deepEqual(supplies, new Map(plan.list.filter(s => s.type === 'sat').map(s => [s.code,s.source])));
    const status = d => d.schools.map(s => [s.id, !!s.service, s.estimatedAccess && s.service]);
    assert.deepEqual(status(plan), status(previous));
    const oesao = plan.list.find(s => s.code === 'B14815').economics;
    assert.equal(oesao.alternativeDelta, 660000000);
    assert.equal(oesao.breakEven, 11000000);
    assert.equal(oesao.satellites, 3);
    assert.equal(oesao.portion, Math.round(2400e6 / (1854 * 20 * 60)));
});
test('Above break-even, Oesao transfers all nine schools and both satellite contracts', () => {
    const alt = solve({...settings, economy: {fixed: 12000000}});
    check(alt);
    const c = alt.analysis.projection.economy.changes.find(c => c.removed.includes('B14815'));
    assert.equal(c.saving, 60000000);
    assert.equal(c.assignments.length, 9);
    assert.equal(c.supplies.length, 5);
    assert.ok(!alt.units.some(s => s.code === 'B14815'));
    assert.deepEqual(alt.schools.filter(s => s.service).map(s=>s.id), plan.schools.filter(s => s.service).map(s=>s.id));
});
test('Discounted delivery uses mapped driving distance and only positive savings', () => {
    const alt = solve({...settings, economy: {discount: 8, delivery: 4000, fixed: 5000000}});
    check(alt);
    const e = alt.analysis.projection.economy;
    const driving = sum(alt.schools, s => s.roadMeters ? s.roadMeters - s.walkMeters : 0);
    assert.equal(e.after.distribution, driving * 4 * 20);
    const factor = Array.from({length:60}, (_,i)=>1.08 ** (-(i+1)/12)).reduce((a,b)=>a+b,0);
    const monthly = alt.analysis.monthly + 5e6 * alt.totals.sppg + e.after.distribution;
    assert.equal(e.after.present, Math.round(alt.totals.cost * 1e6 + monthly * factor));
    assert.ok(e.changes.some(c => c.origin) && e.changes.every(c => c.saving > 0));
});
for (const network of [plan, previous, baseline])
    test(
        network.plannerVersion + ' validates directed paths separately from straight-line assumptions',
        () => {
            const plan = network;
            const { points, km } = require('./route-input.cjs')();
            const graph = JSON.parse(
                require('node:zlib').gunzipSync(
                    require('node:fs').readFileSync(__dirname + '/source/ntt-routes.bin'),
                ),
            );
            const index = new Map(points.map((s, i) => [s.code, i]));
            for (const site of plan.list) {
                const i = schools.findIndex((s) => s.lat === site.lat && s.lon === site.lon);
                assert.ok(i >= 0 && graph.access[i] != null && site.members.includes(schools[i].id));
                index.set(site.code, i);
            }
            for (const [j, s] of plan.schools.entries()) {
                if (!s.service) continue;
                const i = index.get(s.service);
                assert.equal(points[i].land, schools[j].land);
                if (s.estimatedAccess) {
                    const distance = km(points[i], schools[j]);
                    assert.equal(baseline.schools[j].id, s.id);
                    assert.equal(baseline.schools[j].reviewKey, 'road');
                    assert.ok(graph.access[j] == null && i !== j);
                    assert.ok(require('./refine.cjs').overLand(points[i], schools[j], distance));
                    const alternatives = graph.foot
                        .filter((l) => l.i === i && l.j === j)
                        .map((l) => Math.ceil(0.06 * (l.road / graph.drive + l.walk / graph.walk)));
                    assert.equal(
                        Math.max(
                            Math.ceil((60 * distance * 1.5) / 15),
                            alternatives.length ? Math.min(...alternatives) : 0,
                        ),
                        s.travelMinutes,
                    );
                    continue;
                }
                assert.equal(
                    Math.ceil(
                        0.06 * ((s.roadMeters - s.walkMeters) / graph.drive + s.walkMeters / graph.walk),
                    ),
                    s.travelMinutes,
                );
                if (i === j) {
                    assert.equal(s.roadMeters, 0);
                    continue;
                }
                if (s.footWays) {
                    assert.ok(
                        graph.foot.some(
                            (l) =>
                                l.i === i &&
                                l.j === j &&
                                l.walk === s.walkMeters &&
                                l.road + l.walk === s.roadMeters,
                        ),
                    );
                } else {
                    const row = graph.food[i];
                    assert.ok(
                        row.some(
                            (k, t) =>
                                t % 3 === 0 &&
                                k === j &&
                                row[t + 2] === s.walkMeters &&
                                row[t + 1] + row[t + 2] === s.roadMeters,
                        ),
                        s.id,
                    );
                }
            }
            function meters(i, j) {
                const row = graph.cargo[i],
                    k = row.findIndex((v, t) => t % 2 === 0 && v === j);
                assert.ok(k >= 0, 'Missing freight leg ' + i + ' to ' + j);
                return row[k + 1];
            }
            for (const site of plan.list.filter((x) => x.type === 'sat')) {
                const i = index.get(site.source),
                    j = index.get(site.code);
                const m = site.water
                    ? meters(i, points.length - 2) +
                      Math.ceil(km(...ports) * 1000) +
                      meters(points.length - 1, j)
                    : meters(i, j);
                assert.ok(m <= plan.analysis.maxCargo * 1000, site.code);
            }
        },
    );
test('Halikelen can be served directly even though the village reference is over 3 km away', () => {
    const x = plan.schools.find((s) => s.id === '50301479');
    assert.equal(x.service, 'S210');
    assert.equal(x.travelMinutes, 15);
    assert.ok(x.distance > 3);
});
test('The corrected profiles in Semau Selatan and Sulamu can only receive meals on their own islands', () => {
    const sources = require('./source/location-checks.json').rows;
    for (const [id, land] of [
        ['69757506', ports[1].land],
        ['50300446', 'timor'],
    ]) {
        const s = plan.schools.find((x) => x.id === id);
        assert.equal(s.lat, sources[id].lat);
        assert.equal(s.lon, sources[id].lon);
        assert.equal(schools.find((x) => x.id === id).land, land);
        const site = plan.list.find((r) => r.code === s.service);
        assert.ok(site);
        assert.ok(site.members.every((n) => schools.find((x) => x.id === n).land === land));
    }
});
test('Keep the original queue auditable, catch new conflicts and never invent school sites', () => {
    const ref = require('./source/location-checks.json');
    const audit = require('./source/boundary-audit.json');
    const { locationIssue } = require('./location-audit.cjs');
    const checked = new Set(ref.checked);
    assert.equal(checked.size, plan.analysis.recheck.checked);
    assert.equal(
        plan.held,
        checked.size - plan.analysis.recheck.resolved + plan.analysis.recheck.newlyHeld,
    );
    assert.equal(
        plan.analysis.recheck.resolved,
        plan.schools.filter((s) => checked.has(s.id) && s.service).length,
    );
    assert.ok(Object.keys(audit.uniqueVillage).length > 0);
    for (const [i, s] of plan.schools.entries()) {
        if (!s.service) continue;
        assert.equal(locationIssue(schools[i], audit), null);
        assert.ok(!s.coLocated && !s.estimated);
        if (s.roadCheck && !s.estimatedAccess) {
            assert.ok(s.footWays?.length && s.footJunction && s.walkMeters <= 500);
            assert.ok(!plan.list.some((p) => p.lat === s.lat && p.lon === s.lon));
        }
    }
    const duplicate = plan.schools.find((s) => s.id === '50300438');
    assert.equal(duplicate.status, 'check');
    assert.ok(duplicate.coLocated.includes('50300100'));
});
test('Bolok to Hansisi is for raw material, no direct meals cross the water', () => {
    const c = semau(plan);
    assert.ok(c.local.same && c.satellite.same);
    assert.ok(c.selected.sea > 0 && c.selected.total < c.local.total);
    assert.ok(c.crossing.drone > c.crossing.boat);
    assert.equal(
        c.crossing.kg,
        sum(
            plan.list.filter((r) => r.water),
            (r) => r.kg,
        ),
    );
    for (const r of plan.list.filter((x) => x.water)) {
        const cross = r.via.findIndex(([x, y]) => x === ports[1].lon && y === ports[1].lat);
        assert.ok(cross > 0 && cross + 2 < r.via.length);
        assert.deepEqual(r.via.slice(cross, cross + 2), ports.map((p) => [p.lon, p.lat]).reverse());
        assert.ok(r.members.every((id) => schools.find((s) => s.id === id).land === ports[1].land));
    }
});
test('Higher sea rates switch to local production for identical school IDs', () => {
    const alt = solve({ ...settings, log: { ...defaultFreight, sea: 12500 } });
    check(alt);
    const c = semau(alt);
    assert.ok(c.selected.sppg > 0 && c.selected.sea === 0 && c.local.same && c.satellite.same);
    const served = (p) => p.schools.filter((s) => s.kec.startsWith('Semau') && s.service).map((s) => s.id);
    assert.deepEqual(served(alt), served(plan));
});
test('v6 adds service without losing any v5 NPSN or routing freight on walking paths', () => {
    const plan = baseline;
    const { matchesVillage } = require('./location-audit.cjs');
    const boundaries = require('./source/boundary-audit.json');
    const seen = plan.schools.filter((s) => s.service);
    const extra = seen.filter((s) => s.footLine || s.service === 'B12848');
    assert.equal(extra.length, 8);
    assert.equal(
        sum(extra, (s) => s.students),
        756,
    );
    const previous = seen
        .filter((s) => !extra.includes(s))
        .map((s) => s.id)
        .sort();
    assert.equal(previous.length, 4090);
    assert.equal(
        require('node:crypto').createHash('sha256').update(previous.join(',')).digest('hex'),
        '25009aeb475ec451c7310d355dbc729b6c6d49be8006b64400c660e974f88827',
    );
    const rbi = require('./source/rbi-access.json');
    for (const s of extra.filter((s) => s.footLine)) {
        const src = schools.find((a) => a.id === s.id);
        assert.ok(matchesVillage(src, boundaries) && s.confirmSite);
        assert.ok(
            rbi.stops[s.id].some(
                (x) =>
                    x.meters <= s.walkMeters &&
                    x.osm === s.footRoadId &&
                    x.ways.join() === s.footWays.join() &&
                    x.line.flat().join() === s.footLine.flat().join(),
            ),
        );
    }
    const b = plan.units.find((u) => u.code === 'B12848');
    assert.equal(b.direct, 380);
    assert.equal(b.used, 721);
    assert.equal(b.satellites.length, 3);
    assert.equal(plan.analysis.monthly, 2032476800);
    assert.equal(plan.schools.find((s) => s.id === '69726538').status, 'check');
    assert.equal(plan.schools.find((s) => s.id === '50300428').status, 'check');
});
