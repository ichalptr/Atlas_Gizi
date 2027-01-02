const assert = require('node:assert/strict');
const { test } = require('node:test');
const { inspect } = require('./foot-access.cjs');
function encode(n) {
    let z = (n << 1) ^ (n >> 31),
        str = '';
    while (z >= 32) {
        str += String.fromCharCode(63 + (z & 31) + 32);
        z >>>= 5;
    }
    return str + String.fromCharCode(z + 63);
}
const way = (id, kind, coords, tags = {}) => {
    let x = 0,
        y = 0,
        line = '';
    for (const [u, v] of coords) {
        line += encode(u - x) + encode(v - y);
        x = u;
        y = v;
    }
    return [id, kind, line, tags];
};
const junction = [12350000, -1000000],
    end = [12350000, -1000320];
const school = { lat: -10.0032, lon: 123.5, land: 'timor' };
const road = way(1, 'residential', [[12349800, -1000000], junction, [12350200, -1000000]]);
function inspectTrack(tags, points = [junction, end]) {
    return inspect({ ways: [road, way(2, 'track', points, tags)] }, [school]);
}
test('An unpaved track may connect a destination on foot, never by a fabricated crossing', () => {
    const { stops, report } = inspectTrack({ surface: 'unpaved' });
    assert.equal(stops.length, 1);
    assert.equal(report[0].road, 356);
    assert.deepEqual(stops[0].pos, [123.5, -10]);
    assert.equal(stops[0].meters, 356);
    assert.equal(inspectTrack({}, [[12350000, -999990], end]).stops.length, 0);
    assert.equal(inspectTrack({}, [junction, [12350250, -1000200], end]).stops.length, 0);
});
test('No walking through restrictions, fords, impassable segments or unsafe surfaces', () => {
    for (const tags of [
        { access: 'private' },
        { foot: 'no' },
        { ford: 'yes' },
        { smoothness: 'impassable' },
        { surface: 'mud' },
    ])
        assert.equal(inspectTrack(tags).stops.length, 0);
});
test('RBI: require a real endpoint, include both gaps and reject a stream or an unsupported feature', () => {
    const { inspectRbi } = require('./rbi-access.cjs');
    const { roadPolicy } = require('./source/measure-network.cjs');
    const paths = (coords, kind = 'Jalan Setapak') => [
        { attributes: { OBJECTID: 47, REMARK: kind }, geometry: { paths: [coords] } },
    ];
    const coords = [
        [123.5, -10.0028],
        [123.5, -10.00002],
    ];
    const plain = roadPolicy({ ways: [road] });
    const [hit] = inspectRbi(school, paths(coords), plain);
    assert.equal(hit.meters, 356);
    assert.equal(hit.osm, 1);
    assert.deepEqual(hit.ways, ['BIG:47']);
    assert.deepEqual(inspectRbi(school, paths(coords, 'Jalan Layang'), plain), []);
    assert.deepEqual(inspectRbi(school, paths([...coords, [123.5, -9.999]]), plain), []);
    const stream = way(9, 'stream', [
        [12349950, -1000150],
        [12350050, -1000150],
    ]);
    assert.deepEqual(inspectRbi(school, paths(coords), roadPolicy({ ways: [road, stream] })), []);
    assert.deepEqual(
        inspectRbi(
            school,
            paths([
                [123.5, -10.0028],
                [123.5, -10.00008],
            ]),
            plain,
        ),
        [],
    );
});
