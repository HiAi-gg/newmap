import { dsvFormat } from "d3-dsv";
import { geoDistance } from "d3-geo";
import { isIcon } from "./map/icons";
import { safeUrl, validate, type MapSpec, type Marker } from "./spec";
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
const columns: Record<string, string> = {
  longitude: "lon", lng: "lon", long: "lon", x: "lon", latitude: "lat", y: "lat",
  name: "label", title: "label", notes: "description", note: "description", link: "url", website: "url", colour: "color",
};
/** Optional marker details. Unusable values are left out instead of rejecting the file. */
function details(row: Record<string, unknown>): Partial<Marker> {
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const color = text(row["marker-color"] ?? row.color, 9);
  let url: string | undefined;
  try { url = safeUrl(text(row.url, 500)); } catch { /* not a public https page */ }
  const all = {
    description: text(row.description, 2000), date: text(row.date, 40), url,
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined, icon: isIcon(row.icon) ? row.icon : undefined,
    // Longer text is prose from someone else's file, not a pin.
    text: (text(row.text, 17)?.length ?? 17) <= 16 ? text(row.text, 16) : undefined,
    weight: String(row.weight ?? "").trim() && Number(row.weight) >= 0 && Number.isFinite(Number(row.weight)) ? Number(row.weight) : undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}
/** GeoJSON copy of a map for other GIS tools. Styling uses the simplestyle names. */
export function toGeoJSON(data: unknown) {
  const spec = validate(data), at = new Map(spec.markers.map((m) => [m.id, m.coordinates]));
  const feature = (geometry: object, properties: object, id?: string) => ({ type: "Feature", ...(id ? { id } : {}), properties, geometry });
  return {
    type: "FeatureCollection",
    features: [
      ...spec.markers.map(({ id, label, coordinates, color, ...rest }) => feature({ type: "Point", coordinates }, { name: label, ...rest, ...(color ? { "marker-color": color } : {}) }, id)),
      ...(spec.lines ?? []).map((coordinates) => feature({ type: "LineString", coordinates }, {})),
      ...(spec.routes ?? []).map((r) => feature({ type: "LineString", coordinates: r.path ?? r.stops.map((s) => at.get(s)!) }, { name: r.label ?? r.id, mode: r.mode, ...(r.attribution ? { attribution: r.attribution } : {}) }, r.id)).filter((f) => (f.geometry as unknown as { coordinates: Point[] }).coordinates.length > 1),
      ...(spec.polygons ?? []).map((coordinates) => feature({ type: "Polygon", coordinates }, {})),
    ],
  };
}
export function parseData(text: string): MapSpec {
  if (text.length > 2000000) throw Error("File too large");
  text = text.replace(/^\uFEFF/, "");
  if (!text.trimStart().startsWith("{")) {
    // Accept comma, semicolon and tab files, and common header names in any case.
    const head = text.split(/\r?\n/, 1)[0];
    const separator = [",", ";", "\t"].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
    const rows = dsvFormat(separator).parse(text);
    const raw = rows.columns, lower = raw.map((c) => c.trim().toLowerCase());
    const keys = lower.map((c) => (columns[c] && !lower.includes(columns[c]) ? columns[c] : c));
    if (new Set(keys).size !== keys.length) throw Error("Duplicate CSV column");
    rows.forEach((row, i) => { rows[i] = Object.fromEntries(keys.map((k, j) => [k, row[raw[j]] ?? ""])) as typeof row; });
    rows.columns = keys;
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
          ...details(r),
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
        label: String(f.properties?.name ?? f.properties?.title ?? i + 1).slice(0, 120),
        coordinates: point(coordinates.slice(0, 2)),
        ...details(f.properties ?? {}),
      });
    else if (type === "LineString") lines.push(line(coordinates));
    else if (type === "Polygon") polygons.push(coordinates);
    else if (type === "MultiPolygon") polygons.push(...coordinates);
    else throw Error("Unsupported geometry at feature " + i);
  }
  return validate({ version: 1, markers, lines, polygons });
}
