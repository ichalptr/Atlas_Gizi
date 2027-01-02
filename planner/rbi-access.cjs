// RBI is supplementary pedestrian evidence. Never insert its lines into the motor network.
const { straightM } = require('../resources/js/measurement/route.ts');
const TinyQueue = require('tinyqueue').default;
const source = 'https://geoservices.big.go.id/rbi/rest/services/BASEMAP/Rupabumi_Indonesia/MapServer/547';
const usable = new Set(['Jalan Setapak', 'Jalan Lain', 'Jalan Lokal', 'Jalan Kolektor']);

function obstacles(w) {
    const t = w.tags;
    return (
        w.level >= 6 ||
        ['access', 'foot'].some((k) => ['no', 'private'].includes(t[k])) ||
        (t.ford && t.ford !== 'no') ||
        ['water', 'sand', 'mud'].includes(t.surface) ||
        ['horrible', 'very_horrible', 'impassable'].includes(t.smoothness)
    );
}

function inspectRbi(school, paths, { index, drivable, remoteLimits }) {
    const limit = remoteLimits.accessM,
        max = 2 * limit;
    const origin = [school.lon, school.lat];
    const nodes = new Map();
    const point = ([lon, lat]) => ({ lon, lat });
    function clear(a, b) {
        const n = Math.max(1, Math.ceil(straightM(a, b) / 5));
        for (let i = 0; i <= n; i++) {
            const p = a.map((x, k) => x + ((b[k] - x) * i) / n);
            if (index.nearest(point(p), 4, obstacles)) return false;
        }
        return true;
    }
    function node(p) {
        if (straightM(origin, p) > max) return;
        const key = p.join(',');
        if (!nodes.has(key)) nodes.set(key, { p, edges: [], end: false });
        return nodes.get(key);
    }
    for (const { attributes, geometry } of paths) {
        if (!usable.has(attributes.REMARK)) continue;
        for (const line of geometry.paths) {
            let prev;
            for (const [i, p] of line.entries()) {
                const next = node(p);
                if (next && (!i || i === line.length - 1)) next.end = true;
                if (next && prev && next !== prev) {
                    const m = straightM(prev.p, p),
                        id = 'BIG:' + attributes.OBJECTID;
                    prev.edges.push({ to: next, m, id });
                    next.edges.push({ to: prev, m, id });
                }
                prev = next;
            }
        }
    }
    const q = new TinyQueue([], (a, b) => a.m - b.m);
    const best = new Map(),
        stops = [];
    function visit(at, m, ways, line) {
        if (m > max || m >= (best.get(at) ?? Infinity)) return;
        best.set(at, m);
        q.push({ at, m, ways, line });
    }
    for (const at of nodes.values()) {
        const gap = straightM(origin, at.p);
        if (gap <= limit && clear(origin, at.p)) visit(at, gap, [], [at.p]);
    }
    while (q.length) {
        const { at, m, ways, line } = q.pop();
        if (m > best.get(at)) continue;
        // Require an actual endpoint or a mapped junction, never a mere crossing.
        if (ways.length && (at.end || at.edges.length >= 3)) {
            const road = index.nearest(point(at.p), 5, drivable);
            if (road && m + road.dist <= max && clear(at.p, [road.lon, road.lat])) {
                stops.push({
                    pos: [road.lon, road.lat],
                    meters: Math.ceil(m + road.dist),
                    ways,
                    line,
                    osm: road.way.id,
                });
            }
        }
        for (const { to, m: step, id } of at.edges) {
            if (m + step > max || m + step >= (best.get(to) ?? Infinity) || !clear(at.p, to.p)) continue;
            visit(to, m + step, ways.at(-1) === id ? ways : [...ways, id], [...line, to.p]);
        }
    }
    return stops;
}
module.exports = { inspectRbi, source };

if (require.main === module) {
    const fs = require('node:fs'),
        path = require('node:path');
    const dir = process.argv[2];
    const { schools, signature } = require('./route-input.cjs')();
    const roads = require('./source/roads.json');
    const policy = require('./source/measure-network.cjs').roadPolicy(roads);
    const batch = new Map(),
        stops = {};
    for (const file of fs
        .readdirSync(dir)
        .filter((f) => /^big-road-\d+\.json$/.test(f))
        .sort()) {
        const data = JSON.parse(fs.readFileSync(path.join(dir, file)));
        for (const id of data.ids) batch.set(id, data.features);
    }
    if (!batch.size) throw Error('Data ruas BIG belum ada');
    const lim = policy.remoteLimits.accessM;
    for (const s of schools) {
        if (!batch.has(s.id)) continue;
        const r = policy.index.nearest(s, 2 * lim, policy.drivable);
        if (!r || r.dist <= lim) continue;
        const options = inspectRbi(s, batch.get(s.id), policy);
        if (options.length) stops[s.id] = options;
    }
    fs.writeFileSync(
        __dirname + '/source/rbi-access.json',
        JSON.stringify({ signature, source, osm: roads.timestamp, stops }),
    );
    console.log('BIG', batch.size, 'SD,', Object.keys(stops).length, 'dengan sambungan awal');
}
