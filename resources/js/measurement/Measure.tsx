import { useEffect, useRef, useState } from 'react';
import { ArrowsHorizontal, CenterToFit, Close, Reset, Ruler } from '@carbon/icons-react';
import { code, fmt, label, type Point } from '../types';
import { straightM, type Coord, type Result } from './route';

type Endpoint = { pos: Coord; name: string; proxy?: boolean };
export function useMeasure() {
    const [points, setPoints] = useState<Endpoint[] | null>(null);
    const [result, setResult] = useState<Result>();
    const [duplicate, setDuplicate] = useState(false);
    const worker = useRef<Worker | null>(null);
    const request = useRef(0);
    const autoFit = useRef(false);
    const active = points !== null;

    useEffect(
        () => () => {
            worker.current?.terminate();
            worker.current = null;
        },
        [active],
    );

    useEffect(() => {
        if (points?.length !== 2) return;
        const id = ++request.current;
        const fail = () => {
            worker.current?.terminate();
            worker.current = null;
            setResult({ issue: 'unavailable' });
        };
        try {
            const w = (worker.current ??= new Worker(new URL('./measure.worker.ts', import.meta.url), {
                type: 'module',
            }));
            w.onerror = fail;
            w.onmessage = ({ data }) => {
                if (data.id === request.current) setResult(data.result);
            };
            w.postMessage({ id, a: points[0].pos, b: points[1].pos });
        } catch {
            fail();
        }
    }, [points]);

    function change(next: Endpoint[] | null, fit = false) {
        request.current++;
        autoFit.current = fit;
        setResult(undefined);
        setDuplicate(false);
        setPoints(next);
    }

    function pick(pos: Coord, item?: Point, fromList = false) {
        if (!points) return;
        if (points[0] && straightM(points[0].pos, pos) < 0.5) {
            setDuplicate(true);
            return;
        }
        const name = item ? code(item) + ' · ' + label(item) : pos[1].toFixed(5) + ', ' + pos[0].toFixed(5);
        const proxy = item && 'proxy' in item && item.proxy;
        change([...points.slice(0, 1), { pos, name, proxy }], fromList);
    }

    return {
        active,
        points,
        result,
        duplicate,
        pick,
        autoFit,
        route: result && 'route' in result ? result.route : undefined,
        reset: () => change([]),
        close: () => change(null),
        reverse: () => points && change([...points].reverse()),
        retry: () => points && change([...points]),
    };
}
export type Measurement = ReturnType<typeof useMeasure>;

const distance = (m: number) => (m < 1000 ? fmt(Math.round(m)) + ' m' : fmt(m / 1000) + ' km');
function duration(minutes: number) {
    const n = Math.ceil(minutes);
    if (n < 60) return n + ' mnt';
    return Math.floor(n / 60) + ' jam' + (n % 60 ? ' ' + (n % 60) + ' mnt' : '');
}

export function MeasurePanel({ measure, fit }: { measure: Measurement; fit: () => void }) {
    const { points, route, result, duplicate } = measure;
    if (!points) return null;
    const [a, b] = points;
    const issue = result && 'issue' in result ? result : null;
    const access = route ? route.accessM[0] + route.accessM[1] : 0;
    return (
        <section className="measurePanel" aria-label="Pengukuran jarak">
            <header>
                <Ruler size={18} />
                <strong>Ukur jarak</strong>
                {b && (
                    <button
                        onClick={measure.reverse}
                        title="Tukar titik A dan B"
                        aria-label="Tukar titik A dan B"
                    >
                        <ArrowsHorizontal />
                    </button>
                )}
                {a && (
                    <>
                        <button onClick={fit} title="Lihat titik di peta" aria-label="Lihat titik di peta">
                            <CenterToFit />
                        </button>
                        <button onClick={measure.reset} title="Ukur ulang" aria-label="Ukur ulang">
                            <Reset />
                        </button>
                    </>
                )}
                <button
                    onClick={measure.close}
                    title="Tutup pengukuran (Esc)"
                    aria-label="Tutup pengukuran"
                >
                    <Close size={18} />
                </button>
            </header>
            <div aria-live="polite" aria-atomic="true">
                {!a && <p>Pilih titik awal di peta atau daftar lokasi.</p>}
                {a && (
                    <div className="measureStops">
                        {[a, b].map((stop, i) => (
                            <div key={i}>
                                <b>{i ? 'B' : 'A'}</b>
                                {stop ? (
                                    <span title={stop.name}>{stop.name}</span>
                                ) : (
                                    <em>Pilih titik tujuan</em>
                                )}
                                {stop?.proxy && <small>Acuan desa</small>}
                            </div>
                        ))}
                    </div>
                )}
                {duplicate && <p className="measureWarning">Pilih tujuan yang berbeda dari titik A.</p>}
                {b && (
                    <>
                        <div className="measureValues">
                            <div>
                                <span>Lurus</span>
                                <strong>{distance(straightM(a.pos, b.pos))}</strong>
                            </div>
                            <div>
                                <span>Lewat jalan</span>
                                <strong>{route ? distance(route.roadM) : issue ? '—' : '…'}</strong>
                            </div>
                            <div>
                                <span>Est. waktu</span>
                                <strong>{route ? duration(route.minutes) : issue ? '—' : '…'}</strong>
                            </div>
                        </div>
                        {!result && <p className="measureLoading">Menghitung rute jalan…</p>}
                        {issue && (
                            <p className="measureWarning">
                                {issue.issue === 'access' ? (
                                    'Tidak ada jalan kendaraan terpetakan dalam ' +
                                    issue.limit +
                                    ' m dari ' +
                                    issue.missing +
                                    '.'
                                ) : issue.issue === 'disconnected' ? (
                                    'Tidak ditemukan rute darat yang tersambung. Penyeberangan belum dihitung.'
                                ) : (
                                    <>
                                        Data jalan gagal dimuat.{' '}
                                        <button onClick={measure.retry}>Coba lagi</button>
                                    </>
                                )}
                            </p>
                        )}
                        {route && (
                            <>
                                {route.limitKg && (
                                    <p className="measureWarning">
                                        Batas bobot di rute {fmt(route.limitKg / 1000)} ton · asumsi mobil{' '}
                                        {fmt(route.vehicleKg / 1000)} ton
                                    </p>
                                )}
                                <details>
                                    <summary>
                                        Mobil {route.driveKmh} km/jam
                                        {access >= 0.5 ? ' + ' + distance(access) + ' jalan kaki' : ''}
                                    </summary>
                                    <div className="measureBreakdown">
                                        <span>Total perjalanan</span>
                                        <strong>{distance(route.roadM + access)}</strong>
                                        <span>Akses A dan B · {route.walkKmh} km/jam</span>
                                        <span>
                                            {distance(route.accessM[0])} + {distance(route.accessM[1])}
                                        </span>
                                    </div>
                                    <p>
                                        Waktu mencakup rute mobil terpendek dan perkiraan jalan kaki lurus
                                        ke jalan terdekat. Lalu lintas dan larangan belok belum dihitung.
                                    </p>
                                </details>
                            </>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}
