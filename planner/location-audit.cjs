// Use the original geoBoundaries ADM2 rings and stable island keys. District and
// village consistency are checked independently against the HDX polygons.
const regions = require('./source/province.json').regions;
const mainland = new Map(
    Object.entries({
        timor: ['Kupang', 'Timor Tengah Selatan', 'Timor Tengah Utara', 'Belu', 'Malaka', 'Kota Kupang'],
        flores: [
            'Flores Timur',
            'Sikka',
            'Ende',
            'Ngada',
            'Manggarai',
            'Manggarai Barat',
            'Nagekeo',
            'Manggarai Timur',
        ],
        sumba: ['Sumba Timur', 'Sumba Barat', 'Sumba Tengah', 'Sumba Barat Daya'],
        alor: ['Alor'],
        lembata: ['Lembata'],
        rote: ['Rote Ndao'],
        sabu: ['Sabu Raijua'],
    }).flatMap(([island, names]) => names.map((n) => [n, island])),
);
const area = (r) => Math.abs(r.slice(1).reduce((a, [x, y], i) => a + x * r[i][1] - y * r[i][0], 0));
const shapes = new Map(
    regions.map(({ name, geom }) => {
        const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
        const land = mainland.get(name.replace(/^Kab\. /, ''));
        if (!land) throw Error('Wilayah tanpa kode pulau ' + name);
        return [
            name,
            polys
                .map(([ring]) => ({ ring, area: area(ring) }))
                .sort((a, b) => b.area - a.area)
                .map(({ ring }, i) => ({ ring, land: i ? name + '-' + i : land })),
        ];
    }),
);
function locate(kab, lat, lon, tolerance = 0.018) {
    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat >= -7 ||
        lat <= -11.5 ||
        lon <= 118 ||
        lon >= 126
    )
        return;
    let best = Infinity,
        island;
    for (const { ring, land } of shapes.get(kab) || []) {
        let inside = false;
        for (let i = 1; i < ring.length; i++) {
            const [x, y] = ring[i - 1],
                [b, c] = ring[i],
                dx = b - x,
                dy = c - y;
            if (y > lat !== c > lat && lon < ((lat - y) * dx) / dy + x) inside = !inside;
            const t = Math.max(
                0,
                Math.min(1, ((lon - x) * dx + (lat - y) * dy) / (dx * dx + dy * dy || 1)),
            );
            const d = (lon - x - t * dx) ** 2 + (lat - y - t * dy) ** 2;
            if (d < best) {
                best = d;
                island = land;
            }
        }
        if (inside) return land;
    }
    // Match the historical key near simplified coastlines only. This does
    // not certify a point outside the administrative mask.
    return best < tolerance ** 2 ? island : undefined;
}
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const normal = (s) =>
    key(s.replace(/^Kab\. /, ''))
        .replace('magependa', 'magepanda')
        .replace('buyasuri', 'buyasari')
        .replace('miomafo', 'miomaffo')
        .replace('kotaatambua', 'atambua')
        .replace('lamakmen', 'lamaknen')
        .replace('nanaetduabesi', 'nanaetdubesi')
        .replace('riungselatanwolomeze', 'wolomeze')
        .replace('wullawaijelu', 'wulawaijelu');
function applyChecks(source, rows) {
    const groups = new Map();
    const schools = source.map((raw) => {
        const s = { ...raw },
            p = rows[s.id];
        delete s.samePoint;
        if (p) {
            const district = p.kec?.replace(/^Kec\.\s*/i, '').trim();
            const land = locate(s.kab, p.lat, p.lon);
            if (
                p.status !== 'Aktif' ||
                p.indicator !== 'Aktif' ||
                p.level !== 'SD' ||
                p.province !== 'Prov. Nusa Tenggara Timur' ||
                s.kab !== p.kab ||
                !district ||
                !land
            )
                s.invalidLocation = 'Profil ODS atau koordinat sekolah perlu dikonfirmasi';
            else {
                s.odsVillage = p.village;
                s.statusPending = false;
                s.lat = p.lat;
                s.lon = p.lon;
                s.land = land;
                s.district = normal(district) === normal(raw.district) ? raw.district : district;
            }
        }
        const k = [s.lat, s.lon].join(',');
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(s);
        return s;
    });
    for (const group of groups.values())
        if (group.length > 1)
            for (const s of group) s.samePoint = group.filter((t) => t !== s).map((t) => t.id);
    return schools;
}
function locationIssue(s, boundaries) {
    if (s.invalidLocation) return s.invalidLocation;
    if (boundaries.big) {
        const current = locationIssue(s, boundaries.big);
        if (!current) return null;
        // A historical boundary alone is insufficient. Require the official
        // village to match a unique polygon and keep the same regency.
        const [label, ...rest] = boundaries.big.labels[s.id];
        const village = boundaries.uniqueVillage[s.id];
        if (
            label &&
            !rest.length &&
            normal(label.split(' / ')[0]) === normal(s.kab) &&
            s.odsVillage &&
            village &&
            key(village) &&
            key(s.odsVillage) === key(village) &&
            boundaries.labels[s.id].length === 1 &&
            normal(boundaries.labels[s.id][0].split(' / ')[0]) === normal(s.kab)
        )
            return null;
        return current;
    }
    const labels = boundaries.labels[s.id];
    if (labels.length === 1) {
        const [kab, kec] = labels[0].split(' / ');
        if (normal(kab) === normal(s.kab)) {
            const names = s.district.split(/[()]/).filter((t) => t.trim());
            if (names.some((n) => normal(kec) === normal(n)) || normal(kec) === normal(s.district))
                return null;
            const unique = boundaries.uniqueVillage?.[s.id];
            if (unique && s.odsVillage && key(unique) && key(unique) === key(s.odsVillage)) return null;
        }
    }
    return labels.length
        ? 'Titik di ' + labels.join(', ') + ' · periksa batas kecamatan'
        : 'Di luar poligon kecamatan · cek koordinat';
}
// A secondary last-mile link needs more precise evidence than the district alone.
function matchesVillage(s, boundaries) {
    const official = key(s.odsVillage || '');
    return (
        !!official &&
        [boundaries.big, boundaries].some((b) => {
            const labels = b?.labels?.[s.id] || [];
            return (
                labels.length === 1 &&
                normal(labels[0].split(' / ')[0]) === normal(s.kab) &&
                key(b.uniqueVillage?.[s.id] || '') === official
            );
        })
    );
}
module.exports = { locate, applyChecks, locationIssue, key, normal, matchesVillage };
