import { InstancedMesh, Group, Vector3, type BufferGeometry } from 'three';
import { RESOURCE_TYPES, type ResourceType } from '@empire/shared';
import { propMaterial } from './props';

/** One gatherable object: a tree, rock or berry bush. */
export interface ResourcePlacement {
  type: ResourceType;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  amount: number;
}

interface ChunkMeshes {
  center: Vector3;
  radius: number;
  meshes: InstancedMesh[];
}

/**
 * Every tree, rock and bush on the map, stored in flat typed arrays (a big map
 * has hundreds of thousands) and drawn per map chunk with one InstancedMesh per
 * resource type. Chunks beyond the draw distance are hidden.
 *
 * Each object has a stable id (its index), which gathering will use to reduce
 * `amount` and hide the instance when it's used up.
 */
export class ResourceField {
  readonly group = new Group();
  readonly count: number;
  readonly type: Uint8Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly amount: Float32Array;
  readonly countByType: Record<ResourceType, number>;
  private readonly chunks: ChunkMeshes[] = [];
  private visibleChunks = 0;

  constructor(
    placements: ResourcePlacement[],
    geometries: Record<ResourceType, BufferGeometry>,
    mapSize: number,
    chunkSize: number,
  ) {
    this.group.name = 'resources';
    this.count = placements.length;
    this.type = new Uint8Array(this.count);
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);
    this.z = new Float32Array(this.count);
    this.amount = new Float32Array(this.count);
    this.countByType = { wood: 0, stone: 0, food: 0 };

    const half = mapSize / 2;
    const perSide = Math.ceil(mapSize / chunkSize);
    const typeIndex = (t: ResourceType) => RESOURCE_TYPES.indexOf(t);
    // Bucket placement indices by chunk and type.
    const buckets: number[][][] = Array.from({ length: perSide * perSide }, () => RESOURCE_TYPES.map(() => []));

    placements.forEach((p, i) => {
      this.type[i] = typeIndex(p.type);
      this.x[i] = p.x;
      this.y[i] = p.y;
      this.z[i] = p.z;
      this.amount[i] = p.amount;
      this.countByType[p.type]++;
      const cx = Math.min(perSide - 1, Math.max(0, Math.floor((p.x + half) / chunkSize)));
      const cz = Math.min(perSide - 1, Math.max(0, Math.floor((p.z + half) / chunkSize)));
      buckets[cz * perSide + cx]![typeIndex(p.type)]!.push(i);
    });

    // Write instance matrices directly: rotation around Y, uniform scale, translation.
    buckets.forEach((byType, chunkIndex) => {
      const cx = chunkIndex % perSide;
      const cz = Math.floor(chunkIndex / perSide);
      const center = new Vector3(-half + (cx + 0.5) * chunkSize, 0, -half + (cz + 0.5) * chunkSize);
      const meshes: InstancedMesh[] = [];
      byType.forEach((indices, t) => {
        if (indices.length === 0) return;
        const type = RESOURCE_TYPES[t]!;
        const mesh = new InstancedMesh(geometries[type], propMaterial, indices.length);
        const m = mesh.instanceMatrix.array as Float32Array;
        let ySum = 0;
        indices.forEach((pi, k) => {
          const p = placements[pi]!;
          const c = Math.cos(p.rotationY) * p.scale;
          const s = Math.sin(p.rotationY) * p.scale;
          const o = k * 16;
          m[o] = c;
          m[o + 1] = 0;
          m[o + 2] = -s;
          m[o + 3] = 0;
          m[o + 4] = 0;
          m[o + 5] = p.scale;
          m[o + 6] = 0;
          m[o + 7] = 0;
          m[o + 8] = s;
          m[o + 9] = 0;
          m[o + 10] = c;
          m[o + 11] = 0;
          m[o + 12] = p.x;
          m[o + 13] = p.y;
          m[o + 14] = p.z;
          m[o + 15] = 1;
          ySum += p.y;
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = type !== 'food';
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.name = `resources:${type}:${chunkIndex}`;
        center.y = Math.max(center.y, ySum / indices.length);
        meshes.push(mesh);
        this.group.add(mesh);
      });
      if (meshes.length > 0) {
        this.chunks.push({ center, radius: (chunkSize / 2) * Math.SQRT2, meshes });
      }
    });
  }

  /** Number of chunks drawn last frame. */
  get drawnChunks(): number {
    return this.visibleChunks;
  }

  /** Hide chunks beyond the draw distance. */
  update(cameraPosition: Vector3, drawDistance: number): void {
    let visible = 0;
    for (const chunk of this.chunks) {
      const show = cameraPosition.distanceTo(chunk.center) - chunk.radius < drawDistance;
      if (show) visible++;
      for (const mesh of chunk.meshes) mesh.visible = show;
    }
    this.visibleChunks = visible;
  }

  dispose(): void {
    for (const chunk of this.chunks) for (const mesh of chunk.meshes) mesh.dispose();
  }
}
