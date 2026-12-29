import { expect, test } from "bun:test";
import { api } from "./server";
import { search, validate, compose, decode } from "./spec";
const spec = {
  version: 1 as const,
  markers: ["Lisboa", "Порту", "Madrid"].flatMap(search),
};
const base = "https://example.org/";
const post = (path: string, data: unknown) =>
  api(
    new Request(base + path, { method: "POST", body: JSON.stringify(data) }),
    base,
  ).then((r) => r.json());
test("3 cities round trip across REST and MCP", async () => {
  expect(spec.markers.map((x) => x.id)).toEqual(["Lisbon", "Porto", "Madrid"]);
  const result = await post("v2/compose", spec);
  const rpc = await post("mcp", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "compose_map", arguments: spec },
  });
  expect(JSON.parse(rpc.result.content[0].text)).toEqual(result);
  expect(decode(new URL(result.url).hash)).toEqual(spec);
  expect(result.iframe).toContain(result.url);
});
test("reject invalid coordinates, duplicates and invalid links", () => {
  const m = spec.markers[0];
  for (const markers of [
    [m, m],
    [{ ...m, coordinates: [0, 91] }],
    [{ ...m, coordinates: [NaN, 2] }],
  ])
    expect(() => validate({ version: 1, markers })).toThrow();
  expect(() => decode("#map=%")).toThrow();
});
test("oversize returns intact file only", () => {
  const result = compose(
    {
      version: 1,
      markers: Array.from({ length: 100 }, (_, i) => ({
        ...spec.markers[0],
        id: String(i),
      })),
    },
    base,
  );
  expect(result.url).toBeUndefined();
  expect(result.spec.markers).toHaveLength(100);
});
import { fitMarkers } from "./standalone";
test("all markers stay on screen at capped zoom", () => {
  for (const w of [320, 390, 680, 768, 1280, 1440]) {
    const h = Math.max(280, Math.min(w * 0.55, 540));
    for (const coords of [
      spec.markers.map((m) => m.coordinates),
      [spec.markers[0].coordinates],
    ]) {
      const project = fitMarkers(coords, w, h);
      for (const point of coords) {
        const [x, y] = project(point)!;
        expect(x >= 35 && x <= w - 35 && y >= 35 && y <= h - 35).toBe(true);
      }
    }
  }
});
test("separates nearby Lisbon stops without moving their coordinates", () => {
  const stops: [number, number][] = [
    [-9.1367, 38.7075],
    [-9.1335, 38.7139],
    [-9.1456, 38.7061],
  ];
  for (const width of [320, 390, 768, 1280, 1440]) {
    const projection = fitMarkers(stops, width, 280);
    const points = stops.map((p) => projection(p)!);
    for (const [i, [x, y]] of points.entries()) {
      expect(x >= 35 && x <= width - 35 && y >= 35 && y <= 245).toBe(true);
      for (const [x2, y2] of points.slice(i + 1))
        expect(Math.hypot(x - x2, y - y2)).toBeGreaterThan(32);
    }
  }
});
