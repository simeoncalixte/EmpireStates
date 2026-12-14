import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  MeshStandardMaterial,
  type ColorRepresentation,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceType } from '@empire/shared';

/**
 * Placeholder props built from three.js primitives with vertex colours: trees,
 * rocks, berry bushes and Stone Age buildings.
 *
 * Every prop uses one shared material, so each kind can be drawn with an
 * InstancedMesh (thousands in one draw call). Gatherable props come in a
 * detailed version for close up and a simple one for the distance. They will
 * be replaced by artist-made glTF models later without changing the map code.
 */

export const propMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  metalness: 0,
});

/** Tree species, in the order used by ResourceArrays.variant for wood. */
export const TREE_SPECIES = ['pine', 'broadleaf', 'birch', 'palm'] as const;
export type TreeSpecies = (typeof TREE_SPECIES)[number];

export interface PropLod {
  /** Detailed geometry for close range. */
  near: BufferGeometry;
  /** Simple geometry for the distance. */
  far: BufferGeometry;
}

interface PartOptions {
  /** Random vertex displacement (m), for organic shapes. */
  jitter?: number;
  seed?: number;
  /** Darken toward the bottom of the part (0 = none), a cheap ambient-occlusion look. */
  shade?: number;
  /** Second colour blended in by height. */
  top?: ColorRepresentation;
}

/** Indexed, smooth-shaded, vertex-coloured part, ready to merge. */
function part(geometry: BufferGeometry, color: ColorRepresentation, o: PartOptions = {}): BufferGeometry {
  let g = geometry.index ? geometry : geometry;
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position') as BufferAttribute;
  if (o.jitter) {
    for (let i = 0; i < pos.count; i++) {
      const [a, b, c] = hash3(pos.getX(i), pos.getY(i), pos.getZ(i), o.seed ?? 1);
      pos.setXYZ(i, pos.getX(i) + (a - 0.5) * o.jitter, pos.getY(i) + (b - 0.5) * o.jitter, pos.getZ(i) + (c - 0.5) * o.jitter);
    }
  }
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const base = new Color(color);
  const top = o.top !== undefined ? new Color(o.top) : base;
  const c = new Color();
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.001, box.max.y - box.min.y);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - box.min.y) / span;
    c.copy(base).lerp(top, t).multiplyScalar(1 - (o.shade ?? 0) * (1 - t));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('Failed to merge prop geometry');
  merged.computeBoundingSphere();
  return merged;
}

function hash3(x: number, y: number, z: number, seed: number): [number, number, number] {
  let h = (Math.imul(Math.round(x * 1000), 73856093) ^ Math.imul(Math.round(y * 1000), 19349663) ^ Math.imul(Math.round(z * 1000), 83492791) ^ seed) >>> 0;
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  return [next(), next(), next()];
}

// ------------------------------------------------------------ trees (base at y = 0)

/** Scots-pine-like conifer, about 12 m tall. */
function pine(near: boolean): BufferGeometry {
  if (!near) {
    return merge([
      part(new CylinderGeometry(0.18, 0.3, 6, 5), 0x5b3f28).translate(0, 3, 0),
      part(new ConeGeometry(2.6, 6.5, 7), 0x26532d, { shade: 0.35, top: 0x2f6a35 }).translate(0, 6.2, 0),
      part(new ConeGeometry(1.6, 4.6, 7), 0x2b5f31, { top: 0x377a3c }).translate(0, 9.8, 0),
    ]);
  }
  const parts = [part(new CylinderGeometry(0.15, 0.34, 7.5, 9, 4), 0x4f3622, { jitter: 0.06, top: 0x6b4a2e }).translate(0, 3.75, 0)];
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const radius = 2.7 * (1 - t) + 0.45;
    const height = 3.3 - i * 0.22;
    parts.push(
      part(new ConeGeometry(radius, height, 14, 3), 0x1f4a28, { jitter: 0.22, seed: i + 3, shade: 0.45, top: 0x2f6b35 })
        .rotateY(i * 0.7)
        .translate(0, 2.4 + i * 1.65 + height / 2, 0),
    );
  }
  return merge(parts);
}

/** Oak-like broadleaf with a lumpy rounded crown, about 9 m tall. */
function broadleaf(near: boolean): BufferGeometry {
  if (!near) {
    return merge([
      part(new CylinderGeometry(0.28, 0.45, 4.6, 5), 0x5a4029).translate(0, 2.3, 0),
      part(new IcosahedronGeometry(2.9, 0), 0x3c7a2d, { jitter: 0.6, seed: 2, shade: 0.35, top: 0x4f8f38 }).scale(1, 0.85, 1).translate(0, 6.6, 0),
      part(new IcosahedronGeometry(2.0, 0), 0x468734, { jitter: 0.4, seed: 5, top: 0x5b9b40 }).translate(0.6, 8.3, 0.3),
    ]);
  }
  const parts = [
    part(new CylinderGeometry(0.3, 0.55, 4.8, 10, 4), 0x4e3824, { jitter: 0.1, seed: 7, top: 0x67492f }).translate(0, 2.4, 0),
  ];
  for (const [rz, ry] of [[0.75, 0], [0.7, 2.1], [0.8, 4.2]] as const) {
    parts.push(part(new CylinderGeometry(0.09, 0.17, 2.8, 6), 0x5a4029).translate(0, 1.4, 0).rotateZ(rz).rotateY(ry).translate(0, 3.8, 0));
  }
  const blobs: [number, number, number, number][] = [
    [0, 7.3, 0, 2.5], [1.7, 6.4, 0.6, 1.9], [-1.6, 6.5, 0.9, 2.0], [0.4, 6.3, -1.8, 1.9],
    [-0.9, 6.0, -1.3, 1.7], [1.3, 5.9, -1.0, 1.7], [-0.3, 8.6, 0.2, 1.6], [1.0, 8.0, 1.5, 1.5],
  ];
  blobs.forEach(([x, y, z, r], i) => {
    parts.push(
      part(new IcosahedronGeometry(r, 1), i % 3 === 0 ? 0x356f28 : 0x3f7d2f, { jitter: r * 0.28, seed: i + 11, shade: 0.4, top: 0x5a9a3f }).translate(x, y, z),
    );
  });
  return merge(parts);
}

/** Birch: slender white trunk with dark marks and a light, airy crown, about 10 m. */
function birch(near: boolean): BufferGeometry {
  if (!near) {
    return merge([
      part(new CylinderGeometry(0.12, 0.2, 8, 5), 0xe2ddd0).translate(0, 4, 0),
      part(new IcosahedronGeometry(1.8, 0), 0x6e9e3d, { jitter: 0.4, seed: 4, top: 0x86b54c }).scale(1, 1.6, 1).translate(0, 7.8, 0),
    ]);
  }
  const parts = [part(new CylinderGeometry(0.11, 0.21, 9, 8, 6), 0xe6e1d4, { jitter: 0.04, seed: 9 }).translate(0, 4.5, 0)];
  [1.3, 2.6, 3.4, 4.9, 6.1].forEach((y, i) => {
    const r = 0.215 - y * 0.011;
    parts.push(part(new CylinderGeometry(r, r, 0.12 + (i % 2) * 0.08, 8), 0x2a2622).translate(0, y, 0));
  });
  const blobs: [number, number, number, number][] = [
    [0, 8.6, 0, 1.4], [0.7, 7.4, 0.4, 1.2], [-0.6, 7.0, -0.3, 1.2], [0.2, 6.2, 0.7, 1.0], [-0.3, 9.6, 0.1, 1.0],
  ];
  blobs.forEach(([x, y, z, r], i) => {
    parts.push(part(new IcosahedronGeometry(r, 1), 0x6a9b3a, { jitter: r * 0.3, seed: i + 21, shade: 0.3, top: 0x8cbc50 }).scale(1, 1.35, 1).translate(x, y, z));
  });
  return merge(parts);
}

/** Coconut palm with a curved trunk and drooping fronds, about 8 m. */
function palm(near: boolean): BufferGeometry {
  const segments = near ? 8 : 3;
  const height = 7.6;
  const lean = 1.4;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const h = height / segments;
    const x0 = lean * t0 * t0;
    const x1 = lean * t1 * t1;
    const seg = new CylinderGeometry(0.2 - t1 * 0.05, 0.24 - t0 * 0.05, h * 1.02, near ? 8 : 5);
    seg.rotateZ(-Math.atan2(x1 - x0, h));
    parts.push(part(seg, i % 2 ? 0x8a6d4b : 0x7a5e40).translate((x0 + x1) / 2, (t0 + t1) / 2 * height, 0));
  }
  const fronds = near ? 9 : 5;
  for (let i = 0; i < fronds; i++) {
    const frond = new BoxGeometry(1.0, 0.07, 4.4, 1, 1, near ? 6 : 1);
    const pos = frond.getAttribute('position') as BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const z = pos.getZ(v) + 2.2; // 0 at the trunk, 4.4 at the tip
      pos.setXYZ(v, pos.getX(v) * (1 - z / 5.2), pos.getY(v) - 0.085 * z * z, z);
    }
    parts.push(
      part(frond, 0x3f7f2e, { top: 0x5a9a3a })
        .rotateX(-0.45)
        .rotateY((i / fronds) * Math.PI * 2 + (i % 2) * 0.2)
        .translate(lean, height, 0),
    );
  }
  if (near) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      parts.push(part(new IcosahedronGeometry(0.2, 1), 0x5b4325).translate(lean + Math.cos(a) * 0.3, height - 0.35, Math.sin(a) * 0.3));
    }
  }
  return merge(parts);
}

// ------------------------------------------------------------ rocks and bushes

function rock(near: boolean, variant: number): BufferGeometry {
  const colors = [0x8f8a80, 0x7d786f, 0x9b9285];
  const shapes: [number, number, number][] = [[1.15, 0.7, 1], [1.4, 0.55, 0.9], [0.9, 0.95, 0.85]];
  const [sx, sy, sz] = shapes[variant]!;
  const g = part(new IcosahedronGeometry(1, near ? 2 : 0), colors[variant]!, {
    jitter: near ? 0.32 : 0.38,
    seed: 31 + variant * 7,
    shade: 0.35,
    top: 0xa8a395,
  });
  return merge([g.scale(sx, sy, sz).translate(0, sy * 0.6, 0)]);
}

function berryBush(near: boolean, variant: number): BufferGeometry {
  const green = variant === 0 ? 0x3d7a35 : 0x4a7f2f;
  if (!near) {
    return merge([part(new IcosahedronGeometry(1, 0), green, { jitter: 0.3, seed: 41 + variant }).scale(1.1, 0.75, 1.1).translate(0, 0.65, 0)]);
  }
  const parts = [
    part(new IcosahedronGeometry(0.85, 1), green, { jitter: 0.25, seed: 51 + variant, shade: 0.4, top: 0x5c9a42 }).scale(1.1, 0.8, 1.1).translate(0, 0.65, 0),
    part(new IcosahedronGeometry(0.6, 1), green, { jitter: 0.2, seed: 61 + variant, top: 0x5c9a42 }).translate(0.55, 0.55, 0.35),
    part(new IcosahedronGeometry(0.55, 1), green, { jitter: 0.2, seed: 71 + variant, top: 0x5c9a42 }).translate(-0.5, 0.5, -0.3),
  ];
  const berry = variant === 0 ? 0xc2213a : 0x3b2a6b;
  const spots: [number, number, number][] = [
    [0.6, 0.95, 0.3], [-0.5, 0.85, 0.5], [0.1, 1.15, -0.6], [-0.4, 0.75, -0.55], [0.75, 0.65, -0.2], [0.0, 1.25, 0.3], [0.9, 0.8, 0.55], [-0.85, 0.6, 0.1],
  ];
  for (const [x, y, z] of spots) parts.push(part(new IcosahedronGeometry(0.11, 0), berry).translate(x, y, z));
  return merge(parts);
}

/** Detailed and simple versions of every gatherable prop, by resource type and variant. */
export function createPropLibrary(): Record<ResourceType, PropLod[]> {
  const lod = (make: (near: boolean) => BufferGeometry): PropLod => ({ near: make(true), far: make(false) });
  return {
    wood: [lod(pine), lod(broadleaf), lod(birch), lod(palm)],
    stone: [0, 1, 2].map((v) => lod((near) => rock(near, v))),
    food: [0, 1].map((v) => lod((near) => berryBush(near, v))),
  };
}

/** Number of variants per resource type (must match createPropLibrary). */
export const PROP_VARIANTS: Record<ResourceType, number> = { wood: 4, stone: 3, food: 2 };

// ------------------------------------------------------------ buildings (base at y = 0)

/** Round hut with a thatched cone roof. Door faces +Z. */
export function createHutGeometry(): BufferGeometry {
  return merge([
    part(new CylinderGeometry(1.9, 2.1, 1.7, 16, 2), 0x8d6b45, { jitter: 0.05, shade: 0.3 }).translate(0, 0.85, 0),
    part(new ConeGeometry(2.8, 2.6, 16, 3), 0xb8964f, { jitter: 0.08, top: 0xd1b067, shade: 0.2 }).translate(0, 3.0, 0),
    part(new ConeGeometry(0.5, 0.6, 9), 0x8e7440).translate(0, 4.45, 0),
    part(new BoxGeometry(0.9, 1.3, 0.3), 0x3b2a1a).translate(0, 0.65, 2.0),
  ]);
}

/** Ring of stones around crossed logs and a flame. */
export function createFirePitGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const stones = 10;
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2;
    parts.push(part(new DodecahedronGeometry(0.3, 0), 0x7d786f, { jitter: 0.08, seed: i }).translate(Math.cos(a) * 1.0, 0.2, Math.sin(a) * 1.0));
  }
  parts.push(part(new CylinderGeometry(0.12, 0.12, 1.4, 7), 0x4e3520).rotateZ(Math.PI / 2).rotateY(0.6).translate(0, 0.2, 0));
  parts.push(part(new CylinderGeometry(0.12, 0.12, 1.4, 7), 0x5a3d24).rotateZ(Math.PI / 2).rotateY(-0.6).translate(0, 0.3, 0));
  parts.push(part(new ConeGeometry(0.45, 1.1, 8), 0xff8a1f, { top: 0xffd23f }).translate(0, 0.85, 0));
  return merge(parts);
}

/** Stacked logs and a stone pile: where gathered resources are dropped off. */
export function createStorageGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) {
    const count = 4 - row;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * 0.55;
      parts.push(
        part(new CylinderGeometry(0.26, 0.26, 2.6, 9), row % 2 === 0 ? 0x7a5532 : 0x86603a)
          .rotateX(Math.PI / 2)
          .translate(x - 0.8, 0.26 + row * 0.46, 0),
      );
    }
  }
  parts.push(part(new DodecahedronGeometry(0.9, 1), 0x8a857b, { jitter: 0.3, seed: 3 }).scale(1, 0.6, 1).translate(1.4, 0.45, 0.2));
  parts.push(part(new BoxGeometry(0.7, 0.5, 0.7), 0x9b7a4a).translate(1.3, 0.25, -1.0));
  return merge(parts);
}
