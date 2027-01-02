// Build local assets for the Blade workspace, with the same data and engine as generate.cjs.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const target = path.join(root, 'public/studies');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const src = (f) => read('planner/source/' + f);
const study = (f) => read('resources/studies/' + f);
const manifest = {};
fs.mkdirSync(target, { recursive: true });
function save(file, text) {
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 14);
    fs.writeFileSync(path.join(target, file), text);
    manifest[file] = '/studies/' + file + '?v=' + hash;
}
const data = JSON.parse(src('data.json'));
const { sample, network, verification } = require('./source/enrollment.cjs').currentData();
data.schools = sample;
data.verification = verification;
for (const s of sample) s.name = s.name.replace(/\s+/g, ' ').trim();
delete data.units;
data.network = network;
data.enrollmentUrl =
    'https://referensi.data.kemendikdasmen.go.id/residu/pesertadidik/wilayah/240114/3?bentuk=SD&jenjang=Dikdas';
for (const name of ['roads', 'relief', 'province']) data[name] = JSON.parse(src(name + '.json'));
save('measure-ntt.bin', require('./source/measure-network.cjs')(data.roads));
data.freightAccess = require('./source/freight-roads.cjs')(data.roads, network, sample);
save('network.js', 'const DB=' + JSON.stringify(data) + ';\n');
save('leaflet.js', study('vendor/leaflet.js'));
save('licenses.txt', study('vendor/licenses.txt'));
save('atlas.css', ['vendor/leaflet', 'base', 'carbon', 'plans'].map((f) => study(f + '.css')).join('\n'));
const engine = [
    'roads',
    'regional',
    'priority',
    'budget',
    'remote',
    'shared-sites',
    'central-review',
].map((f) => src(f + '.js'));
const panels = [
    'network',
    'boot',
    'remote-ui',
    'atlas',
    'road-ui',
    'priority-ui',
    'prov-ui',
    'regional-ui',
    'central-ui',
    'supply-ui',
    'logistics-ui',
    'budget-ui',
    'studio',
    'map-insights',
    'final-map',
    'navigation',
    'details',
    'plans',
];
const js = [
    'const atlasSiteCodes = ' + src('cluster-ids.json') + ';',
    ...engine,
    ...panels.map((f) => study(f + '.js')),
].join('\n;\n');
new (require('node:vm').Script)(js);
save('atlas.js', js);
fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest));
console.log(
    'Atlas · ' +
        (sample.length + network.schools.length) +
        ' SD · ' +
        network.units.length +
        ' SPPG · ' +
        panels.length +
        ' modules',
);
