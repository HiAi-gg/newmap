import { describe, expect, test } from 'bun:test';
import {
  MAP_THEMES,
  SCALE_TIERS,
  UN_TRUE_AREAS,
  defaultChrome,
  defaultProjection,
  defaultTheme,
  defaultTier,
  countryInspectPaint,
  parseChromeQuery,
  parseThemeQuery,
  resolveMapTheme,
  themeInk,
} from './constants';

describe('UN true-area table', () => {
  test('locks Africa at 30.37 million km²', () => {
    expect(UN_TRUE_AREAS.africa.areaKm2).toBe(30_370_000);
    expect(UN_TRUE_AREAS.africa.center).toEqual([20, 2]);
  });

  test('locks Greenland at 2.166 million km² — one fourteenth of Africa', () => {
    const africa = UN_TRUE_AREAS.africa.areaKm2;
    const greenland = UN_TRUE_AREAS.greenland.areaKm2;
    expect(greenland).toBe(2_166_000);
    expect(africa / greenland).toBeCloseTo(14, 0);
    expect(UN_TRUE_AREAS.greenland.mercatorDistortionPct).toBe(947);
  });

  test('keeps South America larger than Europe without Mercator inflation', () => {
    expect(UN_TRUE_AREAS.southamerica.areaKm2).toBe(17_840_000);
    expect(UN_TRUE_AREAS.europe.areaKm2).toBe(10_180_000);
    expect(UN_TRUE_AREAS.southamerica.areaKm2).toBeGreaterThan(UN_TRUE_AREAS.europe.areaKm2);
  });
});

describe('UN metric scale tiers', () => {
  test('exposes Tier 0 through Tier V with physical ratios, not tile zooms', () => {
    expect(Object.keys(SCALE_TIERS)).toEqual(['200M', '100M', '50M', '25M', '10M', '5M']);
    expect(SCALE_TIERS['200M'].ratio).toBe('1:200,000,000');
    expect(SCALE_TIERS['100M'].ratio).toBe('1:100,000,000');
    expect(SCALE_TIERS['5M'].ratio).toBe('1:5,000,000');
    expect(SCALE_TIERS['100M'].zoomMultiplier).toBe(1);
  });

  test('defaults the HUD to Equal Earth at 1:100M in UN Diplomatic', () => {
    expect(defaultTier).toBe('100M');
    expect(defaultProjection).toBe('equalEarth');
    expect(defaultTheme).toBe('unBlue');
  });
});

function hexLuma(hex: string) {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('photometric themes', () => {
  test('ships five named palettes, each with a dark and a light atlas', () => {
    expect(Object.keys(MAP_THEMES)).toEqual([
      'unBlue',
      'obsidian',
      'bioGreen',
      'archival',
      'monochrome',
    ]);
    expect(resolveMapTheme('unBlue', 'dark').landFill).toBe('#0f2756');
    expect(resolveMapTheme('unBlue', 'dark').tissotStroke).toBe('#ffb81c');
    expect(hexLuma(resolveMapTheme('unBlue', 'dark').sphereFill)).toBeLessThan(80);
    for (const key of Object.keys(MAP_THEMES) as (keyof typeof MAP_THEMES)[]) {
      expect(hexLuma(MAP_THEMES[key].light.sphereFill)).toBeGreaterThan(180);
      expect(hexLuma(MAP_THEMES[key].light.landFill)).toBeGreaterThan(180);
    }
  });

  test('HUD chrome is independent of the five palettes; light chrome uses dark ink', () => {
    expect(defaultChrome).toBe('dark');
    expect(themeInk('light').label).toBe('#0f172a');
    expect(themeInk('light').peakStroke).toBe('#ffffff');
    expect(themeInk('dark').label).toBe('#e2e8f0');
  });

  test('country hover and selection paint follow the active palette, not a fixed UN blue', () => {
    const unBlue = countryInspectPaint(resolveMapTheme('unBlue', 'dark'));
    const bio = countryInspectPaint(resolveMapTheme('bioGreen', 'dark'));
    const archival = countryInspectPaint(resolveMapTheme('archival', 'dark'));
    const mono = countryInspectPaint(resolveMapTheme('monochrome', 'light'));
    expect(unBlue.hoverFill).toBe('#0284c7');
    expect(bio.hoverFill).toBe('#059669');
    expect(archival.hoverFill).toBe('#b45309');
    expect(mono.hoverFill).toBe('#52525b');
    expect(bio.hoverFill).not.toBe(unBlue.hoverFill);
    expect(archival.hoverStroke).not.toBe(unBlue.hoverStroke);
  });

  test('legacy theme=paper becomes UN Diplomatic on light chrome', () => {
    expect(parseThemeQuery('paper')).toBe('unBlue');
    expect(parseThemeQuery('obsidian')).toBe('obsidian');
    expect(parseThemeQuery(null)).toBe('unBlue');
    expect(parseChromeQuery('paper', null)).toBe('light');
    expect(parseChromeQuery('unBlue', 'light')).toBe('light');
    expect(parseChromeQuery('unBlue', null, 'light')).toBe('light');
    expect(parseChromeQuery('unBlue', 'dark', 'light')).toBe('dark');
    expect(parseChromeQuery(null, null)).toBe('dark');
  });
});
