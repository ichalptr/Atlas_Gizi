// Solve small independent areas exactly for number of sites, then travel
// minutes. The network solver still compares suppliers and full cost.
module.exports = function compact(groups, schools, routes, can, limit, radius) {
    const owner = new Map(groups.flatMap((g) => g.group.map((i) => [i, g])));
    const neighbours = new Map([...owner.keys()].map((i) => [i, new Set()]));
    const n = (i) => schools[i].students;
    for (const [i, adj] of neighbours) {
        for (const j of routes[i].keys()) {
            if (i === j || !owner.has(j) || n(i) + n(j) > limit || !can(i, j, radius)) continue;
            adj.add(j);
            neighbours.get(j).add(i);
        }
    }
    const seen = new Set(),
        removed = new Set(),
        insert = [];
    for (const start of neighbours.keys()) {
        if (seen.has(start)) continue;
        const component = [start];
        seen.add(start);
        for (const i of component)
            for (const j of neighbours.get(i)) {
                if (!seen.has(j)) {
                    component.push(j);
                    seen.add(j);
                }
            }
        const prior = new Set(component.map((i) => owner.get(i)));
        if (
            component.length > 11 ||
            Math.ceil(component.reduce((a, i) => a + n(i), 0) / limit) >= prior.size
        )
            continue;
        const count = 1 << component.length,
            options = Array.from({ length: component.length }, () => []);
        for (let mask = 1; mask < count; mask++) {
            const group = component.filter((_, k) => mask & (1 << k));
            const portions = group.reduce((a, i) => a + n(i), 0);
            if (portions > limit) continue;
            const hosts = group.filter((i) => group.every((j) => can(i, j, radius)));
            if (!hosts.length) continue;
            const time = (i) => group.reduce((a, j) => a + routes[i].get(j).time, 0);
            hosts.sort((a, b) => time(a) - time(b) || a - b);
            const first = 31 - Math.clz32(mask & -mask);
            options[first].push({ mask, travel: time(hosts[0]), site: { group, n: portions, hosts } });
        }
        const memo = new Map([[0, { travel: 0, sites: [] }]]);
        function partition(mask) {
            if (memo.has(mask)) return memo.get(mask);
            let best;
            for (const item of options[31 - Math.clz32(mask & -mask)]) {
                if ((mask & item.mask) !== item.mask) continue;
                const tail = partition(mask ^ item.mask);
                const travel = item.travel + tail.travel;
                if (
                    !best ||
                    tail.sites.length + 1 < best.sites.length ||
                    (tail.sites.length + 1 === best.sites.length && travel < best.travel)
                )
                    best = { travel, sites: [item.site, ...tail.sites] };
            }
            memo.set(mask, best);
            return best;
        }
        const { sites } = partition(count - 1);
        if (sites.length >= prior.size) continue;
        for (const g of prior) removed.add(g);
        insert.push(...sites);
    }
    return insert.length ? groups.filter((g) => !removed.has(g)).concat(insert) : groups;
};
