/** Marker glyphs on a 24 unit grid. Original artwork, MIT. */
export const ICONS = {
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.300l1.200-6.300L3 9.600l6.300-.800z',
  heart: 'M12 20C5 15 3 11.500 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 11.500 19 15 12 20z',
  flag: 'M5 3h2v18H5zM8 4h11l-3 4 3 4H8z',
  home: 'M12 3l9 8h-3v9h-4v-6h-4v6H6v-9H3z',
  office: 'M4 3h10v18h-3v-4H7v4H4zM6 6v2h2V6zM10 6v2h2V6zM6 10v2h2v-2zM10 10v2h2v-2zM15 9h5v12h-5z',
  bed: 'M3 5h2v8h16v7h-2v-3H5v3H3zM6 8h6v4H6zM13 8h5a3 3 0 0 1 3 3v1h-8z',
  food: 'M6 3h1v6h1V3h1v6h1V3h1v7a2.500 2.500 0 0 1-1.500 2.300V21h-2v-8.700A2.500 2.500 0 0 1 6 10zM15 3c2.500 1 3.500 4 3.500 7 0 2-.5 3-1.500 3.500V21h-2z',
  coffee: 'M4 8h13v2h1.500a3 3 0 0 1 0 6H16.500A5 5 0 0 1 12 19H9a5 5 0 0 1-5-5zM17 12v2h1.500a1 1 0 0 0 0-2zM7 3h1.500v3H7zM11 3h1.500v3H11z',
  museum: 'M12 3l9 5v2H3V8zM5 11h2.500v7H5zM10.750 11h2.500v7h-2.500zM16.500 11H19v7h-2.500zM3 19h18v2H3z',
  camera: 'M8.500 5h7l1.500 2.500h4V19H3V7.500h4zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  plane: 'M11 3a1 1 0 0 1 2 0v6l8 5v2l-8-2.500V18l2.500 2v1.500L12 20.500 8.500 21.500V20L11 18v-4.500L3 16v-2l8-5z',
  train: 'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3l2 3h-2.500l-1.300-2H9.800l-1.300 2H6l2-3a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM7 6v5h4V6zM13 6v5h4V6zM8.500 13.500a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM15.500 13.500a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z',
  car: 'M6.500 6h11l2 5.500H21V18h-2v2h-2.500v-2h-9v2H5v-2H3v-6.500h1.500zM8 8l-1.200 3.500h10.400L16 8zM6.500 13.500v2H9v-2zM15 13.500v2h2.500v-2z',
  ship: 'M10 3h4v3h3v5l3 1-2 6c-1 0-1.500 1-3 1s-2-1-3-1-1.500 1-3 1-2-1-3-1l-2-6 3-1V6h3zM9 8v2.300l3-1 3 1V8z',
  tree: 'M12 2l6 8h-3l4 6h-5.500v5h-3v-5H5l4-6H6z',
  music: 'M9 4l11-2v13.500A3 3 0 1 1 17.500 12.600V7l-6 1.200v9.300A3 3 0 1 1 9 14.600z',
  ticket: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM14 8v2h1.500V8zM14 11v2h1.500v-2zM14 14v2h1.500v-2z',
  shop: 'M4 4h16l1 6a2.500 2.500 0 0 1-2 1.500V20H5v-8.500A2.500 2.500 0 0 1 3 10zM8 13v5h3v-5zM13 13v3h3.500v-3z',
  key: 'M8 7a5 5 0 1 0 4.600 7H15v3h3v-3h3v-4h-8.400A5 5 0 0 0 8 7zM8 10.500a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z',
  info: 'M10.500 4h3v3h-3zM8.500 10h5v7.500H16V20H8v-2.500h2.500v-5h-2z',
} as const;
export type IconName = keyof typeof ICONS;
export const isIcon = (value: unknown): value is IconName => typeof value === 'string' && Object.hasOwn(ICONS, value);

/** What moves along a route during playback. The plane points north and turns with the route. */
export const TRAVEL = {
  plane: ICONS.plane,
  walk: 'M13 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10 7h3.500l1.500 3.500 3 1.200-.7 1.800-3.600-1.400-.8-1.600-.7 3.500 2.300 2.500 1 5.500h-2.200l-.9-4.700-2.600-2.400L8.500 22H6.300l1.900-9 .5-3L7 11.500V15H5v-4.500z',
  bike: 'M6 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6 13a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM18 11a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM18 13a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM14.500 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM11 7l3.500 3H18v2h-4.300l-1.900-1.600-1.700 2 2.900 2.300V19h-2v-3.300l-3.500-2.800z',
  car: ICONS.car,
  bus: 'M6 4h12a2 2 0 0 1 2 2v11h-1.500v2.500H16V17H8v2.500H5.500V17H4V6a2 2 0 0 1 2-2zM6 7v5h5V7zM13 7v5h5V7zM6.500 13.500v2H9v-2zM15 13.500v2h2.500v-2z',
  train: ICONS.train,
  ship: ICONS.ship,
  dot: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
} as const;
export type TravelIcon = keyof typeof TRAVEL;
/** Icon of a route that does not choose one. */
export const TRAVEL_BY_MODE = { flight: 'plane', walk: 'walk', bike: 'bike', drive: 'car', line: 'dot' } as const satisfies Record<string, TravelIcon>;
/** An own picture is a small PNG or WebP inside the document, so a shared map needs no other file. */
export const isPicture = (value: unknown): value is string => typeof value === 'string' && value.length <= 20000 && /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
export const isTravelIcon = (value: unknown): value is TravelIcon => typeof value === 'string' && Object.hasOwn(TRAVEL, value);
