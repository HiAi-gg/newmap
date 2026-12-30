export type ProjectionKey = 'equalEarth' | 'orthographic' | 'mercator';
export type ThemeKey = 'unBlue' | 'obsidian' | 'bioGreen' | 'archival' | 'monochrome';
export type ChromeMode = 'dark' | 'light';
export type TierKey = '200M' | '100M' | '50M' | '25M' | '10M' | '5M';
export type InspectKey = 'africa' | 'greenland' | 'southamerica' | 'europe';

export type TrueArea = {
  name: string;
  areaKm2: number;
  mercatorDistortionPct: number;
  center: [number, number];
  scaleTier: TierKey;
  desc: string;
};

export type ScaleTier = {
  ratio: string;
  zoomMultiplier: number;
  kmSpan: number;
  label: string;
  cellKm: string;
};

export type MapTheme = {
  sphereFill: string;
  sphereStroke: string;
  landFill: string;
  landStroke: string;
  graticuleStroke: string;
  dggsStroke: string;
  tissotFill: string;
  tissotStroke: string;
};

export const defaultTier: TierKey = '100M';
export const defaultProjection: ProjectionKey = 'equalEarth';
export const defaultTheme: ThemeKey = 'unBlue';
export const defaultChrome: ChromeMode = 'dark';
export const CHROME_STORAGE_KEY = 'newmap_chrome';

export function localMercatorGain(latitude: number) {
  return 100 * (1 / Math.cos(latitude * Math.PI / 180) ** 2 - 1);
}

export const UN_TRUE_AREAS: Record<InspectKey, TrueArea> = {
  africa: {
    name: 'African Continent',
    areaKm2: 30_370_000,
    mercatorDistortionPct: Math.round(localMercatorGain(2)),
    center: [20, 2],
    scaleTier: '50M',
    desc: "World's 2nd largest continent. Equal Earth preserves its relative area.",
  },
  greenland: {
    name: 'Greenland (Kalaallit Nunaat)',
    areaKm2: 2_166_000,
    mercatorDistortionPct: Math.round(localMercatorGain(72)),
    center: [-40, 72],
    scaleTier: '25M',
    desc: 'Actual size: 2.16M km² (1/14th of Africa). On legacy Mercator maps it falsely appears larger than South America.',
  },
  southamerica: {
    name: 'South American Continent',
    areaKm2: 17_840_000,
    mercatorDistortionPct: Math.round(localMercatorGain(-15)),
    center: [-60, -15],
    scaleTier: '50M',
    desc: '17.84M km². Over 8 times larger than Greenland, properly proportioned on Equal Earth.',
  },
  europe: {
    name: 'European Sub-Continent',
    areaKm2: 10_180_000,
    mercatorDistortionPct: Math.round(localMercatorGain(52)),
    center: [15, 52],
    scaleTier: '25M',
    desc: '10.18M km². Displayed without artificial northern exaggeration.',
  },
};

export const SCALE_TIERS: Record<TierKey, ScaleTier> = {
  '200M': {
    ratio: '1:200,000,000',
    zoomMultiplier: 0.62,
    kmSpan: 10_000,
    label: 'Tier 0 (1:200M Deep Orbital)',
    cellKm: '1,200,000 km²',
  },
  '100M': {
    ratio: '1:100,000,000',
    zoomMultiplier: 1.0,
    kmSpan: 5_000,
    label: 'Tier I (1:100M Planetary)',
    cellKm: '500,000 km²',
  },
  '50M': {
    ratio: '1:50,000,000',
    zoomMultiplier: 1.8,
    kmSpan: 2_500,
    label: 'Tier II (1:50M Hemispheric)',
    cellKm: '200,000 km²',
  },
  '25M': {
    ratio: '1:25,000,000',
    zoomMultiplier: 3.2,
    kmSpan: 1_200,
    label: 'Tier III (1:25M Continental)',
    cellKm: '75,000 km²',
  },
  '10M': {
    ratio: '1:10,000,000',
    zoomMultiplier: 6.0,
    kmSpan: 500,
    label: 'Tier IV (1:10M Regional)',
    cellKm: '20,000 km²',
  },
  '5M': {
    ratio: '1:5,000,000',
    zoomMultiplier: 10.5,
    kmSpan: 250,
    label: 'Tier V (1:5M Sub-Regional)',
    cellKm: '5,000 km²',
  },
};

export type DualMapTheme = { dark: MapTheme; light: MapTheme };

export const MAP_THEMES: Record<ThemeKey, DualMapTheme> = {
  unBlue: {
    dark: {
      sphereFill: '#06132d',
      sphereStroke: '#0284c7',
      landFill: '#0f2756',
      landStroke: '#1e4ed8',
      graticuleStroke: '#1e3a8a',
      dggsStroke: '#38bdf8',
      tissotFill: 'rgba(255, 184, 28, 0.25)',
      tissotStroke: '#ffb81c',
    },
    light: {
      sphereFill: '#d7e6f4',
      sphereStroke: '#0072ce',
      landFill: '#f4efe4',
      landStroke: '#1d4ed8',
      graticuleStroke: '#94a3b8',
      dggsStroke: '#0369a1',
      tissotFill: 'rgba(180, 83, 9, 0.18)',
      tissotStroke: '#b45309',
    },
  },
  obsidian: {
    dark: {
      sphereFill: '#02040a',
      sphereStroke: '#334155',
      landFill: '#0f172a',
      landStroke: '#1e293b',
      graticuleStroke: '#1e293b',
      dggsStroke: '#06b6d4',
      tissotFill: 'rgba(14, 165, 233, 0.22)',
      tissotStroke: '#38bdf8',
    },
    light: {
      sphereFill: '#e8eef4',
      sphereStroke: '#475569',
      landFill: '#f8fafc',
      landStroke: '#334155',
      graticuleStroke: '#cbd5e1',
      dggsStroke: '#0e7490',
      tissotFill: 'rgba(14, 116, 144, 0.18)',
      tissotStroke: '#0e7490',
    },
  },
  bioGreen: {
    dark: {
      sphereFill: '#022c43',
      sphereStroke: '#059669',
      landFill: '#064e3b',
      landStroke: '#10b981',
      graticuleStroke: '#047857',
      dggsStroke: '#34d399',
      tissotFill: 'rgba(251, 191, 36, 0.25)',
      tissotStroke: '#fbbf24',
    },
    light: {
      sphereFill: '#dcefe6',
      sphereStroke: '#047857',
      landFill: '#eef6ea',
      landStroke: '#047857',
      graticuleStroke: '#a7f3d0',
      dggsStroke: '#047857',
      tissotFill: 'rgba(180, 83, 9, 0.16)',
      tissotStroke: '#b45309',
    },
  },
  archival: {
    dark: {
      sphereFill: '#15120d',
      sphereStroke: '#b45309',
      landFill: '#2a2217',
      landStroke: '#785e3a',
      graticuleStroke: '#4d3c26',
      dggsStroke: '#d97706',
      tissotFill: 'rgba(217, 119, 6, 0.25)',
      tissotStroke: '#f59e0b',
    },
    light: {
      sphereFill: '#f3ead8',
      sphereStroke: '#b45309',
      landFill: '#faf4e8',
      landStroke: '#92400e',
      graticuleStroke: '#e7d3a8',
      dggsStroke: '#b45309',
      tissotFill: 'rgba(146, 64, 14, 0.16)',
      tissotStroke: '#92400e',
    },
  },
  monochrome: {
    dark: {
      sphereFill: '#000000',
      sphereStroke: '#525252',
      landFill: '#18181b',
      landStroke: '#71717a',
      graticuleStroke: '#27272a',
      dggsStroke: '#a1a1aa',
      tissotFill: 'rgba(228, 228, 231, 0.2)',
      tissotStroke: '#f4f4f5',
    },
    light: {
      sphereFill: '#e4e4e7',
      sphereStroke: '#52525b',
      landFill: '#fafafa',
      landStroke: '#3f3f46',
      graticuleStroke: '#d4d4d8',
      dggsStroke: '#52525b',
      tissotFill: 'rgba(24, 24, 27, 0.12)',
      tissotStroke: '#27272a',
    },
  },
};

export const TIER_ORDER: TierKey[] = ['200M', '100M', '50M', '25M', '10M', '5M'];

export function isChrome(v: unknown): v is ChromeMode {
  return v === 'dark' || v === 'light';
}

export function parseThemeQuery(theme: string | null): ThemeKey {
  if (theme === 'paper') return 'unBlue';
  if (theme && Object.hasOwn(MAP_THEMES, theme)) return theme as ThemeKey;
  return defaultTheme;
}

export function parseChromeQuery(theme: string | null, chrome: string | null, stored?: string | null): ChromeMode {
  if (isChrome(chrome)) return chrome;
  if (theme === 'paper') return 'light';
  if (isChrome(stored)) return stored;
  return defaultChrome;
}

export function resolveMapTheme(theme: ThemeKey, chrome: ChromeMode = defaultChrome): MapTheme {
  return MAP_THEMES[theme][chrome];
}

export type CountryInspectPaint = {
  hoverFill: string;
  hoverStroke: string;
  selectedFill: string;
  selectedStroke: string;
};

export function countryInspectPaint(theme: MapTheme): CountryInspectPaint {
  return {
    hoverFill: theme.sphereStroke,
    hoverStroke: theme.dggsStroke,
    selectedFill: theme.landStroke,
    selectedStroke: theme.tissotStroke,
  };
}

export type ThemeInk = {
  label: string;
  landmarkLabel: string;
  markerStroke: string;
  lakeFill: string;
  glacierFill: string;
  riverStroke: string;
  peakFill: string;
  peakStroke: string;
};

export function themeInk(chrome: ChromeMode): ThemeInk {
  if (chrome === 'light') {
    return {
      label: '#0f172a',
      landmarkLabel: '#92400e',
      markerStroke: '#ffffff',
      lakeFill: 'rgba(125, 211, 252, 0.65)',
      glacierFill: 'rgba(255, 255, 255, 0.85)',
      riverStroke: '#0369a1',
      peakFill: '#334155',
      peakStroke: '#ffffff',
    };
  }
  return {
    label: '#e2e8f0',
    landmarkLabel: '#fde68a',
    markerStroke: '#040711',
    lakeFill: 'rgba(8, 47, 73, 0.85)',
    glacierFill: 'rgba(186, 230, 253, 0.4)',
    riverStroke: '#7dd3fc',
    peakFill: '#e2e8f0',
    peakStroke: '#040711',
  };
}
