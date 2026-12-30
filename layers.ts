import { csvParse, geoDistance } from "d3";
import { validate, type MapSpec, type Marker } from "./spec";
export type Point = [number, number];
export function point(p: unknown): Point {
  if (
    !Array.isArray(p) ||
    p.length !== 2 ||
    !p.every(Number.isFinite) ||
    Math.abs(p[0]) > 180 ||
    Math.abs(p[1]) > 90
  )
    throw Error("Invalid [longitude,latitude]");
  return [p[0], p[1]];
}
export function line(raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 10000)
    throw Error("Invalid line");
  return raw.map(point);
}
export function distanceKm(path: Point[]) {
  return path
    .slice(1)
    .reduce((d, p, i) => d + geoDistance(path[i], p) * 6371.0088, 0);
}
export type Router = (
  points: Point[],
  mode: "walk" | "bike" | "drive",
) => Promise<Point[]>;
export async function route(
  points: Point[],
  mode: Parameters<Router>[1],
  provider: Router,
) {
  const path = line(await provider(line(points), mode));
  return { path, km: distanceKm(path) };
}
export function itinerary(
  stops: { id: string; name: string; lat: number; lon: number }[],
  path?: Point[],
) {
  return validate({
    version: 1,
    markers: stops.map((s) => ({
      id: s.id,
      label: s.name,
      coordinates: [s.lon, s.lat],
    })),
    lines: path ? [path] : [],
  });
}
export function parseData(text: string): MapSpec {
  if (text.length > 2000000) throw Error("File too large");
  if (!text.trimStart().startsWith("{")) {
    const rows = csvParse(text);
    if (new Set(rows.columns).size !== rows.columns.length) throw Error("Duplicate CSV column");
    if (rows.columns.includes("code") && rows.columns.includes("value")) {
      const values:Record<string,number> = {};
      for (const [i,row] of rows.entries()) {
        const code = row.code.trim().toUpperCase();
        if (!/^(?:[0-9]{3}|PT-[0-9]{2})$/.test(code) || Object.hasOwn(values,code)
          || !row.value.trim() || !Number.isFinite(Number(row.value))) throw Error("Invalid area at row "+(i+2));
        values[code]=Number(row.value);
      }
      return validate({version:1,markers:[],values});
    }
    const markers = rows.map((r, i) => {
      if (!r.lon?.trim() || !r.lat?.trim())
        throw Error("Missing coordinates at row " + (i + 2));
      try {
        return {
          id: r.id || String(i + 1),
          label: r.label || r.name || String(i + 1),
          coordinates: point([Number(r.lon), Number(r.lat)]),
        };
      } catch {
        throw Error("Invalid coordinates at row " + (i + 2));
      }
    });
    return validate({ version: 1, markers });
  }
  const data = JSON.parse(text);
  if (data.type !== "FeatureCollection") return validate(data);
  const markers: Marker[] = [],
    lines: Point[][] = [],
    polygons: Point[][][] = [];
  for (const [i, f] of data.features.entries()) {
    const { type, coordinates } = f.geometry;
    if (type === "Point")
      markers.push({
        id: String(f.id ?? i),
        label: String(f.properties?.name ?? i + 1),
        coordinates: point(coordinates),
      });
    else if (type === "LineString") lines.push(line(coordinates));
    else if (type === "Polygon") polygons.push(coordinates);
    else if (type === "MultiPolygon") polygons.push(...coordinates);
    else throw Error("Unsupported geometry at feature " + i);
  }
  return validate({ version: 1, markers, lines, polygons });
}
