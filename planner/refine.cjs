// Two passes: consolidate only on mapped routes, then reserve remaining portions
// for schools with missing access. No estimated edge can retire or open a site.
const rebalance = require('./rebalance.cjs');
const extend = require('./extend-network.cjs');
const { locate } = require('./location-audit.cjs');
const assert = require('node:assert/strict');

function overLand(a, b, km) {
    if (!a.land || a.land !== b.land) return false;
    const steps = Math.ceil(km * 10);
    for (let k = 1; k < steps; k++) {
        const y = a.lat + ((b.lat - a.lat) * k) / steps,
            x = a.lon + ((b.lon - a.lon) * k) / steps;
        if (locate(a.kab, y, x, 0) !== a.land && (a.kab === b.kab || locate(b.kab, y, x, 0) !== b.land))
            return false;
    }
    return true;
}
function refine({
    graph,
    plan,
    comparisons,
    points,
    schools,
    direct,
    existing,
    capacity,
    review,
    rejected,
    reasons,
    routes,
    can,
    maxSat,
    directKm,
    satKm,
    rates,
    legs,
    months,
    km,
    minutes,
    settings,
    economic,
    days,
    assignCode,
}) {
    const sum = (items, f) => items.reduce((s, x) => s + f(x), 0);
    const pupils = (ids) => sum(ids, (i) => schools[i].students);
    const totals = () => {
        const sat = plan.filter((s) => s.u != null);
        const capital = (plan.length - sat.length) * settings.hub + sum(sat, (s) => s.price);
        const monthly = sum(sat, (s) => s.monthly);
        const ids = [...direct.keys(), ...plan.flatMap((s) => s.group)];
        return {
            capital,
            monthly,
            total: capital * 1e6 + months * monthly,
            sd: ids.length,
            pupils: pupils(ids),
            sat: sat.length,
            sppg: plan.length - sat.length,
        };
    };
    const before = totals(),
        baseDirect = { sd: direct.size, pupils: pupils([...direct.keys()]) };
    const left = points.map(() => capacity);
    for (const [j, i] of direct) left[i] -= schools[j].students;
    for (const s of plan) left[s.u ?? s.host] -= pupils(s.group);
    const centers = plan.filter((s) => s.u == null);
    const providers = existing.map((host) => ({ host, group: [] }));
    const compact = rebalance({
        centers: [...centers, ...providers],
        satellites: plan.filter((s) => s.u != null),
        pending: [],
        left,
        schools,
        routes,
        can,
        satKm,
        directKm,
        maxSat,
        rates,
        months,
    });
    for (const p of providers) for (const i of p.group) direct.set(i, p.host);
    plan.splice(0, plan.length, ...centers, ...compact.satellites);
    // Retry a retirement with supplier changes. Only test satellites for which
    // every member has another mapped host. Commit a move as one transaction.
    const choices = new Map();
    for (const site of [...providers, ...plan]) {
        for (const j of routes[site.host].keys()) {
            if (!can(site.host, j, site.u == null ? directKm : satKm)) continue;
            if (!choices.has(j)) choices.set(j, []);
            choices.get(j).push(site);
        }
    }
    const viable = compact.satellites.filter((site) =>
        site.group.every((j) =>
            (choices.get(j) || []).some(
                (other) => other !== site && (other.u == null || other.n + schools[j].students <= maxSat),
            ),
        ),
    );
    for (const site of viable.sort((a, b) => b.price - a.price || a.n - b.n || a.host - b.host)) {
        const temp = plan.filter((s) => s !== site).map((s) => ({ ...s, group: [...s.group] }));
        const room = left.slice();
        room[site.u] += site.n;
        const move = new Map();
        const wanted = new Map(site.group.map((i) => [i, { buildable: false }]));
        extend({
            waiting: wanted,
            schools,
            can,
            directKm,
            satKm,
            maxSat,
            routes,
            direct: move,
            existing,
            sites: temp,
            left: room,
            rates,
            legs,
            allowSea: false,
            months,
            hub: settings.hub,
        });
        if (wanted.size) continue;
        const cost = (items) => sum(items, (s) => (s.u == null ? 0 : s.price * 1e6 + s.monthly * months));
        if (cost(temp) >= cost(plan)) continue;
        for (const [j, u] of move) direct.set(j, u);
        for (let i = 0; i < left.length; i++) left[i] = room[i];
        plan.splice(plan.indexOf(site), 1);
        for (let i = 0; i < temp.length; i++) Object.assign(plan[i], temp[i]);
    }
    const mapped = totals();
    assert.ok(mapped.total <= before.total && mapped.sd === before.sd && mapped.pupils === before.pupils);

    // Scenario assumptions only. Neither the road matrix nor the ruler is changed.
    const detour = 1.5,
        speed = 15;
    const waiting = new Map(),
        screened = new Map();
    // Even an unconfirmed final approach can reveal a detour that a straight line misses.
    const approach = new Map();
    for (const { i, j, road, walk } of graph.foot) {
        if (review.get(j) !== 'road') continue;
        const key = i + '/' + j;
        const time = Math.ceil(0.06 * (road / graph.drive + walk / graph.walk));
        approach.set(key, Math.min(approach.get(key) ?? Infinity, time));
    }
    const origins = [...existing, ...plan.map((r) => r.host)];
    const satHosts = new Set(compact.satellites.map((r) => r.host));
    for (const [j, reason] of review) {
        if (reason !== 'road') continue;
        const s = schools[j];
        let count = 0;
        for (const i of origins) {
            const site = points[i];
            if (site.land !== s.land) continue;
            const distance = km(site, s);
            const time = Math.max(
                Math.ceil((60 * detour * distance) / speed),
                approach.get(i + '/' + j) ?? 0,
            );
            if (
                time > minutes ||
                distance > (satHosts.has(i) ? satKm : directKm) ||
                !overLand(site, s, distance)
            )
                continue;
            routes[i].set(j, { time, meters: Math.ceil(distance * 1000), estimatedAccess: true });
            count++;
        }
        screened.set(j, count);
        if (count) waiting.set(j, { buildable: false });
    }
    extend({
        waiting,
        schools,
        can,
        directKm,
        satKm,
        maxSat,
        routes,
        direct,
        existing,
        sites: plan,
        left,
        rates,
        legs,
        allowSea: false,
        months,
        hub: settings.hub,
    });
    for (const [j, candidates] of screened) {
        if (!candidates || waiting.has(j)) {
            reasons.set(
                j,
                reasons.get(j) +
                    (candidates ? ' · kapasitas tidak cukup' : ' · belum ada titik dalam batas simulasi'),
            );
            continue;
        }
        review.delete(j);
        reasons.delete(j);
        rejected.road--;
    }
    assert.ok(left.every((v) => v >= 0));
    const economy = economic ? require('./economics.cjs').optimize({
        settings, months, days, plan, direct, existing, left, schools, points, graph,
        routes, can, directKm, satKm, maxSat, rates, legs, assignCode,
    }) : undefined;
    for (const c of comparisons) {
        const local = plan.filter((s) => points[s.host].land === c.land);
        const sats = local.filter((s) => s.u != null);
        const ids = local.flatMap((s) => s.group);
        const capital = (local.length - sats.length) * settings.hub + sum(sats, (s) => s.price);
        const monthly = sum(sats, (s) => s.monthly);
        if (ids.length !== c.selected.sd || ids.some((j) => screened.has(j)))
            c.local.same = c.satellite.same = false;
        Object.assign(c.selected, {
            sat: sats.length,
            sppg: local.length - sats.length,
            capital,
            monthly,
            total: capital * 1e6 + months * monthly,
            sd: ids.length,
            pupils: pupils(ids),
            sea: sats.filter((s) => s.water).length,
        });
    }
    const after = totals();
    return {
        before,
        economy,
        mapped,
        baseDirect,
        detour,
        speed,
        projected: after.sd - mapped.sd,
        projectedPupils: after.pupils - mapped.pupils,
        screened: screened.size,
        targetPupils: sum(schools, (s) => s.students),
    };
}
module.exports = { refine, overLand };
