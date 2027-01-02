import { ServiceFilter } from './ServiceFilter';
import { NetworkReview } from './NetworkReview';
import { BudgetViews, Logistics } from './Logistics';
import type { OpenStudy } from './StudyPanel';
import { useState } from 'react';
import { Search } from '@carbon/react';
import { ChevronRight, ChevronDown, CenterToFit } from '@carbon/icons-react';
import { fmt, money, levels, colors, code, label, type Data, type Point } from './types';
import type { Report } from './useReport';
type Options = { data: Data; report: Report; budget: boolean };
export function PlanningFilters({ data, report, budget, list }: Options & { list: boolean }) {
    const {
        state: { query, phase, through, type },
        filter,
    } = report;
    return (
        <>
            {budget && <BudgetViews report={report} />}
            <div className="directoryhead">
                <Search
                    id="lookup"
                    size="md"
                    labelText="Cari lokasi"
                    placeholder="Cari lokasi, kode, atau SD"
                    value={query}
                    onChange={(e) => filter({ query: e.target.value })}
                    onClear={() => filter({ query: '' })}
                    closeButtonLabelText="Hapus"
                />
                <div className="pair">
                    {report.logistics ? (
                        <select
                            aria-label="Fase logistik"
                            value={phase}
                            onChange={(e) => filter({ phase: Number(e.target.value) })}
                        >
                            {report.groups.map((g) => (
                                <option key={g.i} value={g.i}>
                                    {!g.i
                                        ? 'Semua fase'
                                        : through && g.i > 1
                                          ? 'Fase 1–' + g.i
                                          : 'Fase ' + g.i}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <ServiceFilter data={data} report={report} />
                    )}
                    {list && !report.logistics ? (
                        <select
                            aria-label="Fase daftar"
                            value={phase ? (through ? 't' : 'p') + phase : ''}
                            onChange={(e) =>
                                filter({
                                    phase: Number(e.target.value.slice(1)),
                                    through: e.target.value.startsWith('t'),
                                })
                            }
                        >
                            <option value="">Semua fase</option>
                            {report.groups.slice(1).map(({ i }) => (
                                <option key={'p' + i} value={'p' + i}>
                                    Fase {i}
                                </option>
                            ))}
                            {report.groups.slice(1).map(({ i }) => (
                                <option key={'t' + i} value={'t' + i}>
                                    Hingga fase {i}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <select
                            aria-label="Cakupan fase"
                            value={through ? 'through' : 'only'}
                            onChange={(e) => filter({ through: e.target.value === 'through' })}
                        >
                            <option value="only">{budget ? 'Per fase' : 'Per tingkat'}</option>
                            <option value="through">Kumulatif</option>
                        </select>
                    )}
                </div>
            </div>
        </>
    );
}

export function Planning({ data, report, budget, study, kab, kec }: Options & { study: OpenStudy; kab:string; kec:string }) {
    const {
        state: { query, phase, through, type },
        filter,
        clear,
        result,
        rows,
    } = report;
    const sat = rows.filter((r) => r.type === 'sat').length,
        newUnit = rows.filter((r) => r.type === 'sppg').length;
    const [tools, toggle] = useState(false);
    const actions: [Parameters<OpenStudy>[0], string][] = data.analysis ? [['bobot', 'Bobot prioritas']] : [
              ['pasokan', 'Pasokan satelit'],
              ['jarak', 'Pusat berdekatan'],
              ['3t', 'Wilayah 3T'],
              ['layanan', 'Audit layanan'],
              ['akses', 'Akses jalan'],
              ['bobot', 'Bobot prioritas'],
          ];
    return (
        <div className="planFilter">
            {report.logistics ? (
                <Logistics report={report} study={study} />
            ) : (
                <>
                    {!budget && data.analysis && <NetworkReview data={data} kab={kab} kec={kec} query={query}/>}
                    {budget && <div className="investment" aria-live="polite">
                        <small>Investasi pembangunan</small>
                        <strong>{money(result.cost)}</strong>
                        <div className="investmentBar" aria-hidden="true">
                           {(['sat','sppg','alih'] as const).map(t=><i key={t} style={{flex:rows.filter(r=>r.type===t).reduce((v,r)=>v+r.price,0),background:colors[t]}}/>)}
                        </div>
                        <span><i style={{background:colors.sat}}/>{fmt(sat)} satelit</span>
                        <span><i style={{background:colors.sppg}}/>{fmt(newUnit)} SPPG baru</span>
                        {result.count>sat+newUnit && <span>{fmt(result.count-sat-newUnit)} alih layanan</span>}
                    </div>}
                    <div className="sectionTitle">
                        <h3>{budget ? 'Fase pembangunan' : 'Prioritas lokasi'}</h3>
                        {(!!phase || query || type || through) && (
                            <button className="link clearFilters" onClick={clear}>
                                Atur ulang
                            </button>
                        )}
                    </div>
                    <div
                        className={'groups' + (budget ? ' phases' : '')}
                        role="group"
                        aria-label={budget ? 'Fase pembangunan' : 'Prioritas lokasi'}
                    >
                        {report.groups.map(({ i, level, count, people, cost }) => {
                            const title = !i
                                ? 'Semua'
                                : through && i > 1
                                  ? 'Fase 1–' + i
                                  : budget
                                    ? 'Fase ' + i
                                    : levels[level!];
                            const fraction =
                                (budget ? cost : count) /
                                ((budget ? report.groups[0].cost : report.groups[0].count) || 1);
                            return (
                                <button
                                    key={i}
                                    disabled={!count && !!i && phase !== i}
                                    aria-pressed={phase === i}
                                    onClick={() => filter({ phase: phase === i ? 0 : i })}
                                >
                                    <span>
                                        <i style={{ background: level ? colors[level] : '#5267df' }} />
                                        {title}
                                    </span>
                                    <b>{budget ? money(cost) : fmt(count) + ' lokasi'}</b>
                                    <span className="track">
                                        <span
                                            style={{
                                                width: fraction * 100 + '%',
                                                background: level ? colors[level] : '#5267df',
                                            }}
                                        />
                                    </span>
                                    <small>
                                        {budget ? fmt(count) + ' lokasi' : fmt(people) + ' murid'}
                                    </small>
                                </button>
                            );
                        })}
                    </div>
                    {!budget && <div className="subtotal" aria-live="polite">
                        <span>Cakupan usulan</span>
                        <strong>{fmt(result.people) + ' murid'}</strong>
                        <small>
                            {fmt(sat)} satelit · {fmt(newUnit)} SPPG baru
                            {result.count > sat + newUnit
                                ? ' · ' + fmt(result.count - sat - newUnit) + ' SPPG eksisting mengambil alih'
                                : ''}
                        </small>
                    </div>}
                    <div className="planActions">
                        <button
                            className="reportTools"
                            aria-expanded={budget ? undefined : tools}
                            onClick={() => budget ? study('tarif') : toggle(!tools)}
                        >
                            {budget ? <>Tarif wilayah <ChevronRight /></> : <>Analisis lanjutan <ChevronDown /></>}
                        </button>
                    </div>
                    {tools && !budget && (
                        <div className="shortcuts">
                            <small>
                                Bobot {data.settings.profile} · {fmt(data.held)} {data.analysis ? 'SD' : 'klaster'} belum dialokasikan se-NTT
                            </small>
                            {actions.map(([key, t]) => (
                                <button key={key} onClick={() => study(key)}>
                                    {t}
                                    <ChevronRight />
                                </button>
                            ))}
                        </div>
                    )}
                </>
            )}
            {!rows.length && <div className="reportEmpty">Tidak ada lokasi yang sesuai.</div>}
        </div>
    );
}

export function FocusButton({
    point,
    active,
    toggle,
    className,
}: {
    point: Point;
    active: boolean;
    toggle: (p: Point) => void;
    className: 'cross';
}) {
    const title = active ? 'Keluar dari fokus' : 'Fokus di peta';
    return (
        <button
            type="button"
            className={className + ' focusAction'}
            title={title + ' · ' + code(point)}
            aria-label={'Fokus di peta ' + code(point) + ' · ' + label(point)}
            aria-pressed={active}
            onClick={(e) => {
                e.stopPropagation();
                toggle(point);
            }}
        >
            <CenterToFit size={18} />
        </button>
    );
}
