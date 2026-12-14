import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { createNoise2D } from 'simplex-noise';
import { BUILDING_DEFS, type BuildingType, type ResourceType } from '@empire/shared';
import type { Components } from '../core/components';
import type { World } from '../core/ecs';
import type { GameState } from '../core/GameState';
import { createRng, randRange, smoothstep, type Rng } from '../core/rng';
import {
  createBerryBushGeometry,
  createFirePitGeometry,
  createHutGeometry,
  createRockGeometry,
  createStorageGeometry,
  createTreeGeometry,
  propMaterial,
} from './props';
import { Terrain } from './Terrain';

export interface StoneAgeMapOptions {
  seed: number;
  size?: number;
}

interface Placement {
  position: Vector3;
  rotationY: number;
  scale: number;
}

const VILLAGE_CLEAR_RADIUS = 20;
const UP = new Vector3(0, 1, 0);

/**
 * The first map: a valley with a starting village, forests, rocky hills,
 * berry bushes and a lake. Everything is generated from the seed, so the
 * same seed always produces the same map (important for multiplayer).
 */
export class StoneAgeMap {
  readonly terrain: Terrain;
  readonly villageCenter = new Vector3();
  /** Instanced meshes per resource type, so gathering can hide a single tree/rock. */
  readonly resourceMeshes = new Map<ResourceType, InstancedMesh>();

  private readonly rng: Rng;
  private readonly occupied = new Map<string, number>();
  private readonly cellSize = 2;

  constructor(private readonly options: StoneAgeMapOptions) {
    const size = options.size ?? 280;
    this.rng = createRng(options.seed ^ 0x9e3779b9);
    this.terrain = new Terrain({ size, segments: 180, seed: options.seed, waterLevel: 0 });
  }

  build(scene: Scene, world: World, components: Components, state: GameState): void {
    scene.add(this.terrain.mesh);
    scene.add(this.createWater());

    this.villageCenter.set(0, this.terrain.heightAt(0, 0), 0);
    this.placeVillage(scene, world, components, state);

    const treeGeometry = createTreeGeometry();
    const rockGeometry = createRockGeometry();
    const bushGeometry = createBerryBushGeometry();

    const forest = createNoise2D(createRng(this.options.seed + 1));
    this.scatter(world, components, 'wood', treeGeometry, {
      max: 1600,
      attempts: 22000,
      spacing: 2.6,
      scale: [0.75, 1.35],
      amount: 50,
      chance: (x, z, h, slope) => {
        if (h > 30 || slope > 0.75) return 0;
        const density = forest(x * 0.018, z * 0.018) * 0.5 + 0.5;
        return smoothstep(0.35, 0.8, density) * 0.95 + 0.02;
      },
    });

    this.scatter(world, components, 'stone', rockGeometry, {
      max: 320,
      attempts: 9000,
      spacing: 3,
      scale: [0.6, 1.9],
      amount: 80,
      chance: (_x, _z, h, slope) => 0.02 + smoothstep(0.2, 0.6, slope) * 0.35 + smoothstep(8, 18, h) * 0.15,
    });
    // A guaranteed rock outcrop close to the village for early stone.
    this.scatterCluster(world, components, 'stone', rockGeometry, new Vector3(-30, 0, 18), 7, 9, [0.8, 1.6], 80);

    const bushes = createNoise2D(createRng(this.options.seed + 2));
    this.scatter(world, components, 'food', bushGeometry, {
      max: 160,
      attempts: 8000,
      spacing: 2.5,
      scale: [0.8, 1.2],
      amount: 30,
      chance: (x, z, h, slope) => {
        if (h > 16 || slope > 0.4) return 0;
        return smoothstep(0.55, 0.85, bushes(x * 0.03, z * 0.03) * 0.5 + 0.5) * 0.5;
      },
    });
    // Berries near the village so the first villagers can eat.
    this.scatterCluster(world, components, 'food', bushGeometry, new Vector3(26, 0, 22), 8, 7, [0.9, 1.2], 30);

    this.finalizeInstances(scene);
  }

  // ------------------------------------------------------------ village

  private placeVillage(scene: Scene, world: World, c: Components, state: GameState): void {
    const geometries: Record<BuildingType, BufferGeometry> = {
      hut: createHutGeometry(),
      firePit: createFirePitGeometry(),
      storage: createStorageGeometry(),
    };

    const layout: { type: BuildingType; x: number; z: number }[] = [
      { type: 'firePit', x: 0, z: 0 },
      { type: 'storage', x: 7, z: -5 },
      { type: 'hut', x: -8, z: -3 },
      { type: 'hut', x: -3, z: 8 },
      { type: 'hut', x: 6, z: 7 },
    ];

    for (const { type, x, z } of layout) {
      const y = this.terrain.heightAt(x, z);
      const position = new Vector3(x, y, z);
      // Face the fire pit.
      const rotationY = type === 'firePit' ? 0 : Math.atan2(-x, -z);
      const mesh = new Mesh(geometries[type], propMaterial);
      mesh.position.copy(position);
      mesh.rotation.y = rotationY;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = type;
      scene.add(mesh);

      const entity = world.createEntity();
      c.transform.set(entity, { position, rotationY, scale: 1 });
      c.building.set(entity, { type });
      this.occupy(x, z, BUILDING_DEFS[type].footprintRadius);
      state.housingCapacity += BUILDING_DEFS[type].housing;
    }
    state.emitChange();
  }

  // ------------------------------------------------------------ resources

  private readonly pending = new Map<ResourceType, { geometry: BufferGeometry; placements: Placement[] }>();

  private addPlacement(type: ResourceType, geometry: BufferGeometry, placement: Placement): number {
    let bucket = this.pending.get(type);
    if (!bucket) {
      bucket = { geometry, placements: [] };
      this.pending.set(type, bucket);
    }
    bucket.placements.push(placement);
    return bucket.placements.length - 1;
  }

  private scatter(
    world: World,
    c: Components,
    type: ResourceType,
    geometry: BufferGeometry,
    opts: {
      max: number;
      attempts: number;
      spacing: number;
      scale: [number, number];
      amount: number;
      chance: (x: number, z: number, height: number, slope: number) => number;
    },
  ): void {
    const half = this.terrain.size / 2 - 4;
    let placed = 0;
    for (let i = 0; i < opts.attempts && placed < opts.max; i++) {
      const x = randRange(this.rng, -half, half);
      const z = randRange(this.rng, -half, half);
      if (Math.hypot(x, z) < VILLAGE_CLEAR_RADIUS) continue;
      const h = this.terrain.heightAt(x, z);
      if (h < this.terrain.waterLevel + 0.6) continue;
      const slope = this.terrain.slopeAt(x, z);
      if (this.rng() > opts.chance(x, z, h, slope)) continue;
      if (!this.isFree(x, z, opts.spacing)) continue;

      this.place(world, c, type, geometry, x, z, randRange(this.rng, opts.scale[0], opts.scale[1]), opts.amount, opts.spacing);
      placed++;
    }
  }

  private scatterCluster(
    world: World,
    c: Components,
    type: ResourceType,
    geometry: BufferGeometry,
    center: Vector3,
    radius: number,
    count: number,
    scale: [number, number],
    amount: number,
  ): void {
    let placed = 0;
    for (let i = 0; i < count * 20 && placed < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * radius;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      if (this.terrain.heightAt(x, z) < this.terrain.waterLevel + 0.6) continue;
      if (!this.isFree(x, z, 2.2)) continue;
      this.place(world, c, type, geometry, x, z, randRange(this.rng, scale[0], scale[1]), amount, 2.2);
      placed++;
    }
  }

  private place(
    world: World,
    c: Components,
    type: ResourceType,
    geometry: BufferGeometry,
    x: number,
    z: number,
    scale: number,
    amount: number,
    spacing: number,
  ): void {
    // Sink slightly so props don't float on slopes.
    const position = new Vector3(x, this.terrain.heightAt(x, z) - 0.15 * scale, z);
    const rotationY = this.rng() * Math.PI * 2;
    const instanceIndex = this.addPlacement(type, geometry, { position, rotationY, scale });

    const entity = world.createEntity();
    c.transform.set(entity, { position, rotationY, scale });
    c.resourceNode.set(entity, { type, amount: Math.round(amount * scale), instanceIndex });
    this.occupy(x, z, spacing / 2);
  }

  private finalizeInstances(scene: Scene): void {
    const matrix = new Matrix4();
    const quaternion = new Quaternion();
    const scaleVec = new Vector3();
    for (const [type, { geometry, placements }] of this.pending) {
      const mesh = new InstancedMesh(geometry, propMaterial, placements.length);
      placements.forEach((p, i) => {
        quaternion.setFromAxisAngle(UP, p.rotationY);
        scaleVec.setScalar(p.scale);
        matrix.compose(p.position, quaternion, scaleVec);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `resources:${type}`;
      scene.add(mesh);
      this.resourceMeshes.set(type, mesh);
    }
    this.pending.clear();
  }

  // ------------------------------------------------------------ spacing grid

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private occupy(x: number, z: number, radius: number): void {
    const r = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        this.occupied.set(this.key(cx + dx, cz + dz), 1);
      }
    }
  }

  private isFree(x: number, z: number, spacing: number): boolean {
    const r = Math.max(0, Math.ceil(spacing / 2 / this.cellSize) - 1);
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (this.occupied.has(this.key(cx + dx, cz + dz))) return false;
      }
    }
    return true;
  }

  // ------------------------------------------------------------ water

  private createWater(): Mesh {
    const size = this.terrain.size * 1.2;
    const geometry = new PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    const material = new MeshStandardMaterial({
      color: 0x3f86c2,
      transparent: true,
      opacity: 0.82,
      roughness: 0.15,
      metalness: 0.1,
    });
    const water = new Mesh(geometry, material);
    water.position.y = this.terrain.waterLevel;
    water.receiveShadow = true;
    water.name = 'water';
    return water;
  }
}
