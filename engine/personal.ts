import { geoArea, geoContains, geoDistance, geoEqualEarth, geoMercator, geoOrthographic, geoPath, type GeoProjection } from 'd3-geo';
export interface GlobeView { rotLng: number; rotLat: number; scale: number; centerFlat?: boolean;
  /** Drawing of the flat map. Equal Earth keeps true areas and is the default. Mercator keeps angles and matches street tiles. */
  flat?: FlatProjection }
export type FlatProjection = 'equalEarth' | 'mercator';
export interface LonLat { lng: number; lat: number }
export interface CountryPoly extends LonLat { id: string; name: string; c: number[][][][] }
/** Pure local renderer. Caller owns the canvas, geometry and account lifecycle. */
export type PassportProjection = 'equalEarth' | 'orthographic';

const WORLD_WIDTH = geoEqualEarth().scale(1).translate([0, 0])([180, 0])![0] * 2;
/** Web maps stop here, where the Mercator world is a square. */
const MERCATOR_EDGE = 85.0511;

const fits = new Map<string, [number, [number, number]]>();

export function passportProjection(mode: PassportProjection, width: number, height: number, view: GlobeView): GeoProjection {
  let projection: GeoProjection = mode === 'orthographic' ? geoOrthographic().clipAngle(90) : geoEqualEarth();
  // Fitting walks the whole outline of the Earth. The answer depends only on the size, and one frame asks many times.
  const key = mode + width + 'x' + height;
  let fit = fits.get(key);
  if (!fit) {
    projection.fitExtent([[12, 12], [Math.max(13, width - 12), Math.max(13, height - 12)]], { type: 'Sphere' });
    if (fits.size > 40) fits.clear();
    fits.set(key, fit = [projection.scale(), projection.translate()]);
  } else projection.scale(fit[0]).translate(fit[1]);
  if (mode === 'equalEarth' && view.flat === 'mercator') {
    // Same width as Equal Earth at the equator, so switching keeps the zoom.
    const wide = projection.scale() * WORLD_WIDTH, middle = projection.translate();
    projection = geoMercator().scale(wide / (2 * Math.PI)).translate(middle);
  }
  if (mode === 'equalEarth' && view.centerFlat) projection.center([0, view.flat === 'mercator' ? Math.max(-MERCATOR_EDGE, Math.min(MERCATOR_EDGE, view.rotLat)) : view.rotLat]);
  projection.rotate(mode === 'orthographic' ? [-view.rotLng, -view.rotLat, 0] : [-view.rotLng, 0, 0]);
  projection.scale(projection.scale() * view.scale);
  projection.clipExtent([[0, 0], [width, height]]);
  return projection;
}

export function projectedPoint(projection: GeoProjection, mode: PassportProjection, view: GlobeView, lng: number, lat: number) {
  if (![lng, lat].every(Number.isFinite) || lat < -90 || lat > 90) return null;
  if (mode === 'orthographic' && geoDistance([view.rotLng, view.rotLat], [lng, lat]) >= Math.PI / 2) return null;
  const point = projection([lng, lat]);
  return point && point.every(Number.isFinite) ? { x: point[0], y: point[1] } : null;
}

/** Reject ocean padding and the hidden globe hemisphere; invert the same projection used to draw. */
export function unprojectPassport(x: number, y: number, view: GlobeView, width: number, height: number, mode: PassportProjection): LonLat | null {
  if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || x > width || y > height || width < 24 || height < 24) return null;
  const projection = passportProjection(mode, width, height, view);
  const pair = projection.invert?.([x, y]);
  if (!pair || !pair.every(Number.isFinite) || Math.abs(pair[1]) > 90) return null;
  const projected = projectedPoint(projection, mode, view, pair[0], pair[1]);
  if (!projected || Math.hypot(projected.x - x, projected.y - y) > .05) return null;
  return { lng: pair[0], lat: pair[1] };
}

export function pickPassportPin<T extends { lng: number; lat: number }>(pins: T[], x: number, y: number, view: GlobeView, width: number, height: number, mode: PassportProjection): T | undefined {
  const projection = passportProjection(mode, width, height, view);
  let selected: T | undefined;
  let closest = 28 * 28;
  for (const pin of pins) {
    const point = projectedPoint(projection, mode, view, pin.lng, pin.lat);
    if (!point || point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (distance < closest) { closest = distance; selected = pin; }
  }
  return selected;
}

/** Natural Earth rings may use GeoJSON winding; d3 expects the clockwise small polygon. */
export function passportCountryFeature(country: CountryPoly) {
  const coordinates = country.c.map(polygon => {
    const geometry = { type: 'Polygon' as const, coordinates: polygon };
    return geoArea(geometry) > 2 * Math.PI ? polygon.map(ring => ring.slice().reverse()) : polygon;
  });
  return { type: 'MultiPolygon' as const, coordinates };
}

const countryShapes = new WeakMap<CountryPoly, ReturnType<typeof passportCountryFeature>>();

function cachedCountryShape(country: CountryPoly) {
  let shape = countryShapes.get(country);
  if (!shape) {
    shape = passportCountryFeature(country);
    countryShapes.set(country, shape);
  }
  return shape;
}

export function countryAtPoint(countries: CountryPoly[], point: LonLat): CountryPoly | undefined {
  return countries.find(country => geoContains(cachedCountryShape(country), [point.lng, point.lat]));
}

const pinSprites = new WeakMap<CanvasRenderingContext2D, { key: string; tiles: HTMLCanvasElement[] }>();
const tileSize = 14;

function standardPinTiles(ctx: CanvasRenderingContext2D, pinColor: string, dpr: number): HTMLCanvasElement[] {
  const key = pinColor + ':' + dpr;
  const cached = pinSprites.get(ctx);
  if (cached?.key === key) return cached.tiles;
  const tiles = Array.from({ length: 4 }, (_, index) => {
    const tile = ctx.canvas.ownerDocument.createElement('canvas');
    tile.width = Math.ceil(tileSize * dpr);
    tile.height = tile.width;
    const brush = tile.getContext('2d')!;
    brush.scale(tile.width / tileSize, tile.width / tileSize);
    brush.beginPath();
    if (index >= 2) brush.rect(2, 2, 10, 10);
    else brush.arc(7, 7, 5, 0, Math.PI * 2);
    brush.fillStyle = index % 2 ? '#D8FF3E' : pinColor;
    brush.fill();
    brush.strokeStyle = '#121615';
    brush.lineWidth = 1.5;
    brush.stroke();
    return tile;
  });
  pinSprites.set(ctx, { key, tiles });
  return tiles;
}

type Pin = { id: string; lat: number; lng: number; name?: string; status?: string };

/** Draw and hit-test the same projected markers. Never group a selected city
 * or a personal pin. Skip clipped points before grouping, including the far
 * hemisphere, so clicking a badge always zooms toward a visible member. */
export function screenPins<T extends Pin>(pins: T[], selected: string | undefined, view: GlobeView,
  width: number, height: number, mode: PassportProjection, projection = passportProjection(mode, width, height, view)) {
  type Marker = { pin: T; x: number; y: number; count: number };
  const output: Marker[] = [];
  let active: Marker | undefined;
  const grid = new Map<number, Marker[]>();
  const step = 31;
  const columns = Math.ceil(width / step) + 3;
  const group = pins.length > 80 && view.scale < 4.15;
  for (const pin of pins) {
    const point = projectedPoint(projection, mode, view, pin.lng, pin.lat);
    if (!point || point.x < 0 || point.y < 0 || point.x > width || point.y > height) continue;
    const item = { pin, ...point, count: 1 };
    if (pin.id === selected) { active = item; continue; }
    if (!group || !('kind' in pin) || pin.kind !== 'city') { output.push(item); continue; }
    const key = Math.floor(point.y / step) * columns + Math.floor(point.x / step);
    let anchor: Marker | undefined;
    let distance = step * step;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = grid.get(key + dy * columns + dx);
        if (!bucket) continue;
        for (const candidate of bucket) {
          const d = (point.x - candidate.x) ** 2 + (point.y - candidate.y) ** 2;
          if (d < distance) { anchor = candidate; distance = d; }
        }
      }
    }
    if (anchor) { anchor.count++; continue; }
    const bucket = grid.get(key);
    if (bucket) bucket.push(item); else grid.set(key, [item]);
    output.push(item);
  }
  // The actual pin is never displaced. Nudge only aggregate badges into
  // free space and keep their original geographic target for zooming.
  for (const badge of output) {
    if (badge.count < 2) continue;
    const inset = 15;
    const x = Math.max(inset, Math.min(width - inset, badge.x));
    const y = Math.max(inset, Math.min(height - inset, badge.y));
    if (x === badge.x && y === badge.y && (!active || Math.hypot(active.x-x,active.y-y) >= 26)) continue;
    search: for (let radius = 0; radius <= 66; radius += 6) {
      for (let angle = 0; angle < 16; angle++) {
        const a = angle * Math.PI / 8;
        const px = x + radius * Math.cos(a), py = y + radius * Math.sin(a);
        if (px < inset || py < inset || px > width-inset || py > height-inset) continue;
        if (active && (px-active.x)**2 + (py-active.y)**2 < 26**2) continue;
        if (output.some(m => m !== badge && (m.x-px)**2 + (m.y-py)**2 < (m.count > 1 ? 28 : 21)**2)) continue;
        badge.x = px; badge.y = py;
        break search;
      }
    }
  }
  if (active) output.push(active);
  return output;
}

export function hitScreenPin<T extends Pin>(markers: Array<{ pin: T; x: number; y: number; count: number }>, x: number, y: number, selected?: string) {
  let nearest: typeof markers[number] | undefined;
  let best = 28 ** 2;
  for (const item of markers) {
    const d = (item.x - x) ** 2 + (item.y - y) ** 2;
    if (item.pin.id === selected && d <= 9 ** 2) return item;
    if (d < best) { best = d; nearest = item; }
  }
  return nearest;
}

export type PassportMapInput = {
  ctx: CanvasRenderingContext2D; width: number; height: number;
  countries: CountryPoly[]; visited: Set<string>; want: Set<string>; selected?: string;
  cities: Pin[]; places?: Pin[]; saved?: Pin[];
  view: GlobeView; mode: 'globe' | 'map'; layer: 'countries' | 'cities' | 'places' | 'trips';
  mapColors?: { water: string; land: string; pin: string; space?: string; rim?: string };
};

// Equal Earth keeps the same outlines when only scale or vertical center changes.
// Store unclipped vectors for one meridian per canvas. The canvas clips the result
// after transformation, so zooming out reveals the full coastlines again.
const outlines = new WeakMap<CanvasRenderingContext2D, {
  meridian: number;
  shapes: WeakMap<CountryPoly, Path2D>;
}>();

function flatOutlines(ctx: CanvasRenderingContext2D, longitude: number) {
  const prior = outlines.get(ctx);
  if (prior && Math.abs(prior.meridian - longitude) < 1e-9) return prior.shapes;
  const shapes = new WeakMap<CountryPoly, Path2D>();
  outlines.set(ctx, { meridian: longitude, shapes });
  // While panning, avoid allocating hundreds of paths on every frame.
  return null;
}

export function drawPassportMap(input: PassportMapInput): void {
  const { ctx, width, height, view } = input;
  const mode = input.mode === 'globe' ? 'orthographic' : 'equalEarth';
  const projection = passportProjection(mode, width, height, view);
  const path = geoPath(projection, ctx);
  ctx.clearRect(0, 0, width, height);
  const water = input.mapColors?.water || '#26c2c7';
  ctx.fillStyle = input.mapColors?.space || water;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = water;
  ctx.beginPath(); path({ type: 'Sphere' });
  ctx.fill();
  if (input.mapColors?.rim) {
    ctx.strokeStyle = input.mapColors.rim;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  const center = mode === 'equalEarth' && typeof Path2D !== 'undefined'
    ? projection([view.rotLng, 0]) : null;
  const shapes = center ? flatOutlines(ctx, view.rotLng) : null;
  const ratio = projection.scale() / 1000;
  let base: GeoProjection | undefined;
  if (center && shapes) {
    ctx.save();
    ctx.translate(center[0], center[1]);
    ctx.scale(ratio, ratio);
  }
  ctx.strokeStyle = 'rgba(18,22,21,.25)';
  ctx.lineWidth = shapes ? .6 / ratio : .6;
  for (const country of input.countries) {
    ctx.fillStyle = input.selected === country.id ? '#121615' : input.visited.has(country.id) ? input.mapColors?.pin || '#cf0059' : input.want.has(country.id) ? '#D8FF3E' : input.mapColors?.land || '#fff5e9';
    if (shapes) {
      let outline = shapes.get(country);
      if (!outline) {
        base ??= geoEqualEarth().rotate([-view.rotLng, 0]).translate([0, 0]).scale(1000).precision(.35);
        outline = new Path2D();
        // D3 expects a context with beginPath. Each outline starts empty.
        geoPath(base, {
          beginPath() {},
          moveTo: outline.moveTo.bind(outline),
          lineTo: outline.lineTo.bind(outline),
          closePath: outline.closePath.bind(outline),
          arc: outline.arc.bind(outline),
        })(cachedCountryShape(country));
        shapes.set(country, outline);
      }
      ctx.fill(outline, 'evenodd');
      ctx.stroke(outline);
    } else {
      ctx.beginPath();
      path(cachedCountryShape(country));
      ctx.fill('evenodd');
      ctx.stroke();
    }
  }
  if (shapes) ctx.restore();
  const pins = [
    ...(input.layer === 'countries' ? [] : input.cities.map(pin => ({ ...pin, kind: 'city' }))),
    ...(input.layer === 'places' ? (input.places ?? []).map(pin => ({ ...pin, kind: 'place' })) : []),
    ...(input.saved ?? []).map(pin => ({ ...pin, kind: 'saved' })),
  ];
  const pinColor = input.mapColors?.pin || '#cf0059';
  const tiles = standardPinTiles(ctx, pinColor, ctx.canvas.width / width);
  const items = screenPins(pins, input.selected, view, width, height, mode, projection);
  for (const p of items) {
    const { pin } = p;
    const square = pin.kind === 'saved';
    if (p.count > 1) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.count >= 100 ? 13 : 11, 0, Math.PI * 2);
      ctx.fillStyle = '#073e47';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#50e6da';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = '#fff7ed';
      ctx.fillText(String(p.count),p.x,p.y + .5);
      ctx.restore();
      continue;
    }
    if (input.selected !== pin.id) {
      const tile = tiles[Number(square) * 2 + Number(pin.status === 'want_to_go')];
      ctx.drawImage(tile, p.x - tileSize / 2, p.y - tileSize / 2, tileSize, tileSize);
      continue;
    }
    const radius = 8;
    ctx.beginPath();
    if (square) ctx.rect(p.x - radius, p.y - radius, radius * 2, radius * 2);
    else ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = pin.status === 'want_to_go' ? '#D8FF3E' : input.mapColors?.pin || '#cf0059';
    ctx.fill(); ctx.strokeStyle = input.selected === pin.id ? '#ffffff' : '#121615'; ctx.lineWidth = input.selected === pin.id ? 3 : 1.5; ctx.stroke();
  }
}
