// Read only public school-level ODS status. No staff, student, address or contact details are retained.
const fs = require('node:fs'),
    path = require('node:path');
const { schools } = require('./source/enrollment.cjs').sourceData();
const dir = path.join(
    __dirname,
    '../storage/app/private/school-check',
    new Date().toISOString().slice(0, 10),
);
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'ods.jsonl');
const ids = schools.map((x) => x.id);
const seen = new Set(
    fs.existsSync(file)
        ? fs
              .readFileSync(file, 'utf8')
              .split(/\r?\n/)
              .filter(Boolean)
              .map((line) => JSON.parse(line).id)
        : [],
);
const queue = ids
    .filter((id) => !seen.has(id))
    .sort(
        (a, b) =>
            Number(['50300404', '50300438', '50303067', '69895831'].includes(b)) -
            Number(['50300404', '50300438', '50303067', '69895831'].includes(a)),
    );
let stopped = false,
    completed = 0,
    failed = 0;
const wait = (n) => new Promise((r) => setTimeout(r, n));
async function verify(id) {
    const cached = path.join(dir, 'detail-' + id + '.html');
    let html;
    if (fs.existsSync(cached)) html = fs.readFileSync(cached, 'utf8');
    else {
        const res = await fetch('https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + id, {
            signal: AbortSignal.timeout(14000),
        });
        if ([403, 429].includes(res.status)) stopped = true;
        if (!res.ok) throw Error('HTTP ' + res.status);
        html = await res.text();
    }
    const fields = Object.fromEntries(
        Array.from(
            html.matchAll(/class="detail-label">([^<]+)<\/div>\s*<div class="detail-value">([^<]+)/g),
            (m) => [m[1], m[2].trim()],
        ),
    );
    const status = fields['Status Satuan Pendidikan ODS'],
        indicator = fields['Indikator Keaktifan ODS'];
    if (!status || !indicator || !html.includes('NPSN ' + id))
        throw Error('Periksa format ODS atau NPSN');
    const item = { id, status, indicator, checkedAt: new Date().toISOString() };
    fs.appendFileSync(file, JSON.stringify(item) + '\n');
    if (status !== 'Aktif' || indicator !== 'Aktif') console.log('PERIKSA', item);
    completed++;
    if (completed % 250 === 0 || completed === 10)
        console.log(
            'Checked',
            completed,
            'pending',
            queue.length,
            'failed',
            failed,
            new Date().toISOString(),
        );
}
async function work() {
    while (queue.length && !stopped) {
        const id = queue.shift();
        try {
            await verify(id);
        } catch (e) {
            failed++;
            if (failed <= 20) console.log('ERROR', id, e.message);
            if (failed > 10 && failed > completed * 0.1) stopped = true;
        }
        await wait(200);
    }
}
console.log('NPSN', ids.length, 'cached', seen.size, 'start', new Date().toISOString());
Promise.all(Array.from({ length: 5 }, work)).then(() => {
    console.log({ completed, failed, stopped });
    if (failed || stopped) process.exitCode = 1;
});
