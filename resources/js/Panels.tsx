import type { OpenStudy } from './StudyPanel';
import { useRef, useState, useEffect, type ReactNode } from 'react';
import { router } from '@inertiajs/react';
import { Button, Checkbox, TextInput, InlineLoading } from '@carbon/react';
import {
    Close,
    ArrowLeft,
    ArrowRight,
    Checkmark,
    CenterToFit,
    ChevronUp,
    ChevronDown,
} from '@carbon/icons-react';
import { type Point, type Data, type Props, fmt, money, levels, kinds, code, label, kind } from './types';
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
    const r = 'type' in x ? x : null,
        u = 'used' in x ? x : null,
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

    const rows = r
        ? [
              ['Prioritas', levels[r.level] + ' · ' + fmt(r.score)],
              ['Fase pembangunan', 'Fase ' + r.phase],
              ['Investasi', money(r.price)],
              ['Cakupan', r.members.length + ' SD · ' + fmt(r.pupils) + ' murid'],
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
                  : [['Pengganti', r.replaced?.join(', ')]]),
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
                    s.status === 'check'
                        ? 'Perlu verifikasi'
                        : s.status === 'direct'
                          ? 'Langsung dari SPPG'
                          : 'Dalam rencana',
                ],
                ['Jarak lurus', distanceText(s, source ?? null)],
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
                    ? 'Satelit bersama · ' + r.code + ' · Titik survei'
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
                <button className="link" onClick={() => study('peta', code(x))}>
                    Detail lengkap
                </button>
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

                    {r?.access && <p className="note">{r.access}</p>}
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
                                        {r?.shared ? (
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
                                                    distanceText(m, x)
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {r?.shared && (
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
    study,
    mode,
    plans,
    id,
    data,
    close,
}: {
    study: OpenStudy;
    mode: 'audit' | 'settings';
    plans: Props['plans'];
    id: number;
    data: Data;
    close: () => void;
}) {
    const { settings } = data;
    const [sat, setSat] = useState(String(settings.sat)),
        [hub, setHub] = useState(String(settings.hub)),
        [profile, setProfile] = useState(settings.profile);
    const [name, setName] = useState(''),
        [pending, setPending] = useState(false),
        [err, setErr] = useState('');
    const audit = mode === 'audit';
    const [checks, select] = useState(settings.transfers);
    const list = [...data.audit].sort(
        (a, b) =>
            Number(!a.parts.length) - Number(!b.parts.length) ||
            Number(!!a.move) - Number(!!b.move) ||
            a.code.localeCompare(b.code),
    );
    const changed =
        Number(sat) !== settings.sat || Number(hub) !== settings.hub || profile !== settings.profile;
    const codes = list.filter((t) => checks.includes(t.key)).map((t) => t.code);
    function save() {
        setPending(true);
        setErr('');
        router.post(
            '/plans',
            {
                ...settings,
                name:
                    name.trim() ||
                    'Rencana ' +
                        (plans.length + 1) +
                        (audit && codes.length ? ' · Alih ' + codes.join(', ') : ''),
                sat,
                hub,
                profile,
                transfers: changed ? [] : checks,
            },
            { onError: (e) => setErr(Object.values(e).join(' ')), onFinish: () => setPending(false) },
        );
    }
    return (
        <Drawer
            title={audit ? 'Alih layanan ke SPPG eksisting' : 'Pengaturan rencana'}
            subtitle={'Simulasi · Nusa Tenggara Timur'}
            close={() => !pending && close()}
            actions={
                <>
                    <Button disabled={pending} kind="secondary" onClick={close}>
                        Batal
                    </Button>
                    <Button disabled={pending} renderIcon={Checkmark} onClick={save}>
                        {pending ? 'Menghitung…' : 'Hitung & simpan'}
                    </Button>
                </>
            }
        >
            {audit ? (
                <>
                    <p className="note">
                        Batas awal {fmt(settings.config?.direct ?? 3)} km dan 20 menit. Uji hingga 30
                        menit per SD. Verifikasi kapasitas, titik acuan desa, dan waktu tempuh di
                        lapangan.
                    </p>
                    <div className="saving">
                        <span>
                            {checks.length} dari {list.length} usulan dipilih
                        </span>
                        <b>Potensi hemat {money(settings.hub * checks.length)}</b>
                    </div>
                    {list.map((t) => (
                        <div key={t.code} className="auditRow">
                            <Checkbox
                                id={'audit-' + t.code}
                                labelText={t.code + ' · ' + t.kab}
                                checked={checks.includes(t.key)}
                                disabled={!t.parts.length || pending}
                                onChange={(_, v) =>
                                    select(
                                        v.checked
                                            ? [...checks, t.key]
                                            : checks.filter((x) => x !== t.key),
                                    )
                                }
                            />
                            <small>
                                {t.name} · {fmt(t.n)} porsi
                            </small>
                            {t.reason ? (
                                <p>{t.reason}</p>
                            ) : (
                                <>
                                    <div className="badges">
                                        <em>
                                            {t.strict
                                                ? 'Sesuai batas awal'
                                                : t.max! > 25
                                                  ? 'Risiko tinggi'
                                                  : 'Bersyarat'}
                                        </em>
                                        <b>{fmt(t.max!)} mnt terlama</b>
                                        <span>Sisa {fmt(30 - t.max!)} mnt</span>
                                    </div>
                                    {t.parts.map((p) => (
                                        <div key={p.code} className="part">
                                            <b>{p.code}</b>
                                            <span>{p.count} SD</span>
                                            <span>{fmt(p.n)} porsi</span>
                                            <span>Sisa {fmt(p.spare)}</span>
                                        </div>
                                    ))}
                                    {t.move && (
                                        <p>
                                            Pasokan {t.move.code} · {t.move.n} porsi dari {t.move.from} ke{' '}
                                            {t.move.to}
                                        </p>
                                    )}
                                </>
                            )}
                        </div>
                    ))}
                </>
            ) : (
                <>
                    <label className="field">
                        Rencana aktif
                        <select value={id} onChange={(e) => router.visit('/peta?plan=' + e.target.value)}>
                            {plans.map((x) => (
                                <option key={x.id} value={x.id}>
                                    {x.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="studyLinks">
                        <button className="link" onClick={() => study('parameter')}>
                            Parameter klaster
                        </button>
                        <button className="link" onClick={() => study('bobot')}>
                            Bobot
                        </button>
                        <button className="link" onClick={() => study('tarif')}>
                            Tarif wilayah
                        </button>
                    </div>
                    <h3>Investasi pembangunan</h3>
                    <div className="pair">
                        <TextInput
                            type="number"
                            min={1}
                            id="sat"
                            labelText="Satelit (juta Rp)"
                            value={sat}
                            onChange={(e) => setSat(e.target.value)}
                        />
                        <TextInput
                            type="number"
                            min={1}
                            id="hub"
                            labelText="SPPG (juta Rp)"
                            value={hub}
                            onChange={(e) => setHub(e.target.value)}
                        />
                    </div>
                    <label className="field">
                        Bobot prioritas
                        <select value={profile} onChange={(e) => setProfile(e.target.value)}>
                            {settings.profile === 'Kustom' && <option>Kustom</option>}
                            <option>Seimbang</option>
                            <option>Pemerataan</option>
                            <option>Cakupan</option>
                        </select>
                    </label>
                    <p className="note">
                        {profile === 'Kustom'
                            ? 'Bobot murid, SD, jarak · ' + data.weights.join(' / ')
                            : profile === 'Seimbang'
                              ? 'Jumlah murid, jumlah SD, dan jarak diberi bobot sama.'
                              : profile === 'Cakupan'
                                ? '60% murid · 30% jumlah SD · 10% jarak'
                                : '15% murid · 15% jumlah SD · 70% jarak'}
                    </p>
                    {changed && !!checks.length && (
                        <p className="note">
                            Perubahan parameter akan menghitung ulang usulan dan mengatur ulang pilihan
                            alih layanan.
                        </p>
                    )}
                </>
            )}
            <div className="field">
                <TextInput
                    id="planName"
                    labelText="Nama rencana baru"
                    maxLength={80}
                    placeholder={'Rencana ' + (plans.length + 1)}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />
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
