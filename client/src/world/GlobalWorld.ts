import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type Camera, type Object3D } from 'three';
import type { MatchSettings } from '@empire/shared';
import { applyFogOfWar, bindFog, createFogUniforms } from './fogOfWar';
import { propMaterial } from './props';
import { Region, type WorldPlayer } from './Region';
import type { ProgressFn } from './regionGen';
import { RegionGenerator } from './RegionGenerator';
import { WorldLayout, wrapDelta } from './WorldLayout';

export interface WorldConfig {
  settings: MatchSettings;
  players: WorldPlayer[];
  localSlot: number;
}

/** Low-resolution grid size for regions one and two steps from the focus. */
const LOW_RES_CELLS = [0, 128, 48];
/** Full-detail regions kept in memory (focus, home and recent ones). */
const MAX_FULL_REGIONS = 3;
/** Low-res meshes built per frame at most, so changing focus never stalls. */
const LOW_RES_BUILDS_PER_FRAME = 2;

/**
 * The whole world: a grid of regions around the player's focus.
 *
 * - The focused region is drawn in full detail.
 * - Regions one and two steps away are drawn as low-resolution meshes.
 * - Full detail for other regions is generated in a Web Worker when you travel.
 */
export class GlobalWorld {
  readonly root = new Group();
  readonly layout: WorldLayout;
  readonly regions: Region[];
  readonly home: Region;
  focus: Region;

  /** Called the first time a region's full detail is built (to register its buildings). */
  onRegionLoaded: ((region: Region) => void) | null = null;

  private readonly generator: RegionGenerator;
  private readonly propFog = createFogUniforms();
  private readonly recent: Region[] = [];
  private readonly loadedOnce = new Set<number>();
  private readonly lowResShown = new Map<number, Object3D>();
  private pendingLowRes: { region: Region; cells: number }[] = [];
  private readonly seabed: Mesh<PlaneGeometry, MeshStandardMaterial>;

  private constructor(readonly config: WorldConfig) {
    this.root.name = 'world';
    this.layout = new WorldLayout(config.settings, config.players.map((p) => ({ slot: p.slot, empireId: p.empireId })));
    this.regions = this.layout.regions.map((info) => new Region(this.layout, info));
    this.home = this.regions[(this.layout.homeRegion(config.localSlot) ?? this.layout.regions[0]!).index]!;
    this.focus = this.home;
    this.arrangeAround(this.home);
    this.generator = new RegionGenerator(this.layout);
    applyFogOfWar(propMaterial, this.propFog);

    // Sea floor under everything, so open sea reads as ocean; it follows the focus.
    const size = this.layout.regionSize * 9;
    this.seabed = new Mesh(
      new PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ color: 0x6d6450, roughness: 1 }),
    );
    this.seabed.position.y = -45;
    this.root.add(this.seabed);
  }

  static async create(config: WorldConfig, progress: ProgressFn): Promise<GlobalWorld> {
    const world = new GlobalWorld(config);
    await world.ensureFull(world.home, (f, label) => progress(f * 0.9, label));
    await progress(0.92, 'Mapping neighbouring regions');
    world.setFocus(world.home, true);
    await progress(1, 'Ready');
    return world;
  }

  get regionSize(): number {
    return this.layout.regionSize;
  }

  /** Ground height anywhere around the focus. */
  heightAt(gx: number, gz: number): number {
    const region = this.focus.contains(gx, gz) ? this.focus : this.regionAt(gx, gz);
    if (!region) return 0;
    return region.heightAt(gx - region.offset.x, gz - region.offset.z);
  }

  /** The region drawn at a world position (regions are drawn wrapped around the focus). */
  regionAt(gx: number, gz: number): Region | undefined {
    const S = this.regionSize;
    const dx = Math.round((gx - this.focus.offset.x) / S);
    const dz = Math.round((gz - this.focus.offset.z) / S);
    if (Math.abs(dx) > this.layout.cols / 2) return undefined;
    const info = this.layout.region(this.focus.info.rx + dx, this.focus.info.rz + dz);
    return info ? this.regions[info.index] : undefined;
  }

  /** World-space bounds of the focused region (for the camera). */
  focusBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    const { x, z } = this.focus.offset;
    const h = this.layout.half;
    return { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h };
  }

  /** Where to look when arriving in a region: its town, else its centre. */
  landmark(region: Region): Vector3 {
    const start = region.full?.start;
    return start ? region.toWorld(start.x, start.z) : region.toWorld(0, 0);
  }

  /** Make sure a region has full detail (generating it in the background if needed). */
  async ensureFull(region: Region, progress?: ProgressFn): Promise<void> {
    if (region.full) return;
    const data = await this.generator.generate(region.info.index, progress);
    if (region.full) return;
    region.buildFull(data, this.config.players);
    this.remember(region);
    if (!this.loadedOnce.has(region.info.index)) {
      this.loadedOnce.add(region.info.index);
      this.onRegionLoaded?.(region);
    }
  }

  /**
   * Bring a (fully loaded) region into focus and rearrange the regions around it.
   * The world wraps around, so every region is redrawn at its nearest position
   * relative to the new focus. Returns how far the world shifted under the
   * camera (non-zero after crossing the ocean at the world's edge), so the
   * camera can move by the same amount and the switch is invisible.
   */
  setFocus(region: Region, immediate = false): Vector3 {
    if (!region.full) throw new Error(`Region ${region.info.code} is not loaded`);
    const before = region.offset.clone();
    this.focus.full?.group.removeFromParent();
    this.focus = region;
    this.arrangeAround(region);
    this.root.add(region.full.group);
    bindFog(this.propFog, region.fog, region.offset.x, region.offset.z);
    this.seabed.position.set(region.offset.x, -45, region.offset.z);
    this.remember(region);

    this.pendingLowRes = [];
    for (const r of this.regions) {
      const ring = this.layout.ring(r.info, region.info);
      const cells = LOW_RES_CELLS[ring] ?? 0;
      const shown = this.lowResShown.get(r.info.index);
      if (ring === 0 || cells === 0) {
        shown?.removeFromParent();
        this.lowResShown.delete(r.info.index);
        continue;
      }
      if (immediate || r.hasLowRes(cells)) this.showLowRes(r, cells);
      else this.pendingLowRes.push({ region: r, cells });
    }
    // Closest regions first.
    this.pendingLowRes.sort((a, b) => b.cells - a.cells);
    return region.offset.clone().sub(before);
  }

  /** Draw every region at its nearest position to `center`, which stays where it really is. */
  private arrangeAround(center: Region): void {
    const S = this.regionSize;
    const { cols } = this.layout;
    for (const r of this.regions) {
      const dx = wrapDelta(center.info.rx, r.info.rx, cols);
      const dz = this.layout.rowDelta(center.info.rz, r.info.rz);
      r.setDisplay(center.info.cx + dx * S, center.info.cz + dz * S);
    }
  }

  /** A scouting party at a spot keeps it explored and visible. */
  scout(region: Region, lx: number, lz: number): void {
    region.scoutPoints.push([lx, lz]);
  }

  /** Per-frame: detail around the camera, and a few deferred low-res builds. */
  update(camera: Camera, drawDistance: number): void {
    this.focus.full?.update(camera.position, drawDistance);
    for (let i = 0; i < LOW_RES_BUILDS_PER_FRAME && this.pendingLowRes.length > 0; i++) {
      const next = this.pendingLowRes.shift()!;
      this.showLowRes(next.region, next.cells);
    }
  }

  get loadedRegionCount(): number {
    return this.regions.filter((r) => r.full).length;
  }

  dispose(): void {
    this.generator.dispose();
    for (const r of this.regions) r.dispose();
    this.seabed.geometry.dispose();
    this.seabed.material.dispose();
    propMaterial.onBeforeCompile = () => {};
    propMaterial.needsUpdate = true;
  }

  private showLowRes(region: Region, cells: number): void {
    const group = region.lowResGroup(cells);
    if (!group.parent) this.root.add(group);
    this.lowResShown.set(region.info.index, group);
  }

  /** Keep a small cache of full regions; the home region is never dropped. */
  private remember(region: Region): void {
    const i = this.recent.indexOf(region);
    if (i >= 0) this.recent.splice(i, 1);
    this.recent.unshift(region);
    while (this.recent.length > MAX_FULL_REGIONS) {
      const victim = [...this.recent].reverse().find((r) => r !== this.focus && r !== this.home);
      if (!victim) break;
      this.recent.splice(this.recent.indexOf(victim), 1);
      victim.disposeFull();
    }
  }
}
