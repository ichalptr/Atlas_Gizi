const assert = require('node:assert/strict');
const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0);

// End-of-month flows. A zero rate gives the original undiscounted horizon.
function annuity(percent, months) {
    const r = Math.log1p(percent / 100) / 12;
    return r ? -Math.expm1(-months * r) / Math.expm1(r) : months;
}

function optimize({
    settings,
    months,
    days,
    plan,
    direct,
    existing,
    left,
    schools,
    points,
    graph,
    routes,
    can,
    directKm,
    satKm,
    maxSat,
    rates,
    legs,
    assignCode,
}) {
    const { discount = 0, delivery = 0, fixed = 0 } = settings.economy || {};
    for (const [value, max] of [
        [discount, 100],
        [delivery, 1e6],
        [fixed, 1e9],
    ])
        assert.ok(Number.isFinite(value) && value >= 0 && value <= max);
    const factor = annuity(discount, months);
    const pv = (price, monthly) => price * 1e6 + monthly * factor;
    const pupils = (j) => schools[j].students;
    const route = (host, j) => routes[host].get(j);
    const transport = (host, j) => {
        const path = route(host, j);
        return path.estimatedAccess ? 0 : ((path.meters - path.walk) * days * delivery) / 1000;
    };
    const providers = existing.map((host) => ({ host, group: [], existing: true }));
    const code = (s) =>
        s.existing ? points[s.host].code : assignCode(s.host, s.u == null ? 'sppg' : 'sat');
    const investment = (s) => (s.u == null ? settings.hub : s.price);
    const operating = (s) => (s.u == null ? fixed : s.monthly);
    const dispatch = (s) => sum(s.group, (j) => transport(s.host, j));
    const cost = (s) => pv(investment(s), operating(s) + dispatch(s));
    function snapshot() {
        const capital = sum(plan, investment) * 1e6;
        const recurring = sum(plan, operating);
        const distribution = sum(plan, dispatch) + sum([...direct], ([j, u]) => transport(u, j));
        return {
            capital,
            recurring,
            distribution,
            present: Math.round(capital + (recurring + distribution) * factor),
        };
    }
    const before = snapshot();
    const changes = [];

    // Evaluate the entire removal before writing any assignment. A receiving
    // satellite consumes both local space and portions at its supplier.
    function trial(from) {
        const central = from.u == null;
        const others = [...providers, ...plan.filter((s) => s !== from)];
        const sources = others.filter((s) => s.u == null);
        const dependents = central ? others.filter((s) => s.u === from.host) : [];
        const room = left.slice();
        if (!central) room[from.u] += from.n;
        const reachable = (s, j) =>
            points[s.host].land === schools[j].land &&
            can(s.host, j, s.u == null ? directKm : satKm) &&
            !route(s.host, j).estimatedAccess;
        const jobs = from.group.map((j) => ({
            j,
            n: pupils(j),
            choices: others.filter((s) => reachable(s, j) && (s.u == null || s.n + pupils(j) <= maxSat)),
        }));
        const isolated = jobs.filter((x) => !x.choices.length);
        const minimum = Math.ceil(sum(isolated, (x) => x.n) / maxSat);
        const info = { isolated: isolated.length, minimum };
        // Projected demand is reserved, never used to justify retiring a kitchen.
        if (jobs.some((x) => route(from.host, x.j).estimatedAccess)) return { ...info, projected: true };
        if (!central && minimum) return info;
        const anchors = central
            ? from.group.filter(
                  (j) => graph.access[j] != null && graph.truckAccess[j] != null && pupils(j) <= maxSat,
              )
            : [];
        const saved = cost(from) + sum(dependents, (s) => pv(s.price, s.monthly));
        const freight = new Map();
        function links(host) {
            if (!freight.has(host)) {
                const options = [];
                for (const { host: u } of sources) {
                    if (points[u].land !== points[host].land || !room[u]) continue;
                    const leg = legs(u, host, false);
                    if (leg) options.push({ u, ...leg });
                }
                freight.set(
                    host,
                    options.sort((a, b) => a.meters - b.meters || a.u - b.u),
                );
            }
            return freight.get(host);
        }
        if (dependents.some((s) => !links(s.host).some((l) => room[l.u] >= s.n)))
            return { ...info, supplyBlocked: true };
        let best,
            steps = 0;
        const limit = 12000;
        const loads = new Map(),
            moves = [],
            supply = [];
        function finish(newSites, deliveryCost, minutes) {
            let delta = deliveryCost - saved;
            const shipments = [];
            for (const s of [...dependents, ...newSites]) {
                const n = s.n + (loads.get(s) || 0);
                const rate = rates(s.host, n, false);
                delta += pv(rate.price, rate.monthly);
                shipments.push({ s, options: links(s.host).filter((l) => room[l.u] >= n), n });
            }
            for (const [s, add] of loads) {
                if (!add || s.u == null || s.fresh || s.u === from.host) continue;
                const rate = rates(s.host, s.n + add, s.water);
                delta += pv(rate.price - s.price, rate.monthly - s.monthly);
            }
            if (best && (delta > best.delta || (delta === best.delta && minutes >= best.minutes))) return;
            shipments.sort((a, b) => a.options.length - b.options.length || b.n - a.n);
            // Regional land tariffs are per trip, independent of the supplier.
            function fit(k) {
                if (++steps > limit) return false;
                if (k === shipments.length) return true;
                const { s, n, options } = shipments[k];
                for (const link of options) {
                    if (room[link.u] < n) continue;
                    room[link.u] -= n;
                    supply.push({ s, link });
                    const ok = fit(k + 1);
                    room[link.u] += n;
                    if (ok) return true;
                    supply.pop();
                    if (steps >= limit) break;
                }
                return false;
            }
            if (fit(0)) best = { delta, minutes, moves: moves.slice(), supply: supply.slice(), newSites };
            supply.length = 0;
        }
        function assign(newSites) {
            const order = jobs
                .map(({ j, n, choices }) => {
                    const own = newSites.find((s) => s.host === j);
                    const options = own ? [own] : [...choices, ...newSites.filter((s) => reachable(s, j))];
                    options.sort(
                        (a, b) =>
                            transport(a.host, j) - transport(b.host, j) ||
                            route(a.host, j).time - route(b.host, j).time ||
                            Number(!a.existing) - Number(!b.existing),
                    );
                    return { j, n, options };
                })
                .sort((a, b) => a.options.length - b.options.length || b.n - a.n);
            function place(k, paid, minutes) {
                if (++steps > limit) return;
                if (k === order.length) return finish(newSites, paid, minutes);
                const { j, n, options } = order[k];
                for (const s of options) {
                    const prior = loads.get(s) || 0;
                    const u = s.u ?? s.host;
                    const deferred = s.fresh || s.u === from.host;
                    if ((!deferred && room[u] < n) || (s.u != null && s.n + prior + n > maxSat)) continue;
                    if (!deferred) room[u] -= n;
                    loads.set(s, prior + n);
                    moves.push({ j, s });
                    place(k + 1, paid + factor * transport(s.host, j), minutes + route(s.host, j).time);
                    moves.pop();
                    loads.set(s, prior);
                    if (!deferred) room[u] += n;
                    if (steps >= limit) break;
                }
            }
            place(0, 0, 0);
        }
        function combinations(start, count, sites) {
            if (!count) return assign(sites);
            for (let k = start; k <= anchors.length - count && steps < limit; k++) {
                const host = anchors[k];
                if (links(host).length)
                    combinations(k + 1, count - 1, [
                        ...sites,
                        { host, group: [], n: 0, u: -1, fresh: true },
                    ]);
            }
        }
        for (let count = minimum; count <= Math.min(3, anchors.length) && steps < limit; count++)
            combinations(0, count, []);
        return { ...info, bounded: steps >= limit, best };
    }

    function apply(from, best) {
        const { moves, supply, newSites } = best;
        const initial = snapshot();
        if (from.u != null) left[from.u] += from.n;
        else left[from.host] += sum(from.group, pupils);
        plan.splice(plan.indexOf(from), 1);
        for (const { s, link } of supply) {
            if (!s.fresh) left[s.u] += s.n;
            Object.assign(s, link);
            left[s.u] -= s.n;
        }
        plan.push(...newSites);
        for (const { j, s } of moves) {
            if (s.existing) direct.set(j, s.host);
            else s.group.push(j);
            left[s.u ?? s.host] -= pupils(j);
            if (s.u != null) s.n += pupils(j);
        }
        for (const s of new Set([...supply, ...moves].map((m) => m.s))) {
            if (s.u != null) Object.assign(s, rates(s.host, s.n, s.water));
            delete s.fresh;
        }
        const saving = initial.present - snapshot().present;
        assert.ok(saving > 0 && Math.abs(saving + best.delta) <= 1.01 && left.every((n) => n >= 0));
        const suppliers = new Map(
            [...providers, ...plan].filter((s) => s.u == null).map((s) => [s.host, code(s)]),
        );
        changes.push({
            removed: [code(from)],
            name: schools[from.host].name,
            saving,
            assignments: moves.map(({ j, s }) => ({ id: schools[j].id, to: code(s) })),
            supplies: supply.map(({ s }) => ({ satellite: code(s), to: suppliers.get(s.u) })),
        });
    }
    // A shorter daily delivery can pay for a reassignment even if no site closes.
    function redirect() {
        if (!delivery) return;
        const centers = [...providers, ...plan.filter((s) => s.u == null)];
        const offers = [];
        function consider(from, j) {
            if (from.host === j || route(from.host, j).estimatedAccess) return;
            for (const s of centers) {
                if (s === from || points[s.host].land !== schools[j].land || !can(s.host, j, directKm))
                    continue;
                const gain = transport(from.host, j) - transport(s.host, j);
                if (gain * factor >= 1) offers.push({ from, j, s, gain });
            }
        }
        const byHost = new Map(providers.map((s) => [s.host, s]));
        for (const [j, u] of direct) consider(byHost.get(u), j);
        for (const s of plan) for (const j of s.group) consider(s, j);
        const moved = new Set();
        for (const { from, j, s, gain } of offers.sort((a, b) => b.gain - a.gain)) {
            const n = pupils(j),
                u = from.u ?? from.host;
            if (moved.has(j) || (u !== s.host && left[s.host] < n)) continue;
            const rate = from.u == null ? null : rates(from.host, from.n - n, from.water);
            if (rate && rate.monthly > from.monthly) continue;
            const initial = snapshot();
            if (from.existing) direct.delete(j);
            else from.group.splice(from.group.indexOf(j), 1);
            if (rate) Object.assign(from, rate, { n: from.n - n });
            if (s.existing) direct.set(j, s.host);
            else s.group.push(j);
            left[u] += n;
            left[s.host] -= n;
            moved.add(j);
            const saving = initial.present - snapshot().present;
            assert.ok(saving > 0);
            changes.push({
                removed: [],
                origin: code(from),
                name: schools[j].name,
                saving,
                assignments: [{ id: schools[j].id, to: code(s) }],
                supplies: [],
            });
        }
    }
    // Earlier packing fixes each group's host. Test alternative campuses across
    // groups, releasing the original suppliers' production only once.
    function consolidate() {
        const satellites = plan.filter(
            (s) => s.u != null && !s.water && !s.group.some((j) => route(s.host, j).estimatedAccess),
        );
        const sources = [...providers, ...plan.filter((s) => s.u == null)];
        const owner = new Map(satellites.flatMap((s) => s.group.map((j) => [j, s])));
        const offers = [];
        for (const [host, own] of owner) {
            if (graph.access[host] == null || graph.truckAccess[host] == null) continue;
            const nearby = new Set([...routes[host].keys()].map((j) => owner.get(j)).filter(Boolean));
            if (nearby.size < 2) continue;
            for (const central of [false, true]) {
                const radius = central ? directKm : satKm;
                const candidates = [...nearby].filter((s) =>
                    s.group.every((j) => points[host].land === schools[j].land && can(host, j, radius)),
                );
                if (candidates.length < 2 || !candidates.includes(own)) continue;
                const limit = central ? left[host] : maxSat;
                const rest = candidates
                    .filter((s) => s !== own)
                    .sort((a, b) => cost(b) / b.n - cost(a) / a.n);
                let steps = 0;
                function pack(start, take, n) {
                    if (++steps > 512) return;
                    if (take.length > 1 && (!central || n > maxSat)) {
                        const group = take.flatMap((s) => s.group);
                        const site = { host, group, n };
                        if (!central) {
                            let best;
                            for (const { host: u } of sources) {
                                const released = sum(take, (s) => (s.u === u ? s.n : 0));
                                if (left[u] + released < n || points[u].land !== points[host].land)
                                    continue;
                                const leg = legs(u, host, false);
                                if (leg && (!best || leg.meters < best.meters)) best = { u, ...leg };
                            }
                            if (best) Object.assign(site, best, rates(host, n, false));
                        }
                        if (central || site.u != null) {
                            const gain = sum(take, cost) - cost(site);
                            if (gain >= 1)
                                offers.push({
                                    site,
                                    take,
                                    gain,
                                    minutes: sum(group, (j) => route(host, j).time),
                                });
                        }
                    }
                    for (let k = start; k < rest.length && steps < 512; k++) {
                        const s = rest[k];
                        if (n + s.n <= limit) pack(k + 1, [...take, s], n + s.n);
                    }
                }
                pack(0, [own], own.n);
            }
        }
        for (const { site, take, gain } of offers.sort(
            (a, b) => b.gain - a.gain || a.minutes - b.minutes || a.site.host - b.site.host,
        )) {
            if (!take.every((s) => plan.includes(s))) continue;
            const u = site.u ?? site.host;
            if (left[u] + sum(take, (s) => (s.u === u ? s.n : 0)) < site.n) continue;
            const initial = snapshot();
            for (const s of take) {
                left[s.u] += s.n;
                plan.splice(plan.indexOf(s), 1);
            }
            left[u] -= site.n;
            site.replaced = take.map(code);
            plan.push(site);
            const saving = initial.present - snapshot().present;
            assert.ok(saving > 0 && Math.abs(saving - gain) <= 1.01);
            changes.push({
                removed: site.replaced,
                name: schools[site.host].name,
                saving,
                assignments: site.group.map((j) => ({ id: schools[j].id, to: code(site) })),
                supplies:
                    site.u == null
                        ? []
                        : [{ satellite: code(site), to: code(sources.find((s) => s.host === u)) }],
            });
        }
    }
    // Re-evaluate after each accepted move. Strict savings avoid churn on ties.
    function retire() {
        const order = [...plan].sort(
            (a, b) =>
                Number(a.u != null) - Number(b.u != null) ||
                sum(a.group, pupils) - sum(b.group, pupils) ||
                a.host - b.host,
        );
        for (const s of order) {
            const { best } = trial(s);
            if (best && best.delta <= -1) apply(s, best);
        }
    }
    retire();
    consolidate();
    redirect();
    retire();
    for (const s of plan) {
        const n =
            s.u == null
                ? sum(s.group, pupils) +
                  sum(
                      plan.filter((x) => x.u === s.host),
                      (x) => x.n,
                  )
                : s.n;
        const result = s.u == null ? trial(s) : {};
        const { best, ...info } = result;
        s.economics = {
            ...info,
            portion: Math.round(cost(s) / (n * days * factor)),
            alternativeDelta: best ? Math.round(best.delta) : null,
            satellites: best?.newSites.length,
            breakEven: best ? Math.round(fixed + best.delta / factor) : undefined,
        };
    }
    const after = snapshot();
    assert.equal(
        before.present - after.present,
        sum(changes, (c) => c.saving),
    );
    return { before, after, changes, discount, delivery, fixed, days, factor };
}
module.exports = { optimize, annuity };
