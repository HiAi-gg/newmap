export type MapThemeMode = 'light' | 'dark';

/** Every renderer reads the same tokens, so the overview, globe and streets match. */
export interface MapPalette {
  mode: MapThemeMode;
  spaceTop: string; spaceBottom: string;
  ocean: string; oceanDeep: string;
  land: string; landVisited: string; landWant: string; landSelected: string;
  border: string; graticule: string; atmosphere: string;
  pinCity: string; pinPlace: string; pinSaved: string; pinSelected: string; pinStroke: string;
  arcStart: string; arcEnd: string;
  routeLine: string; routeGlow: string;
  buildingBase: string; buildingAccent: string; park: string; roadMain: string; roadMinor: string;
  labelText: string; labelHalo: string;
  /** Heat map colors from few to many. */
  heat?: string[];
}
export const HEAT = ['#2c7fb8', '#41b6c4', '#c7e9b4', '#fed976', '#fd8d3c', '#e31a1c'];

export const LIGHT: MapPalette = {
  mode: 'light', spaceTop: '#eef3f5', spaceBottom: '#dfe8ec',
  ocean: '#c9dfe8', oceanDeep: '#b5d1dd',
  land: '#f8f8f4', landVisited: '#0b6e7d', landWant: '#8fc7bd', landSelected: '#ffd9c2',
  border: '#b3bfc2', graticule: 'rgba(42,84,104,.13)', atmosphere: '#8cc4d8',
  pinCity: '#0b5c74', pinPlace: '#2f7d5b', pinSaved: '#4a4c9c', pinSelected: '#c2410c', pinStroke: '#ffffff',
  arcStart: '#0b5c74', arcEnd: '#c2410c', routeLine: '#0b5c74', routeGlow: 'rgba(255,255,255,.85)',
  buildingBase: '#e6e5df', buildingAccent: '#d3d3cc', park: '#dcead9', roadMain: '#ffffff', roadMinor: '#f1f0eb',
  labelText: '#33474f', labelHalo: 'rgba(250,250,247,.92)',
};
export const DARK: MapPalette = {
  mode: 'dark', spaceTop: '#0a121e', spaceBottom: '#0d1a29',
  ocean: '#0c1a2a', oceanDeep: '#091421',
  land: '#1d2f42', landVisited: '#2fb3a3', landWant: '#2d6b78', landSelected: '#6b4a34',
  border: '#3a5168', graticule: 'rgba(150,196,220,.11)', atmosphere: '#3f86a8',
  pinCity: '#5bd0c4', pinPlace: '#8fd694', pinSaved: '#a9a6f5', pinSelected: '#ff9254', pinStroke: '#0c1a2a',
  arcStart: '#5bd0c4', arcEnd: '#ff9254', routeLine: '#5bd0c4', routeGlow: 'rgba(12,26,42,.85)',
  buildingBase: '#26394d', buildingAccent: '#33495f', park: '#1c3a38', roadMain: '#41586e', roadMinor: '#2c4156',
  labelText: '#c8d7e1', labelHalo: 'rgba(12,26,42,.9)',
};
export const palette = (mode: MapThemeMode): MapPalette => mode === 'dark' ? DARK : LIGHT;

function luminance(hex: string) {
  const raw = hex.replace('#', '').trim();
  const n = Number.parseInt(raw.length === 3 ? [...raw].map(c => c + c).join('') : raw, 16);
  const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255]
    .map(v => v / 255).map(s => s <= .03928 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
/** Ink with the better WCAG contrast on a marker fill. */
export const inkOn = (fill: string, dark = '#101c26', light = '#ffffff') =>
  contrast(dark, fill) >= contrast(light, fill) ? dark : light;
