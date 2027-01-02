// node planner/prepare-boundaries.cjs <folder containing the NTT province extract>
// Village polygons from github.com/JfrAziz/indonesia-district (HDX-BPS-2020).
// Precompute the spatial join, retaining labels for review, never shifting a coordinate.
const fs = require('node:fs');
const path = require('node:path');
const { schools, signature } = require('./route-input.cjs')();
const { key } = require('./location-audit.cjs');
const directory = process.argv[2];
const cells = new Map();
const cell = (x, y) => Math.floor(x * 10) * 10000 + Math.floor(y * 10);
for (const [i, s] of schools.entries()) {
    const k = cell(s.lon, s.lat);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
}
function inside(ring, x, y) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = ring[i],
            [c, d] = ring[j];
        if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) hit = !hit;
    }
    return hit;
}
function overlay(entries) {
    const actual = schools.map(() => new Set());
    const villages = schools.map(() => new Map());
    const counts = new Map();
    for (const { properties: p, geometry: g } of entries) {
        if (!g) continue;
        const label = p.regency + ' / ' + p.district;
        const village = key(p.regency) + '/' + key(p.village || '');
        counts.set(village, (counts.get(village) || 0) + 1);
        for (const rings of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
            let w = 180,
                e = -180,
                s = 90,
                n = -90;
            for (const [x, y] of rings[0]) {
                w = Math.min(w, x);
                e = Math.max(e, x);
                s = Math.min(s, y);
                n = Math.max(n, y);
            }
            for (let x = Math.floor(w * 10); x <= e * 10; x++)
                for (let y = Math.floor(s * 10); y <= n * 10; y++) {
                    for (const i of cells.get(x * 10000 + y) || []) {
                        const { lon, lat } = schools[i];
                        if (lon < w || lon > e || lat < s || lat > n) continue;
                        if (
                            inside(rings[0], lon, lat) &&
                            !rings.slice(1).some((r) => inside(r, lon, lat))
                        ) {
                            actual[i].add(label);
                            villages[i].set(village, p.village);
                        }
                    }
                }
        }
    }
    const labels = Object.fromEntries(schools.map((s, i) => [s.id, [...actual[i]].sort()]));
    const uniqueVillage = {};
    for (const [i, places] of villages.entries()) {
        if (places.size !== 1 || !schools[i].odsVillage) continue;
        const [[k, name]] = places;
        if (counts.get(k) === 1 && name) uniqueVillage[schools[i].id] = name;
    }
    console.log(
        schools.length,
        actual.filter((x) => !x.size).length,
        actual.filter((x) => x.size > 1).length,
    );
    return { labels, uniqueVillage };
}
function read(file, code, total) {
    const entries = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8')).features;
    if (
        entries.length !== total ||
        new Set(entries.map((f) => f.properties[code])).size !== total ||
        entries.some((f) => !f.properties[code] || !f.geometry)
    )
        throw Error('Periksa kelengkapan dan versi poligon ' + file);
    return entries;
}
// Province, regency and district exports repeat the same village features.
const file = 'id53_nusa_tenggara_timur_district.geojson';
const hdx = overlay(read(file, 'village_code', 3323));
const source =
    'https://geoservices.big.go.id/rbi/rest/services/BATASWILAYAH/Administrasi_AR_KelDesa_10K/MapServer/0';
const big = overlay(
    read('big-ntt.geojson', 'KDEPUM', 3352).map(({ geometry, properties: p }) => ({
        geometry,
        properties: { regency: p.WADMKK, district: p.WADMKC, village: p.NAMOBJ },
    })),
);
fs.writeFileSync(
    __dirname + '/source/boundary-audit.json',
    JSON.stringify({ signature, file, ...hdx, big: { source, ...big } }),
);
