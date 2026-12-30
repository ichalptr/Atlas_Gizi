// Compare by NPSN. The district directory can retain superseded records after a merger.
// Publish only a complete batch. Cached HTML, identifiers of people and contacts stay private.
const fs = require('node:fs'),
    path = require('node:path'),
    assert = require('node:assert/strict');
const { sourceData } = require('./source/enrollment.cjs');
const root = path.join(__dirname, '..');
const date = process.argv[2] || new Date().toISOString().slice(0, 10);
assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
const dir = path.join(root, 'storage/app/private/school-check', date);
const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
const { evidence, errors, districts, subdistricts } = JSON.parse(read('results.json'));
assert.equal(districts, 22);
assert.equal(errors.length, 0, 'Periksa unduhan direktori dan residu');
const listed = evidence['satpen/dikdas'],
    residue = evidence['residu/tidak-aktif'];
assert.ok(listed && residue);
const { schools } = sourceData();
const rows = read('ods.jsonl')
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
const index = new Map(rows.map((x) => [x.id, x]));
assert.equal(index.size, rows.length, 'NPSN ganda dalam hasil ODS');
assert.equal(index.size, schools.length, 'Jumlah profil belum lengkap. Ulangi check-ods.cjs');
const active = [],
    excluded = [],
    discrepancies = [];
const csv = [
    [
        'NPSN',
        'Nama di Atlas',
        'Kabupaten/kota',
        'Kecamatan',
        'Status satuan pendidikan ODS',
        'Indikator keaktifan ODS',
        'Direktori Dikdas',
        'Residu tidak aktif',
        'Keputusan',
        'NPSN aktif lain di koordinat sama',
        'Diperiksa (UTC)',
        'Sumber status',
    ],
];
for (const s of schools) {
    const { id } = s;
    const row = index.get(id);
    assert.ok(row && row.checkedAt.startsWith(date), 'Profil belum diperiksa ' + id);
    const { status, indicator } = row;
    const inList = !!listed[id],
        inResidue = !!residue[id];
    const ok = status === 'Aktif' && indicator === 'Aktif';
    if (ok) {
        assert.ok(!inResidue, 'Profil aktif tercatat pada residu ' + id);
        active.push(id);
        if (!inList) discrepancies.push(id);
    } else {
        assert.ok(
            status !== 'Aktif' && indicator === 'Tidak Aktif',
            'Periksa status ' + id + ' ' + status + ' ' + indicator,
        );
        excluded.push({
            id,
            name: s.name,
            kab: s.kab || 'Kab. Kupang',
            kec: s.district,
            status,
            indicator,
        });
    }
    csv.push([
        id,
        s.name,
        s.kab || 'Kab. Kupang',
        s.district,
        status,
        indicator,
        inList ? 'Ada' : 'Tidak ditemukan',
        inResidue ? 'Ada' : 'Tidak ditemukan',
        ok ? 'Disertakan' : 'Dikecualikan',
        (s.samePoint || []).filter((id) => index.get(id)?.indicator === 'Aktif').join(' | '),
        row.checkedAt,
        'https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + id,
    ]);
}
const summary = {
    date,
    checked: rows.length,
    active: active.length,
    excluded: excluded.length,
    districts,
    subdistricts,
    discrepancies,
    reasons: Object.fromEntries(
        Object.entries(Object.groupBy(excluded, (x) => x.status)).map(([k, v]) => [k, v.length]),
    ),
};
const escape = (val) => {
    let str = String(val ?? '');
    if (/^\s*[=+@-]/.test(str)) str = "'" + str;
    return '"' + str.replaceAll('"', '""') + '"';
};
const report =
    '\uFEFF' +
    [
        ...csv.slice(0, 1),
        ...csv.slice(1).sort((a, b) => a[8].localeCompare(b[8]) || a[0].localeCompare(b[0])),
    ]
        .map((row) => row.map(escape).join(';'))
        .join('\r\n') +
    '\r\n';
fs.writeFileSync(path.join(root, 'public/verifikasi-sd-ntt.csv'), report);
fs.writeFileSync(
    path.join(__dirname, 'source/status.json'),
    JSON.stringify({
        summary,
        active: active.sort(),
        excluded: excluded.sort((a, b) => a.id.localeCompare(b.id)),
    }) + '\n',
);
console.log(summary);
