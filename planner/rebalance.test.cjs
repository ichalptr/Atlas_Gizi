const test = require('node:test');
const assert = require('node:assert/strict');
const rebalance = require('./rebalance.cjs');
function scenario({ last = 500, monthly = 0, waiting = false } = {}) {
    const schools = [100, 100, 500, last, 50].map((students) => ({ students }));
    const routes = [[], [], [0, 2, 4], [1, 3]].map((a) => new Map(a.map((i) => [i, { time: 5 }])));
    const left = [0, 0, 0, 0, 2000 - 700 - last];
    const sites = [[0, 1], [2], [3]].map((group) => ({
        host: group[0],
        u: 4,
        n: group.reduce((a, i) => a + schools[i].students, 0),
        group,
        price: 900,
        monthly: 0,
    }));
    const result = rebalance({
        centers: [],
        satellites: sites,
        pending: waiting ? [4] : [],
        left,
        schools,
        routes,
        can: (h, i) => routes[h].has(i),
        satKm: 6,
        directKm: 6,
        maxSat: 600,
        rates: (_, n) => ({ price: 900, monthly: n === 600 ? monthly : 0 }),
        months: 60,
    });
    return { ...result, left };
}
test('Remove a satellite by moving different schools to two neighbours sharing one supplier', () => {
    const { satellites, left, saved } = scenario();
    assert.deepEqual(
        satellites.map((s) => s.n),
        [600, 600],
    );
    assert.deepEqual(
        satellites.map((s) => s.group),
        [
            [2, 0],
            [3, 1],
        ],
    );
    assert.equal(left[4], 800);
    assert.equal(saved, 900e6);
});
test('Rollback all transfers when one school does not fit or transport outweighs the savings', () => {
    for (const opts of [{ last: 501 }, { monthly: 10000000 }]) {
        const { satellites, left, saved } = scenario(opts);
        assert.deepEqual(
            satellites.map((s) => s.group),
            [[0, 1], [2], [3]],
        );
        assert.equal(left[4], 2000 - 700 - (opts.last || 500));
        assert.equal(saved, 0);
    }
});
test('Cover an unassigned school before trying to close its reachable site', () => {
    const { satellites, left, pending } = scenario({ waiting: true });
    assert.equal(satellites.length, 3);
    assert.equal(left[4], 750);
    assert.deepEqual(pending, []);
});
