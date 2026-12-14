import { Vector3, type PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Flight {
  fromTarget: Vector3;
  toTarget: Vector3;
  offset: Vector3;
  start: number;
  duration: number;
  resolve: () => void;
}

/**
 * Temporary camera: orbit around a point to inspect the world.
 * Left-drag rotates, right-drag pans, scroll zooms. Can fly smoothly between
 * points (used for travelling between regions).
 *
 * Replaced in Milestone 3 by the real overhead RTS camera, and in Milestone 2/5
 * by the first-person view.
 */
export class DebugCameraController {
  private readonly controls: OrbitControls;
  private bounds: Bounds | null = null;
  private flight: Flight | null = null;
  private userEnabled = true;

  constructor(
    private readonly camera: PerspectiveCamera,
    domElement: HTMLElement,
    private readonly heightAt: (x: number, z: number) => number,
    focus: Vector3,
    maxDistance: number,
  ) {
    camera.position.set(focus.x + 70, focus.y + 75, focus.z + 95);
    this.controls = new OrbitControls(camera, domElement);
    this.controls.target.copy(focus).setY(focus.y + 2);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2;
    this.controls.maxDistance = maxDistance;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.screenSpacePanning = false;
    this.controls.zoomSpeed = 1.4;
    this.controls.update();
  }

  /** The point the camera orbits around. */
  get focus(): Vector3 {
    return this.controls.target;
  }

  get flying(): boolean {
    return this.flight !== null;
  }

  set enabled(value: boolean) {
    this.userEnabled = value;
    this.controls.enabled = value && !this.flight;
  }

  /** Keep the focus point inside an area (or anywhere, with null). */
  setBounds(bounds: Bounds | null): void {
    this.bounds = bounds;
  }

  /** Glide the camera so it looks at `target`, keeping the current angle and zoom. */
  flyTo(target: Vector3, seconds: number): Promise<void> {
    this.flight?.resolve();
    return new Promise((resolve) => {
      this.flight = {
        fromTarget: this.controls.target.clone(),
        toTarget: target.clone(),
        offset: this.camera.position.clone().sub(this.controls.target),
        start: performance.now(),
        duration: Math.max(0.05, seconds) * 1000,
        resolve,
      };
      this.controls.enabled = false;
    });
  }

  /** Move the camera and its focus by an offset (used when the world re-centres). */
  shift(by: Vector3): void {
    if (by.lengthSq() === 0) return;
    this.controls.target.add(by);
    this.camera.position.add(by);
    if (this.flight) {
      this.flight.fromTarget.add(by);
      this.flight.toTarget.add(by);
    }
    this.controls.update();
  }

  /** Look at `target` from `from`. */
  lookAtFrom(target: Vector3, from: Vector3): void {
    this.flight = null;
    this.controls.target.copy(target);
    this.camera.position.copy(from);
    this.controls.update();
  }

  /** Move instantly. */
  jumpTo(target: Vector3): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(target);
    this.camera.position.copy(target).add(offset);
    this.controls.update();
  }

  update(): void {
    if (this.flight) {
      const f = this.flight;
      const t = Math.min(1, (performance.now() - f.start) / f.duration);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; // ease in-out
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      this.controls.target.y = Math.max(0, this.heightAt(this.controls.target.x, this.controls.target.z));
      this.camera.position.copy(this.controls.target).add(f.offset);
      this.camera.lookAt(this.controls.target);
      this.keepAboveGround();
      if (t >= 1) {
        this.flight = null;
        this.controls.enabled = this.userEnabled;
        this.controls.update();
        f.resolve();
      }
      return;
    }

    // Pan faster when zoomed out, so crossing a big region doesn't take forever.
    this.controls.panSpeed = Math.max(1, this.camera.position.distanceTo(this.controls.target) / 120);
    this.controls.update();

    const t = this.controls.target;
    if (this.bounds) {
      const b = this.bounds;
      const m = 20;
      const x = Math.max(b.minX + m, Math.min(b.maxX - m, t.x));
      const z = Math.max(b.minZ + m, Math.min(b.maxZ - m, t.z));
      if (x !== t.x || z !== t.z) {
        this.camera.position.x += x - t.x;
        this.camera.position.z += z - t.z;
        t.x = x;
        t.z = z;
      }
    }
    t.y = Math.max(0, this.heightAt(t.x, t.z));
    this.keepAboveGround();
  }

  dispose(): void {
    this.flight?.resolve();
    this.controls.dispose();
  }

  private keepAboveGround(): void {
    const ground = this.heightAt(this.camera.position.x, this.camera.position.z) + 0.8;
    if (this.camera.position.y < ground) this.camera.position.y = ground;
  }
}
