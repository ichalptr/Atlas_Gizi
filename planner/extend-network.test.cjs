const { test } = require('node:test');
const assert = require('node:assert/strict');
const extend = require('./extend-network.cjs');

function setup() {
    const sites = [{ host: 1, group: [1], u: 3, n: 400, monthly: 2e6, meters: 8000 }];
    const direct = new Map();
    const waiting = new Map([[0, { buildable: false }]]);
    const routes = Array.from({ length: 5 }, () => new Map());
    routes[3].set(0, { time: 19 });
    return {
        sites,
        waiting,
        direct,
        existing: [3, 4],
        left: [2000, 2000, 2000, 50, 400],
        schools: [{ students: 150 }, { students: 400 }, { students: 230 }],
        routes,
        can: (i, j) => routes[i].has(j),
        directKm: 6,
        satKm: 6,
        maxSat: 600,
        rates: () => ({ price: 900, monthly: 2e6 }),
        months: 60,
        hub: 2400,
        allowSea: false,
        legs: (i, j) => (i === 4 && j === 1 ? { meters: 7500, water: false } : undefined),
    };
}
test('Only transfer a whole satellite when its replacement supplier has room', () => {
    const a = setup();
    extend(a);
    assert.equal(a.direct.get(0), 3);
    assert.equal(a.sites[0].u, 4);
    assert.deepEqual(a.left.slice(3), [300, 0]);
    const b = setup();
    b.left[4]--;
    extend(b);
    assert.equal(b.direct.size, 0);
    assert.equal(b.sites[0].u, 3);
    assert.equal(b.waiting.size, 1);
    assert.deepEqual(b.left.slice(3), [50, 399]);
});
test('A pedestrian-only school cannot host a kitchen, even when a freight leg is offered', () => {
    const a = setup();
    a.routes[3].clear();
    a.legs = () => ({ meters: 3000, water: false });
    extend(a);
    assert.equal(a.waiting.size, 1);
    assert.equal(a.sites.length, 1);
});
test('For the same coverage prefer a supplied satellite over an unnecessary central kitchen', () => {
    const a = setup();
    a.routes[3].clear();
    a.routes[0].set(2, { time: 11 });
    a.waiting.set(0, { buildable: true });
    a.waiting.set(2, { buildable: false });
    a.legs = (i, j) =>
        (i === 4 && j === 0) || (i === 0 && j === 1) ? { meters: 5000, water: false } : undefined;
    const trials = extend(a);
    assert.equal(trials.length, 0);
    assert.equal(a.waiting.size, 0);
    assert.equal(a.sites.length, 2);
    assert.equal(a.sites[1].u, 4);
    assert.deepEqual(a.sites[1].group, [0, 2]);
    assert.equal(a.left[4], 20);
});
