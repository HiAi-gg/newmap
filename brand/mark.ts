/**
 * The NewMap mark: half of the Equal Earth map, with two meridians and the route between them forming an N.
 * Run "bun brand/mark.ts" to write the files in this folder. They are the only source for every logo and icon.
 */
import { geoEqualEarth } from 'd3-geo';
import word from './word.json';
type P = [number, number];
const raw = geoEqualEarth().scale(1).translate([0, 0]).precision(0);
const at = (lng: number, lat: number): P => { const [x, y] = raw([lng, lat])!; return [x, y]; };
const steps = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n);
const edge = (lng: number, from: number, to: number, n = 10): P[] => steps(from, to, n).map(lat => at(lng, lat));
const SIDE = 92, OUT = 60, IN = 29, TOP = 58, CUT = 6;
const body = [...edge(SIDE, 90, -90, 18), ...edge(-SIDE, -90, 90, 18)];
const letter = [
  ...edge(-OUT, -TOP, TOP), at(-IN, TOP),                 // left stem, up its outer side
  at(IN, CUT - TOP + 26), ...edge(IN, CUT - TOP + 26, TOP), // route down to the right stem, then up
  ...edge(OUT, TOP, -TOP), at(IN, -TOP),
  at(-IN, TOP - CUT - 26), ...edge(-IN, TOP - CUT - 26, -TOP),
];
const all = body.flat().map(Math.abs), half = Math.max(...all);
/** One even-odd path, centred in a square with the given size and margin. */
export function mark(size: number, margin: number, part: 'both' | 'body' | 'letter' = 'both') {
  const k = (size / 2 - margin) / half, f = (n: number) => String(Number((size / 2 + n * k).toFixed(2)));
  const draw = (list: P[]) => 'M' + list.map(([x, y]) => f(x) + ' ' + f(y)).join('L') + 'z';
  return part === 'both' ? draw(body) + draw(letter) : draw(part === 'body' ? body : letter);
}
export const COLOR = { ink: '#0d7391', paper: '#ffffff' };
if (import.meta.main) {
  const svg = (size: number, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="NewMap">${inner}</svg>\n`;
  const two = (margin: number, body: string, letter: string) => `<path fill="${body}" d="${mark(64, margin, 'body')}"/><path fill="${letter}" d="${mark(64, margin, 'letter')}"/>`;
  const here = import.meta.dir + '/';
  // The mark carries its own white letter, so it reads on light and dark pages and browser tabs.
  await Bun.write(here + 'newmap.svg', svg(64, two(2, COLOR.ink, COLOR.paper)));
  // Full-bleed tile for home screens. The mark stays inside the safe circle.
  await Bun.write(here + 'tile.svg', svg(64, `<path fill="${COLOR.ink}" d="M0 0h64v64H0z"/>` + two(11, COLOR.paper, COLOR.ink)));
  await Bun.write(here + 'mono.svg', svg(64, `<path fill-rule="evenodd" d="${mark(64, 2)}"/>`));
  // Mark and name on one line.
  const k = 27 / word.cap, wide = Math.ceil(76 + word.width * k + 2);
  const line = (ink: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} 64" role="img" aria-label="NewMap">${two(2, COLOR.ink, COLOR.paper)}<path fill="${ink}" transform="translate(74 45.5) scale(${k.toFixed(4)})" d="${word.path}"/></svg>\n`;
  await Bun.write(here + 'logo.svg', line('#14262f'));
  await Bun.write(here + 'logo-dark.svg', line('#ffffff'));
}
