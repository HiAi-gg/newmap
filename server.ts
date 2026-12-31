import { archive, read, readOnly, readTools, routes } from "./service";
import { ICONS, TRAVEL } from "./map/icons";
import brandWord from "./brand/word.json";
import metadata from "./package.json";
import { compose, packLink } from "./spec";
import { catalog, type Aliases, type City, type Regions } from "./catalog";
/** Links over 4,000 characters are returned as packedUrl, readable by NewMap 1.1 and later. */
async function composeMap(data: unknown, base: string) {
  const result = compose(data, base);
  const packedUrl = result.url ? undefined : await packLink(result.spec, base);
  return packedUrl ? { ...result, packedUrl } : result;
}
const string = { type: "string" }, pair = { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 };
const icons = Object.keys(ICONS);
const search = catalog(
  (await Bun.file(import.meta.dir + "/data/cities.json").json()) as City[],
  (await Bun.file(import.meta.dir + "/data/admin1.json").json()) as Regions,
  (await Bun.file(import.meta.dir + "/data/aliases.json").json()) as Aliases,
);
const tools = [
  {
    name: "search_places",
    description: "Search GeoNames cities",
    inputSchema: {
      type: "object",
      properties: { q: { type: "string" }, country: { type: "string" } },
      required: ["q"],
    },
  },
  {
    name: "compose_map",
    description: "Create a public interactive map link and iframe. Nothing is stored. Coordinates are [longitude, latitude].",
    inputSchema: {
      type: "object",
      properties: {
        version: { type: "integer", const: 1 },
        flight: { type: "boolean" },
        style: { type: "string", enum: ["light", "night", "heat"] },
        title: string, description: string,
        routes: { type: "array", description: "Ordered stops. Road modes need a saved path, otherwise they are drawn as a schematic.", items: { type: "object", required: ["id", "stops", "mode"], properties: {
          id: string, stops: { type: "array", items: string }, mode: { type: "string", enum: ["flight", "line", "walk", "bike", "drive"] },
          label: string, color: string, path: { type: "array", items: pair }, km: { type: "number" }, minutes: { type: "number" }, attribution: string,
          icon: { type: "string", description: "What moves along the route: " + Object.keys(TRAVEL).join(", ") + ", or a PNG or WebP data URL up to 20,000 characters. The mode decides without it." } } } },
        layers: { type: "array", items: { type: "object", required: ["id", "name"], properties: { id: string, name: string, visible: { type: "boolean" } } } },
        projection: { type: "string", enum: ["equalEarth", "mercator"], description: "Flat map drawing. equalEarth keeps true areas and is the default. mercator keeps angles." },
        view: { type: "object", required: ["projection", "center", "zoom"], properties: { projection: { type: "string", enum: ["flat", "globe"] }, center: pair, zoom: { type: "number" } } },
        labels: { type: "boolean" }, cluster: { type: "boolean" }, clusterFrom: { type: "integer", minimum: 2, maximum: 1000, description: "Merge crowded markers once more than this many are in view" }, basemap: { type: "string", enum: ["atlas", "streets"] },
        values: { type: "object", additionalProperties: { type: "number" } },
        markers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              coordinates: pair,
              description: string, date: string, url: { type: "string", description: "Public https page" },
              color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, icon: { type: "string", enum: icons },
              layer: { type: "string", description: "Id from layers" },
              text: { type: "string", maxLength: 16, description: "Short text inside the pin, for example a price" },
              weight: { type: "number", minimum: 0, description: "Strength on a heat map. The largest value is the hottest." },
            },
            required: ["id", "label", "coordinates"],
          },
        },
      },
      required: ["version", "markers"],
    },
  },
];
tools.push({...tools[0],name:"search_cities"});
const availableTools = [...tools.map(t=>({...t,annotations:readOnly})),...readTools];
const emptyArchive = archive([]);
export async function api(req: Request, base: string, records=emptyArchive) {
  const url = new URL(req.url);
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (req.method === "GET" && Object.hasOwn(routes,url.pathname)) {
    try { return json(read(routes[url.pathname],Object.fromEntries(url.searchParams),base)); }
    catch { return json({error:"Invalid view"},400); }
  }
  if (req.method === "GET" && url.pathname.startsWith("/v1/maps/")) {
    const record = records.get(url.pathname.slice("/v1/maps/".length));
    return record ? json(record) : json({error:"Unknown map"},404);
  }
  if (req.method === "GET" && url.pathname === "/v2/places")
    return json(
      search(
        url.searchParams.get("q") ?? "",
        url.searchParams.get("country") ?? "",
      ),
    );
  if (req.method !== "POST" || !["/mcp", "/v2/compose"].includes(url.pathname))
    return json({ error: "Not found" }, 404);
  let id: string | number | null = null;
  try {
    const body = await req.json();
    if (url.pathname === "/v2/compose") return json(await composeMap(body, base));
    id = body.id ?? null;
    const reply = (result: unknown) => json({ jsonrpc: "2.0", id, result });
    if (body.method === "initialize")
      return reply({
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "newmap", version: metadata.version },
      });
    if (body.method === "notifications/initialized")
      return new Response(null, { status: 202 });
    if (body.method === "tools/list") return reply({ tools: availableTools });
    if (body.method === "tools/call") {
      const { name, arguments: a } = body.params;
      if (readTools.some(t=>t.name===name))
        return reply({content:[{type:"text",text:JSON.stringify(read(name,a??{},base))}]});
      if (name === "compose_map" || name === "search_places" || name === "search_cities")
        return reply({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                name === "compose_map"
                  ? await composeMap(a, base)
                  : search(a.q, a.country),
              ),
            },
          ],
        });
    }
    return json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: "Unknown operation" },
    });
  } catch {
    return url.pathname === "/mcp"
      ? json({
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Invalid input" },
        })
      : json({ error: "Invalid map" }, 400);
  }
}
if (import.meta.main) {
  async function bundle(name: string, external: string[] = []) {
    const build = await Bun.build({
      external,
      entrypoints: [import.meta.dir + "/" + name + ".ts"],
      target: "browser",
      minify: true,
    });
    if (!build.success) throw new AggregateError(build.logs);
    return build.outputs[0].text();
  }
  // Optional files next to the page. Everything still works when they are missing.
  const modules = import.meta.dir + "/node_modules/";
  const assets: Record<string, string> = {
    "data/countries-50m.json": import.meta.dir + "/data/countries-50m.json",
    "data/context-cities.json": import.meta.dir + "/data/context-cities.json",
    "data/context-towns.json": import.meta.dir + "/data/context-towns.json",
    "data/examples.json": import.meta.dir + "/studio/thumbs.json",
    "vendor/maplibre-gl.js": modules + "maplibre-gl/dist/maplibre-gl.js",
    "vendor/maplibre-gl.css": modules + "maplibre-gl/dist/maplibre-gl.css",
    "vendor/maplibre-gl.LICENSE.txt": modules + "maplibre-gl/LICENSE.txt",
    "vendor/three.module.min.js": modules + "three/build/three.module.min.js",
    "vendor/three.LICENSE.txt": modules + "three/LICENSE",
  };
  const licenses =
    (await Bun.file(import.meta.dir + "/LICENSE").text()) +
    "\n" +
    (await Bun.file(import.meta.dir + "/NOTICE").text());
  const sdk =
    "/*" +
    licenses.replaceAll("*/", "* /") +
    "*/\n" +
    (await bundle("standalone"));
  const ui =
    "/*" + licenses.replaceAll("*/", "* /") + "*/\n" + (await bundle("studio/app"));
  // One mark for every page, embedded so that a single saved file keeps its icon.
  const mark = (await Bun.file(import.meta.dir + "/brand/newmap.svg").text()).trim();
  const word = brandWord, letters = `<svg class="word" viewBox="0 -${word.cap + 2} ${word.width} ${word.cap + 26}" fill="currentColor" aria-hidden="true"><path d="${word.path}"/></svg>`;
  const favicon = '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(mark) + '">';
  const page = (await Bun.file(import.meta.dir + "/studio/index.html").text())
    .replace("<!--ICON-->", () => favicon).replace("<!--WORD-->", () => letters).replace("<!--MARK-->", () => mark.replace(' role="img" aria-label="NewMap"', ' aria-hidden="true"'))
    .replace("/*CSS*/", await Bun.file(import.meta.dir + "/studio/studio.css").text())
    .replace("/*APP*/", () => ui.replaceAll(/<\/script/gi, "<\\/script"));
  const learn = (await Bun.file(import.meta.dir + "/learn/index.html").text())
    .replace("<!--ICON-->", () => favicon).replace("<!--MARK-->", () => mark.replace(' role="img" aria-label="NewMap"', ' aria-hidden="true"')).replace("<!--WORD-->", () => letters)
    .replace("/*CSS*/", await Bun.file(import.meta.dir + "/learn/learn.css").text())
    .replace("/*APP*/", "/*" + licenses.replaceAll("*/", "* /").replaceAll("<", "&lt;") + "*/\n" + (await bundle("learn/app")).replaceAll(/<\/script/gi, "<\\/script").replaceAll("$", "$$$$"));
  const embedScript = (await bundle("embed")).replaceAll(/<\/script/gi,"<\\/script");
  const embedded = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>NewMap</title>
<style>body{margin:0;font:14px system-ui}main{height:100dvh;overflow:hidden}output,footer{position:absolute;background:#fff;color:#123;padding:4px}output{top:0}footer{bottom:0;right:0;font-size:11px}</style>
<main><svg></svg></main><output></output><footer>NewMap · Natural Earth</footer><script type="module">/*${licenses.replaceAll("*/","* /").replaceAll("<","&lt;")}*/\n${embedScript}</script></html>`;
  if (process.argv[2] === "export") {
    await Bun.write("dist/embed.html",embedded);
    await Bun.write("dist/index.html", page);
    await Bun.write("dist/learn.html", learn);
    const [cities, admin1, aliases] = await Promise.all(["cities", "admin1", "aliases"].map((n) => Bun.file(import.meta.dir + "/data/" + n + ".json").text()));
    const offline = page.replace('<script type="module">', () =>
      '<script id="offline-cities" type="application/json">' +
      `[${cities},${admin1},${aliases}]`.replaceAll("<", "\\u003c") + '</script><script type="module">'
    );
    if (!offline.includes('id="offline-cities"')) throw Error("Missing offline index");
    await Bun.write("dist/offline.html", offline);
    await Bun.write("dist/newmap.mjs", sdk);
    for (const [file,entry] of [["map","map"],["core","core"],["engine","engine"],["personal","engine/personal"],["native","native"],["react-native","react-native"]]) {
      await Bun.write("dist/"+file+".mjs", "/*"+licenses.replaceAll("*/","* /")+"*/\n"+await bundle(entry, ["react","react-native","@shopify/react-native-skia"]));
    }
    for (const [name, path] of Object.entries(assets)) await Bun.write("dist/" + name, Bun.file(path));
    await Bun.write("dist/unified.html", Bun.file(import.meta.dir + "/examples/unified.html"));
    await Bun.write("dist/demo.html", Bun.file(import.meta.dir+"/examples/demo.html"));
  } else {
    const port = Number(process.env.NEWMAP_PORT ?? 48591);
    const base = "http://127.0.0.1:" + port + "/";
    const file=process.env.NEWMAP_PUBLIC_EXPORTS;
    const records=file?archive(await Bun.file(file).json()):emptyArchive;
    const mapSdk = "/*" + licenses.replaceAll("*/", "* /") + "*/\n" + (await bundle("map"));
    Bun.serve({
      hostname: "127.0.0.1",
      port,
      maxRequestBodySize: 500000,
      fetch(req) {
        if (req.headers.get("host") !== new URL(base).host)
          return new Response(null, { status: 403 });
        const name = new URL(req.url).pathname.slice(1);
        if (req.method === "GET" && Object.hasOwn(assets, name)) return new Response(Bun.file(assets[name]));
        if (req.method === "GET" && name === "map.mjs") return new Response(mapSdk, { headers: { "Content-Type": "text/javascript;charset=utf-8" } });
        if (req.method === "GET" && name === "unified.html") return new Response(Bun.file(import.meta.dir + "/examples/unified.html"));
        if (new URL(req.url).pathname === "/embed" && req.method==="GET")
          return new Response(embedded,{headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"}});
        if (name === "learn.html" && req.method === "GET")
          return new Response(learn, { headers: { "Content-Type": "text/html;charset=utf-8" } });
        if (new URL(req.url).pathname === "/")
          return new Response(page, {
            headers: { "Content-Type": "text/html;charset=utf-8" },
          });
        if (
          req.headers.has("origin") &&
          req.headers.get("origin") !== new URL(base).origin
        )
          return new Response(null, { status: 403 });
        if (new URL(req.url).pathname === "/mcp" && req.method === "GET")
          return new Response(null, { status: 405 });
        return api(req, base,records);
      },
    });
    console.log(base);
  }
}
