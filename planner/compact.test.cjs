// Independent enumeration on all 4-school directed networks, including
// one-way reachability. Host is always seated in its own kitchen.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const compact = require('./compact.cjs');
test('Small-area packing agrees with exhaustive assignment for all 4,096 directed graphs', () => {
    const ids = [0, 1, 2, 3],
        schools = [300, 300, 110, 290].map((students) => ({ students }));
    const single = ids.map((i) => ({ group: [i], hosts: [i], n: schools[i].students }));
    const patterns = [];
    for (let bits = 0; bits < 256; bits++) {
        const to = ids.map((i) => (bits >> (2 * i)) & 3);
        if (to.some((h) => to[h] !== h)) continue;
        const load = [0, 0, 0, 0];
        for (const i of ids) load[to[i]] += schools[i].students;
        if (load.some((n) => n > 600)) continue;
        patterns.push({ to, count: new Set(to).size });
    }
    for (let bits = 0; bits < 4096; bits++) {
        let k = 0;
        const routes = ids.map(
            (i) =>
                new Map(
                    ids
                        .filter((j) => i === j || bits & (1 << k++))
                        .map((j) => [j, { time: i === j ? 0 : 5 }]),
                ),
        );
        const can = (i, j) => routes[i].has(j);
        const expected = Math.min(
            ...patterns.filter((p) => p.to.every((h, j) => can(h, j))).map((p) => p.count),
        );
        const found = compact(single, schools, routes, can, 600, 6);
        assert.equal(found.length, expected, 'Graph ' + bits);
        assert.deepEqual(found.flatMap((g) => g.group).sort(), ids);
        for (const g of found) {
            assert.equal(
                g.n,
                g.group.reduce((a, i) => a + schools[i].students, 0),
            );
            assert.ok(
                g.n <= 600 &&
                    g.hosts.length > 0 &&
                    g.hosts.every((h) => g.group.includes(h) && g.group.every((j) => can(h, j))),
            );
        }
    }
});
