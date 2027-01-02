import TinyQueue from "tinyqueue";

export type Coord = [number, number]; // longitude, latitude
export type Route = {
    path: Coord[];
    roadM: number;
    accessM: [number, number];
    minutes: number;
    driveKmh: number;
    walkKmh: number;
    vehicleKg: number;
    limitKg?: number;
};
export type Result =
    | { route: Route }
    | { issue: "access"; missing: string; limit: number }
    | { issue: "disconnected" | "unavailable" };

const radians = Math.PI / 180;
const radius = 6371000;
const unit = (radius * radians) / 1e5;
export function straightM(a: Coord, b: Coord) {
    const h =
        Math.sin(((b[1] - a[1]) * radians) / 2) ** 2 +
        Math.cos(a[1] * radians) *
            Math.cos(b[1] * radians) *
            Math.sin(((b[0] - a[0]) * radians) / 2) ** 2;
    return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Road = {
    limitKg: number;
    from: number;
    to: number;
    directed: boolean;
    first: number;
    last: number;
    meters: number;
    west: number;
    east: number;
    south: number;
    north: number;
};
type Snap = {
    road: Road;
    index: number;
    pos: Coord;
    along: number;
    access: number;
};
type Step = {
    from: number;
    to: number;
    road: Road;
    meters: number;
    start: number;
    end: number;
};

// Bends are retained for measuring and drawing, without a graph node at every bend.
export class RoadNetwork {
    private xy: Int32Array;
    private roads: Road[] = [];
    private links: Step[][];
    readonly driveKmh: number;
    readonly walkKmh: number;
    readonly limit: number;
    readonly vehicleKg: number;

    constructor(data: ArrayBuffer) {
        const v = (this.xy = new Int32Array(data));
        if (v[0] !== 0x4e545402 || !v[1]) throw Error("Format jaringan jalan");
        this.driveKmh = v[2];
        this.walkKmh = v[3];
        this.limit = v[4];
        this.links = Array.from({ length: v[1] }, () => []);
        this.vehicleKg = v[5];
        for (let k = 6; k < v.length;) {
            const from = v[k],
                directed = v[k + 1] < 0,
                to = directed ? ~v[k + 1] : v[k + 1];
            const first = k + 4,
                last = first + 2 * (v[k + 2] - 1);
            if (last <= first || last >= v.length)
                throw Error("Ruas jalan tidak valid");
            let x = v[first],
                y = v[first + 1],
                meters = 0;
            let west = x,
                east = x,
                south = y,
                north = y;
            const sx = unit * Math.cos((y * radians) / 1e5);
            for (let i = first + 2; i <= last; i += 2) {
                meters += Math.hypot(v[i] * sx, v[i + 1] * unit);
                x = v[i] += x;
                y = v[i + 1] += y;
                west = Math.min(west, x);
                east = Math.max(east, x);
                south = Math.min(south, y);
                north = Math.max(north, y);
            }
            const road = {
                from,
                to,
                directed,
                first,
                last,
                meters,
                west,
                east,
                south,
                north,
                limitKg: v[k + 3],
            };
            this.roads.push(road);
            this.links[from].push({
                from,
                to,
                road,
                meters,
                start: first,
                end: last,
            });
            if (!directed)
                this.links[to].push({
                    from: to,
                    to: from,
                    road,
                    meters,
                    start: last,
                    end: first,
                });
            k = last + 2;
        }
    }

    private nearest(
        [lon, lat]: Coord,
        candidates = this.roads,
        limit = this.limit,
    ) {
        const v = this.xy,
            x = lon * 1e5,
            y = lat * 1e5;
        const sx = unit * Math.cos(lat * radians),
            dx = limit / sx,
            dy = limit / unit;
        let best: Snap | undefined;
        for (const road of candidates) {
            if (
                x + dx < road.west ||
                x - dx > road.east ||
                y + dy < road.south ||
                y - dy > road.north
            )
                continue;
            const scale = unit * Math.cos((v[road.first + 1] * radians) / 1e5);
            let along = 0;
            for (let i = road.first; i < road.last; i += 2) {
                const u = v[i + 2] - v[i],
                    w = v[i + 3] - v[i + 1];
                const length = Math.hypot(u * scale, w * unit);
                if (!length) continue;
                const ax = v[i] - x,
                    ay = v[i + 1] - y;
                const t = Math.max(
                    0,
                    Math.min(
                        1,
                        -(ax * u * sx ** 2 + ay * w * unit ** 2) /
                            ((u * sx) ** 2 + (w * unit) ** 2),
                    ),
                );
                const access = Math.hypot(
                    (ax + t * u) * sx,
                    (ay + t * w) * unit,
                );
                if (access <= limit && (!best || access < best.access)) {
                    const pos: Coord = [
                        (v[i] + u * t) / 1e5,
                        (v[i + 1] + w * t) / 1e5,
                    ];
                    best = {
                        road,
                        index: i + 2 * t,
                        pos,
                        along: along + t * length,
                        access,
                    };
                }
                along += length;
            }
        }
        return best;
    }

    // Offline planning: one bounded Dijkstra search per origin. Same projections,
    // direction and fractional edge costs as the interactive point-to-point ruler.
    matrix(
        points: { pos: Coord; limit?: number }[],
        cutoff: number,
        emit: (a: number, b: number, road: number, access: number) => void,
    ) {
        const cells = new Map<number, Road[]>();
        const cell = (x: number) => Math.floor(x / 2500);
        for (const r of this.roads) {
            for (let x = cell(r.west - 1000); x <= cell(r.east + 1000); x++)
                for (
                    let y = cell(r.south - 1000);
                    y <= cell(r.north + 1000);
                    y++
                ) {
                    const k = x * 10000 + y;
                    if (!cells.has(k)) cells.set(k, []);
                    cells.get(k)!.push(r);
                }
        }
        const stops = points.map(({ pos, limit }) =>
            this.nearest(
                pos,
                cells.get(cell(pos[0] * 1e5) * 10000 + cell(pos[1] * 1e5)) ??
                    [],
                limit,
            ),
        );
        const onEdge = new Map<Road, number[]>(),
            ends = new Map<number, { id: number; cost: number }[]>();
        function end(node: number, id: number, cost: number) {
            if (!ends.has(node)) ends.set(node, []);
            ends.get(node)!.push({ id, cost });
        }
        stops.forEach((t, id) => {
            if (!t) return;
            const r = t.road;
            if (!onEdge.has(r)) onEdge.set(r, []);
            onEdge.get(r)!.push(id);
            end(r.from, id, t.along);
            if (!r.directed || r.meters - t.along <= 0.001)
                end(r.to, id, r.meters - t.along);
        });
        const dist = new Float64Array(this.links.length);
        stops.forEach((s, a) => {
            if (!s) return;
            dist.fill(Infinity);
            const found = new Map<number, number>();
            const q = new TinyQueue<{ id: number; d: number }>(
                [],
                (x, y) => x.d - y.d,
            );
            function relax(id: number, d: number) {
                if (d > cutoff || d >= dist[id]) return;
                dist[id] = d;
                q.push({ id, d });
            }
            function record(id: number, d: number) {
                if (a !== id && d <= cutoff && d < (found.get(id) ?? Infinity))
                    found.set(id, d);
            }
            const r = s.road;
            for (const id of onEdge.get(r)!) {
                const delta = stops[id]!.along - s.along;
                if (!r.directed || delta >= -0.001) record(id, Math.abs(delta));
            }
            if (!r.directed || s.along <= 0.001) relax(r.from, s.along);
            relax(r.to, r.meters - s.along);
            while (q.length) {
                const { id, d } = q.pop()!;
                if (d > dist[id]) continue;
                const targets = ends.get(id);
                if (targets) for (const t of targets) record(t.id, d + t.cost);
                for (const e of this.links[id]) relax(e.to, d + e.meters);
            }
            for (const [b, d] of found)
                emit(a, b, d, s.access + stops[b]!.access);
        });
        return stops.map((s) => (s ? Math.ceil(s.access) : null));
    }

    route(a: Coord, b: Coord): Result {
        const s = this.nearest(a),
            t = this.nearest(b);
        if (!s || !t)
            return {
                issue: "access",
                missing: s ? "B" : t ? "A" : "A dan B",
                limit: this.limit,
            };
        // Insert two virtual stops without modifying the cached graph. Interior
        // stops on a one-way may only exit forward and be approached from behind.
        const start = this.links.length,
            end = start + 1;
        const extra = new Map<number, Step[]>();
        function connect(
            from: number,
            to: number,
            road: Road,
            i: number,
            j: number,
            meters: number,
        ) {
            if (road.directed && j < i && meters > 0.001) return;
            if (!extra.has(from)) extra.set(from, []);
            extra.get(from)!.push({ from, to, road, meters, start: i, end: j });
        }
        connect(start, s.road.from, s.road, s.index, s.road.first, s.along);
        connect(
            start,
            s.road.to,
            s.road,
            s.index,
            s.road.last,
            s.road.meters - s.along,
        );
        connect(t.road.from, end, t.road, t.road.first, t.index, t.along);
        connect(
            t.road.to,
            end,
            t.road,
            t.road.last,
            t.index,
            t.road.meters - t.along,
        );
        if (s.road === t.road)
            connect(
                start,
                end,
                s.road,
                s.index,
                t.index,
                Math.abs(s.along - t.along),
            );

        const best = new Float64Array(end + 1).fill(Infinity);
        const prev: Step[] = [];
        const queue = new TinyQueue(
            [{ id: start, meters: 0 }],
            (x, y) => x.meters - y.meters,
        );
        best[start] = 0;
        function visit(step: Step) {
            const meters = best[step.from] + step.meters;
            if (meters >= best[step.to]) return;
            best[step.to] = meters;
            prev[step.to] = step;
            queue.push({ id: step.to, meters });
        }
        while (queue.length) {
            const { id, meters } = queue.pop()!;
            if (id === end) break;
            if (meters > best[id]) continue;
            this.links[id]?.forEach(visit);
            extra.get(id)?.forEach(visit);
        }
        if (!prev[end]) return { issue: "disconnected" };
        const steps: Step[] = [];
        for (let i = end; i !== start; i = prev[i].from) steps.push(prev[i]);
        const path = [s.pos];
        let limitKg: number | undefined;
        for (const step of steps.reverse()) {
            if (step.meters > 0 && step.road.limitKg)
                limitKg = Math.min(limitKg ?? Infinity, step.road.limitKg);
            const dir = step.end > step.start ? 2 : -2;
            // Odd and fractional indices are projections between stored vertices.
            const first =
                step.road.first +
                dir * (Math.floor((step.start - step.road.first) / dir) + 1);
            for (let i = first; (step.end - i) * dir >= 0; i += dir) {
                path.push([this.xy[i] / 1e5, this.xy[i + 1] / 1e5]);
            }
        }
        path.push(t.pos);
        const roadM = best[end],
            { driveKmh, walkKmh } = this;
        const minutes =
            0.06 * (roadM / driveKmh + (s.access + t.access) / walkKmh);
        return {
            route: {
                path,
                roadM,
                accessM: [s.access, t.access],
                minutes,
                driveKmh,
                walkKmh,
                vehicleKg: this.vehicleKg,
                limitKg,
            },
        };
    }
}
