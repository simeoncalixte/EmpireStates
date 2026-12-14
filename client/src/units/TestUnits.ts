import {
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng, type Rng } from '../core/rng';
import type { HeightField } from '../world/HeightField';

export interface UnitGroup {
  x: number;
  z: number;
  color: string;
  /** True for the local player's units; others are hidden by fog of war unless seen. */
  own: boolean;
}

const WALK_SPEED = 1.4; // m/s
const WANDER_RADIUS = 140;

/**
 * Stress test: thousands of simple wandering people, to prove the engine can
 * simulate and draw the 20,000+ units the full game needs.
 *
 * Positions live in typed arrays (struct-of-arrays) and are written straight
 * into one InstancedMesh each frame: one draw call for every unit.
 * Real villagers and soldiers (Milestone 4+) will reuse this layout.
 */
export class TestUnits {
  readonly mesh: InstancedMesh;
  readonly count: number;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly tx: Float32Array;
  private readonly tz: Float32Array;
  private readonly heading: Float32Array;
  private readonly homeX: Float32Array;
  private readonly homeZ: Float32Array;
  /** 1 = the local player's unit. */
  readonly own: Uint8Array;
  private readonly rng: Rng;

  constructor(
    private readonly field: HeightField,
    private readonly waterLevel: number,
    groups: UnitGroup[],
    count: number,
    seed: number,
  ) {
    this.count = count;
    this.rng = createRng(seed);
    this.px = new Float32Array(count);
    this.py = new Float32Array(count);
    this.pz = new Float32Array(count);
    this.tx = new Float32Array(count);
    this.tz = new Float32Array(count);
    this.heading = new Float32Array(count);
    this.homeX = new Float32Array(count);
    this.homeZ = new Float32Array(count);
    this.own = new Uint8Array(count);

    const material = new MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
    this.mesh = new InstancedMesh(createPersonGeometry(), material, Math.max(1, count));
    this.mesh.count = count;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; // units span the whole map
    this.mesh.name = 'testUnits';

    const color = new Color();
    for (let i = 0; i < count; i++) {
      const g = groups[i % groups.length]!;
      const [x, z] = this.landNear(g.x, g.z, WANDER_RADIUS * 0.6);
      this.own[i] = g.own ? 1 : 0;
      this.homeX[i] = g.x;
      this.homeZ[i] = g.z;
      this.px[i] = x;
      this.pz[i] = z;
      this.py[i] = field.heightAt(x, z);
      this.pickTarget(i);
      this.mesh.setColorAt(i, color.set(g.color));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.syncInstances();
  }

  /** One fixed simulation step. */
  step(dt: number): void {
    const step = WALK_SPEED * dt;
    for (let i = 0; i < this.count; i++) {
      const dx = this.tx[i]! - this.px[i]!;
      const dz = this.tz[i]! - this.pz[i]!;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist <= step) {
        this.pickTarget(i);
        continue;
      }
      const nx = this.px[i]! + (dx / dist) * step;
      const nz = this.pz[i]! + (dz / dist) * step;
      const ny = this.field.heightAt(nx, nz);
      if (ny < this.waterLevel + 0.2) {
        this.pickTarget(i); // don't walk into water
        continue;
      }
      this.px[i] = nx;
      this.pz[i] = nz;
      this.py[i] = ny;
      this.heading[i] = Math.atan2(dx, dz);
    }
  }

  /** Call fn(x, z) for each of the local player's units (e.g. to reveal fog of war). */
  forEachOwn(fn: (x: number, z: number) => void): void {
    for (let i = 0; i < this.count; i++) if (this.own[i]) fn(this.px[i]!, this.pz[i]!);
  }

  /**
   * Copy positions into the instance buffer (once per rendered frame).
   * Other players' units are hidden where `canSee` says the local player can't see.
   */
  syncInstances(canSee: (x: number, z: number) => boolean = () => true): void {
    const m = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      const shown = this.own[i] === 1 || canSee(this.px[i]!, this.pz[i]!) ? 1 : 0;
      const c = Math.cos(this.heading[i]!) * shown;
      const s = Math.sin(this.heading[i]!) * shown;
      const o = i * 16;
      m[o] = c;
      m[o + 1] = 0;
      m[o + 2] = -s;
      m[o + 3] = 0;
      m[o + 4] = 0;
      m[o + 5] = shown;
      m[o + 6] = 0;
      m[o + 7] = 0;
      m[o + 8] = s;
      m[o + 9] = 0;
      m[o + 10] = c;
      m[o + 11] = 0;
      m[o + 12] = this.px[i]!;
      m[o + 13] = this.py[i]!;
      m[o + 14] = this.pz[i]!;
      m[o + 15] = 1;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.mesh.dispose();
  }

  private pickTarget(i: number): void {
    const [x, z] = this.landNear(this.homeX[i]!, this.homeZ[i]!, WANDER_RADIUS);
    this.tx[i] = x;
    this.tz[i] = z;
  }

  private landNear(cx: number, cz: number, radius: number): [number, number] {
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * radius;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (this.field.isInside(x, z, 10) && this.field.heightAt(x, z) > this.waterLevel + 0.5) return [x, z];
    }
    return [cx, cz];
  }
}

/** A simple 1.75 m figure: body, head, legs. Placeholder until real character models. */
function createPersonGeometry(): BufferGeometry {
  const parts = [
    new CylinderGeometry(0.2, 0.26, 0.75, 7).translate(0, 1.05, 0),
    new IcosahedronGeometry(0.17, 1).translate(0, 1.6, 0),
    new CylinderGeometry(0.09, 0.08, 0.68, 5).translate(-0.1, 0.34, 0),
    new CylinderGeometry(0.09, 0.08, 0.68, 5).translate(0.1, 0.34, 0),
  ].map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    return ng;
  });
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('Failed to build person geometry');
  merged.computeVertexNormals();
  return merged;
}
