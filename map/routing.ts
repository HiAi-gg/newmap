import { distanceKm, line, type Point } from '../layers';

export type TravelMode = 'walk' | 'bike' | 'drive';
export interface RoadRoute { path: Point[]; km: number; minutes: number; attribution: string; source: string }
export interface RoutingProvider {
  id: string;
  attribution: string;
  route(points: Point[], mode: TravelMode, signal?: AbortSignal): Promise<RoadRoute>;
}
export const OSM_ATTRIBUTION = 'OSRM · FOSSGIS · © OpenStreetMap contributors';

/** Each public server hosts ONE profile. The profile named in the URL path is ignored by OSRM,
 * so asking a car server for /foot/ silently returns a driving route. Keep one base per mode. */
export const FOSSGIS: Record<TravelMode, string> = {
  walk: 'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
  bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/bike',
  drive: 'https://routing.openstreetmap.de/routed-car/route/v1/driving',
};
const fastest: Record<TravelMode, number> = { walk: 9, bike: 40, drive: 160 };

export function osrm(options: {
  servers?: Partial<Record<TravelMode, string>>; attribution?: string; id?: string;
  timeoutMs?: number; intervalMs?: number; fetch?: typeof fetch;
} = {}): RoutingProvider {
  const servers = { ...(options.servers ? {} : FOSSGIS), ...options.servers } as Partial<Record<TravelMode, string>>;
  const attribution = options.attribution ?? OSM_ATTRIBUTION, id = options.id ?? 'osrm';
  const cache = new Map<string, RoadRoute>();
  // The public service allows one request per second. Serialise and space them.
  let queue: Promise<unknown> = Promise.resolve(), last = 0;
  const wait = options.intervalMs ?? 1100;

  async function load(url: string, mode: TravelMode, signal?: AbortSignal): Promise<RoadRoute> {
    const pause = last + wait - Date.now();
    if (pause > 0) await new Promise(resolve => setTimeout(resolve, pause));
    signal?.throwIfAborted();
    last = Date.now();
    const limit = AbortSignal.timeout(options.timeoutMs ?? 8000);
    const response = await (options.fetch ?? fetch)(url, {
      credentials: 'omit', signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    if (!response.ok) throw Error('Routing provider returned ' + response.status);
    const best = (await response.json())?.routes?.[0];
    const path = line(best?.geometry?.coordinates);
    const km = Number(best.distance) / 1000, minutes = Number(best.duration) / 60;
    if (!Number.isFinite(km) || !Number.isFinite(minutes)) throw Error('Incomplete route');
    if (km > .2 && km / (minutes / 60) > fastest[mode]) throw Error('Provider used another travel mode');
    return { path, km, minutes, attribution, source: id };
  }
  return {
    id, attribution,
    async route(points, mode, signal) {
      const base = servers[mode];
      if (!base) throw Error('No server for ' + mode);
      if (points.length > 50) throw Error('Up to 50 stops per route');
      const key = mode + ':' + line(points).map(p => p.map(n => n.toFixed(5)).join()).join(';');
      const cached = cache.get(key);
      if (cached) return structuredClone(cached);
      const url = base + '/' + key.slice(mode.length + 1) + '?overview=full&geometries=geojson';
      const job = queue.then(() => load(url, mode, signal));
      queue = job.catch(() => {});
      const result = await job;
      cache.set(key, result);
      if (cache.size > 60) cache.delete(cache.keys().next().value!);
      return structuredClone(result);
    },
  };
}

const rad = Math.PI / 180;
/** Points of a flight leg. Short hops bow slightly so return legs stay readable;
 * distances are always measured on the great circle, never on the drawn curve. */
export function flightArc(a: Point, b: Point, bow = .1, steps = 48): Point[] {
  const vec = ([lng, lat]: Point) => [Math.cos(lat * rad) * Math.cos(lng * rad), Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad)];
  const u = vec(a), v = vec(b);
  const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
  if (angle < 1e-9) return [a, b];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const size = Math.hypot(...n) || 1;
  // Bow away from the great circle only for hops below ~3000 km, always toward the nearest pole.
  const lift = angle > .47 ? 0 : bow * angle * (n[2] >= 0 ? 1 : -1) * (a[1] + b[1] >= 0 ? 1 : -1);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, s = Math.sin(angle);
    const p = s < 1e-9 ? u : u.map((x, k) => (Math.sin((1 - t) * angle) * x + Math.sin(t * angle) * v[k]) / s);
    const h = Math.sin(Math.PI * t) * lift;
    const q = p.map((x, k) => x + h * n[k] / size), len = Math.hypot(...q);
    return i === 0 ? a : i === steps ? b : [Math.atan2(q[1], q[0]) / rad, Math.asin(q[2] / len) / rad] as Point;
  });
}

/** Sample a polyline at 0..1 of its length. */
export function track(path: Point[]) {
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + distanceKm([path[i - 1], path[i]]));
  const km = at.at(-1)!;
  return {
    km, at,
    point(t: number) {
      const goal = Math.max(0, Math.min(1, t)) * km;
      let i = 1;
      while (i < path.length - 1 && at[i] < goal) i++;
      const [a, b] = [path[i - 1], path[i]], f = at[i] === at[i - 1] ? 0 : (goal - at[i - 1]) / (at[i] - at[i - 1]);
      const step = ((b[0] - a[0] + 540) % 360) - 180;
      const lng = ((a[0] + step * f + 540) % 360) - 180, lat = a[1] + (b[1] - a[1]) * f;
      return { point: [lng, lat] as Point, index: i, bearing: Math.atan2(step * Math.cos(lat * rad), b[1] - a[1]) / rad };
    },
  };
}
