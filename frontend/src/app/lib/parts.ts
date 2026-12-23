import type { Category } from './types';

/** The parts of a car that can be tapped. A garage service belongs to one of these, or to "other". */
export const PARTS = [
  { id: 'engine', chip: 'Engine', title: 'Engine service' },
  { id: 'tyres', chip: 'Tyres', title: 'Tyres and wheels' },
  { id: 'brakes', chip: 'Brakes', title: 'Brakes' },
  { id: 'interior', chip: 'Interior', title: 'Inside the car' },
  { id: 'rear', chip: 'Rear', title: 'Rear of the car' },
  { id: 'paint', chip: 'Paint', title: 'Wash and paint' },
] as const satisfies readonly { id: Category; chip: string; title: string }[];

export type PartId = (typeof PARTS)[number]['id'];
export const findPart = (id: string | null) => PARTS.find((p) => p.id === id);
