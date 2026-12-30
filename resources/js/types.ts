export type Level = 'urgent' | 'high' | 'medium' | 'low';
export const levels = { urgent: 'Sangat tinggi', high: 'Tinggi', medium: 'Sedang', low: 'Rendah' };
export const kinds = {
    sat: 'Satelit baru',
    sppg: 'SPPG baru',
    alih: 'Alih layanan',
    school: 'SD',
    unit: 'SPPG eksisting',
    newUnit: 'SPPG baru',
    check: 'Perlu verifikasi',
};
export const colors = {
    urgent: '#da1e28',
    high: '#e05c08',
    medium: '#8a6600',
    low: '#007d79',
    sat: '#007d79',
    alih: '#79501f',
    sppg: '#6929c4',
    school: '#198038',
    unit: '#805418',
    newUnit: '#6929c4',
    check: '#ad6813',
    count: '#0f62fe',
};
export interface Site {
    name: string;
    kab: string;
    kec: string;
    lat: number;
    lon: number;
}
export interface Kitchen extends Site {
    code: string;
    source: string;
    transfer?: string;
    type: 'sat' | 'sppg' | 'alih';
    phase: number;
    level: Level;
    rank: number;
    score: number;
    price: number;
    pupils: number;
    members: string[];
    monthly: number | null;
    mode: string | null;
    sourceDistance?: number;
    access?: string;
    kg?: number;
    replaced?: string[];
    shared?: {
        codes: string[];
        saving: number;
        trips: Record<
            string,
            { minutes: number; roadKm: number; accessM: number; path: [number, number][] }
        >;
    };
    note?: string;
}
export interface School extends Site {
    id: string;
    students: number;
    estimated: boolean;
    semester?: string;
    confirmSite?: boolean;
    coLocated?: string[];
    service?: string;
    distance: number | null;
    status: 'plan' | 'direct' | 'check';
}
export interface Unit extends Site {
    code: string;
    proposed: boolean;
    proxy: boolean;
    remaining: number;
    used: number;
    capacity: number;
    direct: number;
    satellites: string[];
}
export type Point = Kitchen | School | Unit;
export interface Audit {
    key: string;
    code: string;
    name: string;
    kab: string;
    active: boolean;
    n: number;
    reason?: string;
    strict?: boolean;
    max?: number;
    overTime?: number;
    overRadius?: number;
    move?: { code: string; n: number; from: string; to: string };
    parts: { code: string; n: number; count: number; spare: number }[];
}
export interface Data {
    verification?: {
        date: string;
        active: number;
        checked: number;
        excluded: number;
        reasons: Record<string, number>;
        discrepancies: string[];
    };
    inactiveSchools?: { id: string; name: string; kab: string; kec: string; status: string }[];
    schools: School[];
    units: Unit[];
    list: Kitchen[];
    audit: Audit[];
    settings: {
        sat: number;
        hub: number;
        profile: string;
        transfers: string[];
        custom?: number[];
        config?: Record<string, number>;
        depot?: number | null;
        log?: Record<string, number | string | boolean | null>;
        rates?: {
            kab: string;
            district: string;
            sat: number | null;
            log: Record<string, number | string | boolean | null> | null;
        }[];
    };
    held: number;
    weights: number[];
}
export interface Props {
    id: number;
    section: string;
    plans: { id: number; name: string }[];
}
export const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
export const money = (n: number) =>
    'Rp' +
    (n >= 1000000 && n % 10000 === 0
        ? fmt(n / 1000000) + ' triliun'
        : n >= 1000
          ? fmt(n / 1000) + ' miliar'
          : fmt(n) + ' juta');
export const code = (x: Point) => ('id' in x ? x.id : x.code);
export const kind = (x: Point) =>
    'type' in x
        ? x.type
        : 'id' in x
          ? x.status === 'check'
              ? 'check'
              : 'school'
          : x.proposed
            ? 'newUnit'
            : 'unit';
export const title = (s: string) => s.replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
export const label = (x: Point) => ('used' in x && !x.proposed ? 'SPPG ' + x.name : title(x.name));
export const sum = <T>(a: T[], fn: (x: T) => number) => a.reduce((v, x) => v + fn(x), 0);
export function download(name: string, header: string[], rows: (string | number | undefined | null)[][]) {
    const csv = [header, ...rows]
        .map((row) =>
            row
                .map((v) => {
                    const s = String(v ?? '');
                    return '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
                })
                .join(','),
        )
        .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'Atlas-' + name + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
