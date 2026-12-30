// Seek a shared service area on a routable road, never treat it as a confirmed plot.
// Traversing the reversed graph from each school measures travel FROM each
// intersection/bend to that school, including one-way restrictions and last access.
function commonAccess(a, b, c, limit, index, access, opt) {
    const members = [...a.members, ...b.members],
        n = a.n + b.n;
    const supplier = a.original;
    const stops = [];
    for (const s of members) {
        const hit = index.nearest(s, remoteLimits.accessM, remoteWay);
        if (!hit) return;
        stops.push({
            ...hit,
            point: s,
            node: -1 - stops.length,
            walk: (hit.dist * 0.06) / remoteLimits.walkKmh,
        });
    }
    const bounds = (points, margin) => {
        const x = points.map((p) => p.lon),
            y = points.map((p) => p.lat);
        return index.find(
            Math.min(...x) - margin,
            Math.min(...y) - margin,
            Math.max(...x) + margin,
            Math.max(...y) + margin,
            remoteWay,
        );
    };
    const local = bounds([a.site], c.radius / 105);

    const candidates = new Map();
    for (const { points: v } of local) {
        for (let i = 0; i < v.length; i += 2) {
            const point = { lat: v[i + 1] / 1e5, lon: v[i] / 1e5, land: a.site.land };
            if (!members.every((s) => km(point, s) <= c.radius) || km(point, supplier) > c.supplyMax)
                continue;
            const node = v[i] * 1e7 + v[i + 1];
            candidates.set(node, { node, walk: 0, point });
        }
    }
    if (!candidates.size) return;
    // A trip leaving this box and returning would already exceed the time budget.
    const ways = bounds(
        [...stops, ...Array.from(candidates.values(), (x) => x.point)],
        ((limit * remoteLimits.roadKmh) / 60 + 0.1) / 210,
    );
    const coords = new Map(),
        graph = remoteGraph(ways, stops, coords),
        reverse = new Map();
    for (const [from, edges] of graph)
        for (const { to, cost } of edges) {
            if (!reverse.has(to)) reverse.set(to, []);
            reverse.get(to).push({ to: from, cost });
        }
    const paths = [];
    for (const stop of stops) {
        const previous = new Map(),
            times = remoteTimes(reverse, stop, candidates, previous);
        paths.push({ stop, previous, times });
        for (const [key, { point }] of candidates)
            if (!(times.get(point) <= limit)) candidates.delete(key);
        if (!candidates.size) return;
    }
    // A confirmed inbound link needs a path from a stop already reachable
    // from this supplier. Never turn a known delivery into an unpriced one.
    const reachable = new Set();
    for (const stop of stops) {
        if (!roadLink(access, supplier, stop.point, supplier.proxy).ok) continue;
        for (const point of remoteTimes(graph, stop, candidates).keys()) reachable.add(point);
    }
    let best;
    for (const { node, point } of candidates.values()) {
        const connected = reachable.has(point);
        if (!connected && (a.route.mode === 'road' || b.route.mode === 'road')) continue;
        const minutes = paths.map((p) => p.times.get(point));
        const worst = Math.max(...minutes);
        const mean = minutes.reduce((total, m, i) => total + m * members[i].students, 0) / n;
        // Administrative attribution and local tariffs follow the nearer of the two
        // original sites until the site boundary is surveyed.
        const [keep, other] = km(point, a.site) <= km(point, b.site) ? [a, b] : [b, a];
        const site = {
            ...point,
            id: keep.site.id,
            kab: keep.site.kab,
            district: keep.site.district,
            name: keep.site.name + ' – ' + other.site.name,
            shared: true,
        };
        const route = connected
            ? { mode: 'road', reason: 'Akses darat terhubung melalui jaringan jalan terpetakan' }
            : {
                  mode: 'check',
                  reason:
                      a.route.reason === b.route.reason
                          ? a.route.reason
                          : 'Akses pemasok ke titik bersama perlu diverifikasi',
              };
        const rate = siteRate(site, opt, n, route);
        const saving = a.rate.price + b.rate.price - rate.price;
        if (
            saving <= 0 ||
            (a.rate.monthly != null &&
                b.rate.monthly != null &&
                (rate.monthly == null || rate.monthly > a.rate.monthly + b.rate.monthly))
        )
            continue;
        if (
            best &&
            (best.saving > saving ||
                (best.saving === saving &&
                    (best.worst < worst || (best.worst === worst && best.mean <= mean))))
        )
            continue;
        best = { keep, other, site, node, worst, mean, route, rate, saving };
    }
    if (!best) return;
    const trips = {};
    for (const { stop, previous, times } of paths) {
        const path = [];
        let road = 0;
        for (let key = best.node; key !== undefined; key = previous.get(key)) {
            const [y, x] = coords.get(key);
            if (path.length) road += km({ lat: y, lon: x }, { lat: path.at(-1)[1], lon: path.at(-1)[0] });
            path.push([x, y]);
        }
        trips[stop.point.id] = {
            minutes: Math.ceil(times.get(candidates.get(best.node).point)),
            roadKm: Math.round(road * 100) / 100,
            accessM: Math.ceil(stop.dist),
            path,
        };
    }
    return { ...best, trips, n, members };
}

// Pairs must have the same supplier so that existing capacity reservations,
// including previously saved transfers, remain unchanged.
function shareSatellites(model, satellites, base, review, c, opt, index, access) {
    const groups = new Map(),
        options = [];
    for (const r of satellites) {
        if (r.reviewNote || r.members.some((s) => s.statusPending || s.estimated || s.samePoint?.length))
            continue;
        if (!groups.has(r.original)) groups.set(r.original, []);
        const group = groups.get(r.original);
        for (const t of group) {
            if (
                r.site.land !== t.site.land ||
                r.n + t.n > SATELLITE_MAX ||
                km(r.site, t.site) > 2 * c.radius
            )
                continue;
            if (r.members.some((s) => t.members.some((z) => km(s, z) > 2 * c.radius))) continue;
            const match = commonAccess(t, r, c, review.limit, index, access, opt);
            if (match) options.push(match);
        }
        group.push(r);
    }
    const selected = new Set(),
        removed = new Set(),
        services = new Map(model.selected.map((r) => [r.code, r]));
    for (const option of options.sort(
        (a, b) =>
            b.saving - a.saving ||
            a.worst - b.worst ||
            a.mean - b.mean ||
            a.keep.code.localeCompare(b.keep.code),
    )) {
        const { keep, other, site, n, members, route, rate, saving, trips } = option;
        if (selected.has(keep) || selected.has(other)) continue;
        selected.add(keep);
        selected.add(other);
        removed.add(other.code);
        const score =
            Math.round(
                (100 *
                    members.reduce(
                        (v, s) => v + base.original.get(s.id).priority.score * s.students,
                        0,
                    )) /
                    n,
            ) / 100;
        Object.assign(keep, {
            site,
            n,
            members,
            local: n,
            score,
            level: scoreLevel(score),
            route,
            rate,
            perStudent: Math.round((rate.price * 1e6) / n),
            sources: [...new Set(members.map((s) => base.original.get(s.id)))],
            shared: { codes: [keep.code, other.code], saving, trips },
            nearest: km(site, keep.original),
            reviewNote:
                'Titik survei di tepi jalan. Wilayah dan tarif mengikuti titik asal terdekat. Periksa lahan dan waktu tempuh di lapangan.',
        });
        const service = services.get(keep.code);
        Object.assign(service, {
            host: site,
            chosen: members,
            n,
            size: sizeFor(n),
            max: Math.max(...members.map((s) => km(site, s))),
            link: { unit: keep.original, dist: km(site, keep.original) },
            priority: { ...service.priority, score, level: keep.level },
        });
        for (const s of members)
            model.allocations.set(s.id, { type: 'satellite', row: service, dist: km(site, s) });
        keep.original.codes = keep.original.codes.filter((k) => k !== other.code);
        review.removed.push(other.code);
    }
    model.selected = model.selected.filter((r) => !removed.has(r.code));
    return satellites.filter((r) => !removed.has(r.code));
}
