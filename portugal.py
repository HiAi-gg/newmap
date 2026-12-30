"""Reproduce the sample district geometry using the 10m region pack source."""
import json, struct, sys, zipfile
from region_pack import records

with zipfile.ZipFile(sys.argv[1]) as archive:
    data = archive.read(next(n for n in archive.namelist() if n.endswith(".shp")))
result = {}
offset = 100
for row in records(sys.argv[1]):
    size = 2 * struct.unpack_from(">I",data,offset+4)[0]
    start = offset + 8
    offset = start + size
    if row["iso_a2"] != "PT": continue
    kind, parts, points = struct.unpack_from("<I32xII",data,start)
    if kind != 5: raise ValueError("Expected polygons")
    indices = [*struct.unpack_from(f"<{parts}I",data,start+44),points]
    rings = []
    for lo,hi in zip(indices, indices[1:]):
        ring = []
        for i in range(lo,hi):
            coord = [round(x,4) for x in struct.unpack_from("<dd",data,start+44+4*parts+16*i)]
            if not ring or ring[-1] != coord: ring.append(coord)
        if len(ring) >= 4 and ring[0] == ring[-1]: rings.append(ring)
    key = row["iso_3166_2"]
    if not rings or key in result: raise ValueError(key)
    result[key] = {"name":row["name_en"],"rings":rings}
json.dump(result,sys.stdout,ensure_ascii=False,separators=(",",":"),sort_keys=True)
