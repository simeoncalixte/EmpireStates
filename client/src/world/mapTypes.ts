import { Color } from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import type { MapTypeId } from '@empire/shared';

/** Terrain of a region on the globe: any selectable map type except "homeland", or open ocean. */
export type RegionType = Exclude<MapTypeId, 'homeland'> | 'ocean';

export const REGION_TYPE_LABELS: Record<RegionType, string> = {
  continental: 'Continental',
  riverValley: 'River Valley',
  highlands: 'Highlands',
  archipelago: 'Archipelago',
  steppe: 'Steppe',
  coast: 'Coast',
  desert: 'Desert',
  jungle: 'Jungle',
  tundra: 'Tundra',
  ocean: 'Ocean',
};
import { createRng, lerp, smoothstep } from '../core/rng';

/** Terrain colours for a map type. */
export interface Palette {
  grassLight: Color;
  grassDark: Color;
  dirt: Color;
  forestFloor: Color;
  rock: Color;
  peak: Color;
  sand: Color;
}

/** How a map type shapes and fills the world. */
export interface MapGenerator {
  waterLevel: number;
  palette: Palette;
  /** Ground height in metres at a world position. */
  height(x: number, z: number): number;
  /** 0..1: how forested an area is. */
  forest(x: number, z: number): number;
  treeDensity: number;
  rockDensity: number;
  bushDensity: number;
  /** What separates this region from its neighbours: mountain ranges, or sea. */
  edge: 'mountains' | 'ocean';
}

// ------------------------------------------------------------ noise helpers

export function fbm(noise: NoiseFunction2D, x: number, z: number, octaves: number): number {
  let total = 0;
  let amp = 1;
  let freq = 1;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    total += noise(x * freq, z * freq) * amp;
    max += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return total / max; // roughly -1..1
}

/** Ridged noise: sharp crests, 0..1. Good for mountain ranges. */
export function ridged(noise: NoiseFunction2D, x: number, z: number, octaves: number): number {
  let total = 0;
  let amp = 1;
  let freq = 1;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x * freq, z * freq));
    total += n * n * amp;
    max += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return total / max;
}

const hex = (h: number) => new Color(h);

const TEMPERATE: Palette = {
  grassLight: hex(0x7fa94b),
  grassDark: hex(0x587f37),
  dirt: hex(0x8c7552),
  forestFloor: hex(0x3f5f2b),
  rock: hex(0x857f74),
  peak: hex(0xc9c4ba),
  sand: hex(0xd6c38a),
};

const HIGHLAND: Palette = {
  ...TEMPERATE,
  grassLight: hex(0x6f9a45),
  grassDark: hex(0x4b6f33),
  rock: hex(0x77726a),
  peak: hex(0xe8e6e1),
};

const STEPPE: Palette = {
  ...TEMPERATE,
  grassLight: hex(0xb0ab62),
  grassDark: hex(0x8e8a4a),
  dirt: hex(0x9c8459),
  forestFloor: hex(0x5d6a35),
};

const DESERT: Palette = {
  grassLight: hex(0xdcb97c),
  grassDark: hex(0xc79d5f),
  dirt: hex(0xb88a55),
  forestFloor: hex(0x8f8a4a),
  rock: hex(0xa47d58),
  peak: hex(0xc9a27a),
  sand: hex(0xe8d29c),
};

const JUNGLE: Palette = {
  grassLight: hex(0x4f8f35),
  grassDark: hex(0x2f6a28),
  dirt: hex(0x6f5a3a),
  forestFloor: hex(0x24501f),
  rock: hex(0x6f7466),
  peak: hex(0x8a8d80),
  sand: hex(0xc9b37a),
};

const TUNDRA: Palette = {
  grassLight: hex(0xdfe5e7),
  grassDark: hex(0xb9c3c0),
  dirt: hex(0x8d918a),
  forestFloor: hex(0x5f6f5c),
  rock: hex(0x7b7e80),
  peak: hex(0xffffff),
  sand: hex(0xc6c3b5),
};

const OCEAN_FLOOR: Palette = {
  grassLight: hex(0x76ae4a),
  grassDark: hex(0x4a8a3a),
  dirt: hex(0x8c7552),
  forestFloor: hex(0x3f6a2b),
  rock: hex(0x7d786f),
  peak: hex(0xa8a395),
  sand: hex(0xdcca92),
};

const TROPICAL: Palette = {
  ...TEMPERATE,
  grassLight: hex(0x76ae4a),
  grassDark: hex(0x4a8a3a),
  sand: hex(0xe6d6a0),
};

// ------------------------------------------------------------ generators

export function createMapGenerator(type: RegionType, seed: number, half: number): MapGenerator {
  const rng = createRng(seed);
  const n = Array.from({ length: 8 }, () => createNoise2D(rng));
  const [n0, n1, n2, n3, n4, , nForest, nDetail] = n as [
    NoiseFunction2D, NoiseFunction2D, NoiseFunction2D, NoiseFunction2D,
    NoiseFunction2D, NoiseFunction2D, NoiseFunction2D, NoiseFunction2D,
  ];

  // Heights here are for the region's interior, in local coordinates. The borders
  // between regions (mountain ranges or sea, with a pass) are added by regionGen.
  const detail = (x: number, z: number) => fbm(nDetail, x / 35, z / 35, 2) * 0.5;
  const baseForest = (x: number, z: number) =>
    smoothstep(0.42, 0.72, fbm(nForest, x / 280, z / 280, 3) * 0.5 + 0.5);

  switch (type) {
    case 'riverValley': {
      const phase = rng() * Math.PI * 2;
      return {
        waterLevel: 0,
        palette: TEMPERATE,
        edge: 'mountains',
        treeDensity: 1,
        rockDensity: 1,
        bushDensity: 1.2,
        forest: baseForest,
        height(x, z) {
          // A meandering river crossing the map west to east.
          const zc = half * 0.14 * Math.sin((x / half) * Math.PI * 1.15 + phase) + fbm(n0, x / 900, 0.37, 3) * half * 0.14;
          const d = Math.abs(z - zc);
          const width = 42 + fbm(n1, x / 400, 3.1, 2) * 12;
          const hills = 5 + fbm(n2, x / 450, z / 450, 5) * 12;
          const mountains = smoothstep(0.3, 0.85, d / half) * ridged(n3, x / 650, z / 650, 4) * 95;
          const floodplain = 2.4 + fbm(n4, x / 120, z / 120, 2) * 0.8;
          let h = lerp(floodplain, hills + mountains, smoothstep(width * 1.3, width + 320, d));
          h = lerp(h, -4, 1 - smoothstep(width * 0.55, width, d));
          return h + detail(x, z);
        },
      };
    }

    case 'highlands':
      return {
        waterLevel: 0,
        palette: HIGHLAND,
        edge: 'mountains',
        treeDensity: 0.8,
        rockDensity: 2.2,
        bushDensity: 0.6,
        forest: baseForest,
        height(x, z) {
          const r = ridged(n0, x / 560, z / 560, 5);
          let h = 16 + r * r * 120 + fbm(n1, x / 300, z / 300, 4) * 14;
          // Some broad high valleys to settle in.
          const valley = smoothstep(0.35, 0.65, fbm(n2, x / 1100, z / 1100, 3) * 0.5 + 0.5);
          h = lerp(h, 14 + fbm(n3, x / 250, z / 250, 3) * 6, valley * 0.7);
          const lake = smoothstep(-0.45, -0.65, fbm(n4, x / 700, z / 700, 3));
          h = lerp(h, -5, lake);
          return h + detail(x, z);
        },
      };

    case 'archipelago':
      return {
        waterLevel: 0,
        palette: TROPICAL,
        edge: 'ocean',
        treeDensity: 1.1,
        rockDensity: 0.7,
        bushDensity: 1.3,
        forest: baseForest,
        height(x, z) {
          const land = fbm(n0, x / 620, z / 620, 5) + 0.1;
          let h = land * 42;
          if (land > 0) h += ridged(n1, x / 300, z / 300, 3) * land * 40;
          h = Math.max(h, -12);
          return h + detail(x, z);
        },
      };

    case 'steppe':
      return {
        waterLevel: 0,
        palette: STEPPE,
        edge: 'mountains',
        treeDensity: 0.15,
        rockDensity: 0.6,
        bushDensity: 0.7,
        forest: (x, z) => baseForest(x, z) * smoothstep(0.55, 0.8, fbm(n3, x / 500, z / 500, 2) * 0.5 + 0.5 + 0.2),
        height(x, z) {
          let h = 8 + fbm(n0, x / 900, z / 900, 4) * 9 + fbm(n1, x / 180, z / 180, 3) * 1.4;
          h += Math.pow(ridged(n2, x / 260, z / 260, 3), 6) * 16; // rocky outcrops
          const lake = smoothstep(-0.5, -0.7, fbm(n4, x / 800, z / 800, 3));
          h = lerp(h, -4, lake);
          return h + detail(x, z);
        },
      };

    case 'coast':
      return {
        waterLevel: 0,
        palette: TEMPERATE,
        edge: 'ocean',
        treeDensity: 1,
        rockDensity: 1.1,
        bushDensity: 1,
        forest: baseForest,
        height(x, z) {
          // Ocean to the west; the shoreline wanders north to south.
          const shore = -half * 0.38 + fbm(n0, z / 800, 0.71, 4) * half * 0.22;
          const inland = (x - shore) / half;
          const hills = 4 + fbm(n1, x / 420, z / 420, 5) * 12;
          const mountains = smoothstep(0.45, 1.25, inland) * ridged(n2, x / 650, z / 650, 4) * 100;
          let h = lerp(-16, hills + mountains, smoothstep(-0.03, 0.07, inland));
          const lake = smoothstep(-0.45, -0.65, fbm(n3, x / 520, z / 520, 3)) * smoothstep(0.1, 0.2, inland);
          h = lerp(h, -5, lake);
          return h + detail(x, z);
        },
      };

    case 'ocean':
      return {
        waterLevel: 0,
        palette: OCEAN_FLOOR,
        edge: 'ocean',
        treeDensity: 0.9,
        rockDensity: 0.6,
        bushDensity: 1,
        forest: baseForest,
        height(x, z) {
          // Deep sea with the odd island or reef.
          const floor = -32 + fbm(n0, x / 700, z / 700, 4) * 8;
          // Islands are rare in open ocean: a few per region at most.
          const island = smoothstep(0.7, 0.86, fbm(n1, x / 650, z / 650, 4) * 0.5 + 0.5);
          return floor + island * (40 + ridged(n2, x / 220, z / 220, 3) * 30) + detail(x, z);
        },
      };

    case 'desert':
      return {
        waterLevel: 0,
        palette: DESERT,
        edge: 'mountains',
        treeDensity: 0.06,
        rockDensity: 1.3,
        bushDensity: 0.15,
        // Trees only around oases.
        forest: (x, z) => smoothstep(0.7, 0.85, fbm(n4, x / 600, z / 600, 3) * 0.5 + 0.5),
        height(x, z) {
          const dunes = Math.pow(ridged(n0, x / 85, z / 140, 2), 2) * 7;
          const swell = fbm(n1, x / 900, z / 900, 3) * 10;
          const mesas = smoothstep(0.55, 0.62, ridged(n2, x / 420, z / 420, 3)) * 32;
          let h = 12 + swell + dunes * (1 - smoothstep(0.4, 0.6, mesas / 32)) + mesas;
          const oasis = smoothstep(-0.55, -0.72, fbm(n4, x / 600, z / 600, 3));
          h = lerp(h, -2, oasis);
          return h + detail(x, z);
        },
      };

    case 'jungle':
      return {
        waterLevel: 0,
        palette: JUNGLE,
        edge: 'mountains',
        treeDensity: 1.5,
        rockDensity: 0.5,
        bushDensity: 1.6,
        forest: (x, z) => 0.55 + baseForest(x, z) * 0.45,
        height(x, z) {
          let h = 4 + fbm(n0, x / 380, z / 380, 5) * 14 + Math.pow(ridged(n1, x / 600, z / 600, 3), 2) * 35;
          // Winding rivers and swamps.
          const river = Math.abs(fbm(n2, x / 700, z / 700, 3));
          h = lerp(h, -3, smoothstep(0.035, 0.012, river));
          const swamp = smoothstep(-0.4, -0.6, fbm(n3, x / 450, z / 450, 3));
          h = lerp(h, 0.2, swamp * 0.85);
          return h + detail(x, z);
        },
      };

    case 'tundra':
      return {
        waterLevel: 0,
        palette: TUNDRA,
        edge: 'mountains',
        treeDensity: 0.35,
        rockDensity: 1.3,
        bushDensity: 0.25,
        forest: baseForest,
        height(x, z) {
          let h = 8 + fbm(n0, x / 520, z / 520, 5) * 12 + Math.pow(ridged(n1, x / 700, z / 700, 4), 2) * 60;
          const lake = smoothstep(-0.42, -0.62, fbm(n3, x / 380, z / 380, 3));
          h = lerp(h, -4, lake);
          return h + detail(x, z);
        },
      };

    case 'continental':
    default:
      return {
        waterLevel: 0,
        palette: TEMPERATE,
        edge: 'mountains',
        treeDensity: 1,
        rockDensity: 1,
        bushDensity: 1,
        forest: baseForest,
        height(x, z) {
          const hills = fbm(n0, x / 420, z / 420, 5) * 16;
          const regions = fbm(n1, x / 1600, z / 1600, 3);
          const mountains = smoothstep(0.2, 0.6, regions) * Math.pow(ridged(n2, x / 700, z / 700, 4), 1.5) * 110;
          let h = 6 + hills + mountains;
          const lake = smoothstep(-0.38, -0.62, fbm(n3, x / 520, z / 520, 3));
          h = lerp(h, -6, lake);
          return h + detail(x, z);
        },
      };
  }
}
