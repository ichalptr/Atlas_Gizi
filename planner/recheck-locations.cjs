// Query only the school identifiers in the review queue. Resume interrupted batches by date.
const fs = require('node:fs'),
    path = require('node:path');
const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
const dir = path.resolve(__dirname, '../storage/app/private/school-check', date);
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'locations.jsonl');
const seen = new Set(
    fs.existsSync(file)
        ? fs
              .readFileSync(file, 'utf8')
              .trim()
              .split(/\r?\n/)
              .filter(Boolean)
              .map((l) => JSON.parse(l).id)
        : [],
);
const manifest = path.join(dir, 'queue.json');
if (!fs.existsSync(manifest)) {
    const backup = path.join(dir, 'before.json');
    if (!fs.existsSync(backup))
        fs.copyFileSync(
            path.join(__dirname, '../storage/app/default.json'),
            backup,
            fs.constants.COPYFILE_EXCL,
        );
    const data = JSON.parse(fs.readFileSync(backup, 'utf8'));
    const pending = data.schools
        .filter((s) => s.status === 'check')
        .map((s) => ({ id: s.id, reason: s.reason }));
    fs.writeFileSync(manifest, JSON.stringify(pending));
}
const requested = new Set(JSON.parse(fs.readFileSync(manifest, 'utf8')).map((s) => s.id));
if (process.argv.includes('--follow-up')) {
    const updated = JSON.parse(fs.readFileSync(path.join(__dirname, '../storage/app/default.json')));
    for (const s of updated.schools) if (s.status === 'check') requested.add(s.id);
    const bounds = require('./source/boundary-audit.json');
    const { schools, signature } = require('./route-input.cjs')();
    const { locationIssue } = require('./location-audit.cjs');
    if (signature !== bounds.signature) throw Error('Jalankan prepare-boundaries.cjs');
    for (const s of schools) if (bounds.big && locationIssue(s, bounds.big)) requested.add(s.id);
}
const queue = [...requested].filter((id) => !seen.has(id));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let done = 0,
    bad = 0,
    stop = false;
async function read(id) {
    if (!/^\d{8}$/.test(id)) throw Error('NPSN');
    const res = await fetch('https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + id, {
        signal: AbortSignal.timeout(14000),
    });
    if ([403, 429].includes(res.status)) stop = true;
    if (!res.ok) throw Error('HTTP ' + res.status);
    const html = await res.text();
    const f = Object.fromEntries(
        Array.from(
            html.matchAll(/class="detail-label">([^<]+)<\/div>\s*<div class="detail-value">([^<]+)/g),
            (m) => [m[1], m[2].trim()],
        ),
    );
    const row = {
        id,
        status: f['Status Satuan Pendidikan ODS'],
        indicator: f['Indikator Keaktifan ODS'],
        level: f['Bentuk Pendidikan'],
        province: f.Provinsi,
        kab: f['Kabupaten/Kota'],
        kec: f.Kecamatan,
        village: f['Desa/Kelurahan'],
        lat: parseFloat(f.Lintang),
        lon: parseFloat(f.Bujur),
        checkedAt: new Date().toISOString(),
    };
    if (!html.includes('NPSN ' + id) || !row.indicator || !row.status || !row.kab) throw Error('format');
    fs.appendFileSync(file, JSON.stringify(row) + '\n');
}
async function run() {
    while (queue.length && !stop) {
        const id = queue.shift();
        try {
            await read(id);
            if (++done % 200 === 0) console.log(done, 'checked');
        } catch (e) {
            if (++bad <= 6) console.log(id, e.message);
            if (bad > 10 && bad > done / 10) stop = true;
        }
        await wait(200);
    }
}
console.log(date, 'queue', queue.length);
Promise.all(Array.from({ length: 5 }, run)).then(() => {
    console.log({ done, bad, stop });
    if (bad || stop) process.exitCode = 1;
});
