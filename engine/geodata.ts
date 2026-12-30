import type { GeoFeatureCollection } from './geo';

type ContinentProps = { name: string; id: string; area: number };

export function fallbackContinents(): GeoFeatureCollection<ContinentProps> {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Africa', id: 'AFR', area: 30_370_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-17, 14], [-5, 36], [10, 37], [25, 32], [32, 31],
            [43, 12], [51, 10], [40, -10], [35, -24], [28, -34],
            [18, -34], [12, -18], [9, 4], [-12, 5], [-17, 14],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Eurasia', id: 'EUR_ASIA', area: 54_700_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-9, 36], [-9, 43], [2, 51], [5, 62], [28, 71],
            [60, 68], [100, 77], [170, 66], [140, 36], [120, 22],
            [105, 10], [80, 13], [60, 25], [35, 30], [26, 40], [-9, 36],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'North America', id: 'NAM', area: 24_710_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-168, 65], [-140, 70], [-90, 73], [-60, 48], [-75, 25],
            [-95, 18], [-105, 22], [-124, 38], [-130, 54], [-168, 65],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Greenland', id: 'GRL', area: 2_166_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-44, 60], [-20, 70], [-20, 81], [-40, 83], [-58, 78], [-52, 67], [-44, 60],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'South America', id: 'SAM', area: 17_840_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-77, 8], [-52, 4], [-35, -5], [-40, -22], [-55, -38],
            [-68, -55], [-75, -45], [-80, -5], [-77, 8],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Australia', id: 'AUS', area: 7_692_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [114, -22], [125, -14], [142, -11], [153, -28],
            [150, -37], [137, -38], [115, -34], [114, -22],
          ]],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Antarctica', id: 'ATA', area: 14_200_000 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [-180, -78], [-120, -74], [-60, -65], [0, -70],
            [60, -67], [120, -66], [180, -78],
          ]],
        },
      },
    ],
  };
}

export const ATLAS_PATH = '/data/countries-110m.json';
export const PHYSICAL_PATH = '/data/physical-110m.json';
