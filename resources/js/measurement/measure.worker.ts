import { RoadNetwork, type Coord, type Result } from "./route";

async function loadNetwork() {
    const manifest = await fetch("/studies/manifest.json", {
        cache: "no-cache",
    });
    const file = (await manifest.json())["measure-ntt.bin"];
    if (!file) throw Error("Jaringan jalan belum dibuat");
    const response = await fetch(file);
    if (!response.ok || !response.body)
        throw Error("Data jalan tidak tersedia");
    const bytes = response.body.pipeThrough(new DecompressionStream("gzip"));
    return new RoadNetwork(await new Response(bytes).arrayBuffer());
}

let network: Promise<RoadNetwork> | undefined;
let latest = 0;
type Pair = { a: Coord; b: Coord; key: string };
self.onmessage = async ({
    data,
}: MessageEvent<
    { id: number; a: Coord; b: Coord } | { legs: Pair[]; key: string }
>) => {
    if ("legs" in data) {
        try {
            const graph = await (network ??= loadNetwork());
            const paths = data.legs.flatMap(({ key, a, b }) => {
                const result = graph.route(a, b);
                return "route" in result ? [[key, result.route.path]] : [];
            });
            self.postMessage({ key: data.key, paths });
        } catch {
            network = undefined;
            self.postMessage({ key: data.key, paths: [] });
        }
        return;
    }
    const { id, a, b } = data;
    latest = id;
    let result: Result;
    try {
        const graph = await (network ??= loadNetwork());
        if (latest !== id) return;
        result = graph.route(a, b);
    } catch {
        network = undefined;
        result = { issue: "unavailable" };
    }
    self.postMessage({ id, result });
};
