import { countryAtPoint, drawPassportMap, hitScreenPin, screenPins, unprojectPassport, type CountryPoly, type GlobeView, type PassportMapInput } from '../engine/personal';
import type { MapPin } from './cluster';
import type { ControllerOptions, Frame, OverviewRenderer, Target } from './controller';
import { createThreeGlobe, type ThreeGlobeOptions, type ThreeGlobeState } from './globe3d';
import type { MapThemeMode } from './palette';

/** Countries and places that belong to the host. They stay in memory and are never sent anywhere. */
export interface WorldScene {
  countries: CountryPoly[];
  visited: Set<string>; want: Set<string>;
  cities: MapPin[]; places: MapPin[]; saved: MapPin[];
  selectedId: string;
  layer: ThreeGlobeState['layer'];
  theme: MapThemeMode;
  colors?: PassportMapInput['mapColors'];
  /** Country codes that react to a click. True accepts all. */
  selectable?: boolean | readonly string[];
}
type WorldPin = MapPin & { kind: 'city' | 'place' | 'saved' };

/** Pins drawn on the current layer, in the order they are listed and hit-tested. */
export const worldPins = (s: Pick<WorldScene, 'cities' | 'places' | 'saved' | 'layer'>): WorldPin[] => [
  ...(s.layer === 'countries' ? [] : s.cities.map(p => ({ ...p, kind: 'city' as const }))),
  ...(s.layer === 'places' ? s.places.map(p => ({ ...p, kind: 'place' as const })) : []),
  ...s.saved.map(p => ({ ...p, kind: 'saved' as const })),
];

/** Overview and WebGL globe for a visited-countries map. Spread the result into createMapController. */
export function worldRenderers(scene: () => WorldScene, globe?: ThreeGlobeOptions): Pick<ControllerOptions, 'overview' | 'globe'> {
  const mode = (f: Frame) => f.mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const;
  function country(point: { lng: number; lat: number } | null): Target | undefined {
    const s = scene();
    if (!point || !s.selectable) return;
    const hit = countryAtPoint(s.countries, point);
    if (hit && (s.selectable === true || s.selectable.includes(hit.id))) return { id: hit.id, kind: 'country', lat: hit.lat, lng: hit.lng, name: hit.name };
  }
  const locate: OverviewRenderer['locate'] = (x, y, f) => unprojectPassport(x, y, f.view, f.width, f.height, mode(f));
  const overview: OverviewRenderer = {
    draw(ctx, f) {
      const s = scene();
      drawPassportMap({ ctx, width: f.width, height: f.height, countries: s.countries, visited: s.visited, want: s.want, selected: s.selectedId,
        cities: s.cities, places: s.places, saved: s.saved, view: f.view, mode: f.mode, layer: s.layer, mapColors: s.colors });
    },
    hit(x, y, f) {
      const s = scene(), hit = hitScreenPin(screenPins(worldPins(s), s.selectedId, f.view, f.width, f.height, mode(f)), x, y, s.selectedId);
      if (!hit) return country(locate(x, y, f));
      const { id, lat, lng, name = id, kind } = hit.pin;
      return hit.count > 1 ? { id: 'cluster:' + id, kind: 'cluster', lat, lng, name: name + ' +' + (hit.count - 1), count: hit.count } : { id, lat, lng, name, kind };
    },
    locate,
  };
  if (!globe) return { overview };
  return {
    overview,
    async globe(host, lost, size) {
      const state = (view: GlobeView, light: boolean): ThreeGlobeState => ({
        ...scene(), rotLng: view.rotLng, rotLat: view.rotLat, scale: view.scale, light,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
      const layer = await createThreeGlobe(host, state({ rotLng: 0, rotLat: 0, scale: 1 }, false), lost, globe, size);
      return layer && {
        sync: (view, light) => layer.update(state(view, light)),
        resize: layer.resize, locate: layer.unprojectPoint, dispose: layer.dispose,
        pick(x, y) {
          const hit = layer.pickAt(x, y);
          if (hit?.kind === 'cluster') return hit;
          const pin = hit && worldPins(scene()).find(p => p.id === hit.id);
          return pin ? { id: pin.id, kind: pin.kind, lat: pin.lat, lng: pin.lng, name: pin.name ?? pin.id } : country(layer.unprojectPoint(x, y));
        },
      };
    },
  };
}
