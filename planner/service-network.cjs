// Compare feasible service networks for the same schools. Prices in million Rp,
// transport in Rp/month. No straight-line substitution when the road is missing.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { gunzipSync } = require('node:zlib');
const ids = require('./source/cluster-ids.json');
const boundaries = require('./source/boundary-audit.json');
const graph = JSON.parse(gunzipSync(fs.readFileSync(__dirname + '/source/ntt-routes.bin')));
const months = 60,
    minutes = 20,
    maxSat = 600;
const sum = (arr, fn) => arr.reduce((s, x) => s + fn(x), 0);
const round = (n) => Math.round(n * 100) / 100;
const { policy, validateNetworkSettings } = require('./network-settings.cjs');
const { locationIssue, matchesVillage } = require('./location-audit.cjs');
const location = (p) => ({
    name: p.place && p.code ? p.place : p.name,
    kab: p.kab,
    kec: p.district || p.kec,
    lat: p.lat,
    lon: p.lon,
});
const cost = (capital, monthly) => capital * 1e6 + monthly * months;
function feasibleRoutes(row) {
    const map = new Map();
    for (let k = 0; k < row.length; k += 3) {
        const road = row[k + 1],
            access = row[k + 2];
        const time = Math.ceil(0.06 * (road / graph.drive + access / graph.walk));
        if (time <= minutes) map.set(row[k], { time, meters: road + access, walk: access });
    }
    return map;
}

// Scarce links first. Rehome a whole school if a feasible alternative frees space.
function assignDirect(jobs, spare) {
    const loads = new Map(),
        direct = new Map();
    function put(job, i) {
        const old = direct.get(job.i);
        if (old != null) {
            spare[old] += job.n;
            loads.get(old).delete(job);
        }
        spare[i] -= job.n;
        if (!loads.has(i)) loads.set(i, new Set());
        loads.get(i).add(job);
        direct.set(job.i, i);
    }
    jobs.sort((a, b) => a.options.length - b.options.length || b.n - a.n || a.i - b.i);
    for (const job of jobs) {
        const space = job.options.find((i) => spare[i] >= job.n);
        if (space != null) {
            put(job, space);
            continue;
        }
        outer: for (const i of job.options) {
            for (const other of loads.get(i) || []) {
                if (spare[i] + other.n < job.n) continue;
                const move = other.options.find((j) => i !== j && spare[j] >= other.n);
                if (move != null) {
                    put(other, move);
                    put(job, i);
                    break outer;
                }
            }
        }
    }
    return direct;
}
module.exports = function solve(settings, { baseline = false, economic = true, replay = false } = {}) {
    if (!replay) validateNetworkSettings(settings);
    const {
        config,
        points,
        schools,
        units,
        signature,
        ports,
        km,
        siteRate,
        defaultFreight,
        shippingCost,
        modeName,
        weightPresets,
        priorityBase,
        rankNetwork,
        verification,
    } = require('./route-input.cjs')(settings);
    assert.equal(signature, graph.signature, 'Run prepare-routes.cjs');
    assert.equal(signature, boundaries.signature, 'Run prepare-boundaries.cjs');
    const weights = settings.profile === 'Kustom' ? settings.custom : weightPresets[settings.profile];
    const opt = { ...settings, log: settings.log || defaultFreight };
    if (settings.rates?.length) {
        const territories = new Set(schools.flatMap(s => [s.kab + '/', s.kab + '/' + s.district]));
        for (const rule of settings.rates) {
            const key = rule.kab + '/' + (rule.district || '');
            assert.ok(territories.delete(key), 'Wilayah tarif tidak ditemukan atau ganda');
        }
    }
    const { direct: directKm, radius: satKm } = config;
    const maxCargo = config.supplyMax * 1000;
    const capacity = config.centralCapacity - policy.reserved;
    const size = schools.length,
        bolok = points.length - 2,
        hansisi = bolok + 1;
    const existing = units.map((_, i) => size + i);
    const sea = Math.ceil(km(...ports) * 1000);
    const routes = graph.food.map(feasibleRoutes);
    const footOnly = new Set();
    for (const { i, j, road, walk, ways, junction, footLine, footTrail } of graph.foot) {
        if (footLine) continue;
        const time = Math.ceil(0.06 * (road / graph.drive + walk / graph.walk));
        if (time > minutes || walk > graph.maxWalk || graph.access[j] != null) continue;
        const old = routes[i].get(j);
        if (!old || time < old.time || (time === old.time && road + walk < old.meters))
            routes[i].set(j, { time, meters: road + walk, walk, ways, junction, footTrail });
        footOnly.add(j);
    }
    const cargo = graph.cargo.map((row) => {
        const result = new Map();
        for (let k = 0; k < row.length; k += 2) if (row[k + 1] <= maxCargo) result.set(row[k], row[k + 1]);
        return result;
    });
    const can = (i, j, radius) => i === j || (routes[i].has(j) && km(points[i], points[j]) <= radius);
    const reasons = new Map(),
        jobs = [],
        suppliers = schools.map(() => []);
    const spare = points.map(() => capacity);
    for (const u of existing) {
        for (const i of routes[u].keys()) if (can(u, i, directKm)) suppliers[i].push(u);
    }
    const rejected = { boundary: 0, status: 0, road: 0, isolated: 0 };
    const review = new Map();
    function hold(i, key, why) {
        reasons.set(i, why);
        review.set(i, key);
        rejected[key]++;
    }
    for (const [i, s] of schools.entries()) {
        const issue = locationIssue(s, boundaries);
        if (issue) {
            hold(i, s.invalidLocation ? 'status' : 'boundary', issue);
        } else if (s.samePoint?.length || s.statusPending || s.estimated) {
            hold(
                i,
                'status',
                s.samePoint?.length
                    ? 'Koordinat berimpit dengan NPSN ' + s.samePoint.join(', ')
                    : s.estimated
                      ? 'Jumlah murid belum dikonfirmasi'
                      : 'Status sekolah belum dikonfirmasi',
            );
        } else if (graph.access[i] == null && !footOnly.has(i)) {
            const evidence = graph.roadAudit[i];
            const distance = evidence?.road ? ' · terdekat ' + evidence.road + ' m' : '';
            const trail = evidence?.path ? ' · jalur lokal belum memenuhi syarat pengiriman' : '';
            hold(
                i,
                'road',
                'Akses kendaraan belum terpetakan dalam ' + graph.limit + ' m' + distance + trail,
            );
        } else {
            const options = suppliers[i].sort(
                (a, b) =>
                    routes[a].get(i).time - routes[b].get(i).time ||
                    routes[a].get(i).meters - routes[b].get(i).meters ||
                    a - b,
            );
            jobs.push({ i, n: s.students, options });
        }
        routes[i].set(i, { time: 0, meters: 0, walk: 0 });
    }
    const direct = assignDirect(jobs, spare);
    const islands = new Map(),
        destinations = new Map();
    for (const { i } of jobs) {
        if (direct.has(i)) continue;
        const land = schools[i].land;
        if (footOnly.has(i)) {
            if (!destinations.has(land)) destinations.set(land, []);
            destinations.get(land).push(i);
            continue;
        }
        if (!islands.has(land)) islands.set(land, []);
        islands.get(land).push(i);
    }
    const rates = (host, n, water) => {
        const r = siteRate(points[host], opt, n, {
            mode: water ? 'sea' : 'road',
            plusRoad: water,
        });
        // Choose the physical link first. A saved tariff never creates a flight or a crossing.
        const log = {
            ...r.settings,
            mode: water ? 'sea' : 'road',
            plusRoad: water,
        };
        const freight = shippingCost(n, log);
        return {
            price: r.price,
            kg: freight.kg,
            monthly: freight.transport + (log.maintenance ?? 0),
            mode: modeName(log),
            log,
        };
    };
    function legs(u, h, allowSea) {
        const land = cargo[u].get(h);
        if (land != null) return { meters: land, water: false };
        if (!allowSea || u < size) return;
        const total = cargo[u].get(bolok) + sea + cargo[hansisi].get(h);
        if (total <= maxCargo) return { meters: total, water: true };
    }
    // An origin must itself belong to its catchment. Test different greedy packings;
    // keep all alternative host schools that can reach every member within the time window.
    function bundles(ids, byPupils) {
        const available = new Set(ids),
            groups = [];
        const demand = (i) => schools[i].students;
        const candidates = ids.map((host) => {
            const members = [...routes[host].keys()]
                .filter((j) => j !== host && available.has(j) && can(host, j, satKm))
                .sort(
                    (a, b) =>
                        (byPupils ? demand(b) - demand(a) : 0) ||
                        routes[host].get(a).time - routes[host].get(b).time ||
                        a - b,
                );
            return { host, members };
        });
        function pack({ host, members }) {
            const group = [host];
            let n = demand(host),
                travel = 0;
            for (const i of members)
                if (available.has(i) && n + demand(i) <= maxSat) {
                    group.push(i);
                    n += demand(i);
                    travel += routes[host].get(i).time;
                }
            return { host, group, n, travel };
        }
        const cmp = (a, b) =>
            (byPupils ? b.n - a.n : 0) ||
            b.group.length - a.group.length ||
            b.n - a.n ||
            a.travel - b.travel ||
            a.host - b.host;
        while (available.size) {
            const best = candidates
                .filter((x) => available.has(x.host))
                .map(pack)
                .sort(cmp)[0];
            const { group, n } = best;
            const hosts = group.filter((i) => group.every((j) => can(i, j, satKm)));
            const time = (i) => sum(group, (j) => routes[i].get(j).time);
            hosts.sort((a, b) => time(a) - time(b) || a - b);
            groups.push({ group, n, hosts });
            for (const j of group) available.delete(j);
        }
        return groups;
    }

    function design(groups, allowSea, build) {
        const left = spare.slice(),
            links = new Map(),
            centers = [];
        const owner = new Map(groups.flatMap((g) => g.group.map((i) => [i, g])));
        const sources = existing.filter(
            (u) => points[u].land === points[groups[0].group[0]].land || (allowSea && cargo[u].has(bolok)),
        );
        const value = (l) => cost(l.price, l.monthly);
        const compare = (a, b) =>
            value(a) - value(b) || a.meters - b.meters || a.host - b.host || a.u - b.u;
        function supply(g, u) {
            if (g.n > maxSat) return;
            let best;
            for (const host of g.hosts) {
                const leg = legs(u, host, allowSea);
                if (!leg) continue;
                const link = {
                    u,
                    host,
                    ...leg,
                    ...rates(host, g.n, leg.water),
                };
                if (!best || compare(link, best) < 0) best = link;
            }
            return best;
        }
        const choices = groups
            .map((g) => ({
                g,
                options: sources
                    .map((u) => supply(g, u))
                    .filter(Boolean)
                    .sort(compare),
            }))
            .sort((a, b) => a.options.length - b.options.length || b.g.n - a.g.n);
        for (const { g, options } of choices) {
            const link = options.find((l) => left[l.u] >= g.n);
            if (link) {
                links.set(g, link);
                left[link.u] -= g.n;
            }
        }
        const candidates = [];
        if (build)
            for (const host of owner.keys()) {
                const own = owner.get(host);
                const meals = [
                    ...new Set([...routes[host].keys()].map((i) => owner.get(i)).filter(Boolean)),
                ].filter((g) => g.group.every((j) => can(host, j, directKm)));
                if (!meals.includes(own)) continue;
                const cargoGroups = new Set(
                    [...cargo[host].keys()].map((i) => owner.get(i)).filter(Boolean),
                );
                const feeds = [];
                for (const g of cargoGroups) {
                    if (g === own || links.has(g)) continue;
                    const link = supply(g, host);
                    if (link) feeds.push({ g, link });
                }
                candidates.push({ host, own, meals, feeds });
            }
        // Compare one new SPPG with the full cost of the satellite sites it can retire.
        // First cover gaps (including satellite production); then only accept cheaper replacements.
        const built = new Set();
        const avoided = (g) =>
            links.has(g) ? value(links.get(g)) : cost(rates(g.hosts[0], g.n, false).price, 0);
        function propose({ host, own, meals, feeds }) {
            if (built.has(own) || links.get(own)?.u < size) return;
            const directGroups = [],
                ship = [];
            let n = 0,
                gain = -cost(settings.hub, 0),
                extra = 0;
            const others = meals
                .filter((g) => g !== own && !built.has(g) && !(links.get(g)?.u < size))
                .sort(
                    (a, b) =>
                        Number(links.has(a)) - Number(links.has(b)) || avoided(b) / b.n - avoided(a) / a.n,
                );
            for (const g of [own, ...others]) {
                if (n + g.n > capacity) continue;
                n += g.n;
                directGroups.push(g);
                gain += avoided(g);
                if (!links.has(g)) extra += g.n;
            }
            if (!directGroups.includes(own)) return;
            for (const f of feeds) {
                const g = f.g;
                if (n + g.n > capacity || built.has(g) || links.has(g) || directGroups.includes(g))
                    continue;
                n += g.n;
                extra += g.n;
                ship.push(f);
            }
            if (!extra && gain <= 0) return;
            // A single small, isolated cluster is insufficient evidence for a full SPPG.
            if (n <= maxSat && directGroups.length + ship.length === 1) return;
            return { host, directGroups, ship, n, gain, extra };
        }
        while (build) {
            let best;
            for (const c of candidates) {
                const trial = propose(c);
                if (!trial) continue;
                if (
                    !best ||
                    trial.extra > best.extra ||
                    (trial.extra === best.extra && trial.gain > best.gain)
                )
                    best = trial;
            }
            if (!best) break;
            const { host, directGroups, ship, n, gain, extra } = best;
            for (const g of directGroups) {
                if (links.has(g)) left[links.get(g).u] += g.n;
                links.delete(g);
                built.add(g);
            }
            for (const { g, link } of ship) links.set(g, link);
            centers.push({
                host,
                directGroups,
                group: directGroups.flatMap((g) => g.group),
                gain,
                extra,
            });
            left[host] -= n;
            // Reuse freed capacity before considering another build.
            for (const { g, options } of choices) {
                if (built.has(g) || links.has(g)) continue;
                const l = options.find((x) => left[x.u] >= g.n);
                if (l) {
                    links.set(g, l);
                    left[l.u] -= g.n;
                }
            }
        }
        // Newly opened suppliers can serve nearby schools directly. Recheck the entire
        // footprint, including satellites from other suppliers and previously held groups.
        for (const g of groups) {
            if (built.has(g)) continue;
            const old = links.get(g);
            const to = centers.find(
                (c) =>
                    (old?.u === c.host || left[c.host] >= g.n) &&
                    g.group.every((i) => can(c.host, i, directKm)),
            );
            if (to) {
                if (old) left[old.u] += g.n;
                left[to.host] -= g.n;
                links.delete(g);
                built.add(g);
                to.directGroups.push(g);
                to.group.push(...g.group);
            } else if (!old || old.water) {
                const option = centers
                    .filter((c) => left[c.host] >= g.n)
                    .map((c) => supply(g, c.host))
                    .filter(Boolean)
                    .sort(compare)[0];
                if (option && (!old || compare(option, old) < 0)) {
                    if (old) left[old.u] += g.n;
                    left[option.u] -= g.n;
                    links.set(g, option);
                }
            }
        }
        // Try deleting each SPPG, committing a replacement only if every affected
        // load can move and the five-year cost strictly decreases.
        for (const center of [...centers].sort((a, b) => left[b.host] - left[a.host])) {
            const dependents = [...links].filter(([, l]) => l.u === center.host);
            const affected = [...center.directGroups, ...dependents.map(([g]) => g)];
            const alternatives = [
                ...sources,
                ...centers.map((c) => c.host).filter((u) => u !== center.host),
            ];
            const options = affected
                .map((g) => ({
                    g,
                    choices: alternatives
                        .filter((u) => left[u] >= g.n)
                        .map((u) => supply(g, u))
                        .filter(Boolean)
                        .sort(compare),
                }))
                .sort((a, b) => a.choices.length - b.choices.length || b.g.n - a.g.n);
            const tmp = left.slice(),
                moves = [];
            for (const { g, choices } of options) {
                const link = choices.find((l) => tmp[l.u] >= g.n);
                if (!link) break;
                tmp[link.u] -= g.n;
                moves.push({ g, link });
            }
            if (
                moves.length !== affected.length ||
                sum(moves, (x) => value(x.link)) >=
                    cost(settings.hub, 0) + sum(dependents, ([, l]) => value(l))
            )
                continue;
            centers.splice(centers.indexOf(center), 1);
            for (const { g, link } of moves) {
                left[link.u] -= g.n;
                built.delete(g);
                links.set(g, link);
            }
        }
        // A supplier that looks full may be able to transfer one satellite
        // intact. Free production only after securing the replacement route.
        const activeSources = [...sources, ...centers.map((c) => c.host)];
        const open = groups.filter((g) => !links.has(g) && !built.has(g));
        const offers = (g) =>
            activeSources
                .map((u) => supply(g, u))
                .filter(Boolean)
                .sort(compare);
        const shortlist = open
            .map((g) => ({ g, options: offers(g) }))
            .filter((job) => job.options.length)
            .sort((a, b) => a.options.length - b.options.length || b.g.n - a.g.n);
        for (const { g, options } of shortlist) {
            let next = options.find((l) => left[l.u] >= g.n);
            if (!next) {
                let best;
                for (const request of options) {
                    for (const [other, old] of links) {
                        if (old.u !== request.u || left[old.u] + other.n < g.n) continue;
                        const alternate = offers(other).find((l) => l.u !== old.u && left[l.u] >= other.n);
                        if (!alternate) continue;
                        const delta = value(request) + value(alternate) - value(old);
                        const distance = request.meters + alternate.meters - old.meters;
                        if (
                            !best ||
                            delta < best.delta ||
                            (delta === best.delta && distance < best.distance)
                        )
                            best = { other, alternate, request, delta, distance };
                    }
                }
                if (!best) continue;
                next = best.request;
                left[best.alternate.u] -= best.other.n;
                left[next.u] += best.other.n;
                links.set(best.other, best.alternate);
            }
            left[next.u] -= g.n;
            links.set(g, next);
        }
        const initial = [...links].map(([g, l]) => ({
            ...l,
            group: [...g.group],
            n: g.n,
        }));
        const waiting = groups.filter((g) => !links.has(g) && !built.has(g)).flatMap((g) => g.group);
        waiting.push(...(destinations.get(schools[groups[0].group[0]].land) || []));
        const { satellites, pending, retired, saved } = require('./rebalance.cjs')({
            centers,
            satellites: initial,
            pending: waiting,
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
        const capital = centers.length * settings.hub + sum(satellites, (x) => x.price);
        const monthly = sum(satellites, (x) => x.monthly);
        const served = [...centers, ...satellites].flatMap((x) => x.group).sort((a, b) => a - b);
        const stats = {
            sppg: centers.length,
            sat: satellites.length,
            sd: served.length,
            pupils: sum(served, (i) => schools[i].students),
            capital,
            monthly,
            total: cost(capital, monthly),
            sea: satellites.filter((x) => x.water).length,
            retired,
            saved,
        };
        return { centers, satellites, pending, left, stats, served };
    }
    const prefer = (a, b) =>
        b.stats.pupils - a.stats.pupils ||
        b.stats.sd - a.stats.sd ||
        a.stats.total - b.stats.total ||
        a.stats.sppg - b.stats.sppg ||
        a.stats.sat - b.stats.sat;
    const plan = [],
        comparisons = [];
    // Reserve production on the mainland before offering any remaining capacity at the ferry.
    for (const [land, ids] of destinations)
        if (!islands.has(land))
            for (const i of ids)
                hold(i, 'isolated', 'Belum ada dapur dengan akses dan kapasitas yang sesuai');
    const ordered = [...islands].sort(
        ([a], [b]) => Number(a === ports[1].land) - Number(b === ports[1].land) || a.localeCompare(b),
    );
    for (const [land, indices] of ordered) {
        const packs = [bundles(indices, false), bundles(indices, true)];
        const smaller = require('./compact.cjs')(packs[0], schools, routes, can, maxSat, satKm);
        if (smaller !== packs[0]) packs.push(smaller);
        const crossing = land === ports[1].land;
        const trial = (sea, build) => packs.map((p) => design(p, sea, build)).sort(prefer)[0];
        const sat = trial(crossing, false),
            local = trial(false, true);
        const best = [sat, local, ...(crossing ? [trial(true, true)] : [])].sort(prefer)[0];
        const summary = (x) => ({
            ...x.stats,
            same: x.served.join() === best.served.join(),
        });
        const comparison = {
            land,
            selected: summary(best),
            satellite: summary(sat),
            local: summary(local),
        };
        if (crossing) {
            const ferries = sat.satellites.filter((x) => x.water);
            comparison.crossing = {
                km: round(sea / 1000),
                kg: sum(ferries, (r) => r.kg),
                links: ferries.length,
                boat: sum(ferries, (r) => r.monthly),
                flights: sum(ferries, (r) => Math.ceil(r.kg / (30 * r.log.trips)) * r.log.trips),
                drone: sum(
                    ferries,
                    (r) => shippingCost(r.n, r.log, 'drone').transport + (r.log.maintenance ?? 0),
                ),
            };
        }
        comparisons.push(comparison);
        for (const u of existing) spare[u] = best.left[u];
        for (const i of best.pending)
            hold(i, 'isolated', 'Pasokan belum layak atau kebutuhan belum cukup untuk SPPG mandiri');
        plan.push(...best.centers, ...best.satellites);
    }

    // Keep the original packing fixed before considering the additional walk links.
    // This prevents a change of winning scenario from stranding an earlier school.
    const waiting = new Map();
    for (const [i, reason] of review)
        if (reason === 'isolated')
            waiting.set(i, { buildable: graph.truckAccess[i] != null && graph.access[i] != null });
    for (const { i, j, road, walk, ways, junction, footLine, roadId } of graph.foot) {
        if (!footLine || review.get(j) !== 'road' || graph.access[j] != null) continue;
        if (!matchesVillage(schools[j], boundaries)) continue;
        const time = Math.ceil(0.06 * (road / graph.drive + walk / graph.walk));
        if (time > minutes || walk > graph.maxWalk) continue;
        const old = routes[i].get(j);
        if (!old || time < old.time || (time === old.time && road + walk < old.meters))
            routes[i].set(j, { time, meters: road + walk, walk, ways, junction, footLine, roadId });
        waiting.set(j, { buildable: false });
    }
    for (const c of comparisons) {
        const belongs = (i) => points[i].land === c.land;
        const jobs = new Map([...waiting].filter(([i]) => belongs(i)));
        if (!jobs.size) continue;
        const sites = plan.filter((s) => belongs(s.host));
        const original = sites.length;
        const left = spare.slice();
        for (const site of sites) {
            if (site.u == null) left[site.host] -= sum(site.group, (i) => schools[i].students);
            else if (site.u < size) left[site.u] -= site.n;
        }
        const extension = require('./extend-network.cjs')({
            waiting: jobs,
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
            allowSea: c.land === ports[1].land,
            months,
            hub: settings.hub,
        });
        if (extension.length) c.extension = extension;
        for (const u of existing) spare[u] = left[u];
        for (const [i] of waiting) {
            if (!belongs(i) || jobs.has(i)) continue;
            rejected[review.get(i)]--;
            review.delete(i);
            reasons.delete(i);
        }
        plan.push(...sites.slice(original));
        const satellites = sites.filter((s) => s.u != null);
        const capital = (sites.length - satellites.length) * settings.hub + sum(satellites, (x) => x.price);
        const monthly = sum(satellites, (x) => x.monthly);
        const served = sites.flatMap((s) => s.group);
        if (served.length !== c.selected.sd) c.local.same = c.satellite.same = false;
        Object.assign(c.selected, {
            sppg: sites.length - satellites.length,
            sat: satellites.length,
            sd: served.length,
            pupils: sum(served, (i) => schools[i].students),
            capital,
            monthly,
            total: cost(capital, monthly),
            sea: satellites.filter((x) => x.water).length,
        });
    }

    const assignCode = (i, type) => (type === 'sat' ? 'K' : 'B') + (ids[type][schools[i].id] ?? 10000 + i);
    const projection = baseline
        ? undefined
        : require('./refine.cjs').refine({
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
              assignCode,
              days: opt.log.days,
          });
    const providers = new Map(
        existing.map((i) => [
            i,
            {
                ...location(points[i]),
                code: points[i].code,
                proposed: false,
                proxy: !!points[i].proxy,
                capacity,
                direct: 0,
                satellites: [],
                used: 0,
            },
        ]),
    );
    for (const r of plan) {
        const sat = r.u != null;
        r.code = assignCode(r.host, sat ? 'sat' : 'sppg');
        if (!sat)
            providers.set(r.host, {
                ...location(points[r.host]),
                code: r.code,
                proposed: true,
                proxy: false,
                capacity,
                direct: 0,
                satellites: [],
                used: 0,
            });
    }
    const services = new Map();
    function put(i, host, code, status) {
        const route = routes[host].get(i);
        assert.ok(route && route.time <= minutes && !services.has(i) && !reasons.has(i));
        services.set(i, {
            service: code,
            status,
            distance: round(km(points[i], points[host])),
            travelMinutes: route.time,
            roadMeters: route.estimatedAccess ? undefined : route.meters,
            estimatedAccess: route.estimatedAccess,
            walkMeters: route.walk,
            footWays: route.ways,
            footJunction: route.junction,
            footLine: route.footLine,
            footTrail: route.footTrail,
            footRoadId: route.roadId,
        });
    }
    for (const [i, u] of direct) {
        const p = providers.get(u);
        p.used += schools[i].students;
        p.direct += schools[i].students;
        put(i, u, p.code, 'direct');
    }
    const base = plan.map((r) => {
        const host = schools[r.host],
            chosen = r.group.map((i) => schools[i]);
        const n = sum(chosen, (s) => s.students);
        const dist = Math.min(...units.filter(u => u.land === host.land).map(u => km(host, u)));
        return { r, host, chosen, n, reachable: true,
            code: r.code, source: providers.get(r.u ?? r.host).code, type: r.u == null ? 'sppg' : 'sat',
            nearestSPPG: Number.isFinite(dist) ? { dist } : null };
    });
    const list = rankNetwork(priorityBase(base), weights).map(({ r: job, level, score, rank, followsSatellite }) => {
        const { r, n, host, chosen } = job;
        const sat = r.u != null;
        const provider = providers.get(sat ? r.u : r.host);
        provider.used += n;
        if (sat) {
            assert.ok(n <= maxSat);
            provider.satellites.push(r.code);
        } else provider.direct += n;
        for (const i of r.group) put(i, r.host, r.code, 'plan');
        const note = r.economics
            ? undefined
            : sat
            ? 'Layanan langsung SPPG tidak mencukupi dalam batas waktu dan kapasitas.'
            : r.extra
              ? 'Menutup kekurangan pasokan di wilayah ini.'
              : 'Biaya pembangunan dan pasokan 5 tahun lebih rendah dibanding satelit yang digantikan.';
        return {
            ...location(host),
            code: r.code,
            source: provider.code,
            type: sat ? 'sat' : 'sppg',
            score,
            level,
            rank,
            price: sat ? r.price : settings.hub,
            pupils: n,
            monthly: r.monthly ?? null,
            kg: r.kg ?? null,
            mode: r.mode ?? null,
            checkAccess: false,
            access: sat
                ? (r.water ? 'Bolok–Hansisi · ' : '') +
                  round(r.meters / 1000).toLocaleString('id-ID') +
                  ' km jalur pasok'
                : undefined,
            sourceDistance: sat ? round(km(host, provider)) : null,
            water: r.water || false,
            via: r.water
                ? [
                      ...graph.portRoutes[r.host],
                      ...ports.map((p) => [p.lon, p.lat]).reverse(),
                      ...graph.portRoutes[r.u],
                  ]
                : undefined,
            members: chosen.map((s) => s.id),
            economics: r.economics,
            replaced: r.replaced,
            hostId: host.id,
            priorityDistance: job.nearestSPPG?.dist ?? null,
            note: !job.nearestSPPG ? 'Belum ada acuan SPPG eksisting di pulau ini. Prioritas perlu diverifikasi.'
                : followsSatellite ? ((note || '') + ' Prioritas mengikuti satelit yang dipasok.').trim() : note,
            maxMinutes: Math.max(...r.group.map((i) => routes[r.host].get(i).time)),
        };
    });
    const byCode = new Map(list.map((r) => [r.code, r]));
    assert.equal(byCode.size, list.length);
    const bands = new Set();
    for (const r of list) {
        bands.add(r.level);
        r.phase = bands.size;
    }
    for (const r of list) {
        if (byCode.has(r.source)) assert.ok(byCode.get(r.source).phase <= r.phase);
    }
    for (const u of providers.values()) {
        u.remaining = capacity - u.used;
        assert.ok(u.remaining >= 0 && u.used === u.direct + sum(u.satellites, (c) => byCode.get(c).pupils));
    }
    const all = schools.map((s, i) => ({
        ...location(s),
        id: s.id,
        students: s.students,
        estimated: !!s.estimated,
        semester: s.semester,
        confirmSite:
            reasons.has(i) || !!services.get(i)?.footJunction || services.get(i)?.estimatedAccess || undefined,
        coLocated: s.samePoint?.length ? s.samePoint : undefined,
        roadCheck: graph.roadAudit[i],
        ...(services.get(i) || {
            service: null,
            status: 'check',
            distance: null,
            reason: reasons.get(i),
            reviewKey: review.get(i),
        }),
    }));
    assert.equal(all.length, verification.active);
    assert.equal(reasons.size + services.size, all.length);
    const totals = {
        sat: list.filter((r) => r.type === 'sat').length,
        sppg: providers.size - existing.length,
        sd: sum(list, (r) => r.members.length),
        pupils: sum(list, (r) => r.pupils),
        cost: sum(list, (r) => r.price),
    };
    const checks = require('./source/location-checks.json');
    const reviewed = new Set(checks.checked);
    const analysis = {
        config,
        projection,
        recheck: {
            date: checks.date,
            checked: reviewed.size,
            resolved: all.filter((s) => reviewed.has(s.id) && s.service).length,
            newlyHeld: all.filter((s) => !reviewed.has(s.id) && !s.service).length,
        },
        months,
        minutes,
        capacity,
        directKm,
        satKm,
        maxCargo: maxCargo / 1000,
        access: graph.limit,
        direct: direct.size,
        directPupils: sum([...direct.keys()], (i) => points[i].students),
        rejected,
        monthly: sum(list, (r) => r.monthly || 0),
        comparisons,
    };
    assert.equal(
        analysis.recheck.checked - analysis.recheck.resolved + analysis.recheck.newlyHeld,
        reasons.size,
    );
    assert.equal(
        sum([...providers.values()], (p) => p.used),
        totals.pupils + analysis.directPupils,
    );
    assert.equal(
        sum(comparisons, (c) => c.selected.total),
        cost(totals.cost, analysis.monthly),
    );
    return {
        plannerVersion: baseline ? 'network-v6' : economic ? 'network-v8' : 'network-v7',
        verification,
        inactiveSchools: require('./source/status.json').excluded,
        settings,
        list,
        schools: all,
        units: [...providers.values()],
        held: reasons.size,
        weights,
        totals,
        analysis,
        audit: [],
    };
};
