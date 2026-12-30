import { router } from '@inertiajs/react';
import { Delivery, Building, ChevronRight } from '@carbon/icons-react';
import { fmt, type Kitchen } from './types';
import { freightSummary, type Report } from './useReport';
import type { OpenStudy } from './StudyPanel';

export function monthlyCost(value: number | null) {
    return value == null ? 'Belum dihitung' : 'Rp' + fmt(value);
}
export function BudgetViews({ report }: { report: Report }) {
    const { logistics, setShipping } = report;
    const select = (showShipping: boolean) => {
        if (logistics === showShipping) return;
        setShipping(showShipping ? 'all' : null);
        const url = new URL(window.location.href);
        if (showShipping) url.searchParams.set('tab', 'logistik');
        else url.searchParams.delete('tab');
        router.replace({ url: url.pathname + url.search, preserveState: true, preserveScroll: true });
    };
    return (
        <div className="budgetViews" role="group" aria-label="Tampilan anggaran">
            <button aria-pressed={!logistics} onClick={() => select(false)}>
                <Building size={16} />
                Pembangunan
            </button>
            <button aria-pressed={logistics} onClick={() => select(true)}>
                <Delivery size={17} />
                Logistik
            </button>
        </div>
    );
}
export function Logistics({ report, study }: { report: Report; study: OpenStudy }) {
    const {
        freight: f,
        rows,
        access,
        setShipping,
        state: { phase, through },
    } = report;
    const modes = new Map<string, Kitchen[]>();
    for (const r of rows) {
        const key = r.monthly == null ? 'Cek akses' : r.mode || 'Moda lainnya';
        if (!modes.has(key)) modes.set(key, []);
        modes.get(key)!.push(r);
    }
    return (
        <section className="freight" aria-label="Estimasi logistik">
            <div className="sectionTitle">
                <h3>Estimasi logistik</h3>
                <button className="link" onClick={() => study('tarif')}>
                    Tarif wilayah <ChevronRight />
                </button>
            </div>
            <div className="subtotal" aria-live="polite">
                <span>{f.pending ? 'Subtotal' : 'Biaya'} per bulan</span>
                <strong>{f.count ? monthlyCost(f.monthly) : '—'}</strong>
                <small>
                    {f.count
                        ? fmt(f.priced) + ' dari ' + fmt(f.count) + ' satelit terhitung'
                        : 'Tidak ada satelit'}
                </small>
            </div>
            <div className="freightFacts">
                <div>
                    <span>Bahan baku / bulan</span>
                    <b>{f.kg == null ? '—' : fmt(f.kg) + ' kg'}</b>
                </div>
                <div>
                    <span>Perlu cek akses</span>
                    <b>{fmt(f.pending)} satelit</b>
                </div>
            </div>
            <div className="sectionTitle">
                <h3>Moda pengiriman</h3>
                {(phase !== 0 || through || report.state.query || access !== 'all') && (
                    <button className="link clearFilters" onClick={report.clear}>
                        Atur ulang
                    </button>
                )}
            </div>
            <div className="freightRows">
                {[...modes]
                    .sort((a, b) => Number(a[1][0].monthly == null) - Number(b[1][0].monthly == null))
                    .map(([mode, items]) => {
                        const part = freightSummary(items);
                        return (
                            <div key={mode}>
                                <span>
                                    {mode}
                                    <small>
                                        {fmt(items.length)} satelit
                                        {part.kg != null ? ' · ' + fmt(part.kg) + ' kg' : ''}
                                    </small>
                                </span>
                                <b className={part.monthly == null ? 'unpriced' : ''}>
                                    {monthlyCost(part.monthly)}
                                </b>
                            </div>
                        );
                    })}
            </div>
            <div className="shippingFilter" role="group" aria-label="Status estimasi">
                {(
                    [
                        ['all', 'Semua'],
                        ['priced', 'Terhitung'],
                        ['pending', 'Cek akses'],
                    ] as const
                ).map(([key, title]) => (
                    <button key={key} aria-pressed={access === key} onClick={() => setShipping(key)}>
                        {title}
                    </button>
                ))}
            </div>
            <button className="link islandFreight" onClick={() => study('logistik')}>
                Rincian wilayah dan lintas pulau <ChevronRight />
            </button>
        </section>
    );
}
