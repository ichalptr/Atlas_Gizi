// Try replacing a whole satellite with multiple existing stops. Evaluate
// tentative moves together, including production behind sibling satellites.
module.exports = function rebalance({
    centers,
    satellites,
    pending,
    left,
    schools,
    routes,
    can,
    satKm,
    directKm,
    maxSat,
    rates,
    months,
}) {
    const sites = new Set([...centers, ...satellites]);
    const index = new Map();
    for (const site of sites) {
        const radius = site.u == null ? directKm : satKm;
        for (const j of routes[site.host].keys()) {
            if (!can(site.host, j, radius)) continue;
            if (!index.has(j)) index.set(j, []);
            index.get(j).push(site);
        }
    }
    const supplier = (s) => s.u ?? s.host;
    function options(i, exclude) {
        const n = schools[i].students;
        return (index.get(i) || [])
            .filter(
                (s) =>
                    s !== exclude &&
                    sites.has(s) &&
                    left[supplier(s)] >= n &&
                    (s.u == null || s.n + n <= maxSat),
            )
            .sort(
                (a, b) =>
                    Number(a.u != null) - Number(b.u != null) ||
                    routes[a.host].get(i).time - routes[b.host].get(i).time ||
                    a.host - b.host,
            );
    }
    // Check uncovered schools first. Never split a school's pupils.
    function add(s, ids) {
        const n = ids.reduce((sum, i) => sum + schools[i].students, 0);
        s.group.push(...ids);
        left[supplier(s)] -= n;
        if (s.u != null) {
            s.n += n;
            Object.assign(s, rates(s.host, s.n, s.water));
        }
    }
    const waiting = new Set(pending);
    function fill() {
        const order = [...waiting]
            .map((i) => ({ i, choices: options(i).length }))
            .sort((a, b) => a.choices - b.choices || schools[b.i].students - schools[a.i].students);
        for (const { i } of order) {
            const [site] = options(i);
            if (site) {
                add(site, [i]);
                waiting.delete(i);
            }
        }
    }
    fill();
    let retired = 0,
        saved = 0;
    for (const from of [...satellites].sort((a, b) => a.n - b.n || a.host - b.host)) {
        left[from.u] += from.n;
        const jobs = from.group
            .map((i) => ({ i, choices: options(i, from) }))
            .sort(
                (a, b) =>
                    a.choices.length - b.choices.length || schools[b.i].students - schools[a.i].students,
            );
        const loads = new Map(),
            moves = new Map();
        const budget = from.price * 1e6 + from.monthly * months;
        let steps = 0,
            saving = 0;
        function attempt(k) {
            if (++steps > 2048) return false;
            if (k === jobs.length) {
                let delta = 0;
                for (const [s, n] of loads)
                    if (s.u != null)
                        delta += (rates(s.host, s.n + n, s.water).monthly - s.monthly) * months;
                saving = budget - delta;
                return saving > 0;
            }
            const { i, choices } = jobs[k],
                n = schools[i].students;
            for (const s of choices) {
                const u = supplier(s),
                    prior = loads.get(s) || 0;
                if (left[u] < n || (s.u != null && s.n + prior + n > maxSat)) continue;
                left[u] -= n;
                loads.set(s, prior + n);
                if (!moves.has(s)) moves.set(s, []);
                moves.get(s).push(i);
                const ok = attempt(k + 1);
                left[u] += n;
                if (ok) return true;
                moves.get(s).pop();
                loads.set(s, prior);
            }
            return false;
        }
        if (!attempt(0)) {
            left[from.u] -= from.n;
            continue;
        }
        sites.delete(from);
        for (const [s, ids] of moves) if (ids.length) add(s, ids);
        retired++;
        saved += saving;
    }
    fill();
    return { satellites: satellites.filter((s) => sites.has(s)), pending: [...waiting], retired, saved };
};
