import { colors, fmt, levels, money, sum, type Data, type Level } from './types';
import type { Report } from './useReport';

type Props = Pick<Data, 'schools' | 'units' | 'list'>;
type Slice = { label: string; n: number; color: string };

export function DirectorySummary({
    tab,
    rows,
    schools,
    units,
    result,
}: {
    tab: number;
    rows: Props['list'];
    units: Props['units'];
    schools: Props['schools'];
    result: Report['result'];
}) {
    let stats: [string, string][], slices: Slice[], title: string;
    if (tab === 2) {
        const used = sum(units, (u) => u.used);
        const free = sum(units, (u) => u.remaining);
        stats = [
            ['SPPG eksisting', fmt(units.filter((u) => !u.proposed).length)],
            ['SPPG baru', fmt(units.filter((u) => u.proposed).length)],
            ['Memasok satelit', fmt(units.filter((u) => u.satellites.length).length)],
            ['Kapasitas per hari', fmt(sum(units, (u) => u.capacity))],
        ];
        title = 'Porsi per hari';
        slices = [
            { label: 'Terpakai', n: used, color: colors.sat },
            { label: 'Tersedia', n: free, color: '#9cafce' },
        ];
    } else if (tab === 1) {
        stats = [
            ['Sekolah', fmt(schools.length)],
            ['Murid sasaran', fmt(sum(schools, (s) => s.students))],
            ['Proyeksi garis lurus', fmt(schools.filter((s)=>s.estimatedAccess).length)+' SD'],
            ['Data murid tersedia', fmt(schools.filter((s) => !s.estimated).length) + ' SD'],
            ['Estimasi murid', fmt(schools.filter((s) => s.estimated).length) + ' SD'],
        ];
        title = 'Layanan sekolah';
        slices = [
            {
                label: 'Langsung',
                n: schools.filter((s) => s.status === 'direct').length,
                color: colors.unit,
            },
            {
                label: 'Dalam rencana',
                n: schools.filter((s) => s.status === 'plan').length,
                color: colors.sat,
            },
            {
                label: 'Belum dialokasikan',
                n: schools.filter((s) => s.status === 'check').length,
                color: colors.check,
            },
        ];
    } else {
        stats = [
            ['Satelit baru', fmt(rows.filter((x) => x.type === 'sat').length)],
            ['SPPG baru', fmt(rows.filter((x) => x.type === 'sppg').length)],
            ['Murid · ' + fmt(sum(rows, (r) => r.members.length)) + ' SD', fmt(result.people)],
            ['Investasi', money(result.cost)],
        ];
        title = 'Prioritas lokasi';
        slices = (Object.keys(levels) as Level[]).map((level) => ({
            label: levels[level],
            n: rows.filter((r) => r.level === level).length,
            color: colors[level],
        }));
    }
    const total = sum(slices, (s) => s.n);
    return (
        <div className="directorySummary" tabIndex={0}>
            <div className="stats">
                {stats.map(([k, v]) => (
                    <div key={k}>
                        <span>{k}</span>
                        <b>{v}</b>
                    </div>
                ))}
            </div>
            {total ? (
                <section>
                    <h3>{title}</h3>
                    <div aria-hidden="true" className="shareBar">
                        {slices
                            .filter((s) => s.n > 0)
                            .map((s) => (
                                <i key={s.label} style={{ background: s.color, flex: s.n }} />
                            ))}
                    </div>
                    <dl>
                        {slices.map(({ label, n, color }) => (
                            <div key={label}>
                                <dt>
                                    <i style={{ background: color }} />
                                    {label}
                                </dt>
                                <dd>
                                    {fmt(n)}
                                    <span>{fmt(Math.round((1000 * n) / total) / 10)}%</span>
                                </dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ) : (
                <div className="empty">Tidak ada hasil.</div>
            )}
        </div>
    );
}
