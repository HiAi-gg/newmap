"""Read OurAirports airports.csv on stdin and write an optional search pack."""
import csv, json, sys

rows = []
for r in csv.DictReader(sys.stdin):
    if not r["iata_code"] or r["type"] not in ("large_airport", "medium_airport", "small_airport"):
        continue
    rows.append(dict(id="airport:ourairports-"+r["id"], kind="airport",
        country=r["iso_country"], label=r["iata_code"]+" · "+r["name"],
        aliases=[x for x in (r["iata_code"],r["icao_code"],r["municipality"],r["name"]) if x],
        coordinates=[float(r["longitude_deg"]),float(r["latitude_deg"])]))
json.dump(rows,sys.stdout,ensure_ascii=False,separators=(",",":"))
