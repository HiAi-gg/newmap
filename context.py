"""Derive the orientation labels from data/cities.json. Run after refreshing the GeoNames snapshot."""
import hashlib, json, pathlib

DATA = pathlib.Path(__file__).parent / "data"
SEATS = {"Jerusalem", "Ramallah"}  # Shown early like capitals. A label is not a statement on status.
SKIP = {"East Jerusalem", "West Jerusalem"}

def main():
    cities = json.loads((DATA / "cities.json").read_text("utf8"))
    old = json.loads((DATA / "context-cities.json").read_text("utf8"))
    rows = [r for r in old if r[0] not in SKIP | SEATS]
    for _, name, country, lat, lng, people in cities:
        if (name, country) in {("Jerusalem", "IL"), ("Ramallah", "PS")}:
            rows.append([name, round(lng, 5), round(lat, 5), people, 1])
    rows.sort(key=lambda r: -r[3])
    seen = {(r[0], round(r[1], 1), round(r[2], 1)) for r in rows}
    towns = sorted(([name, round(lng, 3), round(lat, 3), people, 0] for _, name, _, lat, lng, people in cities
                    if people >= 20000 and name not in SKIP | SEATS and (name, round(lng, 1), round(lat, 1)) not in seen), key=lambda r: -r[3])
    for file, value in (("context-cities.json", rows), ("context-towns.json", towns)):
        (DATA / file).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf8")
        print(file, len(value))
    lines = [l for l in (DATA / "DETAIL.sha256").read_text().splitlines() if l and "context-" not in l]
    lines += [hashlib.sha256((DATA / f).read_bytes()).hexdigest() + "  data/" + f for f in ("context-cities.json", "context-towns.json")]
    (DATA / "DETAIL.sha256").write_text("\n".join(lines) + "\n")

if __name__ == "__main__":
    main()
