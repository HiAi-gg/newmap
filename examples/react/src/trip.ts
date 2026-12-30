import type { MapSpec } from '@hiai-gg/newmap'

export const trip: MapSpec = {
  version: 1,
  markers: [
    { id: 'lis', label: 'Lisbon', coordinates: [-9.14, 38.72] },
    { id: 'opo', label: 'Porto', coordinates: [-8.61, 41.15] },
    { id: 'mad', label: 'Madrid', coordinates: [-3.7, 40.42] },
  ],
  routes: [{ id: 'trip', mode: 'flight', stops: ['lis', 'opo', 'mad'] }],
}
