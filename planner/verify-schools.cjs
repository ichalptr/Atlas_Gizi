const fs = require('node:fs'),
    path = require('node:path');
const { schools } = require('./source/enrollment.cjs').sourceData();
const host = 'https://referensi.data.kemendikdasmen.go.id';
const dir = path.join(
    __dirname,
    '../storage/app/private/school-check',
    new Date().toISOString().slice(0, 10),
);
fs.mkdirSync(dir, { recursive: true });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lists = ['satpen/dikdas', 'residu/tidak-aktif'];
const errors = [];
async function read(list, code, level) {
    const key = list.split('/')[0] + code + '.html',
        f = path.join(dir, key);
    if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
    for (let i = 0; i < 3; i++) {
        await wait(600);
        let error;
        try {
            const r = await fetch(host + '/' + list + '/' + code + '/' + level, {
                signal: AbortSignal.timeout(20000),
            });
            const html = await r.text();
            if (
                !r.ok ||
                !html.includes('</html>') ||
                !(html.includes('</table>') || html.includes('Menampilkan 0'))
            )
                throw Error('HTTP ' + r.status + ' size ' + html.length);
            fs.writeFileSync(f, html);
            return html;
        } catch (e) {
            error = e.message;
        }
        if (i === 2) {
            errors.push([key, error]);
            console.log('Incomplete', key, error);
            return '';
        }
        await wait(2200 * (i + 1));
    }
}
async function pool(tasks, fn) {
    const queue = [...tasks];
    let done = 0;
    await Promise.all(
        Array.from({ length: 3 }, async () => {
            while (queue.length) {
                const task = queue.shift();
                await fn(task);
                done++;
                if (done % 50 === 0) console.log(done + '/' + tasks.length, errors.length + ' failures');
            }
        }),
    );
}
function children(html, level) {
    return [
        ...new Set(
            [
                ...html.matchAll(
                    new RegExp(
                        'href="/(?:satpen/dikdas|residu/tidak-aktif)/(24[0-9]{4})/' +
                            level +
                            '(?:[?"][^>]*)',
                        'g',
                    ),
                ),
            ].map((m) => m[1]),
        ),
    ];
}
function rows(html) {
    return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
        .map((x) =>
            [...x[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) =>
                c[1].replace(/<[^>]*>/g, '').trim(),
            ),
        )
        .filter((x) => x.length > 2 && /^\d+$/.test(x[0]) && x[1].length === 8);
}
(async () => {
    const province = await read(lists[1], '240000', 1);
    const districts = children(province, 2);
    if (districts.length !== 22) throw Error('Incomplete province ' + districts.length);
    const codes = new Set();
    await pool(districts, async (code) => {
        for (const list of lists) {
            const page = await read(list, code, 2);
            const sub = children(page, 3);
            if (!sub.length) errors.push([list, code, 'missing district']);
            sub.forEach((x) => codes.add(x));
        }
    });
    const ids = [...codes].sort();
    console.log('Kecamatan', ids.length);
    if (process.argv.includes('--areas')) return;
    const tracked = new Set(schools.map((s) => s.id));
    const evidence = {};
    const counts = {};
    for (const list of lists) {
        const entries = {};
        let total = 0;
        await pool(ids, async (code) => {
            const page = await read(list, code, 3);
            if (!page) return;
            const data = rows(page);
            const expected = page.match(/Menampilkan\s+([0-9.]+) (sekolah|satuan pendidikan)/);
            if (!expected || Number(expected[1].replaceAll('.', '')) !== data.length)
                errors.push([list, code, expected?.[1], data.length]);
            total += data.length;
            for (const row of data)
                if (tracked.has(row[1]))
                    entries[row[1]] = {
                        code,
                        name: row[2],
                        kind: row[3],
                        remark: list === lists[1] ? row[5] : undefined,
                    };
        });
        counts[list] = total;
        evidence[list] = entries;
        console.log(list, total, Object.keys(entries).length, 'match');
        fs.writeFileSync(
            path.join(dir, 'results.json'),
            JSON.stringify({
                checkedAt: new Date().toISOString(),
                districts: districts.length,
                subdistricts: ids.length,
                counts,
                errors,
                evidence,
            }),
        );
    }
    console.log(
        'anomalies',
        schools
            .filter((s) => !evidence[lists[0]][s.id] || evidence[lists[1]][s.id])
            .map((s) => s.id)
            .slice(0, 30),
        errors.slice(0, 5),
    );
})().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
