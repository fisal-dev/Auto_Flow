import type { Garage, VehicleType } from './lib/types';

// Rendered from CC0 3D models in the same showroom light as the home page.
/** Side view, cut out, for a customer's own vehicle. */
export const side = (type: VehicleType): string => `/vehicles/${type}-side.webp`;
/** Three-quarter view on the showroom floor, for garage cards. */
export const showroom = (type: VehicleType): string => `/vehicles/${type}.webp`;

const CARS = ['suv', 'hatch', 'sedan'] as const;
const WORDS: Record<VehicleType, string> = { suv: 'White SUV', hatch: 'Red hatchback', sedan: 'Blue sedan', bike: 'Red motorcycle' };

/** The picture a garage gets in lists: a bike for bike-only garages, otherwise the cars in turn. */
export function garageLook(garage: Garage, index: number): { type: VehicleType; words: string } {
  const type = garage.vehicleKinds.includes('car') ? CARS[index % CARS.length] ?? 'suv' : 'bike';
  return { type, words: WORDS[type] };
}
