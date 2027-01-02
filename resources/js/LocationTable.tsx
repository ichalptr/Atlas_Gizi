import { useEffect, useRef, useState } from 'react';
import {
    CenterToFit,
    ChevronLeft,
    ChevronRight,
    Close,
    Download,
    Maximize,
    Minimize,
    Search,
    Table,
} from '@carbon/icons-react';
import { fmt, money, kind, kinds, code, label, levels, colors, supplyLabel, serviceLabel, type Point } from './types';
import type { Report } from './useReport';
import './location-table.css';

type Props = {
    items: Point[];
    checked?: string;
    reason?: React.ReactNode;
    tab: number;
    section: string;
    report: Report;
    selected: Point | null;
    region: string;
    search: string;
    changeSearch: (q: string) => void;
    visit: (point: Point, focusMap: boolean) => void;
    close: () => void;
    exportRows: () => void;
};
const pageSize = 50;
export default function LocationTable({
    items,
    checked,
    reason,
    tab,
    section,
    report,
    selected,
    region,
    search,
    changeSearch,
    visit,
    close,
    exportRows,
}: Props) {
    const dialog = useRef<HTMLDialogElement>(null),
        body = useRef<HTMLDivElement>(null);
    const [full, setFull] = useState(false);
    const [page, setPage] = useState(() =>
        Math.floor(Math.max(0, selected ? items.indexOf(selected) : 0) / pageSize),
    );
    const start = page * pageSize,
        end = Math.min(start + pageSize, items.length);
    const freight = report.logistics,
        budget = section === 'anggaran';
    const heading =
        tab === 1
            ? 'Sekolah'
            : tab === 2
              ? 'SPPG'
              : freight
                ? 'Logistik'
                : budget
                  ? 'Anggaran'
                  : section === 'analisis'
                    ? 'Analisis'
                    : 'Lokasi';
    // Base widths in pixels. The table distributes any extra space across the columns.
    const columns: Record<string, number> =
        tab === 1
            ? { Sekolah: 280, NPSN: 108, Murid: 100, Layanan: 132, Semester: 144, 'Status ODS': 140 }
            : tab === 2
              ? { SPPG: 300, Jenis: 136, Terpakai: 104, Kapasitas: 106, Sisa: 84, Satelit: 84 }
              : freight
                ? {
                      Satelit: 280,
                      Pemasok: 104,
                      Fase: 64,
                      Moda: 150,
                      'Kg/bulan': 104,
                      'Biaya/bulan': 150,
                  }
                : {
                      Lokasi: 255,
                      Jenis: 124,
                      Fase: 56,
                      Prioritas: 164,
                      SD: 46,
                      Murid: 66,
                      Pemasok: 88,
                      Investasi: 112,
                      ...(budget ? { Kumulatif: 148 } : {}),
                  };
    useEffect(() => {
        const el = dialog.current!;
        el.showModal();
        body.current?.querySelector('tr.current')?.scrollIntoView({ block: 'center' });
        return () => el.close();
    }, []);
    function flip(n: number) {
        setPage(n);
        if (body.current) body.current.scrollTop = 0;
    }
    return (
        <dialog
            ref={dialog}
            className={'locationTable' + (full ? ' full' : '')}
            aria-labelledby="location-heading"
            onCancel={(e) => {
                e.preventDefault();
                close();
            }}
            onClick={(e) => {
                if (e.target === dialog.current) close();
            }}
            onKeyDown={(e) => {
                if (
                    e.key.toLowerCase() === 't' &&
                    !(e.target instanceof HTMLInputElement) &&
                    !e.ctrlKey &&
                    !e.metaKey &&
                    !e.altKey
                ) {
                    e.preventDefault();
                    close();
                }
            }}
        >
            <div className="tableSheet">
                <header>
                    <h2 id="location-heading">
                        <Table size={18} />
                        {heading}
                        <small>{fmt(items.length)}</small>
                    </h2>
                    <label className="tableSearch">
                        <Search size={16} />
                        <input
                            type="search"
                            aria-label="Cari dalam tabel"
                            placeholder="Cari nama atau kode"
                            value={search}
                            onChange={(e) => {
                                flip(0);
                                changeSearch(e.target.value);
                            }}
                        />
                    </label>
                    <div className="tableCommands">
                        <button
                            aria-label="Ekspor tabel"
                            title="Ekspor seluruh hasil"
                            onClick={exportRows}
                        >
                            <Download size={17} />
                            <span>CSV</span>
                        </button>
                        <button
                            aria-label={full ? 'Perkecil tabel' : 'Perbesar tabel'}
                            title={full ? 'Perkecil tabel' : 'Perbesar tabel'}
                            onClick={() => setFull((v) => !v)}
                        >
                            {full ? <Minimize size={17} /> : <Maximize size={17} />}
                        </button>
                        <button aria-label="Tutup tabel" title="Tutup tabel (Esc)" onClick={close}>
                            <Close size={19} />
                        </button>
                    </div>
                </header>
                <div className="tableBody" ref={body}>
                    <table>
                        <thead>
                            <tr>
                                {Object.entries(columns).map(([title, width]) => (
                                    <th key={title} scope="col" style={{ width }}>
                                        {title}
                                    </th>
                                ))}
                                <th aria-label="Fokus di peta" />
                            </tr>
                        </thead>
                        <tbody>
                            {items.slice(start, end).map((x, i) => (
                                <tr key={code(x)} className={x === selected ? 'current' : ''}>
                                    <td>
                                        <button onClick={() => visit(x, false)} title={label(x)}>
                                            {'id' in x ? '' : code(x) + ' · '}
                                            {label(x)}
                                        </button>
                                        <small title={x.kec + ' · ' + x.kab}>
                                            {x.kec} · {x.kab}
                                        </small>
                                    </td>
                                    {'id' in x ? (
                                        <>
                                            <td>{x.id}</td>
                                            <td>
                                                {fmt(x.students)}
                                                {x.estimated ? ' (est.)' : ''}
                                            </td>
                                            <td>{serviceLabel(x)}{x.estimatedAccess && <small>Proyeksi garis lurus</small>}</td>
                                            <td>{x.semester || 'Belum tersedia'}</td>
                                            <td>
                                                {checked ? 'Aktif' : 'Belum diperiksa'}
                                                {x.confirmSite && <small>Cek lokasi</small>}
                                            </td>
                                        </>
                                    ) : 'used' in x ? (
                                        <>
                                            <td>{kinds[kind(x)]}</td>
                                            <td>{fmt(x.used)}</td>
                                            <td>{fmt(x.capacity)}</td>
                                            <td>{fmt(x.remaining)}</td>
                                            <td>{fmt(x.satellites.length)}</td>
                                        </>
                                    ) : freight ? (
                                        <>
                                            <td>{x.source}</td>
                                            <td>{x.phase}</td>
                                            <td title={x.access}>{x.mode}</td>
                                            <td>{x.kg == null ? '—' : fmt(x.kg)}</td>
                                            <td>
                                                {x.monthly == null
                                                    ? 'Belum dihitung'
                                                    : 'Rp' + fmt(x.monthly)}
                                            </td>
                                        </>
                                    ) : (
                                        <>
                                            <td>{x.shared ? 'Satelit gabungan' : kinds[x.type]}</td>
                                            <td>{x.phase}</td>
                                            <td>
                                                <i style={{ background: colors[x.level] }} />
                                                {levels[x.level]}{x.score == null ? '' : ' · ' + fmt(x.score)}
                                            </td>
                                            <td>{x.members.length}</td>
                                            <td>{fmt(x.pupils)}</td>
                                            <td>{supplyLabel(x)}</td>
                                            <td>{money(x.price)}</td>
                                            {budget && <td>{money(report.costs[start + i])}</td>}
                                        </>
                                    )}
                                    <td>
                                        <button
                                            className="tableFocus"
                                            aria-label={'Fokus di peta ' + code(x)}
                                            title="Fokus di peta"
                                            onClick={() => visit(x, true)}
                                        >
                                            <CenterToFit size={17} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {!items.length && (
                        <p className="noResults">{reason || 'Tidak ada hasil untuk filter ini.'}</p>
                    )}
                </div>
                <footer>
                    <span>
                        {region}
                        {tab === 0 &&
                            (freight
                                ? ' · ' +
                                  (report.freight.monthly == null
                                      ? 'Ongkir belum dihitung'
                                      : 'Rp' + fmt(report.freight.monthly) + '/bulan')
                                : ' · ' +
                                  fmt(report.result.people) +
                                  ' murid · ' +
                                  money(report.result.cost))}
                    </span>
                    <div>
                        <button
                            aria-label="Halaman sebelumnya"
                            disabled={!page}
                            onClick={() => flip(page - 1)}
                        >
                            <ChevronLeft />
                        </button>
                        <span aria-live="polite">
                            {fmt(items.length ? start + 1 : 0)}–{fmt(end)} dari {fmt(items.length)}
                        </span>
                        <button
                            aria-label="Halaman berikutnya"
                            disabled={end === items.length}
                            onClick={() => flip(page + 1)}
                        >
                            <ChevronRight />
                        </button>
                    </div>
                </footer>
            </div>
        </dialog>
    );
}
