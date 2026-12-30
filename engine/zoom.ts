import { TIER_ORDER, type TierKey } from './constants';

export function stepTier(current: TierKey, direction: 1 | -1): TierKey {
  const idx = TIER_ORDER.indexOf(current);
  const next = TIER_ORDER[idx + direction];
  return next ?? current;
}

export function wheelDeltaToDir(deltaY: number): 1 | -1 | 0 {
  if (deltaY < 0) return 1;
  if (deltaY > 0) return -1;
  return 0;
}

export function pinchRatioToDir(ratio: number): 1 | -1 | 0 {
  if (ratio >= 1.12) return 1;
  if (ratio <= 0.88) return -1;
  return 0;
}

/** Keyboard zoom: `+`/`=` in, `-`/`_` out. Other keys are ignored. */
export function keyboardZoomDir(key: string): 1 | -1 | 0 {
  if (key === '+' || key === '=') return 1;
  if (key === '-' || key === '_') return -1;
  return 0;
}

export function shouldAcceptZoom(now: number, lastAcceptedAt: number, gapMs = 180): boolean {
  return now - lastAcceptedAt >= gapMs;
}

export function translateTowardCursor(
  translate: [number, number],
  cursor: [number, number],
  scaleFrom: number,
  scaleTo: number,
): [number, number] {
  if (!scaleFrom || scaleFrom === scaleTo) return [translate[0], translate[1]];
  const ratio = scaleTo / scaleFrom;
  return [
    cursor[0] - (cursor[0] - translate[0]) * ratio,
    cursor[1] - (cursor[1] - translate[1]) * ratio,
  ];
}

export function pointerToProjection(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  projectionSize: { width: number; height: number },
): [number, number] | null {
  if (rect.width < 1 || rect.height < 1) return null;
  return [
    ((clientX - rect.left) / rect.width) * projectionSize.width,
    ((clientY - rect.top) / rect.height) * projectionSize.height,
  ];
}

export function pinchMidpoint(a: [number, number], b: [number, number]): [number, number] {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

export const HUD_GESTURE_BLOCKER = '[data-hud-scroll], [role=dialog], [data-chrome=cookie], header';

export function isMapGestureTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as { closest?: unknown }).closest !== 'function') return true;
  return !(target as Element).closest(HUD_GESTURE_BLOCKER);
}
