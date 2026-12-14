import { InstancedMesh, Group, Vector3, type BufferGeometry } from 'three';
import { RESOURCE_TYPES, type ResourceType } from '@empire/shared';
import { propMaterial } from './props';
import type { ResourceArrays } from './regionGen';

interface ChunkMeshes {
  center: Vector3;
  radius: number;
  meshes: InstancedMesh[];
}

/**
 * Every tree, rock and bush in a region, stored in flat typed arrays (a large
 * region has over 100,000) and drawn per chunk with one InstancedMesh per
 * resource type. Chunks beyond the view distance are hidden.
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

  constructor(
    data: ResourceArrays,
    geometries: Record<ResourceType, BufferGeometry>,
    regionSize: number,
    chunkSize: number,
  ) {
    this.group.name = 'resources';
    this.data = data;
    this.countByType = { wood: 0, stone: 0, food: 0 };

    const half = regionSize / 2;
    const perSide = Math.ceil(regionSize / chunkSize);
    const buckets: number[][][] = Array.from({ length: perSide * perSide }, () => RESOURCE_TYPES.map(() => []));
    for (let i = 0; i < data.count; i++) {
      const t = data.type[i]!;
      this.countByType[RESOURCE_TYPES[t]!]++;
      const cx = Math.min(perSide - 1, Math.max(0, Math.floor((data.x[i]! + half) / chunkSize)));
      const cz = Math.min(perSide - 1, Math.max(0, Math.floor((data.z[i]! + half) / chunkSize)));
      buckets[cz * perSide + cx]![t]!.push(i);
    }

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
          // Rotation around Y, uniform scale, translation, written directly.
          const s = data.scale[pi]!;
          const c = Math.cos(data.rotation[pi]!) * s;
          const sn = Math.sin(data.rotation[pi]!) * s;
          m.set([c, 0, -sn, 0, 0, s, 0, 0, sn, 0, c, 0, data.x[pi]!, data.y[pi]!, data.z[pi]!, 1], k * 16);
          ySum += data.y[pi]!;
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
      if (meshes.length > 0) this.chunks.push({ center, radius: (chunkSize / 2) * Math.SQRT2, meshes });
    });
  }

  /** Hide chunks beyond the view distance. Camera position is in world coordinates. */
  update(cameraWorld: Vector3, regionOffset: Vector3, drawDistance: number): void {
    const cam = this.localCamera.copy(cameraWorld).sub(regionOffset);
    for (const chunk of this.chunks) {
      const show = cam.distanceTo(chunk.center) - chunk.radius < drawDistance;
      for (const mesh of chunk.meshes) mesh.visible = show;
    }
  }

  dispose(): void {
    for (const chunk of this.chunks) for (const mesh of chunk.meshes) mesh.dispose();
  }
}
