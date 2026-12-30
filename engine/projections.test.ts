import { describe, expect, test } from 'bun:test';
import * as d3 from 'd3';
import { projectionAngle, projectionScale } from './projections';

describe('metric projection scale', () => {
  test('uses min(width,height)/2.1 as the 1:100M Equal Earth baseline', () => {
    const base = Math.min(1200, 800) / 2.1;
    expect(projectionScale(1200, 800, '100M', 'equalEarth')).toBeCloseTo(base * 0.95);
  });

  test('scales Mercator smaller than Equal Earth at the same tier', () => {
    const equal = projectionScale(1000, 1000, '50M', 'equalEarth');
    const mercator = projectionScale(1000, 1000, '50M', 'mercator');
    const ortho = projectionScale(1000, 1000, '50M', 'orthographic');
    expect(mercator).toBeLessThan(equal);
    expect(ortho).toBeLessThan(equal);
    expect(mercator).toBeLessThan(ortho);
  });

  test('Tier 0 is smaller than Tier V — zoom is a metric ratio, not a tile z', () => {
    const orbital = projectionScale(900, 900, '200M', 'equalEarth');
    const regional = projectionScale(900, 900, '5M', 'equalEarth');
    expect(regional / orbital).toBeCloseTo(10.5 / 0.62, 5);
  });

  test('a full HUD is orders of magnitude larger than a collapsed 20px box', () => {
    const collapsed = projectionScale(20, 20, '100M', 'equalEarth');
    const full = projectionScale(1440, 900, '100M', 'equalEarth');
    expect(full).toBeGreaterThan(collapsed * 20);
  });
});

describe('south-up flip', () => {
  test('uses a 180° post-projection angle, not a new projection', () => {
    expect(projectionAngle(false)).toBe(0);
    expect(projectionAngle(true)).toBe(180);
  });

  test('puts the southern hemisphere toward the top of the SVG', () => {
    const north: [number, number] = [20, 60];
    const south: [number, number] = [20, -40];
    const northUp = d3.geoEqualEarth().scale(120).translate([400, 300]).angle(projectionAngle(false));
    expect(northUp(north)![1]).toBeLessThan(northUp(south)![1]);
    const southUp = d3.geoEqualEarth().scale(120).translate([400, 300]).angle(projectionAngle(true));
    expect(southUp(south)![1]).toBeLessThan(southUp(north)![1]);
  });
});
