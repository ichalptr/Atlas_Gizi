// node planner/fetch-boundaries.cjs <directory of HDX/BIG extracts>
// Public regional geometry only. School coordinates stay local.
const fs = require('node:fs');
const path = require('node:path');
const url =
    'https://geoservices.big.go.id/rbi/rest/services/BATASWILAYAH/Administrasi_AR_KelDesa_10K/MapServer/0/query';
const where = "WADMPR='Nusa Tenggara Timur'";
async function query(options) {
    const response = await fetch(url + '?' + new URLSearchParams({ where, f: 'json', ...options }), {
        signal: AbortSignal.timeout(140000),
    });
    if (!response.ok) throw Error('BIG ' + response.status);
    const result = await response.json();
    if (result.error || result.exceededTransferLimit) throw Error('Kueri desa NTT belum lengkap');
    return result;
}
async function download() {
    const target = path.resolve(process.argv[2], 'big-ntt.geojson');
    const { count } = await query({ returnCountOnly: true });
    if (count !== 3352) throw Error('Periksa perubahan batas BIG dan perbarui pemeriksaan cakupan');
    const data = await query({
        outFields: 'NAMOBJ,WADMKC,WADMKK,KDEPUM',
        returnGeometry: true,
        outSR: 4326,
        geometryPrecision: 5,
        maxAllowableOffset: 0.00005,
        f: 'geojson',
    });
    if (
        data.features?.length !== count ||
        new Set(data.features.map((f) => f.properties.KDEPUM)).size !== count
    )
        throw Error('Data poligon desa NTT belum lengkap');
    fs.writeFileSync(target + '.tmp', JSON.stringify(data));
    fs.renameSync(target + '.tmp', target);
}
download().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
