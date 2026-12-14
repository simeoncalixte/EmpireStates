import type { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Terrain } from '../world/Terrain';

/**
 * Temporary camera for Milestone 1: orbit around the village to inspect the map.
 * Left-drag rotates, right-drag pans, scroll zooms.
 *
 * Replaced in Milestone 3 by the real overhead RTS camera, and in Milestone 2/5
 * by the first-person view.
 */
export class DebugCameraController {
  private readonly controls: OrbitControls;

  constructor(
    private readonly camera: PerspectiveCamera,
    domElement: HTMLElement,
    private readonly terrain: Terrain,
    focus: Vector3,
  ) {
    camera.position.set(focus.x + 55, focus.y + 60, focus.z + 75);
    this.controls = new OrbitControls(camera, domElement);
    this.controls.target.copy(focus).setY(focus.y + 2);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 320;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.screenSpacePanning = false;
    this.controls.update();
  }

  update(): void {
    this.controls.update();
    // Never let the camera dip under the ground.
    const ground = this.terrain.heightAt(this.camera.position.x, this.camera.position.z) + 2;
    if (this.camera.position.y < ground) this.camera.position.y = ground;
  }

  dispose(): void {
    this.controls.dispose();
  }
}
