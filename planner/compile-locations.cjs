// Compile a complete batch only. Never replace a verified snapshot on partial fetch.
const fs = require('node:fs'),
    path = require('node:path'),
    assert = require('node:assert/strict');
const date = process.argv[2] || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
assert.match(date, /^\d{4}-\d\d-\d\d$/);
const dir = path.resolve(__dirname, '../storage/app/private/school-check', date);
const queue = JSON.parse(fs.readFileSync(path.join(dir, 'queue.json')));
const ids = new Set(queue.map((x) => x.id));
const valid = new Set(require('./source/status.json').active);
assert.equal(ids.size, queue.length);
assert.ok(ids.size > 0);
const observations = new Map();
for (const l of fs.readFileSync(path.join(dir, 'locations.jsonl'), 'utf8').trim().split(/\r?\n/)) {
    const { id, ...profile } = JSON.parse(l);
    assert.ok(
        valid.has(id) &&
            !observations.has(id) &&
            profile.status &&
            profile.indicator &&
            Number.isFinite(Date.parse(profile.checkedAt)),
        'NPSN tidak valid atau ganda ' + id,
    );
    observations.set(id, profile);
}
assert.ok(
    [...ids].every((id) => observations.has(id)),
    'Lengkapi dahulu melalui recheck-locations.cjs',
);
const target = path.join(__dirname, 'source/location-checks.json');
const previous = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target)) : null;
const rows = { ...previous?.rows, ...Object.fromEntries(observations) };
fs.writeFileSync(
    target + '.tmp',
    JSON.stringify({
        date,
        source: 'https://referensi.data.kemendikdasmen.go.id/satpen/detail/',
        checked: [...ids].sort(),
        rows,
    }),
);
fs.renameSync(target + '.tmp', target);
console.log('NPSN', observations.size);
