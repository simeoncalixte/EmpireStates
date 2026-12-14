import {
  BufferAttribute,
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import { createRng, lerp, smoothstep } from '../core/rng';

export interface TerrainOptions {
  /** Width and depth of the map in world units (1 unit ≈ 1 metre). */
  size: number;
  /** Grid resolution: the map is size/segments units per cell. */
  segments: number;
  seed: number;
  waterLevel: number;
}

const SAND = new Color(0xd6c38a);
const GRASS_LIGHT = new Color(0x7aa848);
const GRASS_DARK = new Color(0x55803a);
const DIRT = new Color(0x8a7350);
const ROCK = new Color(0x8b857a);
const PEAK = new Color(0xb8b2a6);

/**
 * Heightmap terrain: a flat-ish valley in the middle for the starting village,
 * rolling hills, mountains around the edge, and a lake.
 *
 * Heights are stored in a grid so gameplay code can ask "how high is the ground
 * here?" (`heightAt`) and get exactly what's drawn.
 */
export class Terrain {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  readonly size: number;
  readonly segments: number;
  readonly waterLevel: number;
  /** Centre of the lake, for placing things near water. */
  readonly lakeCenter = new Vector3(55, 0, -40);

  private readonly heights: Float32Array;
  private readonly step: number;
  private readonly noise: NoiseFunction2D;
  private readonly detailNoise: NoiseFunction2D;

  constructor(options: TerrainOptions) {
    this.size = options.size;
    this.segments = options.segments;
    this.waterLevel = options.waterLevel;
    this.step = this.size / this.segments;

    const rng = createRng(options.seed);
    this.noise = createNoise2D(rng);
    this.detailNoise = createNoise2D(rng);

    const n = this.segments + 1;
    this.heights = new Float32Array(n * n);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const x = -this.size / 2 + ix * this.step;
        const z = -this.size / 2 + iz * this.step;
        this.heights[iz * n + ix] = this.computeHeight(x, z);
      }
    }

    this.mesh = this.buildMesh();
  }

  /** Ground height at a world position (bilinear between grid points). */
  heightAt(x: number, z: number): number {
    const n = this.segments + 1;
    const fx = (x + this.size / 2) / this.step;
    const fz = (z + this.size / 2) / this.step;
    const ix = Math.max(0, Math.min(this.segments - 1, Math.floor(fx)));
    const iz = Math.max(0, Math.min(this.segments - 1, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const tz = Math.max(0, Math.min(1, fz - iz));
    const h00 = this.heights[iz * n + ix]!;
    const h10 = this.heights[iz * n + ix + 1]!;
    const h01 = this.heights[(iz + 1) * n + ix]!;
    const h11 = this.heights[(iz + 1) * n + ix + 1]!;
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  /** Steepness at a position: 0 = flat, 1 = 45°, higher = steeper. */
  slopeAt(x: number, z: number): number {
    const d = this.step;
    const dx = (this.heightAt(x + d, z) - this.heightAt(x - d, z)) / (2 * d);
    const dz = (this.heightAt(x, z + d) - this.heightAt(x, z - d)) / (2 * d);
    return Math.sqrt(dx * dx + dz * dz);
  }

  isInBounds(x: number, z: number, margin = 0): boolean {
    const half = this.size / 2 - margin;
    return Math.abs(x) <= half && Math.abs(z) <= half;
  }

  private fbm(x: number, z: number, octaves: number): number {
    let total = 0;
    let amplitude = 1;
    let frequency = 1;
    let max = 0;
    for (let i = 0; i < octaves; i++) {
      total += this.noise(x * frequency, z * frequency) * amplitude;
      max += amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return total / max;
  }

  private computeHeight(x: number, z: number): number {
    const half = this.size / 2;
    const d = Math.sqrt(x * x + z * z) / half; // 0 at centre, 1 at edge midpoints

    // Rolling hills, damped near the centre so the village site is buildable.
    const hills = this.fbm(x * 0.009, z * 0.009, 5) * 12;
    const valley = lerp(0.12, 1, smoothstep(0.1, 0.5, d));
    // Mountains ringing the map.
    const ridge = 1 - Math.abs(this.fbm(x * 0.02 + 40, z * 0.02 - 17, 3));
    const mountains = smoothstep(0.62, 1.05, d) * (18 + ridge * 22);

    let h = 2.2 + hills * valley + mountains;

    // Carve the lake, with a gently sloping shore.
    const lx = x - this.lakeCenter.x;
    const lz = z - this.lakeCenter.z;
    const lakeDist = Math.sqrt(lx * lx + lz * lz) + this.detailNoise(x * 0.05, z * 0.05) * 5;
    const lakeMask = 1 - smoothstep(12, 30, lakeDist);
    h = lerp(h, this.waterLevel - 5, lakeMask);

    // Small bumps everywhere.
    h += this.detailNoise(x * 0.08, z * 0.08) * 0.35;
    return h;
  }

  private buildMesh(): Mesh<PlaneGeometry, MeshStandardMaterial> {
    const geometry = new PlaneGeometry(this.size, this.size, this.segments, this.segments);
    geometry.rotateX(-Math.PI / 2);

    const position = geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      position.setY(i, this.heightAt(position.getX(i), position.getZ(i)));
    }
    geometry.computeVertexNormals();

    // Colour by height and steepness: sand at the water, grass, dirt, rock on slopes.
    const normal = geometry.getAttribute('normal') as BufferAttribute;
    const colors = new Float32Array(position.count * 3);
    const c = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const flatness = normal.getY(i); // 1 = flat, 0 = vertical

      const patch = this.detailNoise(x * 0.03, z * 0.03) * 0.5 + 0.5;
      c.copy(GRASS_LIGHT).lerp(GRASS_DARK, patch);
      c.lerp(DIRT, smoothstep(0.75, 0.95, this.detailNoise(x * 0.06 + 9, z * 0.06 - 3)) * 0.6);
      c.lerp(ROCK, smoothstep(0.88, 0.72, flatness));
      c.lerp(PEAK, smoothstep(26, 36, y));
      c.lerp(SAND, smoothstep(this.waterLevel + 1.4, this.waterLevel + 0.3, y));

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));

    const material = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }
}
