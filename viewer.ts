import events from "./examples/events.json";
import day from "./examples/day.json";
import countries from "./examples/areas.json";
import regionTable from "./examples/portugal.csv" with { type: "text" };
import {
  createMap,
  maplibreFrom,
  openFreeMap,
  unpackLink,
  placeContext,
  catalog,
  searchPack,
  coordinateQuery,
  parseData,
  compose,
  decode,
  validate,
  search,
  distanceKm,
  type MapSpec,
} from "./standalone";
if (window.self !== window.top) document.documentElement.classList.add("embed");
const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const demo: MapSpec = {
  version: 1,
  markers: ["Lisbon", "Porto", "Madrid"].flatMap(search),
  flight: true,
};
let current = demo,
  app: ReturnType<typeof createMap> | undefined,
  epoch = 0;
const online = location.protocol.startsWith("http");
const remote = (name: string) => () => fetch("data/" + name + ".json").then((r) => { if (!r.ok) throw Error(); return r.json(); });
function show(data: unknown) {
  get("results").replaceChildren();
  const spec = validate(data);
  ++epoch;
  ++queryId;
  get("code").hidden=true;
  get("snippet").textContent="";
  current = spec;
  if (app) app.update(spec, { refit: true });
  else
    app = createMap(get("map"), {
      document: spec,
      ...(online ? { detail: remote("countries-50m"), context: remote("context-cities"), streets: openFreeMap(maplibreFrom("vendor")) } : {}),
      confirmStreets: () => confirm("Load street tiles from OpenFreeMap? That service will see your IP address and the area you view."),
      onSelect(id) { get("status").textContent = current.markers.find((m) => m.id === id)?.label ?? ""; },
    });
  const link = get<HTMLAnchorElement>("link");
  link.hidden = true;
  get("embed").hidden = true;
  get<HTMLSelectElement>("style").value = spec.style ?? "light";
  get<HTMLAnchorElement>("save").href =
    "data:application/json," + encodeURIComponent(JSON.stringify(spec));
  if (location.protocol.startsWith("http")) {
    const out = compose(spec, location.origin + location.pathname);
    if (out.url) {
      link.href = out.url;
      link.hidden = false;
      get("embed").hidden = false;
    }
  }
  get("play").hidden = get("pause").hidden = !spec.flight && !spec.routes;
  get("status").textContent = spec.flight
    ? Math.round(distanceKm(spec.markers.map((m) => m.coordinates))) +
      " km · great circle"
    : "";
}
async function load() {
  const seq = ++epoch;
  try {
    if (location.hash.startsWith("#src=")) {
      const source = new URL(decodeURIComponent(location.hash.slice(5)));
      if (source.protocol !== "https:" || source.username || source.password)
        throw Error();
      if (
        !confirm(
          "Load public data directly from " +
            source.origin +
            "? This reveals your IP to that site.",
        )
      )
        return;
      const response = await fetch(source, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok || !response.body) throw Error();
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let bytes = 0,
        text = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 2000000) {
          await reader.cancel();
          throw Error();
        }
        text += decoder.decode(value, { stream: true });
      }
      if (epoch === seq) show(parseData(text + decoder.decode()));
    } else if (location.hash.startsWith("#z=")) {
      const spec = await unpackLink(location.hash);
      if (epoch === seq) show(spec);
    } else show(location.hash ? decode(location.hash) : demo);
  } catch {
    if (epoch === seq) {
      app?.destroy();
      app = undefined;
      get("status").textContent =
        "Cannot open this map. Check data and origin permissions.";
    }
  }
}
get("style").onchange = () =>
  show({ ...current, style: get<HTMLSelectElement>("style").value });
get("file").onchange = async () => {
  const file = get<HTMLInputElement>("file").files?.[0];
  if (!file) return;
  try {
    const seq=++epoch;
    if (file.size > 2000000) throw Error();
    const text=await file.text();
    if(epoch===seq) show(parseData(text));
  } catch {
    get("status").textContent =
      "Invalid data. Use NewMap JSON, GeoJSON or CSV with lon,lat,label.";
  }
};
get("embed").onclick = () =>
  prompt(
    "Copy iframe",
    compose(current, location.origin + location.pathname).iframe,
  );
get("play").onclick = () => app?.play();
get("pause").onclick = () => app?.pause();
const example = get<HTMLSelectElement>("example");
example.onchange = () => {
  const demos:Record<string,unknown> = {flight:demo,events,day,countries,regions:parseData(regionTable)};
  if (Object.hasOwn(demos,example.value)) show(demos[example.value]);
  example.value="";
};
function snippet(title:string, text:string) {
  const details=get<HTMLDetailsElement>("code");
  get("code-title").textContent=title;
  get("snippet").textContent=text;
  details.hidden=false;
  details.open=true;
  get("code-title").focus();
}
get("sdk").onclick=()=>snippet("Use the current map with newmap.mjs",
  'import { mount } from "./newmap.mjs"\nconst map = mount(document.querySelector("#map"), '+
  JSON.stringify(current,null,2).replaceAll("<","\\u003c")+')');
get("mcp").onclick=()=>snippet("Connect a Streamable HTTP client",
  (location.protocol==="file:" ? "Start bun server.ts and use http://127.0.0.1:48591/mcp" : location.origin + (location.pathname === "/studio.html" ? "/map-api/mcp" : "/mcp"))+
  '\n\nCall search_cities, then compose_map. Only send public data.\n'+
  JSON.stringify({name:"compose_map",arguments:demo},null,2));
const bundled = document.getElementById("offline-cities");
const localSearch = bundled ? catalog(...(JSON.parse(bundled.textContent!) as Parameters<typeof catalog>)) : undefined;
let queryId = 0;
let custom: ReturnType<typeof searchPack> | undefined;
const picker = get<HTMLInputElement>("pack");
get("clear-pack").onclick = () => {
  ++queryId;
  custom = undefined;
  picker.value = "";
  get("results").replaceChildren();
  get("status").textContent = "City search";
};
picker.onchange = async () => {
  const request = ++queryId;
  const file = picker.files?.[0];
  if (!file) return;
  try {
    if (file.size > 12000000) throw Error();
    const raw = JSON.parse(await file.text());
    if (request !== queryId) return;
    custom = searchPack(raw);
    get("results").replaceChildren();
    get("status").textContent = "Local search · " + raw.length + " places";
  } catch {
    if (request === queryId) get("status").textContent = "Invalid pack. Previous search unchanged.";
  }
};
get("find").onsubmit = async (e) => {
  e.preventDefault();
  const request = ++queryId;
  const q = get<HTMLInputElement>("q").value;
  const results = get("results");
  results.replaceChildren();
  try {
    const pin = coordinateQuery(q);
    const rows = pin ? [pin] : custom ? custom(q) :
      localSearch ? localSearch(q) : location.protocol === "file:"
        ? search(q)
        : await fetch("/v2/places?q=" + encodeURIComponent(q), {
            cache: "no-store",
          }).then((r) => r.json());
    if (request !== queryId) return;
    if (!rows.length) results.textContent = "No matching place";
    for (const place of rows) {
      const b = document.createElement("button");
      b.textContent = [place.label, placeContext(place)].filter(Boolean).join(", ");
      b.onclick = () => {
        show({
          ...current,
          markers: [...current.markers.filter((m) => m.id !== place.id), place],
          flight: current.flight ?? false,
        });
        results.replaceChildren();
      };
      results.append(b);
    }
  } catch {
    if (request === queryId) results.textContent = "Search unavailable";
  }
};
addEventListener("hashchange", load);
void load();
