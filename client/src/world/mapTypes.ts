import { Color } from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import type { MapTypeId } from '@empire/shared';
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
  /** Terrain under the map edge: mountains frame the map, or it fades into ocean. */
  edge: 'mountains' | 'ocean';
}

// ------------------------------------------------------------ noise helpers

function fbm(noise: NoiseFunction2D, x: number, z: number, octaves: number): number {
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
function ridged(noise: NoiseFunction2D, x: number, z: number, octaves: number): number {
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

const TROPICAL: Palette = {
  ...TEMPERATE,
  grassLight: hex(0x76ae4a),
  grassDark: hex(0x4a8a3a),
  sand: hex(0xe6d6a0),
};

// ------------------------------------------------------------ generators

export function createMapGenerator(type: MapTypeId, seed: number, half: number): MapGenerator {
  const rng = createRng(seed);
  const n = Array.from({ length: 8 }, () => createNoise2D(rng));
  const [n0, n1, n2, n3, n4, n5, nForest, nDetail] = n as [
    NoiseFunction2D, NoiseFunction2D, NoiseFunction2D, NoiseFunction2D,
    NoiseFunction2D, NoiseFunction2D, NoiseFunction2D, NoiseFunction2D,
  ];

  /** 0 at the centre, 1 at the map edge (square distance). */
  const edgeDist = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) / half;
  const detail = (x: number, z: number) => fbm(nDetail, x / 35, z / 35, 2) * 0.5;
  const mountainEdge = (h: number, x: number, z: number) =>
    h + smoothstep(0.88, 1.0, edgeDist(x, z)) * (40 + ridged(n5, x / 300, z / 300, 3) * 60);
  const oceanEdge = (h: number, x: number, z: number) =>
    lerp(h, -14, smoothstep(0.86, 0.99, edgeDist(x, z)));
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
          return mountainEdge(h + detail(x, z), x, z);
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
          return mountainEdge(h + detail(x, z), x, z);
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
          const land = fbm(n0, x / 620, z / 620, 5) + 0.1 - smoothstep(0.55, 1.0, edgeDist(x, z)) * 0.9;
          let h = land * 42;
          if (land > 0) h += ridged(n1, x / 300, z / 300, 3) * land * 40;
          h = Math.max(h, -12);
          return oceanEdge(h + detail(x, z), x, z);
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
          return mountainEdge(h + detail(x, z), x, z);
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
          h += detail(x, z);
          // Ocean on the west edge, mountains on the others.
          return x < 0 ? oceanEdge(h, x, z) : mountainEdge(h, x, z);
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
          return mountainEdge(h + detail(x, z), x, z);
        },
      };
  }
}
