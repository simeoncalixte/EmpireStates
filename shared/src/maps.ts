import { EMPIRES, type EmpireId } from './empires';

/**
 * Map types and sizes. Every client generates the world from MatchSettings,
 * so the same settings always produce the same map for every player.
 */

export const MAP_TYPES = [
  {
    id: 'homeland',
    label: 'Homeland',
    description: "Your empire's real homeland: the terrain around its historic capital.",
  },
  {
    id: 'continental',
    label: 'Continental',
    description: 'Rolling grassland and forests, scattered lakes, mountain ranges between regions.',
  },
  {
    id: 'riverValley',
    label: 'River Valley',
    description: 'A great river winds across fertile lowlands, with hills and mountains on either side.',
  },
  {
    id: 'highlands',
    label: 'Highlands',
    description: 'Rugged mountains and high valleys. Easy to defend, hard to build big.',
  },
  {
    id: 'archipelago',
    label: 'Archipelago',
    description: 'Islands of every size in a shallow sea. Boats and trade decide everything.',
  },
  {
    id: 'steppe',
    label: 'Steppe',
    description: 'Vast open grassland with few trees. Fast armies and long supply lines.',
  },
  {
    id: 'coast',
    label: 'Coast',
    description: 'Land rising from an ocean shore into hills and mountains inland.',
  },
  {
    id: 'desert',
    label: 'Desert',
    description: 'Dunes, rocky mesas and rare oases. Water is life.',
  },
  {
    id: 'jungle',
    label: 'Jungle',
    description: 'Dense tropical forest, rivers and swamps. Hard to clear, rich in food.',
  },
  {
    id: 'tundra',
    label: 'Tundra',
    description: 'Cold, snowy plains and hills with hardy pines.',
  },
] as const;

export type MapTypeId = (typeof MAP_TYPES)[number]['id'];

/** Region sizes. The globe is 16 × 8 regions, so a Large world is 64 × 32 km. */
export const MAP_SIZES = [
  { id: 'small', label: 'Small', meters: 1024, cellSize: 1, maxPlayers: 2, description: '1 km regions · 16 × 8 km globe · 1–2 players' },
  { id: 'medium', label: 'Medium', meters: 2048, cellSize: 2, maxPlayers: 4, description: '2 km regions · 33 × 16 km globe · up to 4 players' },
  { id: 'large', label: 'Large', meters: 4096, cellSize: 2, maxPlayers: 8, description: '4 km regions · 66 × 33 km globe · up to 8 players' },
  { id: 'huge', label: 'Huge', meters: 6144, cellSize: 3, maxPlayers: 8, description: '6 km regions · 98 × 49 km globe · up to 8 players' },
] as const;

export type MapSizeId = (typeof MAP_SIZES)[number]['id'];

export interface MatchSettings {
  mapType: MapTypeId;
  mapSize: MapSizeId;
  /** 31-bit seed; same seed + type + size = same world. */
  seed: number;
}

export const DEFAULT_MATCH_SETTINGS: MatchSettings = {
  mapType: 'homeland',
  mapSize: 'large',
  seed: 20261214,
};

export const DEFAULT_EMPIRE: EmpireId = 'roman';

export function getMapType(id: MapTypeId) {
  return MAP_TYPES.find((t) => t.id === id) ?? MAP_TYPES[0];
}

export function getMapSize(id: MapSizeId) {
  return MAP_SIZES.find((s) => s.id === id) ?? MAP_SIZES[0];
}

export function isMapTypeId(value: unknown): value is MapTypeId {
  return typeof value === 'string' && MAP_TYPES.some((t) => t.id === value);
}

export function isMapSizeId(value: unknown): value is MapSizeId {
  return typeof value === 'string' && MAP_SIZES.some((s) => s.id === value);
}

export function isEmpireId(value: unknown): value is EmpireId {
  return typeof value === 'string' && EMPIRES.some((e) => e.id === value);
}

export function sanitizeSeed(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_MATCH_SETTINGS.seed;
  return Math.abs(Math.trunc(n)) % 2147483647;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2147483646) + 1;
}

/** Validate untrusted match settings (from the network). Returns null if invalid. */
export function parseMatchSettings(value: unknown): MatchSettings | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isMapTypeId(v.mapType) || !isMapSizeId(v.mapSize)) return null;
  return { mapType: v.mapType, mapSize: v.mapSize, seed: sanitizeSeed(v.seed) };
}
