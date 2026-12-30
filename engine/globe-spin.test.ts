import { describe, expect, test } from 'bun:test';
import {
  applyDragRotate,
  applySpinYaw,
  SPIN_YAW_PER_TICK,
  spinIntentAfterDrag,
  spinIntentAfterLeaveOrthographic,
} from './globe-spin';

describe('orthosphere spin intent', () => {
  test('a manual globe drag does not disarm an armed spin', () => {
    expect(spinIntentAfterDrag({ armed: true })).toEqual({ armed: true });
    expect(spinIntentAfterDrag({ armed: false })).toEqual({ armed: false });
  });

  test('leaving the orthosphere disarms spin so the HUD can show Rotate Globe', () => {
    expect(spinIntentAfterLeaveOrthographic({ armed: true })).toEqual({ armed: false });
  });
});

describe('orthosphere spin and drag compose', () => {
  test('spin yaw keeps accumulating after a user drag changes heading', () => {
    const afterDrag = applyDragRotate([10, 5, 0], 20, 0, false);
    expect(afterDrag[0]).toBeCloseTo(10 + 20 * 0.28);
    expect(afterDrag[1]).toBeCloseTo(5);

    const afterSpin = applySpinYaw(afterDrag, SPIN_YAW_PER_TICK);
    expect(afterSpin[0]).toBeCloseTo(afterDrag[0] + SPIN_YAW_PER_TICK);
    expect(afterSpin[1]).toBeCloseTo(afterDrag[1]);
  });

  test('pitch from a vertical drag is clamped so the globe cannot flip over the poles', () => {
    const north = applyDragRotate([0, 80, 0], 0, -400, false);
    expect(north[1]).toBe(85);
    const south = applyDragRotate([0, -80, 0], 0, 400, false);
    expect(south[1]).toBe(-85);
  });
});
