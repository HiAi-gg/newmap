import { geoEquirectangular, geoPath } from "d3";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import portugal from "./data/portugal.json";
import world from "./data/countries-110m.json";
import { validate, type MapSpec } from "./spec";
export * from "./spec";
export * from "./layers";
export * from "./catalog";
import { geoInterpolate } from "d3";
const land = feature(
  world as unknown as Topology,
  world.objects.countries as unknown as GeometryCollection,
);
export function mount(
  host: HTMLElement,
  initial: MapSpec,
  onSelect?: (markerId: string) => void,
) {
  const canvas = document.createElement("canvas"),
    list = document.createElement("ol");
  canvas.style.width = "100%";
  const ctx = canvas.getContext("2d")!;
  let spec = validate(initial);
  const legend = document.createElement("div");
  let hits: { x: number; y: number; id: string }[] = [],
    phase = 0,
    frame = 0;
  let selected = "";
  function select(id: string, notify = true) {
    selected = id;
    Array.from(list.querySelectorAll("button")).forEach((el, i) =>
      el.setAttribute("aria-pressed", String(spec.markers[i].id === id)),
    );
    draw(false);
    if (notify) onSelect?.(id);
  }
  canvas.onclick = (e) => {
    const hit = hits.find(
      (p) => Math.hypot(p.x - e.offsetX, p.y - e.offsetY) < 15,
    );
    if (hit) select(hit.id);
  };
  function draw(refresh = true) {
    const w = Math.max(host.clientWidth, 240),
      h = host.closest(".embed")
        ? Math.max(180, window.innerHeight - 118)
        : Math.max(280, Math.min(w * 0.55, 540));
    canvas.width = w * 2;
    canvas.height = h * 2;
    canvas.style.height = h + "px";
    ctx.scale(2, 2);
    const dark = spec.style === "night",
      accent = spec.accent ?? (dark ? "#39d8b6" : "#065564");
    ctx.fillStyle = dark ? "#0c1827" : "#e2f1f8";
    ctx.fillRect(0, 0, w, h);
    const areaIds=Object.keys(spec.values??{});
    const districts=areaIds.some(k=>k.startsWith("PT-"));
    const islands=areaIds.includes("PT-20") || areaIds.includes("PT-30");
    const regions=districts ? Object.entries(portugal).filter(([id])=>islands || +id.slice(3)<20) : [];
    const coords = [
      ...regions.flatMap(([,area])=>area.rings.flat()) as [number,number][],
      ...spec.markers.map((m) => m.coordinates),
      ...(spec.lines ?? []).flat(),
      ...(spec.polygons ?? []).flat(2),
    ];
    const projection = fitMarkers(
      (areaIds.length && !districts) || !coords.length
        ? [
            [-180, -90],
            [180, 90],
          ]
        : coords,
      w,
      h,
    );
    // At city scale the coarse atlas coastline is misleading. Use a schematic grid.
    const local = projection.scale() > 15000;
    if (local) {
      ctx.fillStyle = dark ? "#122537" : "#edf5f2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = dark ? "#294357" : "#d7e5df";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < w; x += 32) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y < h; y += 32) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }
    const path = geoPath(projection, ctx);
    const known = new Set(districts ? Object.keys(portugal) : land.features.map((f) => String(f.id)));
    const vals = areaIds.filter(id=>known.has(id)).map(id=>spec.values![id]),
      min = Math.min(...vals),
      max = Math.max(...vals);

    for (const f of local ? [] : land.features) {
      ctx.beginPath();
      path(f);
      const value = spec.values?.[String(f.id)];
      ctx.fillStyle =
        value === undefined
          ? dark
            ? "#30445b"
            : "#fcf8ed"
          : "hsl(174 58% " +
            (76 - (48 * (value - min)) / (max - min || 1)) +
            "%)";
      ctx.fill();
      ctx.strokeStyle = dark ? "#576d85" : "#a3b6ae";
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    for(const [code,region] of regions) {
      ctx.beginPath();
      for(const ring of region.rings) {
        ring.forEach((point,i)=>{
          const [x,y]=projection(point as [number,number])!;
          if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        });
        ctx.closePath();
      }
      const value=spec.values?.[code];
      ctx.fillStyle=value===undefined?'#ccd4d3':'hsl(174 58% '+(80-52*(value-min)/(max-min||1))+'%)';
      ctx.fill("evenodd");
      ctx.strokeStyle=dark?'#112936':'#fff';
      ctx.stroke();
    }
    const missing = Object.keys(spec.values ?? {}).filter(
      (id) => !known.has(id),
    );
    legend.textContent = vals.length
      ? "Min " +
        min +
        " · Max " +
        max +
        (missing.length ? " · Unknown: " + missing.join(", ") : "")
      : "";
    if (!vals.length && missing.length) legend.textContent="Unknown: "+missing.join(", ");
    if (districts) legend.textContent+=" · "+regions.map(([id,r])=>r.name+" "+(spec.values?.[id]??"—")).join(" · ");
    if (local) legend.textContent = "Local overview · schematic";
    for (const rings of spec.polygons ?? []) {
      ctx.beginPath();
      for (const ring of rings) {
        ring.forEach((p, i) => {
          const [x, y] = projection(p)!;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
      ctx.fillStyle = accent + "44";
      ctx.fill("evenodd");
      ctx.strokeStyle = accent;
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    for (const points of spec.lines ?? []) {
      ctx.beginPath();
      path({ type: "LineString", coordinates: points });
      ctx.stroke();
    }
    if (spec.flight && spec.markers.length > 1) {
      const pts = spec.markers.map((m) => m.coordinates);
      ctx.beginPath();
      path({ type: "LineString", coordinates: pts });
      ctx.stroke();
      const progress = phase * (pts.length - 1),
        index = Math.min(pts.length - 2, Math.floor(progress));
      const [x, y] = projection(
        geoInterpolate(pts[index], pts[index + 1])(progress - index),
      )!;
      ctx.fillStyle = "#ff8635";
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    hits = [];
    if (refresh) list.replaceChildren();
    spec.markers.forEach((m, i) => {
      const [x, y] = projection(m.coordinates)!;
      hits.push({ x, y, id: m.id });
      if (selected === m.id) {
        ctx.strokeStyle = "#ff8731";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 17, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (spec.style === "heat") {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 36);
        g.addColorStop(0, "#ff4400bb");
        g.addColorStop(1, "#ffbe0000");
        ctx.fillStyle = g;
        ctx.fillRect(x - 36, y - 36, 72, 72);
      } else {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "white";
        ctx.textAlign = "center";
        ctx.font = "bold 12px sans-serif";
        ctx.fillText(String(i + 1), x, y + 4);
      }
      if (!refresh) return;
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.textContent = m.label;
      button.onclick = () => select(m.id);
      button.setAttribute("aria-pressed", String(m.id === selected));
      li.append(button);
      list.append(li);
    });
  }
  host.replaceChildren(canvas, legend, list);
  const observer = new ResizeObserver(() => draw(false));
  observer.observe(host);
  draw();
  return {
    select(id: string | null) {
      if (id !== null && !spec.markers.some((m) => m.id === id))
        throw Error("Unknown marker");
      select(id ?? "", false);
    },
    play() {
      if (
        frame ||
        !spec.flight ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      const start = performance.now() - phase * 6000;
      function tick(t: number) {
        phase = Math.max(0, Math.min(1, (t - start) / 6000));
        draw(false);
        frame = phase < 1 ? requestAnimationFrame(tick) : 0;
        if (!frame) phase = 0;
      }
      frame = requestAnimationFrame(tick);
    },
    pause() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    update(next: MapSpec) {
      spec = validate(next);
      selected = "";
      cancelAnimationFrame(frame);
      frame = 0;
      phase = 0;
      draw();
    },
    destroy() {
      cancelAnimationFrame(frame);
      legend.remove();
      observer.disconnect();
      canvas.remove();
      list.remove();
    },
  };
}

export function fitMarkers(coords: [number, number][], w: number, h: number) {
  const bounds = (axis: 0 | 1) => {
    const values = coords.map((c) => c[axis]);
    const min = Math.min(...values),
      max = Math.max(...values);
    return { center: (min + max) / 2, range: max - min };
  };
  const x = bounds(0),
    y = bounds(1);
  // For a route across the date line, put the seam on the opposite side.
  const shift = coords.map(([lon])=>lon<0?lon+360:lon);
  const wrapped = Math.max(...shift)-Math.min(...shift);
  let yaw = 0;
  if (wrapped < x.range && x.range < 360) {
    yaw = -(Math.min(...shift)+wrapped/2);
    x.center = 0;
    x.range = wrapped;
  }
  const scale = Math.min(
    x.range === 0 && y.range === 0 ? 4000 : 5000000,
    ((w - 72) * 180) / Math.PI / x.range,
    ((h - 72) * 180) / Math.PI / y.range,
  );
  return geoEquirectangular()
    .rotate([yaw,0])
    .scale(scale)
    .center([x.center, y.center])
    .translate([w / 2, h / 2]);
}

export type StreetProvider = {
  attribution: string;
  open(
    node: HTMLElement, data: MapSpec, selected: string | null,
    select: (id: string) => void, signal: AbortSignal,
  ): Promise<{ select(id: string | null): void; destroy(): void }>;
};

// Only host code may enable a street provider. Documents cannot specify endpoints.
export function mountWithStreets(host: HTMLElement, initial: MapSpec, onSelect?: (id: string) => void) {
  let data = validate(initial), selected: string | null = null;
  const overview = document.createElement("div");
  const street = document.createElement("div");
  const credit = document.createElement("small");
  host.replaceChildren(overview, street, credit);
  let request: AbortController | undefined;
  let active: Awaited<ReturnType<StreetProvider["open"]>> | undefined;
  let disposed = false;
  const map = mount(overview, data, id => change(id, true));
  function change(id: string | null, notify = false) {
    if (disposed || selected === id || (id !== null && !data.markers.some(m => m.id === id))) return;
    selected = id;
    map.select(id);
    active?.select(id);
    if (notify && id !== null) onSelect?.(id);
  }
  function world() {
    request?.abort();
    request = undefined;
    const previous = active;
    active = undefined;
    overview.hidden = false;
    street.replaceChildren();
    credit.textContent = "";
    previous?.destroy();
  }
  return {
    select: (id: string | null) => change(id),
    world,
    async streets(provider: StreetProvider, timeoutMs = 8000) {
      if (disposed || !provider.attribution.trim()) return false;
      world();
      const controller = request = new AbortController();
      const node = document.createElement("div");
      street.append(node);
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const stopped = new Promise<false>(resolve => controller.signal.addEventListener("abort", () => resolve(false), {once:true}));
        const ready = provider.open(node, structuredClone(data), selected, id => {
          if (!controller.signal.aborted) change(id, true);
        }, controller.signal).then(instance => {
          if (controller.signal.aborted) {
            instance.destroy();
            return false;
          }
          active = instance;
          credit.textContent = provider.attribution;
          active.select(selected);
          overview.hidden = true;
          return true;
        });
        const ok = await Promise.race([ready, stopped]);
        if (!ok && controller === request) world();
        return ok;
      } catch {
        if (controller === request) world();
        return false;
      } finally {
        clearTimeout(timer);
      }
    },
    update(next: MapSpec) {
      if (disposed) return;
      const clean = validate(next);
      world();
      data = clean;
      selected = null;
      map.update(data);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      world();
      map.destroy();
      overview.remove();
      street.remove();
      credit.remove();
    },
  };
}
export * from "./packs";

/** NewMap 1.1 unified engine. mount() above stays supported for existing hosts. */
export * from "./map";
