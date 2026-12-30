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
let names: Intl.DisplayNames | undefined;
export function countryName(code = '') {
  try { return code && ((names ??= new Intl.DisplayNames(['en'], { type: 'region' })).of(code) ?? code); } catch { return code; }
}
/** "Illinois, United States" tells one Springfield from another. */
export const placeContext = (p: FoundPlace) =>
  [p.region !== p.label && p.region, countryName(p.country)].filter(Boolean).join(', ');
