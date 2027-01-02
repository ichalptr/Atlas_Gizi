export type Level = 'urgent' | 'high' | 'medium' | 'low' | 'check';
export const levels = { urgent: 'Sangat tinggi', high: 'Tinggi', medium: 'Sedang', low: 'Rendah', check: 'Perlu verifikasi' };
export const kinds = {
    sat: 'Satelit baru',
    sppg: 'SPPG baru',
    alih: 'SD dilayani SPPG eksisting',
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
    rank: number | null;
    score: number | null;
    priorityDistance?: number | null;
    price: number;
    pupils: number;
    members: string[];
    monthly: number | null;
    mode: string | null;
    sourceDistance?: number;
    access?: string;
    checkAccess?: boolean;
    kg?: number;
    replaced?: string[];
    economics?: {
        portion: number;
        isolated?: number;
        projected?: boolean;
        supplyBlocked?: boolean;
        bounded?: boolean;
        satellites?: number;
        alternativeDelta: number | null;
        breakEven?: number;
    };
    shared?: {
        codes: string[];
        origins?: { code: string; source: string; pupils: number; price: number; lat: number; lon: number }[];
        saving: number;
        trips: Record<
            string,
            { minutes: number; roadKm: number; accessM: number; path: [number, number][] }
        >;
    };
    note?: string;
    maxMinutes?: number;
    water?: boolean;
    via?: [number,number][];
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
    travelMinutes?: number;
    roadMeters?: number;
    estimatedAccess?: boolean;
    walkMeters?: number;
    footJunction?: [number, number];
    footLine?: [number, number][];
    footTrail?: [number, number][];
    reason?: string;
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
export interface NetworkCost {
    sppg: number;
    sat: number;
    pupils: number;
    sd: number;
    same: boolean;
    monthly: number;
    capital: number;
    total: number;
    sea: number;
}
type CostSnapshot = { capital: number; recurring: number; distribution: number; present: number };
type EconomicInputs = { discount: number; delivery: number; fixed: number };
export interface Data {
    analysis?: {
        config?: Record<string, number>;
        projection?: {
            economy?: EconomicInputs & {
                days: number;
                before: CostSnapshot;
                after: CostSnapshot;
                changes: {
                    removed: string[];
                    origin?: string;
                    name: string;
                    saving: number;
                    assignments: {id: string; to: string}[];
                    supplies: {satellite: string; to: string}[];
                }[];
            };
            before: Pick<NetworkCost, 'total' | 'sd' | 'pupils' | 'capital' | 'monthly' | 'sat' | 'sppg'>;
            mapped: Pick<NetworkCost, 'total' | 'sd' | 'pupils' | 'capital' | 'monthly' | 'sat' | 'sppg'>;
            baseDirect: {sd:number; pupils:number};
            speed:number; detour:number; projected:number; projectedPupils:number;
            targetPupils:number; screened:number;
        };
        months: number;
        capacity: number;
        minutes: number;
        directKm: number;
        satKm: number;
        maxCargo: number;
        access: number;
        rejected: {boundary: number; status: number; road: number; isolated: number};
        comparisons: {
            land: string;
            selected: NetworkCost;
            satellite: NetworkCost;
            local: NetworkCost;
            crossing?: {km:number; kg:number; links:number; boat:number; drone:number; flights:number};
        }[];
    };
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
        economy?: Partial<EconomicInputs>;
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
    primaryId: number;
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
export function supplyLabel(x: Kitchen) {
    if (x.type !== 'sat') return x.transfer ? x.transfer + ' → ' + x.source : 'Langsung';
    const previous = new Set(x.shared?.origins?.map((origin) => origin.source));
    previous.delete(x.source);
    return previous.size ? [...previous].join(', ') + ' → ' + x.source : x.source;
}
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
export function schoolStatus(s: School) {
    if (s.status === 'check') return 'Sasaran belum dialokasikan';
    if (s.estimatedAccess) return 'Proyeksi akses';
    return s.status === 'direct' ? 'Langsung dari SPPG' : 'Dalam rencana';
}
export function serviceLabel(s: School) {
    return s.status === 'check' ? 'Belum dialokasikan' : s.service || '—';
}
export function download(name: string, header: string[], rows: (string | number | undefined | null)[][]) {
    const csv = [header, ...rows]
        .map((row) =>
            row
                .map((v) => {
                    const s = String(v ?? '');
                    return '"' + (typeof v === 'string' && /^[=+@\-\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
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
