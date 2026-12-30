import { describe, expect, test } from 'bun:test';
import * as d3 from 'd3';
import {
  isMapGestureTarget,
  keyboardZoomDir,
  pinchMidpoint,
  pinchRatioToDir,
  pointerToProjection,
  shouldAcceptZoom,
  stepTier,
  translateTowardCursor,
  wheelDeltaToDir,
} from './zoom';

describe('metric tier stepping', () => {
  test('wheel-up / plus moves toward finer UN metric ratios', () => {
    expect(stepTier('100M', 1)).toBe('50M');
    expect(stepTier('50M', 1)).toBe('25M');
    expect(stepTier('5M', 1)).toBe('5M');
  });

  test('wheel-down / minus moves toward orbital Tier 0', () => {
    expect(stepTier('100M', -1)).toBe('200M');
    expect(stepTier('200M', -1)).toBe('200M');
  });
});

describe('pointer zoom directions', () => {
  test('negative wheel deltaY is zoom in, matching browser map convention', () => {
    expect(wheelDeltaToDir(-120)).toBe(1);
    expect(wheelDeltaToDir(120)).toBe(-1);
    expect(wheelDeltaToDir(0)).toBe(0);
  });

  test('pinch spread zooms in and pinch close zooms out', () => {
    expect(pinchRatioToDir(1.2)).toBe(1);
    expect(pinchRatioToDir(0.8)).toBe(-1);
    expect(pinchRatioToDir(1.02)).toBe(0);
  });

  test('keyboard +/= zoom in and -/_ zoom out', () => {
    expect(keyboardZoomDir('+')).toBe(1);
    expect(keyboardZoomDir('=')).toBe(1);
    expect(keyboardZoomDir('-')).toBe(-1);
    expect(keyboardZoomDir('_')).toBe(-1);
    expect(keyboardZoomDir('ArrowUp')).toBe(0);
    expect(keyboardZoomDir('a')).toBe(0);
  });

  test('rejects zoom events closer than the metric-tier debounce', () => {
    expect(shouldAcceptZoom(1000, 0, 180)).toBe(true);
    expect(shouldAcceptZoom(1100, 1000, 180)).toBe(false);
    expect(shouldAcceptZoom(1181, 1000, 180)).toBe(true);
  });
});

describe('zoom toward pointer', () => {
  test('keeps the cursor pixel fixed when scale doubles', () => {
    const translate: [number, number] = [400, 300];
    const cursor: [number, number] = [500, 280];
    const next = translateTowardCursor(translate, cursor, 100, 200);
    expect(next[0]).toBe(300);
    expect(next[1]).toBe(320);
    expect(500 - (500 - translate[0]) * 2).toBe(next[0]);
  });

  test('is a no-op when scale does not change', () => {
    expect(translateTowardCursor([400, 300], [10, 10], 80, 80)).toEqual([400, 300]);
  });

  test('maps a client pointer into projection/SVG coordinates', () => {
    const result = pointerToProjection(150, 80, { left: 50, top: 20, width: 200, height: 100 }, { width: 400, height: 200 });
    expect(result).toEqual([200,120]);
  });

  test('pinch midpoint is the average of the two touches', () => {
    expect(pinchMidpoint([10, 10], [30, 50])).toEqual([20, 30]);
  });

  test('does not steal wheel from HUD chrome such as the controls sheet', () => {
    const onPanel = { closest: (sel: string) => (sel.includes('data-hud-scroll') ? {} : null) };
    const onMap = { closest: () => null };
    expect(isMapGestureTarget(onPanel as unknown as EventTarget)).toBe(false);
    expect(isMapGestureTarget(onMap as unknown as EventTarget)).toBe(true);
  });

  test('a geographic point under the cursor stays there after Equal Earth scale-up', () => {
    const projection = d3.geoEqualEarth().scale(120).translate([400, 300]);
    const cairo: [number, number] = [31.24, 30.04];
    const before = projection(cairo);
    expect(before).toBeTruthy();
    const k0 = projection.scale();
    const k1 = k0 * 1.8;
    projection.scale(k1);
    projection.translate(translateTowardCursor(projection.translate(), before!, k0, k1));
    const after = projection(cairo);
    expect(after![0]).toBeCloseTo(before![0], 6);
    expect(after![1]).toBeCloseTo(before![1], 6);
  });
});
