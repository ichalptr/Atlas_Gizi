// Expand a selected network without displacing any of its schools. A transfer
// changes a supplier, never the last mile, and must fit the new supplier in full.
function extend({
    waiting,
    schools,
    can,
    directKm,
    satKm,
    maxSat,
    routes,
    direct,
    existing,
    sites,
    left,
    rates,
    legs,
    allowSea,
    months,
    hub,
}) {
    const sats = sites.filter((s) => s.u != null);
    const centers = sites.filter((s) => s.u == null).map((s) => s.host);
    const sources = [...existing, ...centers];
    const spare = (u, n, except) => {
        if (left[u] >= n) return [{}];
        const moves = [];
        for (const sat of sats) {
            if (sat.u !== u || sat === except || left[u] + sat.n < n) continue;
            for (const v of sources) {
                if (v === u || left[v] < sat.n) continue;
                const link = legs(v, sat.host, allowSea);
                if (!link) continue;
                const rate = rates(sat.host, sat.n, link.water);
                moves.push({
                    sat,
                    v,
                    link,
                    rate,
                    extra: (rate.monthly - sat.monthly) * months,
                    detour: link.meters - sat.meters,
                });
            }
        }
        return moves;
    };
    function options(i) {
        const choices = [],
            n = schools[i].students;
        const consider = (u, host, site, rate, leg) => {
            const current = site?.u != null ? site.monthly : 0;
            const delta = rate ? (rate.monthly - current) * months + (site ? 0 : rate.price * 1e6) : 0;
            for (const move of spare(u, site && site.u != null && site.u !== u ? n + site.n : n, site)) {
                choices.push({
                    u,
                    site,
                    rate,
                    leg,
                    move,
                    extra: delta + (move.extra || 0),
                    minutes: host === i ? 0 : routes[host].get(i).time,
                    meters: (leg?.meters || 0) - (site?.meters || 0) + (move.detour || 0),
                });
            }
        };
        for (const u of existing) if (can(u, i, directKm)) consider(u, u);
        for (const site of sites) {
            const host = site.host;
            if (site.u == null) {
                if (can(host, i, directKm)) consider(host, host, site);
                continue;
            }
            if (!can(host, i, satKm) || site.n + n > maxSat) continue;
            for (const u of sources) {
                const leg = legs(u, host, allowSea);
                if (leg) consider(u, host, site, rates(host, site.n + n, leg.water), leg);
            }
        }
        return choices.sort(
            (a, b) => a.extra - b.extra || a.minutes - b.minutes || a.meters - b.meters || a.u - b.u,
        );
    }
    const order = [...waiting.keys()]
        .map((i) => ({ i, k: options(i).length }))
        .sort((a, b) => a.k - b.k || schools[b.i].students - schools[a.i].students || a.i - b.i);
    for (const { i } of order) {
        const [choice] = options(i);
        if (!choice) continue;
        const { u, site, rate, leg, move } = choice,
            n = schools[i].students;
        if (move.sat) {
            const { sat, v } = move;
            left[u] += sat.n;
            left[v] -= sat.n;
            Object.assign(sat, move.link, move.rate, { u: v });
        }
        left[u] -= n;
        if (site) {
            site.group.push(i);
            if (site.u != null) {
                left[site.u] += site.n;
                left[u] -= site.n;
                Object.assign(site, rate, leg, { u, n: site.n + n });
            }
        } else direct.set(i, u);
        waiting.delete(i);
    }
    // A single unserved campus cannot justify a central kitchen. Compare a
    // whole catchment against the portions that can actually be supplied.
    const trials = [];
    while (waiting.size) {
        const offers = [];
        for (const [host, job] of waiting) {
            if (!job.buildable) continue;
            const neighbors = [...waiting.keys()]
                .filter((i) => i !== host && can(host, i, Math.max(directKm, satKm)))
                .sort((a, b) => schools[b].students - schools[a].students || a - b);
            const catchment = (limit, radius) => {
                let n = schools[host].students;
                const group = [host];
                for (const i of neighbors) {
                    if (!can(host, i, radius) || n + schools[i].students > limit) continue;
                    group.push(i);
                    n += schools[i].students;
                }
                return { host, n, group };
            };
            for (const u of sources) {
                const leg = legs(u, host, allowSea);
                if (!leg) continue;
                const site = catchment(Math.min(maxSat, left[u]), satKm);
                if (site.n > Math.min(maxSat, left[u])) continue;
                Object.assign(site, { u }, leg, rates(host, site.n, leg.water));
                offers.push({ site, delta: site.price * 1e6 + site.monthly * months, meters: site.meters });
            }
            if (!neighbors.length) continue;
            const site = catchment(left[host], directKm);
            if (site.group.length < 2 || site.n > left[host]) continue;
            let load = site.n,
                delta = hub * 1e6,
                meters = 0;
            const moves = [];
            for (const sat of sats) {
                const leg = legs(host, sat.host, false);
                if (!leg || leg.meters >= sat.meters || load + sat.n > left[host]) continue;
                const rate = rates(sat.host, sat.n, leg.water);
                if (rate.monthly > sat.monthly) continue;
                moves.push({ sat, leg, rate });
                delta += (rate.monthly - sat.monthly) * months;
                meters += leg.meters - sat.meters;
                load += sat.n;
            }
            if (load > maxSat) offers.push({ site, delta, meters, moves, load });
        }
        if (!offers.length) break;
        const [best] = offers.sort(
            (a, b) =>
                b.site.n - a.site.n ||
                b.site.group.length - a.site.group.length ||
                a.delta - b.delta ||
                a.meters - b.meters ||
                a.site.host - b.site.host,
        );
        const { site, moves } = best;
        if (moves) {
            const alt = offers.find(
                (x) => x.site.u != null && x.site.group.some((i) => site.group.includes(i)),
            );
            trials.push({
                host: schools[site.host].id,
                direct: site.n,
                load: best.load,
                freightMetersSaved: -best.meters,
                satellitePupils: alt?.site.n ?? 0,
                satelliteTotal: alt?.delta ?? null,
                centralTotal: best.delta,
            });
            for (const { sat, leg, rate } of moves) {
                left[sat.u] += sat.n;
                left[site.host] -= sat.n;
                Object.assign(sat, rate, leg, { u: site.host });
            }
            sources.push(site.host);
            site.extra = site.n;
        } else sats.push(site);
        left[site.u ?? site.host] -= site.n;
        sites.push(site);
        for (const i of site.group) waiting.delete(i);
    }
    return trials;
}
module.exports = extend;
