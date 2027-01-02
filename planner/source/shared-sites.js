// Seek a shared service area on a routable road, never treat it as a confirmed plot.
// Traversing the reversed graph from each school measures travel FROM each
// intersection/bend to that school, including one-way restrictions and last access.
function commonAccess(rows, supplier, c, limit, index, access, opt) {
    const members = rows.flatMap((r) => r.members),
        n = rows.reduce((v, r) => v + r.n, 0),
        extra = rows.reduce((v, r) => v + (r.original === supplier ? 0 : r.n), 0);
    if (extra > supplier.spare || (extra && supplier.proposed)) return;
    const cost = rows.reduce((v, r) => v + r.rate.price, 0);
    const known = rows.every((r) => r.rate.monthly != null);
    const monthly = rows.reduce((v, r) => v + (r.rate.monthly ?? 0), 0);
    const needsRoad = extra > 0 || rows.some((r) => r.route.mode === 'road');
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
    const local = bounds([rows[0].site], c.radius / 105);

    const candidates = new Map();
    for (const { points: v } of local) {
        for (let i = 0; i < v.length; i += 2) {
            const point = { lat: v[i + 1] / 1e5, lon: v[i] / 1e5, land: rows[0].site.land };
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
        if (!connected && needsRoad) continue;
        const minutes = paths.map((p) => p.times.get(point));
        const worst = Math.max(...minutes);
        const mean = minutes.reduce((total, m, i) => total + m * members[i].students, 0) / n;
        // Follow the nearest original site until the boundary is surveyed.
        const [keep, ...rest] = [...rows].sort((a, b) => km(point, a.site) - km(point, b.site));
        const site = {
            ...point,
            id: keep.site.id,
            kab: keep.site.kab,
            district: keep.site.district,
            name: [keep, ...rest].map((r) => r.site.name).join(' – '),
            shared: true,
        };
        const route = connected
            ? { mode: 'road', reason: 'Akses darat terhubung melalui jaringan jalan terpetakan' }
            : {
                  mode: 'check',
                  reason: rows.every((r) => r.route.reason === rows[0].route.reason)
                      ? rows[0].route.reason
                      : 'Akses pemasok ke titik bersama perlu diverifikasi',
              };
        const rate = siteRate(site, opt, n, route);
        const saving = cost - rate.price;
        if (
            saving <= 0 ||
            (known && (rate.monthly == null || rate.monthly > monthly)) ||
            (rows.some((r) => r.rate.monthly != null) && rate.monthly == null)
        )
            continue;
        if (
            best &&
            (best.saving > saving ||
                (best.saving === saving &&
                    (best.worst < worst || (best.worst === worst && best.mean <= mean))))
        )
            continue;
        best = { keep, rest, rows, supplier, extra, site, node, worst, mean, route, rate, saving };
    }
    if (!best) return;
    const trips = {};
    for (const { stop, previous, times } of paths) {
        const path = [];
        let road = 0;
        for (let key = best.node; key !== undefined; key = previous.get(key)) {
            const [y, x] = coords.get(key);
            if (path.length)
                road += km({ lat: y, lon: x }, { lat: path.at(-1)[1], lon: path.at(-1)[0] });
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

// Conflict components include both competing school groups and spare production.
// Reserve only existing spare capacity. Do not spend capacity that another move
// might release. The previous greedy same-supplier plan is always a feasible floor.
function chooseSharedSites(options) {
    const neighbors = new Map(),
        groups = [],
        seen = new Set();
    const keys = (o) => (o.extra ? [...o.rows, o.supplier] : o.rows);
    for (const o of options)
        for (const k of keys(o)) {
            if (!neighbors.has(k)) neighbors.set(k, []);
            neighbors.get(k).push(o);
        }
    for (const o of options) {
        if (seen.has(o)) continue;
        const group = [o];
        seen.add(o);
        for (const item of group)
            for (const k of keys(item))
                for (const other of neighbors.get(k))
                    if (!seen.has(other)) {
                        seen.add(other);
                        group.push(other);
                    }
        groups.push(group);
    }
    let previous = 0,
        paired = 0,
        bounded = 0;
    const selected = [];
    for (const group of groups) {
        group.sort(
            (a, b) =>
                b.saving - a.saving ||
                a.worst - b.worst ||
                a.mean - b.mean ||
                a.keep.code.localeCompare(b.keep.code),
        );
        const used = new Set(),
            reserved = new Map(),
            picks = [];
        let best = [],
            saving = 0,
            shifted = 0,
            travel = 0,
            steps = 0;
        for (const o of group) {
            if (o.extra || o.rows.length !== 2 || o.rows.some((r) => used.has(r))) continue;
            best.push(o);
            saving += o.saving;
            travel += o.worst;
            o.rows.forEach((r) => used.add(r));
        }
        previous += saving;
        paired += best.length;
        used.clear();
        const upper = Array(group.length + 1).fill(0);
        for (let i = group.length - 1; i >= 0; i--) upper[i] = upper[i + 1] + group[i].saving;
        function visit(i, value, move, time) {
            if (++steps > 50000 || value + upper[i] < saving) return;
            if (
                value > saving ||
                (value === saving && (move < shifted || (move === shifted && time < travel)))
            ) {
                best = picks.slice();
                saving = value;
                shifted = move;
                travel = time;
            }
            for (; i < group.length && value + upper[i] >= saving && steps <= 50000; i++) {
                const o = group[i],
                    load = reserved.get(o.supplier) || 0;
                if (load + o.extra > o.supplier.spare || o.rows.some((r) => used.has(r))) continue;
                reserved.set(o.supplier, load + o.extra);
                o.rows.forEach((r) => used.add(r));
                picks.push(o);
                visit(i + 1, value + o.saving, move + o.extra, time + o.worst);
                picks.pop();
                o.rows.forEach((r) => used.delete(r));
                reserved.set(o.supplier, load);
            }
        }
        visit(0, 0, 0, 0);
        if (steps > 50000) bounded++;
        selected.push(...best);
    }
    return { selected, previous, paired, bounded };
}

function shareSatellites(model, satellites, base, review, c, opt, index, access) {
    const eligible = satellites.filter(
        (r) =>
            !r.reviewNote &&
            !r.members.some((s) => s.statusPending || s.estimated || s.samePoint?.length),
    );
    const options = [],
        near = new Map();
    const diameter = 2 * Math.min(c.radius, (review.limit * remoteLimits.roadKmh) / 60);
    function consider(rows) {
        for (const u of new Set(rows.map((r) => r.original))) {
            const match = commonAccess(rows, u, c, review.limit, index, access, opt);
            if (match) options.push(match);
        }
    }
    for (const r of eligible) {
        const earlier = new Set();
        for (const [t, neighbors] of near) {
            if (
                r.site.land !== t.site.land ||
                r.n + t.n > SATELLITE_MAX ||
                Math.abs(r.site.lat - t.site.lat) > diameter / 105 ||
                km(r.site, t.site) > diameter
            )
                continue;
            if (r.members.some((s) => t.members.some((z) => km(s, z) > diameter))) continue;
            consider([t, r]);
            for (const a of neighbors)
                if (earlier.has(a) && a.n + t.n + r.n <= SATELLITE_MAX) consider([a, t, r]);
            earlier.add(t);
        }
        near.set(r, earlier);
    }
    const { selected, previous, paired, bounded } = chooseSharedSites(options);
    review.optimization = {
        candidates: options.length,
        bounded,
        previous,
        saving: selected.reduce((n, o) => n + o.saving, 0),
        original: satellites.length,
        previousCount: satellites.length - paired,
    };
    const removed = new Set(),
        services = new Map(model.selected.map((r) => [r.code, r]));
    for (const option of selected) {
        const { keep, rest, supplier, site, n, members, route, rate, saving, trips } = option;
        const origins = [keep, ...rest].map((r) => ({
            code: r.code,
            source: r.original.code,
            pupils: r.n,
            price: r.rate.price,
            lat: r.site.lat,
            lon: r.site.lon,
        }));
        for (const r of option.rows) {
            const u = r.original;
            u.n -= r.n;
            u.spare += r.n;
            u.codes = u.codes.filter((code) => code !== r.code);
        }
        supplier.n += n;
        supplier.spare -= n;
        supplier.codes.push(keep.code);
        for (const r of rest) {
            removed.add(r.code);
            review.removed.push(r.code);
        }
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
            original: supplier,
            shared: { codes: origins.map((o) => o.code), origins, saving, trips },
            nearest: km(site, supplier),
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
    }
    model.selected = model.selected.filter((r) => !removed.has(r.code));
    return satellites.filter((r) => !removed.has(r.code));
}
