import type { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { HeightField } from '../world/HeightField';

/**
 * Temporary camera: orbit around a point to inspect the map.
 * Left-drag rotates, right-drag pans, scroll zooms (all the way out to see the whole map).
 *
 * Replaced in Milestone 3 by the real overhead RTS camera, and in Milestone 2/5
 * by the first-person view.
 */
export class DebugCameraController {
  private readonly controls: OrbitControls;

  constructor(
    private readonly camera: PerspectiveCamera,
    domElement: HTMLElement,
    private readonly field: HeightField,
    focus: Vector3,
  ) {
    camera.position.set(focus.x + 70, focus.y + 75, focus.z + 95);
    this.controls = new OrbitControls(camera, domElement);
    this.controls.target.copy(focus).setY(focus.y + 2);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 8;
    this.controls.maxDistance = Math.min(field.size * 0.9, 5000);
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.screenSpacePanning = false;
    this.controls.zoomSpeed = 1.4;
    this.controls.update();
  }

  /** The point the camera orbits around. */
  get focus(): Vector3 {
    return this.controls.target;
  }

  set enabled(value: boolean) {
    this.controls.enabled = value;
  }

  update(): void {
    // Pan faster when zoomed out, so crossing a 6 km map doesn't take forever.
    this.controls.panSpeed = Math.max(1, this.camera.position.distanceTo(this.controls.target) / 120);
    this.controls.update();

    // Keep the focus point on the map and the camera above the ground.
    const t = this.controls.target;
    const half = this.field.half - 20;
    t.x = Math.max(-half, Math.min(half, t.x));
    t.z = Math.max(-half, Math.min(half, t.z));
    t.y = Math.max(0, this.field.heightAt(t.x, t.z));
    const ground = this.field.heightAt(this.camera.position.x, this.camera.position.z) + 2;
    if (this.camera.position.y < ground) this.camera.position.y = ground;
  }

  dispose(): void {
    this.controls.dispose();
  }
}
