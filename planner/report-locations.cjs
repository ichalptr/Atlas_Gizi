// Compare the exact original review queue with a recomputed plan. No student-level records.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
    path = require('node:path');
const checks = require('./source/location-checks.json');
const audit = require('./source/boundary-audit.json');
const { locationIssue } = require('./location-audit.cjs');
const { schools } = require('./route-input.cjs')();
const output = path.resolve(process.argv[2]);
const before = require('../storage/app/private/school-check/' + checks.date + '/before.json');
const d = JSON.parse(
    fs.readFileSync(process.argv[3] || path.resolve(__dirname, '../storage/app/default.json')),
);
const byId = (a) => new Map(a.map((s) => [s.id, s]));
const old = byId(before.schools),
    now = byId(d.schools),
    ref = byId(schools);
assert.deepEqual(before.settings, d.settings);
assert.deepEqual([...old.keys()].sort(), [...now.keys()].sort());
assert.equal(now.size, d.schools.length);
assert.deepEqual(
    before.schools
        .filter((s) => s.status === 'check')
        .map((s) => s.id)
        .sort(),
    checks.checked,
);
for (const [id, s] of now) {
    assert.equal(old.get(id).students, s.students);
    if (s.service) assert.ok(!locationIssue(ref.get(id), audit));
}
const sites = new Map(d.list.map((s) => [s.code, s]));
const type = (s) =>
    !s.service
        ? 'Tertunda'
        : s.status === 'direct'
          ? 'SPPG eksisting'
          : sites.get(s.service).type === 'sat'
            ? 'Satelit'
            : 'SPPG baru';
const sum = (rows, f) => rows.reduce((a, b) => a + f(b), 0);
const count = (rows) => [rows.length, sum(rows, (s) => s.students)];
const csv = (name, rows) => {
    const escape = (x) =>
        typeof x === 'number' ? x : '"' + String(x ?? '').replaceAll('"', '""') + '"';
    assert.ok(rows.every((r) => r.length === rows[0].length));
    fs.writeFileSync(
        path.join(output, 'Atlas-NTT-' + name + '-' + checks.date + '.csv'),
        '\uFEFF' + rows.map((row) => row.map(escape).join(';')).join('\r\n') + '\r\n',
    );
};
const recovered = d.schools.filter((s) => !old.get(s.id).service && s.service);
const lost = d.schools.filter((s) => old.get(s.id).service && !s.service);
const held = d.schools.filter((s) => !s.service);
assert.equal(recovered.length, d.analysis.recheck.resolved);
assert.equal(held.length, before.held - recovered.length + lost.length);
const details = (s) => {
    const prev = old.get(s.id),
        p = checks.rows[s.id],
        a = s.roadCheck;
    return [
        s.id,
        s.name,
        s.kab,
        prev.kec,
        s.kec,
        s.students,
        p?.status,
        p?.indicator,
        p?.village,
        prev.lat,
        prev.lon,
        p?.lat,
        p?.lon,
        s.lat,
        s.lon,
        audit.big.labels[s.id].join(' | '),
        audit.big.uniqueVillage[s.id],
        audit.labels[s.id].join(' | '),
        audit.uniqueVillage[s.id],
        prev.reason,
        type(s),
        s.service,
        s.travelMinutes,
        s.walkMeters,
        s.reason,
        a?.road,
        a?.path,
        a?.offset,
        a?.junctions,
        s.footWays?.join(' '),
        p?.checkedAt,
        checks.source + s.id,
    ];
};
const header = [
    'NPSN',
    'Nama SD',
    'Kabupaten/kota',
    'Kecamatan lama',
    'Kecamatan dipakai',
    'Murid',
    'Status ODS',
    'Indikator ODS',
    'Desa ODS',
    'Lintang lama',
    'Bujur lama',
    'Lintang ODS',
    'Bujur ODS',
    'Lintang dipakai',
    'Bujur dipakai',
    'Kecamatan poligon BIG',
    'Desa unik BIG',
    'Kecamatan poligon HDX',
    'Desa unik HDX',
    'Alasan awal',
    'Hasil model',
    'Kode',
    'Menit',
    'Akses kaki (m)',
    'Alasan saat ini',
    'Jalan jika di luar 250 m (m, pencarian 10 km)',
    'Jalur lokal',
    'Jarak ke jalur lokal (m)',
    'Simpang terhubung dalam batas jalan kaki',
    'Ruas jalan kaki OSM',
    'Waktu baca UTC',
    'Profil resmi',
];
csv('audit-NPSN', [header, ...checks.checked.map((id) => details(now.get(id)))]);
csv('tertunda', [header, ...held.map(details)]);
const kab = [...new Set(d.schools.map((s) => s.kab))].sort();
const rows = kab.map((k) => {
    const inKab = (rows) => rows.filter((s) => s.kab === k);
    const sd = inKab(d.schools),
        list = inKab(d.list);
    return [
        k,
        ...count(sd),
        ...count(inKab(recovered)),
        ...count(inKab(lost)),
        ...['SPPG eksisting', 'SPPG baru', 'Satelit', 'Tertunda'].flatMap((t) =>
            count(sd.filter((s) => type(s) === t)),
        ),
        list.filter((s) => s.type === 'sppg').length,
        list.filter((s) => s.type === 'sat').length,
        sum(list, (s) => s.price * 1e6),
        sum(list, (s) => s.monthly || 0),
    ];
});
const totals = rows[0].map((_, i) => (i ? sum(rows, (r) => r[i]) : 'NTT'));
assert.equal(totals.at(-2), d.totals.cost * 1e6);
assert.equal(totals.at(-1), d.analysis.monthly);
csv('wilayah', [
    [
        'Wilayah',
        'SD',
        'Murid',
        'SD dipulihkan',
        'Murid dipulihkan',
        'SD baru tertunda',
        'Murid baru tertunda',
        ...['langsung SPPG eksisting', 'langsung SPPG baru', 'melalui satelit', 'tertunda'].flatMap(
            (t) => ['SD ' + t, 'Murid ' + t],
        ),
        'Lokasi SPPG baru',
        'Lokasi satelit',
        'Investasi lokasi (Rp)',
        'Logistik satelit (Rp/bulan)',
    ],
    ...rows,
    totals,
]);
console.log({ recovered: count(recovered), lost: count(lost), held: count(held), totals });
