import type { OpenStudy } from './StudyPanel';
import { useRef, useState, useEffect, type ReactNode } from 'react';
import policy from '../../planner/network-policy.json';
import { Link, router } from '@inertiajs/react';
import { Button, TextInput, InlineLoading } from '@carbon/react';
import {
    Close,
    ArrowLeft,
    ArrowRight,
    Checkmark,
    CenterToFit,
    ChevronUp,
    ChevronDown,
} from '@carbon/icons-react';
import { type Point, type Data, sum, fmt, money, levels, kinds, code, label, kind } from './types';
function Drawer({
    docked = false,
    subtitle,
    title,
    children,
    actions,
    close,
}: {
    docked?: boolean;
    subtitle: string;
    title: string;
    children: ReactNode;
    actions: ReactNode;
    close: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const [expanded, setExpanded] = useState(false);
    useEffect(() => {
        const dialog = ref.current!;
        if (docked) dialog.show();
        else dialog.showModal();
        return () => dialog.close();
    }, [docked]);
    return (
        <dialog
            ref={ref}
            aria-label={title}
            className={docked ? 'mapInspector' + (expanded ? ' raised' : '') : undefined}
            onCancel={(e) => {
                e.preventDefault();
                close();
            }}
            onClick={(e) => {
                if (!docked && e.target === ref.current) close();
            }}
        >
            <div className="drawer">
                <div className="drawerTitle">
                    {docked && (
                        <button
                            className="raiseSheet"
                            aria-expanded={expanded}
                            aria-label={expanded ? 'Perkecil detail' : 'Perluas detail'}
                            onClick={() => setExpanded(!expanded)}
                        >
                            {expanded ? <ChevronDown size={19} /> : <ChevronUp size={19} />}
                        </button>
                    )}
                    <button aria-label="Tutup" onClick={close}>
                        <Close size={20} />
                    </button>
                    <small>{subtitle}</small>
                    <h2>{title}</h2>
                </div>
                <div className="scroll">{children}</div>
                <div className="drawerActions">{actions}</div>
            </div>
        </dialog>
    );
}
function distanceText(s: Data['schools'][number], origin: Point | null) {
    if (s.distance != null) return fmt(s.distance) + ' km';
    if (!origin || s.status !== 'direct') return '—';
    // Older local plans stored the reference coordinates without a direct-service distance.
    const rad = Math.PI / 180;
    const h =
        Math.sin(((s.lat - origin.lat) * rad) / 2) ** 2 +
        Math.cos(s.lat * rad) *
            Math.cos(origin.lat * rad) *
            Math.sin(((s.lon - origin.lon) * rad) / 2) ** 2;
    return fmt(12742 * Math.asin(Math.min(1, Math.sqrt(h)))) + ' km';
}
export function Inspector({
    network,
    setNetwork,
    docked,
    previous,
    point: x,
    study,
    data,
    close,
    open,
    show,
}: {
    network: boolean;
    setNetwork: (v: boolean) => void;
    docked: boolean;
    previous?: () => void;
    point: Point;
    study: OpenStudy;
    data: Data;
    close: () => void;
    open: (x: Point) => void;
    show: (x: Point) => void;
}) {
    const r = 'type' in x ? x : 'proposed' in x && x.proposed ? data.list.find(site => site.code === x.code) : null,
        u = 'used' in x ? x : r?.type === 'sppg' ? data.units.find(unit => unit.code === r.code) : null,
        s = 'students' in x ? x : null;
    const nearby = u
        ? data.units.filter((v) => v.lat === u.lat && v.lon === u.lon && u.code !== v.code)
        : [];
    const source =
        r?.type === 'sat'
            ? data.units.find((u) => u.code === r.source)
            : s
              ? data.list.find((r) => r.code === s.service) ||
                data.units.find((u) => u.code === s.service)
              : null;
    const members = data.schools.filter((s) =>
        r ? r.members.includes(s.id) : u && s.service === u.code,
    );
    const cap =
            u?.capacity ?? (r?.type === 'sat' ? 600 : (data.settings.config?.centralCapacity ?? 3000)),
        used =
            u?.used ??
            (r?.type === 'alih' ? data.units.find((u) => u.code === r.code)?.used : r?.pupils) ??
            0;

    const econ = r?.economics;
    const rows = r
        ? [
              ['Prioritas', levels[r.level] + (r.score == null ? '' : ' · ' + fmt(r.score))],
              ...(r.priorityDistance != null ? [['Acuan SPPG sepulau', fmt(r.priorityDistance) + ' km lurus']] : []),
              ['Fase pembangunan', 'Fase ' + r.phase],
              ['Investasi', money(r.price)],
              ['Cakupan', r.members.length + ' SD · ' + fmt(r.pupils) + ' murid'],
              ...(r.maxMinutes != null ? [['Antar terlama', r.maxMinutes ? r.maxMinutes + ' menit' : 'Di lokasi']] : []),
              ...(u ? [['Pasokan satelit', fmt(u.used - u.direct) + ' porsi']] : []),
              ...(r.type === 'sat'
                  ? [
                        ['Jarak lurus ke SPPG', fmt(r.sourceDistance!) + ' km'],
                        ['Moda', r.mode],
                        ['Bahan baku', r.kg == null ? 'Belum tersedia' : fmt(r.kg) + ' kg/bulan'],
                        [
                            'Logistik per bulan',
                            r.monthly == null ? 'Perlu verifikasi' : 'Rp' + fmt(r.monthly),
                        ],
                    ]
                  : [
                        ...(r.transfer ? [['Menggantikan usulan', r.transfer]] : []),
                        ...(r.replaced?.length ? [['Klaster asal', r.replaced.join(', ')]] : []),
                    ]),
              ...(econ ? [['Biaya lokasi per porsi', 'Rp' + fmt(econ.portion)]] : []),
              ...(econ?.breakEven != null ? [['Titik impas biaya tetap', 'Rp' + fmt(econ.breakEven) + '/bulan']] : []),
          ]
        : s
          ? [
                ['NPSN', s.id],
                ...(data.verification
                    ? [
                          [
                              'Status ODS',
                              'Aktif · ' +
                                  new Date(data.verification.date).toLocaleDateString('id-ID', {
                                      dateStyle: 'medium',
                                      timeZone: 'UTC',
                                  }),
                          ],
                      ]
                    : []),
                ...(s.confirmSite
                    ? [
                          [
                              'Lokasi',
                              s.coLocated
                                  ? 'Satu titik dengan NPSN ' + s.coLocated.join(', ') + ' · cek lapangan'
                                  : 'Perlu konfirmasi lapangan',
                          ],
                      ]
                    : []),
                ...(data.verification?.discrepancies.includes(s.id)
                    ? [['Direktori Dikdas', 'Belum tercantum di daftar kecamatan']]
                    : []),
                ['Murid', fmt(s.students) + (s.estimated ? ' (estimasi)' : '')],
                ['Semester', s.semester || 'Belum tersedia'],
                [
                    'Layanan',
                    s.estimatedAccess ? 'Proyeksi garis lurus' : s.status === 'check'
                        ? 'Perlu verifikasi'
                        : s.status === 'direct'
                          ? 'Langsung dari SPPG'
                          : 'Dalam rencana',
                ],
                ...(s.footJunction ? [['Akses akhir', 'Jalur kaki putus-putus dari simpang jalan · cek lapangan']] : []),
                ...(s.reason ? [['Pemeriksaan', s.reason]] : []),
                ...(s.estimatedAccess ? [
                    ['Estimasi', s.travelMinutes + ' menit · akses belum terpetakan'],
                ] : s.travelMinutes != null ? [
                    ['Jalur pengantaran', s.roadMeters ? fmt(s.roadMeters / 1000) + ' km' : 'Di lokasi'],
                    ['Estimasi', s.travelMinutes + ' menit · termasuk ' + s.walkMeters + ' m akses'],
                ] : []),
                ...(s.status === 'check' && s.service
                    ? [['Klaster sementara', s.service + ' · Belum masuk rencana']]
                    : [['Jarak lurus', distanceText(s, source ?? null)]]),
            ]
          : [
                ['Layanan langsung', fmt(u!.direct) + ' porsi'],
                ['Pasokan satelit', fmt(u!.used - u!.direct) + ' porsi'],
                ['Satelit', u!.satellites.length],
                ['Lokasi', u!.proxy ? 'Acuan desa' : 'Titik acuan'],
            ];
    return (
        <Drawer
            docked={docked}
            title={label(x)}
            subtitle={
                r?.shared
                    ? 'Satelit gabungan · ' + r.code + ' · Titik survei'
                    : kinds[kind(x)] + ' · ' + code(x) + ' · Simulasi'
            }
            close={close}
            actions={
                <>
                    <Button
                        kind="secondary"
                        onClick={previous || close}
                        renderIcon={previous ? ArrowLeft : undefined}
                    >
                        {previous ? 'Kembali' : 'Tutup'}
                    </Button>
                    <Button renderIcon={CenterToFit} onClick={() => show(x)}>
                        Fokus di peta
                    </Button>
                </>
            }
        >
            <p className="place">
                {x.kec} · {x.kab} &nbsp;{' '}
                {!data.analysis && <button className="link" onClick={() => study('peta', code(x))}>
                    Detail lengkap
                </button>}
            </p>
            {docked && !s && (
                <div className="detailTabs">
                    <button aria-pressed={!network} onClick={() => setNetwork(false)}>
                        Ringkasan
                    </button>
                    <button aria-pressed={network} onClick={() => setNetwork(true)}>
                        Jaringan <small>{fmt(members.length + (u?.satellites.length || 0))}</small>
                    </button>
                </div>
            )}
            {!network && (
                <>
                    {!s && (
                        <div className="capacity">
                            <div>
                                <small>Porsi per hari</small>
                                <strong>
                                    {fmt(used)} <small>/ {fmt(cap)}</small>
                                </strong>
                            </div>
                            <div>
                                <small>Sisa porsi</small>
                                <strong>{fmt(cap - used)}</strong>
                            </div>
                            <progress max={cap} value={used} />
                        </div>
                    )}
                    <dl>
                        {rows.map(([k, v]) => (
                            <div key={k}>
                                <dt>{k}</dt>
                                <dd>{v}</dd>
                            </div>
                        ))}
                    </dl>
                    {r?.shared && (
                        <button className="source sharedSite" onClick={() => setNetwork(true)}>
                            <span>
                                <small>
                                    {r.shared.codes.join(' + ')} · Hemat {money(r.shared.saving)}
                                </small>
                                <b>
                                    Rute terlama{' '}
                                    {Math.max(...Object.values(r.shared.trips).map((t) => t.minutes))}{' '}
                                    menit
                                </b>
                            </span>
                            <ArrowRight />
                        </button>
                    )}
                    {r?.shared?.origins && (
                        <details className="originList">
                            <summary>Perubahan pasokan · {r.shared.origins.length} klaster</summary>
                            {r.shared.origins.map(o => (
                                <div key={o.code}>
                                    <b>{o.code}</b>
                                    <span>{fmt(o.pupils)} porsi</span>
                                    <span>{o.source === r.source ? o.source : o.source + ' → ' + r.source}</span>
                                </div>
                            ))}
                        </details>
                    )}
                    {source && (
                        <button className="source" onClick={() => open(source)}>
                            <span>
                                <small>{s ? 'Dapur layanan' : 'SPPG pemasok'}</small>
                                <b>
                                    {code(source)} · {label(source)}
                                </b>
                            </span>
                            <ArrowRight />
                        </button>
                    )}

                    {r?.access && <p className="note">{r.access}{r.water && ' · Estimasi melalui kapal. Cek jadwal dan rantai dingin.'}</p>}
                    {econ && r?.type === 'sppg' && <p className="note">
                        {econ.alternativeDelta != null
                            ? <>Pengalihan dengan {econ.satellites} satelit baru{' '}
                                {econ.alternativeDelta === 0 ? 'sama mahalnya' :
                                    money(Math.abs(econ.alternativeDelta) / 1e6) + (econ.alternativeDelta > 0 ? ' lebih mahal' : ' lebih hemat')}
                                {' '}selama 5 tahun pada nilai kini. </>
                            : econ.projected ? 'Pertahankan sementara sampai akses proyeksi terverifikasi. '
                            : econ.supplyBlocked ? 'Belum ada pengganti untuk seluruh pasokan satelit. '
                            : 'Belum ditemukan pengalihan penuh yang memenuhi batas rute dan kapasitas. '}
                        {!!econ.isolated && !econ.projected && <>{econ.isolated} SD tidak punya tujuan lain yang memenuhi batas rute dan kapasitas lokal satelit. </>}
                        {econ.bounded && 'Pencarian mencapai batas kombinasi. '}
                    </p>}
                    {econ && <p className="note">Biaya per porsi mencakup investasi dan biaya lokasi yang diisi,
                        dibagi porsi selama 5 tahun pada nilai kini. Bahan makanan tidak termasuk.</p>}
                    {r?.note && <p className="note">{r.note}</p>}
                    {!!nearby.length && (
                        <>
                            <h3>SPPG lain di titik acuan yang sama</h3>
                            <div className="chips">
                                {nearby.map((v) => (
                                    <button key={v.code} onClick={() => open(v)}>
                                        {v.code} · {v.name}
                                    </button>
                                ))}
                            </div>
                        </>
                    )}
                </>
            )}
            {(!docked || network) && (
                <>
                    {network && !members.length && !u?.satellites.length && (
                        <p className="note">Belum ada alokasi SD atau satelit pada rencana ini.</p>
                    )}
                    {u && !!u.satellites.length && (
                        <>
                            <h3>Satelit yang dipasok</h3>
                            <div className="chips">
                                {data.list
                                    .filter((k) => k.type === 'sat' && k.source === u.code)
                                    .map((k) => (
                                        <button key={k.code} onClick={() => open(k)}>
                                            {k.code}
                                        </button>
                                    ))}
                            </div>
                        </>
                    )}
                    {!!members.length && (
                        <>
                            <h3>Sekolah yang dilayani</h3>
                            <table>
                                <thead>
                                    <tr>
                                        <th>Nama sekolah</th>
                                        <th>Murid</th>
                                        {r?.shared || data.analysis ? (
                                            <th>Rute estimasi</th>
                                        ) : (
                                            <th title="Jarak lurus ke titik acuan">Jarak lurus</th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody>
                                    {members.map((m) => (
                                        <tr key={m.id}>
                                            <td>
                                                <button className="link" onClick={() => open(m)}>
                                                    {label(m)}
                                                </button>
                                            </td>
                                            <td>{m.students}</td>
                                            <td>
                                                {r?.shared ? (
                                                    <>
                                                        {fmt(r.shared.trips[m.id].roadKm)} km ·{' '}
                                                        {r.shared.trips[m.id].minutes} mnt
                                                    </>
                                                ) : (
                                                    m.estimatedAccess ? fmt(m.distance ?? 0) + ' km lurus · ~' + m.travelMinutes + ' mnt' :
                                                    m.travelMinutes == null ? distanceText(m, x) :
                                                        m.roadMeters ? fmt(m.roadMeters / 1000) + ' km · ' + m.travelMinutes + ' mnt' : 'Di lokasi'
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {(r?.shared || data.analysis) && (
                                <p className="note">
                                    Estimasi per SD termasuk akses dari jalan. Target 20 menit, dengan
                                    cadangan 10 menit.
                                </p>
                            )}
                        </>
                    )}
                </>
            )}
            {s && (
                <a
                    href={'https://referensi.data.kemendikdasmen.go.id/satpen/detail/' + s.id}
                    target="_blank"
                    rel="noreferrer"
                >
                    Profil Kemendikdasmen ↗
                </a>
            )}
        </Drawer>
    );
}
export function Controls({
    study, archived, currentHref, data, close, onSaved,
}: {
    study: OpenStudy;
    archived: boolean;
    onSaved: (id: number) => void;
    currentHref: string;
    data: Data;
    close: () => void;
}) {
    const { settings } = data;
    const defaults = {
        discount: String(settings.economy?.discount ?? 0),
        delivery: String(settings.economy?.delivery ?? 0),
        fixed: String(settings.economy?.fixed ?? 0),
    };
    const [inputs, setInputs] = useState(defaults);
    const economy = { discount: +inputs.discount, delivery: +inputs.delivery, fixed: +inputs.fixed };
    const [sat, setSat] = useState(String(settings.sat)),
        [hub, setHub] = useState(String(settings.hub)),
        [profile, setProfile] = useState(settings.profile);
    const [pending, setPending] = useState(false), [err, setErr] = useState('');
    const changed = Number(sat) !== settings.sat || Number(hub) !== settings.hub || profile !== settings.profile ||
        Object.keys(defaults).some(k => economy[k as keyof typeof economy] !== +defaults[k as keyof typeof defaults]);
    const valid = [sat, hub].every((n) => Number.isInteger(+n) && +n >= 1 && +n <= 1_000_000) &&
        Object.values(inputs).every(n => n !== '' && Number.isFinite(+n) && +n >= 0) &&
        economy.discount <= 100 && Number.isInteger(economy.delivery) && economy.delivery <= 1e6 &&
        Number.isInteger(economy.fixed) && economy.fixed <= 1e9;
    const presets: Record<string, number[]> = {
        Seimbang: [33, 33, 33], Pemerataan: [15, 15, 70], Cakupan: [60, 30, 10],
    };
    if (settings.profile === 'Kustom') presets.Kustom = data.weights;
    const weights = presets[profile];
    const total = sum(weights, (w) => w);
    const original = sum(data.list, (r) => r.price);
    // Keep local construction prices. The full planner runs only after confirmation.
    const estimate = sum(data.list, (r) => {
        if (r.type === 'sppg') return +hub;
        if (r.type !== 'sat' || settings.rates?.some((rule) =>
            rule.sat != null && rule.kab === r.kab && (!rule.district || rule.district === r.kec)
        )) return r.price;
        return +sat;
    });
    function save() {
        if (pending || !changed || !valid) return;
        setPending(true);
        setErr('');
        const config = data.analysis?.config ?? policy.defaults;
        const automatic = (log: Data['settings']['log'] | null) =>
            log ? { ...log, mode: 'auto', plusRoad: false } : undefined;
        router.post(
            '/plans',
            { ...settings, name: 'Optimasi NTT · ' + profile, sat, hub, profile, economy, transfers: [],
                config, log: automatic(settings.log),
                rates: settings.rates?.map(r => ({ ...r, log: automatic(r.log) ?? null })) },
            {
                onError: (e) => setErr(Object.values(e).join(' ')),
                onFinish: () => setPending(false),
                onSuccess: (page) => onSaved(Number(page.props.id)),
            },
        );
    }
    return (
        <Drawer title="Pengaturan optimasi" subtitle="Seluruh Nusa Tenggara Timur"
            close={() => !pending && close()}
            actions={
                <>
                    <Button disabled={pending} kind="secondary" onClick={close}>Batal</Button>
                    <Button disabled={pending || !changed || !valid} renderIcon={Checkmark} onClick={save}>
                        {pending ? 'Menghitung…' : 'Terapkan & hitung ulang'}
                    </Button>
                </>
            }>
            <div className="settingsBody">
                {archived && <Link className="link" href={currentHref}>Kembali ke hasil utama →</Link>}
                <section className="pricePreview" aria-live="polite">
                    <span>Investasi dengan jumlah dapur saat ini</span>
                    <strong>{valid ? money(estimate) : 'Periksa biaya per dapur'}</strong>
                    {valid && estimate !== original ?
                        <small>{estimate > original ? 'Naik ' : 'Turun '}{money(Math.abs(estimate - original))} dari {money(original)}</small> :
                        <small>{fmt(data.list.filter(r => r.type === 'sat').length)} satelit · {fmt(data.list.filter(r => r.type === 'sppg').length)} SPPG baru</small>}
                </section>
                <div className="settingsLine">
                    <h3>Biaya per dapur</h3>
                    <button disabled={pending || changed} className="link" onClick={() => study('tarif')}>Tarif wilayah <ArrowRight /></button>
                </div>
                <div className="pair">
                    <TextInput type="number" min={1} max={1000000} id="sat" labelText="Satelit (juta Rp)"
                        disabled={pending} value={sat} onChange={(e) => setSat(e.target.value)} />
                    <TextInput type="number" min={1} max={1000000} id="hub" labelText="SPPG (juta Rp)"
                        disabled={pending} value={hub} onChange={(e) => setHub(e.target.value)} />
                </div>
                <div className="settingsLine"><h3>Biaya selama 5 tahun</h3></div>
                <TextInput type="number" min={0} max={1e9} id="fixed" labelText="Biaya tetap tambahan per SPPG baru (Rp/bulan)"
                    disabled={pending} value={inputs.fixed} onChange={e => setInputs({...inputs, fixed: e.target.value})} />
                <div className="pair">
                    <TextInput type="number" min={0} max={1e6} id="delivery" labelText="Antar (Rp/km)"
                        disabled={pending} value={inputs.delivery} onChange={e => setInputs({...inputs, delivery: e.target.value})} />
                    <TextInput type="number" min={0} max={100} step="any" id="discount" labelText="Diskonto (%/tahun)"
                        disabled={pending} value={inputs.discount} onChange={e => setInputs({...inputs, discount: e.target.value})} />
                </div>
                <p>Nol mengecualikan biaya yang belum diketahui. Tarif antar memakai jarak berkendara sekali jalan per SD per hari. Diskonto 0% memakai nilai nominal.</p>
                {!valid && <p className="error" role="alert">Periksa batas setiap isian. Gunakan rupiah bulat dan diskonto 0–100%.</p>}
                <div className="settingsLine">
                    <h3>Prioritas lokasi</h3>
                    <button disabled={pending || changed} className="link" onClick={() => study('bobot')}>Atur bobot <ArrowRight /></button>
                </div>
                <div className="profilePicker" role="group" aria-label="Bobot prioritas">
                    {Object.keys(presets).map((name) => (
                        <button key={name} disabled={pending} aria-pressed={name === profile} onClick={() => setProfile(name)}>
                            {name === profile && <Checkmark />}{name}
                        </button>
                    ))}
                </div>
                <div className="weightPreview" aria-live="polite">
                    {['Murid', 'Sekolah', 'Jarak ke SPPG'].map((name, i) => (
                        <div key={name}><span>{name}</span>
                            <div><i style={{width: weights[i] * 100 / total + '%'}} /></div>
                            <b>{fmt(weights[i] * 100 / total)}%</b>
                        </div>
                    ))}
                </div>
                <button className="settingsMore" disabled={pending || changed} onClick={() => study('parameter')}>
                    Parameter klaster <ArrowRight />
                </button>
                {changed && !pending && <div className="pendingChanges">
                    <span>{archived ? 'Rencana baru memakai moda otomatis dan tidak menyertakan pengalihan manual.' : 'Perubahan belum diterapkan.'}</span>
                    <button className="link" onClick={() => {
                        setSat(String(settings.sat)); setHub(String(settings.hub)); setProfile(settings.profile); setInputs(defaults); setErr('');
                    }}>Urungkan</button>
                </div>}
            </div>
            {pending && <InlineLoading description="Menghitung ulang alokasi 22 wilayah…" />}
            {err && (
                <p className="error" role="alert">
                    {err}
                </p>
            )}
        </Drawer>
    );
}
