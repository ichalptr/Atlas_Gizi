const policy = require('./network-policy.json');

// Historic snapshots may contain the wider bounds accepted by the old editor.
function effectiveConfig(input = {}) {
    const config = { ...policy.defaults };
    for (const [key, max] of Object.entries(policy.max)) {
        if (input[key] != null) config[key] = Math.min(input[key], max);
    }
    if (policy.capacities.includes(input.centralCapacity)) config.centralCapacity = input.centralCapacity;
    return config;
}

function validateNetworkSettings({ config = {}, log, rates = [] }) {
    for (const [key, value] of Object.entries(config)) {
        const valid = key === 'centralCapacity'
            ? policy.capacities.includes(value)
            : Object.hasOwn(policy.max, key) && Number.isFinite(value) && value <= policy.max[key] &&
              (key === 'estimate' ? Number.isInteger(value) && value >= 1 : value >= 0.1);
        if (!valid) throw new RangeError('Parameter jaringan tidak didukung: ' + key);
    }
    for (const freight of [log, ...rates.map(r => r.log)]) {
        if (freight && (freight.mode !== 'auto' || freight.plusRoad !== false))
            throw new RangeError('Gunakan moda otomatis sesuai rute fisik.');
    }
}

module.exports = { policy, effectiveConfig, validateNetworkSettings };
