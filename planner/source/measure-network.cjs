// The ruler simulates a light car. The planner keeps its conservative freight restrictions.
// Keep bends as geometry; only shared vertices and way ends are graph nodes.
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');

function roadPolicy(roads, freight = false) {
    const engine = ['roads.js', 'remote.js']
        .map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8'))
        .join('\n');
    const { makeRoadIndex, remoteWay, remoteLimits, roadRestriction } = new Function(
        engine + ';return {makeRoadIndex,remoteWay,remoteLimits,roadRestriction}',
    )();
    const vehicleKg = 2000;
    const weightKg = (value) => (/^\d+(?:\.\d+)?$/.test(value) ? Math.floor(Number(value) * 1000) : 0);
    function drivable(way) {
        if (freight || way.tags.maxweight == null) return remoteWay(way);
        // Numeric maxweight is the gross weight in tonnes. Unknown units stay excluded.
        const { maxweight, ...other } = way.tags;
        return (
            weightKg(maxweight) >= vehicleKg && remoteWay({ ...way, restricted: roadRestriction(other) })
        );
    }
    return { index: makeRoadIndex(roads), drivable, remoteLimits, weightKg, vehicleKg };
}
module.exports = function buildMeasureNetwork(roads, freight = false) {
    const { index, drivable, remoteLimits, weightKg, vehicleKg } = roadPolicy(roads, freight);
    const ways = index.find(118, -12, 127, -7, drivable);
    const seen = new Set(),
        nodes = new Map();
    const key = (v, i) => v[i] * 1e7 + v[i + 1];
    function node(k) {
        if (!nodes.has(k)) nodes.set(k, nodes.size);
        return nodes.get(k);
    }
    let size = 6;
    for (const { points: v } of ways) {
        size += v.length;
        for (let i = 0; i < v.length; i += 2) {
            const k = key(v, i);
            if (!i || i === v.length - 2 || seen.has(k)) node(k);
            seen.add(k);
        }
    }
    seen.clear();
    // Each edge: from, to (bitwise complement for one-way), vertex count, weight limit (kg),
    // absolute starting coordinates followed by deltas in 1e-5 degrees.
    const out = new Int32Array(size + (6 * (size - 6)) / 2);
    out.set([
        0x4e545402,
        nodes.size,
        remoteLimits.roadKmh,
        remoteLimits.walkKmh,
        remoteLimits.accessM,
        vehicleKg,
    ]);
    let n = 6;
    for (const { points: v, tags } of ways) {
        const reverse = tags.oneway === '-1';
        const directed = reverse || ['yes', '1', 'true'].includes(tags.oneway);
        let start = 0;
        for (let i = 2; i < v.length; i += 2) {
            if (!nodes.has(key(v, i))) continue;
            const from = reverse ? i : start,
                to = reverse ? start : i;
            out[n++] = nodes.get(key(v, from));
            const dest = nodes.get(key(v, to));
            out[n++] = directed ? ~dest : dest;
            out[n++] = 1 + (i - start) / 2;
            out[n++] = weightKg(tags.maxweight);
            let x = 0,
                y = 0;
            for (let j = from; ; j += reverse ? -2 : 2) {
                out[n++] = v[j] - x;
                out[n++] = v[j + 1] - y;
                x = v[j];
                y = v[j + 1];
                if (j === to) break;
            }
            start = i;
        }
    }
    return gzipSync(Buffer.from(out.buffer, 0, n * 4));
};
module.exports.roadPolicy = roadPolicy;
