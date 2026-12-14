import { Color, InstancedBufferAttribute, InstancedMesh, Group, Vector3 } from 'three';
import { RESOURCE_TYPES, type ResourceType } from '@empire/shared';
import { PROP_VARIANTS, type PropLod, type PropPart } from './props';
import type { ResourceArrays } from './regionGen';

/** Detailed models are used within this distance of the camera (m). */
const NEAR_DISTANCE = 220;

interface Batch {
  near: InstancedMesh[];
  far: InstancedMesh[];
}

interface ChunkMeshes {
  center: Vector3;
  radius: number;
  batches: Batch[];
}

/**
 * Every tree, rock and bush in a region, stored in flat typed arrays (a large
 * region has over 100,000) and drawn per chunk, with one InstancedMesh per
 * resource type and model variant. Each batch has a detailed version for nearby
 * chunks and a simple one for distant chunks; both share one instance buffer.
 * Chunks beyond the view distance are hidden.
 *
 * Positions are in the region's local coordinates. Each object has a stable id
 * (its index), which gathering will use to reduce `amount` and hide the instance.
 */
export class ResourceField {
  readonly group = new Group();
  readonly data: ResourceArrays;
  readonly countByType: Record<ResourceType, number>;
  private readonly chunks: ChunkMeshes[] = [];
  private readonly localCamera = new Vector3();
  private nearCount = 0;

  constructor(
    data: ResourceArrays,
    library: Record<ResourceType, PropLod[]>,
    regionSize: number,
    chunkSize: number,
  ) {
    this.group.name = 'resources';
    this.data = data;
    this.countByType = { wood: 0, stone: 0, food: 0 };

    const half = regionSize / 2;
    const perSide = Math.ceil(regionSize / chunkSize);
    const key = (t: number, v: number) => t * 8 + v;
    const buckets: Map<number, number[]>[] = Array.from({ length: perSide * perSide }, () => new Map());
    for (let i = 0; i < data.count; i++) {
      const t = data.type[i]!;
      const type = RESOURCE_TYPES[t]!;
      this.countByType[type]++;
      const v = Math.min(PROP_VARIANTS[type] - 1, data.variant[i]!);
      const cx = Math.min(perSide - 1, Math.max(0, Math.floor((data.x[i]! + half) / chunkSize)));
      const cz = Math.min(perSide - 1, Math.max(0, Math.floor((data.z[i]! + half) / chunkSize)));
      const bucket = buckets[cz * perSide + cx]!;
      let list = bucket.get(key(t, v));
      if (!list) bucket.set(key(t, v), (list = []));
      list.push(i);
    }

    const tint = new Color();
    buckets.forEach((bucket, chunkIndex) => {
      if (bucket.size === 0) return;
      const cx = chunkIndex % perSide;
      const cz = Math.floor(chunkIndex / perSide);
      const center = new Vector3(-half + (cx + 0.5) * chunkSize, 0, -half + (cz + 0.5) * chunkSize);
      const batches: Batch[] = [];
      let ySum = 0;
      let n = 0;
      for (const [k, indices] of bucket) {
        const type = RESOURCE_TYPES[Math.floor(k / 8)]!;
        const lod = library[type][k % 8]!;
        const first = new InstancedMesh(lod.near[0]!.geometry, lod.near[0]!.material, indices.length);
        const matrices = first.instanceMatrix.array as Float32Array;
        const colors = new Float32Array(indices.length * 3);
        indices.forEach((pi, j) => {
          // Rotation around Y, uniform scale, translation, written directly.
          const s = data.scale[pi]!;
          const c = Math.cos(data.rotation[pi]!) * s;
          const sn = Math.sin(data.rotation[pi]!) * s;
          matrices.set([c, 0, -sn, 0, 0, s, 0, 0, sn, 0, c, 0, data.x[pi]!, data.y[pi]!, data.z[pi]!, 1], j * 16);
          variation(type, pi, tint);
          colors.set([tint.r, tint.g, tint.b], j * 3);
          ySum += data.y[pi]!;
          n++;
        });
        first.instanceColor = new InstancedBufferAttribute(colors, 3);
        first.instanceMatrix.needsUpdate = true;
        first.computeBoundingSphere();

        // Every part (trunk, foliage...) of both versions shares the same instance buffers.
        const make = (part: PropPart, reuse?: InstancedMesh): InstancedMesh => {
          const mesh = reuse ?? new InstancedMesh(part.geometry, part.material, indices.length);
          mesh.instanceMatrix = first.instanceMatrix;
          mesh.instanceColor = first.instanceColor;
          mesh.boundingSphere = first.boundingSphere;
          if (part.depthMaterial) mesh.customDepthMaterial = part.depthMaterial;
          mesh.castShadow = type !== 'food';
          mesh.receiveShadow = true;
          mesh.matrixAutoUpdate = false;
          mesh.name = `resources:${type}:${chunkIndex}`;
          this.group.add(mesh);
          return mesh;
        };
        batches.push({
          near: lod.near.map((part, i) => make(part, i === 0 ? first : undefined)),
          far: lod.far.map((part) => make(part)),
        });
      }
      center.y = n > 0 ? ySum / n : 0;
      this.chunks.push({ center, radius: (chunkSize / 2) * Math.SQRT2, batches });
    });
  }

  /** Chunks currently drawn with detailed models. */
  get detailedChunks(): number {
    return this.nearCount;
  }

  /** Choose detailed, simple or hidden per chunk. Camera position is in world coordinates. */
  update(cameraWorld: Vector3, regionOffset: Vector3, drawDistance: number): void {
    const cam = this.localCamera.copy(cameraWorld).sub(regionOffset);
    const nearDistance = Math.min(NEAR_DISTANCE, drawDistance);
    let nearCount = 0;
    for (const chunk of this.chunks) {
      const d = cam.distanceTo(chunk.center) - chunk.radius;
      const near = d < nearDistance;
      const far = !near && d < drawDistance;
      if (near) nearCount++;
      for (const b of chunk.batches) {
        for (const mesh of b.near) mesh.visible = near;
        for (const mesh of b.far) mesh.visible = far;
      }
    }
    this.nearCount = nearCount;
  }

  dispose(): void {
    for (const chunk of this.chunks) {
      for (const b of chunk.batches) {
        for (const mesh of [...b.near, ...b.far]) mesh.dispose();
      }
    }
  }
}

/** Small per-object colour differences so no two trees or rocks look identical. */
function variation(type: ResourceType, index: number, out: Color): Color {
  let h = Math.imul(index ^ 0x9e3779b9, 2654435761) >>> 0;
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  const light = type === 'wood' ? 0.8 + rand() * 0.32 : 0.86 + rand() * 0.24;
  out.setRGB(light, light, light);
  if (type === 'wood') {
    // Some trees a little more yellow, some a little more blue-green.
    const warm = (rand() - 0.5) * 0.14;
    out.r *= 1 + warm;
    out.b *= 1 - warm;
  }
  return out;
}
