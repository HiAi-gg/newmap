import { compose, packLink, validate, type MapSpec } from '../spec';
import { simplify } from './routing';

/** A link that carries the whole map. Long road routes are drawn with fewer points until the link fits.
 * Kilometres, minutes and stops never change. Resolves without url when the map is still too large. */
export async function shareLink(document: MapSpec, base: string): Promise<{ url?: string; simplified?: boolean }> {
  const spec = validate(document), short = compose(spec, base).url ?? await packLink(spec, base);
  if (short) return { url: short };
  const roads = spec.routes?.filter(r => (r.path?.length ?? 0) > 150).length;
  if (!roads) return {};
  for (const total of [2400, 1600, 1000, 600, 300]) {
    const max = Math.max(60, Math.floor(total / roads));
    // Four decimals are about ten metres, below the width of the drawn line.
    const routes = spec.routes!.map(r => r.path && r.path.length > max ? { ...r, path: simplify(r.path, max, 12).map(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))] as [number, number]) } : r);
    const url = await packLink({ ...spec, routes }, base);
    if (url) return { url, simplified: true };
  }
  return {};
}
