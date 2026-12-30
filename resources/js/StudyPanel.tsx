import { useEffect, useRef, useState } from 'react';
import { Close } from '@carbon/icons-react';

const labels = {
    peta: 'Detail lokasi',
    rekomendasi: 'Rekomendasi SPPG dan hub',
    parameter: 'Parameter klaster',
    bobot: 'Bobot prioritas',
    '3t': 'Wilayah 3T',
    layanan: 'Audit layanan',
    akses: 'Akses jalan',
    jarak: 'Pusat berdekatan',
    pasokan: 'Pasokan satelit',
    tarif: 'Tarif wilayah · Semua fase',
    logistik: 'Logistik wilayah · Semua fase',
    hub: 'SPPG atau hub',
    konsolidasi: 'SPPG pengganti satelit',
    wilayah: 'Rekap wilayah',
    data: 'Sumber dan metodologi',
};
export type Study = { key: keyof typeof labels; locationCode?: string };
export type OpenStudy = (key: Study['key'], locationCode?: string) => void;

// Isolate the existing tools' DOM and Leaflet globals. Only mount a tool on demand.
export function StudyPanel({
    tool,
    params,
    close,
    saved,
    onNetwork,
}: {
    tool: Study;
    params: URLSearchParams;
    close: () => void;
    saved: (id: number) => void;
    onNetwork: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const frame = useRef<HTMLIFrameElement>(null);
    const [ready, setReady] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [failed, setFailed] = useState(false);
    const title = labels[tool.key];
    const scope = new URLSearchParams(params);
    scope.set('panel', '1');
    if (tool.locationCode) scope.set('lokasi', tool.locationCode);
    const src = '/kajian/' + (tool.key === 'logistik' ? 'anggaran' : tool.key) + '?' + scope;
    const requestClose = () => {
        if (!dirty || window.confirm('Tutup dan buang perubahan yang belum disimpan?')) close();
    };
    useEffect(() => {
        const panel = ref.current!;
        panel.showModal();
        return () => panel.close();
    }, []);
    useEffect(() => {
        function handle(e: MessageEvent) {
            if (
                e.origin !== location.origin ||
                e.source !== frame.current?.contentWindow ||
                e.data?.scope !== 'atlas-tool'
            )
                return;
            switch (e.data.action) {
                case 'ready':
                    setReady(true);
                    setFailed(false);
                    break;
                case 'network':
                    if (tool.key === 'peta') onNetwork();
                    break;
                case 'changed':
                    setDirty(true);
                    break;
                case 'close':
                    requestClose();
                    break;
                case 'saved':
                    if (Number.isSafeInteger(e.data.id) && e.data.id > 0) saved(e.data.id);
                    break;
            }
        }
        window.addEventListener('message', handle);
        return () => window.removeEventListener('message', handle);
    });
    useEffect(() => {
        if (ready) return;
        const timer = setTimeout(() => setFailed(true), 40000);
        return () => clearTimeout(timer);
    }, [ready]);
    return (
        <dialog
            ref={ref}
            className={
                'toolSheet' +
                (['rekomendasi', 'wilayah', 'logistik', 'data'].includes(tool.key) ? ' large' : '')
            }
            aria-label={title}
            onCancel={(e) => {
                e.preventDefault();
                requestClose();
            }}
            onClick={(e) => {
                if (e.target === ref.current) requestClose();
            }}
        >
            <div className="toolContent">
                <div className="toolHeader">
                    <h2>{title}</h2>
                    {dirty && <small>Belum disimpan</small>}
                    <button aria-label="Tutup panel" onClick={requestClose}>
                        <Close size={19} />
                    </button>
                </div>
                {!ready && (
                    <p role="status">
                        {failed ? 'Panel gagal dimuat. Tutup lalu coba lagi.' : 'Memuat rincian…'}
                    </p>
                )}
                <iframe
                    ref={frame}
                    src={src}
                    title={title}
                    style={{ visibility: ready ? 'visible' : 'hidden' }}
                />
            </div>
        </dialog>
    );
}
