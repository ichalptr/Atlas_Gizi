// Derive read-only map projections for pre-upgrade SQLite snapshots. Never rewrite a saved plan.
const fs = require('node:fs'),
    path = require('node:path'),
    assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '..');
const db = new DatabaseSync(process.argv.slice(2).find(arg => !arg.startsWith('--')) || path.join(root, 'database/database.sqlite'), {
    readOnly: true,
});
const inputs = db.prepare('SELECT id,payload FROM atlas_plans').all();
db.close();
for (const { id, payload } of inputs) {
    const old = JSON.parse(payload);
    const manifest = require('./source/status.json');
    const version = old.settings.transfers?.length ? 'network-v3' : 'network-v8';
    if (process.argv.includes('--automatic-only') && old.settings.transfers?.length) continue;
    const dir = path.join(root, 'storage/app/private', version);
    fs.mkdirSync(dir, { recursive: true });
    if (version === 'network-v3' && old.plannerVersion === version && old.verification.date === manifest.summary.date) continue;
    const mode = version === 'network-v8' ? '--replay-json' : '--json';
    const result = spawnSync(process.execPath, [path.join(__dirname, 'generate.cjs'), mode], {
        input: JSON.stringify(old.settings),
        maxBuffer: 32e6,
        encoding: 'utf8',
        windowsHide: true,
    });
    assert.equal(result.status, 0, result.stderr);
    const data = JSON.parse(result.stdout);
    assert.deepEqual(data.settings, old.settings);
    assert.equal(data.plannerVersion, version);
    // A merger can change the nearest eligible host, direct loads and the investment.
    // Compare the underlying pupils, not obsolete assignments. Do not overwrite saved plans.
    const previous = new Map(old.schools.map((s) => [s.id, s.students]));
    assert.deepEqual(data.schools.map((s) => s.id).sort(), manifest.active);
    for (const s of data.schools) if (previous.has(s.id)) assert.equal(s.students, previous.get(s.id));
    assert.deepEqual(data.verification, manifest.summary);
    assert.deepEqual(
        data.audit.filter((t) => t.active).map((t) => t.key),
        old.audit.filter((t) => t.active).map((t) => t.key),
    );
    assert.equal(
        data.totals.cost,
        data.list.reduce((n, r) => n + r.price, 0),
    );
    const target = path.join(dir, createHash('sha256').update(payload).digest('hex') + '.json');
    fs.writeFileSync(target + '.tmp', result.stdout);
    fs.renameSync(target + '.tmp', target);
    console.log(id, data.totals, data.analysis?.rejected ?? data.optimization);
}
