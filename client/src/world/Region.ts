import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMapSize, type BuildingType, type EmpireId, type ResourceType } from '@empire/shared';
import { applyFogOfWar, bindFog, createFogUniforms, FogGrid } from './fogOfWar';
import { HeightField } from './HeightField';
import {
  createFirePitGeometry,
  createHutGeometry,
  createPropLibrary,
  createStorageGeometry,
  propMaterial,
  type PropLod,
} from './props';
import { buildLowResGeometry, createRegionTerrain, type RegionData, type RegionTerrain } from './regionGen';
import { Obstacles } from './Obstacles';
import { ResourceField } from './ResourceField';
import { createDepthTexture, createWater } from './water';
import { TerrainRenderer } from './TerrainRenderer';
import type { Gate, RegionInfo, WorldLayout } from './WorldLayout';

export interface WorldPlayer {
  slot: number;
  name: string;
  color: string;
  empireId: EmpireId;
}

export interface PlacedBuilding {
  type: BuildingType;
  owner: number;
  /** Local position within the region. */
  position: Vector3;
  rotationY: number;
}

const VILLAGE_LAYOUT: { type: BuildingType; x: number; z: number }[] = [
  { type: 'firePit', x: 0, z: 0 },
  { type: 'storage', x: 7, z: -5 },
  { type: 'hut', x: -8, z: -3 },
  { type: 'hut', x: -3, z: 8 },
  { type: 'hut', x: 6, z: 7 },
];

/** Shared prop geometries (trees, rocks, buildings), created once. */
let sharedGeometries: { resources: Record<ResourceType, PropLod[]>; buildings: Record<BuildingType, BufferGeometry> } | null = null;
function geometries() {
  sharedGeometries ??= {
    resources: createPropLibrary(),
    buildings: { hut: createHutGeometry(), firePit: createFirePitGeometry(), storage: createStorageGeometry() },
  };
  return sharedGeometries;
}

/**
 * One region of the global world. Always has fog-of-war state; has a cheap
 * low-resolution mesh while it's near the focus, and full detail (terrain
 * chunks, every tree and rock, villages, gates) while it's in focus or cached.
 */
export class Region {
  /**
   * Where the region is drawn. The world wraps around, so a region near the edge
   * may be drawn on either side of the focused region; this is updated when the
   * focus changes. Local coordinates are relative to this point.
   */
  readonly offset: Vector3;
  readonly fog: FogGrid;
  readonly fogUniforms = createFogUniforms();
  readonly gates: Gate[];
  /** Places revealed by scouting parties (local coordinates), kept visible. */
  readonly scoutPoints: [number, number][] = [];
  full: RegionFull | null = null;

  private terrainFns: RegionTerrain | null = null;
  private lowRes: { group: Group; cells: number; material: MeshStandardMaterial; water: { dispose(): void } } | null = null;
  private readonly lowResGeometries = new Map<number, BufferGeometry>();

  constructor(
    readonly layout: WorldLayout,
    readonly info: RegionInfo,
  ) {
    this.offset = new Vector3(info.cx, 0, info.cz);
    this.fog = new FogGrid(layout.regionSize);
    this.fog.commit();
    bindFog(this.fogUniforms, this.fog, info.cx, info.cz);
    this.gates = layout.gates(info);
  }

  get terrain(): RegionTerrain {
    this.terrainFns ??= createRegionTerrain(this.layout, this.info);
    return this.terrainFns;
  }

  /** Move where the region is drawn (wrap-around), keeping its meshes and fog in step. */
  setDisplay(x: number, z: number): void {
    this.offset.set(x, 0, z);
    this.full?.group.position.copy(this.offset);
    this.lowRes?.group.position.copy(this.offset);
    bindFog(this.fogUniforms, this.fog, x, z);
  }

  /** Ground height at a local position: exact when loaded, else from the height function. */
  heightAt(lx: number, lz: number): number {
    return this.full ? this.full.field.heightAt(lx, lz) : this.terrain.height(lx, lz);
  }

  /** Local position to world position (on the ground, or the water surface). */
  toWorld(lx: number, lz: number, out = new Vector3()): Vector3 {
    return out.set(lx + this.offset.x, Math.max(this.terrain.gen.waterLevel, this.heightAt(lx, lz)), lz + this.offset.z);
  }

  contains(gx: number, gz: number): boolean {
    const h = this.layout.half;
    return Math.abs(gx - this.offset.x) <= h && Math.abs(gz - this.offset.z) <= h;
  }

  /** The low-resolution stand-in, built (or rebuilt at another resolution) on demand. */
  lowResGroup(cells: number): Group {
    if (this.lowRes && this.lowRes.cells === cells) return this.lowRes.group;
    let geometry = this.lowResGeometries.get(cells);
    if (!geometry) {
      geometry = buildLowResGeometry(this.terrain, this.layout.regionSize, cells);
      this.lowResGeometries.set(cells, geometry);
    }
    if (!this.lowRes) {
      const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
      applyFogOfWar(material, this.fogUniforms, { groundDetail: true });
      const group = new Group();
      group.name = `lowres:${this.info.code}`;
      group.position.copy(this.offset);
      const ground = new Mesh(geometry, material);
      ground.name = 'ground';
      const terrain = this.terrain;
      const depth = createDepthTexture((x, z) => terrain.height(x, z), this.layout.regionSize, 96, terrain.gen.waterLevel);
      const water = createWater({
        size: this.layout.regionSize,
        segments: 32,
        waveScale: waveScaleFor(this.info.type),
        depth,
        fog: this.fogUniforms,
        level: terrain.gen.waterLevel,
      });
      group.add(ground, water);
      this.lowRes = {
        group,
        cells,
        material,
        water: { dispose: () => { depth.dispose(); water.material.dispose(); } },
      };
    } else {
      (this.lowRes.group.getObjectByName('ground') as Mesh).geometry = geometry;
      this.lowRes.cells = cells;
    }
    return this.lowRes.group;
  }

  hasLowRes(cells: number): boolean {
    return this.lowResGeometries.has(cells);
  }

  /** Build full detail from generated data. */
  buildFull(data: RegionData, players: WorldPlayer[]): RegionFull {
    this.full?.dispose();
    this.full = new RegionFull(this, data, players);
    return this.full;
  }

  disposeFull(): void {
    this.full?.dispose();
    this.full = null;
  }

  dispose(): void {
    this.disposeFull();
    for (const g of this.lowResGeometries.values()) g.dispose();
    this.lowRes?.material.dispose();
    this.lowRes?.water.dispose();
    this.fog.dispose();
  }
}

/** Everything drawn for a region in full detail. */
export class RegionFull {
  readonly group = new Group();
  readonly field: HeightField;
  readonly terrain: TerrainRenderer;
  readonly resources: ResourceField;
  readonly start: Vector3 | null;
  readonly buildings: PlacedBuilding[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly localCamera = new Vector3();
  private obstacleGrid: Obstacles | null = null;

  /** Trees, rocks and buildings to walk around (built on first use). */
  get obstacles(): Obstacles {
    this.obstacleGrid ??= new Obstacles(this.resources.data, this.buildings);
    return this.obstacleGrid;
  }

  constructor(
    readonly region: Region,
    data: RegionData,
    players: WorldPlayer[],
  ) {
    const layout = region.layout;
    const info = region.info;
    this.group.name = `region:${info.code}`;
    this.group.position.copy(region.offset);
    this.field = new HeightField(layout.regionSize, getMapSize(layout.settings.mapSize).cellSize, data.heights);
    this.start = data.start ? new Vector3(...data.start) : null;

    const terrainFns = region.terrain;
    this.terrain = new TerrainRenderer(this.field, terrainFns.color);
    applyFogOfWar(this.terrain.material, region.fogUniforms, { groundDetail: true });
    this.resources = new ResourceField(data.resources, geometries().resources, layout.regionSize, this.terrain.chunkWorldSize);

    const field = this.field;
    const depth = createDepthTexture((x, z) => field.heightAt(x, z), layout.regionSize, 256, terrainFns.gen.waterLevel);
    const water = createWater({
      size: layout.regionSize,
      segments: 320,
      waveScale: waveScaleFor(info.type),
      depth,
      fog: region.fogUniforms,
      level: terrainFns.gen.waterLevel,
    });

    this.group.add(this.terrain.group, this.resources.group, water);
    this.disposables.push(this.terrain, this.resources, depth, water.material);

    for (const gate of region.gates) this.addGateMarker(gate);

    const owner = players.find((p) => p.slot === info.homeOf);
    if (owner && this.start) this.buildVillage(this.start, owner);
  }

  /** Per-frame: terrain detail and resource visibility around the camera. */
  update(cameraWorld: Vector3, drawDistance: number): void {
    this.terrain.update(this.localCamera.copy(cameraWorld).sub(this.region.offset));
    this.resources.update(cameraWorld, this.region.offset, drawDistance);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }

  private addGateMarker(gate: Gate): void {
    const ground = this.field.heightAt(gate.x, gate.z);
    const water = this.region.terrain.gen.waterLevel;
    const y = Math.max(ground, water);
    const across = gate.side === 'east' || gate.side === 'west'; // road runs along X
    let parts: BufferGeometry[];
    let color = 0x9a8f7c;
    switch (gate.kind) {
      case 'mountains':
      case 'hills':
        // A stone arch over the pass.
        parts = [
          new BoxGeometry(2.4, 14, 2.4).translate(0, 7, -11),
          new BoxGeometry(2.4, 14, 2.4).translate(0, 7, 11),
          new BoxGeometry(3.2, 2.2, 26).translate(0, 14.6, 0),
        ];
        break;
      case 'sea':
      case 'ocean':
        // A beacon tower on the water.
        parts = [
          new CylinderGeometry(2.2, 3, 4, 10).translate(0, 1, 0),
          new CylinderGeometry(1.2, 1.8, 16, 10).translate(0, 11, 0),
          new CylinderGeometry(2.2, 2.2, 1.4, 10).translate(0, 19.5, 0),
        ];
        color = 0xd8d2c4;
        break;
      default:
        // Waymarker posts for open country and river fords.
        parts = [
          new BoxGeometry(1.6, 9, 1.6).translate(0, 4.5, -8),
          new BoxGeometry(1.6, 9, 1.6).translate(0, 4.5, 8),
          new BoxGeometry(1.2, 1.2, 1.2).translate(0, 9.6, -8),
          new BoxGeometry(1.2, 1.2, 1.2).translate(0, 9.6, 8),
        ];
        color = 0x7d6a52;
    }
    const markerGeometry = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    const markerMaterial = new MeshStandardMaterial({ color, roughness: 0.9 });
    applyFogOfWar(markerMaterial, this.region.fogUniforms);
    const marker = new Mesh(markerGeometry, markerMaterial);
    marker.position.set(gate.x, gate.kind === 'ocean' || gate.kind === 'sea' ? y - 1 : y, gate.z);
    marker.rotation.y = across ? 0 : Math.PI / 2;
    marker.castShadow = true;

    // A tall soft beam so gates can be found from far away.
    const beamGeometry = new CylinderGeometry(5, 5, 160, 16, 1, true).translate(0, 80, 0);
    const beamColor = gate.kind === 'ocean' || gate.kind === 'sea' ? 0x7fd3ff : gate.kind === 'river' ? 0x9fe6c8 : 0xffcf7a;
    const beamMaterial = new MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.16,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const beam = new Mesh(beamGeometry, beamMaterial);
    beam.position.set(gate.x, y, gate.z);
    beam.name = `gate-beam:${gate.side}`;

    this.group.add(marker, beam);
    this.disposables.push(markerGeometry, markerMaterial, beamGeometry, beamMaterial);
  }

  private buildVillage(start: Vector3, player: WorldPlayer): void {
    const g = geometries().buildings;
    for (const { type, x, z } of VILLAGE_LAYOUT) {
      const wx = start.x + x;
      const wz = start.z + z;
      const position = new Vector3(wx, this.field.heightAt(wx, wz), wz);
      const rotationY = type === 'firePit' ? 0 : Math.atan2(-x, -z);
      const mesh = new Mesh(g[type], propMaterial);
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
    const bx = start.x + 3;
    const bz = start.z - 2;
    const by = this.field.heightAt(bx, bz);
    for (const m of [new Mesh(poleGeometry, propMaterial), new Mesh(flagGeometry, bannerMaterial)]) {
      m.position.set(bx, by, bz);
      m.castShadow = true;
      this.group.add(m);
    }
    this.disposables.push(bannerMaterial, poleGeometry, flagGeometry);
  }
}

/** Open sea gets full ocean swell; lakes and rivers get gentle waves. */
function waveScaleFor(type: RegionInfo['type']): number {
  return type === 'ocean' ? 1 : type === 'archipelago' || type === 'coast' ? 0.75 : 0.3;
}
