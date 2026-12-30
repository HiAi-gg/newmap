import { SCALE_TIERS, type ProjectionKey, type TierKey } from './constants';

const PROJECTION_SCALE_FACTOR: Record<ProjectionKey, number> = {
  equalEarth: 0.95,
  orthographic: 0.85,
  mercator: 0.58,
};

export function projectionAngle(flipped: boolean): number {
  return flipped ? 180 : 0;
}

export function projectionScale(
  width: number,
  height: number,
  tier: TierKey,
  projection: ProjectionKey,
): number {
  const base = Math.min(width, height) / 2.1;
  return base * SCALE_TIERS[tier].zoomMultiplier * PROJECTION_SCALE_FACTOR[projection];
}
