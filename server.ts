import { compose } from "./spec";
import { catalog, type City } from "./catalog";
const search = catalog(
  (await Bun.file(import.meta.dir + "/data/cities.json").json()) as City[],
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
    description: "Create a public link without storing markers",
    inputSchema: {
      type: "object",
      properties: {
        version: { const: 1 },
        markers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              label: { type: "string" },
              coordinates: {
                type: "array",
                items: { type: "number" },
                minItems: 2,
                maxItems: 2,
              },
            },
            required: ["id", "label", "coordinates"],
          },
        },
      },
      required: ["version", "markers"],
    },
  },
];
export async function api(req: Request, base: string) {
  const url = new URL(req.url);
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
    if (url.pathname === "/v2/compose") return json(compose(body, base));
    id = body.id ?? null;
    const reply = (result: unknown) => json({ jsonrpc: "2.0", id, result });
    if (body.method === "initialize")
      return reply({
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: { name: "newmap-preview", version: "0.1.0-alpha" },
      });
    if (body.method === "notifications/initialized")
      return new Response(null, { status: 202 });
    if (body.method === "tools/list") return reply({ tools });
    if (body.method === "tools/call") {
      const { name, arguments: a } = body.params;
      if (name === "compose_map" || name === "search_places")
        return reply({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                name === "compose_map"
                  ? compose(a, base)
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
  async function bundle(name: string) {
    const build = await Bun.build({
      entrypoints: [import.meta.dir + "/" + name + ".ts"],
      target: "browser",
      minify: true,
    });
    if (!build.success) throw new AggregateError(build.logs);
    return build.outputs[0].text();
  }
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
    "/*" + licenses.replaceAll("*/", "* /") + "*/\n" + (await bundle("viewer"));
  const page = (await Bun.file(import.meta.dir + "/index.html").text()).replace(
    "/*APP*/",
    () => ui.replaceAll(/<\/script/gi, "<\\/script"),
  );
  if (process.argv[2] === "export") {
    await Bun.write("dist/index.html", page);
    const cities = await Bun.file(import.meta.dir + "/data/cities.json").text();
    const offline = page.replace('<script type="module">', () =>
      '<script id="offline-cities" type="application/json">' +
      cities.replaceAll("<", "\\u003c") + '</script><script type="module">'
    ).replace("The offline demo searches Lisbon, Porto and Madrid. The server searches GeoNames.",
      "Search uses the bundled GeoNames city index offline.");
    if (!offline.includes('id="offline-cities"')) throw Error("Missing offline index");
    await Bun.write("dist/offline.html", offline);
    await Bun.write("dist/newmap.mjs", sdk);
    for (const [file,entry] of [["engine","engine"],["personal","engine/personal"]]) {
      await Bun.write("dist/"+file+".mjs", "/*"+licenses.replaceAll("*/","* /")+"*/\n"+await bundle(entry));
    }
    await Bun.write("dist/demo.html", Bun.file(import.meta.dir+"/examples/demo.html"));
  } else {
    const port = Number(process.env.NEWMAP_PORT ?? 48591);
    const base = "http://127.0.0.1:" + port + "/";
    Bun.serve({
      hostname: "127.0.0.1",
      port,
      maxRequestBodySize: 500000,
      fetch(req) {
        if (req.headers.get("host") !== new URL(base).host)
          return new Response(null, { status: 403 });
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
        return api(req, base);
      },
    });
    console.log(base);
  }
}
