import { geoArea, geoBounds, geoCentroid, geoContains, geoDistance } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { displayName, ISLANDS, openBorders, UNNAMED } from '../engine/names';
import coarse from '../data/countries-110m.json';
import portugal from '../data/portugal.json';

type Ring = [number, number][];
export interface Piece { id: string; name: string; geometry: { type: 'Polygon'; coordinates: Ring[] }; center: [number, number]; radius: number }
export interface Atlas {
  /** Borders without a final agreement. They are drawn dashed. */
  open: GeoJSON.MultiLineString;
  pieces: Piece[]; labels: { id: string; name: string; at: [number, number]; size: number }[] }

function piece(id: string, name: string, coordinates: Ring[]): Piece {
  let geometry = { type: 'Polygon' as const, coordinates };
  if (geoArea(geometry) > 2 * Math.PI) geometry = { ...geometry, coordinates: coordinates.map(ring => [...ring].reverse()) };
  const [[w, s], [e, n]] = geoBounds(geometry);
  const lng = w <= e ? (w + e) / 2 : (((w + e + 360) / 2 + 540) % 360) - 180;
  const center: [number, number] = [lng, (s + n) / 2];
  const radius = Math.max(...coordinates[0].filter((_, i, all) => i % Math.ceil(all.length / 40) === 0).map(p => geoDistance(center, p))) * 1.12 + .002;
  return { id, name, geometry, center, radius };
}
/** Read a world-atlas compatible TopoJSON file. */
export function readAtlas(topology: unknown): Atlas {
  const world = topology as Topology;
  const countries = feature(world, world.objects.countries as GeometryCollection<{ name: string }>).features;
  const pieces: Piece[] = [], labels: Atlas['labels'] = [];
  for (const country of countries) {
    const id = String(country.id ?? ''), raw = country.properties?.name ?? '', name = displayName(raw);
    const parts = (country.geometry.type === 'Polygon' ? [country.geometry.coordinates] : country.geometry.type === 'MultiPolygon' ? country.geometry.coordinates : []) as Ring[][];
    let main: Piece | undefined, size = 0;
    for (const part of parts) {
      const p = piece(id, name, part), area = geoArea(p.geometry);
      pieces.push(p);
      if (area > size) { size = area; main = p; }
    }
    if (main && !UNNAMED.has(raw)) labels.push({ id, name, at: geoCentroid(main.geometry), size });
  }
  if (countries.length > 200) labels.push(...ISLANDS.filter(i => !labels.some(l => l.id === i.id)));
  labels.sort((a, b) => b.size - a.size);
  return { pieces, labels, open: openBorders(topology) };
}
let base: Atlas | undefined;
export const coarseAtlas = () => base ??= readAtlas(coarse);

let districts: Piece[] | undefined;
/** Portuguese districts, keyed by ISO 3166-2 code. */
export const districtPieces = () => districts ??= Object.entries(portugal as unknown as Record<string, { name: string; rings: Ring[] }>)
  .flatMap(([id, area]) => area.rings.map(ring => piece(id, area.name, [ring])));

export const pieceAt = (pieces: Piece[], point: [number, number]) =>
  pieces.find(p => geoDistance(p.center, point) <= p.radius && geoContains(p.geometry, point));
