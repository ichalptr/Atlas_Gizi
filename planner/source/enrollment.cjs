const fs = require('node:fs'),
    path = require('node:path');
function withEnrollment(sample, network) {
    const file = path.join(__dirname, 'enrollments.jsonl');
    const records = new Map();
    for (const raw of fs.readFileSync(file, 'utf8').trim().split(/\r?\n/)) {
        if (!raw) continue;
        const row = JSON.parse(raw);
        if (
            !/^\d{8}$/.test(row.id) ||
            !/^[0-9A-F-]{36}$/.test(row.uid) ||
            !row.semester ||
            !Number.isSafeInteger(row.students) ||
            row.students < 0
        )
            throw Error('Invalid enrollment ' + row.id);
        records.set(row.id, row);
    }
    const schools = sample.concat(network.schools);
    if (new Set(schools.map((s) => s.id)).size !== schools.length) throw Error('Duplicate NPSN');
    for (const s of schools) {
        const row = records.get(s.id);
        if (!row) continue;
        if (s.students != null && s.students !== row.students) s.previousStudents = s.students;
        s.students = row.students;
        s.semester = row.semester;
        s.profile = 'https://sekolah.data.kemendikdasmen.go.id/profil-sekolah/' + row.uid;
        s.url = 'https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + s.id;
    }
    return { sample, network, schools };
}
function sourceData() {
    const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'))).schools;
    const network = JSON.parse(fs.readFileSync(path.join(__dirname, 'network.json')));
    return withEnrollment(sample, network);
}
function currentData() {
    const { sample, network, schools } = sourceData();
    const { summary, active, excluded } = require('./status.json');
    const valid = new Set(active);
    const inactive = new Set(excluded.map((s) => s.id));
    if (
        valid.size !== summary.active ||
        inactive.size !== summary.excluded ||
        schools.length !== summary.checked ||
        valid.size + inactive.size !== schools.length ||
        schools.some((s) => valid.has(s.id) === inactive.has(s.id))
    )
        throw Error('Perbarui verifikasi NPSN sebelum menghitung');
    // Filter before choosing hosts, calculating direct demand or building the road index.
    for (const s of schools) {
        if (s.samePoint) s.samePoint = s.samePoint.filter((id) => valid.has(id));
    }
    const keep = (s) => valid.has(s.id);
    network.schools = network.schools.filter(keep);
    network.shared = new Set(
        schools.filter((s) => keep(s) && s.samePoint?.length).map((s) => [s.lat, s.lon].join()),
    ).size;
    return { sample: sample.filter(keep), network, schools: schools.filter(keep), verification: summary };
}
module.exports = { withEnrollment, currentData, sourceData };
if (require.main === module) {
    const { schools } = currentData();
    console.log(
        'Total',
        schools.length,
        'recorded',
        schools.filter((s) => s.students != null).length,
        'zero',
        schools.filter((s) => s.students === 0).length,
    );
    console.log(
        Object.entries(
            Object.groupBy(schools, (s) => s.semester || (s.students != null ? 'Rekap' : 'Unknown')),
        ).map(([k, items]) => [k, items.length, items.reduce((n, s) => n + (s.students || 0), 0)]),
    );
}
