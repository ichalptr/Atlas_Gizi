const test = require('node:test');
const assert = require('node:assert/strict');
const { applyChecks, locationIssue, locate } = require('./location-audit.cjs');
const school = {
    id: '69757506',
    district: 'Semau Selatan',
    kab: 'Kab. Kupang',
    lat: -10.0032,
    lon: 123.6996,
    land: 'timor',
};
const profile = {
    status: 'Aktif',
    indicator: 'Aktif',
    level: 'SD',
    province: 'Prov. Nusa Tenggara Timur',
    kab: school.kab,
    kec: 'Kec. Semau Selatan',
    village: 'Uiboa',
    lat: -10.2657,
    lon: 123.3502,
};
const check = (p) => applyChecks([{ ...school }], { [school.id]: p })[0];
test('A conflicting newer district requires independent village evidence', () => {
    const s = check(profile);
    const layer = (label) => ({ labels: { [s.id]: [label] }, uniqueVillage: {} });
    const b = { ...layer('Kupang / Semau Selatan'), big: layer('Kupang / Semau') };
    assert.ok(locationIssue(s, b));
    b.uniqueVillage[s.id] = 'Uiboa';
    assert.equal(locationIssue(s, b), null);
    b.big = layer('Sikka / Semau');
    assert.ok(locationIssue(s, b));
});
test('Cross-island mismatch is blocked until a verified coordinate matches the district', () => {
    const old = { labels: { [school.id]: ['Kupang / Sulamu'] } };
    assert.match(locationIssue(school, old), /Sulamu/);
    const corrected = check(profile);
    assert.equal(corrected.land, 'Kab. Kupang-1');
    assert.equal(locate(school.kab, school.lat, school.lon), 'timor');
    assert.match(locationIssue(corrected, old), /Sulamu/);
    assert.equal(
        locationIssue(corrected, { labels: { [school.id]: ['Kupang / Semau Selatan'] } }),
        null,
    );
});
test('Ambiguous, missing, foreign and inactive profiles never certify a placement', () => {
    for (const patch of [
        { lat: null },
        { lat: 0 },
        { kab: 'Kab. Sikka' },
        { status: 'Merger' },
        { indicator: 'Tidak Aktif' },
        { level: 'SMP' },
        { kec: '' },
        { province: 'Prov. Bali' },
    ]) {
        const s = check({ ...profile, ...patch });
        assert.equal(s.lat, school.lat);
        assert.ok(locationIssue(s, { labels: { [school.id]: ['Kupang / Semau Selatan'] } }));
    }
});
test('Village evidence requires a unique polygon, matching kabupaten and no conflicting district for that village', () => {
    const s = check(profile),
        b = { labels: { [s.id]: ['Kupang / Semau'] }, uniqueVillage: { [s.id]: 'Uiboa' } };
    assert.equal(locationIssue(s, b), null);
    assert.ok(locationIssue(s, { ...b, uniqueVillage: {} }));
    assert.ok(locationIssue(s, { ...b, labels: { [s.id]: ['Sikka / Semau'] } }));
    assert.ok(locationIssue(s, { ...b, labels: { [s.id]: ['Kupang / Semau', 'Kupang / Sulamu'] } }));
});
test('Recompute both sides of coincident NPSNs after the correction', () => {
    const other = { ...school, id: '50300000', samePoint: [school.id] };
    const a = applyChecks([{ ...school, samePoint: [other.id] }, other], { [school.id]: profile });
    assert.ok(a.every((s) => !s.samePoint?.length));
    const b = applyChecks(a, { [other.id]: profile });
    assert.deepEqual(b[0].samePoint, [other.id]);
    assert.deepEqual(b[1].samePoint, [school.id]);
});
