// Drafts start with this plan only. Persist changes explicitly through Laravel.
const planStorage = (() => {
    const s = workspace.settings;
    const map = new Map();
    map.set('atlas-ntt-satellite-cost-millions-v1', String(s.sat));
    map.set('atlas-sppg-price-v1', String(s.hub));
    if (s.depot) map.set('atlas-hub-price-v1', String(s.depot));
    map.set('atlas-ntt-network-v1', JSON.stringify({ ...s.config, enrollmentVersion: 1 }));
    map.set('atlas-ntt-weights-v2', JSON.stringify(s.custom || weightPresets[s.profile]));
    map.set(
        'atlas-ntt-regional-costs-v1',
        JSON.stringify({
            log: automaticFreight(s.log || defaultFreight),
            rates: (s.rates || []).map(r => ({ ...r, log: automaticFreight(r.log) })),
        }),
    );
    return {
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
    };
})();
