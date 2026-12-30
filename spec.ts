import { line, type Point } from "./layers";
import { isIcon, isPicture, isTravelIcon, RETIRED_TRAVEL, type IconName, type TravelIcon } from "./map/icons";
/** Only id, label and coordinates are required. Readers before 1.1 ignore the rest. */
export type Marker = {
  id: string;
  label: string;
  coordinates: [number, number];
  description?: string;
  date?: string;
  color?: string;
  icon?: IconName;
  /** Public https page opened by the reader. Never loaded automatically. */
  url?: string;
  layer?: string;
  /** Short text inside the pin, for example a price. Up to 16 characters. */
  text?: string;
  /** Strength on a heat map, zero or more. The largest value is the hottest. */
  weight?: number;
};
export type Layer = { id: string; name: string; visible?: boolean };
export type RouteMode = "flight" | "line" | "walk" | "bike" | "drive";
export type Route = {
  id: string;
  /** Marker ids in travel order. */
  stops: string[];
  mode: RouteMode;
  label?: string;
  color?: string;
  /** Road geometry saved by the author. Without it the route is drawn as a schematic. */
  path?: Point[];
  km?: number;
  minutes?: number;
  attribution?: string;
  /** What moves along the route: a built-in name, or a PNG or WebP data URL up to 20,000 characters. The mode decides without it. */
  icon?: TravelIcon | (string & {});
};
export type View = { projection: "flat" | "globe"; center: Point; zoom: number };
export type MapSpec = {
  version: 1;
  markers: Marker[];
  lines?: Point[][];
  polygons?: Point[][][];
  style?: "light" | "night" | "heat";
  accent?: string;
  values?: Record<string, number>;
  flight?: boolean;
  title?: string;
  description?: string;
  layers?: Layer[];
  routes?: Route[];
  view?: View;
  /** Drawing of the flat map. Equal Earth shows true areas and is the default. Mercator keeps angles, like most web maps. */
  projection?: "equalEarth" | "mercator";
  /** Show marker names on the map. Default true. */
  labels?: boolean;
  /** Merge crowded markers. Default true. */
  cluster?: boolean;
  /** Merge crowded markers once more than this many are in view. Without it the renderer decides, at about 60 to 80. */
  clusterFrom?: number;
  /** "streets" asks the host for street detail. The host decides whether to allow it. */
  basemap?: "atlas" | "streets";
};
const text = (value: unknown, max: number, name: string) => {
  if (value === undefined || value === "") return;
  if (typeof value !== "string" || value.length > max) throw Error(name);
  return value;
};
const color = (value: unknown, name: string) => {
  if (value === undefined) return;
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) throw Error(name);
  return value;
};
const key = (value: unknown, name: string) => {
  if (typeof value !== "string" || !value.trim() || value.length > 64) throw Error(name);
  return value;
};
export function safeUrl(value: unknown): string | undefined {
  if (value === undefined || value === "") return;
  if (typeof value !== "string" || value.length > 500) throw Error("url");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw Error("url");
  return url.href;
}
/** Drop undefined entries so documents stay small and compare cleanly. */
const compact = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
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
    if (m.icon !== undefined && !isIcon(m.icon)) throw Error(p + ".icon");
    if (m.weight !== undefined && !(Number.isFinite(m.weight) && m.weight >= 0)) throw Error(p + ".weight");
    return compact<Marker>({
      id: m.id,
      label: m.label,
      coordinates: [c[0], c[1]],
      description: text(m.description, 2000, p + ".description"),
      date: text(m.date, 40, p + ".date"),
      color: color(m.color, p + ".color"),
      icon: m.icon,
      url: safeUrl(m.url),
      layer: m.layer === undefined ? undefined : key(m.layer, p + ".layer"),
      text: text(m.text, 16, p + ".text")?.trim() || undefined,
      weight: m.weight,
    });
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
  if (s.routes !== undefined) {
    if (!Array.isArray(s.routes) || s.routes.length > 100) throw Error("routes");
    const ids = new Set<string>();
    const routes = s.routes.map((r, i): Route => {
      const p = "routes[" + i + "]";
      const id = key(r?.id, p + ".id");
      if (ids.has(id)) throw Error(p + ".id");
      ids.add(id);
      if (!["flight", "line", "walk", "bike", "drive"].includes(r.mode)) throw Error(p + ".mode");
      if (!Array.isArray(r.stops) || r.stops.length > 1000 || r.stops.some((stop) => !seen.has(stop)))
        throw Error(p + ".stops");
      for (const n of [r.km, r.minutes])
        if (n !== undefined && (!Number.isFinite(n) || n < 0)) throw Error(p + ".distance");
      const icon = RETIRED_TRAVEL.includes(r.icon as string) ? undefined : r.icon;
      if (icon !== undefined && !isTravelIcon(icon) && !isPicture(icon)) throw Error(p + ".icon");
      return compact<Route>({
        id, mode: r.mode, stops: [...r.stops],
        label: text(r.label, 120, p + ".label"), color: color(r.color, p + ".color"),
        path: r.path?.length ? line(r.path) : undefined, km: r.km, minutes: r.minutes,
        attribution: text(r.attribution, 200, p + ".attribution"), icon,
      });
    });
    if (new Set(routes.map((r) => r.icon ?? "")).size > 12) throw Error("Too many route icons");
    if (routes.length) out.routes = routes;
  }
  if (
    (out.lines?.flat().length ?? 0) + (out.polygons?.flat(2).length ?? 0) +
      (out.routes?.flatMap((r) => r.path ?? []).length ?? 0) >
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
  const title = text(s.title, 120, "title"), description = text(s.description, 2000, "description");
  if (title) out.title = title;
  if (description) out.description = description;
  if (s.layers !== undefined) {
    if (!Array.isArray(s.layers) || s.layers.length > 50) throw Error("layers");
    const layers = s.layers.map((l, i): Layer => ({
      id: key(l?.id, "layers[" + i + "].id"),
      name: key(l.name, "layers[" + i + "].name"),
      ...(l.visible === false ? { visible: false } : {}),
    }));
    if (new Set(layers.map((l) => l.id)).size !== layers.length) throw Error("layers");
    if (layers.length) out.layers = layers;
  }
  if (s.view !== undefined) {
    const v = s.view;
    if (!["flat", "globe"].includes(v?.projection) || !Number.isFinite(v.zoom) || v.zoom < 0.5 || v.zoom > 100000)
      throw Error("view");
    out.view = { projection: v.projection, center: line([v.center, v.center])[0], zoom: v.zoom };
  }
  if (s.projection !== undefined) {
    if (!["equalEarth", "mercator"].includes(s.projection)) throw Error("projection");
    if (s.projection === "mercator") out.projection = "mercator";
  }
  if (s.labels === false) out.labels = false;
  if (s.cluster === false) out.cluster = false;
  if (s.clusterFrom !== undefined) {
    if (!Number.isInteger(s.clusterFrom) || s.clusterFrom < 2 || s.clusterFrom > 1000) throw Error("clusterFrom");
    out.clusterFrom = s.clusterFrom;
  }
  if (s.basemap !== undefined) {
    if (!["atlas", "streets"].includes(s.basemap)) throw Error("basemap");
    if (s.basemap === "streets") out.basemap = "streets";
  }
  if (
    !markers.length &&
    !out.lines &&
    !out.polygons &&
    !Object.keys(out.values ?? {}).length
  )
    throw Error("No map objects");
  return out;
}
/** An editor may hold an empty map. Links and saved documents need at least one object. */
export function draft(data: unknown): MapSpec {
  const s = data as MapSpec;
  if (s?.version === 1 && Array.isArray(s.markers) && !s.markers.length && !s.lines?.length && !s.polygons?.length && !Object.keys(s.values ?? {}).length) {
    const { markers: _, routes: __, ...rest } = validate({ ...s, routes: undefined, markers: [{ id: "draft", label: "draft", coordinates: [0, 0] }] });
    return { ...rest, markers: [] };
  }
  return validate(data);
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

const bytes = async (stream: ReadableStream) => new Uint8Array(await new Response(stream).arrayBuffer());
/** Compressed link for documents that do not fit in #map=. Needs NewMap 1.1 or later to open. */
export async function packLink(data: unknown, base: string) {
  const raw = new Blob([JSON.stringify(validate(data))]);
  const packed = await bytes(raw.stream().pipeThrough(new CompressionStream("deflate-raw")));
  let binary = "";
  for (const b of packed) binary += String.fromCharCode(b);
  const url = new URL(base);
  url.hash = "z=" + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return url.href.length > 16000 ? undefined : url.href;
}
export async function unpackLink(hash: string) {
  if (!hash.startsWith("#z=") || hash.length > 16000) throw Error("Invalid map link");
  const binary = atob(hash.slice(3).replaceAll("-", "+").replaceAll("_", "/"));
  const reader = new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))]).stream()
    .pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  // Bound the output so a small link cannot expand without limit.
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (let size = 0; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > 2000000) { await reader.cancel(); throw Error("Map too large"); }
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
  return validate(JSON.parse(await new Blob(chunks).text()));
}
