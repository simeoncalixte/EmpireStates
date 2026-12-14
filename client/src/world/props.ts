import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  IcosahedronGeometry,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector3,
  type ColorRepresentation,
  type Material,
  type Texture,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceType } from '@empire/shared';
import { createRng, randRange, type Rng } from '../core/rng';
import { applyFogOfWar, sharedPropFog } from './fogOfWar';
import {
  barkTexture,
  birchBarkTexture,
  birchLeafTexture,
  broadleafTexture,
  needleTexture,
  palmBarkTexture,
  palmFrondTexture,
} from './textures';

/**
 * Props built in code: trees, rocks, berry bushes and Stone Age buildings.
 *
 * Trees are built the way game trees usually are: a textured trunk and branches,
 * plus foliage "cards" (flat panels painted with leaves, needles or fronds and
 * cut out by transparency), arranged to form a full crown. Foliage sways in the
 * wind and casts leafy shadows.
 *
 * Gatherable props come in a detailed version for close range and a simple one
 * for the distance, each made of one or more parts (geometry + material) so they
 * can be drawn with InstancedMesh: thousands in a few draw calls. Artist-made
 * glTF models can replace these later without changing the map code.
 */

/** Solid, vertex-coloured material for rocks, berries and buildings. */
export const propMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  metalness: 0,
});
applyFogOfWar(propMaterial, sharedPropFog, { groundDetail: true });

/** Tree species, in the order used by ResourceArrays.variant for wood. */
export const TREE_SPECIES = ['pine', 'broadleaf', 'birch', 'palm'] as const;
export type TreeSpecies = (typeof TREE_SPECIES)[number];

/** One drawable piece of a prop. */
export interface PropPart {
  geometry: BufferGeometry;
  material: Material;
  /** For alpha-cut foliage: casts shadows through the gaps between leaves. */
  depthMaterial?: Material;
}

export interface PropLod {
  /** Detailed parts for close range. */
  near: PropPart[];
  /** Simple parts for the distance. */
  far: PropPart[];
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

// ------------------------------------------------------------ tree materials

interface TreeMaterials {
  bark: MeshStandardMaterial;
  birchBark: MeshStandardMaterial;
  palmBark: MeshStandardMaterial;
  broadleaf: [MeshStandardMaterial, MeshDepthMaterial];
  needles: [MeshStandardMaterial, MeshDepthMaterial];
  birchLeaves: [MeshStandardMaterial, MeshDepthMaterial];
  frond: [MeshStandardMaterial, MeshDepthMaterial];
}

let treeMaterials: TreeMaterials | null = null;

function barkMaterial(map: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95, metalness: 0 });
  applyFogOfWar(m, sharedPropFog, { wind: true });
  return m;
}

function foliageMaterial(map: Texture): [MeshStandardMaterial, MeshDepthMaterial] {
  const m = new MeshStandardMaterial({
    map,
    vertexColors: true,
    alphaTest: 0.42,
    alphaToCoverage: true,
    roughness: 0.78,
    metalness: 0,
  });
  applyFogOfWar(m, sharedPropFog, { wind: true });
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map, alphaTest: 0.42 });
  return [m, depth];
}

function materials(): TreeMaterials {
  treeMaterials ??= {
    bark: barkMaterial(barkTexture([92, 68, 46], 5)),
    birchBark: barkMaterial(birchBarkTexture()),
    palmBark: barkMaterial(palmBarkTexture()),
    broadleaf: foliageMaterial(broadleafTexture()),
    needles: foliageMaterial(needleTexture()),
    birchLeaves: foliageMaterial(birchLeafTexture()),
    frond: foliageMaterial(palmFrondTexture()),
  };
  return treeMaterials;
}

/** Every material props use (for fog of war binding and disposal). */
export function allPropMaterials(): Material[] {
  const m = materials();
  return [propMaterial, m.bark, m.birchBark, m.palmBark, ...m.broadleaf, ...m.needles, ...m.birchLeaves, ...m.frond];
}

// ------------------------------------------------------------ geometry helpers

/** A textured, smooth part (trunk, branch) with UVs tiled `u` times around and every `vMetres` up. */
function textured(geometry: BufferGeometry, height: number, u: number, vMetres: number, tint: ColorRepresentation = 0xffffff): BufferGeometry {
  const g = geometry;
  g.deleteAttribute('normal');
  const uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, (uv.getY(i) * height) / vMetres);
  const c = new Color(tint);
  const colors = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

interface Card {
  /** Where the card's anchor sits. */
  position: Vector3;
  rotation: Quaternion;
  width: number;
  length: number;
  /** 'center': card centred on position; 'base': card extends from position along +X. */
  anchor: 'center' | 'base';
  tint: Color;
  /** Bend toward -Y along the card's length (for drooping branches and fronds), metres at the tip. */
  droop?: number;
  segments?: number;
}

/**
 * Foliage cards, two-sided (front and back faces), with normals pointing out
 * from `centre` so the crown is lit like a soft volume rather than flat planes.
 */
function cards(list: Card[], centre: (p: Vector3) => Vector3): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const v = new Vector3();
  const n = new Vector3();
  for (const card of list) {
    const segs = card.segments ?? 1;
    const start = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      for (const side of [-1, 1]) {
        const x = card.anchor === 'base' ? t * card.length : (t - 0.5) * card.length;
        const y = -(card.droop ?? 0) * t * t;
        v.set(x, y, (side * card.width) / 2).applyQuaternion(card.rotation).add(card.position);
        n.copy(v).sub(centre(v)).normalize();
        n.y += 0.35;
        n.normalize();
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        uvs.push(t, side < 0 ? 0 : 1);
        col.push(card.tint.r, card.tint.g, card.tint.b);
      }
    }
    for (let s = 0; s < segs; s++) {
      const a = start + s * 2;
      // Front and back faces.
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function randomQuaternion(rng: Rng): Quaternion {
  return new Quaternion().setFromEuler(new Euler(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2));
}

/** A point inside an ellipsoid, biased toward its surface (where foliage is). */
function inEllipsoid(rng: Rng, c: Vector3, r: Vector3): Vector3 {
  const u = rng() * 2 - 1;
  const a = rng() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  const k = Math.pow(rng(), 0.35);
  return new Vector3(c.x + s * Math.cos(a) * r.x * k, c.y + u * r.y * k, c.z + s * Math.sin(a) * r.z * k);
}

function tint(rng: Rng, spread = 0.18): Color {
  const l = 1 - spread / 2 + rng() * spread;
  return new Color(l, l * (1 + (rng() - 0.5) * 0.06), l * (1 - (rng() - 0.5) * 0.08));
}

const axisY = new Vector3(0, 1, 0);
const axisZ = new Vector3(0, 0, 1);
const axisX = new Vector3(1, 0, 0);

/** A branch card from the trunk outward: yaw around Y, droop around Z, optional roll around its length. */
function branchRotation(yaw: number, pitch: number, roll = 0): Quaternion {
  return new Quaternion()
    .setFromAxisAngle(axisY, yaw)
    .multiply(new Quaternion().setFromAxisAngle(axisZ, -pitch))
    .multiply(new Quaternion().setFromAxisAngle(axisX, roll));
}

const trunkAxis = (p: Vector3) => new Vector3(0, p.y, 0);

// ------------------------------------------------------------ trees (base at y = 0)

/** Scots-pine-like conifer, about 13 m: whorls of drooping needle sprays. */
function pine(near: boolean): PropPart[] {
  const m = materials();
  const rng = createRng(near ? 101 : 102);
  const trunk = textured(new CylinderGeometry(0.14, 0.36, 11, near ? 10 : 5).translate(0, 5.5, 0), 11, 1, 2.5);
  const list: Card[] = [];
  const levels = near ? 9 : 4;
  for (let i = 0; i < levels; i++) {
    const t = i / levels;
    const y = 3 + t * 8.2;
    const length = 3.4 * (1 - t) + 0.7;
    const count = near ? 6 : 4;
    for (let k = 0; k < count; k++) {
      const yaw = (k / count) * Math.PI * 2 + i * 0.9 + rng() * 0.4;
      const pitch = 0.25 + rng() * 0.15;
      const width = length * 0.55 + 0.4;
      const droop = length * 0.18;
      const position = new Vector3(0, y + rng() * 0.3, 0);
      // Two crossed cards per branch give it volume from every angle.
      list.push({ position, rotation: branchRotation(yaw, pitch), width, length, anchor: 'base', tint: tint(rng), droop, segments: near ? 3 : 1 });
      list.push({ position, rotation: branchRotation(yaw, pitch, Math.PI / 2), width: width * 0.8, length, anchor: 'base', tint: tint(rng), droop, segments: near ? 3 : 1 });
    }
  }
  // Leader at the top.
  for (let k = 0; k < 3; k++) {
    list.push({
      position: new Vector3(0, 10.6, 0),
      rotation: new Quaternion().setFromAxisAngle(axisY, (k / 3) * Math.PI).multiply(new Quaternion().setFromAxisAngle(axisZ, Math.PI / 2)),
      width: 1.1,
      length: 2.6,
      anchor: 'base',
      tint: tint(rng),
    });
  }
  return [
    { geometry: trunk, material: m.bark },
    { geometry: cards(list, trunkAxis), material: m.needles[0], depthMaterial: m.needles[1] },
  ];
}

/** Oak-like broadleaf, about 10 m: gnarled trunk, spreading boughs, a full leafy crown. */
function broadleaf(near: boolean): PropPart[] {
  const m = materials();
  const rng = createRng(near ? 201 : 202);
  const wood: BufferGeometry[] = [textured(new CylinderGeometry(0.3, 0.6, 5.4, near ? 10 : 5, 2).translate(0, 2.7, 0), 5.4, 1.5, 2.2)];
  if (near) {
    for (let k = 0; k < 5; k++) {
      const len = randRange(rng, 2.6, 3.6);
      wood.push(
        textured(new CylinderGeometry(0.09, 0.2, len, 6).translate(0, len / 2, 0), len, 1, 2.2)
          .rotateZ(randRange(rng, 0.6, 1.0))
          .rotateY((k / 5) * Math.PI * 2 + rng())
          .translate(0, randRange(rng, 3.6, 4.6), 0),
      );
    }
  }
  const centre = new Vector3(0, 7.3, 0);
  const radii = new Vector3(3.4, 2.6, 3.4);
  const list: Card[] = [];
  const count = near ? 46 : 16;
  const size = near ? 2.7 : 3.9;
  for (let i = 0; i < count; i++) {
    list.push({ position: inEllipsoid(rng, centre, radii), rotation: randomQuaternion(rng), width: size, length: size, anchor: 'center', tint: tint(rng, 0.25) });
  }
  return [
    { geometry: merge(wood), material: m.bark },
    { geometry: cards(list, () => centre), material: m.broadleaf[0], depthMaterial: m.broadleaf[1] },
  ];
}

/** Birch, about 11 m: slender white trunk and a narrow, airy crown. */
function birch(near: boolean): PropPart[] {
  const m = materials();
  const rng = createRng(near ? 301 : 302);
  const trunk = textured(new CylinderGeometry(0.1, 0.21, 10.5, near ? 8 : 5).translate(0, 5.25, 0), 10.5, 1, 1.6);
  const centre = new Vector3(0, 8, 0);
  const radii = new Vector3(2.0, 3.2, 2.0);
  const list: Card[] = [];
  const count = near ? 32 : 11;
  const size = near ? 1.9 : 2.8;
  for (let i = 0; i < count; i++) {
    list.push({ position: inEllipsoid(rng, centre, radii), rotation: randomQuaternion(rng), width: size, length: size, anchor: 'center', tint: tint(rng, 0.2) });
  }
  return [
    { geometry: trunk, material: m.birchBark },
    { geometry: cards(list, () => centre), material: m.birchLeaves[0], depthMaterial: m.birchLeaves[1] },
  ];
}

/** Coconut palm, about 9 m: curved ringed trunk and arching fronds. */
function palm(near: boolean): PropPart[] {
  const m = materials();
  const rng = createRng(near ? 401 : 402);
  const segments = near ? 8 : 3;
  const height = 8.2;
  const lean = 1.5;
  const trunkParts: BufferGeometry[] = [];
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const h = height / segments;
    const x0 = lean * t0 * t0;
    const x1 = lean * t1 * t1;
    const seg = textured(new CylinderGeometry(0.19 - t1 * 0.04, 0.23 - t0 * 0.04, h * 1.03, near ? 9 : 5), h, 1, 1.2);
    seg.rotateZ(-Math.atan2(x1 - x0, h));
    trunkParts.push(seg.translate((x0 + x1) / 2, ((t0 + t1) / 2) * height, 0));
  }
  const top = new Vector3(lean, height, 0);
  const list: Card[] = [];
  const fronds = near ? 12 : 7;
  for (let i = 0; i < fronds; i++) {
    const yaw = (i / fronds) * Math.PI * 2 + rng() * 0.3;
    const rise = i % 3 === 0 ? -0.55 : -0.15 + rng() * 0.25; // some fronds point up, most arch out
    list.push({
      position: top.clone(),
      rotation: branchRotation(yaw, -rise - 0.35, rng() * 0.3 - 0.15),
      width: 1.6,
      length: 5.2,
      anchor: 'base',
      tint: tint(rng, 0.2),
      droop: 2.2,
      segments: near ? 8 : 3,
    });
  }
  const parts: PropPart[] = [
    { geometry: merge(trunkParts), material: m.palmBark },
    { geometry: cards(list, () => top), material: m.frond[0], depthMaterial: m.frond[1] },
  ];
  if (near) {
    const nuts: BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      nuts.push(part(new IcosahedronGeometry(0.2, 1), 0x5b4325).translate(lean + Math.cos(a) * 0.3, height - 0.35, Math.sin(a) * 0.3));
    }
    parts.push({ geometry: merge(nuts), material: propMaterial });
  }
  return parts;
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

function berryBush(near: boolean, variant: number): PropPart[] {
  const m = materials();
  const rng = createRng(500 + variant * 10 + (near ? 1 : 0));
  const centre = new Vector3(0, 0.75, 0);
  const radii = new Vector3(1.0, 0.6, 1.0);
  const list: Card[] = [];
  const count = near ? 16 : 6;
  const size = near ? 1.1 : 1.5;
  for (let i = 0; i < count; i++) {
    list.push({ position: inEllipsoid(rng, centre, radii), rotation: randomQuaternion(rng), width: size, length: size, anchor: 'center', tint: tint(rng, 0.2).multiplyScalar(variant === 0 ? 1 : 0.85) });
  }
  const parts: PropPart[] = [{ geometry: cards(list, () => centre), material: m.broadleaf[0], depthMaterial: m.broadleaf[1] }];
  if (near) {
    const berry = variant === 0 ? 0xc2213a : 0x3b2a6b;
    const berries: BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const p = inEllipsoid(rng, centre, radii.clone().multiplyScalar(1.05));
      berries.push(part(new IcosahedronGeometry(0.09, 1), berry).translate(p.x, p.y, p.z));
    }
    parts.push({ geometry: merge(berries), material: propMaterial });
  }
  return parts;
}

/** Detailed and simple versions of every gatherable prop, by resource type and variant. */
export function createPropLibrary(): Record<ResourceType, PropLod[]> {
  const lod = (make: (near: boolean) => PropPart[]): PropLod => ({ near: make(true), far: make(false) });
  const solid = (make: (near: boolean) => BufferGeometry) =>
    lod((near) => [{ geometry: make(near), material: propMaterial }]);
  return {
    wood: [lod(pine), lod(broadleaf), lod(birch), lod(palm)],
    stone: [0, 1, 2].map((v) => solid((near) => rock(near, v))),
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
