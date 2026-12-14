import { Vector3 } from 'three';
import { lerp, smoothstep } from '../core/rng';

/**
 * The ground: a square grid of heights covering the whole map.
 * World coordinates run from -size/2 to +size/2 on X and Z; 1 unit = 1 metre.
 */
export class HeightField {
  readonly size: number;
  readonly half: number;
  readonly cellSize: number;
  /** Cells per side; vertices per side is cells + 1. */
  readonly cells: number;
  readonly heights: Float32Array;

  constructor(size: number, cellSize: number, heights?: Float32Array) {
    this.size = size;
    this.half = size / 2;
    this.cellSize = cellSize;
    this.cells = Math.round(size / cellSize);
    const n = (this.cells + 1) * (this.cells + 1);
    if (heights && heights.length !== n) throw new Error(`Height data has ${heights.length} values, expected ${n}`);
    this.heights = heights ?? new Float32Array(n);
  }

  /** World X (or Z) of grid column (or row) i. */
  coord(i: number): number {
    return -this.half + i * this.cellSize;
  }

  index(ix: number, iz: number): number {
    return iz * (this.cells + 1) + ix;
  }

  /** Height at a grid vertex (clamped to the grid). */
  at(ix: number, iz: number): number {
    const c = this.cells;
    const x = ix < 0 ? 0 : ix > c ? c : ix;
    const z = iz < 0 ? 0 : iz > c ? c : iz;
    return this.heights[z * (c + 1) + x]!;
  }

  /** Ground height at any world position (bilinear between grid points). */
  heightAt(x: number, z: number): number {
    const fx = (x + this.half) / this.cellSize;
    const fz = (z + this.half) / this.cellSize;
    let ix = Math.floor(fx);
    let iz = Math.floor(fz);
    if (ix < 0) ix = 0;
    else if (ix > this.cells - 1) ix = this.cells - 1;
    if (iz < 0) iz = 0;
    else if (iz > this.cells - 1) iz = this.cells - 1;
    let tx = fx - ix;
    let tz = fz - iz;
    tx = tx < 0 ? 0 : tx > 1 ? 1 : tx;
    tz = tz < 0 ? 0 : tz > 1 ? 1 : tz;
    const w = this.cells + 1;
    const i = iz * w + ix;
    const h = this.heights;
    return lerp(lerp(h[i]!, h[i + 1]!, tx), lerp(h[i + w]!, h[i + w + 1]!, tx), tz);
  }

  /** Steepness: 0 = flat, 1 = 45°, higher = steeper. */
  slopeAt(x: number, z: number): number {
    const d = this.cellSize;
    const dx = (this.heightAt(x + d, z) - this.heightAt(x - d, z)) / (2 * d);
    const dz = (this.heightAt(x, z + d) - this.heightAt(x, z - d)) / (2 * d);
    return Math.sqrt(dx * dx + dz * dz);
  }

  /** Surface normal at a grid vertex. */
  normalAtVertex(ix: number, iz: number, out: Vector3): Vector3 {
    const d = 2 * this.cellSize;
    const dx = this.at(ix + 1, iz) - this.at(ix - 1, iz);
    const dz = this.at(ix, iz + 1) - this.at(ix, iz - 1);
    return out.set(-dx, d, -dz).normalize();
  }

  isInside(x: number, z: number, margin = 0): boolean {
    const h = this.half - margin;
    return x >= -h && x <= h && z >= -h && z <= h;
  }

  /**
   * Level the ground in a circle (for a town site), blending smoothly into the
   * surrounding terrain. Never lowers ground below `minHeight`.
   */
  flatten(cx: number, cz: number, radius: number, blend: number, minHeight: number): number {
    // Target height: average over the circle.
    let sum = 0;
    let n = 0;
    for (let a = 0; a < 16; a++) {
      for (const r of [0, radius * 0.5, radius]) {
        const ang = (a / 16) * Math.PI * 2;
        sum += this.heightAt(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r);
        n++;
      }
    }
    const target = Math.max(minHeight, sum / n);

    const outer = radius + blend;
    const i0 = Math.max(0, Math.floor((cx - outer + this.half) / this.cellSize));
    const i1 = Math.min(this.cells, Math.ceil((cx + outer + this.half) / this.cellSize));
    const j0 = Math.max(0, Math.floor((cz - outer + this.half) / this.cellSize));
    const j1 = Math.min(this.cells, Math.ceil((cz + outer + this.half) / this.cellSize));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(this.coord(i) - cx, this.coord(j) - cz);
        const t = smoothstep(outer, radius, d);
        if (t <= 0) continue;
        const k = this.index(i, j);
        this.heights[k] = lerp(this.heights[k]!, target, t);
      }
    }
    return target;
  }
}
