import * as React from 'react';
import { AccessibilityInfo, AppState, Linking, PanResponder, PixelRatio, Pressable, StyleSheet, Text, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { Skia, SkiaPictureView } from '@shopify/react-native-skia';
import { passportProjection, projectedPoint, type FlatProjection } from '../engine/personal';
import type { Point } from '../layers';
import { readAtlas, type Atlas } from '../map/atlas';
import type { Frame, Target } from '../map/controller';
import { extent, fitView, timelineOf, viewBounds } from '../map/frame';
import { isTravelIcon, type TravelIcon } from '../map/icons';
import { atlasOverview, paintPin, paintTraveler, routesOf, textHalf, visibleMarkers, type Scene } from '../map/overview';
import { palette as defaultPalette, type MapPalette, type MapThemeMode } from '../map/palette';
import { streetStyle } from '../map/streets';
import { streetZoom } from '../map/viewport';
import { draft, type MapSpec } from '../spec';
import { createCamera } from './camera';
import { skiaContext, type FontSource } from './skia';
import { streetScene, type PinFace } from './streets';

const h = React.createElement;
type Rows = NonNullable<Scene['context']>;
type Lazy<T> = T | (() => Promise<T>);

export interface NativeStreets {
  /** The app's own import: import * as MapLibre from '@maplibre/maplibre-react-native'. Version 11. */
  maplibre: unknown;
  /** Style address for each theme. Pick a provider whose terms you accept. */
  style: (mode: MapThemeMode) => string;
  attribution: string;
  /** Font stack that the style provides. Default Noto Sans Bold. */
  font?: string;
  /** Keep the provider's own colours. */
  plain?: boolean;
}
/** Streets from OpenFreeMap. No key or account. Tile requests reveal the viewed area and IP address to that host. */
export const openFreeStreets = (maplibre: unknown, extra: Partial<NativeStreets> = {}): NativeStreets => ({
  maplibre, style: mode => 'https://tiles.openfreemap.org/styles/' + (mode === 'dark' ? 'dark' : 'positron'),
  attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap', ...extra,
});
export interface NewMapViewProps {
  document: MapSpec;
  /** Default: the style of the document, light or night. auto follows the phone. */
  theme?: MapThemeMode | 'auto';
  palette?: (mode: MapThemeMode) => MapPalette;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  onPoint?: (point: Point) => void;
  onView?: (view: { projection: 'flat' | 'globe'; center: Point; zoom: number }) => void;
  /** West, south, east, north, a moment after the map stops. Null on a globe with space around it. */
  onBounds?: (bounds: [number, number, number, number] | null) => void;
  onPlay?: (state: { playing: boolean; progress: number; stop: number }) => void;
  onStreets?: (status: 'loading' | 'ready' | 'failed' | 'off') => void;
  /** Space under the app's own panels, for example a bottom sheet. Objects and the credit stay out of it. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Turn an untouched globe slowly. Stops for good at the first touch and for people who reduce motion. */
  spin?: boolean;
  /** False releases all work, for example while another tab covers the map. */
  active?: boolean;
  interactive?: boolean;
  /** Finer borders, a TopoJSON object or a function that loads one. */
  detail?: Lazy<unknown>;
  /** Orientation labels: rows of [name, longitude, latitude, population, capital]. */
  context?: Lazy<Rows>;
  towns?: Lazy<Rows>;
  /** Omit to stay fully local. A document can never enable a network provider. */
  streets?: NativeStreets;
  /** Ask before the first request to the street provider. */
  confirmStreets?: () => boolean | Promise<boolean>;
  /** Own typeface for a weight, a Skia typeface. */
  font?: FontSource;
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** App content above the map. */
  children?: React.ReactNode;
}
export interface NewMapHandle {
  fit(animate?: boolean): void;
  focus(id: string): void;
  flyTo(center: Point, zoom?: number): void;
  zoomBy(factor: number): void;
  /** Projection and centre of the overview. */
  getView(): { projection: 'flat' | 'globe'; center: Point; zoom: number };
  setProjection(next: 'flat' | 'globe' | FlatProjection): void;
  streets(): Promise<boolean>;
  world(): void;
  play(duration?: number): boolean;
  pause(): void; seek(progress: number): void; reset(): void;
}

function useLazy<T>(source: Lazy<T> | undefined, active: boolean): T | undefined {
  const [value, set] = React.useState<T>();
  React.useEffect(() => {
    if (!source || !active) return;
    let live = true;
    // The bundled map comes first. Extra data waits until it is on screen.
    const timer = setTimeout(() => void Promise.resolve(typeof source === 'function' ? (source as () => Promise<T>)() : source).then(v => { if (live) set(() => v); }, () => { /* The bundled map stays. */ }), 80);
    return () => { live = false; clearTimeout(timer); };
  }, [source, active]);
  return value;
}
/** Repaints alone, so that a moving camera never renders the rest of the app. */
class Sheet extends React.Component<{ picture: () => unknown }> {
  render() { const picture = this.props.picture(); return picture ? h(SkiaPictureView, { style: StyleSheet.absoluteFill, picture, pointerEvents: 'none' }) : null; }
}

export const NewMapView: React.ForwardRefExoticComponent<NewMapViewProps & React.RefAttributes<NewMapHandle>> = React.forwardRef<NewMapHandle, NewMapViewProps>(function NewMapView(props, ref) {
  const { selected, active = true, interactive = true, streets: provider } = props;
  const spec = React.useMemo(() => draft(props.document), [props.document]);
  const system = useColorScheme();
  const mode: MapThemeMode = props.theme === 'auto' ? system === 'dark' ? 'dark' : 'light' : props.theme ?? (spec.style === 'night' ? 'dark' : 'light');
  const paint = React.useMemo(() => (props.palette ?? defaultPalette)(mode), [props.palette, mode]);
  const topology = useLazy(props.detail, active), context = useLazy(props.context, active), towns = useLazy(props.towns, active);
  const atlas = React.useMemo<Atlas | undefined>(() => topology ? readAtlas(topology) : undefined, [topology]);
  const [street, setStreet] = React.useState<{ center: Point; zoom: number; exit: number; fit: boolean }>();
  const [ready, setReady] = React.useState(false), [awake, setAwake] = React.useState(AppState.currentState !== 'background');
  const [marks, setMarks] = React.useState<{ id: string; label: string; x: number; y: number }[]>([]);
  const [traveler, setTraveler] = React.useState<Scene['traveler']>();

  const brush = React.useRef<ReturnType<typeof skiaContext>>(undefined!);
  brush.current ??= skiaContext(Skia, props.font);
  const sheet = React.useRef<Sheet>(null), latest = React.useRef<unknown>(null), streetCamera = React.useRef<any>(null);
  const calm = React.useRef(false), touched = React.useRef(false), framed = React.useRef(false), granted = React.useRef(false), pending = React.useRef<number | undefined>(undefined);
  const settle = React.useRef<ReturnType<typeof setTimeout>>(undefined), blocked = React.useRef(false);
  const journey = React.useRef<{ line?: ReturnType<typeof timelineOf>; progress: number; run?: { from?: number; base: number; ms: number } }>({ progress: 0 });

  const scene = React.useRef<Scene>(undefined!);
  scene.current = { spec, palette: paint, selected: selected ?? '', atlas, context, towns, traveler: scene.current?.traveler };
  const live = React.useRef(props); live.current = props;
  const seen = active && awake, covered = !!street && ready;
  // A running animation outlives the render that started it, so it reads these instead of that render's values.
  const on = React.useRef(seen), under = React.useRef(covered), streeted = React.useRef(false); on.current = seen; under.current = covered; streeted.current = !!street;

  const kit = React.useRef<ReturnType<typeof build>>(undefined!);
  function build() {
    const overview = atlasOverview(() => scene.current, brush.current.surface), v = spec.view;
    const camera = createCamera({
      view: { rotLng: v?.center[0] ?? 10, rotLat: v?.center[1] ?? 18, scale: v?.zoom ?? 1, centerFlat: true, flat: spec.projection },
      mode: v?.projection === 'globe' ? 'globe' : 'map', still: () => calm.current, changed: () => wake(),
    });
    return { overview, camera };
  }
  kit.current ??= build();
  const { overview, camera } = kit.current;
  const frame = (moving = camera.moving): Frame => ({ ...camera.size, view: camera.view, mode: camera.mode, moving });
  const pad = () => { const p = live.current.padding ?? {}, base = Math.min(48, camera.size.width / 9); return { top: base + (p.top ?? 0), right: base + (p.right ?? 0), bottom: base + (p.bottom ?? 0), left: base + (p.left ?? 0) }; };
  const getView = () => ({ projection: camera.mode === 'globe' ? 'globe' as const : 'flat' as const, center: [Number(camera.view.rotLng.toFixed(5)), Number(camera.view.rotLat.toFixed(5))] as Point, zoom: Number(camera.view.scale.toFixed(3)) });

  const spinning = () => !!live.current.spin && !touched.current && !calm.current && camera.mode === 'globe' && !scene.current.selected;
  const lastSpin = React.useRef(0);
  /** Ask for one frame. Nothing runs while the map stands still. */
  function wake() { if (pending.current === undefined && on.current && (!under.current || journey.current.run) && camera.size.width >= 8) pending.current = requestAnimationFrame(step); }
  function step(time: number) {
    pending.current = undefined;
    if (!on.current) return;
    const run = journey.current.run;
    if (under.current) {
      // Streets are native. Only the traveler moves here, and 25 positions a second look smooth.
      if (run && time - lastSpin.current > 40) { lastSpin.current = time; run.from ??= time; const t = run.base + (time - run.from) / run.ms; if (t >= 1) journey.current.run = undefined; place(t); }
      wake();
      return;
    }
    camera.tick(time);
    if (run) { run.from ??= time; const t = run.base + (time - run.from) / run.ms; if (t >= 1) journey.current.run = undefined; place(t); }
    const idle = spinning() && !camera.moving;
    // A slow turn needs only 30 pictures a second.
    if (!idle || time - lastSpin.current > 30) {
      if (idle) { camera.set({ rotLng: camera.view.rotLng + Math.min(.4, (time - lastSpin.current) * .004), rotLat: camera.view.rotLat }); lastSpin.current = time; }
      const moving = camera.moving || idle || !!journey.current.run;
      latest.current = brush.current.picture(camera.size.width, camera.size.height, ctx => overview.draw(ctx, frame(moving)));
      sheet.current?.forceUpdate();
    }
    if (camera.moving || idle || journey.current.run) { clearTimeout(settle.current); settle.current = undefined; wake(); }
    else rest();
  }
  function rest() {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const { width, height } = camera.size, kind = camera.mode === 'globe' ? 'orthographic' as const : 'equalEarth' as const;
      const projection = passportProjection(kind, width, height, camera.view), seen: typeof marks = [];
      for (const m of visibleMarkers(scene.current.spec)) {
        const at = projectedPoint(projection, kind, camera.view, ...m.coordinates);
        if (at && at.x > 0 && at.y > 0 && at.x < width && at.y < height) seen.push({ id: m.id, label: m.label + (m.text ? ', ' + m.text : ''), x: Math.round(at.x), y: Math.round(at.y) });
        if (seen.length >= 60) break;
      }
      setMarks(old => JSON.stringify(old) === JSON.stringify(seen) ? old : seen);
      live.current.onView?.(getView());
      live.current.onBounds?.(viewBounds(camera.view, camera.mode === 'globe', width, height));
    }, 160);
  }

  function fit(animate = true) {
    const all = extent(scene.current.spec), { width, height } = camera.size;
    if (street) { frameStreet(animate); return; }
    if (width < 8) return;
    const goal = fitView(all, width, height, camera.mode === 'globe' ? 'globe' : 'flat', pad(), all.length > 1 ? 24000 : 24, camera.view.flat);
    if (camera.mode === 'globe') goal.scale = Math.min(goal.scale, 14);
    camera.animateTo(goal, animate ? 700 : 0);
  }
  function frameStreet(animate: boolean) {
    const all = extent(scene.current.spec);
    if (!all.length) return;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), duration = animate && !calm.current ? 500 : 0;
    if (all.length === 1) streetCamera.current?.easeTo?.({ center: all[0], zoom: 14.5, duration });
    else streetCamera.current?.fitBounds?.([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: pad(), duration });
  }
  async function openStreets(automatic = false) {
    const { streets: s, confirmStreets, onStreets } = live.current;
    if (!s || street) return !!street;
    if (automatic && blocked.current) return false;
    if (!granted.current) {
      granted.current = await (confirmStreets?.() ?? true);
      if (!granted.current) { blocked.current = true; return false; }
    }
    if (!automatic) blocked.current = false;
    const { width, height } = camera.size, v = camera.view, zoom = streetZoom(v, camera.mode, width, height, 9), all = extent(scene.current.spec);
    const pick = scene.current.spec.markers.find(m => m.id === scene.current.selected);
    setReady(false); onStreets?.('loading');
    setStreet({ center: pick && !automatic ? pick.coordinates : [v.rotLng, v.rotLat], zoom: pick && !automatic ? 14.5 : zoom, exit: Math.min(zoom - .35, 6), fit: !automatic && !pick && all.length > 0 });
    return true;
  }
  function closeStreets(at?: Point, failed = false) {
    if (at) camera.set({ rotLng: at[0], rotLat: at[1], scale: Math.min(camera.view.scale, 60) });
    if (failed) blocked.current = true;
    setStreet(undefined); setReady(false); live.current.onStreets?.(failed ? 'failed' : 'off');
  }

  function place(value: number) {
    const j = journey.current, line = j.line ??= timelineOf(scene.current.spec);
    if (!line) return;
    j.progress = Math.max(0, Math.min(1, value));
    const { point, index, bearing } = line.t.point(j.progress), icon = (line.legs.find(l => index < l.end) ?? line.legs[line.legs.length - 1]).icon;
    const next: Scene['traveler'] = { point, bearing, done: [...line.path.slice(0, index), point], icon: isTravelIcon(icon) ? icon as TravelIcon : 'dot', picture: isTravelIcon(icon) ? undefined : own(icon) };
    scene.current.traveler = next;
    // The street map is part of React and needs the position as state. The overview reads it directly.
    if (streeted.current) setTraveler(next);
    if (camera.mode === 'globe' && !streeted.current) camera.set({ rotLng: point[0], rotLat: Math.max(-60, Math.min(60, point[1])) });
    live.current.onPlay?.({ playing: !!j.run, progress: j.progress, stop: line.stops.reduce((last, s, i) => s.t <= j.progress + 1e-6 ? i : last, 0) });
  }
  const pictures = React.useRef(new Map<string, HTMLImageElement>());
  function own(src: string) {
    let made = pictures.current.get(src);
    if (!made) {
      const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(src.slice(src.indexOf(',') + 1)));
      made = { complete: !!image, naturalWidth: image?.width() ?? 0, naturalHeight: image?.height() ?? 0, image } as unknown as HTMLImageElement;
      pictures.current.set(src, made);
    }
    return made;
  }
  function pause() { const j = journey.current, was = !!j.run; j.run = undefined; if (was) place(j.progress); wake(); }
  function clear() { journey.current = { progress: 0 }; scene.current.traveler = undefined; setTraveler(undefined); wake(); }

  React.useImperativeHandle(ref, () => ({
    fit, getView,
    focus(id) { const m = spec.markers.find(x => x.id === id); if (m) { touched.current = true; street ? streetCamera.current?.easeTo?.({ center: m.coordinates, duration: calm.current ? 0 : 500 }) : camera.animateTo({ lng: m.coordinates[0], lat: m.coordinates[1] }); } },
    flyTo([lng, lat], zoom) { touched.current = true; if (street) closeStreets(); camera.animateTo({ lng, lat, scale: zoom }, 700); },
    zoomBy(factor) { touched.current = true; camera.zoomAt(factor); },
    setProjection(next) {
      if (street) closeStreets();
      if (next === 'equalEarth' || next === 'mercator') camera.set({ flat: next === 'mercator' ? next : undefined });
      camera.setMode(next === 'globe' ? 'globe' : 'map');
      if (next === 'globe' && camera.view.scale > 3) camera.animateTo({ lng: camera.view.rotLng, lat: camera.view.rotLat, scale: 1.1 });
    },
    streets: () => openStreets(), world: () => { blocked.current = true; closeStreets(); },
    play(duration) {
      const j = journey.current, line = j.line = timelineOf(scene.current.spec);
      if (!line || j.run) return false;
      if (j.progress >= 1) j.progress = 0;
      // Without motion, step from stop to stop instead of animating.
      if (calm.current) { place(line.stops.find(s => s.t > j.progress + 1e-6)?.t ?? 1); wake(); return true; }
      j.run = { base: j.progress, ms: duration ?? Math.min(24000, 2600 * Math.max(1, line.stops.length - 1) + 1400) };
      wake(); return true;
    },
    pause, seek(value) { journey.current.run = undefined; place(value); wake(); }, reset: clear,
  }));

  React.useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) { calm.current = value; wake(); } }, () => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { calm.current = value; wake(); });
    const app = AppState.addEventListener('change', state => setAwake(state !== 'background'));
    // The app may have come to the front between the first render and this subscription.
    setAwake(AppState.currentState !== 'background');
    return () => { alive = false; motion.remove(); app.remove(); clearTimeout(settle.current); clearTimeout(single.current); if (pending.current !== undefined) cancelAnimationFrame(pending.current); pending.current = undefined; };
  }, []);
  React.useEffect(() => { wake(); });
  const path = JSON.stringify(routesOf(spec));
  React.useEffect(() => { clear(); }, [path]);
  React.useEffect(() => { if (camera.view.flat !== spec.projection) camera.set({ flat: spec.projection }); }, [spec.projection]);
  React.useEffect(() => { if (spec.basemap === 'streets' && camera.size.width) void openStreets(); }, [spec.basemap]);

  // The responder lives as long as the view, so it reads the current handlers.
  const open = React.useRef(() => {}); open.current = () => void openStreets(true);
  const fingers = React.useRef({ x: 0, y: 0, spread: 0, count: 0, moved: false, x0: 0, y0: 0, tap: 0, tx: 0, ty: 0 });
  const single = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const origin = React.useRef({ x: 0, y: 0 }), root = React.useRef<any>(null);
  const responder = React.useMemo(() => {
    const read = (e: any) => {
      const t = e.nativeEvent.touches as { pageX: number; pageY: number }[], { x, y } = origin.current;
      if (t.length < 2) { const p = t[0] ?? e.nativeEvent; return { x: p.pageX - x, y: p.pageY - y, spread: 0, count: 1 }; }
      return { x: (t[0].pageX + t[1].pageX) / 2 - x, y: (t[0].pageY + t[1].pageY) / 2 - y, spread: Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY), count: 2 };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
      // A scroll view around the map must not take the finger away in the middle of a drag.
      onPanResponderTerminationRequest: () => false, onShouldBlockNativeResponder: () => true,
      onPanResponderGrant(e) {
        origin.current = { x: e.nativeEvent.pageX - e.nativeEvent.locationX, y: e.nativeEvent.pageY - e.nativeEvent.locationY };
        root.current?.measureInWindow?.((x: number, y: number) => { if (Number.isFinite(x)) origin.current = { x, y }; });
        const f = read(e); touched.current = true;
        Object.assign(fingers.current, f, { x0: f.x, y0: f.y, moved: false }); camera.grab();
      },
      onPanResponderMove(e) {
        const s = fingers.current, f = read(e);
        if (f.count !== s.count) { Object.assign(s, f, { moved: true }); return; }
        if (!s.moved && f.count === 1 && Math.hypot(f.x - s.x0, f.y - s.y0) < 6) return;
        if (f.count === 2 && s.spread > 0) camera.pinch(f.spread / s.spread, s.x, s.y, f.x, f.y); else camera.drag(s.x, s.y, f.x, f.y, e.nativeEvent.timestamp);
        Object.assign(s, f, { moved: true });
      },
      onPanResponderRelease(e) { finish(e, true); }, onPanResponderTerminate(e) { finish(e, false); },
    });
    function finish(e: any, tap: boolean) {
      const s = fingers.current, now = e.nativeEvent.timestamp as number;
      camera.release(now);
      if (s.moved) { if (camera.view.scale >= 70) open.current(); return; }
      if (!tap) return;
      const target = overview.hit(s.x0, s.y0, frame(false));
      clearTimeout(single.current);
      if (!target && now - s.tap < 300 && Math.hypot(s.x0 - s.tx, s.y0 - s.ty) < 40) { s.tap = 0; camera.zoomAt(2, s.x0, s.y0); return; }
      const { x0, y0 } = s;
      s.tap = target ? 0 : now; s.tx = x0; s.ty = y0;
      if (target) act.current(target, x0, y0);
      // A second tap may follow and mean zoom. An empty place answers only after that.
      else single.current = setTimeout(() => act.current(undefined, x0, y0), 300);
    }
  }, []);
  const act = React.useRef<(target: Target | undefined, x: number, y: number) => void>(undefined!);
  act.current = (target, x, y) => {
    const { onSelect, onPoint, selected: chosen } = live.current;
    if (target?.kind === 'cluster') { camera.animateTo({ lng: target.lng, lat: target.lat, scale: camera.view.scale * 2 }, 420); return; }
    if (target?.kind === 'marker') { onSelect?.(target.id); return; }
    if (chosen) onSelect?.(null);
    const at = target ?? overview.locate(x, y, frame(false));
    if (at) onPoint?.([at.lng, at.lat]);
  };

  const layout = (e: any) => {
    const { width, height } = e.nativeEvent.layout;
    if (width < 8 || height < 8) return;
    camera.resize(width, height);
    if (!framed.current) { framed.current = true; if (!spec.view) fit(false); if (spec.basemap === 'streets') void openStreets(); }
    wake();
  };
  const credit = ['NewMap', ...(street ? [provider?.attribution] : ['Natural Earth', context || towns ? 'GeoNames' : '']), ...new Set(routesOf(spec).map(r => r.attribution).filter(Boolean))].filter(Boolean).join(' · ');
  const bottom = props.padding?.bottom ?? 0;
  return h(View, { ref: root, style: [{ flex: 1, overflow: 'hidden', backgroundColor: paint.ocean }, props.style], onLayout: layout, collapsable: false },
    h(View, { style: StyleSheet.absoluteFill, collapsable: false, accessible: false, accessibilityLabel: props.label ?? spec.title ?? 'Map', ...(interactive ? responder.panHandlers : {}) }, h(Sheet, { ref: sheet, picture: () => latest.current })),
    // Screen readers cannot see a drawing. These invisible marks give every pin a name and an action, and let touches pass.
    street && ready ? null : h(View, { style: StyleSheet.absoluteFill, pointerEvents: 'box-none' }, marks.map(m => h(View, {
      key: m.id, pointerEvents: 'none', accessible: true, accessibilityRole: 'button', accessibilityLabel: m.label, accessibilityState: { selected: m.id === selected },
      accessibilityActions: [{ name: 'activate' }], onAccessibilityAction: () => props.onSelect?.(m.id), onAccessibilityTap: () => props.onSelect?.(m.id),
      style: { position: 'absolute', left: m.x - 22, top: m.y - 22, width: 44, height: 44 },
    }))),
    street && provider && active ? h(Streets, {
      key: 'streets', provider, spec, mode, paint, start: street, selected: selected ?? '', traveler, shown: ready, brush: brush.current, camera: streetCamera, interactive,
      onReady: () => { setReady(true); if (street.fit) frameStreet(false); props.onStreets?.('ready'); },
      onFail: () => closeStreets(undefined, true),
      onSelect: (id: string | null) => props.onSelect?.(id), onPoint: props.onPoint, onBounds: props.onBounds,
      onOut: (center: Point) => closeStreets(center),
    }) : null,
    h(View, { style: { position: 'absolute', right: 0, bottom, maxWidth: '100%', paddingHorizontal: 7, paddingVertical: 2, borderTopLeftRadius: 6, backgroundColor: paint.labelHalo }, pointerEvents: 'box-none' },
      h(Text, { style: { fontSize: 10, color: paint.labelText }, onPress: /OpenStreetMap/.test(credit) ? () => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {}) : undefined }, credit)),
    props.children);
});

interface StreetsProps {
  provider: NativeStreets; spec: MapSpec; mode: MapThemeMode; paint: MapPalette; start: { center: Point; zoom: number; exit: number }; selected: string; traveler?: Scene['traveler'];
  shown: boolean; interactive: boolean; brush: ReturnType<typeof skiaContext>; camera: React.RefObject<any>;
  onReady: () => void; onFail: () => void; onSelect: (id: string | null) => void; onPoint?: (point: Point) => void; onBounds?: NewMapViewProps['onBounds']; onOut: (center: Point) => void;
}
const styles = new Map<string, Promise<object>>();
/** MapLibre React Native with the same pins, routes and colours. */
function Streets(props: StreetsProps) {
  const { provider, spec, mode, paint, start, selected, traveler, brush } = props;
  const { Map: StreetMap, Camera, GeoJSONSource, Layer, Images } = provider.maplibre as Record<string, React.ComponentType<any>>;
  const [style, setStyle] = React.useState<object>();
  const live = React.useRef(props); live.current = props;
  const url = provider.style(mode), shown = React.useRef(false), zoom = React.useRef(start.zoom);
  React.useEffect(() => {
    let alive = true;
    const key = url + mode + JSON.stringify(paint);
    let job = styles.get(key);
    if (!job) styles.set(key, job = fetch(url).then(async r => { if (!r.ok) throw Error('style'); const raw = await r.json(); return provider.plain ? raw : streetStyle(raw, mode, paint); }));
    job.then(value => { if (alive) setStyle(value); }, () => { styles.delete(key); if (alive) live.current.onFail(); });
    // Without an answer the overview stays, like in the browser.
    const timer = setTimeout(() => { if (!shown.current) live.current.onFail(); }, 15000);
    return () => { alive = false; clearTimeout(timer); };
  }, [url, mode, paint]);
  // The picture depends on the icon and on the side it faces, not on every step.
  const west = !!traveler && Math.sin(traveler.bearing * Math.PI / 180) < 0, own = React.useRef(new Map<unknown, number>());
  if (traveler?.picture && !own.current.has(traveler.picture)) own.current.set(traveler.picture, own.current.size);
  const rider = traveler && 'nm-traveler-' + (traveler.picture ? own.current.get(traveler.picture) : traveler.icon + (west ? '-w' : ''));
  const { sources, pins } = React.useMemo(() => streetScene(spec, { palette: paint, selected, font: provider.font, pictures: true, traveler: traveler && { point: traveler.point, done: traveler.done, picture: rider, bearing: traveler.icon === 'plane' && !traveler.picture ? traveler.bearing : 0 } }), [spec, paint, selected, traveler, provider.font]);
  const baked = React.useRef(new Map<string, object>());
  const inks = React.useRef(paint);
  const images = React.useMemo(() => {
    if (inks.current !== paint) { inks.current = paint; baked.current.clear(); }
    for (const pin of pins) if (!baked.current.has(pin.key)) {
      const half = Math.max(24, textHalf(brush.ctx, pin.marker) + 10);
      baked.current.set(pin.key, bake(brush, half, ctx => paintPin(ctx, brush.surface, { x: half, y: 24, marker: pin.marker, active: pin.active, number: pin.number, palette: paint })));
    }
    if (traveler && rider && !baked.current.has(rider)) baked.current.set(rider, bake(brush, 24, ctx => paintTraveler(ctx, brush.surface, { x: 24, y: 24, dx: west && traveler.icon !== 'plane' ? -1 : 0, dy: -1, icon: traveler.icon, picture: traveler.picture, palette: paint })));
    return Object.fromEntries(baked.current);
  }, [pins.map(p => p.key).join(), rider, paint]);
  if (!style) return null;
  return h(View, { style: [StyleSheet.absoluteFill, { opacity: props.shown ? 1 : 0 }] },
    h(StreetMap, {
      // A surface view leaves a black hole behind when it closes and cannot fade in.
      androidView: 'texture', style: { flex: 1 }, mapStyle: style, logo: false, attribution: false, compass: false, dragPan: props.interactive, touchZoom: props.interactive, touchRotate: props.interactive, touchPitch: props.interactive,
      onDidFinishLoadingStyle: () => { if (!shown.current) { shown.current = true; live.current.onReady(); } }, onDidFailLoadingMap: () => live.current.onFail(),
      onPress: (e: any) => { const at = e.nativeEvent?.lngLat; if (!at) return; if (live.current.selected) live.current.onSelect(null); live.current.onPoint?.([at[0], at[1]]); },
      onRegionDidChange: (e: any) => {
        const { zoom: now, center, bounds } = e.nativeEvent;
        zoom.current = now;
        if (shown.current && now < start.exit) { live.current.onOut(center); return; }
        if (bounds) live.current.onBounds?.(bounds);
      },
    },
    h(Camera, { ref: props.camera, initialViewState: { center: start.center, zoom: start.zoom }, minZoom: 1, maxZoom: 18.5 }),
    h(Images, { images }),
    sources.map(({ layers, ...source }) => h(GeoJSONSource, {
      key: source.id + (source.cluster ?? ''), ...source,
      ...(source.id === 'nm-places' || source.id === 'nm-stops' ? {
        hitbox: { top: 22, right: 22, bottom: 22, left: 22 },
        onPress: (e: any) => {
          e.stopPropagation?.();
          const hit = e.nativeEvent.features?.[0];
          if (!hit) return;
          if (hit.properties?.point_count) live.current.camera.current?.easeTo?.({ center: hit.geometry.coordinates, zoom: Math.min(17.5, zoom.current + 2), duration: 350 });
          else if (hit.properties?.id) live.current.onSelect(hit.properties.id);
        },
      } : {}),
    }, layers.map(layer => h(Layer, { key: layer.id, ...layer }))))));
}
/** One picture per different pin, painted by the same code as the overview. */
function bake(brush: ReturnType<typeof skiaContext>, half: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const ratio = Math.min(3, Math.ceil(PixelRatio.get())), high = 24;
  const surface = Skia.Surface.Make(Math.ceil(half * 2 * ratio), high * 2 * ratio);
  surface.getCanvas().drawPicture(brush.picture(half * 2, high * 2, ctx => { ctx.scale(ratio, ratio); draw(ctx); }));
  surface.flush?.();
  return { source: { uri: 'data:image/png;base64,' + surface.makeImageSnapshot().encodeToBase64(4), scale: ratio, width: half * 2, height: high * 2 } };
}
