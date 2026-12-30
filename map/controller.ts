import { type GlobeView } from '../engine/personal';
import type { StreetMapHandle } from './streets';
import { anchoredZoom, GlobeQuality, streetExit, streetZoom, zoomBetween, type Overview, type ScreenAnchor } from './viewport';

export type MapMode = Overview | 'street';
export interface Target {
  id: string; kind: string; lat: number; lng: number; name?: string; count?: number;
}
export interface Frame { width: number; height: number; view: GlobeView; mode: Overview; moving: boolean }
/** Local 2D painter. It is always available, also without WebGL or network. */
export interface OverviewRenderer {
  draw(ctx: CanvasRenderingContext2D, frame: Frame): void;
  hit(x: number, y: number, frame: Frame): Target | undefined;
  /** Geographic point under a pixel, or null outside the visible Earth. */
  locate(x: number, y: number, frame: Frame): { lng: number; lat: number } | null;
}
/** Optional WebGL globe drawn instead of the 2D one. */
export interface GlobeLayer {
  sync(view: GlobeView, light: boolean): void;
  resize(width: number, height: number): void;
  pick(clientX: number, clientY: number): Target | undefined;
  locate(clientX: number, clientY: number): { lng: number; lat: number } | null;
  dispose(): void;
}
export interface StreetRequest {
  container: HTMLElement; center: [number, number]; zoom: number; pitch: number;
  onSelectMarker(id: string): void;
  onZoomChange(zoom: number, center: [number, number]): void;
  onReady(): void; onError(): void;
}
export interface ControllerState {
  mode: MapMode; view: GlobeView; origin: Overview;
  engine: 'canvas2d' | 'three-globe' | 'maplibre-street';
  streetReady: boolean; streetFailed: boolean; webgl: boolean;
  painted: boolean; light: boolean; dragging: boolean;
  /** The browser refused every canvas. Show the places as a list. */
  failed: boolean;
  hover?: Target;
}
export interface ControllerOptions {
  overview: OverviewRenderer;
  globe?: (host: HTMLElement, lost: () => void, size: { width: number; height: number }) => Promise<GlobeLayer | null>;
  streets?: (request: StreetRequest) => Promise<StreetMapHandle | null>;
  view?: Partial<GlobeView>;
  mode?: Overview;
  minScale?: number; maxScale?: number;
  /** Zoom that hands over to the street renderer. */
  streetScale?: number;
  maxHandoverZoom?: number;
  /** Zoom and pitch when a person opens streets explicitly. */
  streetZoom?: number; streetPitch?: number;
  /** False keeps the street map open however far someone zooms out. */
  streetExit?: boolean;
  interactive?: boolean;
  /** 'anchor' keeps the grabbed place under the pointer. 'spin' rotates by a fixed angle per pixel. */
  drag?: 'anchor' | 'spin';
  pinch?: boolean;
  /** 'page' leaves one finger to the page behind the map, so an embedded map never traps scrolling. Two fingers move and zoom it. */
  touch?: 'map' | 'page';
  /** Someone used one finger on a map that waits for two. */
  onOneFinger?: () => void;
  wheel?: boolean | 'ctrl';
  hover?: boolean;
  canvasClass?: string; globeClass?: string; streetClass?: string;
  label?: string;
  allowStreets?: () => boolean;
  draggable?: (target: Target) => boolean;
  onState?: (state: ControllerState) => void;
  onTarget?: (target: Target) => void;
  onPoint?: (point: { lng: number; lat: number }) => void;
  onMove?: (target: Target, point: { lng: number; lat: number }, done: boolean) => void;
  onStreets?: (handle: StreetMapHandle | null) => void;
  /** Return false when the subject changed while streets were open. The overview then stays where the person is. */
  restoreView?: () => boolean;
}
const lngDelta = (n: number) => ((n + 180) % 360 + 360) % 360 - 180;

/** One camera and state machine for the 2D overview, WebGL globe and streets. */
export function createMapController(host: HTMLElement, options: ControllerOptions) {
  const doc = host.ownerDocument;
  const minScale = options.minScale ?? .75;
  let maxScale = options.maxScale ?? 6.5;
  const threshold = options.streetScale ?? 4.2;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const globeHost = doc.createElement('div'), canvas = doc.createElement('canvas'), streetHost = doc.createElement('div');
  globeHost.className = options.globeClass ?? 'nm-globe';
  globeHost.setAttribute('aria-hidden', 'true');
  canvas.className = options.canvasClass ?? 'nm-canvas';
  streetHost.className = options.streetClass ?? 'nm-streets';
  for (const el of [globeHost, streetHost]) el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  canvas.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%;z-index:2;';
  streetHost.style.display = globeHost.style.display = 'none';
  const interactive = options.interactive !== false;
  if (interactive) { canvas.tabIndex = 0; canvas.setAttribute('role', 'application'); canvas.style.touchAction = options.touch === 'page' ? 'pan-x pan-y' : 'none'; }
  else canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', options.label ?? 'Map');
  host.append(globeHost, canvas, streetHost);

  const state: ControllerState = {
    mode: options.mode ?? 'globe', origin: 'map', engine: 'canvas2d',
    view: { rotLng: 10, rotLat: 18, scale: 1, centerFlat: true, ...options.view },
    streetReady: false, streetFailed: false, webgl: true, painted: false, light: false, dragging: false, failed: false,
  };
  const quality = new GlobeQuality();
  if (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) { quality.level = 'light'; state.light = true; }

  let globe: GlobeLayer | null = null, globeJob = 0;
  let streets: StreetMapHandle | null = null, streetJob = 0;
  let destroyed = false, suspended = false, picking = false;
  let saved: GlobeView | null = null;
  let start = { zoom: 12.6, exit: 3.4, pitch: 42 };
  let frame: number | undefined;
  let zoomFrame: number | undefined, zoomTarget: number | undefined, wheelTick: number | undefined;
  const touches = new Map<number, { x: number; y: number }>();
  let pinching = false, spread = 0, pointer: number | undefined, moved = false, grabbed: Target | undefined;
  let last = { x: 0, y: 0 }, first = { x: 0, y: 0 };
  const page = options.touch === 'page';
  let trail: { x: number; y: number; time: number }[] = [], tapped = { x: 0, y: 0, time: -1e4 }, tapTimer: ReturnType<typeof setTimeout> | undefined;

  const canGlobe = () => !!options.globe && state.webgl && state.mode === 'globe' && !suspended;
  const allowed = () => !!options.streets && (options.allowStreets?.() ?? true);
  const canStreets = () => allowed() && state.webgl && !picking && !state.streetFailed && state.mode === 'street' && !suspended;

  function emit() {
    if (destroyed) return;
    const street = canStreets(), three = !!globe && canGlobe();
    state.engine = street ? 'maplibre-street' : three ? 'three-globe' : 'canvas2d';
    streetHost.style.display = street ? '' : 'none';
    streetHost.style.opacity = state.streetReady ? '1' : '0';
    streetHost.style.pointerEvents = state.streetReady ? '' : 'none';
    globeHost.style.display = three ? '' : 'none';
    canvas.style.display = street && state.streetReady ? 'none' : 'block';
    canvas.style.opacity = three ? '.001' : '';
    canvas.dataset.projection = state.mode === 'globe' ? 'orthographic' : state.mode === 'street' ? 'mercator' : state.view.flat ?? 'equalEarth';
    canvas.dataset.zoom = String(state.view.scale);
    if (interactive) canvas.style.cursor = picking ? 'crosshair' : state.dragging ? 'grabbing' : state.hover ? 'pointer' : 'grab';
    options.onState?.({ ...state, view: { ...state.view } });
  }
  function set(patch: Partial<ControllerState>) {
    Object.assign(state, patch);
    arrange(); emit(); paint();
  }
  const size = () => { const { width, height } = canvas.getBoundingClientRect(); return width >= 8 ? { width, height } : { width: host.clientWidth, height: host.clientHeight }; };
  const frameInfo = (): Frame => ({ ...size(), view: state.view, mode: state.mode === 'street' ? state.origin : state.mode, moving: state.dragging || pinching || zoomFrame !== undefined });

  /** Mount or release renderers whenever the requested mode changes. */
  function arrange() {
    if (destroyed) return;
    if (canGlobe()) {
      if (!globe && !globeJob) {
        const job = globeJob = Date.now() + Math.random();
        void options.globe!(globeHost, () => { if (job === globeJob || globe) flat(); }, size()).catch(() => null).then(layer => {
          if (destroyed || job !== globeJob) { layer?.dispose(); return; }
          globeJob = 0;
          if (!layer) { flat(); return; }
          globe = layer;
          const { width, height } = size();
          layer.resize(width, height); layer.sync(state.view, state.light);
          state.painted = true; emit();
        });
      }
    } else { globeJob = 0; globe?.dispose(); globe = null; }
    if (canStreets()) {
      if (!streets && !streetJob) {
        const job = streetJob = Date.now() + Math.random();
        const live = () => !destroyed && job === streetJob;
        void options.streets!({
          container: streetHost, center: [state.view.rotLng, state.view.rotLat], ...start,
          onSelectMarker: id => { if (live()) options.onTarget?.({ id, kind: 'marker', lat: 0, lng: 0 }); },
          onReady: () => { if (live()) set({ streetReady: true }); },
          onZoomChange(zoom, [lng, lat]) {
            if (!live() || !state.streetReady) return;
            state.view = { ...state.view, rotLng: lng, rotLat: lat };
            emit();
            if (options.streetExit !== false && zoom < start.exit) exitStreets();
          },
          onError: () => { if (live()) failStreets(); },
        }).then(handle => {
          if (!live()) { handle?.dispose(); return; }
          if (!handle) { failStreets(); return; }
          streets = handle; options.onStreets?.(handle);
        }, () => { if (live()) failStreets(); });
      }
    } else if (streets || streetJob) {
      streetJob = 0; streets?.dispose(); streets = null; state.streetReady = false;
      streetHost.replaceChildren(); options.onStreets?.(null);
    }
  }
  function failStreets() { state.streetFailed = true; exitStreets('map'); }
  /** WebGL is gone or too slow. Keep the same projection on the 2D canvas. */
  function flat() {
    if (destroyed || !state.webgl) return;
    if (state.mode === 'street') { state.webgl = false; exitStreets(state.origin); }
    else set({ webgl: false });
  }

  function paint() {
    if (destroyed || frame !== undefined) return;
    frame = requestAnimationFrame(time => {
      frame = undefined;
      if (globe && canGlobe()) {
        if (doc.visibilityState === 'visible' && (state.dragging || pinching || wheelTick !== undefined)) {
          const level = quality.frame(time);
          if (level === 'flat') { flat(); return; }
          if (state.light !== (level === 'light')) { state.light = level === 'light'; emit(); }
        } else quality.resetSampling();
        globe.sync(state.view, state.light);
      } else if (!(state.streetReady && state.mode === 'street')) draw();
    });
  }
  function draw() {
    const { width, height } = size();
    if (width < 8 || height < 8) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) { if (!state.failed) { state.failed = true; emit(); } return; }
    const dpr = Math.min(devicePixelRatio || 1, state.light ? 1 : 2);
    const w = Math.floor(width * dpr), h = Math.floor(height * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    options.overview.draw(ctx, frameInfo());
    if (!state.painted) { state.painted = true; emit(); }
  }

  function stopZoom() {
    if (zoomFrame !== undefined) cancelAnimationFrame(zoomFrame);
    wheelTick = zoomFrame = zoomTarget = undefined;
  }
  const projection = () => globe && canGlobe() ? 'three' as const : state.mode === 'globe' ? 'globe' as const : 'map' as const;
  function setView(patch: Partial<GlobeView>) {
    const next = { ...state.view, ...patch };
    next.rotLng = lngDelta(next.rotLng);
    next.rotLat = Math.max(-89, Math.min(89, next.rotLat));
    state.view = next;
    emit(); paint();
  }
  function changeZoom(factor: number, from?: ScreenAnchor, to = from, focus?: { lat: number; lng: number }) {
    if (state.mode === 'street') { streets?.zoomBy(Math.log2(factor) * 1.5); return; }
    const begun = state.view.scale, origin = { ...state.view }, mode = state.mode;
    const turn = focus ? lngDelta(focus.lng - origin.rotLng) : 0;
    const target = Math.max(minScale, Math.min(maxScale, (zoomTarget ?? begun) * factor));
    // Continue from the last sampled frame. Restarting the clock at every wheel event would lose most of the motion.
    const wheel = !!from && !pinching, begin = (wheel ? wheelTick : undefined) ?? performance.now();
    stopZoom();
    if (wheel) wheelTick = begin;
    const duration = pinching || reduced() ? 0 : focus ? 420 : from ? 185 : 300;
    zoomTarget = target;
    const step = (time: number) => {
      if (state.mode !== mode || suspended || destroyed) { stopZoom(); return; }
      if (wheel) wheelTick = Math.max(begin, time);
      const scale = zoomBetween(begun, target, time - begin, duration);
      const t = duration ? 1 - (1 - Math.max(0, Math.min(1, (time - begin) / duration))) ** 3 : 1;
      setView(focus ? { scale, rotLng: origin.rotLng + turn * t, rotLat: origin.rotLat + (focus.lat - origin.rotLat) * t }
        : from && to ? anchoredZoom(state.view, scale, from, to, projection()) : { scale });
      if (time - begin < duration) { zoomFrame = requestAnimationFrame(step); return; }
      wheelTick = zoomTarget = zoomFrame = undefined;
      paint();
      if (!pinching && target >= threshold && factor > 1) enterStreets(true);
    };
    if (!duration || (!focus && begun === target)) step(begin + duration); else zoomFrame = requestAnimationFrame(step);
  }
  /** Smooth camera move used by fit, focus and playback. */
  function animateTo(goal: { lng: number; lat: number; scale?: number }, duration = 600) {
    stopZoom();
    const origin = { ...state.view }, turn = lngDelta(goal.lng - origin.rotLng), scale = Math.max(minScale, Math.min(maxScale, goal.scale ?? origin.scale));
    if (reduced() || duration <= 0) { setView({ rotLng: goal.lng, rotLat: goal.lat, scale }); return; }
    const begin = performance.now(), mode = state.mode;
    const step = (time: number) => {
      if (state.mode !== mode || destroyed) { stopZoom(); return; }
      const t = Math.max(0, Math.min(1, (time - begin) / duration)), ease = 1 - (1 - t) ** 3;
      setView({ rotLng: origin.rotLng + turn * ease, rotLat: origin.rotLat + (goal.lat - origin.rotLat) * ease, scale: origin.scale * (scale / origin.scale) ** ease });
      zoomFrame = t < 1 ? requestAnimationFrame(step) : undefined;
      if (zoomFrame === undefined) paint();
    };
    zoomFrame = requestAnimationFrame(step);
  }

  function enterStreets(automatic = false, at?: { lng: number; lat: number; zoom?: number }) {
    stopZoom();
    if (!allowed() || picking || state.streetFailed || !state.webgl || state.mode === 'street') return false;
    const { width, height } = size();
    saved = { ...state.view };
    const zoom = streetZoom(state.view, state.mode, width || 640, height || 420, options.maxHandoverZoom ?? 7);
    if (at) state.view = { ...state.view, rotLng: at.lng, rotLat: at.lat };
    start = {
      zoom: automatic ? zoom : at?.zoom ?? options.streetZoom ?? 12.6, exit: zoom - .35,
      pitch: automatic || state.light || reduced() ? 0 : options.streetPitch ?? 42,
    };
    suspended = false;
    set({ origin: state.mode, mode: 'street', hover: undefined, streetReady: false });
    return true;
  }
  function exitStreets(desired?: Overview, keep = options.restoreView?.() ?? true) {
    stopZoom();
    const previous = state.mode === 'street' ? saved : null;
    const view = previous && keep ? previous : { ...state.view, scale: previous?.scale ?? state.view.scale };
    saved = null;
    const back = streetExit(desired ?? state.origin, view.scale, !state.webgl);
    set({ mode: desired ?? back.mode, view: { ...view, scale: back.scale }, streetReady: false, hover: undefined });
  }

  const local = (x: number, y: number): ScreenAnchor => { const r = canvas.getBoundingClientRect(); return { x: x - r.left, y: y - r.top, width: r.width, height: r.height }; };
  const distance = () => { const [a, b] = touches.values(); return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const middle = () => { const [a, b] = touches.values(); return a && b ? local((a.x + b.x) / 2, (a.y + b.y) / 2) : undefined; };
  function targetAt(x: number, y: number) {
    if (globe && canGlobe()) return globe.pick(x, y);
    const p = local(x, y);
    return options.overview.hit(p.x, p.y, frameInfo());
  }
  function locate(x: number, y: number) {
    if (globe && canGlobe()) return globe.locate(x, y);
    const p = local(x, y);
    return options.overview.locate(p.x, p.y, frameInfo());
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || canStreets()) return;
    stopZoom();
    if (state.hover) set({ hover: undefined });
    if (options.pinch !== false && e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      if (touches.size > 1) { pinching = true; spread = distance(); pointer = grabbed = undefined; set({ dragging: false }); return; }
    } else {
      if (state.dragging || pinching) return;
      canvas.setPointerCapture(e.pointerId);
    }
    pointer = e.pointerId; moved = false; trail = [];
    first = last = { x: e.clientX, y: e.clientY };
    const target = options.draggable && !picking ? targetAt(e.clientX, e.clientY) : undefined;
    grabbed = target && options.draggable!(target) ? target : undefined;
    set({ dragging: true });
  }
  function move(e: PointerEvent) {
    if (canStreets()) return;
    if (touches.has(e.pointerId)) {
      const before = pinching ? middle() : undefined;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinching) {
        const now = distance();
        if (spread > 0 && now > 0) changeZoom(now / spread, before, middle());
        spread = now;
        return;
      }
    }
    if (!state.dragging) {
      const hit = e.pointerType === 'mouse' && options.hover !== false && !picking ? targetAt(e.clientX, e.clientY) : undefined;
      if (state.hover?.id !== hit?.id) { state.hover = hit; emit(); }
      return;
    }
    if (pointer !== e.pointerId) return;
    if (!moved && Math.hypot(e.clientX - first.x, e.clientY - first.y) <= (grabbed ? 4 : 10)) return;
    if (!moved && page && !grabbed && e.pointerType === 'touch') options.onOneFinger?.();
    moved = true;
    if (grabbed) {
      const point = locate(e.clientX, e.clientY);
      if (point) options.onMove?.(grabbed, point, false);
    } else if (page && e.pointerType === 'touch') {
      // The page scrolls instead.
    } else {
      if (e.pointerType === 'touch') { trail.push({ x: e.clientX, y: e.clientY, time: e.timeStamp }); if (trail.length > 6) trail.shift(); }
      pan(last, { x: e.clientX, y: e.clientY });
    }
    last = { x: e.clientX, y: e.clientY };
  }
  function pan(a: { x: number; y: number }, b: { x: number; y: number }) {
    if (options.drag === 'spin') {
      const scale = Math.max(1, state.view.scale), globeMode = state.mode === 'globe';
      setView({
        rotLng: state.view.rotLng - (b.x - a.x) * (globeMode ? .35 : .45) / scale,
        ...(globeMode || state.view.centerFlat ? { rotLat: Math.max(-66, Math.min(66, state.view.rotLat + (b.y - a.y) * .25 / scale)) } : {}),
      });
    } else {
      const from = local(a.x, a.y), to = local(b.x, b.y);
      const next = anchoredZoom(state.view, state.view.scale, from, to, projection());
      // Grabbing empty space beside the globe still turns it.
      if (next.rotLng === state.view.rotLng && next.rotLat === state.view.rotLat) {
        const k = .3 / state.view.scale;
        next.rotLng -= (to.x - from.x) * k; next.rotLat += (to.y - from.y) * k;
      }
      setView(next);
    }
  }
  /** A quick drag with a finger glides on and slows down, like other maps on a phone. */
  function glide(now: number) {
    const a = trail[0], b = trail[trail.length - 1];
    trail = [];
    if (!a || !b || b.time <= a.time || now - b.time > 60 || reduced()) return;
    const x = (b.x - a.x) / (b.time - a.time), y = (b.y - a.y) / (b.time - a.time), mode = state.mode, speed = Math.hypot(x, y);
    if (speed < .15) return;
    // A hard flick must not spin the globe around.
    const reach = 320 * Math.min(1, 1.4 / speed);
    const r = canvas.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let begun: number | undefined, gone = 0;
    const step = (time: number) => {
      if (state.mode !== mode || suspended || destroyed) { stopZoom(); return; }
      const t = time - (begun ??= time), way = reach * (1 - Math.exp(-t / 320)), d = way - gone;
      gone = way;
      pan({ x: cx, y: cy }, { x: cx + x * d, y: cy + y * d });
      zoomFrame = t < 1300 ? requestAnimationFrame(step) : undefined;
      if (zoomFrame === undefined) paint();
    };
    zoomFrame = requestAnimationFrame(step);
  }
  function release(e: PointerEvent) {
    if (!touches.delete(e.pointerId) || !pinching) return false;
    spread = distance();
    if (!touches.size) {
      pinching = false; paint();
      if (e.type === 'pointerup' && state.view.scale >= threshold) enterStreets(true);
    }
    return true;
  }
  function cancel(e: PointerEvent) {
    release(e);
    if (pointer !== e.pointerId) return;
    pointer = grabbed = undefined; set({ dragging: false });
  }
  function up(e: PointerEvent) {
    if (release(e) || canStreets() || !state.dragging || pointer !== e.pointerId) return;
    const held = grabbed;
    pointer = grabbed = undefined;
    set({ dragging: false });
    if (held && moved) {
      const point = locate(e.clientX, e.clientY);
      options.onMove?.(held, point ?? held, true);
      return;
    }
    if (moved || Math.hypot(e.clientX - first.x, e.clientY - first.y) > 10) { if (moved) glide(e.timeStamp); return; }
    const target = picking ? undefined : targetAt(e.clientX, e.clientY);
    if (target?.kind === 'cluster') { changeZoom(1.8, undefined, undefined, target); return; }
    if (target) { options.onTarget?.(target); return; }
    const point = locate(e.clientX, e.clientY);
    if (e.pointerType !== 'touch' || picking) { if (point) options.onPoint?.(point); return; }
    clearTimeout(tapTimer);
    if (e.timeStamp - tapped.time < 300 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 40) {
      tapped.time = -1e4;
      const at = local(e.clientX, e.clientY);
      changeZoom(2, at);
      return;
    }
    tapped = { x: e.clientX, y: e.clientY, time: e.timeStamp };
    // A second tap may follow and mean zoom. An empty place answers only after that.
    if (point) tapTimer = setTimeout(() => { if (!destroyed) options.onPoint?.(point); }, 300);
  }
  // With two fingers on the map the page must hold still.
  const hold = (e: TouchEvent) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); };
  function wheel(e: WheelEvent) {
    if (canStreets() || options.wheel === false || (options.wheel === 'ctrl' && !e.ctrlKey) || !e.deltaY) return;
    e.preventDefault();
    const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 32;
    changeZoom(Math.exp(-Math.max(-120, Math.min(120, delta)) * (maxScale > 10 ? .0026 : .0012)), local(e.clientX, e.clientY));
  }
  function keydown(e: KeyboardEvent) {
    if (canStreets() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith('Arrow')) stopZoom();
    const step = (e.shiftKey ? 20 : 6) / state.view.scale;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') setView({ rotLat: state.view.rotLat + (e.key === 'ArrowUp' ? step : -step) });
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') setView({ rotLng: state.view.rotLng + (e.key === 'ArrowRight' ? step : -step) });
    else if (e.key === '+' || e.key === '=') changeZoom(1.2);
    else if (e.key === '-') changeZoom(1 / 1.2);
    else return;
    if (state.hover) { state.hover = undefined; emit(); }
    e.preventDefault();
  }
  const leave = () => { if (state.hover) { state.hover = undefined; emit(); } };
  if (interactive) {
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel); canvas.addEventListener('pointerleave', leave);
    if (page) canvas.addEventListener('touchmove', hold, { passive: false });
    canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('keydown', keydown);
  }
  // A dropped connection leaves the overview in place. Offer streets again once online.
  const online = () => { if (state.streetFailed) set({ streetFailed: false }); };
  addEventListener('online', online);
  const observer = new ResizeObserver(() => { const { width, height } = size(); globe?.resize(width, height); streets?.resize(); paint(); });
  observer.observe(host);
  queueMicrotask(() => set({}));

  return {
    canvas,
    get state(): ControllerState { return state; },
    get streets() { return streets; },
    frame: frameInfo,
    setView(view: Partial<GlobeView>) { stopZoom(); setView(view); },
    animateTo, zoomBy: (factor: number, focus?: { lat: number; lng: number }) => changeZoom(factor, undefined, undefined, focus),
    setMode(mode: Overview) { stopZoom(); if (state.mode === 'street') exitStreets(mode); else set({ mode }); },
    enterStreets: (at?: { lng: number; lat: number; zoom?: number }) => { suspended = false; return enterStreets(false, at); },
    exitStreets,
    retryStreets(at?: { lng: number; lat: number; zoom?: number }) { state.streetFailed = false; return enterStreets(false, at); },
    setPicking(value: boolean) { picking = value; if (value && state.mode === 'street') set({ mode: 'map' }); else set({}); },
    /** Release renderers while another view, for example a list, covers the map. */
    setSuspended(value: boolean) { suspended = value; set({}); },
    setMaxScale(value: number) { maxScale = value; },
    setLabel(value: string) { canvas.setAttribute('aria-label', value); },
    invalidate() { arrange(); paint(); },
    zoomLimits: () => ({ min: minScale, max: maxScale }),
    destroy() {
      if (destroyed) return;
      destroyed = true; stopZoom(); clearTimeout(tapTimer);
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect(); removeEventListener('online', online);
      globe?.dispose(); streets?.dispose();
      globeHost.remove(); canvas.remove(); streetHost.remove();
    },
  };
}
export type MapController = ReturnType<typeof createMapController>;
