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
