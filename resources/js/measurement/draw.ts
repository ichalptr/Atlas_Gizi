import type { Map as AtlasMap } from 'maplibre-gl';
import type { Measurement } from './Measure';
import type { Coord } from './route';

// Draw after Atlas markers so both stops remain visible over dense clusters.
export function drawMeasure(ctx: CanvasRenderingContext2D, map: AtlasMap, { points, route }: Measurement) {
    if (!points?.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    function line(path: Coord[], color: string, width: number, dash: number[] = []) {
        ctx.beginPath();
        for (const pos of path) {
            const { x, y } = map.project(pos);
            ctx.lineTo(x, y);
        }
        ctx.setLineDash(dash);
        ctx.strokeStyle = '#ffffffed';
        ctx.lineWidth = width + 3;
        ctx.stroke();
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
    }
    const [a, b] = points;
    if (b) line([a.pos, b.pos], '#46576b', 2, [6, 6]);
    if (route) {
        line(route.path, '#1260d9', 4);
        line([a.pos, route.path[0]], '#ab6000', 3, [2, 5]);
        line([b.pos, route.path.at(-1)!], '#ab6000', 3, [2, 5]);
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 14px "IBM Plex Sans Variable", sans-serif';
    const pa = map.project(a.pos),
        pb = b && map.project(b.pos);
    const offset = pb && pa.dist(pb) < 36 ? (pa.y > pb.y ? -20 : 20) : 0;
    points.forEach(({ pos }, i) => {
        const { x, y } = map.project(pos);
        const cy = y + (i ? offset : -offset);
        const color = i ? '#1260d9' : '#0b293f';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, cy);
        ctx.lineWidth = 4;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, cy, 14, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'white';
        ctx.stroke();
        ctx.fillStyle = 'white';
        ctx.fillText(i ? 'B' : 'A', x, cy + 0.5);
    });
    ctx.restore();
}
