import { Close, Location, Network_3, Restaurant, WarningAlt } from '@carbon/icons-react';
import { fmt, type Data } from './types';
import type { Report } from './useReport';

type Target = 'schools' | 'sat' | 'sppg' | 'check';

export function PhaseTimeline({
    report,
    region,
    clearRegion,
}: {
    report: Report;
    region: string;
    clearRegion: () => void;
}) {
    const { phase, through } = report.state;
    const phases = report.groups.slice(1).sort((a, b) => a.i - b.i);
    const index = phases.findIndex((g) => g.i === phase);
    const position = index === -1 ? phases.length - 1 : index;
    const label = index === -1 ? 'Semua fase' : (through ? 'Hingga fase ' : 'Fase ') + phase;
    const choose = (i: number) => report.filter({ phase: phases[i].i, through: true });
    return (
        <section className="phaseTimeline" aria-label="Proyeksi pembangunan">
            {region && (
                <button
                    className="phaseRegion"
                    onClick={clearRegion}
                    aria-label={'Hapus filter wilayah ' + region}
                >
                    <Location size={15} />
                    {region}
                    <Close size={15} />
                </button>
            )}
            <header>
                <strong>{label}</strong>
                <span aria-live="polite">
                    {fmt(report.result.count)} lokasi · {fmt(report.result.people)} murid
                </span>
                <button
                    onClick={() => report.filter({ phase: 0, through: false })}
                    disabled={!phase && !through}
                >
                    Semua
                </button>
            </header>
            <input
                type="range"
                min="0"
                max={phases.length - 1}
                value={position}
                style={
                    { '--progress': (position / (phases.length - 1)) * 100 + '%' } as React.CSSProperties
                }
                aria-label="Kumulatif hingga fase"
                aria-valuetext={label}
                onChange={(e) => choose(Number(e.target.value))}
            />
            <div>
                {phases.map(({ i }, j) => (
                    <button
                        key={i}
                        aria-label={'Hingga fase ' + i}
                        aria-pressed={phase === i && through}
                        onClick={() => choose(j)}
                    >
                        Fase {i}
                    </button>
                ))}
            </div>
        </section>
    );
}

export function CoverageRing({ value, total }: { value: number; total: number }) {
    const ratio = total ? value / total : 0;
    return (
        <span className="coverageRing" aria-hidden="true">
            <svg viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="20" fill="none" stroke="var(--track)" strokeWidth="4.5" />
                <circle
                    cx="24"
                    cy="24"
                    r="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    pathLength="100"
                    strokeDasharray={ratio * 100 + ' 100'}
                    transform="rotate(-90 24 24)"
                />
            </svg>
            <strong>{total ? Math.round(ratio * 100) + '%' : '–'}</strong>
        </span>
    );
}

export function MapSummary({ data, select }: { data: Data; select: (target: Target) => void }) {
    const total = data.schools.length;
    const waiting = data.schools.filter((s) => s.status === 'check').length;
    const metrics = [
        ['sat', 'Satelit baru', data.list.filter((r) => r.type === 'sat').length, Network_3],
        ['sppg', 'SPPG baru', data.list.filter((r) => r.type === 'sppg').length, Restaurant],
        ['check', 'SD tertunda', waiting, WarningAlt],
    ] as const;
    return (
        <div className="mapTotals" role="group" aria-label="Ringkasan NTT">
            <button
                onClick={() => select('schools')}
                title="Buka ringkasan sekolah, termasuk proyeksi akses"
            >
                <CoverageRing value={total - waiting} total={total} />
                <span>
                    <small>SD teralokasi</small>
                    <b>
                        {fmt(total - waiting)} <em>/ {fmt(total)}</em>
                    </b>
                </span>
            </button>
            {metrics.map(([key, title, n, Icon]) => (
                <button
                    key={key}
                    className={'metric-' + key}
                    onClick={() => select(key)}
                    title={'Lihat daftar ' + title.toLowerCase()}
                >
                    <i>
                        <Icon size={18} />
                    </i>
                    <span>
                        <small>{title}</small>
                        <b>{fmt(n)}</b>
                    </span>
                </button>
            ))}
        </div>
    );
}
