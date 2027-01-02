import { useLayoutEffect, useRef, useState } from 'react';
import {
    Checkmark,
    ChevronDown,
    Close,
    Filter,
    Network_3,
    Delivery,
    Restaurant,
    Road,
    Flow,
    ChartNetwork,
    Location,
} from '@carbon/icons-react';
import { fmt, type Data } from './types';
import { matchesKitchen, type Report } from './useReport';

// The last two groups are overlapping subsets of satellite sites.
const choices = [
    { key: '', title: 'Semua layanan', short: 'Semua layanan', Icon: Filter, hint: '' },
    {
        key: 'sat',
        group: 'Jenis layanan',
        title: 'Satelit baru',
        short: 'Satelit baru',
        Icon: Network_3,
        hint: 'Termasuk satelit hasil penggabungan.',
    },
    {
        key: 'sppg',
        title: 'SPPG baru',
        short: 'SPPG baru',
        Icon: Restaurant,
        hint: 'Usulan pembangunan dapur pusat.',
    },
    {
        key: 'alih',
        title: 'SD dilayani SPPG eksisting',
        short: 'SPPG eksisting',
        Icon: Flow,
        hint: 'SPPG yang sudah ada menggantikan usulan dapur baru.',
    },
    {
        key: 'shared',
        group: 'Penggabungan klaster',
        title: 'Satelit gabungan',
        short: 'Satelit gabungan',
        Icon: ChartNetwork,
        hint: 'Satu satelit untuk dua atau tiga klaster.',
    },
    {
        key: 'cross',
        title: 'SPPG pemasok berubah',
        short: 'Pemasok berubah',
        Icon: Delivery,
        hint: 'Sebagian klaster berganti SPPG setelah digabung.',
    },
    {
        key: 'access',
        group: 'Rute pasok perlu diperiksa',
        title: 'Semua satelit yang perlu dicek',
        short: 'Rute belum pasti',
        Icon: Road,
        hint: 'Akses dari SPPG ke satelit belum terkonfirmasi.',
    },
    {
        key: 'survey',
        title: 'Rute satelit gabungan perlu dicek',
        short: 'Gabungan · cek rute',
        Icon: Location,
        hint: 'Hanya satelit gabungan yang akses pasoknya belum pasti.',
    },
];
export const filterTitle = (key: string) => choices.find((item) => item.key === key)?.title || '';
export function ServiceFilter({ report, data }: { report: Report; data: Data }) {
    const trigger = useRef<HTMLButtonElement>(null);
    const menu = useRef<HTMLDialogElement>(null);
    const [open, setOpen] = useState(false);
    const active = choices.find((c) => c.key === report.state.type) || choices[0];
    useLayoutEffect(() => {
        if (!open) return;
        const el = menu.current!;
        el.showModal();
        const position = () => {
            const box = trigger.current!.closest('.directoryhead')!.getBoundingClientRect();
            const origin = trigger.current!.getBoundingClientRect();
            const rect = el.getBoundingClientRect();
            const beside =
                origin.bottom + rect.height > innerHeight - 20 &&
                box.right + rect.width + 32 < innerWidth;
            const x = beside ? box.right + 12 : Math.max(10, box.left + 12);
            const y = beside ? origin.top - 44 : origin.bottom + 7;
            el.style.left = Math.min(innerWidth - rect.width - 10, x) + 'px';
            el.style.top = Math.max(10, Math.min(innerHeight - rect.height - 12, y)) + 'px';
        };
        position();
        el.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        window.addEventListener('resize', position);
        return () => window.removeEventListener('resize', position);
    }, [open]);
    return (
        <>
            <button
                type="button"
                ref={trigger}
                className="serviceTrigger"
                aria-haspopup="dialog"
                aria-expanded={open}
                title={active.title}
                data-active={!!active.key}
                onClick={() => setOpen(true)}
            >
                <span>{active.short}</span>
                <ChevronDown size={15} />
            </button>
            {open && (
                <dialog
                    className="serviceMenu"
                    ref={menu}
                    aria-label="Filter layanan"
                    onClose={() => setOpen(false)}
                    onClick={(e) => {
                        if (e.target === menu.current) menu.current!.close();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                            e.stopPropagation();
                            return;
                        }
                        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
                        e.preventDefault();
                        const list = Array.from(
                            e.currentTarget.querySelectorAll<HTMLButtonElement>(
                                '[data-service]:enabled',
                            ),
                        );
                        const i = list.indexOf(document.activeElement as HTMLButtonElement);
                        const next =
                            e.key === 'Home'
                                ? 0
                                : e.key === 'End'
                                  ? list.length - 1
                                  : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
                        list[next].focus();
                    }}
                >
                    <div>
                        {choices.map(({ key, Icon, title, group, hint }) => {
                            if (data.analysis && !['', 'sat', 'sppg'].includes(key)) return null;
                            if (key === 'alih' && !data.list.some((r) => r.type === 'alih'))
                                return null;
                            const count = report.choices.filter((r) => matchesKitchen(r, key)).length;
                            return (
                                <div key={key}>
                                    {group && <h4>{group}</h4>}
                                    <button
                                        type="button"
                                        data-service={key}
                                        aria-pressed={active.key === key}
                                        disabled={!!key && !count && key !== active.key}
                                        onClick={() => {
                                            report.filter({ type: key });
                                            menu.current!.close();
                                        }}
                                    >
                                        <Icon size={18} />
                                        <span>
                                            <strong>{title}</strong>
                                            {hint && <small>{hint}</small>}
                                        </span>
                                        <b>{fmt(count)}</b>
                                        {active.key === key && <Checkmark size={16} />}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </dialog>
            )}
        </>
    );
}

export function ResultBar({
    heading,
    summary,
    clear,
}: {
    heading: string;
    summary: string;
    clear: () => void;
}) {
    return (
        <div className="resultBar">
            <Filter size={18} />
            <span role="status" aria-atomic="true">
                <b>{heading}</b>
                <small>{summary}</small>
            </span>
            <button title="Hapus filter" aria-label="Hapus filter" onClick={clear}>
                <Close size={17} />
            </button>
        </div>
    );
}
