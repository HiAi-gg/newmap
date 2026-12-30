import physicalAtlas from '../data/physical-110m.json';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import {
  SCALE_TIERS,
  UN_TRUE_AREAS,
  countryInspectPaint,
  resolveMapTheme,
  themeInk,
  type ChromeMode,
  type InspectKey,
  type ProjectionKey,
  type ThemeKey,
  type TierKey,
} from './constants';
import { distortionReadout, inspectPointFromFeature } from './distortion';
import { fallbackContinents } from './geodata';
import { generateDGGSMesh, generateTissotCircles } from './overlays';
import atlas from '../data/countries-110m.json';
import { applyDragRotate, applySpinYaw } from './globe-spin';
import { projectionAngle, projectionScale } from './projections';
import { stepTier, translateTowardCursor } from './zoom';
import {
  labelPhysical,
  labelPlace,
  placeVisibleAtTier,
  screenPoint,
  type MapMarker,
  type MapPlace,
  type MapRoute,
} from './annotations';

type GeoProjection = d3.GeoProjection;
type Timer = ReturnType<typeof d3.timer>;

function pathAttr(generator: d3.GeoPath) {
  return (d: unknown) => generator(d as d3.GeoPermissibleObjects) ?? '';
}

export type MapEngineState = {
  tier: TierKey;
  projection: ProjectionKey;
  theme: ThemeKey;
  chrome: ChromeMode;
  showDggs: boolean;
  showTissot: boolean;
  showGraticule: boolean;
  showCities: boolean;
  showLandmarks: boolean;
  showPhysical: boolean;
  flipped: boolean;
};

export type MapEngineHooks = {
  countrySubtitle?: (id: unknown, name: string) => string | undefined;
  onCoords: (text: string) => void;
  onInspect: (title: string, subtitle: string, inspectKey?: InspectKey, at?: [number, number]) => void;
  onToast: (message: string) => void;
  onState: (state: MapEngineState) => void;
  onRotation?: (on: boolean) => void;
};

type WorldCollection = GeoJSON.FeatureCollection<
  GeoJSON.Geometry,
  { name?: string; NAME?: string; kind?: string; elevation?: number }
>;

function buildProjection(
  key: ProjectionKey,
  width: number,
  height: number,
  tier: TierKey,
): GeoProjection {
  const scale = projectionScale(width, height, tier, key);
  const translate: [number, number] = [width / 2, height / 2];
  if (key === 'orthographic') {
    return d3.geoOrthographic().scale(scale).translate(translate).clipAngle(90);
  }
  if (key === 'mercator') {
    return d3.geoMercator().scale(scale).translate(translate);
  }
  return d3.geoEqualEarth().scale(scale).translate(translate);
}

export function createMapEngine(
  svgEl: SVGSVGElement,
  viewport: HTMLElement,
  initial: MapEngineState,
  hooks: MapEngineHooks,
  atlasUrl?: string,
  physicalUrl?: string,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let state: MapEngineState = { ...initial };
  let width = viewport.clientWidth;
  let height = viewport.clientHeight;
  let projection = buildProjection(state.projection, width, height, state.tier);
  let path = d3.geoPath(projection);
  let world: WorldCollection | null = null;
  let physical: WorldCollection | null = physicalUrl ? null : physicalAtlas as unknown as WorldCollection;
  let spinArmed = false;
  let rotationTimer: Timer | null = null;
  let lastX = 0;
  let lastY = 0;

  const svg = d3.select(svgEl);
  const gSphere = svg.append('g').attr('class', 'layer-sphere');
  const gGraticule = svg.append('g').attr('class', 'layer-graticule');
  const gLand = svg.append('g').attr('class', 'layer-land');
  const gPhysical = svg.append('g').attr('class', 'layer-physical');
  const gDGGS = svg.append('g').attr('class', 'layer-dggs');
  const gTissot = svg.append('g').attr('class', 'layer-tissot');
  const gRoutes = svg.append('g').attr('class', 'layer-routes');
  const gPlaces = svg.append('g').attr('class', 'layer-places');
  const gMarkers = svg.append('g').attr('class', 'layer-markers');
  const graticule = d3.geoGraticule().step([15, 15]);
  let places: MapPlace[] = [];
  let extraMarkers: MapMarker[] = [];
  let extraRoutes: MapRoute[] = [];
  let preserveGlobeRotation = true;
  let preserveView = true;
  let pendingFocal: [number, number] | null = null;
  let pendingLookAt: [number, number] | null = null;
  let lastProjectionKey: ProjectionKey = state.projection;

  function xyFor(lon: number, lat: number) {
    const rotate = state.projection === 'orthographic' ? projection.rotate() : null;
    return screenPoint((p) => projection(p), lon, lat, rotate);
  }

  function syncAnchors(
    sel: d3.Selection<d3.BaseType, unknown, SVGGElement, unknown>,
    xAttr: string,
    yAttr: string,
    dx: number,
    dy: number,
  ) {
    sel.each(function () {
      const node = d3.select(this);
      const xy = xyFor(Number(node.attr('data-lon')), Number(node.attr('data-lat')));
      if (!xy) {
        node.attr('display', 'none');
        return;
      }
      node.attr('display', null).attr(xAttr, xy[0] + dx).attr(yAttr, xy[1] + dy);
    });
  }

  function redrawPaths() {
    path = d3.geoPath(projection);
    const draw = (sel: d3.Selection<SVGGElement, unknown, null, undefined>) =>
      sel.selectAll('path').attr('d', pathAttr(path));
    draw(gSphere);
    draw(gGraticule);
    draw(gLand);
    draw(gPhysical);
    syncAnchors(gPhysical.selectAll('circle.physical-dot'), 'cx', 'cy', 0, 0);
    syncAnchors(gPhysical.selectAll('text.physical-label'), 'x', 'y', 5, 3);
    draw(gDGGS);
    draw(gTissot);
    draw(gRoutes);
    syncAnchors(gPlaces.selectAll('circle.place-dot'), 'cx', 'cy', 0, 0);
    syncAnchors(gPlaces.selectAll('text.place-label'), 'x', 'y', 5, 3);
    syncAnchors(gMarkers.selectAll('circle.marker-dot'), 'cx', 'cy', 0, 0);
    syncAnchors(gMarkers.selectAll('text.marker-label'), 'x', 'y', 7, 3);
  }

  function notifyRotation() {
    hooks.onRotation?.(spinArmed);
  }

  function pauseSpinTimer() {
    rotationTimer?.stop();
    rotationTimer = null;
  }

  function stopRotation() {
    pauseSpinTimer();
    spinArmed = false;
    notifyRotation();
  }

  function startRotation() {
    if (state.projection !== 'orthographic') return;
    spinArmed = true;
    pauseSpinTimer();
    rotationTimer = d3.timer(() => {
      if (state.projection !== 'orthographic') {
        stopRotation();
        return;
      }
      const rotate = projection.rotate();
      projection.rotate(applySpinYaw([rotate[0], rotate[1], rotate[2] ?? 0]));
      redrawPaths();
    });
    notifyRotation();
  }

  function resumeSpinIfArmed() {
    if (!signal.aborted && spinArmed && state.projection === 'orthographic' && !rotationTimer) startRotation();
  }

  function measure() {
    const rect = viewport.getBoundingClientRect();
    width = Math.round(rect.width) || viewport.clientWidth;
    height = Math.round(rect.height) || viewport.clientHeight;
    if (width < 32) width = window.innerWidth;
    if (height < 32) height = Math.max(240, window.innerHeight - 64);
    return width >= 32 && height >= 32;
  }

  function render() {
    if (signal.aborted) return;
    if (!measure()) return;
    svg.attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);
    const prevRotate = projection.rotate();
    const prevTranslate = projection.translate();
    const prevScale = projection.scale();
    const hadValidSize = prevScale > 1;
    const sameProjection = lastProjectionKey === state.projection;
    projection = buildProjection(state.projection, width, height, state.tier);
    lastProjectionKey = state.projection;
    if (pendingLookAt) {
      const [lon, lat] = pendingLookAt;
      projection.rotate(state.projection === 'orthographic' ? [-lon, -lat, 0] : [-lon, 0, 0]);
      pendingLookAt = null;
    } else if (state.projection === 'orthographic' && hadValidSize && preserveGlobeRotation && sameProjection) {
      projection.rotate(prevRotate);
    }
    if (hadValidSize && preserveView && sameProjection) {
      const focal = pendingFocal ?? [width / 2, height / 2];
      projection.translate(translateTowardCursor(prevTranslate, focal, prevScale, projection.scale()));
    }
    pendingFocal = null;
    projection.angle(projectionAngle(state.flipped));
    path = d3.geoPath(projection);
    const theme = resolveMapTheme(state.theme, state.chrome ?? 'dark');
    const ink = themeInk(state.chrome ?? 'dark');
    const inspect = countryInspectPaint(theme);
    svgEl.style.setProperty('--map-hover-fill', inspect.hoverFill);
    svgEl.style.setProperty('--map-hover-stroke', inspect.hoverStroke);
    svgEl.style.setProperty('--map-selected-fill', inspect.selectedFill);
    svgEl.style.setProperty('--map-selected-stroke', inspect.selectedStroke);

    gSphere.selectAll('*').remove();
    gGraticule.selectAll('*').remove();
    gLand.selectAll('*').remove();
    gPhysical.selectAll('*').remove();
    gDGGS.selectAll('*').remove();
    gTissot.selectAll('*').remove();
    gRoutes.selectAll('*').remove();
    gPlaces.selectAll('*').remove();
    gMarkers.selectAll('*').remove();

    gSphere
      .append('path')
      .datum({ type: 'Sphere' } as d3.GeoPermissibleObjects)
      .attr('d', pathAttr(path))
      .attr('fill', theme.sphereFill)
      .attr('stroke', theme.sphereStroke)
      .attr('stroke-width', 1.2)
      .attr('stroke-opacity', 0.6);

    if (state.showGraticule) {
      gGraticule
        .append('path')
        .datum(graticule)
        .attr('d', pathAttr(path))
        .attr('fill', 'none')
        .attr('stroke', theme.graticuleStroke)
        .attr('stroke-width', 0.6)
        .attr('stroke-dasharray', '3, 3')
        .attr('stroke-opacity', 0.55);
    }

    if (world) {
      gLand
        .selectAll('path')
        .data(world.features)
        .enter()
        .append('path')
        .attr('class', 'country-feature')
        .attr('d', pathAttr(path))
        .attr('fill', theme.landFill)
        .attr('stroke', theme.landStroke)
        .attr('stroke-width', 0.7)
        .on('click', (event, d) => {
          gLand.selectAll('path').classed('country-selected', false);
          d3.select(event.currentTarget as SVGPathElement).classed('country-selected', true);
          const name = d.properties?.name || d.properties?.NAME || 'Unnamed area';
          const subtitle = hooks.countrySubtitle?.(d.id, name) ?? 'Map feature';
          const at = inspectPointFromFeature(d as GeoJSON.Feature) ?? undefined;
          hooks.onInspect(name, subtitle, undefined, at);
          hooks.onToast(`Inspecting: ${name}`);
        });
    }

    if (state.showPhysical && physical) {
      const hydro = physical.features.filter((f) => f.geometry.type !== 'Point');
      gPhysical
        .selectAll('path.physical-shape')
        .data(hydro)
        .enter()
        .append('path')
        .attr('class', 'physical-shape')
        .attr('d', pathAttr(path))
        .attr('fill', (d) => {
          if (d.properties?.kind === 'lake') return ink.lakeFill;
          if (d.properties?.kind === 'glacier') return ink.glacierFill;
          return 'none';
        })
        .attr('stroke', (d) => (d.properties?.kind === 'river' ? ink.riverStroke : theme.sphereStroke))
        .attr('stroke-width', (d) => (d.properties?.kind === 'river' ? 1.4 : 0.6))
        .attr('stroke-opacity', 0.85)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round');

      for (const feat of physical.features) {
        if (feat.geometry.type !== 'Point') continue;
        const coords = feat.geometry.coordinates as [number, number];
        const xy = xyFor(coords[0], coords[1]);
        const peak = feat.properties?.kind === 'peak';
        gPhysical
          .append('circle')
          .attr('class', 'physical-dot')
          .attr('data-lon', coords[0])
          .attr('data-lat', coords[1])
          .attr('cx', xy?.[0] ?? 0)
          .attr('cy', xy?.[1] ?? 0)
          .attr('r', peak ? 3.2 : 2.6)
          .attr('fill', peak ? ink.peakFill : ink.riverStroke)
          .attr('stroke', ink.peakStroke)
          .attr('stroke-width', 0.6)
          .attr('display', xy ? null : 'none')
          .on('click', () => {
            const label = feat.properties?.name || (peak ? 'Elevation point' : 'Physical feature');
            const elev = feat.properties?.elevation;
            hooks.onInspect(label, elev ? `${elev} m` : 'Natural Earth 110m');
            hooks.onToast(label);
          });
        if (feat.properties?.name && labelPhysical(state.tier)) {
          gPhysical
            .append('text')
            .attr('class', 'physical-label')
            .attr('data-lon', coords[0])
            .attr('data-lat', coords[1])
            .attr('x', (xy?.[0] ?? 0) + 5)
            .attr('y', (xy?.[1] ?? 0) + 3)
            .attr('fill', ink.label)
            .attr('font-size', 9)
            .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
            .attr('display', xy ? null : 'none')
            .text(feat.properties.name);
        }
      }
    }

    if (state.showDggs) {
      gDGGS
        .selectAll('path')
        .data(generateDGGSMesh(state.tier).features)
        .enter()
        .append('path')
        .attr('d', pathAttr(path))
        .attr('fill', 'none')
        .attr('stroke', theme.dggsStroke)
        .attr('stroke-width', 0.5)
        .attr('stroke-opacity', 0.32);
    }

    if (state.showTissot) {
      const mercator = state.projection === 'mercator';
      gTissot
        .selectAll('path')
        .data(generateTissotCircles().features)
        .enter()
        .append('path')
        .attr('d', pathAttr(path))
        .attr('fill', mercator ? 'rgba(244, 63, 94, 0.25)' : theme.tissotFill)
        .attr('stroke', mercator ? '#f43f5e' : theme.tissotStroke)
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', mercator ? '2, 2' : 'none');
    }

    for (const route of extraRoutes) {
      if (route.coordinates.length < 2) continue;
      gRoutes
        .append('path')
        .datum({ type: 'LineString', coordinates: route.coordinates } as GeoJSON.LineString)
        .attr('d', pathAttr(path))
        .attr('fill', 'none')
        .attr('stroke', route.color || '#38bdf8')
        .attr('stroke-width', 2)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .attr('opacity', 0.9);
    }

    const visiblePlaces = places.filter((p) => {
      if (p.kind === 'landmark') return state.showLandmarks && placeVisibleAtTier(p, state.tier);
      return state.showCities && placeVisibleAtTier(p, state.tier);
    });
    for (const place of visiblePlaces) {
      const xy = xyFor(place.lon, place.lat);
      const landmark = place.kind === 'landmark';
      gPlaces
        .append('circle')
        .attr('class', 'place-dot')
        .attr('data-lon', place.lon)
        .attr('data-lat', place.lat)
        .attr('cx', xy?.[0] ?? 0)
        .attr('cy', xy?.[1] ?? 0)
        .attr('r', landmark ? 3.4 : place.kind === 'capital' ? 2.6 : 2)
        .attr('fill', landmark ? '#ffb81c' : '#7dd3fc')
        .attr('stroke', ink.markerStroke)
        .attr('stroke-width', 0.6)
        .attr('display', xy ? null : 'none')
        .on('click', () => {
          hooks.onInspect(place.name, `${place.kind}${place.country ? ` · ${place.country}` : ''}`);
          hooks.onToast(place.name);
        });
      if (labelPlace(place, state.tier)) {
        gPlaces
          .append('text')
          .attr('class', 'place-label')
          .attr('data-lon', place.lon)
          .attr('data-lat', place.lat)
          .attr('x', (xy?.[0] ?? 0) + 5)
          .attr('y', (xy?.[1] ?? 0) + 3)
          .attr('fill', landmark ? ink.landmarkLabel : ink.label)
          .attr('font-size', 9)
          .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
          .attr('display', xy ? null : 'none')
          .text(place.name);
      }
    }

    for (const mark of extraMarkers) {
      const xy = xyFor(mark.lon, mark.lat);
      gMarkers
        .append('circle')
        .attr('class', 'marker-dot')
        .attr('data-lon', mark.lon)
        .attr('data-lat', mark.lat)
        .attr('cx', xy?.[0] ?? 0)
        .attr('cy', xy?.[1] ?? 0)
        .attr('r', 5)
        .attr('fill', mark.color || '#f43f5e')
        .attr('stroke', '#fff')
        .attr('stroke-width', 1.2)
        .attr('display', xy ? null : 'none')
        .on('click', () => {
          hooks.onInspect(mark.name, mark.kind || 'marker');
          hooks.onToast(mark.name);
        });
      gMarkers
        .append('text')
        .attr('class', 'marker-label')
        .attr('data-lon', mark.lon)
        .attr('data-lat', mark.lat)
        .attr('x', (xy?.[0] ?? 0) + 7)
        .attr('y', (xy?.[1] ?? 0) + 3)
        .attr('fill', '#fecdd3')
        .attr('font-size', 10)
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .attr('display', xy ? null : 'none')
        .text(mark.name);
    }
  }

  svg.call(
    d3.drag<SVGSVGElement, unknown>()
      .clickDistance(8)
      .filter((event) => !event.ctrlKey && (event.button ?? 0) === 0)
      .on('start', (event) => {
        lastX = event.x;
        lastY = event.y;
        d3.select(svgEl).interrupt();
      })
      .on('drag', (event) => {
        const dx = event.x - lastX;
        const dy = event.y - lastY;
        lastX = event.x;
        lastY = event.y;
        if (state.projection === 'orthographic') {
          const rotate = projection.rotate();
          projection.rotate(applyDragRotate([rotate[0], rotate[1], rotate[2] ?? 0], dx, dy, state.flipped));
        } else {
          const trans = projection.translate();
          projection.translate([trans[0] + dx, trans[1] + dy]);
        }
        redrawPaths();
      }),
  );

  svg.on('mousemove', (event) => {
    const [x, y] = [event.offsetX, event.offsetY];
    const geo = projection.invert?.([x, y]);
    if (!geo || Number.isNaN(geo[0]) || Number.isNaN(geo[1])) return;
    const latStr = `${Math.abs(geo[1]).toFixed(4)}° ${geo[1] >= 0 ? 'N' : 'S'}`;
    const lonStr = `${Math.abs(geo[0]).toFixed(4)}° ${geo[0] >= 0 ? 'E' : 'W'}`;
    hooks.onCoords(`Point: ${latStr}, ${lonStr}`);
  });

  async function load() {
    const read = async (url: string) => {
      const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw Error(String(response.status));
      return response.json();
    };
    try {
      const topo = (atlasUrl ? await read(atlasUrl) : atlas) as Parameters<typeof feature>[0];
      if (!topo.objects.countries) throw Error('missing countries');
      world = feature(topo, topo.objects.countries) as unknown as WorldCollection;
    } catch {
      world = fallbackContinents() as unknown as WorldCollection;
    }
    if (signal.aborted) return;
    render();
    if (physicalUrl) {
      try { physical = await read(physicalUrl) as WorldCollection; }
      catch { physical = null; }
      if (signal.aborted) return;
      render();
    }
    hooks.onToast('NewMap ready');
  }

  const ready = Promise.resolve().then(load);

  const onResize = () => render();
  window.addEventListener('resize', onResize);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(viewport);
  const frame = requestAnimationFrame(() => render());

  return {
    ready,
    get state() {
      return state;
    },
    get rotating() {
      return spinArmed;
    },
    readout() {
      return distortionReadout(state.projection, state.tier);
    },
    set(partial: Partial<MapEngineState>, toast?: string) {
      const nextProjection = partial.projection ?? state.projection;
      if (nextProjection !== 'orthographic') stopRotation();
      state = { ...state, ...partial };
      hooks.onState(state);
      render();
      if (toast) hooks.onToast(toast);
    },
    lookAt(lon: number, lat: number) {
      pendingLookAt = [lon, lat];
      const target: [number, number, number] =
        state.projection === 'orthographic' ? [-lon, -lat, 0] : [-lon, 0, 0];
      projection.rotate(target);
      redrawPaths();
    },
    inspect(key: InspectKey) {
      const data = UN_TRUE_AREAS[key];
      hooks.onInspect(data.name, `True Area: ${data.areaKm2.toLocaleString()} km²`, key, data.center);
      if (state.projection === 'orthographic') {
        pauseSpinTimer();
        const current = projection.rotate();
        const target: [number, number, number] = [-data.center[0], -data.center[1], 0];
        const interp = d3.interpolate(current, target);
        d3.select(svgEl)
          .transition()
          .duration(1200)
          .tween('rotate', () => (t) => {
            projection.rotate(interp(t));
            redrawPaths();
          })
          .on('end interrupt', () => {
            resumeSpinIfArmed();
          });
      }
      hooks.onToast(`Selected: ${data.name} (${(data.areaKm2 / 1e6).toFixed(2)}M km²)`);
    },
    reset() {
      state = { ...state, tier: '100M' };
      hooks.onState(state);
      preserveGlobeRotation = false;
      preserveView = false;
      pendingFocal = null;
      render();
      preserveGlobeRotation = true;
      preserveView = true;
      hooks.onToast('Scale reset (1:100M)');
    },
    armZoom(focal: [number, number] | null) {
      pendingFocal = focal;
    },
    zoom(direction: 1 | -1, focal?: [number, number]) {
      const next = stepTier(state.tier, direction);
      if (next === state.tier) return;
      if (focal) pendingFocal = focal;
      state = { ...state, tier: next };
      hooks.onState(state);
      render();
      hooks.onToast(`Scale: ${SCALE_TIERS[next].ratio}`);
    },
    toggleRotation() {
      if (signal.aborted || state.projection !== 'orthographic') return false;
      if (spinArmed) stopRotation();
      else startRotation();
      return spinArmed;
    },
    setAnnotations(next: { places?: MapPlace[]; markers?: MapMarker[]; routes?: MapRoute[] }) {
      if (next.places) places = next.places;
      if (next.markers) extraMarkers = next.markers;
      if (next.routes) extraRoutes = next.routes;
      render();
    },
    destroy() {
      if (signal.aborted) return;
      controller.abort();
      cancelAnimationFrame(frame);
      svg.interrupt();
      stopRotation();
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      svg.on('mousemove', null);
      svg.on('.drag', null);
      svg.selectAll('*').remove();
    },
  };
}

export type MapEngine = ReturnType<typeof createMapEngine>;
