export const SPIN_YAW_PER_TICK = 0.35;
export const DRAG_SENSITIVITY = 0.28;

export type SpinIntent = { armed: boolean };
export type GlobeRotate = [number, number, number];

export function spinIntentAfterDrag(intent: SpinIntent): SpinIntent {
  return { armed: intent.armed };
}

export function spinIntentAfterLeaveOrthographic(_intent: SpinIntent): SpinIntent {
  return { armed: false };
}

export function applySpinYaw(rotate: GlobeRotate, delta = SPIN_YAW_PER_TICK): GlobeRotate {
  return [rotate[0] + delta, rotate[1], rotate[2] ?? 0];
}

export function applyDragRotate(
  rotate: GlobeRotate,
  dx: number,
  dy: number,
  flipped: boolean,
  sensitivity = DRAG_SENSITIVITY,
): GlobeRotate {
  const sx = flipped ? -dx : dx;
  const sy = flipped ? -dy : dy;
  return [
    rotate[0] + sx * sensitivity,
    Math.max(-85, Math.min(85, rotate[1] - sy * sensitivity)),
    rotate[2] ?? 0,
  ];
}
