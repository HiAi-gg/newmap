export type Marker = {
  id: string;
  label: string;
  coordinates: [number, number];
};
import { line, type Point } from "./layers";
export type MapSpec = {
  version: 1;
  markers: Marker[];
  lines?: Point[][];
  polygons?: Point[][][];
  style?: "light" | "night" | "heat";
  accent?: string;
  values?: Record<string, number>;
  flight?: boolean;
};
const cities = [
  ["Lisboa", "Lisbon", "Лиссабон", -9.14, 38.72],
  ["Porto", "Oporto", "Порту", -8.61, 41.15],
  ["Madrid", "Madrid", "Мадрид", -3.7, 40.42],
] as const;
export function search(q: string) {
  const key = q.trim().toLowerCase();
  return cities
    .filter(
      (c) =>
        key && c.slice(0, 3).some((s) => String(s).toLowerCase().includes(key)),
    )
    .map(([label, id, , lon, lat]): Marker => ({
      id: id === "Oporto" ? "Porto" : id,
      label,
      coordinates: [lon, lat],
    }));
}
export function validate(data: unknown): MapSpec {
  const s = data as MapSpec;
  if (s?.version !== 1 || !Array.isArray(s.markers) || s.markers.length > 1000)
    throw Error("version 1, markers 1..1000");
  const seen = new Set<string>();
  const markers = s.markers.map((m, i): Marker => {
    const p = "markers[" + i + "]";
    if (
      typeof m?.id !== "string" ||
      !m.id.trim() ||
      m.id.length > 64 ||
      seen.has(m.id)
    )
      throw Error(p + ".id");
    seen.add(m.id);
    if (typeof m.label !== "string" || !m.label.trim() || m.label.length > 120)
      throw Error(p + ".label");
    const c = m.coordinates;
    if (
      !Array.isArray(c) ||
      c.length !== 2 ||
      !c.every(Number.isFinite) ||
      Math.abs(c[0]) > 180 ||
      Math.abs(c[1]) > 90
    )
      throw Error(p + ".coordinates");
    return { id: m.id, label: m.label, coordinates: [c[0], c[1]] };
  });
  const out: MapSpec = { version: 1, markers };
  if (s.lines?.length) out.lines = s.lines.map(line);
  if (s.polygons?.length)
    out.polygons = s.polygons.map((poly) => {
      if (!Array.isArray(poly) || !poly.length) throw Error("polygon");
      return poly.map((r) => {
        const ring = line(r);
        if (ring.length < 4 || ring[0].join() !== ring.at(-1)?.join())
          throw Error("Polygon requires a closed ring");
        return ring;
      });
    });
  if (
    (out.lines?.flat().length ?? 0) + (out.polygons?.flat(2).length ?? 0) >
    30000
  )
    throw Error("Geometry too large");
  if (s.style !== undefined) {
    if (!["light", "night", "heat"].includes(s.style)) throw Error("style");
    out.style = s.style;
  }
  if (s.accent !== undefined) {
    if (typeof s.accent !== "string" || !/^#[0-9a-f]{6}$/i.test(s.accent))
      throw Error("accent");
    out.accent = s.accent;
  }
  if (s.values !== undefined) {
    if (
      !s.values ||
      Array.isArray(s.values) ||
      typeof s.values !== "object" ||
      Object.entries(s.values).some(
        ([k, v]) => !/^(?:\d{3}|PT-\d{2})$/.test(k) || !Number.isFinite(v),
      )
    )
      throw Error("country values");
    const codes=Object.keys(s.values);
    if (codes.some(k=>k.startsWith('PT-')) && codes.some(k=>!k.startsWith('PT-'))) throw Error('Mixed area levels');
    out.values = { ...s.values };
  }
  if (s.flight === true) out.flight = true;
  if (
    !markers.length &&
    !out.lines &&
    !out.polygons &&
    !Object.keys(out.values ?? {}).length
  )
    throw Error("No map objects");
  return out;
}
export function compose(data: unknown, base: string) {
  const spec = validate(data);
  const url = new URL(base);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("base");
  url.hash = "map=" + encodeURIComponent(JSON.stringify(spec));
  if (url.href.length > 4000) return { spec, warning: "Use JSON file" };
  return {
    spec,
    url: url.href,
    iframe:
      '<iframe title="NewMap" width="100%" height="440" src="' +
      url.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;") +
      '"></iframe>',
  };
}
export function decode(hash: string) {
  if (!hash.startsWith("#map=") || hash.length > 4000)
    throw Error("Invalid map link");
  return validate(JSON.parse(decodeURIComponent(hash.slice(5))));
}
