import { useState } from 'react';
import { fmt, money, type Data, type NetworkCost } from './types';
import './network-review.css';
import { CoverageRing } from './MapSummary';

function CostLine({ title, value }: { title: string; value: NetworkCost }) {
    return (
        <div className="costLine">
            <div>
                <b>{title}</b>
                <b>{money(value.total / 1e6)}</b>
            </div>
            <small>
                {fmt(value.sd)} SD · {value.sppg} SPPG baru · {value.sat} satelit
            </small>
            <small>
                {money(value.capital)} + Rp{fmt(value.monthly)}/bulan
            </small>
        </div>
    );
}

export function NetworkReview({
    data,
    kab,
    kec,
    query,
}: {
    data: Data;
    kab: string;
    kec: string;
    query: string;
}) {
    const [percent, setPercent] = useState(false);
    const a = data.analysis;
    if (!a) return null;
    const semau = a.comparisons.find((v) => v.crossing);
    const ship = semau?.crossing;
    const island = query.trim().toLowerCase() === 'semau' && !kec && (!kab || kab === 'Kab. Kupang');
    const schools = data.schools.filter(
        (s) =>
            (!kab || kab === s.kab) &&
            (!kec || kec === s.kec) &&
            (!island || (s.kab === 'Kab. Kupang' && ['Semau', 'Semau Selatan'].includes(s.kec))),
    );
    const kinds = new Map(data.list.map((r) => [r.code, r.type]));
    const counts = [0, 0, 0, 0],
        pupils = [0, 0, 0, 0];
    for (const s of schools) {
        const i =
            s.status === 'check' ? 3 : s.status === 'direct' ? 0 : kinds.get(s.service!) === 'sppg' ? 1 : 2;
        counts[i]++;
        pupils[i] += s.students;
    }
    const totalPupils = pupils.reduce((sum, n) => sum + n, 0);
    const share = (n: number, total: number) =>
        total ? (n / total).toLocaleString('id-ID', { style: 'percent', maximumFractionDigits: 1 }) : '—';
    const showSemau =
        !!semau && !!ship && (!kab || kab === 'Kab. Kupang') && (!kec || kec.startsWith('Semau'));
    const url = new URLSearchParams({ cari: 'Semau' });
    const plan = new URLSearchParams(location.search).get('plan');
    if (plan) url.set('plan', plan);
    const same = semau?.satellite.same && semau.local.same;
    const projection = a.projection;
    const projected = schools.filter((s) => s.estimatedAccess);
    const original = projection?.baseDirect ?? { sd: counts[0], pupils: pupils[0] };
    function scenario(key: 'satellite' | 'selected') {
        const base = key === 'selected' ? { sd: counts[0], pupils: pupils[0] } : original;
        const value = { ...base, total: 0, sat: 0, sppg: 0 };
        for (const row of data.analysis!.comparisons) {
            const item = row[key];
            value.sd += item.sd;
            value.pupils += item.pupils;
            value.total += item.total;
            value.sat += item.sat;
            value.sppg += item.sppg;
        }
        return value;
    }
    return (
        <section className="networkReview">
            <div className="networkTitle">
                <CoverageRing value={schools.length-counts[3]} total={schools.length}/>
                <div>
                <b>{island ? 'Pulau Semau' : kec || kab || 'Seluruh NTT'}</b>
                <span>
                    {fmt(schools.length)} SD · {fmt(totalPupils)} murid sasaran
                </span>
                <strong>{fmt(schools.length-counts[3])} SD teralokasi</strong>
                </div>
            </div>
            <header className="coverageMode">
                <b>Layanan</b>
                <div role="group" aria-label="Satuan cakupan">
                    <button aria-pressed={!percent} onClick={() => setPercent(false)}>Jumlah</button>
                    <button aria-label="Persentase" aria-pressed={percent} onClick={() => setPercent(true)}>%</button>
                </div>
            </header>
            <div className="coverageBar" aria-hidden="true">
                {counts.map((n, i) => (
                    <i key={i} style={{ flex: n }} />
                ))}
            </div>
            {['SPPG eksisting', 'SPPG baru', 'Melalui satelit', 'Belum dialokasikan'].map((label, i) => (
                <div className="coverageItem" key={label}>
                    <span>
                        <i />
                        {label}
                    </span>
                    <b>{percent ? share(counts[i], schools.length) : fmt(counts[i])} SD</b>
                    <span>{percent ? share(pupils[i], totalPupils) : fmt(pupils[i])} murid</span>
                </div>
            ))}
            {projected.length > 0 && (
                <small>
                    Termasuk proyeksi garis lurus · {fmt(projected.length)} SD ·{' '}
                    {fmt(projected.reduce((s, x) => s + x.students, 0))} murid
                </small>
            )}
            {!kab && !kec && !query.trim() && (
                <details className="provinceReview">
                    <summary>Bandingkan 3 pilihan · {a.months / 12} tahun</summary>
                    <div className="costLine">
                        <div>
                            <b>SPPG eksisting saja</b>
                            <b>Tanpa bangun</b>
                        </div>
                        <small>
                            {fmt(original.sd)} SD · {fmt(original.pupils)} murid
                        </small>
                    </div>
                    {(['satellite', 'selected'] as const).map((key) => {
                        const v = scenario(key);
                        return (
                            <div key={key} className="costLine">
                                <div>
                                    <b>{key === 'satellite' ? 'Tambah satelit' : 'Satelit + SPPG baru'}</b>
                                    <b>{money(v.total / 1e6)}</b>
                                </div>
                                <small>
                                    {fmt(v.sd)} SD · {fmt(v.pupils)} murid
                                </small>
                                <small>
                                    {fmt(v.sat)} satelit · {fmt(v.sppg)} SPPG baru
                                </small>
                                {key === 'selected' && projection && (
                                    <small>
                                        {fmt(projection.mapped.sd)} SD dengan rute +{' '}
                                        {fmt(projection.projected)} proyeksi
                                    </small>
                                )}
                            </div>
                        );
                    })}
                    <p>
                        Nilai nominal pembangunan + {a.months} bulan logistik satelit.{' '}
                        {projection && 'Hanya pilihan ketiga yang menyertakan proyeksi akses. '}Biaya
                        operasi dapur dan antar makanan belum dihitung.
                    </p>
                </details>
            )}
            {showSemau && (
                <details className="islandReview" open={island || undefined}>
                    <summary>Semau · pasokan kapal atau produksi lokal</summary>
                    <p>
                        Pilihan {a.months / 12} tahun ·{' '}
                        {semau.selected.sppg ? 'produksi di pulau' : 'pasokan dari Timor'} ·{' '}
                        {fmt(semau.selected.pupils)} murid
                    </p>
                    <CostLine title="Via Bolok–Hansisi" value={semau.satellite} />
                    <CostLine title="Produksi lokal" value={semau.local} />
                    {same ? (
                        <p>
                            Selisih untuk SD yang sama{' '}
                            <b>{money(Math.abs(semau.local.total - semau.satellite.total) / 1e6)}</b>.
                        </p>
                    ) : (
                        <p>Cakupan SD berbeda. Utamakan jumlah murid terlayani.</p>
                    )}
                    {same &&
                        semau.local.monthly < semau.satellite.monthly &&
                        semau.local.capital > semau.satellite.capital && (
                            <p>
                                Dengan tarif tetap, produksi lokal mulai lebih hemat pada bulan ke-
                                {Math.floor(
                                    ((semau.local.capital - semau.satellite.capital) * 1e6) /
                                        (semau.satellite.monthly - semau.local.monthly),
                                ) + 1}
                                .
                            </p>
                        )}
                    {!!ship.links && (
                        <details>
                            <summary>Kapal dan drone · {fmt(ship.kg)} kg/bulan</summary>
                            <div className="costLine">
                                <div>
                                    <span>Kapal + darat</span>
                                    <b>Rp{fmt(ship.boat)}</b>
                                </div>
                                <div>
                                    <span>Drone + darat</span>
                                    <b>Rp{fmt(ship.drone)}</b>
                                </div>
                            </div>
                            <small>
                                Estimasi per bulan untuk {ship.links} satelit. Penyeberangan ±{fmt(ship.km)}{' '}
                                km. Minimal {fmt(ship.flights)} penerbangan bermuatan jika tiap satelit
                                dikirim terpisah dengan muatan maksimal 30 kg. Layanan drone belum
                                terverifikasi.
                            </small>
                        </details>
                    )}
                    {!island && <a href={'/analisis?' + url}>Tampilkan Semau di peta →</a>}
                </details>
            )}
            <details>
                <summary>Dasar perhitungan</summary>
                {projection && (
                    <p>
                        Garis putus-putus cokelat menandai proyeksi akses. Simulasi memakai{' '}
                        {fmt(projection.detour)} × jarak lurus pada {projection.speed} km/jam. Jika jalur
                        yang terdeteksi lebih lama, waktunya yang dipakai. Cek akses sebelum pengiriman.
                    </p>
                )}
                <p>
                    Cakupan dihitung per SD di wilayah asal, seluruh fase. Alokasi langsung lebih dulu.
                    Alternatif dengan jangkauan murid terbesar dinilai dari pembangunan dan pasokan{' '}
                    {a.months} bulan. Biaya harian dapur dan antar ke SD belum dihitung.
                </p>
                <p>
                    Target {a.minutes} menit + {30 - a.minutes} menit cadangan. Mobil 20 km/jam, jalan kaki
                    4 km/jam. Radius SPPG {fmt(a.directKm)} km, satelit {fmt(a.satKm)} km. Maksimal{' '}
                    {a.maxCargo} km untuk pasokan bahan.
                </p>
                <p>
                    Simulasi memakai {fmt(a.capacity)} porsi sekolah per SPPG dan 600 per satelit. Cek titik
                    desa, beban aktual dan akses sebelum membangun. Batas kecamatan HDX–BPS 2020 digunakan
                    untuk penyaringan awal.
                </p>
                <p>
                    Prioritas memakai SPPG eksisting terdekat di pulau yang sama. Lokasi tanpa acuan sepulau
                    masuk kelompok terakhir untuk verifikasi. Pemasok mengikuti fase satelit paling awal.
                </p>
                <p>
                    Belum dialokasikan se-NTT · {fmt(a.rejected.boundary)} batas wilayah,{' '}
                    {fmt(a.rejected.road)} akses jalan, {fmt(a.rejected.status)} data sekolah,{' '}
                    {fmt(a.rejected.isolated)} pasokan.
                </p>
            </details>
        </section>
    );
}
