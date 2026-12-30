import type { GlobeView } from '../engine/personal';
import { anchoredZoom, type Overview, type ScreenAnchor } from '../map/viewport';

const wrap = (n: number) => ((n + 180) % 360 + 360) % 360 - 180;
export interface CameraOptions { view: GlobeView; mode: Overview; min?: number; max?: number; still?: () => boolean; changed: () => void }

/** Touch camera without a screen: the host reports fingers and asks for the next step on every frame. */
export function createCamera(options: CameraOptions) {
  const min = options.min ?? .75, max = options.max ?? 30000;
  let view = { ...options.view }, mode = options.mode, size = { width: 0, height: 0 }, touching = false;
  let motion: ((time: number) => boolean) | undefined, begun: number | undefined;
  let trail: { x: number; y: number; time: number }[] = [];
  const at = (x: number, y: number): ScreenAnchor => ({ x, y, ...size });
  function set(patch: Partial<GlobeView>) {
    view = { ...view, ...patch };
    view.rotLng = wrap(view.rotLng); view.rotLat = Math.max(-89, Math.min(89, view.rotLat)); view.scale = Math.max(min, Math.min(max, view.scale));
    options.changed();
  }
  function shift(from: ScreenAnchor, to: ScreenAnchor) {
    const next = anchoredZoom(view, view.scale, from, to, mode);
    // Pulling the empty space beside the globe still turns it.
    if (next.rotLng === view.rotLng && next.rotLat === view.rotLat) { const k = .3 / view.scale; next.rotLng -= (to.x - from.x) * k; next.rotLat += (to.y - from.y) * k; }
    set(next);
  }
  const run = (step: (elapsed: number) => boolean) => { begun = undefined; motion = time => step(time - (begun ??= time)); options.changed(); };
  return {
    get view() { return view; }, get mode() { return mode; }, get moving() { return touching || !!motion; }, get size() { return size; },
    limits: { min, max }, set,
    resize(width: number, height: number) { size = { width, height }; },
    setMode(next: Overview) { mode = next; motion = undefined; options.changed(); },
    grab() { motion = undefined; touching = true; trail = []; },
    drag(x0: number, y0: number, x: number, y: number, time: number) {
      trail.push({ x, y, time }); if (trail.length > 6) trail.shift();
      shift(at(x0, y0), at(x, y));
    },
    pinch(factor: number, x0: number, y0: number, x: number, y: number) {
      trail = [];
      set(anchoredZoom(view, Math.max(min, Math.min(max, view.scale * factor)), at(x0, y0), at(x, y), mode));
    },
    /** Fingers left the screen. A quick drag glides on and slows down. */
    release(time: number) {
      touching = false;
      const a = trail[0], b = trail[trail.length - 1];
      trail = [];
      const speed = a && b && b.time > a.time && time - b.time < 60 ? { x: (b.x - a.x) / (b.time - a.time), y: (b.y - a.y) / (b.time - a.time) } : undefined;
      if (!speed || Math.hypot(speed.x, speed.y) < .15 || options.still?.()) { options.changed(); return; }
      // A hard flick must not spin the globe around.
      const calm = Math.min(1, 1.4 / Math.hypot(speed.x, speed.y));
      let last = 0;
      const cx = size.width / 2, cy = size.height / 2;
      run(t => {
        const way = (ms: number) => 320 * calm * (1 - Math.exp(-ms / 320)), d = way(t) - way(last);
        last = t;
        shift(at(cx, cy), at(cx + speed.x * d, cy + speed.y * d));
        return t < 1300;
      });
    },
    animateTo(goal: { lng: number; lat: number; scale?: number }, duration = 600) {
      const from = { ...view }, turn = wrap(goal.lng - from.rotLng), scale = Math.max(min, Math.min(max, goal.scale ?? from.scale));
      if (duration <= 0 || options.still?.()) { motion = undefined; set({ rotLng: goal.lng, rotLat: goal.lat, scale }); return; }
      run(t => {
        const f = Math.min(1, t / duration), ease = 1 - (1 - f) ** 3;
        set({ rotLng: from.rotLng + turn * ease, rotLat: from.rotLat + (goal.lat - from.rotLat) * ease, scale: from.scale * (scale / from.scale) ** ease });
        return f < 1;
      });
    },
    /** Zoom that keeps one screen point in place, for a double tap. */
    zoomAt(factor: number, x = size.width / 2, y = size.height / 2, duration = 260) {
      const from = view.scale, to = Math.max(min, Math.min(max, from * factor));
      if (options.still?.()) duration = 0;
      run(t => {
        const f = duration ? Math.min(1, t / duration) : 1;
        set(anchoredZoom(view, from * (to / from) ** (1 - (1 - f) ** 3), at(x, y), at(x, y), mode));
        return f < 1;
      });
    },
    stop() { motion = undefined; },
    /** Advance a running move. Call once per frame while moving is true. */
    tick(time: number) { const step = motion; if (step && !step(time) && motion === step) { motion = undefined; options.changed(); } },
  };
}
export type NativeCamera = ReturnType<typeof createCamera>;
