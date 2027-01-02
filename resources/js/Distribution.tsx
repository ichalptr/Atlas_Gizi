import { useEffect, useRef, useState } from 'react';
import type { MapMemory } from './Workspace';
import { MeasurePanel, type Measurement } from './measurement/Measure';
import { drawMeasure } from './measurement/draw';
import gl, { type StyleSpecification } from 'maplibre-gl';
import Supercluster from 'supercluster';
import {
    Table,
    Ruler,
    Maximize,
    Minimize,
    Search,
    CenterToFit,
    Layers,
    Map as MapIcon,
    Target,
    Add,
    Subtract,
    ChevronDown,
    Close,
} from '@carbon/icons-react';
import { Checkbox } from '@carbon/react';
import {
    code,
    kind,
    colors,
    kinds,
    label,
    levels,
    fmt,
    type Point,
    type Data,
    type Level,
} from './types';

const shelfWidths = [18, 10, 4];
const style: StyleSpecification = {
    version: 8,
    sources: {
        land: { type: 'geojson', data: location.origin + '/areas.geojson' },
        terrain: {
            type: 'image',
            url: location.origin + '/ntt.webp',
            coordinates: [
                [116.71875, -4.21494314],
                [129.375, -4.21494314],
                [129.375, -13.9234039],
                [116.71875, -13.9234039],
            ],
        },
        roads: {
            type: 'vector',
            tiles: [location.origin + '/roads/{z}/{x}/{y}.pbf'],
            minzoom: 6,
            maxzoom: 10,
            bounds: [118.8, -11.25, 125.6, -7.5],
        },
    },
    layers: [
        { id: 'water', type: 'background', paint: { 'background-color': '#cee3fa' } },
        { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#f6f7f6' } },
        {
            id: 'terrain',
            type: 'raster',
            source: 'terrain',
            paint: { 'raster-opacity': 0.4, 'raster-saturation': -0.35 },
        },
        ...shelfWidths.map((width): StyleSpecification['layers'][number] => ({
            id: 'shelf' + width, type: 'line', source: 'land',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#ffffff', 'line-opacity': ['interpolate',['linear'],['zoom'],7,0.1,10,0],
                'line-width': width, 'line-blur': width/6 },
        })),
        { id: 'islands', type: 'fill', source: 'land', paint: { 'fill-color': '#f8faf9', 'fill-opacity': 0.22 } },
        {
            id: 'border',
            type: 'line',
            source: 'land',
            paint: {
                'line-color': '#909fae',
                'line-width': 0.9,
                'line-opacity': 0.57,
            },
        },
        ...[7, 6, 5, 4, 3, 2, 1, 0].map((level): any => ({
            id: 'roads' + level,
            type: 'line',
            source: 'roads',
            'source-layer': 'roads',
            minzoom: [6, 7.8, 10, 11, 11, 12, 9, 11][level],
            filter: ['==', ['get', 'level'], level],
            paint: {
                'line-color':
                    level >= 6
                        ? '#65b2d7'
                        : level === 0
                          ? '#e6a055'
                          : level === 1
                            ? '#dfbc7e'
                            : level < 4
                              ? '#fff'
                              : '#b9afa1',
                'line-width': [
                    'interpolate',
                    ['linear'],
                    ['zoom'],
                    6,
                    0.6,
                    11,
                    level < 2 ? 2.1 : 1,
                    16,
                    level < 2 ? 6 : level < 4 ? 3 : 1.8,
                ],
                ...(level === 4 || level === 5 ? { 'line-dasharray': [3, 2] } : {}),
            },
        })),
    ],
};
const xy = (x: Point): [number, number] => [x.lon, x.lat];
const names: [number, number, string][] = [
    [-8.2, 121.04, 'F L O R E S'],
    [-10.27, 119.98, 'S U M B A'],
    [-10.14, 124.58, 'T I M O R'],
    [-9.56, 121.78, 'Laut Sawu'],
    [-7.95, 121.85, 'Laut Flores'],
    [-7.93, 124.79, 'A L O R'],
    [-11, 122.91, 'R O T E'],
];
const coords = (arr: Point[]) => arr.reduce((box, x) => box.extend(xy(x)), new gl.LngLatBounds());
const general = () => new gl.LngLatBounds([118.89, -11.07], [125.32, -7.97]);
type Hit = {
    x: number;
    y: number;
    r: number;
    item?: Point;
    count?: number;
    next?: number;
    pos: [number, number];
    added?: number;
    existing?: boolean;
    shared?: number;
};
// Offset annotations in screen space only. Clicks and routes use true coordinates.
function placeBadge(origin: Hit, radius: number, occupied: Hit[]) {
    const gap = 5;
    const separation = (h: Hit) => h.r + radius + gap;
    // Keep an independent SPPG cluster at its true location whenever possible.
    const separate = origin.existing || !!origin.item;
    const blocker = separate
        ? occupied.find((h) => (origin.x - h.x) ** 2 + (origin.y - h.y) ** 2 < separation(h) ** 2)
        : origin;
    if (!blocker) return { x: origin.x, y: origin.y };
    const dx = origin.x - blocker.x,
        dy = origin.y - blocker.y;
    const start = !separate
        ? -Math.PI / 4
        : dx * dx + dy * dy < 25
          ? Math.PI / 4
          : Math.atan2(dy, dx);
    const nearby = occupied.filter(
        (h) => Math.abs(h.x - blocker.x) < 110 && Math.abs(h.y - blocker.y) < 110,
    );
    let best = { x: origin.x, y: origin.y },
        bestGap = -Infinity;
    // Alternate around the desired bearing, then try a slightly wider ring.
    for (const extra of [0, 8, 16]) {
        const dist = separation(blocker) + extra;
        for (let i = 0; i < 16; i++) {
            const angle = start + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
            const x = blocker.x + dist * Math.cos(angle),
                y = blocker.y + dist * Math.sin(angle);
            let clearance = Infinity;
            for (const other of nearby) {
                if (other === blocker) continue;
                clearance = Math.min(clearance, Math.hypot(x - other.x, y - other.y) - separation(other));
            }
            if (clearance >= -0.01) return { x, y };
            if (clearance > bestGap) {
                bestGap = clearance;
                best = { x, y };
            }
        }
    }
    return best;
}
type Params = {
    dark: boolean;
    setDark: (value:boolean) => void;
    measure: Measurement;
    mode: string;
    selected: Point | null;
    preview: Point | null;
    wide: boolean;
    toggleWide: () => void;
    directoryVisible: boolean;
    openDirectory: () => void;
    openTable: () => void;
    region: string;
    memory: MapMemory;
    filterKey: string;
    data: Data;
    overview?: React.ReactNode;
    highlight: Point | null;
    onHighlight: (point: Point | null) => void;
    items: Point[];
    tab: number;
    context: boolean;
    existing: Data['units'];
    direct: Data['schools'];
    pending: Data['schools'];
    priority: boolean;
    setPriority: (mode: boolean) => void;
    open: (x: Point) => void;
    focus: Point | null;
    reset: () => void;
};
const ranks: Level[] = ['check', 'low', 'medium', 'high', 'urgent'];
function related(f: Point | null, data: Data): Point[] {
    if (!f) return [];
    if ('id' in f && f.estimatedAccess) {
        const host = data.list.find((s) => s.code === f.service) ?? data.units.find((s) => s.code === f.service);
        return host ? [f, host] : [f];
    }
    const r = 'type' in f ? f : 'id' in f ? data.list.find((x) => x.code === f.service) : undefined;
    if (r) {
        return [
            r,
            ...data.schools.filter((s) => r.members.includes(s.id)),
            ...data.units.filter((u) => r.type === 'sat' && u.code === r.source),
            ...data.list.filter((s) => r.type==='sppg' && s.type==='sat' && s.source===r.code),
        ];
    }
    if ('used' in f)
        return [
            f,
            ...data.list.filter((x) => x.type === 'sat' && x.source === f.code),
            ...data.schools.filter((s) => s.service === f.code),
        ];
    return [f, ...data.units.filter((u) => 'id' in f && u.code === f.service)];
}
export default function Distribution(p: Params) {
    const [paths,setPaths]=useState<Map<string, [number,number][]>>(new Map());
    const routesWorker=useRef<Worker | null>(null);
    useEffect(()=>()=>routesWorker.current?.terminate(),[]);
    useEffect(()=>{
        const focus=p.preview||p.focus;
        if(!focus||!p.data.analysis) return;
        const group=related(focus,p.data);
        const legs=group.flatMap(s=>{
            if(!('id' in s)||!s.roadMeters||!s.service)return [];
            const from=group.find(u=>!('id' in u)&&u.code===s.service);
            return from ? [{ key: s.service + '/' + s.id, a: xy(from), b: s.footJunction ?? xy(s) }] : [];
        });
        if(!legs.length)return;
        const w=routesWorker.current??=new Worker(new URL('./measurement/measure.worker.ts',import.meta.url),{type:'module'});
        const onResponse=({data}:MessageEvent)=>{
            if(data.key===legs[0].key)setPaths(new Map(data.paths));
        };
        w.addEventListener('message',onResponse);
        w.postMessage({legs,key:legs[0].key});
        return ()=>w.removeEventListener('message',onResponse);
    },[p.preview,p.focus,p.data]);
    const div = useRef<HTMLDivElement>(null),
        canvas = useRef<HTMLCanvasElement>(null),
        map = useRef<gl.Map | null>(null);
    const frame = useRef<HTMLDivElement>(null);
    const initial = p.memory.layers;
    const {dark, setDark} = p;
    const [hidden, setHidden] = useState<string[]>([]);
    const key = p.priority && p.items.some((x) => 'level' in x) ? (Object.keys(levels) as Level[]) : null;
    const legendMode = key ? 'priority' : 'distribution';
    useEffect(() => setHidden(prev => prev.length ? [] : prev), [legendMode, p.tab, p.mode, p.filterKey]);
    const [menu, setMenu] = useState(false),
        [roads, setRoads] = useState(initial?.[0] ?? true),
        [lines, setLines] = useState(initial?.[1] ?? true),
        [showUnits, setUnits] = useState(initial?.[2] ?? true),
        [showSchools, setSchools] = useState(initial?.[3] ?? true),
        [showSupply, setSupply] = useState(initial?.[4] ?? true),
        [terrain, setTerrain] = useState(initial?.[5] ?? true);
    useEffect(() => {
        p.memory.layers = [roads, lines, showUnits, showSchools, showSupply, terrain, dark];
    }, [roads, lines, showUnits, showSchools, showSupply, terrain, dark]);
    const [tip, setTip] = useState<Hit>(),
        [failed, setFailed] = useState(false);
    const current = useRef(p);
    current.current = p;
    const state = useRef({
        draw: () => {},
        hits: [] as Hit[],
        villages: [] as typeof names,
    });
    const info = state.current;
    // The side panels float above the map. Only explicit navigation uses
    // their current geometry; resizing a panel must never move the camera.
    function margins() {
        const full = div.current!.getBoundingClientRect(),
            area = frame.current!.getBoundingClientRect();
        return {
            left: Math.max(0, area.left - full.left),
            right: Math.max(0, full.right - area.right),
            top: Math.max(0, area.top - full.top),
            bottom: Math.max(0, full.bottom - area.bottom),
        };
    }
    function centerOffset(): [number, number] {
        const inset = margins();
        return [(inset.left - inset.right) / 2, (inset.top - inset.bottom) / 2];
    }
    function fit(animate = false, preview?: Point | null) {
        const m = map.current;
        if (!m) return;
        const { items, data } = current.current;
        const focus = preview || current.current.focus;
        const points = focus
            ? related(focus, data)
            : items.length === 1 && 'type' in items[0]
              ? related(items[0], data)
              : items;
        // Show cross-border suppliers too. Keep an empty build region centred on its existing service.
        const scope = current.current;
        const visible = !focus && !points.length && scope.pending.length
            ? scope.pending
            : !focus && scope.tab === 0 && scope.context
              ? [...points, ...scope.existing, ...scope.pending] : points;
        // On a shared-site preview show the school routes in detail. Full focus still includes the supplier.
        const local = preview && 'type' in preview && preview.shared;
        const box = visible.length
            ? coords(local ? visible.filter((x) => !('used' in x)) : visible)
            : general();
        if (points.length < 20 && !(focus && 'id' in focus && focus.estimatedAccess)) {
            for (const r of points) {
                if (!('type' in r) || !r.via) continue;
                for (const stop of r.via) box.extend(stop);
                const supplier = data.units.find((u) => u.code === r.source);
                if (supplier) box.extend(xy(supplier));
                for (const s of data.schools) if (s.service === r.code) box.extend(xy(s));
            }
        }
        if (local)
            for (const trip of Object.values(local.trips))
                for (const point of trip.path) box.extend(point);
        if (points.length > 200 && box.getEast() - box.getWest() > 5.8) box.extend(general());
        const w = frame.current!.clientWidth,
            h = frame.current!.clientHeight;
        if (w < 100 || h < 100) return;
        const inset = margins();
        const bar = frame.current!.querySelector('.resultBar')?.getBoundingClientRect();
        const barHeight = bar ? frame.current!.getBoundingClientRect().bottom - bar.top + 24 : 0;
        m.fitBounds(box, {
            padding: {
                top: inset.top + Math.min(h * 0.21, 88),
                bottom: inset.bottom + Math.max(
                    points.length>200 && scope.overview && w-inset.left-inset.right>735 ? Math.min(h*0.22,158) : 0,
                    Math.min(h * 0.36, barHeight),
                    scope.pending.length && !points.length
                        ? Math.min(h * 0.36, w < 520 ? 178 : 152)
                        : Math.min(h * 0.25, w < 520 ? 95 : 83),
                ),
                left: inset.left + Math.min(w * 0.11, 64),
                right: inset.right + Math.min(w * 0.13, 74),
            },
            maxZoom: 13.5,
            duration: animate ? 360 : 0,
        });
    }
    useEffect(() => {
        let m: gl.Map;
        try {
            m = new gl.Map({
                container: div.current!,
                style,
                center: [122, -9.4],
                zoom: 6,
                minZoom: 4,
                maxZoom: 17,
                attributionControl: false,
                renderWorldCopies: false,
                dragRotate: false,
                touchPitch: false,
                pitchWithRotate: false,
                fadeDuration: 0,
            });
        } catch {
            setFailed(true);
            return;
        }
        map.current = m;
        m.touchZoomRotate.disableRotation();
        m.addControl(new gl.ScaleControl({ maxWidth: 84, unit: 'metric' }), 'bottom-left');
        const observer = new ResizeObserver(() => m.resize());
        observer.observe(div.current!);
        m.on('moveend', () => {
            frame.current?.classList.toggle('zoomedIn', m.getZoom() >= 8.4);
            p.memory.view = { center: m.getCenter().toArray(), zoom: m.getZoom() };
        });
        const keyboard = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setMenu(false);
        };
        const closeMenu = (e: PointerEvent) => {
            if (!(e.target as Element).closest('.layerList,.layers')) setMenu(false);
        };
        document.addEventListener('keydown', keyboard);
        document.addEventListener('pointerdown', closeMenu);
        fetch('/labels.json')
            .then((r) => r.json())
            .then((v) => {
                info.villages = v;
                info.draw();
            })
            .catch(() => {});
        m.on('render', () => info.draw());
        m.on('movestart', () => {
            current.current.onHighlight(null);
            setTip(undefined);
        });
        const find = (e: gl.MapMouseEvent) =>
            info.hits.find((h) => (e.point.x - h.x) ** 2 + (e.point.y - h.y) ** 2 <= (h.r + 4) ** 2);
        m.on('mousemove', (e) => {
            if (m.isMoving()) return;
            const h = find(e);
            setTip(h);
            current.current.onHighlight(h?.item ?? null);
            m.getCanvas().style.cursor = h ? 'pointer' : current.current.measure.active ? 'crosshair' : '';
        });
        m.on('mouseout', () => {
            setTip(undefined);
            current.current.onHighlight(null);
        });
        m.on('click', (e) => {
            const h = find(e);
            setTip(undefined);
            current.current.onHighlight(null);
            const measure = current.current.measure;
            if (measure.active && (h?.item || !h)) {
                measure.pick(h?.item ? xy(h.item) : e.lngLat.toArray(), h?.item);
            } else if (h?.item) current.current.open(h.item);
            else if (h)
                m.easeTo({
                    center: h.pos,
                    offset: centerOffset(),
                    zoom: Math.min(17, Math.max(h.next || 0, m.getZoom() + 1)),
                    duration: 360,
                });
        });
        return () => {
            document.removeEventListener('keydown', keyboard);
            document.removeEventListener('pointerdown', closeMenu);
            observer.disconnect();
            m.remove();
            map.current = null;
        };
    }, []);
    useEffect(() => {
        const m = map.current;
        if (!m) return;
        const toggle = () => {
            // Style the local basemap separately from the data overlays.
            m.setPaintProperty('water', 'background-color', dark ? '#0d192a' : '#cee3fa');
            m.setPaintProperty('land', 'fill-color', dark ? '#344961' : '#f1f5f1');
            m.setPaintProperty('islands', 'fill-color', dark ? '#263446' : '#fcfcf6');
            for (const width of shelfWidths) {
                m.setPaintProperty('shelf' + width, 'line-color', dark ? '#274569' : '#ffffff');
            }
            m.setPaintProperty('border', 'line-color', dark ? '#7a93ad' : '#909fae');
            m.setPaintProperty(
                'terrain',
                'raster-opacity',
                dark
                    ? ['interpolate', ['linear'], ['zoom'], 5.9, 0, 7, 0.08, 10, 0.05, 12, 0]
                    : ['interpolate', ['linear'], ['zoom'], 5.9, 0, 7, 0.46, 10, 0.35, 12, 0],
            );
            m.setLayoutProperty('terrain', 'visibility', terrain ? 'visible' : 'none');
            for (const layer of style.layers) {
                if (layer.type !== 'line' || !layer.id.startsWith('roads')) continue;
                const level = Number(layer.id.slice(5));
                const line =
                    level >= 6 ? '#3886aa' : level < 2 ? '#af9172' : level < 4 ? '#657e93' : '#506779';
                m.setPaintProperty(layer.id, 'line-color', dark ? line : layer.paint?.['line-color']);
                m.setLayoutProperty(layer.id, 'visibility', roads ? 'visible' : 'none');
            }
        };
        // The basemap can be styled before the road tiles finish loading.
        if (m.getLayer('water')) toggle();
        else m.once('styledata', toggle);
        return () => {
            m.off('styledata', toggle);
        };
    }, [roads, terrain, dark]);
    useEffect(() => {
        const m = map.current;
        if (!m) return;
        const { priority, data } = p;
        const focus = p.preview || p.focus;
        const items = hidden.length && !focus
            ? p.items.filter(item => !hidden.includes(priority && 'level' in item ? item.level : kind(item)))
            : p.items;
        const schools = new Map(data.schools.map((s) => [s.id, s]));
        // The existing network is geographic context, never part of investment totals.
        const unitsByCode = new Map(data.units.map((u) => [u.code, u]));
        const kitchens = new Map(data.list.map((r) => [r.code, r]));
        const shared = new Map<string, number>();
        const existing = (
            p.tab === 2
                ? items.filter((x): x is Data['units'][number] => 'used' in x && !x.proposed)
                : showUnits
                  ? p.existing
                  : []
        ).filter((u) => {
            const loc = xy(u).join();
            shared.set(loc, (shared.get(loc) || 0) + 1);
            return shared.get(loc) === 1;
        });
        const network = new Supercluster<{ i: number; n: number }, { n: number }>({
            radius: 42,
            maxZoom: 10,
            map: ({ n }) => ({ n }),
            reduce: (acc, v) => {
                acc.n += v.n;
            },
        }).load(
            existing.map((u, i) => ({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: xy(u) },
                properties: { i, n: shared.get(xy(u).join())! },
            })),
        );
        const grouped = new Supercluster<
            { i: number; added: number; rank: number },
            { added: number; rank: number }
        >({
            radius: 55,
            maxZoom: 14,
            minPoints: 2,
            extent: 512,
            map: (props) => ({ added: props.added, rank: props.rank }),
            reduce: (acc, c) => {
                acc.added += c.added;
                acc.rank = Math.max(acc.rank, c.rank);
            },
        }).load(
            items.flatMap((item, i) =>
                kind(item) === 'unit'
                    ? []
                    : [
                          {
                              type: 'Feature',
                              geometry: { type: 'Point', coordinates: xy(item) },
                              properties: {
                                  i,
                                  added: Number(kind(item) === 'sppg' || kind(item) === 'newUnit'),
                                  rank: 'level' in item ? ranks.indexOf(item.level) : 0,
                              },
                          },
                      ],
            ),
        );
        const detail = related(focus, data);
        const ctx = canvas.current!.getContext('2d')!;
        const draw = () => {
            const c = canvas.current;
            if (!c) return;
            const w = c.clientWidth,
                h = c.clientHeight,
                dpr = Math.min(2, window.devicePixelRatio),
                z = m.getZoom();
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            info.hits = [];
            const font = (size: number, weight = 500) =>
                (ctx.font = weight + ' ' + size + 'px "IBM Plex Sans Variable", sans-serif');
            const circle = (x: number, y: number, r: number, fill: string, border = 0) => {
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fillStyle = fill;
                ctx.fill();
                if (border) {
                    ctx.strokeStyle = 'white';
                    ctx.lineWidth = border;
                    ctx.stroke();
                }
            };
            const cells = new Set();
            font(z < 9 ? 11 : 12, z < 9 ? 600 : 500);
            for (const [lat, lon, s] of z < 5.65 ? [] : z < 9 ? names : info.villages) {
                const { x, y } = m.project([lon, lat]);
                if (x < 0 || x > w || y < 0 || y > h) continue;
                const key = Math.round(x / 108) + '-' + Math.round(y / 38);
                if (cells.has(key)) continue;
                cells.add(key);
                if (z >= 9) {
                    ctx.lineWidth = 3;
                    ctx.strokeStyle = dark ? '#172637ee' : '#fcfdf5df';
                    ctx.strokeText(s, x, y);
                }
                if (z < 9) ctx.font = s.startsWith('Laut') ? 'italic 14px Georgia,serif' : '600 11.5px "IBM Plex Sans Variable",sans-serif';
                ctx.fillStyle = dark ? '#b4c2d6' : z < 9 ? '#536e88' : '#536074';
                ctx.fillText(s, x, y);
            }
            const link = (a: Point, b: Point, dash = false) => {
                if (current.current.measure.active) return;
                if (dash ? !showSupply : !lines) return;
                const start = m.project(xy(a)),
                    end = m.project(xy(b));
                ctx.beginPath();
                ctx.moveTo(start.x, start.y);
                const via = 'type' in a ? a.via : 'type' in b ? b.via?.slice().reverse() : undefined;
                if (dash && via) for (const port of via) {
                    const p = m.project(port);
                    ctx.lineTo(p.x,p.y);
                }
                const trip = 'type' in a && 'id' in b ? a.shared?.trips[b.id] : undefined;
                const school = 'id' in a ? a : 'id' in b ? b : undefined;
                const geometry=focus && school ? paths.get(school.service+'/'+school.id) : undefined;
                if (focus && school?.footJunction) {
                    // The stored footpath starts at the school. The vehicle must stop at the junction.
                    const origin = school === a ? b : a;
                    const drawLeg = (points: [number, number][], color: string, dashed: boolean) => {
                        ctx.beginPath();
                        for (const [i, point] of points.entries()) {
                            const pos = m.project(point);
                            if (i === 0) ctx.moveTo(pos.x, pos.y);
                            else ctx.lineTo(pos.x, pos.y);
                        }
                        ctx.strokeStyle = color;
                        ctx.lineWidth = 2;
                        ctx.setLineDash(dashed ? [4, 3] : []);
                        ctx.stroke();
                        ctx.setLineDash([]);
                    };
                    if (geometry) drawLeg([xy(origin), ...geometry, school.footJunction], dark ? '#50d3b9' : '#007d79', false);
                    drawLeg([xy(school), ...(school.footLine ?? school.footTrail ?? []), school.footJunction],
                        dark ? '#ffd98a' : '#a35900', true);
                    return;
                }
                if(geometry) for(const point of school===a?geometry.slice().reverse():geometry){
                    const pos=m.project(point);
                    ctx.lineTo(pos.x,pos.y);
                }
                if (trip)
                    for (const point of trip.path) {
                        const step = m.project(point);
                        ctx.lineTo(step.x, step.y);
                    }
                ctx.lineTo(end.x, end.y);
                ctx.lineWidth = dash ? 1.6 : 1.8;
                ctx.strokeStyle = school?.estimatedAccess ? (dark ? '#ffd98a' : '#a35900') :
                    dark ? (dash ? '#c6a5ff' : '#50d3b9') : dash ? '#8856c7' : '#007d79ca';
                ctx.setLineDash(school?.estimatedAccess ? [3, 4] : dash ? [6, 4] : []);
                ctx.stroke();
                ctx.setLineDash([]);
            };
            const seen = new Set<string>();
            const marker = (item: Point, offset = false) => {
                const pos = xy(item);
                let { x, y } = m.project(pos);
                if (x < -32 || x > w + 32 || y < -32 || y > h + 32) return;
                const school = 'id' in item,
                    role = kind(item),
                    col = priority && 'level' in item ? colors[item.level] : colors[role];
                const selected = current.current.selected ?? focus;
                const member = school && selected && 'type' in selected && selected.shared &&
                    selected.members.includes(item.id);
                const separateSupply = role === 'unit' && items.length < 15 && z < 10 && !focus;
                if (member || separateSupply) {
                    // A road-based site may be almost on top of a school. Keep the site
                    // and routes fixed and connect displaced school labels to their anchors.
                    const taken = info.hits.flatMap(h =>
                        separateSupply && h.item
                            ? [{...h, y: h.y + 10, r: 23}]
                            : h.item === selected ? [h, { ...h, y: h.y + 20, r: 16 }] : [h]);
                    const shift = separateSupply ? 10 : 0;
                    const size = separateSupply ? 21 : 6;
                    const label = placeBadge({ x, y: y + shift, pos, item, r: size }, size, taken);
                    label.y -= shift;
                    if (x !== label.x || y !== label.y) {
                        ctx.beginPath();
                        ctx.moveTo(x, y);
                        ctx.lineTo(label.x, label.y);
                        ctx.lineWidth = 1.2;
                        ctx.strokeStyle = col;
                        ctx.stroke();
                        x = label.x;
                        y = label.y;
                    }
                } else if (seen.has(pos.join()) && school) return;
                if (!member && !separateSupply && offset && seen.has(pos.join())) x += 23;
                seen.add(pos.join());
                const r = school ? 6 : role === 'sppg' || role === 'newUnit' ? 12 : 9;
                const isFocus = focus && code(focus) === code(item);
                circle(x, y, r + 4, col + '30');
                circle(x, y, r, col, 1.8);
                if (!school) {
                    circle(x, y, 2.8, 'white');
                    if (z > 10 || focus || items.length < 15) {
                        const n = role === 'unit' ? shared.get(pos.join()) || 1 : 1;
                        const s = code(item) + (n > 1 ? ' +' + (n - 1) : '');
                        font(11, 650);
                        const dx = ctx.measureText(s).width / 2 + 5;
                        ctx.fillStyle = col;
                        ctx.fillRect(x - dx, y + r + 2, dx * 2, 16);
                        ctx.fillStyle = 'white';
                        ctx.fillText(s, x, y + r + 10);
                    }
                }
                if (isFocus) {
                    ctx.beginPath();
                    ctx.arc(x, y, r + 5, 0, 2 * Math.PI);
                    ctx.strokeStyle = '#161616';
                    ctx.lineWidth = 1.8;
                    ctx.stroke();
                }
                info.hits.push({
                    x,
                    y,
                    r,
                    item,
                    pos,
                    shared: role === 'unit' ? shared.get(pos.join()) : undefined,
                });
            };
            if (focus) {
                const center = detail[0];
                for (const x of detail.slice(1)) {
                    if (
                        'type' in center &&
                        (center.type === 'sppg' || (center.shared && p.preview)) &&
                        'used' in x
                    )
                        continue;
                    link(
                        center,
                        x,
                        !('id' in x) && !('id' in center),
                    );
                }
                for (const x of detail) marker(x, true);
            } else {
                const groups = grouped.getClusters(
                    m.getBounds().toArray().flat() as [number, number, number, number],
                    z >= 10 ? Math.round(z) : Math.floor(z),
                );
                const singles: Point[] = [];
                const badges: Hit[] = [];
                for (const f of groups) {
                    if (!('cluster' in f.properties)) {
                        singles.push(items[f.properties.i]);
                        continue;
                    }
                    const pos = f.geometry.coordinates as [number, number],
                        { x, y } = m.project(pos);
                    const { cluster_id: id, point_count: count, added, rank } = f.properties;
                    const compact = w < 620 && z < 7;
                    const r = compact
                        ? 10 + Math.min(6, Math.log2(count) * 0.8)
                        : 12 + Math.min(9, Math.log2(count) * 1.15);
                    const col =
                        priority && items.length && 'level' in items[0]
                            ? colors[ranks[rank]]
                            : colors.count;
                    circle(x,y,r+5,col+'1c');
                    ctx.shadowColor = '#15296458';
                    ctx.shadowBlur = 7;
                    ctx.shadowOffsetY = 2;
                    circle(x,y,r,col,2.25);
                    ctx.shadowColor = 'transparent';
                    ctx.shadowOffsetY = 0;
                    ctx.fillStyle = 'white';
                    font(compact ? 11.5 : 13, 650);
                    ctx.fillText(String(count), x, y + 0.4);
                    const main = {
                        x,
                        y,
                        r,
                        count,
                        pos,
                        added,
                        next: grouped.getClusterExpansionZoom(id),
                    };
                    info.hits.push(main);
                    if (added) badges.push(main);
                }
                const visible = z >= 10 || items.length === 1 || (items.length<20 && items.some(x=>'type' in x && x.water));
                const viewport = m.getBounds();
                const extra =
                    visible && showSchools && p.tab === 0
                        ? p.direct.filter(
                              (s) =>
                                  !!s.service && unitsByCode.has(s.service) && viewport.contains(xy(s)),
                          )
                        : [];
                if (visible && showUnits) {
                    const drawn = new Set(singles.map(code));
                    for (const x of singles)
                        if ('type' in x && x.type === 'sat') {
                            const u = unitsByCode.get(x.source);
                            if (u && !(u.proposed && hidden.includes('sppg'))) {
                                link(x, u, true);
                                if (u.proposed && !drawn.has(u.code) && viewport.contains(xy(u))) {
                                    marker(u, true);
                                    drawn.add(u.code);
                                }
                            }
                        }
                    for (const s of extra) link(unitsByCode.get(s.service!)!, s);
                }
                if (visible && showSchools && lines)
                    for (const r of singles)
                        if ('type' in r)
                            for (const id of r.members) {
                                const s = schools.get(id);
                                if (s) link(r, s);
                            }
                if (visible && p.tab === 1 && lines) {
                    const hosts = new Map<string, Point>();
                    for (const s of singles) {
                        if (!('id' in s) || !s.estimatedAccess || !s.service) continue;
                        const host = kitchens.get(s.service) ?? unitsByCode.get(s.service);
                        if (!host || ('used' in host && !showUnits)) continue;
                        link(s, host);
                        if (!('used' in host) || !existing.length) hosts.set(host.code, host);
                    }
                    for (const host of hosts.values()) marker(host, true);
                }
                for (const x of singles) marker(x, true);
                for (const s of extra) marker(s);
                if (showSchools && !hidden.includes('check') && (z >= 9 || !items.length)) {
                    for (const s of p.pending) if (viewport.contains(xy(s))) marker(s);
                }
                if (visible && showSchools)
                    for (const r of singles)
                        if ('type' in r)
                            for (const id of r.members) {
                                const s = schools.get(id);
                                if (s) marker(s);
                            }
                const bounds = m.getBounds().toArray().flat() as [number, number, number, number];
                for (const f of network.getClusters(bounds, z >= 10 ? Math.round(z) : Math.floor(z))) {
                    if (!('cluster' in f.properties)) {
                        const u = existing[f.properties.i];
                        if (!singles.some((s) => code(s) === u.code)) marker(u, true);
                        continue;
                    }
                    const pos = f.geometry.coordinates as [number, number];
                    const { x, y } = m.project(pos);
                    badges.push({
                        x,
                        y,
                        r: 10,
                        pos,
                        count: f.properties.n,
                        existing: true,
                        next: network.getClusterExpansionZoom(f.properties.cluster_id),
                    });
                }
                // Place badges after all primary markers so nearby clusters and
                // other badges both participate in the same collision check.
                for (const badge of badges) {
                    const text = String(badge.existing ? badge.count : badge.added);
                    font(10.5, 650);
                    const r = Math.max(10, Math.ceil(ctx.measureText(text).width / 2 + 4));
                    const { x, y } = placeBadge(badge, r, info.hits);
                    circle(x, y, r, badge.existing ? colors.unit : colors.sppg, 1.8);
                    ctx.fillStyle = 'white';
                    ctx.fillText(text, x, y + 0.35);
                    info.hits.push({ ...badge, x, y, r });
                }
            }
            // Keep the chosen location visible even when its coordinate belongs to a cluster.
            const selected = current.current.selected;
            if (selected) {
                const hit = info.hits.find((h) => h.item === selected);
                if (!hit) marker(selected, true);
                const at = hit || info.hits.find((h) => h.item === selected);
                if (at) {
                    ctx.beginPath();
                    ctx.arc(at.x, at.y, at.r + 5, 0, Math.PI * 2);
                    ctx.strokeStyle = 'white';
                    ctx.lineWidth = 5;
                    ctx.stroke();
                    ctx.strokeStyle = '#0f62fe';
                    ctx.lineWidth = 2.5;
                    ctx.stroke();
                }
            }
            info.hits.reverse();
            drawMeasure(ctx, m, current.current.measure);
        };
        info.draw = draw;
        draw();
        setTip(undefined);
        return () => {
            info.draw = () => {};
        };
    }, [
        p.items,
        p.preview,
        p.focus,
        paths,
        p.data,
        p.priority,
        lines,
        p.existing,
        p.direct,
        p.pending,
        p.tab,
        hidden,
        showUnits,
        showSchools,
        showSupply,
        dark,
    ]);
    function fitMeasurement() {
        const m = map.current, area = frame.current;
        const { points, route } = current.current.measure;
        if (!m || !area || !points?.length) return;
        const bounds = new gl.LngLatBounds();
        for (const p of points) bounds.extend(p.pos);
        for (const pos of route?.path ?? []) bounds.extend(pos);
        const panel = area.querySelector('.measurePanel');
        const inset = margins(), w = area.clientWidth, h = area.clientHeight;
        if (w < 100 || h < 100) return;
        const bottom = panel ? area.getBoundingClientRect().bottom - panel.getBoundingClientRect().top : 50;
        m.fitBounds(bounds, {
            padding: {
                top: inset.top + Math.min(84, h * 0.27),
                bottom: inset.bottom + Math.min(bottom + 28, h * 0.56),
                left: inset.left + Math.min(50, w * 0.12),
                right: inset.right + Math.min(70, w * 0.19),
            },
            maxZoom: 15,
            duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 340,
        });
    }
    useEffect(() => {
        const m = map.current;
        if (!m) return;
        m.getCanvas().style.cursor = p.measure.active ? 'crosshair' : '';
        if (p.measure.active) m.doubleClickZoom.disable();
        else m.doubleClickZoom.enable();
        setTip(undefined);
    }, [p.measure.active]);
    useEffect(() => {
        info.draw();
        const { points, result, autoFit } = p.measure;
        if (autoFit.current && (points?.length === 1 || result)) {
            p.measure.autoFit.current = false;
            fitMeasurement();
        } else if (points && result && map.current && frame.current) {
            // A search or pan while choosing B may have left A outside the visible pane.
            const m = map.current, area = frame.current, inset = margins();
            const panel = area.querySelector('.measurePanel')?.getBoundingClientRect();
            const bounds = div.current!.getBoundingClientRect();
            if (points.some(({pos}) => {
                const {x,y} = m.project(pos);
                return x < inset.left + 14 || x > inset.left + area.clientWidth - 14 ||
                    y < inset.top + 14 || y > inset.top + area.clientHeight - 14 ||
                    (panel && x + bounds.left < panel.right + 14 && y + bounds.top > panel.top - 14);
            })) fitMeasurement();
        }
    }, [p.measure.points, p.measure.result]);
    const first = useRef(true);
    const previousMode = useRef(p.mode);
    useEffect(() => {
        const memory = p.memory;
        const switching = previousMode.current !== p.mode;
        previousMode.current = p.mode;
        if (memory.filters !== p.filterKey) {
            delete memory.beforeSelection;
        }
        if (first.current && !p.focus && memory.filters === p.filterKey && memory.view) {
            map.current?.jumpTo(memory.view);
        } else if (!switching) {
            fit(!!p.focus);
        }
        memory.filters = p.filterKey;
        first.current = false;
    }, [p.items, p.focus, p.mode, p.pending]);
    useEffect(() => {
        const m = map.current;
        if (!m) return;
        const x = p.selected,
            memo = p.memory;
        const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320;
        if (x) {
            memo.beforeSelection ??= { center: m.getCenter().toArray(), zoom: m.getZoom() };
            m.resize();
            if (p.preview) fit(!!duration, p.preview);
            else
                m.easeTo({
                    center: xy(x),
                    offset: centerOffset(),
                    zoom: Math.max(m.getZoom(), 11.6),
                    duration,
                });
        } else if (memo.beforeSelection) {
            if (!p.focus && memo.filters === p.filterKey) m.easeTo({ ...memo.beforeSelection, duration });
            delete memo.beforeSelection;
        }
        info.draw();
        setTip(undefined);
    }, [p.selected, p.preview]);
    // A preview follows the true position, including sites inside a numbered group.
    // Keep the camera and the hit targets untouched until the user chooses a location.
    const beacon = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const m = map.current, node = beacon.current, item = p.highlight;
        if (!m || !node || !item) return;
        const place = () => {
            const at = m.project(xy(item));
            const margin = margins();
            const left = margin.left + 42, right = m.getContainer().clientWidth - margin.right - 42;
            const top = margin.top + 90, bottom = m.getContainer().clientHeight - margin.bottom - 66;
            const x = Math.min(right, Math.max(left, at.x));
            const y = Math.min(bottom, Math.max(top, at.y));
            node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
            node.classList.toggle('edge', x !== at.x || y !== at.y);
            node.style.setProperty('--angle', Math.atan2(at.y - y, at.x - x) + 'rad');
        };
        place();
        m.on('move', place);
        return () => { m.off('move', place); };
    }, [p.highlight]);
    const t = tip?.item;
    const legendKeys = key ? [...key, 'unit' as const, 'school' as const]
        : (['sat', 'sppg', 'unit', 'school', 'count', 'check'] as const);
    return (
        <div className={dark ? 'geo night' : 'geo'}>
            <div className="map" ref={div} />
            <canvas ref={canvas} className="marks" aria-hidden />
            {p.highlight && <div className="mapBeacon" ref={beacon} aria-hidden>
                <i /><b>{code(p.highlight)}</b>
            </div>}
            <div className="mapFrame" ref={frame}>
                <div className="mapTop">
                    <div className="modeTools">
                        {!p.directoryVisible && (
                            <button
                                className="locate"
                                title="Cari lokasi (/)"
                                aria-label="Cari lokasi"
                                onClick={p.openDirectory}
                            >
                                <Search size={17} />
                                <span>{p.region}</span>
                            </button>
                        )}
                        <div className="segment">
                            {[false, true].map((v, i) => (
                                <button
                                    key={i}
                                    aria-pressed={p.priority === v}
                                    onClick={() => p.setPriority(v)}
                                >
                                    {v ? <Target /> : <MapIcon />}
                                    {v ? 'Prioritas' : 'Distribusi'}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="viewTools">
                        <button
                            className="measureToggle"
                            aria-label="Ukur jarak"
                            aria-pressed={p.measure.active}
                            title="Ukur jarak dan waktu tempuh"
                            onClick={p.measure.active ? p.measure.close : p.measure.reset}
                        >
                            <Ruler size={18} />
                            <span>Ukur</span>
                        </button>
                        <button
                            className="openLocations"
                            aria-label="Buka tabel lokasi"
                            aria-haspopup="dialog"
                            title="Tabel lokasi (T)"
                            onClick={() => {
                                setMenu(false);
                                p.openTable();
                            }}
                        >
                            <Table size={17} />
                            <span>Tabel</span>
                        </button>
                        <button
                            className="layers"
                            aria-label="Lapisan"
                            title="Lapisan"
                            aria-expanded={menu}
                            onClick={() => setMenu(!menu)}
                        >
                            <Layers />
                            <span>Lapisan</span>
                            <ChevronDown />
                        </button>
                        <button
                            className="expandMap"
                            aria-pressed={p.wide}
                            aria-label={p.wide ? 'Pulihkan tampilan' : 'Perluas peta'}
                            title={p.wide ? 'Pulihkan tampilan (Esc)' : 'Perluas peta'}
                            onClick={p.toggleWide}
                        >
                            {p.wide ? <Minimize size={18} /> : <Maximize size={18} />}
                        </button>
                    </div>
                </div>
                {menu && (
                    <div className="layerList">
                        <div className="baseSwitch">
                            <button aria-pressed={!dark} onClick={() => setDark(false)}>
                                Terang
                            </button>
                            <button aria-pressed={dark} onClick={() => setDark(true)}>
                                Gelap
                            </button>
                        </div>
                        <Checkbox
                            id="existing"
                            labelText={'SPPG eksisting · ' + fmt(p.existing.length)}
                            disabled={p.tab === 2 || !!p.focus || !!p.preview}
                            checked={showUnits || p.tab === 2 || !!p.focus || !!p.preview}
                            onChange={() => setUnits(!showUnits)}
                        />
                        <Checkbox
                            id="supply"
                            labelText="Garis pasokan SPPG"
                            checked={showSupply}
                            onChange={() => setSupply(!showSupply)}
                        />
                        <Checkbox
                            id="schools"
                            labelText="Titik SD"
                            disabled={p.tab === 1 || !!p.focus || !!p.preview}
                            checked={showSchools || p.tab === 1 || !!p.focus || !!p.preview}
                            onChange={() => setSchools(!showSchools)}
                        />
                        <Checkbox
                            id="jalan"
                            labelText="Jalan dan sungai"
                            checked={roads}
                            onChange={() => setRoads(!roads)}
                        />
                        <Checkbox
                            id="medan"
                            labelText="Relief wilayah"
                            checked={terrain}
                            onChange={() => setTerrain(!terrain)}
                        />
                        <Checkbox
                            id="garis"
                            labelText="Garis layanan"
                            checked={lines}
                            onChange={() => setLines(!lines)}
                        />
                    </div>
                )}
                {p.focus && !p.preview && !p.measure.active && (
                    <div className="focusLabel">
                        <button onClick={p.reset} title="Keluar dari fokus">
                            <span>
                                {code(p.focus)} · {label(p.focus)}
                            </span>
                            <Close />
                        </button>
                    </div>
                )}
                <div className="zoom">
                    <button
                        title="Cakupan awal"
                        onClick={() => {
                            if (p.preview) fit(false, p.preview);
                            else {
                                p.reset();
                                fit();
                            }
                        }}
                    >
                        <CenterToFit size={20} />
                    </button>
                    <button
                        title="Perbesar"
                        onClick={() => {
                            map.current?.zoomIn();
                        }}
                    >
                        <Add size={20} />
                    </button>
                    <button
                        title="Perkecil"
                        onClick={() => {
                            map.current?.zoomOut();
                        }}
                    >
                        <Subtract size={20} />
                    </button>
                </div>
                {p.measure.active ? <MeasurePanel measure={p.measure} fit={fitMeasurement} /> : p.overview}
                <div className="legend" role="group" aria-label="Lapisan di peta">
                    {legendKeys.map(k => {
                        const title = k === 'count' ? 'Jumlah lokasi'
                            : k in levels ? levels[k as Level] : kinds[k as keyof typeof kinds];
                        const content = <><i style={{ background: colors[k] }} />{title}</>;
                        const toggle = !p.focus && !p.preview && k !== 'count' &&
                            (k === 'unit' ? p.tab !== 2 : k === 'school' ? p.tab !== 1 : p.tab === 0);
                        const active = k === 'unit' ? showUnits : k === 'school' ? showSchools : !hidden.includes(k);
                        return <span key={k}>{toggle ? (
                            <button aria-pressed={active} title={(active ? 'Sembunyikan ' : 'Tampilkan ') + title}
                                onClick={() => {
                                    if (k === 'unit') setUnits(!showUnits);
                                    else if (k === 'school') setSchools(!showSchools);
                                    else setHidden(prev => active ? [...prev, k] : prev.filter(v => v !== k));
                                }}>{content}</button>
                        ) : content}</span>;
                    })}
                    {p.data.analysis?.projection && !key && <span><i style={{width:14,height:0,borderTop:'2px dashed #a35900',borderRadius:0}}/> Proyeksi akses</span>}
                </div>
                <small className="credit">
                    © OpenStreetMap · Geofabrik · geoBoundaries · BPS/WFP/OCHA · Mapzen
                </small>
            </div>
            {tip && (
                <div
                    className="mapTip"
                    style={{
                        left: Math.max(
                            4,
                            Math.min(
                                tip.x + 20,
                                (frame.current?.getBoundingClientRect().right ?? innerWidth) - 248,
                            ),
                        ),
                        top: Math.max(
                            4,
                            Math.min(
                                Math.max(62, tip.y - 78),
                                (frame.current?.offsetHeight || 550) - 146,
                            ),
                        ),
                    }}
                >
                    {t ? (
                        <>
                            <small>
                                {'type' in t && t.shared
                                    ? 'Satelit gabungan · Titik survei'
                                    : kinds[kind(t)]}{' '}
                                · {code(t)}
                            </small>
                            <b>{label(t)}</b>
                            {'proxy' in t && t.proxy && (
                                <span>
                                    Acuan desa
                                    {(tip.shared || 0) > 1
                                        ? ' · ' + tip.shared + ' SPPG di titik ini'
                                        : ''}
                                </span>
                            )}
                            <span>
                                {t.kec} · {t.kab}
                            </span>
                            <strong>
                                {p.measure.active
                                    ? (p.measure.points?.length === 2 ? 'Ganti titik B' : 'Pilih titik ' + (p.measure.points?.length ? 'B' : 'A'))
                                    : 'pupils' in t
                                    ? fmt(t.pupils) +
                                      ' murid · ' +
                                      t.members.length +
                                      ' SD · Fase ' +
                                      t.phase
                                    : 'students' in t
                                      ? fmt(t.students) + ' murid'
                                      : fmt(t.remaining) + ' porsi tersisa'}
                            </strong>
                        </>
                    ) : (
                        <>
                            <b>
                                {tip.count} {tip.existing ? 'SPPG eksisting' : 'lokasi berdekatan'}
                            </b>
                            {!!tip.added && <span>{tip.added} SPPG baru</span>}
                            <span>Klik untuk memperbesar</span>
                        </>
                    )}
                </div>
            )}
            {failed && (
                <div className="mapProblem">
                    WebGL tidak tersedia. Aktifkan akselerasi grafis untuk memuat peta.
                </div>
            )}
        </div>
    );
}
