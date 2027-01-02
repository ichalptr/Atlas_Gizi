"""Offline triage only. The planner must not import these image candidates."""

import json
import sys
from pathlib import Path

import numpy as np
from rasterio import Affine
from rasterio.warp import transform
from scipy.ndimage import gaussian_filter
from shapely import STRtree
from shapely.geometry import LineString, Point


def detect(rgb):
    # Input is a north-up 512x512 window resampled at about 1 m/pixel.
    r, g, b = rgb.astype(np.float32)
    gray = (r + 2 * g + b) / 4
    valid = (gray > 3) & (gray < 248)
    interior = valid[66:446, 66:446]
    if interior.mean() < 0.90 or not valid[256, 256]:
        return {"status": "piksel tidak memadai"}
    gray = gaussian_filter(gray, 1.0)
    # Reject vegetation and blue shadows. Bare ground, rooftops and paved roads
    # may still look alike. No surface or vehicle classification is made here.
    soil = (g < r * 1.07) & (b < r * 1.12) & (gray > 35) & valid
    y, x = np.mgrid[76:436:2, 76:436:2]
    radius = np.hypot(x - 256, y - 256)
    best = None
    for a in np.arange(0, np.pi, np.pi / 24):
        u, v = np.cos(a), np.sin(a)
        # 61 m centreline sampled every 3 m, with a shoulder on both sides.
        t = np.arange(-30, 31, 3)[:, None, None]
        xx = np.rint(x + u * t).astype(int)
        yy = np.rint(y + v * t).astype(int)
        du, dv = round(-6 * v), round(6 * u)
        center = gray[yy, xx]
        margin = center - np.maximum(gray[yy + dv, xx + du], gray[yy - dv, xx - du])
        hit = (margin >= 6) & soil[yy, xx] & valid[yy + dv, xx + du] & valid[yy - dv, xx - du]
        # Require continuity on all three sections. Prefer nearby corridors.
        ok = (radius <= 140) & (hit.sum(axis=0) >= 16)
        for part in np.split(hit, 3):
            ok &= part.sum(axis=0) >= 4
        if not ok.any():
            continue
        score = np.where(
            ok, hit.sum(axis=0) - radius / 60 + np.clip(margin, -15, 15).mean(axis=0) / 10, -np.inf
        )
        i, j = np.unravel_index(np.argmax(score), score.shape)
        if best is None or score[i, j] > best[0]:
            best = (score[i, j], x[i, j], y[i, j], u, v, int(hit[:, i, j].sum()))
    if not best:
        return {"status": "tanpa sinyal kuat"}
    _, x, y, u, v, n = best
    return {
        "status": "kandidat visual",
        "samples": n,
        "center": (int(x), int(y)),
        "axis": (float(u), float(v)),
    }


def compare(result, clip, tree):
    x, y = result["center"]
    u, v = result["axis"]
    affine = Affine(*clip["affine"])

    def sample(offset):
        coords = [
            affine @ (x + u * t - v * offset + 0.5, y + v * t + u * offset + 0.5)
            for t in range(-30, 31, 3)
        ]
        lon, lat = transform(str(clip["crs"]), "EPSG:4326", *zip(*coords))
        return list(zip(lon, lat))

    # Independent check on the chosen segment and two parallel controls.
    def hits(offset):
        pts = [Point(a * 109500, b * 111195) for a, b in sample(offset)]
        return sum(int(len(tree.query(p, predicate="dwithin", distance=12)) > 0) for p in pts)

    result.update(line=sample(0)[::20], rbi=hits(0), controls=[hits(-40), hits(40)])


def audit(folder):
    images = {
        x["_id"]: x for x in json.loads((folder / "oam.json").read_text(encoding="utf8"))["results"]
    }
    features = {
        f["attributes"]["OBJECTID"]: f
        for file in folder.glob("big-road-*.json")
        for f in json.loads(file.read_text(encoding="utf8"))["features"]
    }
    tree = STRtree(
        [
            LineString([(x * 109500, y * 111195) for x, y in path])
            for f in features.values()
            for path in f["geometry"]["paths"]
            if len(path) >= 2
        ]
    )
    if not len(tree):
        raise ValueError("Ruas BIG belum tersedia")
    records = {}
    for file in sorted((folder / "clips").glob("*.npz")):
        npsn, uid = file.stem.split("-")
        image = images[uid]
        if image["properties"]["license"] != "CC-BY 4.0" or image["platform"] != "satellite":
            continue
        with np.load(file, allow_pickle=False) as clip:
            result = detect(clip["rgb"])
            if "center" in result:
                compare(result, clip, tree)
            result.update(
                id=npsn,
                image=uid,
                provider=image["provider"],
                date=image["acquisition_start"][:10],
                gsd=round(image["gsd"], 3),
                coord=clip["coord"].tolist(),
            )

            # Select the most recent usable image, independent of the detection result.
            def rank(row):
                return row["status"] != "piksel tidak memadai", row["date"], -row["gsd"]

            if npsn not in records or rank(result) > rank(records[npsn]):
                records[npsn] = result
    (folder / "satellite-audit.json").write_text(json.dumps(records, indent=2), encoding="utf8")
    from collections import Counter

    print(Counter(x["status"] for x in records.values()))
    print([(k, v["rbi"], v["controls"]) for k, v in records.items() if "rbi" in v])


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
