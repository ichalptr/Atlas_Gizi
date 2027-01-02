"""Archive only rounded public map windows. No school or student identifiers in requests."""

import json
import sys
from pathlib import Path
from time import sleep
from urllib.parse import urlencode, urlsplit
from urllib.request import urlopen

import numpy as np
import rasterio as rio
from rasterio.enums import Resampling
from rasterio.warp import transform
from rasterio.windows import Window
from shapely.geometry import Point, shape

BIG = (
    "https://geoservices.big.go.id/rbi/rest/services/BASEMAP/Rupabumi_Indonesia/MapServer/547/query"
)
OAM = "https://api.openaerialmap.org/meta"


def query(url, params):
    with urlopen(url + "?" + urlencode(params), timeout=45) as response:
        return json.load(response)


def ring(s):
    x, y = round(s["lon"] * 1000), round(s["lat"] * 1000)
    return [
        [(x + a) / 1000, (y + b) / 1000] for a, b in [(-6, -6), (-6, 6), (6, 6), (6, -6), (-6, -6)]
    ]


def roads(folder, schools):
    targets = sorted((s for s in schools if s.get("roadCheck")), key=lambda s: s["lon"])
    for i in range(0, len(targets), 8):
        batch = targets[i : i + 8]
        ids = [s["id"] for s in batch]
        file = folder / ("big-road-" + ids[0] + ".json")
        if file.exists() and json.loads(file.read_text(encoding="utf8"))["ids"] == ids:
            continue
        geometry = {"rings": [ring(s) for s in batch], "spatialReference": {"wkid": 4326}}
        data = query(
            BIG,
            {
                "f": "json",
                "where": "1=1",
                "inSR": 4326,
                "outSR": 4326,
                "geometryPrecision": 6,
                "geometryType": "esriGeometryPolygon",
                "geometry": json.dumps(geometry, separators=(",", ":")),
                "spatialRel": "esriSpatialRelIntersects",
                "returnGeometry": "true",
                "outFields": "OBJECTID,REMARK,MATRJL,KONRJL",
            },
        )
        if data.get("exceededTransferLimit") or "features" not in data:
            raise ValueError("Ruas belum lengkap pada petak " + ids[0])
        file.write_text(json.dumps({"ids": ids, "features": data["features"]}), encoding="utf8")
        sleep(0.5)


def tile(im, s):
    x, y = transform("EPSG:4326", im.crs, [s["lon"]], [s["lat"]])
    r, c = im.index(x[0], y[0])
    # About 510 m across, in local UTM or geographic degrees at NTT latitudes.
    px = abs(im.res[0])
    d = round(255 / px)
    if im.crs.is_geographic:
        d = round(0.0023 / px)
    win = Window(c - d, r - d, 2 * d, 2 * d)
    z = im.read(
        [1, 2, 3],
        window=win,
        boundless=True,
        fill_value=0,
        out_shape=(3, 512, 512),
        resampling=Resampling.bilinear,
    )
    return z, list(im.window_transform(win) @ rio.Affine.scale(2 * d / 512))[:6]


def imagery(folder, schools):
    catalog = folder / "oam.json"
    if not catalog.exists():
        meta = query(OAM, {"bbox": "118.8,-11.25,125.25,-7.75", "limit": 500})
        if meta["meta"]["found"] > len(meta["results"]):
            raise ValueError("Katalog belum lengkap")
        catalog.write_text(json.dumps(meta), encoding="utf8")
    out = folder / "clips"
    out.mkdir(exist_ok=True)
    images = json.loads(catalog.read_text(encoding="utf8"))["results"]
    with rio.Env(
        GDAL_HTTP_TIMEOUT="25",
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
    ):
        for x in images:
            if x["platform"] != "satellite" or x["properties"]["license"] != "CC-BY 4.0":
                continue
            if not (0 < x["gsd"] <= 1.01 and x["properties"]["bands"] == 3):
                continue
            footprint = shape(x["geojson"])
            todo = [
                s
                for s in schools
                if s["reviewKey"] == "road"
                and footprint.contains(Point(s["lon"], s["lat"]))
                and not (out / (s["id"] + "-" + x["_id"] + ".npz")).exists()
            ]
            if not todo:
                continue
            url = urlsplit(x["uuid"])
            if url.scheme != "https" or url.hostname not in (
                "oin-hotosm-temp.s3.amazonaws.com",
                "oin-hotosm-temp.s3.us-east-1.amazonaws.com",
            ):
                raise ValueError("Periksa alamat penyedia citra")
            with rio.open(x["uuid"]) as im:
                if im.dtypes[0] != "uint8" or im.crs.to_epsg() not in (32750, 32751, 4326):
                    raise ValueError("Periksa proyeksi dan tipe piksel")
                for s in todo:
                    z, t = tile(im, s)
                    np.savez_compressed(
                        out / (s["id"] + "-" + x["_id"] + ".npz"),
                        rgb=z,
                        crs=str(im.crs),
                        affine=t,
                        coord=[s["lon"], s["lat"]],
                    )


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    dataset = json.loads((folder / "network-v5.json").read_text(encoding="utf8"))
    queue = [s for s in dataset["schools"] if not s["service"]]
    roads(folder, queue)
    imagery(folder, queue)
