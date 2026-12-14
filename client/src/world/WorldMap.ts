import {
  Color,
  CylinderGeometry,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
} from 'three';
import { createNoise2D } from 'simplex-noise';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getMapSize,
  type BuildingType,
  type EmpireId,
  type MatchSettings,
  type ResourceType,
} from '@empire/shared';
import { createRng, randRange, smoothstep, type Rng } from '../core/rng';
import { HeightField } from './HeightField';
import { createMapGenerator, type MapGenerator } from './mapTypes';
import {
  createBerryBushGeometry,
  createFirePitGeometry,
  createHutGeometry,
  createRockGeometry,
  createStorageGeometry,
  createTreeGeometry,
  propMaterial,
} from './props';
import { ResourceField, type ResourcePlacement } from './ResourceField';
import { TerrainRenderer } from './TerrainRenderer';

export interface WorldPlayer {
  slot: number;
  name: string;
  color: string;
  empireId: EmpireId;
}

export interface WorldConfig {
  settings: MatchSettings;
  players: WorldPlayer[];
}

export interface PlacedBuilding {
  type: BuildingType;
  owner: number;
  position: Vector3;
  rotationY: number;
}

/** Report generation progress (0..1). Awaiting it lets the browser redraw the loading screen. */
export type ProgressFn = (fraction: number, label: string) => Promise<void>;

/** Radius kept clear of trees and rocks around each town site. */
const TOWN_CLEAR_RADIUS = 46;

const VILLAGE_LAYOUT: { type: BuildingType; x: number; z: number }[] = [
  { type: 'firePit', x: 0, z: 0 },
  { type: 'storage', x: 7, z: -5 },
  { type: 'hut', x: -8, z: -3 },
  { type: 'hut', x: -3, z: 8 },
  { type: 'hut', x: 6, z: 7 },
];

/**
 * A complete generated world: terrain, water, resources and each player's
 * starting village. Built from MatchSettings alone, so every player in a
 * multiplayer match gets an identical map.
 */
export class WorldMap {
  readonly group = new Group();
  readonly buildings: PlacedBuilding[] = [];

  private constructor(
    readonly settings: MatchSettings,
    readonly field: HeightField,
    readonly gen: MapGenerator,
    /** One town site per possible player slot, even unused ones. */
    readonly starts: Vector3[],
    readonly terrain: TerrainRenderer,
    readonly resources: ResourceField,
    readonly disposables: { dispose(): void }[],
  ) {
    this.group.name = 'world';
    this.group.add(terrain.group, resources.group);
  }

  get size(): number {
    return this.field.size;
  }

  get waterLevel(): number {
    return this.gen.waterLevel;
  }

  static async generate(config: WorldConfig, progress: ProgressFn): Promise<WorldMap> {
    const { settings } = config;
    const size = getMapSize(settings.mapSize);
    const field = new HeightField(size.meters, size.cellSize);
    const gen = createMapGenerator(settings.mapType, settings.seed, field.half);

    // 1. Shape the land.
    await progress(0.02, 'Shaping the land');
    const w = field.cells + 1;
    for (let j = 0; j < w; j++) {
      const z = field.coord(j);
      for (let i = 0; i < w; i++) field.heights[j * w + i] = gen.height(field.coord(i), z);
      if (j % 48 === 0) await progress(0.02 + 0.43 * (j / w), 'Shaping the land');
    }

    // 2. Town sites for every possible player.
    await progress(0.46, 'Choosing town sites');
    const starts = findStarts(field, gen, size.maxPlayers, settings.seed);
    for (const s of starts) s.y = field.flatten(s.x, s.z, 34, 30, gen.waterLevel + 2.5);

    // 3. Forests, rocks and berries.
    const rng = createRng(settings.seed ^ 0x2545f491);
    const placements: ResourcePlacement[] = [];
    await scatter(field, gen, rng, starts, placements, progress);
    for (const s of starts) addStarterResources(field, gen, rng, s, placements);

    // 4. Meshes.
    await progress(0.88, 'Building the world');
    const geometries: Record<ResourceType, BufferGeometry> = {
      wood: createTreeGeometry(),
      stone: createRockGeometry(),
      food: createBerryBushGeometry(),
    };
    const colorNoise = createNoise2D(createRng(settings.seed + 77));
    const p = gen.palette;
    const terrain = new TerrainRenderer(field, (x, y, z, normal, out) => {
      const patch = colorNoise(x / 60, z / 60) * 0.5 + 0.5;
      out.copy(p.grassLight).lerp(p.grassDark, patch);
      out.lerp(p.dirt, smoothstep(0.72, 0.95, colorNoise(x / 25 + 31, z / 25 - 17) * 0.5 + 0.5) * 0.55);
      const flat = normal.y;
      const land = smoothstep(gen.waterLevel + 0.4, gen.waterLevel + 1.6, y);
      out.lerp(p.forestFloor, gen.forest(x, z) * Math.min(1, gen.treeDensity) * 0.65 * smoothstep(0.75, 0.9, flat) * land);
      out.lerp(p.rock, smoothstep(0.86, 0.68, flat));
      out.lerp(p.peak, smoothstep(70, 105, y) * smoothstep(0.6, 0.85, flat));
      out.lerp(p.sand, 1 - land);
      return out;
    });
    const resources = new ResourceField(placements, geometries, field.size, terrain.chunkWorldSize);
    const water = createWater(field.size, gen.waterLevel, gen.edge === 'ocean');
    const horizon =
      gen.edge === 'mountains'
        ? createHorizon(field.size, p.grassDark.clone().lerp(p.rock, 0.55), 38)
        : createSeabed(field.size, p.sand);

    const world = new WorldMap(settings, field, gen, starts, terrain, resources, [
      terrain,
      resources,
      { dispose: () => Object.values(geometries).forEach((g) => g.dispose()) },
      { dispose: () => { water.geometry.dispose(); water.material.dispose(); } },
    ]);
    world.group.add(water);
    world.group.add(horizon);
    world.disposables.push({ dispose: () => { horizon.geometry.dispose(); horizon.material.dispose(); } });

    // 5. Villages for the players in this match.
    await progress(0.95, 'Raising villages');
    for (const player of config.players) {
      const start = starts[player.slot];
      if (start) world.buildVillage(start, player);
    }
    await progress(1, 'Ready');
    return world;
  }

  /** Per-frame: terrain detail and resource visibility around the camera. */
  update(camera: Camera, drawDistance: number): void {
    this.terrain.update(camera.position);
    this.resources.update(camera.position, drawDistance);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }

  private buildVillage(start: Vector3, player: WorldPlayer): void {
    const geometries: Record<BuildingType, BufferGeometry> = {
      hut: createHutGeometry(),
      firePit: createFirePitGeometry(),
      storage: createStorageGeometry(),
    };
    this.disposables.push({ dispose: () => Object.values(geometries).forEach((g) => g.dispose()) });

    for (const { type, x, z } of VILLAGE_LAYOUT) {
      const wx = start.x + x;
      const wz = start.z + z;
      const position = new Vector3(wx, this.field.heightAt(wx, wz), wz);
      const rotationY = type === 'firePit' ? 0 : Math.atan2(-x, -z);
      const mesh = new Mesh(geometries[type], propMaterial);
      mesh.position.copy(position);
      mesh.rotation.y = rotationY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `${type}:${player.slot}`;
      this.group.add(mesh);
      this.buildings.push({ type, owner: player.slot, position, rotationY });
    }

    // A banner in the player's colour.
    const bannerMaterial = new MeshStandardMaterial({ color: new Color(player.color), roughness: 0.7 });
    const poleGeometry = new CylinderGeometry(0.07, 0.09, 5, 6).translate(0, 2.5, 0);
    const flagGeometry = new BoxGeometry(1.4, 0.9, 0.05).translate(0.75, 4.4, 0);
    const pole = new Mesh(poleGeometry, propMaterial);
    const flag = new Mesh(flagGeometry, bannerMaterial);
    const bx = start.x + 3;
    const bz = start.z - 2;
    const by = this.field.heightAt(bx, bz);
    for (const m of [pole, flag]) {
      m.position.set(bx, by, bz);
      m.castShadow = true;
      this.group.add(m);
    }
    this.disposables.push({
      dispose: () => {
        bannerMaterial.dispose();
        poleGeometry.dispose();
        flagGeometry.dispose();
      },
    });
  }
}

// ------------------------------------------------------------ town sites

function findStarts(field: HeightField, gen: MapGenerator, count: number, seed: number): Vector3[] {
  const rng = createRng(seed ^ 0x51ed270b);
  const half = field.half;
  const ring = half * (count <= 2 ? 0.5 : 0.58);
  const angle0 = rng() * Math.PI * 2;
  const starts: Vector3[] = [];

  const siteScore = (x: number, z: number): number => {
    if (!field.isInside(x, z, 140)) return Infinity;
    const h = field.heightAt(x, z);
    if (h < gen.waterLevel + 2) return Infinity;
    let slope = 0;
    let dry = 0;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const sx = x + Math.cos(ang) * 30;
      const sz = z + Math.sin(ang) * 30;
      slope += field.slopeAt(sx, sz);
      if (field.heightAt(sx, sz) > gen.waterLevel + 1) dry++;
    }
    if (dry < 7) return Infinity;
    for (const s of starts) {
      if (Math.hypot(s.x - x, s.z - z) < half * 0.45) return Infinity;
    }
    return slope / 8 + Math.max(0, h - 45) * 0.02;
  };

  for (let i = 0; i < count; i++) {
    const ang = angle0 + (i / count) * Math.PI * 2;
    const bx = Math.cos(ang) * ring;
    const bz = Math.sin(ang) * ring;
    let best = new Vector3(bx, 0, bz);
    let bestScore = Infinity;
    for (let k = 0; k < 400; k++) {
      const r = Math.sqrt(k / 400) * half * 0.32;
      const a = k * 2.39996; // golden angle spiral
      const x = bx + Math.cos(a) * r;
      const z = bz + Math.sin(a) * r;
      const score = siteScore(x, z) + (r / half) * 0.3;
      if (score < bestScore) {
        bestScore = score;
        best = new Vector3(x, 0, z);
      }
    }
    best.y = field.heightAt(best.x, best.z);
    starts.push(best);
  }
  return starts;
}

// ------------------------------------------------------------ resources

async function scatter(
  field: HeightField,
  gen: MapGenerator,
  rng: Rng,
  starts: Vector3[],
  out: ResourcePlacement[],
  progress: ProgressFn,
): Promise<void> {
  const nearTown = (x: number, z: number) =>
    starts.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < TOWN_CLEAR_RADIUS * TOWN_CLEAR_RADIUS);
  const water = gen.waterLevel;

  const passes: {
    type: ResourceType;
    cell: number;
    scale: [number, number];
    amount: number;
    chance: (x: number, z: number, h: number, slope: number) => number;
    label: string;
  }[] = [
    {
      type: 'wood',
      cell: 6,
      scale: [0.75, 1.4],
      amount: 50,
      label: 'Growing forests',
      chance: (x, z, h, slope) => {
        if (slope > 0.8 || h > 95) return 0;
        const altitude = 1 - smoothstep(55, 95, h);
        return (gen.forest(x, z) * 0.9 + 0.012) * gen.treeDensity * altitude;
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

  const total = passes.length;
  for (let pi = 0; pi < total; pi++) {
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
        const slope = field.slopeAt(x, z);
        if (roll > pass.chance(x, z, h, slope)) continue;
        if (nearTown(x, z)) continue;
        out.push(makePlacement(field, rng, pass.type, x, z, pass.scale, pass.amount));
      }
      if (j % 64 === 0) await progress(0.48 + 0.38 * ((pi + j / n) / total), pass.label);
    }
  }
}

/** Guaranteed wood, stone and food within reach of every town site. */
function addStarterResources(field: HeightField, gen: MapGenerator, rng: Rng, s: Vector3, out: ResourcePlacement[]): void {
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
      out.push(makePlacement(field, rng, type, x, z, scale, amount));
      placed++;
    }
  };
  const a = rng() * Math.PI * 2;
  cluster('stone', a, 62, 9, 9, [0.8, 1.7], 80);
  cluster('food', a + 2.1, 55, 8, 8, [0.9, 1.2], 30);
  cluster('wood', a + 4.2, 75, 22, 40, [0.8, 1.3], 50);
}

function makePlacement(
  field: HeightField,
  rng: Rng,
  type: ResourceType,
  x: number,
  z: number,
  scaleRange: [number, number],
  amount: number,
): ResourcePlacement {
  const scale = randRange(rng, scaleRange[0], scaleRange[1]);
  return {
    type,
    x,
    // Sink slightly so props don't float on slopes.
    y: field.heightAt(x, z) - 0.15 * scale,
    z,
    rotationY: rng() * Math.PI * 2,
    scale,
    amount: Math.round(amount * scale),
  };
}

// ------------------------------------------------------------ water and horizon

/**
 * Distant highlands around a mountain-ringed map: a square frame of ground at
 * about the height of the rim, fading into the fog, so the map doesn't end in a cliff.
 */
function createHorizon(size: number, color: Color, y: number): Mesh<BufferGeometry, MeshStandardMaterial> {
  const half = size / 2;
  const outer = size * 3;
  const parts = [
    new PlaneGeometry(outer * 2, outer - half).rotateX(-Math.PI / 2).translate(0, y, -(half + (outer - half) / 2)),
    new PlaneGeometry(outer * 2, outer - half).rotateX(-Math.PI / 2).translate(0, y, half + (outer - half) / 2),
    new PlaneGeometry(outer - half, size).rotateX(-Math.PI / 2).translate(-(half + (outer - half) / 2), y, 0),
    new PlaneGeometry(outer - half, size).rotateX(-Math.PI / 2).translate(half + (outer - half) / 2, y, 0),
  ];
  const geometry = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  const material = new MeshStandardMaterial({ color, roughness: 1 });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'horizon';
  return mesh;
}

/** Sea floor beyond an ocean map's edge, so the open sea looks the same as the coast. */
function createSeabed(size: number, sand: Color): Mesh<BufferGeometry, MeshStandardMaterial> {
  const geometry: BufferGeometry = new PlaneGeometry(size * 6, size * 6).rotateX(-Math.PI / 2).translate(0, -14.5, 0);
  const material = new MeshStandardMaterial({ color: sand.clone().multiplyScalar(0.55), roughness: 1 });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'seabed';
  return mesh;
}

/** Lakes and rivers fill the map; ocean maps extend the sea to the horizon. */
function createWater(size: number, level: number, ocean: boolean): Mesh<PlaneGeometry, MeshStandardMaterial> {
  const extent = ocean ? size * 6 : size;
  const geometry = new PlaneGeometry(extent, extent).rotateX(-Math.PI / 2);
  const material = new MeshStandardMaterial({
    color: 0x3f86c2,
    transparent: true,
    opacity: 0.84,
    roughness: 0.12,
    metalness: 0.1,
  });
  const water = new Mesh(geometry, material);
  water.position.y = level;
  water.receiveShadow = true;
  water.name = 'water';
  return water;
}

