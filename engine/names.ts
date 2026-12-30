import { geoArea, geoCentroid, geoDistance } from 'd3-geo';

export interface NameLabel { id: string; name: string; at: [number, number]; size: number }
/** [name, longitude, latitude, population, capital] sorted by population. */
export type CityRow = [string, number, number, number, number];
export interface MapNames { countries: NameLabel[]; cities?: CityRow[]; towns?: CityRow[] }

/** Natural Earth shortens names for print. Write them the way people know them. */
const NAMES: Record<string, string> = {
  'Antigua and Barb.': 'Antigua and Barbuda', 'Ashmore and Cartier Is.': 'Ashmore and Cartier Islands', 'Bosnia and Herz.': 'Bosnia and Herzegovina', 'Br. Indian Ocean Ter.': 'British Indian Ocean Territory',
  'British Virgin Is.': 'British Virgin Islands', 'Cayman Is.': 'Cayman Islands', 'Central African Rep.': 'Central African Republic', Congo: 'Republic of the Congo', 'Cook Is.': 'Cook Islands',
  'Dem. Rep. Congo': 'DR Congo', 'Dominican Rep.': 'Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'Faeroe Is.': 'Faroe Islands', 'Falkland Is.': 'Falkland Islands (Malvinas)', 'Fr. Polynesia': 'French Polynesia',
  'Fr. S. Antarctic Lands': 'French Southern Lands', 'Heard I. and McDonald Is.': 'Heard and McDonald Islands', 'Indian Ocean Ter.': 'Christmas and Cocos Islands', Macedonia: 'North Macedonia', 'Marshall Is.': 'Marshall Islands',
  'N. Mariana Is.': 'Northern Mariana Islands', 'Pitcairn Is.': 'Pitcairn Islands', 'S. Geo. and the Is.': 'South Georgia', 'S. Sudan': 'South Sudan', 'Solomon Is.': 'Solomon Islands',
  'St-Barthélemy': 'Saint Barthélemy', 'St-Martin': 'Saint Martin', 'St. Kitts and Nevis': 'Saint Kitts and Nevis', 'St. Pierre and Miquelon': 'Saint Pierre and Miquelon', 'St. Vin. and Gren.': 'Saint Vincent and the Grenadines',
  'São Tomé and Principe': 'São Tomé and Príncipe', Turkey: 'Türkiye', 'Turks and Caicos Is.': 'Turks and Caicos Islands', 'U.S. Virgin Is.': 'U.S. Virgin Islands', 'United States of America': 'United States', Vatican: 'Vatican City',
  'W. Sahara': 'Western Sahara', 'Wallis and Futuna Is.': 'Wallis and Futuna', eSwatini: 'Eswatini', Åland: 'Åland Islands',
};
/** Too small for the 1:50m outlines, but still a country. */
export const ISLANDS: NameLabel[] = [{ id: '798', name: 'Tuvalu', at: [179.2, -8.52], size: 6e-7 }];
/** Outlines that are not the name of a country or territory. */
export const UNNAMED = new Set(['Siachen Glacier']);
/** Borders without a final agreement, stored beside the countries by data/borders.ts. Other world-atlas files have none. */
export const openBorders = (topology: unknown): GeoJSON.MultiLineString =>
  (topology as { disputed?: GeoJSON.MultiLineString }).disputed ?? { type: 'MultiLineString', coordinates: [] };
export const displayName = (raw: string) => NAMES[raw] ?? raw;

/** One label per country, on its largest part, largest first. */
export function countryLabels(world: GeoJSON.FeatureCollection<GeoJSON.Geometry | null, { name?: string }>): NameLabel[] {
  const out: NameLabel[] = [];
  for (const f of world.features) {
    const raw = f.properties?.name ?? '', g = f.geometry;
    if (!raw || UNNAMED.has(raw)) continue;
    const parts = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    let size = 0, at: [number, number] | undefined;
    for (const coordinates of parts) {
      const part = { type: 'Polygon' as const, coordinates }, area = geoArea(part);
      if (area > size && area < 2 * Math.PI) { size = area; at = geoCentroid(part); }
    }
    if (at) out.push({ id: String(f.id ?? ''), name: displayName(raw), at, size });
  }
  if (out.length > 200) out.push(...ISLANDS.filter(i => !out.some(l => l.id === i.id)));
  return out.sort((a, b) => b.size - a.size);
}

export interface PlacedName { text: string; x: number; y: number; lng: number; lat: number; kind: 'country' | 'capital' | 'city'; dot: boolean; label: boolean }
/** Choose the names that fit. zoom 1 shows the whole world. Larger places win. */
export function layoutNames(names: MapNames, options: {
  width: number; height: number; zoom: number; countries: boolean; cities: boolean; center: [number, number]; reach: number;
  project: (lng: number, lat: number) => [number, number] | null; measure: (text: string, strong: boolean) => number;
}): PlacedName[] {
  const { width, height, zoom, center, reach } = options, out: PlacedName[] = [], boxes: [number, number, number, number][] = [];
  const free = (b: [number, number, number, number]) => boxes.every(o => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);
  const put = (text: string, lng: number, lat: number, kind: PlacedName['kind'], shifts = [0]) => {
    if (reach < Math.PI && geoDistance(center, [lng, lat]) > reach) return false;
    const at = options.project(lng, lat), dot = kind !== 'country';
    if (!at || at[0] < 0 || at[1] < 0 || at[0] > width || at[1] > height) return false;
    const half = options.measure(text, kind !== 'city') / 2 + 4;
    for (const shift of shifts) {
      const y = at[1] + (dot ? 11 : 0) + shift, box: [number, number, number, number] = [at[0] - half, y - 8, at[0] + half, y + 8];
      if (box[0] < 0 || box[2] > width || !free(box) || (dot && !free([at[0] - 3, at[1] - 3, at[0] + 3, at[1] + 3]))) continue;
      boxes.push(box); out.push({ text, x: at[0], y, lng, lat, kind, dot, label: true });
      return true;
    }
    if (kind === 'capital' && free([at[0] - 3, at[1] - 3, at[0] + 3, at[1] + 3])) out.push({ text, x: at[0], y: at[1], lng, lat, kind, dot, label: false });
    return false;
  };
  const small: NameLabel[] = [];
  if (options.countries) for (const l of names.countries) if (l.size * zoom * zoom < .006) small.push(l); else put(l.name, ...l.at, 'country');
  if (options.cities && names.cities) {
    const least = 7e6 / zoom ** 1.5, max = width < 600 ? 26 : 90;
    let shown = 0;
    for (const [name, lng, lat, people, capital] of names.cities) if (capital && (zoom >= 3.5 || people >= least / (zoom < 1.5 ? 4 : 12)) && put(name, lng, lat, 'capital')) shown++;
    for (const rows of [names.cities, zoom > 9 ? names.towns ?? [] : []]) for (const [name, lng, lat, people, capital] of rows) {
      if (shown >= max || people < least) break;
      if (!capital && put(name, lng, lat, 'city')) shown++;
    }
  }
  if (zoom >= 3.5) for (const l of small) put(l.name, ...l.at, 'country', [0, -13]);
  return out;
}
