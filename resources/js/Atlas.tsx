import { ServiceFilter, ResultBar, filterTitle } from './ServiceFilter';
import { useMeasure } from './measurement/Measure';
import { Divider, useWorkspace, type MapMemory } from './Workspace';
import { useRef, useState, useMemo, useEffect, useLayoutEffect, lazy, Suspense } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { Button, Search, InlineLoading } from '@carbon/react';
import {
    Settings,
    Download,
    Checkmark,
    WarningAlt,
    Map as MapIcon,
    Location,
    Wallet,
    ChartColumn,
    DataBase,
    Grid,
    Education,
    UserMultiple,
    Delivery,
    Menu,
    Moon,
    Light,
    ChevronLeft,
    Restaurant,
    Network_3,
    Close,
} from '@carbon/icons-react';
import {
    type Props,
    sum,
    supplyLabel,
    type Data,
    type Point,
    colors,
    levels,
    kinds,
    fmt,
    money,
    code,
    kind,
    label,
    download,
    schoolStatus,
    serviceLabel,
} from './types';
import { Inspector, Controls } from './Panels';
import { StudyPanel, type OpenStudy, type Study } from './StudyPanel';
import Reports from './Reports';
import LocationTable from './LocationTable';
import { DirectorySummary } from './DirectorySummary';
import { Planning, PlanningFilters, FocusButton } from './Planning';
import { monthlyCost } from './Logistics';
import { useReport } from './useReport';
import { MapSummary, PhaseTimeline } from './MapSummary';
const Distribution = lazy(() => import('./Distribution'));
const nav = [
    ['peta', 'Peta distribusi', MapIcon],
    ['analisis', 'Analisis lokasi', ChartColumn],
    ['anggaran', 'Anggaran', Wallet],
    ['wilayah', 'Ikhtisar NTT', Grid],
    ['data', 'Sumber data', DataBase],
] as const;
const noDirect: Data['schools'] = [];
const tabs = ['Klaster', 'Sekolah', 'SPPG'];
const unique = (values: string[]) =>
    Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id'));
export default function Atlas(props: Props) {
    const { id } = props;
    const [state, setState] = useState<{ id: number; data: Data } | null>(null),
        [error, setError] = useState(false);
    const [saved, setSaved] = useState<number>();
    useEffect(() => {
        if (!saved || state?.id !== saved) return;
        const timer = window.setTimeout(() => setSaved(undefined), 3600);
        return () => window.clearTimeout(timer);
    }, [saved, state?.id]);
    useEffect(() => {
        const c = new AbortController();
        setError(false);
        fetch('/plans/' + id, { signal: c.signal })
            .then((r) => {
                if (!r.ok) throw Error();
                return r.json();
            })
            .then((data) => setState({ data, id }))
            .catch(() => {
                if (!c.signal.aborted) setError(true);
            });
        return () => c.abort();
    }, [id]);
    if (error)
        return (
            <div className="loader">
                <p>Data gagal dimuat.</p>
                <Button onClick={() => location.reload()}>Coba lagi</Button>
            </div>
        );
    if (!state || state.id !== id)
        return (
            <div className="loader">
                <InlineLoading description="Memuat Atlas Gizi…" />
            </div>
        );
    return <Dashboard key={id} {...props} data={state.data} saved={saved === id} onSaved={setSaved} />;
}
function Dashboard({ data, id, primaryId, section, saved, onSaved }: Props & { data: Data; saved: boolean; onSaved: (id: number) => void }) {
    const query = new URLSearchParams(location.search);
    const desk = useWorkspace();
    const [dark, setDark] = useState(() => {
        const preferred = matchMedia('(prefers-color-scheme: dark)').matches;
        try {
            const saved = localStorage.getItem('atlas.theme');
            return saved ? saved === 'dark' : preferred;
        } catch {
            return preferred;
        }
    });
    function changeTheme(value: boolean) {
        setDark(value);
        try {localStorage.setItem('atlas.theme',value?'dark':'light');} catch { /* Session only */ }
    }
    const measure = useMeasure();
    const { dir, setDir } = desk;
    const mapMemory = useRef<MapMemory>({});
    const [kab, setKab] = useState(query.get('kab') || ''),
        [kec, setKec] = useState(query.get('kec') || '');
    const planning = section === 'analisis' || section === 'anggaran';
    const inStudio = planning || section === 'peta';
    const report = useReport(data, kab, kec, section === 'anggaran', query.get('tab') === 'logistik');
    const [directoryQuery, setDirectoryQuery] = useState('');
    const [unitView, setUnitView] = useState('');
    const [schoolScope, setSchoolScope] = useState('');
    const checkSchools = schoolScope === 'check';
    const [highlight, highlightLocation] = useState<Point | null>(null);
    const [mapHover, highlightRow] = useState<Point | null>(null);
    const [exported, markExport] = useState(false);
    useEffect(() => {
        if (!exported) return;
        const timeout = window.setTimeout(() => markExport(false), 2200);
        return () => clearTimeout(timeout);
    }, [exported]);
    const [directoryTab, chooseDirectoryTab] = useState(query.get('tab') === 'sppg' ? 2 : 0);
    const tab = planning ? 0 : directoryTab;
    const q = tab ? directoryQuery : report.state.query;
    const setQ = (s: string) => (tab ? setDirectoryQuery(s) : report.filter({ query: s }));
    const { type, phase, through } = report.state;
    const [priority, setPriority] = useState(section === 'analisis');
    const [limit, setLimit] = useState(60);

    const [viewport, setViewport] = useState({ w: innerWidth, h: innerHeight });
    useEffect(() => {
        const update = () => setViewport({ w: innerWidth, h: innerHeight });
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    const [showSummary, viewDirectory] = useState(planning);
    const recordList = useRef<HTMLDivElement>(null);
    const recordScroll = useRef(0);

    const [history, remember] = useState<{ point: Point; network: boolean }[]>([]);
    const initialRoute =
        section === 'peta' && query.has('cari') && report.rows.length === 1 && report.rows[0].shared
            ? report.rows[0]
            : null;
    const [network, setNetwork] = useState(!!initialRoute);
    const [tableOpen, setTableOpen] = useState(false);
    const [menu, setMenu] = useState(false);
    const [focus, setFocus] = useState<Point | null>(null);
    const [detail, setDetail] = useState<Point | null>(initialRoute);
    const [panel, setPanel] = useState<'settings' | null>(null);
    const withDir = dir && !(detail && viewport.w < 1190 && !desk.mobile);
    const width = Math.min(desk.width, detail ? viewport.w - 800 : viewport.w - 380);
    const filterKey = tab ? JSON.stringify([id, kab, kec, tab, q, unitView, schoolScope]) : report.filterKey;
    const params = new URLSearchParams({ plan: String(id) });
    if (kab) params.set('kab', kab);
    if (kec) params.set('kec', kec);
    const url = (key: string) =>
        '/' + key + '?' + params + (key === 'anggaran' && report.shippingView ? '&tab=logistik' : '');
    const [tool, setTool] = useState<Study | null>(null);
    const study: OpenStudy = (key, locationCode) => setTool({ key, locationCode });
    const page = nav.find((n) => n[0] === section)!;
    const regions = useMemo(() => unique(data.schools.map((x) => x.kab)), [data]);
    const districts = useMemo(
        () =>
            unique(
                [...data.schools, ...data.units].filter((x) => !kab || x.kab === kab).map((s) => s.kec),
            ),
        [data, kab],
    );
    const phases = useMemo(() => Array.from(new Set(data.list.map((x) => x.phase))), [data]);
    const chosen = useMemo(() => {
        const here = (x: Point) => (!kab || x.kab === kab) && (!kec || x.kec === kec);
        const needle = q.trim().toLowerCase();
        const matches = (x: Point) =>
            !needle ||
            [
                x.name,
                x.kab,
                x.kec,
                code(x),
                'source' in x ? x.source : '',
                'transfer' in x ? x.transfer : '',
            ]
                .join(' ')
                .toLowerCase()
                .includes(needle);
        const exact = /^[bks]\d+$/i.test(needle);
        const schools = data.schools.filter((x) =>
            here(x) && matches(x) && (!schoolScope || (checkSchools ? x.status === 'check' : x.estimatedAccess)));
        const rows = report.rows;
        const suppliers = new Set(rows.map((r) => r.source));

        const direct = data.schools.filter((s) => s.status === 'direct' && here(s));
        const pending = schools.filter((s) => s.status === 'check');
        for (const s of direct) if (s.service) suppliers.add(s.service);
        const areaUnits = data.units.filter((u) => here(u) || (!u.proposed && suppliers.has(u.code)));
        const existing = areaUnits.filter((u) => !u.proposed);
        const units = areaUnits.filter(
            (x) =>
                (!unitView ||
                    (unitView === 'new'
                        ? x.proposed
                        : unitView === 'existing'
                          ? !x.proposed
                          : x.satellites.length > 0)) &&
                (exact ? x.code.toLowerCase() === needle : matches(x)),
        );

        return {
            areaUnits,
            existing,
            direct,
            pending,
            rows,
            schools,
            units,
            items: ([rows, schools, units] as Point[][])[tab],
        };
    }, [data, kab, kec, q, tab, report.rows, unitView, checkSchools, schoolScope]);
    const { schools, units, items } = chosen;
    // Show coverage gaps in Distribution without counting them as funded sites.
    const pending = !planning && tab === 0 && !priority && !type && !phase && (!q.trim() || !items.length)
        ? chosen.pending : noDirect;
    // Inactive NPSNs are searchable evidence, never locations or beneficiaries.
    const excluded =
        !planning && tab === 1 && !items.length && q.trim().length >= 4
            ? data.inactiveSchools?.filter(
                  (s) =>
                      (!kab || s.kab === kab) &&
                      (!kec || s.kec === kec) &&
                      (s.id === q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase())),
              )
            : null;
    const reason = excluded?.length ? (
        <span className="omittedSchools">
            <strong>NPSN tidak aktif</strong>
            {excluded.map((s) => (
                <a
                    key={s.id}
                    target="_blank"
                    rel="noreferrer"
                    href={'https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + s.id}
                >
                    {s.id} · {s.name} ↗
                    <small>
                        {s.status} · {s.kec}, {s.kab}
                    </small>
                </a>
            ))}
        </span>
    ) : null;
    const rows = inStudio
        ? report.rows
        : data.list.filter((r) => (!kab || kab === r.kab) && (!kec || kec === r.kec));
    function reset() {
        report.clear();
        setSchoolScope('');
        setUnitView('');
        setDirectoryQuery('');
        setFocus(null);
    }
    function chooseKab(s: string) {
        setKab(s);
        setKec('');
        reset();
    }
    function chooseTab(i: number) {
        setSchoolScope('');
        setDirectoryQuery('');
        setFocus(null);
        setUnitView('');
        chooseDirectoryTab(i);
        if (i) setPriority(false);
    }
    const priorKey = useRef({ section, filterKey });
    useEffect(() => {
        const old = priorKey.current;
        priorKey.current = { section, filterKey };
        if (old.section === section && old.filterKey !== filterKey) {
            dismiss();
            setFocus(null);
        }
        setLimit(60);
        recordScroll.current = 0;
        highlightLocation(null);
        highlightRow(null);
        recordList.current?.scrollTo(0, 0);
    }, [section, filterKey]);
    useEffect(() => {
        setMenu(false);
        viewDirectory(planning);
        setTableOpen(false);
        setPanel(null);
        if (!inStudio) {
            measure.close();
            dismiss();
            setFocus(null);
        }
        if (desk.mobile) setDir(section === 'anggaran' && !detail);
        else if (planning) setDir(true);
    }, [section]);
    const lastSection = useRef(section);
    useEffect(() => {
        if (lastSection.current !== section) setPriority(section === 'analisis');
        lastSection.current = section;
    }, [section]);
    function dismiss() {
        setNetwork(false);
        remember([]);
        setDetail(null);
    }
    function inspect(p: Point) {
        if (measure.active) {
            if (desk.mobile) setDir(false);
            measure.pick([p.lon, p.lat], p, true);
            return;
        }
        if (focus && p !== focus) setFocus(null);
        if (desk.mobile) setDir(false);
        remember([]);
        setNetwork(false);
        setDetail(p);
    }
    function follow(p: Point) {
        if (detail) remember((h) => [...h.slice(-15), { point: detail, network }]);
        setNetwork(false);
        setDetail(p);
    }
    function goBack() {
        setDetail(history.at(-1)?.point || null);
        setNetwork(history.at(-1)?.network ?? false);
        remember((h) => h.slice(0, -1));
    }
    function openDirectory() {
        if (desk.mobile || innerWidth < 1190) dismiss();
        setDir(true);
        desk.expand(false);
        requestAnimationFrame(() => document.getElementById(planning ? 'lookup' : 'query')?.focus());
    }
    useEffect(() => {
        if (!inStudio) return;
        const key = (e: KeyboardEvent) => {
            if (tool || panel || tableOpen || document.querySelector('.serviceMenu[open]') || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey)
                return;
            if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
                if (e.key.toLowerCase() === 't') {
                    e.preventDefault();
                    setTableOpen(true);
                    return;
                }
                if (e.key === '/') {
                    e.preventDefault();
                    openDirectory();
                }
            }
            if (e.key !== 'Escape' || document.querySelector('.layerList')) return;
            if (menu) setMenu(false);
            else if (measure.active) measure.close();
            else if (desk.mobile && dir) setDir(false);
            else if (desk.wide) desk.expand(false);
            else if (detail) dismiss();
            else if (focus) setFocus(null);
        };
        document.addEventListener('keydown', key);
        return () => document.removeEventListener('keydown', key);
    });
    function show(p: Point) {
        if (desk.mobile) setDir(false);
        setFocus(p);
        dismiss();
    }
    function toggleFocus(p: Point) {
        if (focus === p) {
            dismiss();
            setFocus(null);
        } else show(p);
    }
    const selected = detail || focus;
    const visibleLimit =
        selected && !showSummary && withDir ? Math.max(limit, items.indexOf(selected) + 1) : limit;
    // Restore the sidebar position when switching between the summary and list.
    useLayoutEffect(() => {
        if (!recordList.current) return;
        const list = recordList.current;
        if (visibleLimit > limit) setLimit(visibleLimit + 30);
        list.scrollTop = recordScroll.current;
        const active = list.querySelector<HTMLElement>('article.selected');
        if (active) {
            const row = active.getBoundingClientRect(),
                box = list.getBoundingClientRect();
            if (row.top < box.top || row.bottom > box.bottom)
                list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
        }
    }, [showSummary, withDir, selected, items, planning]);

    useEffect(() => {
        highlightLocation(null);
        highlightRow(null);
    }, [withDir, showSummary, detail, focus, tableOpen, panel]);

    function csv() {
        if (!tableOpen) markExport(true);
        if (section === 'peta' && tab === 1)
            return download(
                'sekolah',
                [
                    'NPSN',
                    'Nama',
                    'Kabupaten',
                    'Kecamatan',
                    'Murid',
                    'Estimasi',
                    'Layanan',
                    'Status ODS',
                    'Diperiksa',
                    'Catatan',
                    'Jalur termasuk akses (m)',
                    'Jalan kaki (m)',
                    'Estimasi (menit)',
                    'Status alokasi',
                    'Jarak lurus (km)',
                ],
                schools.map((s) => [
                    s.id,
                    s.name,
                    s.kab,
                    s.kec,
                    s.students,
                    s.estimated ? 'Ya' : 'Tidak',
                    s.status === 'check' ? '' : s.service,
                    data.verification ? 'Aktif' : '',
                    data.verification?.date,
                    s.reason ?? (s.status === 'check' && s.service ? 'Klaster sementara ' + s.service : s.estimatedAccess ? 'Proyeksi garis lurus · cek jalur' : s.confirmSite ? 'Cek lokasi' : ''),
                    s.roadMeters,
                    s.walkMeters,
                    s.travelMinutes,
                    schoolStatus(s),
                    s.distance,
                ]),
            );
        if (section === 'peta' && tab === 2)
            return download(
                'sppg',
                ['Kode', 'Nama', 'Kabupaten', 'Kecamatan', 'Status', 'Kapasitas', 'Terpakai', 'Sisa'],
                units.map((u) => [
                    u.code,
                    u.name,
                    u.kab,
                    u.kec,
                    u.proposed ? 'Baru' : 'Eksisting',
                    u.capacity,
                    u.used,
                    u.remaining,
                ]),
            );
        let total = 0;
        download(
            'rencana',
            [
                'Kode',
                'Jenis',
                'Nama',
                'Kabupaten',
                'Kecamatan',
                'Fase',
                'Skor',
                'SD',
                'Murid',
                'SPPG',
                'Pembangunan Rp',
                'Kumulatif Rp',
                'Logistik Rp/bulan',
                'Moda',
                'Lintang',
                'Bujur',
                'Bahan baku kg/bulan',
                'Akses',
                'Klaster asal',
                'Potensi hemat Rp',
                'Estimasi terlama (menit)',
                'Status lokasi',
            ],
            rows.map((r) => [
                r.code,
                kinds[r.type],
                r.name,
                r.kab,
                r.kec,
                r.phase,
                r.score,
                r.members.length,
                r.pupils,
                r.source,
                r.price * 1e6,
                (total += r.price * 1e6),
                r.monthly,
                r.mode,
                r.lat,
                r.lon,
                r.kg,
                r.access,
                r.shared?.codes.join(' + '),
                r.shared ? r.shared.saving * 1e6 : null,
                r.shared ? Math.max(...Object.values(r.shared.trips).map((t) => t.minutes)) : r.maxMinutes,
                r.shared ? 'Titik survei bersama' : null,
            ]),
        );
    }
    const archived = primaryId !== id;
    const conditional = data.audit.filter((item) => item.active && !item.strict);
    const late = sum(conditional, (a) => a.overTime || 0);
    const primary = new URLSearchParams(params);
    primary.delete('plan');
    const currentHref = '/' + section + (primary.size ? '?' + primary : '');
    const filterNames = [
        kec || kab,
        q.trim() && '“' + q.trim() + '”',
        tab === 0 && !report.logistics && type && filterTitle(type),
        tab === 0 && !!phase && (through ? 'Hingga fase ' : 'Fase ') + phase,
        tab === 1 && checkSchools && 'Belum dialokasikan',
        tab === 1 && schoolScope === 'estimated' && 'Proyeksi garis lurus',
        tab === 2 && ({ existing: 'SPPG eksisting', new: 'SPPG baru', supply: 'Pemasok satelit' } as Record<string, string>)[unitView],
        report.logistics && report.access !== 'all' && (report.access === 'pending' ? 'Tarif belum tersedia' : 'Tarif tersedia'),
    ].filter(Boolean).join(' · ');
    const overview = !detail && !focus && !desk.wide && (
        section === 'anggaran' && !report.logistics && !type && !q.trim() && report.groups[0].count && phases.length > 1 ? (
            <PhaseTimeline report={report} region={kec || kab} clearRegion={()=>chooseKab('')}/>
        ) :
        filterNames ? (
            <ResultBar heading={filterNames}
                summary={!items.length && pending.length
                    ? '0 usulan · ' + fmt(pending.length) + ' SD perlu verifikasi'
                    : fmt(items.length) + [' lokasi', ' SD', ' SPPG'][tab] +
                    (tab === 2 ? ' · ' + fmt(sum(units, u => u.remaining)) + ' porsi tersisa'
                        : ' · ' + fmt(tab === 1 ? sum(schools, s => s.students) : report.result.people) + ' murid')}
                clear={() => chooseKab('')} />
        ) : section === 'peta' && !tab && !showSummary ? (
            <MapSummary data={data} select={(target) => {
                if (target === 'schools' || target === 'check') {
                    chooseTab(1);
                    setSchoolScope(target === 'check' ? 'check' : '');
                    viewDirectory(target === 'schools');
                } else {
                    report.filter({type:target});
                    viewDirectory(false);
                }
                setDir(true);
            }}/>
        ) : null
    );
    const regionFields = (
        <div className="pair">
            <select
                aria-label="Kabupaten atau kota"
                value={kab}
                onChange={(e) => chooseKab(e.target.value)}
            >
                <option value="">Kabupaten/kota</option>
                {regions.map((x) => (
                    <option key={x}>{x}</option>
                ))}
            </select>
            <select
                aria-label="Kecamatan"
                value={kec}
                onChange={(e) => {
                    setKec(e.target.value);
                    reset();
                }}
            >
                <option value="">Kecamatan</option>
                {districts.map((x) => (
                    <option key={x}>{x}</option>
                ))}
            </select>
        </div>
    );

    const navLinks = nav.map(([k, t, Icon]) => (
        <Link
            key={k}
            href={url(k)}
            preserveState
            title={t}
            onClick={() => setMenu(false)}
            aria-current={section === k ? 'page' : undefined}
        >
            <Icon size={20} />
            <span>{k === 'peta' ? 'Peta' : k === 'analisis' ? 'Analisis' : k==='wilayah' && viewport.w>=1024 ? 'Ikhtisar' : k==='data' && viewport.w>=1024 ? 'Sumber' : t}</span>
        </Link>
    ));
    const inspector = detail && (
        <Inspector
            network={network}
            setNetwork={setNetwork}
            docked={inStudio}
            key={kind(detail) + code(detail)}
            previous={history.length ? goBack : undefined}
            point={detail}
            study={study}
            data={data}
            close={dismiss}
            show={show}
            open={follow}
        />
    );

    return (
        <main className={dark ? 'atlas theme-dark' : 'atlas'}>
            <Head title={page[1] + ' · Atlas Gizi'} />
            <header className="top">
                <button className="hamburger" aria-label="Navigasi" onClick={() => setMenu(!menu)}>
                    <Menu size={20} />
                </button>
                <Link className="brand" href={url('peta')} preserveState>
                    <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
                        <rect width="36" height="36" rx="10" fill="#2059ef"/>
                        <path d="M6 12 14 8v16l-8 4z" fill="#fff"/>
                        <path d="m14 8 8 4v16l-8-4z" fill="#8bbcff"/>
                        <path d="m22 12 8-4v16l-8 4z" fill="#fff"/>
                        <path d="M18 22c-2-3-6-6-6-10a6 6 0 1 1 12 0c0 4-4 7-6 10Z" fill="#2059ef" stroke="#2059ef" strokeWidth="2"/>
                        <circle cx="18" cy="12" r="3" fill="#fff"/>
                    </svg>
                    <span>
                        Atlas <b>Gizi</b>
                    </span>
                    <i>NTT</i>
                    <small className="currentMode">
                        {section === 'peta'
                            ? 'Peta'
                            : section === 'analisis'
                              ? 'Analisis'
                              : section === 'anggaran'
                                ? 'Anggaran'
                                : page[1]}
                    </small>
                </Link>
                <nav>{navLinks}</nav>
                {viewport.w >= 1024 && (
                    <div className="areaPath">
                        <Location size={18}/>
                        <strong>Nusa Tenggara Timur</strong>
                        {inStudio && regionFields}
                    </div>
                )}
                <div className="actions">
                    <button className="themeSwitch" aria-label={dark ? 'Gunakan tema terang' : 'Gunakan tema gelap'}
                        title={dark ? 'Tema terang' : 'Tema gelap'} onClick={()=>changeTheme(!dark)}>
                        {dark ? <Light size={19}/> : <Moon size={18}/>}
                    </button>
                    <button
                        className="configure"
                        title="Pengaturan"
                        aria-label="Pengaturan"
                        onClick={() => setPanel('settings')}
                    >
                        <Settings size={18} />
                        <span>Pengaturan</span>
                    </button>
                    <Button
                        className="export"
                        aria-label={exported ? 'CSV siap' : 'Ekspor'}
                        title="Ekspor CSV"
                        renderIcon={exported ? Checkmark : Download}
                        onClick={csv}
                    >
                        <span aria-live="polite">{exported ? 'CSV siap' : 'Ekspor'}</span>
                    </Button>
                </div>
            </header>
            {saved && <div className="savedFeedback" role="status"><Checkmark /> Perhitungan selesai · {fmt(data.list.length)} lokasi</div>}
            {(archived || !!conditional.length) && (
                <div className="archiveNotice" role="status">
                    <WarningAlt size={16} />
                    <span>{conditional.length ? 'Simulasi bersyarat' : 'Versi terdahulu'}
                        {late > 0 ? ' · ' + late + ' SD melebihi 20 menit' : ''}</span>
                    {archived && <Link href={currentHref}>Buka hasil utama →</Link>}
                </div>
            )}
            {menu && (
                <>
                    <div className="shade" onClick={() => setMenu(false)} />
                    <nav className="mobileNav">{navLinks}</nav>
                </>
            )}
            {inStudio ? (
                <div
                    className={[
                        'workspace',
                        'studio',
                        planning ? 'reportMode' : '',
                        desk.wide ? 'isWide' : '',
                        detail ? 'inspecting' : '',
                        withDir ? 'hasDir' : '',
                    ].join(' ')}
                    style={
                        {
                            '--directory': width + 'px',
                        } as React.CSSProperties
                    }
                >
                    {withDir && <div className="screen" onClick={() => setDir(false)} />}
                    {withDir && (
                        <aside className="directory">
                            {!desk.mobile && <Divider desk={desk} />}
                            <div className="region">
                                <div className="heading">
                                    <h2>
                                        {viewport.w<1024 && <Location size={19} />}
                                        {viewport.w>=1024 || planning ? page[1] : 'Nusa Tenggara Timur'}
                                    </h2>
                                    <button
                                        title="Tutup direktori"
                                        aria-label="Tutup direktori"
                                        onClick={() => setDir(false)}
                                    >
                                        {desk.mobile ? <Close /> : <ChevronLeft />}
                                    </button>
                                </div>
                                {viewport.w < 1024 && regionFields}
                            </div>
                            {planning ? (
                                <PlanningFilters
                                    budget={section === 'anggaran'}
                                    report={report}
                                    data={data}
                                    list={!showSummary}
                                />
                            ) : (
                                <>
                                    <div className="tabs" role="group" aria-label="Kategori lokasi">
                                        {tabs.map((name, i) => (
                                            <button
                                                key={i}
                                                aria-pressed={tab === i}
                                                onClick={() => chooseTab(i)}
                                            >
                                                {i === 0 ? <Network_3 size={15} /> : i === 1 ? <Education size={15} /> : <Restaurant size={15} />}
                                                {name}
                                                {i === 2 && (
                                                    <em title="Termasuk usulan baru dan SPPG yang memasok wilayah ini">
                                                        {fmt(chosen.areaUnits.length)}
                                                    </em>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="directoryhead">
                                        <Search
                                            id="query"
                                            size="md"
                                            labelText="Cari lokasi"
                                            placeholder={
                                                [
                                                    'Cari dapur, sekolah, atau kode',
                                                    'Cari SD atau NPSN',
                                                    'Cari SPPG atau desa',
                                                ][tab]
                                            }
                                            value={q}
                                            onChange={(e) => setQ(e.target.value)}
                                            onClear={() => setQ('')}
                                            closeButtonLabelText="Hapus"
                                        />
                                        {tab === 0 && (
                                            <div className="pair">
                                                <select
                                                    aria-label="Fase kumulatif"
                                                    value={phase ? (through ? 't' : 'p') + phase : ''}
                                                    onChange={(e) =>
                                                        report.filter({
                                                            phase: Number(e.target.value.slice(1)),
                                                            through: e.target.value.startsWith('t'),
                                                        })
                                                    }
                                                >
                                                    <option value="">Semua fase</option>
                                                    {phases.map((i) => (
                                                        <option key={i} value={'p' + i}>
                                                            Fase {i}
                                                        </option>
                                                    ))}
                                                    {phases.map((i) => (
                                                        <option key={i} value={'t' + i}>
                                                            Hingga fase {i}
                                                        </option>
                                                    ))}
                                                </select>
                                                {priority ? (
                                                    <select
                                                        aria-label="Prioritas"
                                                        value={
                                                            phase && !through
                                                                ? report.groups.find(g => g.i === phase)?.level ?? ''
                                                                : ''
                                                        }
                                                        onChange={(e) =>
                                                            report.filter({
                                                                phase:
                                                                    report.groups.find(g => g.level === e.target.value)?.i ?? 0,
                                                                through: false,
                                                            })
                                                        }
                                                    >
                                                        <option value="">Semua tingkat</option>
                                                        {Object.entries(levels).filter(([k]) => report.groups.some(g => g.level === k)).map(([k, v]) => (
                                                            <option key={k} value={k}>
                                                                {v}
                                                            </option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <ServiceFilter report={report} data={data} />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    {tab === 1 && (
                                        <select aria-label="Status layanan" value={schoolScope}
                                            onChange={(e) => setSchoolScope(e.target.value)}>
                                            <option value="">Semua sekolah</option>
                                            {data.analysis?.projection && <option value="estimated">Proyeksi garis lurus</option>}
                                            <option value="check">Belum dialokasikan</option>
                                        </select>
                                    )}
                                    {tab === 2 && (
                                        <select
                                            aria-label="Jenis SPPG"
                                            value={unitView}
                                            onChange={(e) => setUnitView(e.target.value)}
                                        >
                                            <option value="">Semua SPPG</option>
                                            <option value="existing">Eksisting</option>
                                            <option value="new">Usulan baru</option>
                                            <option value="supply">Memasok satelit</option>
                                        </select>
                                    )}
                                </>
                            )}
                            <div className="directoryViews">
                                <div role="tablist" aria-label="Tampilan direktori">
                                    {['Ringkasan', 'Daftar'].map((name, i) => {
                                        const active = showSummary === (i === 0);
                                        return (
                                            <button
                                                key={name}
                                                type="button"
                                                role="tab"
                                                id={'dir-tab-' + i}
                                                aria-selected={active}
                                                tabIndex={active ? 0 : -1}
                                                aria-controls="directoryContent"

                                                onClick={() => viewDirectory(i === 0)}
                                                onKeyDown={(e) => {
                                                    if (
                                                        ![
                                                            'ArrowRight',
                                                            'ArrowLeft',
                                                            'Home',
                                                            'End',
                                                        ].includes(e.key)
                                                    )
                                                        return;
                                                    e.preventDefault();
                                                    const next =
                                                        e.key === 'Home'
                                                            ? 0
                                                            : e.key === 'End'
                                                              ? 1
                                                              : 1 - i;
                                                    viewDirectory(next === 0);
                                                    document.getElementById('dir-tab-' + next)?.focus();
                                                }}
                                            >
                                                {name}
                                                {i === 1 && <em>{fmt(items.length)}</em>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            <div
                                id="directoryContent"
                                role="tabpanel"
                                aria-labelledby={showSummary ? 'dir-tab-0' : 'dir-tab-1'}
                            >
                                {showSummary ? (
                                    planning ? (
                                        <Planning
                                            kab={kab}
                                            kec={kec}
                                            budget={section === 'anggaran'}
                                            report={report}
                                            data={data}
                                            study={study}
                                        />
                                    ) : (
                                        <DirectorySummary
                                            tab={tab}
                                            rows={rows}
                                            schools={schools}
                                            units={units}
                                            result={report.result}
                                        />
                                    )
                                ) : (
                                    <div
                                        ref={recordList}
                                        className="records"
                                        onScroll={(e) => {
                                            const n = e.currentTarget;
                                            recordScroll.current = n.scrollTop;
                                            if (
                                                n.scrollHeight - n.scrollTop - n.clientHeight < 250 &&
                                                limit < items.length
                                            )
                                                setLimit((l) => l + 60);
                                        }}
                                    >
                                        {items.slice(0, visibleLimit).map((x, i) => (
                                            <article
                                                key={code(x)}
                                                className={selected === x ? 'selected' : mapHover === x ? 'fromMap' : ''}
                                                onPointerEnter={(e) => { if (e.pointerType === 'mouse') highlightLocation(x); }}
                                                onPointerLeave={() => highlightLocation(null)}
                                                onFocus={(e) => { if (e.target.matches(':focus-visible')) highlightLocation(x); }}
                                                onBlur={() => highlightLocation(null)}
                                            >
                                                <button className="record" onClick={() => inspect(x)}
                                                    title={measure.active ? 'Pilih sebagai titik ' + (measure.points?.length ? 'B' : 'A') : undefined}>
                                                    <div className="line">
                                                        <strong>
                                                            <span className="codeLabel">{code(x)}</span>
                                                            {'type' in x
                                                                ? ' · Fase ' +
                                                                  x.phase +
                                                                  ' · ' +
                                                                  (x.shared
                                                                      ? 'Satelit gabungan'
                                                                      : kinds[x.type])
                                                                : ''}
                                                        </strong>
                                                        {'type' in x ? (
                                                            <span className={'priority ' + x.level}>
                                                                <i
                                                                    style={{
                                                                        background: colors[x.level],
                                                                    }}
                                                                />
                                                                {levels[x.level]}
                                                                {section === 'analisis' && x.score != null &&
                                                                    ' · ' + fmt(x.score)}
                                                            </span>
                                                        ) : (
                                                            <span>{kinds[kind(x)]}</span>
                                                        )}
                                                    </div>
                                                    <b>{label(x)}</b>
                                                    <small>
                                                        {x.kec} · {x.kab}
                                                    </small>
                                                    <span className="minis">
                                                        {'type' in x ? (
                                                            <>
                                                                <Education />
                                                                {x.members.length} SD <i />
                                                                <UserMultiple />
                                                                {fmt(x.pupils)} murid
                                                                <i />
                                                                <Delivery />
                                                                {supplyLabel(x)}
                                                            </>
                                                        ) : 'id' in x ? (
                                                            fmt(x.students) +
                                                            (x.estimated ? '*' : '') +
                                                            ' murid · ' +
                                                            serviceLabel(x) +
                                                            (x.estimatedAccess ? ' · proyeksi' : '') +
                                                            (x.travelMinutes == null ? '' : ' · ' + x.travelMinutes + ' mnt')
                                                        ) : (
                                                            fmt(x.used) +
                                                            ' / ' +
                                                            fmt(x.capacity) +
                                                            ' porsi'
                                                        )}
                                                    </span>
                                                    {'type' in x && section === 'anggaran' && (
                                                        <span className="line recordAmount">
                                                            {report.logistics ? (
                                                                <>
                                                                    <span title={x.access}>
                                                                        {x.mode} ·{' '}
                                                                        {x.kg == null
                                                                            ? '—'
                                                                            : fmt(x.kg) + ' kg'}
                                                                    </span>
                                                                    <strong
                                                                        className={
                                                                            x.monthly == null
                                                                                ? 'unpriced'
                                                                                : ''
                                                                        }
                                                                    >
                                                                        {monthlyCost(x.monthly)}
                                                                        {x.monthly != null && '/bln'}
                                                                    </strong>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <strong>{money(x.price)}</strong>
                                                                    <span>
                                                                        Total {money(report.costs[i])}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </span>
                                                    )}
                                                </button>
                                                <FocusButton
                                                    point={x}
                                                    active={focus === x}
                                                    toggle={toggleFocus}
                                                    className="cross"
                                                />
                                            </article>
                                        ))}
                                        {!items.length && (
                                            <div className="empty">
                                                {pending.length ? (
                                                    <>
                                                        Belum ada usulan dalam rencana.
                                                        <button className="link" onClick={() => {
                                                            chooseTab(1);
                                                            setDirectoryQuery(q);
                                                            setSchoolScope('check');
                                                        }}>
                                                            Lihat {fmt(pending.length)} SD yang perlu verifikasi
                                                        </button>
                                                    </>
                                                ) : reason || 'Tidak ada hasil.'}
                                                {!planning &&
                                                    tab === 0 &&
                                                    q.trim() &&
                                                    units.length > 0 && (
                                                        <button
                                                            className="link"
                                                            onClick={() => {
                                                                chooseTab(2);
                                                                setQ(q);
                                                            }}
                                                        >
                                                            Lihat {fmt(units.length)} SPPG
                                                        </button>
                                                    )}
                                                <button className="link" onClick={() => chooseKab('')}>
                                                    Atur ulang filter
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </aside>
                    )}
                    <div className="mapArea">
                        <Suspense
                            fallback={
                                <div className="loader">
                                    <InlineLoading description="Memuat peta…" />
                                </div>
                            }
                        >
                            <Distribution
                                dark={dark}
                                setDark={changeTheme}
                                measure={measure}
                                data={data}
                                overview={overview}
                                highlight={measure.points?.some(({pos}) =>
                                    pos[0] === highlight?.lon && pos[1] === highlight.lat
                                ) ? null : highlight}
                                onHighlight={highlightRow}
                                selected={detail}
                                preview={detail && (network || ('id' in detail && (detail.estimatedAccess || detail.footJunction))) ? detail : null}
                                wide={desk.wide}
                                toggleWide={() => desk.expand(!desk.wide)}
                                directoryVisible={withDir}
                                openDirectory={openDirectory}
                                openTable={() => setTableOpen(true)}
                                region={kec || kab || (planning ? 'Filter' : 'Cari lokasi')}
                                mode={section}
                                memory={mapMemory.current}
                                filterKey={filterKey}
                                items={items}
                                tab={tab}
                                context={!planning && !!(kab || kec) && !q.trim() && !type && !phase}
                                existing={tab === 1 && schoolScope ? [] :
                                    planning || (tab === 0 && type) ? report.existing : chosen.existing}
                                direct={planning || (tab === 0 && type) ? noDirect : chosen.direct}
                                pending={pending}
                                focus={focus}
                                reset={() => {
                                    dismiss();
                                    setFocus(null);
                                    delete mapMemory.current.beforeSelection;
                                }}
                                priority={priority}
                                setPriority={(v) => {
                                    if (tab !== 0) chooseTab(0);
                                    setPriority(v);
                                }}
                                open={network ? follow : inspect}
                            />
                        </Suspense>
                    </div>

                    {inspector}
                    {tableOpen && (
                        <LocationTable
                            items={items}
                            reason={reason}
                            checked={data.verification?.date}
                            selected={selected}
                            section={section}
                            tab={tab}
                            report={report}
                            region={kec || kab || 'NTT'}
                            search={q}
                            changeSearch={setQ}
                            close={() => setTableOpen(false)}
                            exportRows={csv}
                            visit={(x, focusMap) => {
                                setTableOpen(false);
                                if (focusMap) show(x);
                                else inspect(x);
                            }}
                        />
                    )}
                </div>
            ) : (
                <Reports
                    {...{ data, section, regions, study }}
                    select={(k, logistics) => {
                        chooseKab(k);
                        chooseTab(0);
                        const search = new URLSearchParams({ plan: String(id), kab: k });
                        if (logistics) {
                            report.setShipping('all');
                            search.set('tab', 'logistik');
                        }
                        router.visit((logistics ? '/anggaran?' : '/peta?') + search, {
                            preserveState: true,
                        });
                    }}
                />
            )}

            {panel && (
                <Controls
                    study={study}
                    archived={archived}
                    onSaved={onSaved}
                    currentHref={currentHref}
                    data={data}
                    close={() => setPanel(null)}
                />
            )}
            {tool && (
                <StudyPanel
                    {...{ tool, params }}
                    close={() => setTool(null)}
                    onNetwork={() => {
                        setTool(null);
                        if (detail && !('id' in detail)) setNetwork(true);
                    }}
                    saved={(next) => {
                        setTool(null);
                        setPanel(null);
                        params.set('plan', String(next));
                        router.visit(url(section), { preserveState: true, onSuccess: () => onSaved(next) });
                    }}
                />
            )}
        </main>
    );
}
