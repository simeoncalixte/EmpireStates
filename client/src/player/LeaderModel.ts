import {
  BoxGeometry,
  BufferAttribute,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { getEmpire, type EmpireId, type EmpireRegion } from '@empire/shared';
import { createRng } from '../core/rng';
import { furTexture, hairTexture, leatherTexture, skinTexture, woodTexture } from './leaderTextures';

export type LeaderBody = 'man' | 'woman';

/** Skin, hair and eye colours by homeland region. */
const LOOKS: Record<EmpireRegion, { skin: number; hair: number; iris: number }> = {
  'Near East & Mediterranean': { skin: 0xb07c56, hair: 0x1f1610, iris: 0x3b2414 },
  Africa: { skin: 0x5a3a26, hair: 0x120d0a, iris: 0x2a1a10 },
  'South Asia': { skin: 0x8d5b3d, hair: 0x15100c, iris: 0x2e1c10 },
  'East Asia': { skin: 0xd6a57a, hair: 0x120e0c, iris: 0x2a1a10 },
  'Southeast Asia': { skin: 0xa8714a, hair: 0x140f0c, iris: 0x2e1c10 },
  'Central Asian steppe': { skin: 0xc8936a, hair: 0x1c1410, iris: 0x3b2414 },
  'Islamic world': { skin: 0xb07c56, hair: 0x1c1410, iris: 0x3b2414 },
  Europe: { skin: 0xe0b896, hair: 0x4a3020, iris: 0x5a5a40 },
  Americas: { skin: 0xa06c44, hair: 0x120e0c, iris: 0x2e1c10 },
};

/** Smooth, closed body part turned on a lathe. Profile points are (radius, y), bottom to top. */
function lathe(profile: [number, number][], segments: number, sx = 1, sz = 1): BufferGeometry {
  const g = new LatheGeometry(profile.map(([r, y]) => new Vector2(Math.max(0.0005, r), y)), segments);
  g.rotateY(Math.PI); // put the lathe seam at the back
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}

/** A limb hanging down from its joint: radii from the joint (top) to the far end. */
function limb(length: number, radii: number[], segments = 20, sz = 1): BufferGeometry {
  const n = radii.length - 1;
  const profile: [number, number][] = [[0.0005, -length - radii[n]! * 0.6]];
  for (let i = n; i >= 0; i--) profile.push([radii[i]!, -(i / n) * length]);
  profile.push([0.0005, radii[0]! * 0.6]);
  return lathe(profile, segments, 1, sz);
}

/** A rounded box (a cube with merged, smoothed vertices). */
function softBox(w: number, h: number, d: number, seg = 3): BufferGeometry {
  let g: BufferGeometry = new BoxGeometry(w, h, d, seg, seg, seg);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.getAttribute('position') as BufferAttribute;
  // Round the corners by pulling vertices toward an ellipsoid.
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3(p.getX(i) / (w / 2), p.getY(i) / (h / 2), p.getZ(i) / (d / 2));
    const round = v.clone().normalize().multiplyScalar(Math.SQRT2 * 0.82);
    v.lerp(new Vector3(Math.sign(v.x) * Math.min(Math.abs(v.x), Math.abs(round.x)), Math.sign(v.y) * Math.min(Math.abs(v.y), Math.abs(round.y)), Math.sign(v.z) * Math.min(Math.abs(v.z), Math.abs(round.z))), 0.6);
    p.setXYZ(i, (v.x * w) / 2, (v.y * h) / 2, (v.z * d) / 2);
  }
  g.computeVertexNormals();
  return g;
}

interface Rig {
  root: Group;
  hips: Object3D;
  spine: Object3D;
  chest: Object3D;
  neck: Object3D;
  head: Object3D;
  shoulder: [Object3D, Object3D];
  elbow: [Object3D, Object3D];
  wrist: [Object3D, Object3D];
  hip: [Object3D, Object3D];
  knee: [Object3D, Object3D];
  ankle: [Object3D, Object3D];
  /** Meshes hidden in first person (the camera is inside the head). */
  headMeshes: Mesh[];
}

/**
 * The player's leader: a detailed Stone Age person built in code, with a
 * sculpted head and face, anatomical limbs, hands with fingers, fur and
 * leather clothing, a bone-and-tooth necklace and a stone-tipped spear.
 * A jointed rig drives idle, walk and run animations.
 *
 * Faces +Z; the root sits at the feet.
 */
export class LeaderModel {
  readonly root: Group;
  readonly height: number;
  private readonly rig: Rig;
  private readonly materials: Material[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private phase = 0;
  private time = 0;
  private hipsBaseY: number;

  constructor(body: LeaderBody, empireId: EmpireId) {
    const looks = LOOKS[getEmpire(empireId).region];
    const woman = body === 'woman';
    const s = woman ? 0.94 : 1; // overall scale
    this.height = 1.75 * s;

    // ------------------------------------------------ materials
    const skinMap = skinTexture();
    skinMap.repeat.set(3, 3);
    const mat = (m: MeshStandardMaterial) => {
      this.materials.push(m);
      return m;
    };
    const skin = mat(new MeshStandardMaterial({ color: looks.skin, map: skinMap, roughness: 0.55 }));
    const lip = mat(new MeshStandardMaterial({ color: new Color(looks.skin).lerp(new Color(0x9b4a42), 0.4), roughness: 0.45 }));
    const hairMap = hairTexture();
    hairMap.repeat.set(2, 1);
    const hair = mat(new MeshStandardMaterial({ color: looks.hair, map: hairMap, roughness: 0.6 }));
    const furMap = furTexture();
    furMap.repeat.set(3, 2);
    const fur = mat(new MeshStandardMaterial({ map: furMap, roughness: 0.95 }));
    const furDark = mat(new MeshStandardMaterial({ map: furMap, color: 0x8a7a6a, roughness: 0.95 }));
    const leather = mat(new MeshStandardMaterial({ map: leatherTexture(), roughness: 0.8 }));
    const wood = mat(new MeshStandardMaterial({ map: woodTexture(), roughness: 0.75 }));
    const flint = mat(new MeshStandardMaterial({ color: 0x4e4b47, roughness: 0.35, metalness: 0.05 }));
    const bone = mat(new MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.5 }));
    const eyeWhite = mat(new MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.15 }));
    const iris = mat(new MeshStandardMaterial({ color: looks.iris, roughness: 0.1 }));
    const pupil = mat(new MeshStandardMaterial({ color: 0x050505, roughness: 0.05 }));
    const nail = mat(new MeshStandardMaterial({ color: new Color(looks.skin).lerp(new Color(0xf0d8c8), 0.5), roughness: 0.3 }));

    const add = (parent: Object3D, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
      this.geometries.push(geometry);
      const m = new Mesh(geometry, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const pivot = (parent: Object3D, x: number, y: number, z = 0): Object3D => {
      const o = new Object3D();
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };

    // ------------------------------------------------ skeleton
    const root = new Group();
    root.name = 'leader';
    const shoulderW = (woman ? 0.165 : 0.19) * s;
    const hipW = (woman ? 0.1 : 0.09) * s;
    this.hipsBaseY = 0.97 * s;
    const hips = pivot(root, 0, this.hipsBaseY);
    const spine = pivot(hips, 0, 0.08 * s);
    const chest = pivot(spine, 0, 0.26 * s);
    const neck = pivot(chest, 0, 0.2 * s);
    const head = pivot(neck, 0, 0.08 * s);
    const shoulder: [Object3D, Object3D] = [pivot(chest, shoulderW, 0.15 * s), pivot(chest, -shoulderW, 0.15 * s)];
    const upperArm = 0.29 * s;
    const foreArm = 0.26 * s;
    const elbow: [Object3D, Object3D] = [pivot(shoulder[0], 0, -upperArm), pivot(shoulder[1], 0, -upperArm)];
    const wrist: [Object3D, Object3D] = [pivot(elbow[0], 0, -foreArm), pivot(elbow[1], 0, -foreArm)];
    const thigh = 0.44 * s;
    const shin = 0.42 * s;
    const hip: [Object3D, Object3D] = [pivot(hips, hipW, -0.06 * s), pivot(hips, -hipW, -0.06 * s)];
    const knee: [Object3D, Object3D] = [pivot(hip[0], 0, -thigh), pivot(hip[1], 0, -thigh)];
    const ankle: [Object3D, Object3D] = [pivot(knee[0], 0, -shin), pivot(knee[1], 0, -shin)];

    // ------------------------------------------------ torso
    const bulk = woman ? 0.9 : 1;
    add(
      spine,
      lathe(
        [
          [0.0005, -0.16 * s],
          [(woman ? 0.15 : 0.13) * s, -0.12 * s],
          [(woman ? 0.115 : 0.125) * s, 0.0],
          [0.13 * s * bulk, 0.08 * s],
          [0.155 * s * bulk, 0.2 * s],
          [0.165 * s * bulk, 0.3 * s],
          [0.15 * s * bulk, 0.38 * s],
          [0.095 * s, 0.44 * s],
          [0.055 * s, 0.47 * s],
          [0.0005, 0.48 * s],
        ],
        32,
        woman ? 1.1 : 1.2,
        0.68,
      ),
      skin,
    );
    // Neck.
    add(neck, limb(0.13 * s, [0.048 * s, 0.05 * s, 0.056 * s], 20), skin, 0, -0.05 * s, 0).rotation.x = Math.PI;

    // ------------------------------------------------ head and face
    const headMeshes: Mesh[] = [];
    const face = (g: BufferGeometry, m: Material, x: number, y: number, z: number) => {
      const mesh = add(head, g, m, x * s, y * s, z * s);
      headMeshes.push(mesh);
      return mesh;
    };
    face(sculptedHead(s, woman), skin, 0, 0.11, 0);
    // Eyes: white, iris, pupil and an upper lid, set into the sockets.
    for (const side of [1, -1]) {
      const ex = 0.034 * side;
      face(new SphereGeometry(0.0125 * s, 20, 16), eyeWhite, ex, 0.123, 0.079);
      face(new SphereGeometry(0.0068 * s, 16, 12), iris, ex, 0.123, 0.0885);
      face(new SphereGeometry(0.0032 * s, 10, 8), pupil, ex, 0.123, 0.0948);
      face(new SphereGeometry(0.0142 * s, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), skin, ex, 0.1235, 0.0795).rotation.x = 0.35;
      // Brows.
      const brow = face(new CapsuleGeometry(0.0035 * s, 0.026 * s, 4, 8), hair, 0.036 * side, 0.142, 0.088);
      brow.rotation.z = Math.PI / 2 + side * 0.12;
      // Ears.
      face(new SphereGeometry(0.022 * s, 14, 12), skin, 0.093 * side, 0.112, -0.004).scale.set(0.35, 1, 0.68);
    }
    // Nose: bridge and tip.
    face(new CapsuleGeometry(0.0085 * s, 0.03 * s, 6, 12), skin, 0, 0.108, 0.091).rotation.x = -0.32;
    face(new SphereGeometry(0.0125 * s, 16, 12), skin, 0, 0.09, 0.1).scale.set(1.25, 0.9, 1);
    // Lips.
    face(new CapsuleGeometry(0.0055 * s, 0.026 * s, 4, 10), lip, 0, 0.063, 0.089).rotation.z = Math.PI / 2;
    face(new CapsuleGeometry(0.006 * s, 0.022 * s, 4, 10), lip, 0, 0.054, 0.087).rotation.z = Math.PI / 2;
    // Hair.
    face(hairCap(s, woman), hair, 0, 0.11, -0.003);
    if (woman) {
      // Long hair down the back, gathered with a leather tie.
      const tail = lathe([[0.0005, -0.34], [0.022, -0.32], [0.04, -0.24], [0.046, -0.16], [0.056, -0.08], [0.074, 0.0], [0.084, 0.07], [0.0005, 0.11]].map(([r, y]) => [r! * s, y! * s] as [number, number]), 32, 1.25, 0.62);
      shag(tail, 0.006 * s, 5);
      face(tail, hair, 0, 0.07, -0.07);
      const tie = face(new TorusGeometry(0.047 * s, 0.007 * s, 8, 24), leather, 0, -0.085, -0.07);
      tie.rotation.x = Math.PI / 2;
      tie.scale.set(1.25, 0.62, 1);
    } else {
      // Beard and moustache.
      face(beard(s), hair, 0, 0.11, 0);
      face(new CapsuleGeometry(0.0065 * s, 0.034 * s, 4, 10), hair, 0, 0.072, 0.091).rotation.z = Math.PI / 2;
    }

    // ------------------------------------------------ arms and hands
    const armScale = woman ? 0.86 : 1;
    for (const i of [0, 1] as const) {
      add(shoulder[i], new SphereGeometry(0.06 * s * armScale, 20, 16), skin, 0, -0.012 * s, 0);
      add(shoulder[i], limb(upperArm, [0.056, 0.062, 0.058, 0.05, 0.044].map((r) => r * s * armScale), 20), skin);
      add(elbow[i], new SphereGeometry(0.046 * s * armScale, 16, 12), skin);
      add(elbow[i], limb(foreArm, [0.046, 0.05, 0.043, 0.034, 0.029].map((r) => r * s * armScale), 20), skin);
      this.buildHand(wrist[i], i === 0 ? 1 : -1, i === 1 ? 1.25 : 0.35, s * armScale, skin, nail, add);
    }

    // ------------------------------------------------ legs and feet
    const legScale = woman ? 0.93 : 1;
    for (const i of [0, 1] as const) {
      add(hip[i], limb(thigh, [0.078, 0.082, 0.072, 0.06, 0.05].map((r) => r * s * legScale), 20), skin);
      add(knee[i], new SphereGeometry(0.05 * s * legScale, 16, 12), skin);
      add(knee[i], limb(shin, [0.05, 0.057, 0.047, 0.037, 0.034].map((r) => r * s * legScale), 20), skin);
      // Fur boot wrap and leather foot.
      const boot = add(knee[i], lathe([[0.043, -shin - 0.02], [0.049, -shin * 0.8], [0.054, -shin * 0.6], [0.05, -shin * 0.5], [0.0005, -shin * 0.48]].map((pt) => [pt[0]! * legScale, pt[1]!] as [number, number]), 20), fur);
      boot.scale.set(1.08, 1, 1.08);
      add(ankle[i], softBox(0.09 * s, 0.07 * s, 0.25 * s), leather, 0, -0.035 * s, 0.055 * s);
      // Wrapping cords.
      for (let k = 0; k < 3; k++) {
        add(knee[i], new TorusGeometry(0.056 * s * legScale, 0.004 * s, 6, 24), leather, 0, -shin * (0.62 + k * 0.1), 0).rotation.x = Math.PI / 2;
      }
    }

    // ------------------------------------------------ clothing
    const hem = woman ? -0.4 : -0.26;
    const tunic = lathe(
      [
        [(woman ? 0.2 : 0.175) * s, hem * s],
        [(woman ? 0.17 : 0.155) * s, -0.12 * s],
        [0.142 * s, 0.0],
        [0.148 * s * bulk, 0.1 * s],
        [0.168 * s * bulk, 0.22 * s],
        [0.172 * s * bulk, 0.33 * s],
      ],
      36,
      woman ? 1.12 : 1.18,
      0.74,
    );
    jagHem(tunic, hem * s, 0.035 * s);
    shag(tunic, 0.005 * s, 12);
    add(spine, tunic, fur);
    // Fur mantle over the shoulders.
    const mantle = lathe(
      [[0.15 * s, 0.25 * s], [0.205 * s, 0.3 * s], [0.228 * s, 0.37 * s], [0.222 * s, 0.44 * s], [0.16 * s, 0.485 * s], [0.075 * s, 0.495 * s], [0.062 * s, 0.505 * s]],
      48,
      woman ? 1.15 : 1.22,
      0.8,
    );
    jagHem(mantle, 0.24 * s, 0.05 * s);
    shag(mantle, 0.012 * s, 11);
    add(spine, mantle, furDark);
    // Belt and pouch.
    add(spine, new TorusGeometry(0.15 * s, 0.013 * s, 8, 48), leather, 0, -0.03 * s, 0).scale.set(woman ? 1.05 : 1.12, 0.75, 1);
    spine.children[spine.children.length - 1]!.rotation.x = Math.PI / 2;
    add(spine, softBox(0.07 * s, 0.08 * s, 0.035 * s), leather, 0.13 * s, -0.09 * s, 0.06 * s);
    // Necklace of bone and teeth.
    const necklace = add(chest, new TorusGeometry(0.075 * s, 0.0028 * s, 6, 40), leather, 0, 0.12 * s, 0.012 * s);
    necklace.rotation.x = Math.PI / 2 - 0.35;
    necklace.scale.set(1, 1, 1);
    for (let k = -2; k <= 2; k++) {
      const a = k * 0.32;
      const tooth = add(chest, new CapsuleGeometry(0.005 * s, 0.022 * s, 4, 8), bone, Math.sin(a) * 0.075 * s, 0.085 * s - Math.abs(k) * 0.006 * s, (0.075 * Math.cos(a) + 0.008) * s);
      tooth.rotation.z = a * 0.5;
    }

    // ------------------------------------------------ spear (in the right hand)
    const spear = pivot(wrist[1], 0, -0.06 * s, 0.015 * s);
    spear.rotation.x = Math.PI / 2 - 0.15;
    add(spear, new CylinderGeometry(0.014, 0.017, 1.95, 10), wood, 0, 0.45, 0);
    const point = add(spear, new OctahedronGeometry(0.04, 1), flint, 0, 1.47, 0);
    point.scale.set(0.55, 2.4, 0.22);
    add(spear, new TorusGeometry(0.018, 0.006, 6, 16), leather, 0, 1.38, 0).rotation.x = Math.PI / 2;
    add(spear, new TorusGeometry(0.018, 0.006, 6, 16), leather, 0, 1.35, 0).rotation.x = Math.PI / 2;

    this.root = root;
    this.rig = { root, hips, spine, chest, neck, head, shoulder, elbow, wrist, hip, knee, ankle, headMeshes };
    this.pose(0, 0, 0);
  }

  /** Hide the head (eyes, hair...) when the camera is inside it. */
  setFirstPerson(on: boolean): void {
    for (const m of this.rig.headMeshes) m.visible = !on;
  }

  /** Height of the eyes above the feet (m). */
  get eyeHeight(): number {
    return this.height * 0.935;
  }

  /**
   * Advance the animation.
   * @param speed ground speed (m/s): 0 idle, ~1.5 walk, ~4.5 run.
   */
  update(dt: number, speed: number): void {
    this.time += dt;
    const stride = speed > 3 ? 2.4 : 1.4;
    this.phase += (dt * speed * Math.PI * 2) / stride;
    this.pose(this.phase, Math.min(speed / 1.5, 1.6), this.time);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) {
      (m as MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  }

  private pose(phase: number, amount: number, time: number): void {
    const r = this.rig;
    const a = amount;
    const run = Math.max(0, a - 1);
    const breathe = Math.sin(time * 1.7);

    // Legs: thighs swing, knees bend on the forward swing, feet stay roughly level.
    for (const i of [0, 1] as const) {
      const p = i === 0 ? phase : phase + Math.PI;
      const swing = -Math.sin(p) * (0.42 + run * 0.35) * Math.min(1, a);
      const bend = Math.max(0, Math.sin(p - 1.1)) * (0.75 + run * 0.6) * Math.min(1, a) + 0.03;
      r.hip[i].rotation.x = swing - run * 0.15;
      r.knee[i].rotation.x = bend;
      r.ankle[i].rotation.x = -(swing + bend) * 0.6;
    }
    // Arms: left swings opposite the left leg; right arm carries the spear.
    r.shoulder[0].rotation.x = Math.sin(phase) * (0.35 + run * 0.4) * Math.min(1, a) + breathe * 0.01;
    r.shoulder[0].rotation.z = 0.08;
    r.elbow[0].rotation.x = -0.18 - a * 0.25 - run * 0.5;
    r.shoulder[1].rotation.x = -0.25 + Math.sin(phase + Math.PI) * 0.12 * Math.min(1, a);
    r.shoulder[1].rotation.z = -0.1;
    r.elbow[1].rotation.x = -1.05 - run * 0.25;
    r.wrist[1].rotation.x = 0.1;

    // Body: bob, twist, lean, breathing; head looks around a little when idle.
    r.hips.position.y = this.hipsBaseY + Math.abs(Math.cos(phase)) * 0.025 * Math.min(1, a) - 0.015 * a;
    r.spine.rotation.y = Math.sin(phase) * 0.07 * Math.min(1, a);
    r.spine.rotation.x = 0.03 + a * 0.04 + run * 0.12;
    r.chest.scale.setScalar(1 + breathe * 0.006);
    const idle = Math.max(0, 1 - a);
    r.neck.rotation.y = Math.sin(time * 0.37) * 0.35 * idle;
    r.neck.rotation.x = -0.04 - run * 0.08 + Math.sin(time * 0.23) * 0.05 * idle;
  }

  private buildHand(
    wrist: Object3D,
    side: number,
    curl: number,
    s: number,
    skin: Material,
    nail: Material,
    add: (parent: Object3D, g: BufferGeometry, m: Material, x?: number, y?: number, z?: number) => Mesh,
  ): void {
    add(wrist, softBox(0.072 * s, 0.085 * s, 0.03 * s), skin, 0, -0.045 * s, 0);
    const lengths = [0.07, 0.08, 0.075, 0.06];
    lengths.forEach((len, k) => {
      const base = new Object3D();
      base.position.set((0.027 - k * 0.018) * s * side, -0.088 * s, 0);
      base.rotation.x = -curl * 0.8;
      wrist.add(base);
      const first = len * 0.55 * s;
      add(base, new CapsuleGeometry(0.0088 * s, first, 4, 10), skin, 0, -first / 2, 0);
      const mid = new Object3D();
      mid.position.y = -first;
      mid.rotation.x = -curl;
      base.add(mid);
      const second = len * 0.45 * s;
      add(mid, new CapsuleGeometry(0.0082 * s, second, 4, 10), skin, 0, -second / 2, 0);
      add(mid, new SphereGeometry(0.006 * s, 8, 6), nail, 0, -second, 0.004 * s).scale.set(1, 0.6, 0.35);
    });
    const thumb = new Object3D();
    thumb.position.set(0.038 * s * side, -0.03 * s, 0.012 * s);
    thumb.rotation.set(-0.5 - curl * 0.4, 0, side * 0.7);
    wrist.add(thumb);
    add(thumb, new CapsuleGeometry(0.0105 * s, 0.05 * s, 4, 10), skin, 0, -0.025 * s, 0);
  }
}

/** Head: a sphere sculpted into a skull, cheekbones, eye sockets, brow and jaw. */
function sculptedHead(s: number, woman: boolean): BufferGeometry {
  const g = new SphereGeometry(0.1 * s, 64, 48);
  const p = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  const bump = (at: Vector3, radius: number, amount: number) => {
    const d = v.distanceTo(at);
    if (d < radius) v.addScaledVector(v.clone().normalize(), amount * (1 - d / radius) ** 2);
  };
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).divideScalar(s);
    v.x *= 0.9;
    v.y *= 1.17;
    v.z *= 1.02;
    if (v.y < 0) {
      // Jaw narrows toward the chin; chin comes forward.
      const t = Math.min(1, -v.y / 0.117);
      v.x *= 1 - (woman ? 0.32 : 0.24) * t ** 1.4;
      if (v.z > 0) v.z *= 1 + 0.06 * t;
    }
    if (v.z < 0 && v.y > -0.03) v.z *= 1.08; // back of the skull
    for (const side of [1, -1]) {
      bump(new Vector3(0.034 * side, 0.013, 0.09), 0.026, -0.007); // eye sockets
      bump(new Vector3(0.055 * side, -0.012, 0.07), 0.03, 0.005); // cheekbones
    }
    bump(new Vector3(0, 0.034, 0.095), 0.05, woman ? 0.001 : 0.004); // brow ridge
    bump(new Vector3(0, -0.09, 0.07), 0.04, woman ? 0.0 : 0.004); // chin
    p.setXYZ(i, v.x * s, v.y * s, v.z * s);
  }
  g.computeVertexNormals();
  return g;
}

/** Shaggy hair over the top and back of the head. */
function hairCap(s: number, woman: boolean): BufferGeometry {
  const g = new SphereGeometry(0.1 * s, 64, 40, 0, Math.PI * 2, 0, Math.PI * 0.8);
  const p = g.getAttribute('position') as BufferAttribute;
  const rng = createRng(woman ? 3 : 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / s, y = p.getY(i) / s, z = p.getZ(i) / s;
    // Hairline: high on the forehead, dropping past the temples to the nape.
    const front = Math.max(0, z / 0.1); // 1 at the face, 0 at the sides and back
    const back = Math.max(0, -z / 0.1);
    const temple = Math.abs(x) / 0.1;
    const line = 0.068 * front ** 0.8 - 0.012 * temple - (woman ? 0.085 : 0.06) * back + (woman ? -0.005 : 0);
    const inside = y < line ? Math.min(1, (line - y) / 0.012) : 0;
    // Shaggy locks: lumpy surface, thicker on top; anything below the hairline sinks into the scalp.
    const lump = 1.02 + rng() * 0.035 + Math.abs(Math.sin(x * 140) * Math.sin(z * 120)) * 0.025 + 0.06 * Math.max(0, y / 0.1);
    const k = (1.03 + 0.03 * (woman ? 1 : 0)) * lump * (1 - 0.14 * inside);
    // The skull is longer at the back (see sculptedHead), so the hair is too.
    p.setXYZ(i, x * 0.9 * k * s, y * 1.17 * k * s, z * (z < 0 ? 1.12 : 1.04) * k * s);
  }
  g.computeVertexNormals();
  return g;
}

/** Full beard along the jaw. */
function beard(s: number): BufferGeometry {
  const g = new SphereGeometry(0.1 * s, 64, 32, 0, Math.PI * 2, Math.PI * 0.4, Math.PI * 0.58);
  const p = g.getAttribute('position') as BufferAttribute;
  const rng = createRng(8);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / s, y = p.getY(i) / s, z = p.getZ(i) / s;
    const front = Math.max(0, z / 0.1);
    // Beard line: sideburns at the cheeks, a clear mouth, the whole jaw and chin covered; none behind the ears.
    const line = -0.012 - 0.06 * front ** 3;
    const out = y > line ? Math.min(1, (y - line) / 0.01) : 0;
    const hidden = z < -0.02 ? 1 : out;
    const t = Math.min(1, Math.max(0, -y / 0.1));
    const k = (1 + (rng() - 0.5) * 0.07 + Math.sin(x * 170) * 0.02) * (1 - 0.16 * hidden);
    // Follows the jaw (which narrows), hangs a little below the chin.
    p.setXYZ(i, x * 0.93 * (1 - 0.22 * t ** 1.4) * k * s, (y * 1.22 - 0.012 * t * front) * k * s, (z * 1.1 + 0.006 * front) * k * s);
  }
  g.computeVertexNormals();
  return g;
}

/** Make a garment's lowest ring of vertices ragged, like cut hide. */
function jagHem(g: BufferGeometry, hemY: number, depth: number): void {
  const p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getY(i) - hemY) < 1e-4) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, hemY - depth * (0.5 + 0.5 * Math.sin(a * 9) * Math.sin(a * 4 + 1)));
    }
  }
  g.computeVertexNormals();
}

/** Ruffle a fur garment's surface outward so the silhouette reads as hide and hair, not cloth. */
function shag(g: BufferGeometry, amount: number, seed: number): void {
  const p = g.getAttribute('position') as BufferAttribute;
  const n = g.getAttribute('normal') as BufferAttribute;
  const rng = createRng(seed);
  // Welded seams share a position, so key the offset on position to keep the mesh closed.
  const memo = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let d = memo.get(key);
    if (d === undefined) {
      d = (rng() * 0.7 + 0.3 * Math.sin(p.getY(i) * 160) ** 2) * amount;
      memo.set(key, d);
    }
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  }
  g.computeVertexNormals();
}
