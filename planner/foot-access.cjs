// Only delivery destinations may use mapped foot links. A path is never a
// vehicle edge, a freight connection or evidence for siting a new kitchen.
const TinyQueue = require('tinyqueue').default;
const { roadPolicy } = require('./source/measure-network.cjs');
const { straightM } = require('../resources/js/measurement/route.ts');
const point = (v, k) => [v[k] / 1e5, v[k + 1] / 1e5];
const key = (v, k) => v[k] * 1e7 + v[k + 1];
function onFoot(w) {
    const t = w.tags;
    return (
        ['track', 'footway', 'path', 'pedestrian'].includes(w.kind) &&
        ['foot', 'access'].every((k) => !t[k] || ['yes', 'designated'].includes(t[k])) &&
        (!t.ford || t.ford === 'no') &&
        (!t.oneway || ['0', 'no', 'false'].includes(t.oneway)) &&
        !['mud', 'sand', 'water'].includes(t.surface) &&
        !['horrible', 'very_horrible', 'impassable'].includes(t.smoothness)
    );
}
function inspect(roads, schools) {
    const { index, drivable, remoteLimits } = roadPolicy(roads);
    const maxWalk = 2 * remoteLimits.accessM;
    const report = {},
        stops = [];
    for (const [i, s] of schools.entries()) {
        const road = index.nearest(s, 10000, drivable);
        if (road && road.dist <= remoteLimits.accessM) continue;
        const path = index.nearest(s, remoteLimits.accessM, onFoot);
        const audit = (report[i] = {
            road: road ? Math.ceil(road.dist) : null,
            path: path?.way.kind,
            offset: path ? Math.ceil(path.dist) : null,
            junctions: 0,
        });
        if (!path || !road || road.dist > maxWalk) continue;
        // Limit the search to within a walking budget. Ties between road
        // segments do not make a crossing: the vertex must be present on both.
        const d = maxWalk / 100000;
        const links = new Map(),
            drive = new Set();
        function add(a, b, m, id) {
            if (!links.has(a)) links.set(a, []);
            links.get(a).push({ b, m, id });
        }
        for (const w of index.find(
            s.lon - d,
            s.lat - d,
            s.lon + d,
            s.lat + d,
            (w) => onFoot(w) || drivable(w),
        )) {
            const v = w.points;
            if (drivable(w)) {
                for (let k = 0; k < v.length; k += 2) drive.add(key(v, k));
            } else
                for (let k = 2; k < v.length; k += 2) {
                    const a = key(v, k - 2),
                        b = key(v, k),
                        m = straightM(point(v, k - 2), point(v, k));
                    add(a, b, m, w.id);
                    add(b, a, m, w.id);
                }
        }
        const q = new TinyQueue([], (a, b) => a.m - b.m),
            best = new Map();
        const coordinates = (node) => {
            const x = Math.round(node / 1e7);
            return [x / 1e5, (node - x * 1e7) / 1e5];
        };
        function visit(node, m, ids, trail) {
            if (m > maxWalk || (best.get(node) ?? Infinity) <= m) return;
            best.set(node, m);
            q.push({ node, m, ids, trail: [...trail, coordinates(node)] });
        }
        const v = path.way.points;
        for (const k of [path.segment - 2, path.segment])
            visit(key(v, k), path.dist + straightM(point(v, k), [path.lon, path.lat]), [path.way.id], [[path.lon, path.lat]]);
        while (q.length) {
            const { node, m, ids, trail } = q.pop();
            if (m > best.get(node)) continue;
            if (drive.has(node)) {
                stops.push({
                    target: i,
                    land: s.land,
                    pos: coordinates(node),
                    trail,
                    meters: Math.ceil(m),
                    ways: ids,
                });
                audit.junctions++;
                continue;
            }
            for (const { b, m: step, id } of links.get(node) || [])
                visit(b, m + step, ids.at(-1) === id ? ids : [...ids, id], trail);
        }
    }
    return { report, stops, maxWalk };
}
module.exports = { inspect, onFoot };
