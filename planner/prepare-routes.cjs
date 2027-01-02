// Run on changes to source coordinates or OSM. Re-use paths for different rates/allocations.
const fs = require('node:fs');
const { gzipSync, gunzipSync } = require('node:zlib');
const { RoadNetwork } = require('../resources/js/measurement/route.ts');
const { points, schools, signature } = require('./route-input.cjs')();
const build = require('./source/measure-network.cjs');
const roads = require('./source/roads.json');
const output = { signature };
const trails = require('./foot-access.cjs').inspect(roads, schools);
const rbi = require('./source/rbi-access.json');
if (rbi.signature !== signature || rbi.osm !== roads.timestamp)
    throw Error('Perbarui sambungan BIG dengan rbi-access.cjs');
for (const [target, s] of schools.entries()) {
    for (const stop of rbi.stops[s.id] || []) {
        if (!trails.report[target]) throw Error('Periksa akses sekolah ' + s.id);
        trails.stops.push({ ...stop, target, land: s.land });
        trails.report[target].junctions++;
    }
}
output.roadAudit = trails.report;
output.foot = [];
output.maxWalk = trails.maxWalk;
for (const freight of [false, true]) {
    const bytes = gunzipSync(build(roads, freight));
    const network = new RoadNetwork(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    const rows = points.map(() => []);
    const locations = points.map((p) => ({ pos: [p.lon, p.lat] }));
    if (!freight) for (const { pos } of trails.stops) locations.push({ pos, limit: 0.1 });
    const access = network
        .matrix(locations, freight ? 60000 : 10000, (i, j, m, a) => {
            if (i >= points.length) return;
            if (j >= points.length) {
                const t = trails.stops[j - points.length];
                const walk = Math.ceil(a) + t.meters;
                if (walk <= trails.maxWalk && points[i].land === t.land)
                    output.foot.push({
                        i,
                        j: t.target,
                        road: Math.ceil(m),
                        walk,
                        ways: t.ways,
                        footLine: t.line,
                        footTrail: t.trail,
                        roadId: t.osm,
                        junction: t.pos,
                    });
                return;
            }
            if (points[i].land !== points[j].land) return;
            if (freight) rows[i].push(j, Math.ceil(m + a));
            else if (j < schools.length) rows[i].push(j, Math.ceil(m), Math.ceil(a));
        })
        .slice(0, points.length);
    if (!freight) output.foot = output.foot.filter((l) => access[l.j] == null);
    if (!freight)
        Object.assign(output, {
            food: rows,
            access,
            drive: network.driveKmh,
            walk: network.walkKmh,
            limit: network.limit,
        });
    else {
        // Store the two land legs of the ferry corridor separately. The crossing itself
        // is only a link between port references, not navigational geometry.
        const portRoutes = {};
        const bolok = points.length - 2,
            hansisi = bolok + 1;
        const xy = (i) => [points[i].lon, points[i].lat];
        function keep(a, b, id, expected) {
            const { route } = network.route(xy(a), xy(b));
            if (!route || Math.ceil(route.roadM + route.accessM[0] + route.accessM[1]) !== expected)
                throw Error('Rute pelabuhan berbeda dari matriks untuk ' + id);
            portRoutes[id] = route.path.reverse();
        }
        for (let i = schools.length; i < bolok; i++) {
            for (let n = 0; n < rows[i].length; n += 2)
                if (rows[i][n] === bolok) keep(i, bolok, i, rows[i][n + 1]);
        }
        for (let n = 0; n < rows[hansisi].length; n += 2) {
            const j = rows[hansisi][n];
            if (j < schools.length) keep(hansisi, j, j, rows[hansisi][n + 1]);
        }
        Object.assign(output, { cargo: rows, truckAccess: access, portRoutes });
    }
    console.log({
        freight,
        limit: network.limit,
        missing: access.filter((x) => x == null).length,
        ports: access.slice(-2),
    });
}
const file = __dirname + '/source/ntt-routes.bin';
if (process.argv.includes('--verify-geometry')) {
    const withoutTrail = (data) => JSON.stringify(data, (key, v) => key === 'footTrail' ? undefined : v);
    const previous = JSON.parse(gunzipSync(fs.readFileSync(file)));
    if (withoutTrail(previous) !== withoutTrail(output)) throw Error('Data rute berubah di luar geometri jalur kaki');
}
fs.writeFileSync(file + '.tmp', gzipSync(JSON.stringify(output)));
fs.renameSync(file + '.tmp', file);
