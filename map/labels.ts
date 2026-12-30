type Point = { x: number; y: number };

// Numbered buttons are 28 px wide. Leave a gap between adjacent tap targets.
// Keep route order stable and never change the coordinates used for navigation.
const spacing = 36;
const directions = [
  [1, 0], [-1, 0], [0, -1], [0, 1],
  [Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2],
] as const;

export function stopLabelOffsets(anchors: Point[], width: number, height: number): Point[] {
  const placed: Point[] = [];
  return anchors.map(({ x, y }) => {
    const zero = { x: 0, y: 0 };
    if (x < 0 || y < 0 || x > width || y > height) return zero;
    const free = (px: number, py: number) =>
      placed.every(p => Math.hypot(px - p.x, py - p.y) >= spacing - 0.01);
    if (free(x, y)) {
      placed.push({ x, y });
      return zero;
    }

    // Prefer a short leader extending away from the neighbouring label.
    let best = zero;
    let score = -Infinity;
    for (let radius = 24; radius <= 108 && score === -Infinity; radius += 12) {
      for (const [dx, dy] of directions) {
        const px = x + radius * dx;
        const py = y + radius * dy;
        if (px < 18 || py < 18 || px > width - 18 || py > height - 18 || !free(px, py)) continue;
        const gap = Math.min(...placed.map(p => Math.hypot(px - p.x, py - p.y)));
        if (gap > score) {
          score = gap;
          best = { x: px - x, y: py - y };
        }
      }
    }
    placed.push({ x: x + best.x, y: y + best.y });
    return best;
  });
}

export type CaptionSide = 'right' | 'left' | 'below' | 'above';
/**
 * Choose a free side for each caption next to a round pin, or null when it would cover something.
 * Earlier entries win, so pass the selected place first.
 */
export function captionSides(items: (Point & { width: number })[], width: number, height: number, pin = 28, line = 18): (CaptionSide | null)[] {
  type Box = [number, number, number, number];
  const r = pin / 2, gap = 5, pins = items.map(({ x, y }): Box => [x - r, y - r, x + r, y + r]), placed: Box[] = [];
  const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  return items.map(({ x, y, width: w }, i) => {
    const boxes: [CaptionSide, Box][] = [
      ['right', [x + r + gap, y - line / 2, x + r + gap + w, y + line / 2]], ['left', [x - r - gap - w, y - line / 2, x - r - gap, y + line / 2]],
      ['below', [x - w / 2, y + r + 2, x + w / 2, y + r + 2 + line]], ['above', [x - w / 2, y - r - 2 - line, x + w / 2, y - r - 2]],
    ];
    const free = boxes.find(([, b]) => b[0] >= 2 && b[2] <= width - 2 && b[1] >= 2 && b[3] <= height - 2
      && !placed.some(p => hits(p, b)) && !pins.some((p, k) => k !== i && hits(p, b)));
    if (!free) return null;
    placed.push(free[1]);
    return free[0];
  });
}
