import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { getMapSize, RESOURCE_TYPES, type ResourceType } from '@empire/shared';
import { createRng, lerp, randRange, smoothstep, type Rng } from '../core/rng';
import { HeightField } from './HeightField';
import { createMapGenerator, fbm, ridged, type MapGenerator, type RegionType } from './mapTypes';
import type { BorderKind, RegionInfo, WorldLayout } from './WorldLayout';

/**
 * Region terrain and contents. Pure functions with no DOM, so the heavy part
 * (generateRegion) can run in a Web Worker while the game keeps rendering.
 */

/** Width of the border zone where a region blends into the shared border terrain (m). */
export const BORDER_BAND = 360;
/** Half-width of a pass or land bridge through a border (m). */
const PASS_HALF_WIDTH = 95;
/** Radius kept clear of trees and rocks around town sites (m). */
const TOWN_CLEAR_RADIUS = 46;
/** Radius kept clear around gates (m). */
const GATE_CLEAR_RADIUS = 80;

export type ProgressFn = (fraction: number, label: string) => Promise<void> | void;

export interface ResourceArrays {
  count: number;
  type: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  rotation: Float32Array;
  scale: Float32Array;
  amount: Float32Array;
  /** Model variant: tree species for wood (see TREE_SPECIES), shape for rocks and bushes. */
  variant: Uint8Array;
}

export interface RegionData {
  index: number;
  cellSize: number;
  heights: Float32Array;
  /** Town site in local coordinates, for home regions. */
  start: [number, number, number] | null;
  resources: ResourceArrays;
}

export interface RegionTerrain {
  gen: MapGenerator;
  /** Ground height at a local position, borders included. */
  height(lx: number, lz: number): number;
  color(x: number, y: number, z: number, normal: Vector3, out: Color): Color;
}

// ------------------------------------------------------------ borders

/** Blend width toward the shared border terrain, by border kind (m). */
const BAND: Record<BorderKind, number> = {
  open: 260,
  river: 320,
  hills: BORDER_BAND,
  mountains: BORDER_BAND,
  sea: BORDER_BAND,
  ocean: 650,
};
const RIVER_HALF_WIDTH = 34;

/**
 * Terrain along the borders between regions, defined in world coordinates so
 * both neighbours compute exactly the same heights where they meet. Depending
 * on the border: open country, a river with a ford, hills, mountains with a
 * pass, or sea with a land bridge. The world's wrap-around edge is open ocean.
 */
function createBorderFn(layout: WorldLayout): (gx: number, gz: number) => number {
  const rng = createRng(layout.seed ^ 0xb0d3a5);
  const nBase = createNoise2D(rng);
  const nRidge = createNoise2D(rng);
  const S = layout.regionSize;
  const centre = (i: number, n: number) => (i - (n - 1) / 2) * S;

  const contribution = (
    kind: BorderKind,
    distance: number,
    along: number,
    passAt: number,
    gx: number,
    gz: number,
    base: number,
  ): [number, number] => {
    const band = BAND[kind];
    if (distance >= band) return [0, 0];
    const profile = smoothstep(band, 0, distance);
    const pass = smoothstep(PASS_HALF_WIDTH, PASS_HALF_WIDTH * 0.35, Math.abs(along - passAt));
    switch (kind) {
      case 'open':
        return [0, 0];
      case 'river': {
        const channel = smoothstep(RIVER_HALF_WIDTH, RIVER_HALF_WIDTH * 0.45, distance);
        return [0, profile * 2.5 + channel * (base + 3.5 - profile * 2.5) * (1 - pass)];
      }
      case 'hills':
        return [Math.pow(profile, 1.2) * (16 + ridged(nRidge, gx / 240, gz / 240, 3) * 26) * (1 - pass), 0];
      case 'mountains':
        return [Math.pow(profile, 1.3) * (55 + ridged(nRidge, gx / 280, gz / 280, 3) * 75) * (1 - pass), 0];
      case 'sea':
        return [0, profile * (base + 14) * (1 - pass)];
      case 'ocean':
        return [0, profile * (base + 16)];
    }
  };

  return (gx, gz) => {
    const base = 7 + fbm(nBase, gx / 650, gz / 650, 4) * 5;
    const fx = gx / S + layout.cols / 2;
    const fz = gz / S + layout.rows / 2;
    const col = Math.min(layout.cols - 1, Math.max(0, Math.floor(fx)));
    const row = Math.min(layout.rows - 1, Math.max(0, Math.floor(fz)));

    // Nearest north–south border (between columns kx-1 and kx).
    const kx = Math.round(fx);
    const [rimV, dipV] = contribution(
      layout.borderKind(true, kx - 1, row),
      Math.abs(fx - kx) * S,
      gz,
      centre(row, layout.rows) + layout.passOffset(true, kx - 1, row),
      gx,
      gz,
      base,
    );
    // Nearest east–west border (between rows kz-1 and kz).
    const kz = Math.round(fz);
    const [rimH, dipH] = contribution(
      layout.borderKind(false, kz - 1, col),
      Math.abs(fz - kz) * S,
      gx,
      centre(col, layout.cols) + layout.passOffset(false, kz - 1, col),
      gx,
      gz,
      base,
    );
    return base + Math.max(rimV, rimH) - Math.max(dipV, dipH);
  };
}

export function createRegionTerrain(layout: WorldLayout, info: RegionInfo): RegionTerrain {
  const half = layout.half;
  const gen = createMapGenerator(info.type, layout.seed + info.index * 7919, half);
  const border = createBorderFn(layout);
  const colorNoise = createNoise2D(createRng(layout.seed + info.index * 31 + 77));
  const microNoise = createNoise2D(createRng(layout.seed + info.index * 13 + 5));
  const bands = {
    east: BAND[layout.borderKind(true, info.rx, info.rz)],
    west: BAND[layout.borderKind(true, info.rx - 1, info.rz)],
    south: BAND[layout.borderKind(false, info.rz, info.rx)],
    north: BAND[layout.borderKind(false, info.rz - 1, info.rx)],
  };

  return {
    gen,
    height(lx, lz) {
      const interior = gen.height(lx, lz);
      const w = Math.max(
        smoothstep(bands.east, 0, half - lx),
        smoothstep(bands.west, 0, half + lx),
        smoothstep(bands.south, 0, half - lz),
        smoothstep(bands.north, 0, half + lz),
      );
      // Small bumps and hollows at the metre scale, faded out where the region
      // meets the shared border so neighbours still line up exactly.
      const micro = (microNoise(lx / 9, lz / 9) * 0.22 + microNoise(lx / 3.5, lz / 3.5) * 0.08) * (1 - w);
      return micro + (w <= 0 ? interior : lerp(interior, border(lx + info.cx, lz + info.cz), w));
    },
    color: createColorFn(gen, colorNoise),
  };
}

function createColorFn(gen: MapGenerator, noise: NoiseFunction2D): RegionTerrain['color'] {
  const p = gen.palette;
  return (x, y, z, normal, out) => {
    const patch = noise(x / 60, z / 60) * 0.5 + 0.5;
    out.copy(p.grassLight).lerp(p.grassDark, patch);
    out.lerp(p.dirt, smoothstep(0.72, 0.95, noise(x / 25 + 31, z / 25 - 17) * 0.5 + 0.5) * 0.55);
    const flat = normal.y;
    const land = smoothstep(gen.waterLevel + 0.4, gen.waterLevel + 1.6, y);
    out.lerp(p.forestFloor, gen.forest(x, z) * Math.min(1, gen.treeDensity) * 0.65 * smoothstep(0.75, 0.9, flat) * land);
    out.lerp(p.rock, smoothstep(0.86, 0.68, flat));
    out.lerp(p.peak, smoothstep(70, 105, y) * smoothstep(0.6, 0.85, flat));
    out.lerp(p.sand, 1 - land);
    return out;
  };
}

// ------------------------------------------------------------ full region (worker)

export async function generateRegion(layout: WorldLayout, index: number, progress: ProgressFn): Promise<RegionData> {
  const info = layout.regions[index]!;
  const size = getMapSize(layout.settings.mapSize);
  const terrain = createRegionTerrain(layout, info);
  const gen = terrain.gen;
  const field = new HeightField(size.meters, size.cellSize);

  await progress(0.02, 'Shaping the land');
  const w = field.cells + 1;
  for (let j = 0; j < w; j++) {
    const z = field.coord(j);
    for (let i = 0; i < w; i++) field.heights[j * w + i] = terrain.height(field.coord(i), z);
    if (j % 64 === 0) await progress(0.02 + 0.5 * (j / w), 'Shaping the land');
  }

  let start: Vector3 | null = null;
  if (info.homeOf !== null) {
    await progress(0.53, 'Choosing a town site');
    start = findStart(field, gen, layout.seed + index);
    start.y = field.flatten(start.x, start.z, 34, 30, gen.waterLevel + 2.5);
  }

  const clear: [number, number, number][] = layout.gates(info).map((g) => [g.x, g.z, GATE_CLEAR_RADIUS]);
  if (start) clear.push([start.x, start.z, TOWN_CLEAR_RADIUS]);

  const rng = createRng(layout.seed ^ (index * 0x2545f491));
  const out = new PlacementBuffer();
  const variant = createVariantFn(info.type, layout.seed + index);
  await scatter(field, gen, rng, clear, out, variant, progress);
  if (start) addStarterResources(field, gen, rng, start, out, variant);

  await progress(1, 'Ready');
  return {
    index,
    cellSize: size.cellSize,
    heights: field.heights,
    start: start ? [start.x, start.y, start.z] : null,
    resources: out.finish(),
  };
}

function findStart(field: HeightField, gen: MapGenerator, seed: number): Vector3 {
  const rng = createRng(seed ^ 0x51ed270b);
  const half = field.half;
  const angle0 = rng() * Math.PI * 2;
  let best = new Vector3(0, 0, 0);
  let bestScore = Infinity;
  for (let k = 0; k < 500; k++) {
    const r = Math.sqrt(k / 500) * half * 0.45;
    const a = angle0 + k * 2.39996; // golden-angle spiral
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!field.isInside(x, z, BORDER_BAND + 100)) continue;
    const h = field.heightAt(x, z);
    if (h < gen.waterLevel + 2) continue;
    let slope = 0;
    let dry = 0;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const sx = x + Math.cos(ang) * 30;
      const sz = z + Math.sin(ang) * 30;
      slope += field.slopeAt(sx, sz);
      if (field.heightAt(sx, sz) > gen.waterLevel + 1) dry++;
    }
    if (dry < 7) continue;
    const score = slope / 8 + Math.max(0, h - 45) * 0.02 + (r / half) * 0.3;
    if (score < bestScore) {
      bestScore = score;
      best = new Vector3(x, 0, z);
    }
  }
  best.y = field.heightAt(best.x, best.z);
  return best;
}

class PlacementBuffer {
  private readonly data: number[][] = [[], [], [], [], [], [], [], []];

  push(type: ResourceType, x: number, y: number, z: number, rotation: number, scale: number, amount: number, variant: number): void {
    const d = this.data;
    d[7]!.push(variant);
    d[0]!.push(RESOURCE_TYPES.indexOf(type));
    d[1]!.push(x);
    d[2]!.push(y);
    d[3]!.push(z);
    d[4]!.push(rotation);
    d[5]!.push(scale);
    d[6]!.push(amount);
  }

  finish(): ResourceArrays {
    const d = this.data;
    return {
      count: d[0]!.length,
      type: Uint8Array.from(d[0]!),
      x: Float32Array.from(d[1]!),
      y: Float32Array.from(d[2]!),
      z: Float32Array.from(d[3]!),
      rotation: Float32Array.from(d[4]!),
      scale: Float32Array.from(d[5]!),
      amount: Float32Array.from(d[6]!),
      variant: Uint8Array.from(d[7]!),
    };
  }
}

/** Which model variant to use for a new prop (tree species, rock or bush shape). */
type VariantFn = (type: ResourceType, x: number, z: number, height: number, rng: Rng) => number;

/**
 * Tree species mix per region type. Species grow in stands: a smooth noise field
 * picks the dominant species, with some mixing, and high ground turns to pine.
 */
const SPECIES_MIX: Record<RegionType, [number, number][]> = {
  // [species index (pine, broadleaf, birch, palm), weight]
  continental: [[1, 0.5], [0, 0.3], [2, 0.2]],
  riverValley: [[1, 0.55], [2, 0.25], [0, 0.2]],
  highlands: [[0, 0.7], [2, 0.2], [1, 0.1]],
  steppe: [[1, 0.5], [2, 0.5]],
  coast: [[1, 0.4], [0, 0.4], [2, 0.2]],
  archipelago: [[3, 0.6], [1, 0.4]],
  desert: [[3, 1]],
  jungle: [[1, 0.55], [3, 0.45]],
  tundra: [[0, 0.85], [2, 0.15]],
  ocean: [[3, 0.6], [1, 0.4]],
};

function createVariantFn(type: RegionType, seed: number): VariantFn {
  const stands = createNoise2D(createRng(seed ^ 0x5eed));
  const mix = SPECIES_MIX[type];
  return (resource, x, z, height, rng) => {
    if (resource === 'stone') return Math.floor(rng() * 3);
    if (resource === 'food') return Math.floor(rng() * 2);
    if (height > 55 && type !== 'archipelago' && type !== 'ocean' && type !== 'desert') return 0; // pines on high ground
    let roll = rng() < 0.8 ? stands(x / 170, z / 170) * 0.5 + 0.5 : rng();
    for (const [species, weight] of mix) {
      roll -= weight;
      if (roll <= 0) return species;
    }
    return mix[mix.length - 1]![0];
  };
}

function place(field: HeightField, rng: Rng, out: PlacementBuffer, variant: VariantFn, type: ResourceType, x: number, z: number, scaleRange: [number, number], amount: number): void {
  const scale = randRange(rng, scaleRange[0], scaleRange[1]);
  const h = field.heightAt(x, z);
  // Sink slightly so props don't float on slopes.
  out.push(type, x, h - 0.15 * scale, z, rng() * Math.PI * 2, scale, Math.round(amount * scale), variant(type, x, z, h, rng));
}

async function scatter(
  field: HeightField,
  gen: MapGenerator,
  rng: Rng,
  clear: [number, number, number][],
  out: PlacementBuffer,
  variant: VariantFn,
  progress: ProgressFn,
): Promise<void> {
  const blocked = (x: number, z: number) => clear.some(([cx, cz, r]) => (cx - x) ** 2 + (cz - z) ** 2 < r * r);
  const water = gen.waterLevel;
  const passes: {
    type: ResourceType;
    cell: number;
    scale: [number, number];
    amount: number;
    label: string;
    chance: (x: number, z: number, h: number, slope: number) => number;
  }[] = [
    {
      type: 'wood',
      cell: 7,
      scale: [0.75, 1.4],
      amount: 50,
      label: 'Growing forests',
      chance: (x, z, h, slope) => {
        if (slope > 0.8 || h > 95) return 0;
        return (gen.forest(x, z) * 0.9 + 0.012) * gen.treeDensity * (1 - smoothstep(55, 95, h));
      },
    },
    {
      type: 'stone',
      cell: 16,
      scale: [0.6, 2.2],
      amount: 80,
      label: 'Placing stone',
      chance: (_x, _z, h, slope) =>
        (0.015 + smoothstep(0.25, 0.7, slope) * 0.3 + smoothstep(25, 70, h) * 0.12) * gen.rockDensity,
    },
    {
      type: 'food',
      cell: 12,
      scale: [0.8, 1.25],
      amount: 30,
      label: 'Planting berries',
      chance: (x, z, h, slope) => {
        if (slope > 0.45 || h > 45) return 0;
        const edge = gen.forest(x, z);
        return 0.05 * gen.bushDensity * (0.3 + edge * (1 - edge) * 2.4);
      },
    },
  ];

  for (let pi = 0; pi < passes.length; pi++) {
    const pass = passes[pi]!;
    const n = Math.floor(field.size / pass.cell);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -field.half + (i + 0.5 + (rng() - 0.5) * 0.7) * pass.cell;
        const z = -field.half + (j + 0.5 + (rng() - 0.5) * 0.7) * pass.cell;
        const roll = rng();
        if (!field.isInside(x, z, 6)) continue;
        const h = field.heightAt(x, z);
        if (h < water + 0.7) continue;
        if (roll > pass.chance(x, z, h, field.slopeAt(x, z))) continue;
        if (blocked(x, z)) continue;
        place(field, rng, out, variant, pass.type, x, z, pass.scale, pass.amount);
      }
      if (j % 64 === 0) await progress(0.55 + 0.43 * ((pi + j / n) / passes.length), pass.label);
    }
  }
}

/** Guaranteed wood, stone and food within reach of a town site. */
function addStarterResources(field: HeightField, gen: MapGenerator, rng: Rng, s: Vector3, out: PlacementBuffer, variant: VariantFn): void {
  const cluster = (type: ResourceType, angle: number, dist: number, radius: number, count: number, scale: [number, number], amount: number) => {
    const cx = s.x + Math.cos(angle) * dist;
    const cz = s.z + Math.sin(angle) * dist;
    let placed = 0;
    for (let k = 0; k < count * 12 && placed < count; k++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * radius;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (!field.isInside(x, z, 6) || field.heightAt(x, z) < gen.waterLevel + 0.7) continue;
      place(field, rng, out, variant, type, x, z, scale, amount);
      placed++;
    }
  };
  const a = rng() * Math.PI * 2;
  cluster('stone', a, 62, 9, 9, [0.8, 1.7], 80);
  cluster('food', a + 2.1, 55, 8, 8, [0.9, 1.2], 30);
  cluster('wood', a + 4.2, 75, 22, 40, [0.8, 1.3], 50);
}

// ------------------------------------------------------------ low-resolution regions (main thread)

/**
 * A cheap stand-in for a region that isn't in focus: one mesh on a coarse grid
 * (e.g. 32 m or 64 m), with skirts so it meets its neighbours without gaps.
 */
export function buildLowResGeometry(terrain: RegionTerrain, regionSize: number, cells: number): BufferGeometry {
  const half = regionSize / 2;
  const step = regionSize / cells;
  const side = cells + 1;
  const heights = new Float32Array(side * side);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) heights[j * side + i] = terrain.height(-half + i * step, -half + j * step);
  }
  const h = (i: number, j: number) => heights[Math.min(cells, Math.max(0, j)) * side + Math.min(cells, Math.max(0, i))]!;

  const total = side * side + 4 * side;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const normal = new Vector3();
  const color = new Color();
  const write = (v: number, i: number, j: number, drop: number) => {
    const x = -half + i * step;
    const z = -half + j * step;
    const y = h(i, j);
    normal.set(h(i - 1, j) - h(i + 1, j), 2 * step, h(i, j - 1) - h(i, j + 1)).normalize();
    terrain.color(x, y, z, normal, color);
    positions.set([x, y - drop, z], v * 3);
    normals.set([normal.x, normal.y, normal.z], v * 3);
    colors.set([color.r, color.g, color.b], v * 3);
  };
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) write(j * side + i, i, j, 0);

  const edges: [number, number][][] = [[], [], [], []];
  let s = side * side;
  for (let k = 0; k < side; k++) {
    ([[k, 0], [k, cells], [0, k], [cells, k]] as [number, number][]).forEach(([i, j], e) => {
      write(s, i, j, 60);
      edges[e]!.push([j * side + i, s]);
      s++;
    });
  }

  const indices: number[] = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * side + i;
      indices.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  }
  for (const edge of edges) {
    for (let k = 0; k < cells; k++) {
      const [g0, s0] = edge[k]!;
      const [g1, s1] = edge[k + 1]!;
      indices.push(g0, s0, g1, g1, s0, s1);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
