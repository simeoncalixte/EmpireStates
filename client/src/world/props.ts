import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  BoxGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  MeshStandardMaterial,
  type ColorRepresentation,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Placeholder low-poly props, built from three.js primitives with vertex colours.
 *
 * Every prop uses the same material, so each kind can be drawn with one
 * InstancedMesh (hundreds of trees in a single draw call). Swap these for real
 * glTF models later without changing the map code.
 */

export const propMaterial = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.9,
  metalness: 0,
});

/** Non-indexed, no UVs, with a solid vertex colour: ready to merge. */
function part(geometry: BufferGeometry, color: ColorRepresentation): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  const c = new Color(color);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('Failed to merge prop geometry');
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** Deterministic pseudo-random offset per vertex position, so shared corners move together. */
function jitter(geometry: BufferGeometry, amount: number, seed: number): BufferGeometry {
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const offsets = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = offsets.get(key);
    if (!o) {
      const h = hash(key, seed);
      o = [(h[0] - 0.5) * amount, (h[1] - 0.5) * amount, (h[2] - 0.5) * amount];
      offsets.set(key, o);
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  return geometry;
}

function hash(text: string, seed: number): [number, number, number] {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const a = (h >>> 0) / 4294967296;
  const b = (Math.imul(h, 2654435761) >>> 0) / 4294967296;
  const c = (Math.imul(h ^ 0x5bd1e995, 2246822519) >>> 0) / 4294967296;
  return [a, b, c];
}

/** Pine tree, about 6 units tall, base at y = 0. */
export function createTreeGeometry(): BufferGeometry {
  return merge([
    part(new CylinderGeometry(0.22, 0.34, 2.2, 6).translate(0, 1.1, 0), 0x6b4a2b),
    part(new ConeGeometry(1.7, 2.8, 7).translate(0, 3.0, 0), 0x2f6b34),
    part(new ConeGeometry(1.35, 2.4, 7).translate(0, 4.2, 0), 0x367a3a),
    part(new ConeGeometry(0.95, 2.0, 7).translate(0, 5.3, 0), 0x3f8840),
  ]);
}

/** Boulder, roughly 2 units wide, sitting on y = 0. */
export function createRockGeometry(): BufferGeometry {
  const rock = new IcosahedronGeometry(1, 1);
  jitter(rock, 0.35, 7);
  rock.scale(1.1, 0.7, 1);
  rock.translate(0, 0.45, 0);
  return merge([part(rock, 0x8f8a80)]);
}

/** Berry bush: the early food source. */
export function createBerryBushGeometry(): BufferGeometry {
  const bush = new IcosahedronGeometry(0.9, 1);
  jitter(bush, 0.25, 11);
  bush.scale(1.1, 0.75, 1.1).translate(0, 0.6, 0);
  const berries: BufferGeometry[] = [];
  const spots: [number, number, number][] = [
    [0.6, 0.9, 0.3],
    [-0.5, 0.8, 0.5],
    [0.1, 1.1, -0.6],
    [-0.4, 0.7, -0.5],
    [0.7, 0.6, -0.2],
    [0.0, 1.2, 0.3],
  ];
  for (const [x, y, z] of spots) {
    berries.push(part(new IcosahedronGeometry(0.13, 0).translate(x, y, z), 0xc2213a));
  }
  return merge([part(bush, 0x3d7a35), ...berries]);
}

/** Round hut with a thatched cone roof. Door faces +Z. */
export function createHutGeometry(): BufferGeometry {
  return merge([
    part(new CylinderGeometry(1.9, 2.1, 1.7, 9).translate(0, 0.85, 0), 0x8d6b45),
    part(new ConeGeometry(2.8, 2.6, 9).translate(0, 3.0, 0), 0xc9a95e),
    part(new ConeGeometry(0.5, 0.6, 9).translate(0, 4.45, 0), 0x8e7440),
    part(new BoxGeometry(0.9, 1.3, 0.3).translate(0, 0.65, 2.0), 0x3b2a1a),
  ]);
}

/** Ring of stones around crossed logs and a flame. */
export function createFirePitGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const stones = 9;
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2;
    parts.push(part(new DodecahedronGeometry(0.3, 0).translate(Math.cos(a) * 1.0, 0.2, Math.sin(a) * 1.0), 0x7d786f));
  }
  parts.push(part(new CylinderGeometry(0.12, 0.12, 1.4, 5).rotateZ(Math.PI / 2).rotateY(0.6).translate(0, 0.2, 0), 0x4e3520));
  parts.push(part(new CylinderGeometry(0.12, 0.12, 1.4, 5).rotateZ(Math.PI / 2).rotateY(-0.6).translate(0, 0.3, 0), 0x5a3d24));
  parts.push(part(new ConeGeometry(0.45, 1.1, 6).translate(0, 0.85, 0), 0xff8a1f));
  parts.push(part(new ConeGeometry(0.25, 0.8, 6).translate(0.1, 1.0, 0.05), 0xffd23f));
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
        part(
          new CylinderGeometry(0.26, 0.26, 2.6, 7).rotateX(Math.PI / 2).translate(x - 0.8, 0.26 + row * 0.46, 0),
          row % 2 === 0 ? 0x7a5532 : 0x86603a,
        ),
      );
    }
  }
  const stones = new DodecahedronGeometry(0.9, 0);
  jitter(stones, 0.3, 3);
  parts.push(part(stones.scale(1, 0.6, 1).translate(1.4, 0.45, 0.2), 0x8a857b));
  parts.push(part(new BoxGeometry(0.7, 0.5, 0.7).translate(1.3, 0.25, -1.0), 0x9b7a4a));
  return merge(parts);
}
