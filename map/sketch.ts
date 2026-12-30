import type { Point } from '../layers';

const north = (lat: number) => Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * Math.PI / 360)) * 180 / Math.PI;
/**
 * Fit a small area into a box without tiles or network. Web Mercator with one scale for both axes,
 * so directions and proportions match a street map. `span` is the smallest width in degrees.
 */
export function fitPoints(points: Point[], width: number, height: number, padding = 40, span = .008) {
  if (!points.length) points = [[0, 0]];
  const origin = points[0][0], east = (lng: number) => ((lng - origin + 540) % 360) - 180;
  const xs = points.map(p => east(p[0])), ys = points.map(p => north(p[1]));
  const range = (v: number[]) => [Math.min(...v), Math.max(...v)];
  const [x0, x1] = range(xs), [y0, y1] = range(ys);
  const scale = Math.min(Math.max(1, width - 2 * padding) / Math.max(span, x1 - x0), Math.max(1, height - 2 * padding) / Math.max(span, y1 - y0));
  return ([lng, lat]: Point) => ({ x: width / 2 + (east(lng) - (x0 + x1) / 2) * scale, y: height / 2 - (north(lat) - (y0 + y1) / 2) * scale });
}
