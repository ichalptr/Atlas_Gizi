const assert = require('node:assert/strict');
const { test } = require('node:test');
const { gunzipSync } = require('node:zlib');
const build = require('./source/measure-network.cjs');
const { RoadNetwork, straightM } = require('../resources/js/measurement/route.ts');

// A small OSM fixture near Kupang, in the same polyline format as roads.json.
function encode(n) {
    let z = (n << 1) ^ (n >> 31);
    let str = '';
    while (z >= 32) {
        str += String.fromCharCode(63 + (z & 31) + 32);
        z >>>= 5;
    }
    return str + String.fromCharCode(z + 63);
}
function graph(...routes) {
    const ways = routes.map(([points, tags = {}, kind = 'residential'], id) => {
        let x = 0,
            y = 0,
            line = '';
        for (const [lon, lat] of points) {
            const a = Math.round(lon * 1e5),
                b = Math.round(lat * 1e5);
            line += encode(a - x) + encode(b - y);
            x = a;
            y = b;
        }
        return [id, kind, line, tags];
    });
    const v = gunzipSync(build({ ways }));
    return new RoadNetwork(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));
}
const a = [123.5, -10],
    b = [123.51, -10],
    c = [123.51, -10.01],
    d = [123.5, -10.01];
const left = [123.502, -10],
    right = [123.508, -10];
function approx(x, y, tolerance = 0.01) {
    assert.ok(Math.abs(x - y) <= tolerance, x + ' differs from ' + y);
}
test('Planning matrix matches the ruler on one-way links, projections and missing access', () => {
    const network=graph([[a,b],{oneway:'yes'}],[[b,c,d,a]]);
    const points=[a,b,left,right,[right[0],-10.0004],c,[124,-10]].map(pos=>({pos}));
    const trips=new Map();
    network.matrix(points,5000,(i,j,road,access)=>trips.set(i+'-'+j,{road,access}));
    points.forEach((from,i)=>points.forEach((to,j)=>{
        if(i===j)return;
        const route=network.route(from.pos,to.pos).route;
        const stored=trips.get(i+'-'+j);
        if(!route||route.roadM>5000)return assert.equal(stored,undefined);
        approx(stored.road,route.roadM);
        approx(stored.access,route.accessM[0]+route.accessM[1]);
    }));
});
test('Measures a partial street and the two access legs separately', () => {
    const g = graph([[a, b]]);
    const r = g.route([left[0], -10.001], [right[0], -10.001]).route;
    approx(straightM([0, 0], [0, 1]), 111194.927);
    approx(r.roadM, straightM(left, right));
    for (const m of r.accessM) approx(m, 111.195);
    approx(r.minutes, (r.roadM * 0.06) / 20 + (222.39 * 0.06) / 4);
    assert.deepEqual(r.path, [left, right]);
    approx(g.route(right, left).route.roadM, r.roadM);
});
test('Routes on a directed street and respects reverse-only ways', () => {
    for (const [from, to, oneway] of [
        [a, b, 'yes'],
        [b, a, '-1'],
    ]) {
        const g = graph([[from, to], { oneway }]);
        assert.deepEqual(g.route(left, right).route.path, [left, right]);
        assert.equal(g.route(right, left).issue, 'disconnected');
    }
});
test('Uses a legal detour, shared junctions and intermediate bends in both directions', () => {
    const g = graph([[a, b], { oneway: 'yes' }], [[a, d, c, b]]);
    const result = g.route(right, left).route;
    assert.deepEqual(result.path, [right, b, c, d, a, left]);
    approx(
        result.roadM,
        result.path.slice(1).reduce((sum, x, i) => sum + straightM(result.path[i], x), 0),
        0.1,
    );
    const branch = graph([[a, b, c]], [[b, [123.53, -10]]]);
    assert.ok(branch.route(left, [123.53, -10]).route.path.some((p) => p[0] === b[0]));
    assert.ok(branch.route([123.53, -10], left).route.roadM > 3000);
});
test('Avoids restricted shortcuts and does not cap long drives at 30 minutes', () => {
    const g = graph([[a, c], { access: 'private' }], [[a, b, c]], [[c, [123.76, -10.01]]]);
    assert.ok(g.route(a, c).route.roadM > 2150);
    assert.ok(g.route(a, [123.76, -10.01]).route.minutes > 60);
});
test('Returns no invented crossing or path outside the access threshold', () => {
    const g = graph([[a, b]], [[c, d]], [[b, c], {}, 'footway']);
    assert.equal(g.route(left, d).issue, 'disconnected');
    assert.deepEqual(g.route(left, [123.5, -10.004]), { issue: 'access', missing: 'B', limit: 250 });
    const bridge = graph([[a, c]], [[b, d]]);
    assert.equal(bridge.route(a, b).issue, 'disconnected');
});
test('Light-car routes use a weight-limited bridge without bypassing other restrictions', () => {
    const bridge = (tags) => graph([[a, b], { bridge: 'yes', ...tags }], [[a, d, c, b]]);
    const r = bridge({ maxweight: '8' }).route(left, right).route;
    assert.equal(r.limitKg, 8000);
    assert.equal(r.vehicleKg, 2000);
    approx(r.roadM, straightM(left, right));
    for (const tags of [
        { maxweight: '1.5' },
        { maxweight: 'unknown' },
        { maxweight: '8', access: 'no' },
        { maxweight: '8', motorcar: 'no' },
        { maxweight: '8', maxwidth: '1.5' },
    ]) {
        assert.ok(bridge(tags).route(a, b).route.roadM > 3000);
    }
});
