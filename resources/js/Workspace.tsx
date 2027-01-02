import { useEffect, useState } from 'react';

export type Camera = { center: [number, number]; zoom: number };
export type MapMemory = { view?: Camera; filters?: string; beforeSelection?: Camera; layers?: boolean[] };
const widthKey = 'atlas.directory.width';
function savedWidth() {
    try {
        return Number(localStorage.getItem(widthKey)) || 0;
    } catch {
        return 0;
    }
}

export function useWorkspace() {
    const [screen, setScreen] = useState(() => innerWidth);
    const [preferred, resize] = useState(savedWidth);
    const [wide, expand] = useState(false);
    const [desktopDir, setDesktopDir] = useState(true);
    const [mobileDir, setMobileDir] = useState(false);
    const mobile = screen <= 760;
    const min = screen < 940 ? 302 : 322;
    const max = Math.max(min, Math.min(screen - 428, 536));
    const width = Math.min(max, Math.max(min, preferred || Math.min(384, Math.round(screen * 0.25))));
    useEffect(() => {
        const update = () => {
            setScreen(innerWidth);
            if (innerWidth > 760) setMobileDir(false);
        };
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    useEffect(() => {
        try {
            if (preferred) localStorage.setItem(widthKey, String(preferred));
            else localStorage.removeItem(widthKey);
        } catch {
            /* Optional preference */
        }
    }, [preferred]);
    const dir = mobile ? mobileDir : desktopDir && !wide;
    function setDir(open: boolean) {
        if (mobile) setMobileDir(open);
        else {
            if (open) expand(false);
            setDesktopDir(open);
        }
    }
    return { dir, setDir, wide, expand, mobile, width, min, max, resize };
}

export function Divider({
    desk,
    label = 'Lebar direktori',
}: {
    desk: Pick<ReturnType<typeof useWorkspace>, 'min' | 'max' | 'width'> & {
        resize: (value: number) => void;
    };
    label?: string;
}) {
    const { width, min, max, resize } = desk;
    function adjust(next: number) {
        resize(Math.min(max, Math.max(min, Math.round(next))));
    }
    return (
        <div
            className="splitter"
            tabIndex={0}
            role="separator"
            aria-label={label}
            aria-orientation="vertical"
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={width}
            aria-valuetext={width + ' piksel'}
            title="Geser untuk mengatur lebar · Klik dua kali untuk mengatur ulang"
            onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                    adjust(e.clientX - (e.currentTarget.parentElement?.getBoundingClientRect().left ?? 0));
            }}
            onDoubleClick={() => resize(0)}
            onKeyDown={(e) => {
                const next = (
                    {
                        ArrowLeft: width - 24,
                        ArrowRight: width + 24,
                        Home: min,
                        End: max,
                        Enter: 0,
                    } as Record<string, number>
                )[e.key];
                if (typeof next !== 'number') return;
                e.preventDefault();
                if (next) adjust(next);
                else resize(0);
            }}
        />
    );
}
