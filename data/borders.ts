// Rebuilds countries-110m.json and countries-50m.json with borders as the United Nations shows them.
// Run from the project root: bun data/borders.ts. Needs the network once, for Natural Earth and mapshaper.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mesh } from 'topojson-client';

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/';
const dir = await mkdtemp(join(tmpdir(), 'newmap-borders-'));
type Row = { type: 'Feature'; id?: string; properties: Record<string, any>; geometry: any };
const load = async (name: string): Promise<Row[]> => {
  const response = await fetch(NE + name + '.geojson');
  if (!response.ok) throw Error(name + ' ' + response.status);
  return (await response.json()).features;
};
const save = (name: string, features: unknown[]) => Bun.write(join(dir, name), JSON.stringify({ type: 'FeatureCollection', features }));
const shape = async (...args: string[]) => {
  const run = Bun.spawn(['bunx', 'mapshaper@0.6.113', ...args], { cwd: dir, stderr: 'pipe' });
  if (await run.exited) throw Error(await new Response(run.stderr).text());
};
const disputed = await load('ne_50m_admin_0_breakaway_disputed_areas');
/** Land that one country holds and the United Nations counts as another's. */
const golan = disputed.find(f => f.properties.BRK_NAME === 'Golan Heights')!;
const SAHARA_NORTH = 27.6667;
const JOIN: Record<string, string> = { 'N. Cyprus': 'Cyprus', Somaliland: 'Somalia' };

for (const detail of ['110m', '50m']) {
  const rows: Row[] = [];
  for (const f of await load(`ne_${detail}_admin_0_countries`)) {
    const name = f.properties.NAME === 'North Macedonia' ? 'Macedonia' : f.properties.NAME as string;
    if (name === 'Tuvalu') continue;
    const parts: any[] = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const part of parts) {
      const xs = part[0].map((p: number[]) => p[0]), ys = part[0].map((p: number[]) => p[1]);
      const crimea = name === 'Russia' && Math.min(...xs) > 32 && Math.max(...xs) < 37 && Math.min(...ys) > 44 && Math.max(...ys) < 46.5;
      rows.push({ type: 'Feature', properties: { name: crimea ? 'Ukraine' : JOIN[name] ?? name }, geometry: { type: 'Polygon', coordinates: part } });
    }
  }
  const ids: Record<string, string> = {};
  for (const f of await load(`ne_${detail}_admin_0_countries`)) {
    const code = f.properties.ISO_N3_EH; if (code && code !== '-99' && f.properties.NAME !== 'Indian Ocean Ter.') ids[f.properties.NAME === 'North Macedonia' ? 'Macedonia' : f.properties.NAME] = code;
  }
  const take = (name: string) => rows.filter(r => r.properties.name === name);
  await save('rest.json', rows.filter(r => !['Morocco', 'Israel'].includes(r.properties.name)));
  await save('morocco.json', take('Morocco')); await save('israel.json', take('Israel'));
  await save('golan.json', [{ type: 'Feature', properties: { name: 'Syria' }, geometry: golan.geometry }]);
  await shape('morocco.json', '-clip', `bbox=-20,${SAHARA_NORTH},0,40`, '-o', 'north.json');
  await shape('morocco.json', '-clip', `bbox=-20,15,0,${SAHARA_NORTH}`, '-each', 'name="W. Sahara"', '-o', 'south.json');
  await shape('israel.json', '-erase', 'golan.json', '-o', 'west.json');
  await shape('-i', 'rest.json', 'north.json', 'south.json', 'west.json', 'golan.json', 'combine-files', '-merge-layers', 'force', '-snap', 'interval=0.0005',
    '-dissolve2', 'fields=name', '-rename-layers', 'countries', '-dissolve2', 'target=countries', '+', 'name=land', '-o', 'out.json', 'format=topojson', 'quantization=100000', 'target=countries,land');
  const world = JSON.parse(await Bun.file(join(dir, 'out.json')).text());
  const list = world.objects.countries.geometries as any[];
  for (const g of list) { g.properties = { name: g.properties.name }; const id = ids[g.properties.name]; if (id) g.id = id; else delete g.id; }
  world.objects.land.geometries.forEach((g: any) => delete g.properties);

  // Lines without a final agreement are dashed.
  const inside = (box: number[]) => (p: number[]) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];
  const KASHMIR = [73.6, 32.3, 80.4, 37], ALL = [-180, -90, 180, 90];
  const OPEN: [string, string, number[]][] = [
    ['Kosovo', 'Serbia', ALL], ['Morocco', 'W. Sahara', ALL], ['Israel', 'Palestine', ALL], ['Sudan', 'S. Sudan', [27.7, 9.2, 29.1, 10.3]],
    ['India', 'Pakistan', KASHMIR], ['India', 'China', KASHMIR], ['Siachen Glacier', 'India', ALL], ['Siachen Glacier', 'Pakistan', ALL], ['Siachen Glacier', 'China', ALL],
  ];
  const lines: number[][][] = [];
  for (const [a, b, box] of OPEN) {
    const shared = mesh(world, world.objects.countries, (x: any, y: any) => x !== y && [x, y].every((g: any) => [a, b].includes(g.properties.name))) as any;
    for (const line of shared.coordinates as number[][][]) {
      let run: number[][] = [];
      for (const p of [...line, null]) { if (p && inside(box)(p)) run.push(p.map(v => +v.toFixed(4))); else { if (run.length > 1) lines.push(run); run = []; } }
    }
  }
  // Plain coordinates: an extra member that readers of the world-atlas format ignore.
  world.disputed = { type: 'MultiLineString', coordinates: lines };
  await Bun.write(`data/countries-${detail}.json`, JSON.stringify(world));
  console.log(detail, list.length, 'countries', lines.length, 'open lines');
}
