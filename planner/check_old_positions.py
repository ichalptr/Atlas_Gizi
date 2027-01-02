import json
import re
import sys
from pathlib import Path

from shapely import STRtree
from shapely.geometry import Point, shape

p = Path(sys.argv[1])


def read(name):
    return json.loads((p / name).read_text(encoding="utf8"))


def key(s):
    return re.sub("[^a-z0-9]", "", s.lower().removeprefix("kab. "))


def strip(c):
    return [strip(a) for a in c] if isinstance(c[0], list) else c[:2]


ods = {
    s["id"]: s
    for s in map(json.loads, (p / "locations.jsonl").read_text(encoding="utf8").splitlines())
}
old = {s["id"]: s for s in read("before.json")["schools"]}
found = {}
for file, keys in [
    ("big-ntt.geojson", ["WADMKK", "WADMKC", "NAMOBJ"]),
    ("id53_nusa_tenggara_timur_district.geojson", ["regency", "district", "village"]),
]:
    polys = json.loads((Path(sys.argv[2]) / file).read_text(encoding="utf8"))["features"]
    tree = STRtree(
        [
            shape({**x["geometry"], "coordinates": strip(x["geometry"]["coordinates"])})
            for x in polys
        ]
    )
    for s in read("network-v5.json")["schools"]:
        ref = old.get(s["id"])
        if s["service"] or not ref or s["reviewKey"] == "status":
            continue
        if s["lon"] == ref["lon"] and s["lat"] == ref["lat"]:
            continue
        inside = tree.query(Point(ref["lon"], ref["lat"]), predicate="within")
        if len(inside) != 1:
            continue
        val = [key(polys[inside[0]]["properties"][k] or "") for k in keys]
        if val[2] and val == [key(s["kab"]), key(s["kec"]), key(ods[s["id"]]["village"])]:
            found.setdefault(s["id"], []).append([ref["lon"], ref["lat"]])
result = {k: v[0] for k, v in found.items() if len(v) == 2}
(p / "old-positions.json").write_text(json.dumps(result))
print(len(result))
