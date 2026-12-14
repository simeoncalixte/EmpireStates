import { Vector3, type PerspectiveCamera } from 'three';
import type { Settings } from '../app/settings';
import type { Input } from '../core/Input';
import type { GlobalWorld } from '../world/GlobalWorld';

const WALK_SPEED = 1.6; // m/s
const RUN_SPEED = 4.8;
const JUMP_SPEED = 4.6;
const GRAVITY = 18;
const RADIUS = 0.35;
/** Deeper water than this can't be waded (swimming comes later). */
const MAX_WADE_DEPTH = 1.25;
/** Steeper climbs than this (rise over run) are blocked. */
const MAX_CLIMB = 1.1;
const LOOK_SPEED = 0.0022;

/**
 * Walking around as your leader: mouse look (with pointer lock), WASD to move,
 * Shift to run, Space to jump. Follows the terrain, walks around trees, rocks
 * and buildings, wades through shallow water, and can't scale cliffs.
 *
 * Positions are world coordinates (the feet).
 */
export class FirstPersonController {
  readonly position = new Vector3();
  /** Facing, radians around the vertical axis (0 = looking toward -Z). */
  yaw = 0;
  pitch = 0;
  /** Current horizontal speed (m/s), for the walk animation. */
  speed = 0;
  private readonly velocity = new Vector3();
  private verticalSpeed = 0;
  private onGround = true;
  private bob = 0;

  constructor(private readonly world: GlobalWorld) {}

  /** Look in the same direction as the given camera. */
  faceLike(camera: PerspectiveCamera): void {
    const dir = new Vector3();
    camera.getWorldDirection(dir);
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = 0;
  }

  update(dt: number, input: Input, settings: Settings): void {
    dt = Math.min(dt, 0.05);
    if (input.pointerLocked) {
      const k = LOOK_SPEED * settings.mouseSensitivity;
      this.yaw -= input.pointerDelta.x * k;
      this.pitch -= input.pointerDelta.y * k * (settings.invertY ? -1 : 1);
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
    }

    // Desired movement from the keys, relative to where we're looking.
    const forward = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    const strafe = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);
    const running = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let dx = -sin * forward + cos * strafe;
    let dz = -cos * forward - sin * strafe;
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      dx /= len;
      dz /= len;
    }
    const here = this.world.heightAt(this.position.x, this.position.z);
    const wading = here < -0.3;
    const target = (running ? RUN_SPEED : WALK_SPEED) * (wading ? 0.55 : 1);
    const blend = 1 - Math.exp(-(this.onGround ? 12 : 2) * dt);
    this.velocity.x += (dx * target - this.velocity.x) * blend;
    this.velocity.z += (dz * target - this.velocity.z) * blend;

    // Move each axis separately so we slide along obstacles instead of stopping dead.
    const startX = this.position.x;
    const startZ = this.position.z;
    this.tryMove(this.velocity.x * dt, 0);
    this.tryMove(0, this.velocity.z * dt);

    // Trees, rocks and buildings.
    const focus = this.world.focus;
    if (focus.full) {
      const [lx, lz] = focus.full.obstacles.resolve(this.position.x - focus.offset.x, this.position.z - focus.offset.z, RADIUS);
      this.position.x = lx + focus.offset.x;
      this.position.z = lz + focus.offset.z;
    }
    // Stay inside the focused region (gates handle travel).
    const b = this.world.focusBounds();
    const m = 25;
    this.position.x = Math.max(b.minX + m, Math.min(b.maxX - m, this.position.x));
    this.position.z = Math.max(b.minZ + m, Math.min(b.maxZ - m, this.position.z));

    // Falling, jumping and staying on the ground.
    const ground = this.world.heightAt(this.position.x, this.position.z);
    if (this.onGround && input.wasPressed('Space')) {
      this.verticalSpeed = JUMP_SPEED;
      this.onGround = false;
    }
    this.verticalSpeed -= GRAVITY * dt;
    this.position.y += this.verticalSpeed * dt;
    if (this.position.y <= ground || (this.onGround && this.position.y - ground < 0.45)) {
      this.position.y = ground;
      this.verticalSpeed = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    this.speed = Math.hypot(this.position.x - startX, this.position.z - startZ) / Math.max(dt, 1e-4);
    this.bob += dt * this.speed * 4.2;
  }

  /** Put the camera at the leader's eyes. */
  applyCamera(camera: PerspectiveCamera, eyeHeight: number): void {
    const bob = Math.sin(this.bob) * 0.035 * Math.min(1, this.speed / WALK_SPEED);
    camera.position.set(
      this.position.x - Math.sin(this.yaw) * 0.09,
      this.position.y + eyeHeight + bob,
      this.position.z - Math.cos(this.yaw) * 0.09,
    );
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private tryMove(dx: number, dz: number): void {
    if (dx === 0 && dz === 0) return;
    const nx = this.position.x + dx;
    const nz = this.position.z + dz;
    const from = this.world.heightAt(this.position.x, this.position.z);
    const to = this.world.heightAt(nx, nz);
    if (to < -MAX_WADE_DEPTH) return; // too deep
    const run = Math.hypot(dx, dz);
    if (to > from && (to - from) / run > MAX_CLIMB) return; // too steep
    this.position.x = nx;
    this.position.z = nz;
  }
}
