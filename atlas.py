"""Offline release packs. Use Python 3.11+ in a trusted checkout."""
import argparse, hashlib, io, json, os, pathlib, tarfile, tempfile

ROOT = pathlib.Path(__file__).resolve().parent
LICENSES = {"cities.json": "GeoNames CC BY 4.0", "admin1.json": "GeoNames CC BY 4.0", "countries-110m.json": "Natural Earth public domain"}
def digest(b):
    return hashlib.sha256(b).hexdigest()

def inspect(files):
    cities = json.loads(files["cities.json"])
    shapes = json.loads(files["countries-110m.json"])
    ids = set()
    codes = set()
    for key, label, code, lat, lon, pop in cities:
        if not (isinstance(key, int) and key not in ids and isinstance(label, str) and label.strip()
                and len(code) == 2 and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"invalid city {key}")
        ids.add(key)
        codes.add(code)
    regions = json.loads(files["admin1.json"])
    if len(regions["index"]) != len(cities) or not all(0 <= i < len(regions["names"]) for i in regions["index"]):
        raise ValueError("region index does not match the cities")
    areas = shapes["objects"]["countries"]["geometries"]
    if not ids or not areas or not shapes["arcs"] or shapes["type"] != "Topology":
        raise ValueError("empty or invalid atlas")
    return {"format": 2, "mapVersions": [1], "cities": len(ids), "countryCodes": len(codes),
            "areas": len(areas), "licenses": LICENSES, "sha256": {k:digest(files[k]) for k in LICENSES}}, ids

def pack(path, version):
    files = {k:(ROOT/"data"/k).read_bytes() for k in LICENSES}
    info, _ = inspect(files)
    files["manifest.json"] = json.dumps(dict(info, version=version), sort_keys=True).encode()
    with tarfile.open(path, "x") as tar:
        for name, data in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(data)
            tar.addfile(entry, io.BytesIO(data))
    print(digest(path.read_bytes()))

def stage(path, checksum, out):
    if path.stat().st_size > 128*1024**2:
        raise ValueError("oversized pack")
    raw = path.read_bytes()
    if digest(raw) != checksum:
        raise ValueError("pack checksum mismatch")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as tar:
        for entry in tar:
            if entry.name not in (*LICENSES, "manifest.json") or entry.name in files or not entry.isfile() or entry.issparse():
                raise ValueError("unexpected archive member")
            files[entry.name] = tar.extractfile(entry).read()
    info, ids = inspect(files)
    manifest = json.loads(files["manifest.json"])
    version = manifest.pop("version")
    if manifest != info or not isinstance(version, str) or not version:
        raise ValueError("incompatible pack")
    prev, old = inspect({k:(ROOT/"data"/k).read_bytes() for k in LICENSES})
    if out.exists() or out.is_symlink():
        raise FileExistsError(out)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        target = pathlib.Path(tmp)/"data"
        target.mkdir()
        for k, data in files.items():
            (target/k).write_bytes(data)
        (target/"SHA256SUMS").write_text("".join(f"{digest(files[k])}  data/{k}\n" for k in LICENSES))
        os.rename(target, out)
    print(json.dumps(dict(version=version, added=len(ids-old), removed=len(old-ids),
                          areaDelta=info["areas"]-prev["areas"], coverage=info)))

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(required=True)
    for name in ("pack", "stage"):
        cmd = sub.add_parser(name)
        cmd.add_argument("path", type=pathlib.Path)
        if name == "stage":
            cmd.add_argument("checksum")
            cmd.add_argument("out", type=pathlib.Path)
        else:
            cmd.add_argument("version")
        cmd.set_defaults(func=globals()[name])
    args = vars(p.parse_args())
    args.pop("func")(**args)
