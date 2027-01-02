"""Compare a frozen queue with the actual Laravel projection, by NPSN."""

import csv
import json
import sys
from collections import Counter
from math import cos, radians
from pathlib import Path

from shapely import STRtree
from shapely.affinity import scale
from shapely.geometry import LineString, Point

folder, current, out = map(Path, sys.argv[1:4])


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


baseline = read(folder / "network-v5.json")
plan = read(current)
assert plan["settings"] == baseline["settings"]
index = {s["id"]: s for s in plan["schools"]}
before = {s["id"]: s for s in baseline["schools"]}
assert (
    len(index) == len(plan["schools"]) == len(baseline["schools"]) and index.keys() == before.keys()
)
for k, s in before.items():
    assert s["students"] == index[k]["students"] and (not s["service"] or index[k]["service"])
images = read(folder / "satellite-audit.json")
meta = {im["_id"]: im for im in read(folder / "oam.json")["results"]}
older = read(folder / "old-positions.json")
bounds = read(Path(__file__).parent / "source" / "boundary-audit.json")
profile = read(Path(__file__).parent / "source" / "location-checks.json")["rows"]
sites = {r["code"]: r for r in plan["list"]}
ways = {
    f["attributes"]["OBJECTID"]: f
    for file in folder.glob("big-road-*.json")
    for f in read(file)["features"]
}
lines = [
    (LineString(line), f["attributes"])
    for f in ways.values()
    for line in f["geometry"]["paths"]
    if len(line) > 1
]
tree = STRtree([line for line, _ in lines])


def nearby(s):
    point = Point(s["lon"], s["lat"])
    m = 111195 * cos(radians(s["lat"]))
    candidates = []
    for i in tree.query(point.buffer(0.0055)):
        line, attrs = lines[i]
        d = scale(line, xfact=m, yfact=111195, origin=point).distance(point)
        if d <= 500:
            candidates.append((round(d, 1), attrs["REMARK"], attrs["OBJECTID"]))
    return min(candidates, default=("", "", ""))


records = []
segments = []
for k, old in before.items():
    if old["service"]:
        continue
    s = index[k]
    im = images.get(k, {})
    if im:
        assert im["coord"] == [s["lon"], s["lat"]]
    img = meta.get(im.get("image"), {})
    distance, kind, oid = nearby(s) if old.get("roadCheck") else ("", "", "")
    loc = older.get(k, ["", ""])
    code = s.get("service")
    site = sites.get(code, {})
    confirm = im.get("rbi", 0) >= 16 and im["rbi"] > max(im["controls"])
    if s.get("estimatedAccess"):
        task = "Validasi jalur dan ukur waktu dari dapur ke sekolah"
    elif code:
        task = (
            "Uji serah terima dan jalur kaki" if s.get("footLine") else "Survei tapak dan rute SPPG"
        )
    elif confirm:
        task = "Cek jalur pada citra dan BIG"
    elif k in older:
        task = "Bandingkan titik ODS dan arsip"
    elif "line" in im:
        task = "Periksa sinyal citra"
    else:
        task = {
            "status": "Cek profil dan NPSN",
            "isolated": "Cek pasokan dan kapasitas",
            "road": "Telusuri akses terakhir",
            "boundary": "Konfirmasi koordinat",
        }[old["reviewKey"]]
    row = {
        "NPSN": k,
        "Sekolah": s["name"],
        "Kabupaten/kota": s["kab"],
        "Kecamatan": s["kec"],
        "Desa ODS": profile[k].get("village"),
        "Murid": s["students"],
        "Hasil": "Proyeksi garis lurus" if s.get("estimatedAccess") else "Rute model" if code else "Belum dialokasikan",
        "Tindak lanjut": task,
        "Layanan": code,
        "Pemasok": site.get("source"),
        "Menit": s.get("travelMinutes"),
        "Total jalan kaki (m)": s.get("walkMeters"),
        "Ruas kaki": " ".join(map(str, s.get("footWays", []))),
        "Sebab sebelumnya": old["reason"],
        "Kendala tersisa": s.get("reason"),
        "Lintang Atlas": s["lat"],
        "Bujur Atlas": s["lon"],
        "Desa BIG": bounds["big"]["uniqueVillage"].get(k),
        "Desa HDX": bounds["uniqueVillage"].get(k),
        "Lintang arsip untuk dicek": loc[1],
        "Bujur arsip untuk dicek": loc[0],
        "Jalan kendaraan OSM (m)": old.get("roadCheck", {}).get("road"),
        "Ruas BIG dalam 500 m": kind,
        "Jarak ke ruas BIG (m)": distance,
        "ID ruas BIG terdekat": oid,
        "Uji citra": im.get("status", "Di luar sampel"),
        "Sampel segaris dengan BIG (dari 21)": im.get("rbi"),
        "Pembanding kiri kanan (40 m)": " / ".join(map(str, im.get("controls", []))),
        "Tanggal citra": im.get("date"),
        "Resolusi sumber (m)": im.get("gsd"),
        "Sumber citra": im.get("provider"),
        "Lisensi citra": img.get("properties", {}).get("license"),
        "ID OpenAerialMap": im.get("image"),
        "Profil resmi": "https://referensi.data.kemendikdasmen.go.id/satpen/detail/" + k,
    }
    records.append(
        (0 if code else 1 if confirm else 2 if k in older else 3 if "line" in im else 4, row)
    )
    if "line" in im:
        segments.append(
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": im["line"]},
                "properties": {
                    "NPSN": k,
                    "Sekolah": s["name"],
                    "Status": "Indikasi visual untuk survei",
                    "Sampel BIG dari 21": im["rbi"],
                    "Tanggal": im["date"],
                    "Sumber": im["provider"] + " via OpenAerialMap / Open Imagery Network",
                    "Lisensi": "https://creativecommons.org/licenses/by/4.0/",
                    "Citra": img["uuid"],
                },
            }
        )
records.sort(key=lambda x: (x[0], -x[1]["Murid"], x[1]["NPSN"]))
assert len(records) == baseline["held"]


def write(name, rows):
    with (out / name).open("w", encoding="utf-8-sig", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=list(rows[0]), delimiter=";")
        writer.writeheader()
        writer.writerows(rows)
    with (out / name).open(encoding="utf-8-sig", newline="") as fp:
        check = list(csv.DictReader(fp, delimiter=";"))
        assert len(check) == len(rows) and len({x["NPSN"] for x in check}) == len(rows)


write("Atlas-NTT-audit-akses.csv", [r for _, r in records])
write("Atlas-NTT-uji-citra.csv", [r for _, r in records if r["NPSN"] in images])
(out / "Atlas-NTT-kandidat-jalur.geojson").write_text(
    json.dumps({"type": "FeatureCollection", "features": segments}, ensure_ascii=False, indent=2),
    encoding="utf8",
)
print(Counter(i for i, r in records), sum(r["Murid"] for i, r in records if i == 0))
print(Counter(before[k]["reviewKey"] for k in older if not index[k]["service"]))
print(
    Counter(
        r["Ruas BIG dalam 500 m"]
        for i, r in records
        if before[r["NPSN"]]["reviewKey"] == "road"
        and r["Jarak ke ruas BIG (m)"] != ""
        and r["Jarak ke ruas BIG (m)"] <= 250
    )
)
print(sum(s["students"] for s in index.values() if s["service"]), plan["held"])
