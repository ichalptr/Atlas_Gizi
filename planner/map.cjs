const fs = require('node:fs'),
    path = require('node:path'),
    vt = require('vt-pbf');
const out = path.resolve(__dirname, '../public');
const { regions } = require('./source/province.json'),
    { labels } = require('./source/network.json');
fs.writeFileSync(
    path.join(out, 'ntt.webp'),
    Buffer.from(require('./source/relief.json').img.split(',')[1], 'base64'),
);
fs.writeFileSync(
    path.join(out, 'areas.geojson'),
    JSON.stringify({
        type: 'FeatureCollection',
        features: regions.map((r) => ({
            type: 'Feature',
            properties: { name: r.name },
            geometry: r.geom,
        })),
    }),
);
fs.writeFileSync(path.join(out, 'labels.json'), JSON.stringify(labels));
const { makeRoadIndex } = new Function(
    fs.readFileSync(path.join(__dirname, 'source/roads.js'), 'utf8') + ';return {makeRoadIndex}',
)();
const idx = makeRoadIndex(require('./source/roads.json'));
const lines = Array.from(
    idx.find(118, -12, 126, -7, () => true),
    (w) => {
        const coords = [];
        for (let i = 0; i < w.points.length; i += 2)
            coords.push([w.points[i] / 1e5, w.points[i + 1] / 1e5]);
        return {
            type: 'Feature',
            properties: { level: w.level },
            geometry: { type: 'LineString', coordinates: coords },
        };
    },
);
(async () => {
    const GeoJSONVT = (await import('geojson-vt')).default,
        tile = new GeoJSONVT(
            { type: 'FeatureCollection', features: lines },
            { maxZoom: 10, indexMaxZoom: 8, tolerance: 1.7 },
        );
    let count = 0;
    for (let z = 6; z <= 10; z++) {
        const size = 2 ** z,
            x = (lon) => Math.floor((size * (lon + 180)) / 360),
            y = (lat) =>
                Math.floor((size * (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI)) / 2);
        for (let i = x(118.8); i <= x(125.6); i++)
            for (let j = y(-7.5); j <= y(-11.25); j++) {
                const t = tile.getTile(z, i, j);
                if (!t?.features.length) continue;
                const dir = path.join(out, 'roads', String(z), String(i));
                fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(
                    path.join(dir, j + '.pbf'),
                    vt.fromGeojsonVt({ roads: t }, { version: 2 }),
                );
                count++;
            }
    }
    console.log(count + ' local vector tiles');
})();
