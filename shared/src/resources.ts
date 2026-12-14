export const RESOURCE_TYPES = ['wood', 'stone', 'food'] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];

export type ResourceAmounts = Record<ResourceType, number>;

/** A cost or reward that only mentions some resources, e.g. `{ wood: 20 }`. */
export type ResourceCost = Partial<ResourceAmounts>;

export const RESOURCE_INFO: Record<ResourceType, { label: string; icon: string }> = {
  wood: { label: 'Wood', icon: '🪵' },
  stone: { label: 'Stone', icon: '🪨' },
  food: { label: 'Food', icon: '🍖' },
};

export const STARTING_RESOURCES: ResourceAmounts = {
  wood: 50,
  stone: 20,
  food: 40,
};
