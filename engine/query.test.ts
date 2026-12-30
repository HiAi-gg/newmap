import { describe, expect, test } from 'bun:test';
import { parseViewQuery } from './query';

describe('HUD and embed deep links', () => {
  test('applies projection, chrome, tier, overlays, and a valid look-at', () => {
    const view = parseViewQuery(
      new URLSearchParams(
        'projection=orthographic&theme=obsidian&chrome=light&tier=50M&lon=-9.14&lat=38.72&cities=1&landmarks=1&dggs=0&flip=1',
      ),
    );
    expect(view.projection).toBe('orthographic');
    expect(view.theme).toBe('obsidian');
    expect(view.chrome).toBe('light');
    expect(view.tier).toBe('50M');
    expect(view.overlays.cities).toBe(true);
    expect(view.overlays.landmarks).toBe(true);
    expect(view.overlays.dggs).toBe(false);
    expect(view.flipped).toBe(true);
    expect(view.lookAt).toEqual([-9.14, 38.72]);
    expect(view.mapId).toBeNull();
  });

  test('saved map id is a deep link; unknown projection/theme fall back to Equal Earth defaults', () => {
    const view = parseViewQuery(new URLSearchParams('map=11111111-1111-4111-8111-111111111111&projection=winkel&theme=paper'));
    expect(view.mapId).toBe('11111111-1111-4111-8111-111111111111');
    expect(view.projection).toBe('equalEarth');
    expect(view.theme).toBe('unBlue');
    expect(view.chrome).toBe('light');
  });

  test('invalid coordinates do not set lookAt', () => {
    expect(parseViewQuery(new URLSearchParams('lon=181&lat=0')).lookAt).toBeNull();
    expect(parseViewQuery(new URLSearchParams('lon=0&lat=91')).lookAt).toBeNull();
    expect(parseViewQuery(new URLSearchParams('lon=not-a-number&lat=38.72')).lookAt).toBeNull();
    expect(parseViewQuery(new URLSearchParams('lon=-9.14')).lookAt).toBeNull();
    expect(parseViewQuery(new URLSearchParams('lat=38.72')).lookAt).toBeNull();
  });
});
