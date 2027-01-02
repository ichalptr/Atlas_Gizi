import type { OpenStudy } from './StudyPanel';
import { useState } from 'react';
import { freightSummary } from './useReport';
import { monthlyCost } from './Logistics';
import { ArrowRight, Map, Education, WarningAlt, Wallet, ArrowUpRight } from '@carbon/icons-react';
import { type Data, download, fmt, money, sum, colors, kinds } from './types';
type Props = {
    study: OpenStudy;
    data: Data;
    section: string;
    regions: string[];
    select: (s: string, logistics?: boolean) => void;
};
export default function Reports({ study, data, section, regions, select }: Props) {
    const [relative, setRelative] = useState(false);
    const [byCost, setByCost] = useState(false);
    const { verification } = data;
    const changes = data.analysis?.projection?.economy?.changes;
    const source = section === 'data';
    const area = regions
        .map((k) => {
            const a = data.list.filter((r) => r.kab === k),
                s = data.schools.filter((x) => x.kab === k);
            return {
                k,
                n: a.length,
                schools: s.length,
                check: s.filter((x) => x.status === 'check').length,
                pupils: sum(a, (x) => x.pupils),
                cost: sum(a, (x) => x.price),
                freight: freightSummary(a),
            };
        })
        .sort((a, b) => b.check - a.check);
    const pending = sum(area, (r) => r.check);
    const score = (r: (typeof area)[number]) => (relative ? r.check / r.schools : r.check);
    const ranked = [...area].sort((a, b) => score(b) - score(a)).slice(0, 5);
    const peak = relative ? 1 : ranked[0]?.check || 1;
    const mix = (['sat', 'sppg', 'alih'] as const)
        .map((type) => {
            const sites = data.list.filter((r) => r.type === type);
            return { type, value: byCost ? sum(sites, (r) => r.price) : sites.length, count: sites.length };
        })
        .filter((r) => r.count);
    const total = sum(mix, (r) => r.value);
    const pct = (v: number) => (total ? (v / total) * 100 : 0);
    const metrics = [
        ['Kabupaten / kota', fmt(area.length), Map],
        ['SD teralokasi', fmt(data.schools.length - pending), Education],
        ['SD tertunda', fmt(pending), WarningAlt],
        ['Investasi pembangunan', money(sum(area, (r) => r.cost)), Wallet],
    ] as const;
    return (
        <section className="report">
            <div className="reportTitle">
                <h1>{source ? 'Sumber data' : 'Ikhtisar NTT'}</h1>
                <button className="reportOpen" onClick={() => study(source ? 'data' : 'wilayah')}>
                    {source ? 'Sumber dan metodologi' : 'Peta dan rekap wilayah'}
                    <ArrowUpRight size={16} />
                </button>
            </div>
            {!source && (
                <>
                    <div className="regionMetrics">
                        {metrics.map(([name, n, Icon]) => (
                            <div key={name}>
                                <small>
                                    <Icon size={17} />
                                    {name}
                                </small>
                                <b>{n}</b>
                            </div>
                        ))}
                    </div>
                    <div className="reportPlots">
                        <section className="card">
                            <header className="coverageMode">
                                <h2>SD belum dialokasikan</h2>
                                <div role="group" aria-label="Urutan wilayah">
                                    <button aria-pressed={!relative} onClick={() => setRelative(false)}>
                                        Jumlah
                                    </button>
                                    <button
                                        aria-pressed={relative}
                                        onClick={() => setRelative(true)}
                                        aria-label="Persentase SD tertunda"
                                    >
                                        %
                                    </button>
                                </div>
                            </header>
                            {ranked.map((r) => (
                                <button
                                    key={r.k}
                                    className="rankLink"
                                    onClick={() => select(r.k)}
                                    title={'Lihat ' + r.k + ' di peta'}
                                >
                                    <span>{r.k}</span>
                                    <i>
                                        <i style={{ width: (score(r) / peak) * 100 + '%' }} />
                                    </i>
                                    <b>{relative ? fmt(score(r) * 100) + '%' : fmt(r.check) + ' SD'}</b>
                                    <ArrowRight size={15} />
                                </button>
                            ))}
                        </section>
                        <section className="card">
                            <header className="coverageMode">
                                <h2>Rencana pembangunan</h2>
                                <div role="group" aria-label="Komposisi rencana">
                                    <button aria-pressed={!byCost} onClick={() => setByCost(false)}>
                                        Lokasi
                                    </button>
                                    <button aria-pressed={byCost} onClick={() => setByCost(true)}>
                                        Biaya
                                    </button>
                                </div>
                            </header>
                            <div className="planPlot">
                                <div className="planDonut">
                                    <svg viewBox="0 0 100 100" aria-hidden="true">
                                        {mix.map(({ type, value }, i) => (
                                            <circle
                                                key={type}
                                                cx="50"
                                                cy="50"
                                                r="44"
                                                fill="none"
                                                stroke={colors[type]}
                                                strokeWidth="9"
                                                pathLength="100"
                                                strokeDasharray={pct(value) + ' 100'}
                                                strokeDashoffset={
                                                    -pct(sum(mix.slice(0, i), (r) => r.value))
                                                }
                                                transform="rotate(-90 50 50)"
                                            />
                                        ))}
                                    </svg>
                                    <b>
                                        {byCost ? fmt(total / 1000) : fmt(total)}
                                        <small>{byCost ? 'Miliar Rp' : 'Lokasi'}</small>
                                    </b>
                                </div>
                                <dl>
                                    {mix.map(({ type, value }) => (
                                        <div key={type}>
                                            <dt>
                                                <i style={{ background: colors[type] }} />
                                                {kinds[type]}
                                            </dt>
                                            <dd>
                                                {byCost ? money(value) : fmt(value)}{' '}
                                                <span>{fmt(Math.round(pct(value) * 10) / 10)}%</span>
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </section>
                    </div>
                    <h2 className="regionHeading">Rincian wilayah</h2>
                </>
            )}
            {source ? (
                <div className="sources">
                    {[
                        [
                            'Sekolah dasar',
                            fmt(data.schools.length) + ' SD',
                            'Kemendikdasmen · NPSN, lokasi, dan jumlah murid. Estimasi ' +
                                fmt(data.settings.config?.estimate ?? 200) +
                                ' murid jika data tidak tersedia.',
                            'https://referensi.data.kemendikdasmen.go.id/',
                        ],
                        [
                            'SPPG eksisting',
                            data.units.filter((x) => !x.proposed).length + ' unit',
                            'Direktori Badan Gizi Nasional. Titik acuan desa perlu diverifikasi.',
                            'https://www.bgn.go.id/operasional-sppg',
                        ],
                        [
                            'Jaringan jalan',
                            '90.576 segmen',
                            'OpenStreetMap melalui Geofabrik · 14 Desember 2026 · ODbL.',
                            'https://www.openstreetmap.org/copyright',
                        ],
                        [
                            'Wilayah administrasi',
                            '22 kabupaten/kota',
                            'geoBoundaries · BPS/WFP/OCHA · CC BY 3.0 IGO. Relief Mapzen.',
                            'https://www.geoboundaries.org/',
                        ],
                    ].map(([k, num, desc, url]) => (
                        <div key={k}>
                            <h3>{k}</h3>
                            <b>{num}</b>
                            <p>{desc}</p>
                            <a href={url} rel="noreferrer" target="_blank">
                                Buka sumber ↗
                            </a>
                        </div>
                    ))}
                    {verification && (
                        <div>
                            <h3>Status sekolah</h3>
                            <b>{fmt(verification.active)} NPSN aktif</b>
                            <p>
                                ODS Kemendikdasmen ·{' '}
                                {new Date(verification.date).toLocaleDateString('id-ID', {
                                    dateStyle: 'long',
                                    timeZone: 'UTC',
                                })}
                                . {fmt(verification.excluded)} NPSN tidak aktif dikeluarkan dari
                                perhitungan.
                            </p>
                            <a href="/verifikasi-sd-ntt.csv" download>
                                Unduh hasil verifikasi (CSV) ↓
                            </a>
                        </div>
                    )}
                    <div>
                        <h3>Parameter simulasi</h3>
                        <p>
                            {data.analysis ? <>
                                600 porsi per satelit, {fmt(data.analysis.capacity)} porsi sekolah per SPPG.
                                {' '}Radius satelit {fmt(data.analysis.satKm)} km, SPPG {fmt(data.analysis.directKm)} km.
                                {' '}Batas pasokan {fmt(data.analysis.maxCargo)} km.
                            </> : <>
                                600 porsi per satelit, {fmt(data.settings.config?.centralCapacity ?? 3000)} per
                                SPPG. Radius satelit {fmt(data.settings.config?.radius ?? 3)} km, SPPG{' '}
                                {fmt(data.settings.config?.direct ?? 3)} km. Batas pasokan{' '}
                                {fmt(data.settings.config?.supplyMax ?? 40)} km.
                            </>}{' '}Garis peta menunjukkan hubungan
                            lokasi. Alokasi dan penghematan merupakan proyeksi Atlas.
                        </p>
                        {!!changes?.length && (
                            <button
                                className="link"
                                onClick={() =>
                                    download(
                                        'keputusan-ekonomi',
                                        ['Urutan', 'Lokasi', 'Asal', 'NPSN ke lokasi', 'Satelit ke pemasok', 'Hemat nilai kini Rp'],
                                        changes.map((c, i) => [
                                            i + 1,
                                            c.name,
                                            c.origin ?? c.removed.join(', '),
                                            c.assignments.map((x) => x.id + ' → ' + x.to).join(' | '),
                                            c.supplies.map((x) => x.satellite + ' → ' + x.to).join(' | '),
                                            c.saving,
                                        ]),
                                    )
                                }
                            >
                                Unduh riwayat pengalihan (CSV)
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="card table">
                    <table>
                        <thead>
                            <tr>
                                <th>Wilayah</th>
                                <th>SD terpetakan</th>
                                <th>SD perlu verifikasi</th>
                                <th>Lokasi rencana</th>
                                <th>Murid per lokasi dapur</th>
                                <th>Investasi</th>
                                <th>Logistik / bulan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {area.map((r) => (
                                <tr key={r.k}>
                                    <td>
                                        <button className="link" onClick={() => select(r.k)}>
                                            {r.k}
                                            <ArrowRight />
                                        </button>
                                    </td>
                                    <td>{r.schools}</td>
                                    <td>
                                        <div className="bar">
                                            <b>{r.check}</b>
                                            <progress value={r.check} max={r.schools} />
                                        </div>
                                    </td>
                                    <td>{r.n}</td>
                                    <td>{fmt(r.pupils)}</td>
                                    <td>{money(r.cost)}</td>
                                    <td>
                                        {r.freight.count ? (
                                            <>
                                                <button
                                                    className="link"
                                                    aria-label={'Logistik ' + r.k}
                                                    onClick={() => select(r.k, true)}
                                                >
                                                    {monthlyCost(r.freight.monthly)}
                                                </button>
                                                <small>
                                                    {fmt(r.freight.priced)} dari {fmt(r.freight.count)}{' '}
                                                    satelit
                                                </small>
                                            </>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
