import { useMemo, useState } from 'react';
import { code, sum, type Data, type Kitchen } from './types';

export type ShippingFilter = 'all' | 'priced' | 'pending';
export function freightSummary(rows: Kitchen[]) {
    const sat = rows.filter((r) => r.type === 'sat');
    const priced = sat.filter((r) => r.monthly != null);
    return {
        count: sat.length,
        priced: priced.length,
        pending: sat.length - priced.length,
        monthly: priced.length ? sum(priced, (r) => r.monthly!) : null,
        kg: sat.length && sat.every((r) => r.kg != null) ? sum(sat, (r) => r.kg!) : null,
    };
}

export type ReportState = {
    query: string;
    type: string;
    phase: number;
    through: boolean;
};

const initial: ReportState = {
    query: '',
    type: '',
    phase: 0,
    through: false,
};

// The unit of investment is the kitchen. A matching school or supplier includes its entire kitchen once.
function scope(data: Data, kab: string, kec: string, text: string) {
    const q = text.trim().toLowerCase();
    const exact = /^[bks]\d+$/.test(q);
    const members = new Set(
        q && !exact
            ? data.schools
                  .filter((s) => [s.name, s.id, s.kec, s.kab].join(' ').toLowerCase().includes(q))
                  .map((s) => s.id)
            : [],
    );
    return data.list.filter((r) => {
        if ((kab && r.kab !== kab) || (kec && r.kec !== kec)) return false;
        if (!q) return true;
        const codes = [code(r), r.transfer, r.source, ...(r.replaced || [])];
        return exact
            ? codes.some((c) => c?.toLowerCase() === q)
            : [r.kab, r.kec, r.name, ...codes].join(' ').toLowerCase().includes(q) ||
                  r.members.some((id) => members.has(id));
    });
}
export function matchesKitchen(r: Kitchen, type: string): boolean {
    if (type === 'shared') return !!r.shared;
    if (type === 'cross') return !!r.shared?.origins?.some((o) => o.source !== r.source);
    if (type === 'survey' || type === 'access') {
        const pending = r.type === 'sat' && (r.checkAccess ?? r.mode === 'Cek akses');
        return pending && (type === 'access' || !!r.shared);
    }
    return !type || r.type === type;
}
const inPhase = (r: Kitchen, phase: number, through: boolean) =>
    !phase || (through ? r.phase <= phase : r.phase === phase);
export function useReport(
    data: Data,
    kab: string,
    kec: string,
    budget: boolean,
    startWithLogistics: boolean,
) {
    const [state, setState] = useState<ReportState>(() => ({
        ...initial,
        query: new URLSearchParams(location.search).get('cari') || '',
    }));
    const { query, type, phase, through } = state;
    const filter = (patch: Partial<ReportState>) => setState((old) => ({ ...old, ...patch }));
    const [shipping, setShipping] = useState<ShippingFilter | null>(startWithLogistics ? 'all' : null);
    const logistics = budget && shipping !== null;
    const access = logistics ? shipping : 'all';
    const clear = () => {
        filter(initial);
        if (logistics) setShipping('all');
    };
    const service = logistics ? 'sat' : type;
    const area = useMemo(() => scope(data, kab, kec, query), [data, kab, kec, query]);
    const choices = useMemo(
        () => area.filter((r) => inPhase(r, phase, through)),
        [area, phase, through],
    );
    const base = useMemo(
        () =>
            area.filter(
                (r) => matchesKitchen(r, service) &&
                    (access === 'all' || (access === 'priced' ? r.monthly != null : r.monthly == null)),
            ),
        [area, service, access],
    );
    const rows = useMemo(() => base.filter((r) => inPhase(r, phase, through)), [base, phase, through]);
    const filterKey = JSON.stringify([kab, kec, query, service, phase, through, logistics, access]);
    const groups = useMemo(
        () =>
            [0, ...new Set(data.list.map((x) => x.phase))].map((i) => {
                const list = base.filter((r) => inPhase(r, i, through));
                return {
                    i,
                    level: data.list.find((x) => x.phase === i)?.level,
                    count: list.length,
                    people: sum(list, (r) => r.pupils),
                    cost: sum(list, (r) => r.price),
                };
            }),
        [base, through, data],
    );
    const result = groups.find((g) => g.i === phase) ?? groups[0];
    const costs = useMemo(() => {
        let cost = 0;
        return rows.map((r) => (cost += r.price));
    }, [rows]);
    const existing = useMemo(() => {
        const suppliers = new Set(rows.filter((r) => r.type !== 'sppg').map((r) => r.source));
        return data.units.filter((u) => !u.proposed && suppliers.has(u.code));
    }, [rows, data]);
    const freight = useMemo(() => freightSummary(rows), [rows]);
    return {
        shippingView: shipping !== null,
        logistics,
        access,
        setShipping,
        freight,
        state,
        filter,
        clear,
        choices,
        rows,
        groups,
        result,
        costs,
        existing,
        filterKey,
    };
}
export type Report = ReturnType<typeof useReport>;
