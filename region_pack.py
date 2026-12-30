"""Extract label points and localized names from official Natural Earth 10m DBF files."""
import json, sys, zipfile, re

def records(path):
    with zipfile.ZipFile(path) as archive:
        data = archive.read(next(n for n in archive.namelist() if n.endswith(".dbf")))
    header = int.from_bytes(data[8:10], "little")
    size = int.from_bytes(data[10:12], "little")
    fields = [(data[i:i+11].split(b"\0")[0].decode().lower(),data[i+16]) for i in range(32,header-1,32)]
    for start in range(header,len(data)-size+1,size):
        pos = start+1
        row = {}
        for key,width in fields:
            row[key] = data[pos:pos+width].decode().strip(" \x00")
            pos += width
        yield row

if __name__ == "__main__":
    rows = []
    for kind, path in zip(("country","region"),sys.argv[1:],strict=True):
        for r in records(path):
            code = r.get("iso_a2_eh",r["iso_a2"])
            if not re.fullmatch("[A-Z]{2}",code) or not r["ne_id"]:
                continue
            label = r["name_en"] or r["name"]
            if not label: continue
            names = {v for k,v in r.items() if k.startswith("name_") and v and v != label}
            coords = [float(r[k]) for k in (("label_x","label_y") if kind=="country" else ("longitude","latitude"))]
            rows.append(dict(kind=kind,id=kind+":ne-"+r["ne_id"],country=code,label=label,
                             coordinates=coords,aliases=sorted(names)))
    json.dump(rows,sys.stdout,ensure_ascii=False,separators=(",",":"))
