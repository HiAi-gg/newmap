import { test, expect } from "bun:test";
import { api } from "./server";
import { parseData, route, itinerary, distanceKm } from "./layers";
import { compose, decode, validate } from "./spec";
const base = "https://example.test/";
const places = (q: string, country = "") =>
  api(
    new Request(
      base + "v2/places?q=" + encodeURIComponent(q) + "&country=" + country,
    ),
    base,
  ).then((r) => r.json());
test("GeoNames identity, accents, country and locale", async () => {
  for (const term of ["Lisbon", "Lisboa", "Лиссабон"])
    expect((await places(term))[0].id).toBe("city:geonames-2267057");
  expect((await places("Sao Paulo", "BR"))[0].label).toBe("São Paulo");
  expect((await places("Порту", "PT"))[0].coordinates).toEqual([
    -8.61097, 41.1485,
  ]);
  expect(await places("Madrid", "PT")).toEqual([]);
  // Names in other languages, regions for same-named cities, and context after a comma.
  for (const [q, id] of [["Porto", 2735943], ["Lisbon", 2267057], ["Madrid", 3117735], ["Paris", 2988507], ["London", 2643743], ["Florence", 3176959], ["Seville", 2510911], ["Севилья", 2510911], ["München", 2867714], ["東京", 1850147], ["Мюнхен", 2867714]])
    expect((await places(String(q)))[0].id).toBe("city:geonames-" + id);
  const springfield = await places("Springfield", "US");
  expect(new Set(springfield.map((p: { region: string }) => p.region)).size).toBeGreaterThan(5);
  expect((await places("Springfield, Illinois"))[0].region).toBe("Illinois");
  expect((await places("Porto, PT"))[0].coordinates).toEqual([-8.61097, 41.1485]);
});
test("CSV, FeatureCollection and region values preserve data", () => {
  const csv = parseData('lon,lat,label\n0,0,"A, B"');
  expect(csv.markers[0].label).toBe("A, B");
  expect(() => parseData("lon,lat\n,0")).toThrow();
  const spec = parseData(
    JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 0],
              ],
            ],
          },
        },
        {
          geometry: {
            type: "LineString",
            coordinates: [
              [0, 1],
              [2, 1],
            ],
          },
        },
      ],
    }),
  );
  const v = validate({ ...spec, values: { "620": 0 }, style: "night" });
  expect(decode(new URL(compose(v, base).url!).hash)).toEqual(v);
  expect(() =>
    validate({
      ...v,
      polygons: [
        [
          [
            [1, 1],
            [2, 2],
          ],
        ],
      ],
    }),
  ).toThrow();
});
test("itinerary uses lon/lat and routing errors propagate", async () => {
  const v = itinerary(
    [{ id: "pt", name: "Porto", lon: -8, lat: 41 }],
    [
      [0, 0],
      [1, 0],
    ],
  );
  expect(v.markers[0].coordinates).toEqual([-8, 41]);
  expect(
    distanceKm([
      [179, 0],
      [-179, 0],
    ]),
  ).toBeCloseTo(222.39, 1);
  expect((await route(v.lines![0], "walk", async (p) => p)).km).toBeCloseTo(
    111.195,
    2,
  );
  await expect(
    route(v.lines![0], "bike", async () => {
      throw Error("offline");
    }),
  ).rejects.toThrow("offline");
});
test("no legacy storage endpoint and no caching", async () => {
  const r = await api(new Request(base + "v1/maps", { method: "POST" }), base);
  expect(r.status).toBe(404);
  expect(r.headers.get("cache-control")).toBe("no-store");
});

test("published example files survive link round trips", async () => {
  for (const name of ["flight.csv", "areas.json", "route.geojson"]) {
    const data = parseData(await Bun.file(import.meta.dir + "/examples/" + name).text());
    const link = compose(data, base).url;
    expect(link).toBeTruthy();
    expect(decode(new URL(link!).hash)).toEqual(data);
  }
});

import {coordinateQuery, searchPack} from "./packs";
test("optional airports, coordinates and user-defined regions", async () => {
  const search = searchPack(await Bun.file(import.meta.dir+"/packs/airports.json").json());
  for(const [code,country] of [["LIS","PT"],["HND","JP"],["JFK","US"],["GRU","BR"],["CPT","ZA"],["SYD","AU"]]) {
    expect(search(code)[0].country).toBe(country);
    expect(search(code)[0].label.startsWith(code)).toBe(true);
  }
  expect(coordinateQuery("-9.14, 38.72")?.coordinates).toEqual([-9.14,38.72]);
  expect(coordinateQuery("91, 95")).toBeUndefined();
  const region = {kind:"region",country:"PT",label:"Lisboa",id:"demo:lis",coordinates:[-9,39],aliases:["Лиссабон"]};
  expect(searchPack([region])("лис")[0].label).toBe("Lisboa");
  expect(()=>searchPack([region,region])).toThrow();
});

test("Natural Earth label points support multilingual aliases", async () => {
  const search = searchPack(await Bun.file(import.meta.dir+"/packs/regions.json").json());
  for (const [q,label] of [["Португалия","Portugal"],["日本","Japan"],["Bavaria","Bavaria"],["São Paulo","São Paulo"]]) {
    expect(search(q)[0].label).toBe(label);
  }
});
