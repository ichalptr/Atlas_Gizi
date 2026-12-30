import type { OpenStudy } from './StudyPanel';
import { freightSummary } from './useReport';
import { monthlyCost } from './Logistics';
import { ArrowRight } from '@carbon/icons-react';
import { type Data, fmt, money, sum } from './types';
type Props = {
    study: OpenStudy;
    data: Data;
    section: string;
    regions: string[];
    select: (s: string, logistics?: boolean) => void;
};
export default function Reports({ study, data, section, regions, select }: Props) {
    const { verification } = data;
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
    return (
        <section className="report">
            <div className="reportTitle">
                <h1>{source ? 'Sumber data' : 'Ikhtisar NTT'}</h1>
            </div>
            <div className="studyLinks reportLinks">
                <button className="link" onClick={() => study(source ? 'data' : 'wilayah')}>
                    {source ? 'Sumber dan metodologi' : 'Peta dan rekap wilayah'}
                </button>
            </div>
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
                            600 porsi per satelit, {fmt(data.settings.config?.centralCapacity ?? 3000)}{' '}
                            per SPPG. Radius satelit {fmt(data.settings.config?.radius ?? 3)} km, SPPG{' '}
                            {fmt(data.settings.config?.direct ?? 3)} km. Batas pasokan{' '}
                            {fmt(data.settings.config?.supplyMax ?? 40)} km. Garis peta menunjukkan
                            hubungan lokasi. Alokasi dan penghematan merupakan proyeksi Atlas.
                        </p>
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
