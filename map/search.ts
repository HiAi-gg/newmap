import { coordinateQuery } from '../packs';
import type { Marker } from '../spec';

export interface FoundPlace extends Marker { country?: string; region?: string; population?: number; kind?: string; source?: string }
export interface SearchProvider {
  id: string;
  search(query: string, options: { country?: string; limit: number; signal?: AbortSignal }): FoundPlace[] | Promise<FoundPlace[]>;
}
/** Merge providers in order. One failing provider never hides the others. */
export function createSearch(providers: SearchProvider[]) {
  return async (query: string, options: { country?: string; limit?: number; signal?: AbortSignal } = {}) => {
    const pin = coordinateQuery(query);
    if (pin) return { places: [{ ...pin, kind: 'coordinates' }] as FoundPlace[], failed: [] as string[] };
    const limit = options.limit ?? 12, failed: string[] = [];
    const lists = await Promise.all(providers.map(async provider => {
      try { return (await provider.search(query, { ...options, limit })).map(p => ({ ...p, source: provider.id })); }
      catch { failed.push(provider.id); return []; }
    }));
    options.signal?.throwIfAborted();
    const seen = new Set<string>();
    const places = lists.flat().filter(p => !seen.has(p.id) && seen.add(p.id)).slice(0, limit);
    return { places, failed };
  };
}
export const httpSearch = (endpoint: string, id = 'http'): SearchProvider => ({
  id,
  async search(q, { country, signal }) {
    const url = endpoint + (endpoint.includes('?') ? '&' : '?') + new URLSearchParams({ q, ...(country ? { country } : {}) });
    const response = await fetch(url, { cache: 'no-store', credentials: 'omit', signal });
    if (!response.ok) throw Error('Search ' + response.status);
    return response.json();
  },
});
/** Streets, addresses and sights from OpenStreetMap through Photon. Nothing is asked until you add it to createSearch.
 * The public server is free for light use. Point `endpoint` at your own for more. */
export const photon = (options: { endpoint?: string; lang?: 'en' | 'de' | 'fr' | 'default'; near?: () => [number, number] | undefined; fetch?: typeof fetch } = {}): SearchProvider & { attribution: string } => ({
  id: 'photon', attribution: '© OpenStreetMap contributors',
  async search(q, { country, limit, signal }) {
    const near = options.near?.(), time = AbortSignal.timeout(8000);
    const query = new URLSearchParams({ q, limit: String(Math.min(limit, 20)), lang: options.lang ?? 'en', ...(near ? { lon: near[0].toFixed(1), lat: near[1].toFixed(1) } : {}) });
    const response = await (options.fetch ?? fetch)((options.endpoint ?? 'https://photon.komoot.io/api/') + '?' + query, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: signal ? AbortSignal.any([signal, time]) : time });
    if (!response.ok) throw Error('Address search ' + response.status);
    const found = (await response.json())?.features;
    if (!Array.isArray(found)) throw Error('Address search answered in another format');
    return found.flatMap(({ properties: p, geometry }): FoundPlace[] => {
      const at = geometry?.coordinates, street = [p?.street, p?.housenumber].filter(Boolean).join(' '), label = p?.name || street;
      if (!label || !Array.isArray(at) || !at.slice(0, 2).every(Number.isFinite) || (country && p.countrycode !== country)) return [];
      return [{ id: 'osm:' + p.osm_type + p.osm_id, label: String(label).slice(0, 120), coordinates: [Number(at[0].toFixed(6)), Number(at[1].toFixed(6))], country: p.countrycode,
        region: [...new Set([p.name && street, p.city ?? p.county ?? p.state])].filter(Boolean).join(', '), kind: 'address' }];
    });
  },
});
let names: Intl.DisplayNames | undefined;
export function countryName(code = '') {
  try { return code && ((names ??= new Intl.DisplayNames(['en'], { type: 'region' })).of(code) ?? code); } catch { return code; }
}
/** "Illinois, United States" tells one Springfield from another. */
export const placeContext = (p: FoundPlace) =>
  [p.region !== p.label && p.region, countryName(p.country)].filter(Boolean).join(', ');
