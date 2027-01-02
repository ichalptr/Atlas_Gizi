const fs = require('node:fs');
const path = require('node:path');
const source = (name) => fs.readFileSync(path.join(__dirname, 'source', name), 'utf8');
const engine = ['roads', 'regional', 'priority', 'budget', 'remote', 'shared-sites', 'central-review']
    .map((name) => source(name + '.js'))
    .join('\n');
const api = new Function(
    'atlasSiteCodes',
    'function shortUnit(u){return u.name}\n' +
        engine +
        '\nreturn {regionalData,regionDefaults,existingSPPG,km,weightPresets,priorityBase,rankPriorities,rankNetwork,siteRate,shippingCost,defaultFreight,modeName}',
)(require('./source/cluster-ids.json'));
module.exports = (settings = {}) => {
    const { sample, network, verification } = require('./source/enrollment.cjs').currentData();
    const schools = network.schools.concat(
        sample.map((s) => ({
            ...s,
            name: s.name.replace(/\s+/g, ' ').trim(),
            kab: 'Kab. Kupang',
            land: 'timor',
        })),
    );
    const config = require('./network-settings.cjs').effectiveConfig(settings.config);
    const checks = require('./source/location-checks.json');
    const updated = require('./location-audit.cjs').applyChecks(schools, checks.rows);
    const d = api.regionalData({ schools: updated, units: network.units }, config);
    const units = api.existingSPPG(d.units, config);
    const ports = [
        { id: 'Bolok', lat: -10.21991, lon: 123.51931, land: 'timor' },
        {
            id: 'Hansisi',
            lat: -10.18216,
            lon: 123.49792,
            land: 'Kab. Kupang-1',
        },
    ];
    const points = [...d.schools, ...units, ...ports];
    const signature = require('node:crypto')
        .createHash('sha256')
        .update(
            JSON.stringify(
                points.map((p) => [
                    p.id,
                    p.kab,
                    p.district || p.kec,
                    p.lon,
                    p.lat,
                    p.land,
                    p.odsVillage,
                ]),
            ),
        )
        .digest('hex');
    return {
        ...api,
        config,
        schools: d.schools,
        units,
        ports,
        points,
        verification,
        signature,
    };
};
