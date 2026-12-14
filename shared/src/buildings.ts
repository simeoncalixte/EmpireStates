import type { ResourceCost } from './resources';

export const BUILDING_TYPES = ['hut', 'firePit', 'storage'] as const;

export type BuildingType = (typeof BUILDING_TYPES)[number];

export interface BuildingDef {
  label: string;
  cost: ResourceCost;
  /** Villagers this building can house. */
  housing: number;
  /** Radius (world units) kept clear around the building. */
  footprintRadius: number;
}

export const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  hut: { label: 'Hut', cost: { wood: 20 }, housing: 4, footprintRadius: 2.8 },
  firePit: { label: 'Fire Pit', cost: { wood: 5, stone: 10 }, housing: 0, footprintRadius: 1.6 },
  storage: { label: 'Storage Pile', cost: { wood: 15 }, housing: 0, footprintRadius: 2.4 },
};
