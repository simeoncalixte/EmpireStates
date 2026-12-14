import type { ResourceArrays } from './regionGen';
import type { PlacedBuilding } from './Region';

/** Trunk radius (m, at scale 1) per tree species: pine, broadleaf, birch, palm. */
const TRUNK_RADIUS = [0.36, 0.55, 0.21, 0.24];
/** Footprint radius (m, at scale 1) per rock shape. */
const ROCK_RADIUS = [1.05, 1.25, 0.85];
const BUILDING_RADIUS: Record<PlacedBuilding['type'], number> = { hut: 2.15, firePit: 1.2, storage: 1.7 };

/**
 * Solid things in a region (tree trunks, rocks, buildings) as circles on a
 * spatial grid, for fast "what's near me?" queries when walking around.
 * Coordinates are the region's local coordinates.
 */
export class Obstacles {
  private readonly cell = 8;
  private readonly grid = new Map<number, number[]>();
  private readonly x: number[] = [];
  private readonly z: number[] = [];
  private readonly r: number[] = [];

  constructor(resources: ResourceArrays, buildings: PlacedBuilding[]) {
    for (let i = 0; i < resources.count; i++) {
      const type = resources.type[i]!;
      const v = resources.variant[i]!;
      const scale = resources.scale[i]!;
      if (type === 0) this.add(resources.x[i]!, resources.z[i]!, (TRUNK_RADIUS[v] ?? 0.4) * scale + 0.05);
      else if (type === 1) this.add(resources.x[i]!, resources.z[i]!, (ROCK_RADIUS[v] ?? 1) * scale * 0.85);
    }
    for (const b of buildings) this.add(b.position.x, b.position.z, BUILDING_RADIUS[b.type]);
  }

  /** Push a circle at (x, z) out of anything it overlaps. Returns the corrected position. */
  resolve(x: number, z: number, radius: number): [number, number] {
    const c = this.cell;
    const ci = Math.floor(x / c);
    const cj = Math.floor(z / c);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const list = this.grid.get(this.key(ci + di, cj + dj));
        if (!list) continue;
        for (const k of list) {
          const dx = x - this.x[k]!;
          const dz = z - this.z[k]!;
          const min = radius + this.r[k]!;
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.0001;
          x = this.x[k]! + (dx / d) * min;
          z = this.z[k]! + (dz / d) * min;
        }
      }
    }
    return [x, z];
  }

  private add(x: number, z: number, r: number): void {
    const k = this.x.length;
    this.x.push(x);
    this.z.push(z);
    this.r.push(r);
    const c = this.cell;
    // Register in every cell the circle touches.
    for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) {
        const key = this.key(i, j);
        let list = this.grid.get(key);
        if (!list) this.grid.set(key, (list = []));
        list.push(k);
      }
    }
  }

  private key(i: number, j: number): number {
    return (i + 4096) * 8192 + (j + 4096);
  }
}
